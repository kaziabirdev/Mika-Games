import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Grapple Commando: run-and-gun platformer where the hero cannot jump —
// fire the bionic grapple arm at ceilings and ledges to swing across
// gaps, climb, and reach each stage gate. Boss mech guards stage 3.
const W = 720, H = 420, GROUND = 372;
interface Plat { x: number; y: number; w: number }
interface Foe { x: number; y: number; hp: number; kind: string; t: number; shootT: number; dir: number }
interface S {
  x: number; y: number; vx: number; vy: number; hp: number; score: number; lives: number; stage: number;
  grapple: { x: number; y: number; len: number } | null; foes: Foe[]; shots: { x: number; y: number; vx: number; vy: number; hp: number }[];
  ebullets: { x: number; y: number; vx: number; vy: number; hp: number }[];
  keys: Set<string>; fireCd: number; hurtT: number; camX: number; msg: string; kills: number; bossHp: number;
}
const STAGES: { len: number; plats: Plat[]; foes: [number, string][] }[] = [
  { len: 2100, plats: [{ x: 0, y: GROUND, w: 520 }, { x: 640, y: GROUND, w: 420 }, { x: 1180, y: GROUND, w: 380 }, { x: 1680, y: GROUND, w: 460 }, { x: 300, y: 272, w: 180 }, { x: 900, y: 262, w: 200 }, { x: 1420, y: 272, w: 180 }],
    foes: [[430, 'soldier'], [760, 'soldier'], [1010, 'turret'], [1330, 'soldier'], [1830, 'turret'], [1980, 'soldier']] },
  { len: 2400, plats: [{ x: 0, y: GROUND, w: 430 }, { x: 580, y: GROUND, w: 360 }, { x: 1090, y: GROUND, w: 340 }, { x: 1580, y: GROUND, w: 360 }, { x: 2060, y: GROUND, w: 380 }, { x: 240, y: 262, w: 170 }, { x: 780, y: 252, w: 190 }, { x: 1280, y: 262, w: 170 }, { x: 1780, y: 252, w: 190 }],
    foes: [[360, 'soldier'], [680, 'turret'], [880, 'soldier'], [1200, 'soldier'], [1400, 'turret'], [1700, 'soldier'], [2200, 'turret']] },
  { len: 2300, plats: [{ x: 0, y: GROUND, w: 480 }, { x: 630, y: GROUND, w: 380 }, { x: 1160, y: GROUND, w: 380 }, { x: 1660, y: GROUND, w: 700 }, { x: 300, y: 262, w: 180 }, { x: 860, y: 252, w: 190 }, { x: 1380, y: 262, w: 180 }],
    foes: [[400, 'soldier'], [760, 'turret'], [980, 'soldier'], [1300, 'soldier'], [1500, 'turret'], [2050, 'boss']] },
];
function fresh(stage: number, score: number, lives: number): S {
  const st = STAGES[Math.min(2, stage - 1)];
  return { x: 70, y: GROUND - 24, vx: 0, vy: 0, hp: 5, score, lives, stage, grapple: null,
    foes: st.foes.map(([x, kind]) => ({ x, y: GROUND - 24, hp: kind === 'boss' ? 34 : kind === 'turret' ? 4 : 2, kind, t: Math.random() * 3, shootT: 1 + Math.random(), dir: -1 })),
    shots: [], ebullets: [], keys: new Set(), fireCd: 0, hurtT: 0, camX: 0, kills: 0, bossHp: 34,
    msg: stage === 3 ? 'Stage 3: swing the gaps — a mech guards the gate!' : `Stage ${stage}: no jumping! Hold ▲/W to grapple ceilings, release to fly.` };
}
export default function GrappleCommando() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, stage: 1, hp: 5, prog: 0 });
  const { best, submit } = useHighScore('grapple-commando');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      sRef.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && phaseRef.current === 'ready') start();
    };
    const up = (e: KeyboardEvent) => {
      sRef.current.keys.delete(e.key.toLowerCase());
      if ((e.key === 'ArrowUp' || e.key.toLowerCase() === 'w')) sRef.current.grapple = null;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const st = STAGES[Math.min(2, s.stage - 1)];
    s.fireCd -= dt; s.hurtT = Math.max(0, s.hurtT - dt);
    const wantGrapple = s.keys.has('arrowup') || s.keys.has('w');
    if (wantGrapple && !s.grapple) {
      // anchor to the ceiling ahead-above
      const ax = s.x + 90, ay = 56;
      const len = Math.hypot(ax - s.x, ay - s.y);
      if (len < 330) { s.grapple = { x: ax, y: ay, len }; sfx.click(); }
    }
    if (!wantGrapple) s.grapple = null;
    const move = (s.keys.has('arrowright') || s.keys.has('d') ? 1 : 0) - (s.keys.has('arrowleft') || s.keys.has('a') ? 1 : 0);
    const grounded = st.plats.some((p) => s.x > p.x - 8 && s.x < p.x + p.w + 8 && Math.abs(s.y + 24 - p.y) < 8);
    if (grounded && !s.grapple) { s.vx = move * 235; s.vy = 0; }
    else {
      s.vy += 980 * dt;
      s.vx += move * 620 * dt;
      s.vx *= 0.995;
    }
    if (s.grapple) {
      // pendulum constraint + pump with left/right
      s.vx += move * 900 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const dx = s.x - s.grapple.x, dy = s.y - s.grapple.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d, ny = dy / d;
      s.x = s.grapple.x + nx * s.grapple.len;
      s.y = s.grapple.y + ny * s.grapple.len;
      const radial = s.vx * nx + s.vy * ny;
      s.vx -= radial * nx; s.vy -= radial * ny;
      // reel in slowly while holding
      s.grapple.len = Math.max(120, s.grapple.len - 46 * dt);
    } else { s.x += s.vx * dt; s.y += s.vy * dt; }
    // platform landing
    for (const p of st.plats) {
      if (s.x > p.x - 10 && s.x < p.x + p.w + 10 && s.y + 24 >= p.y && s.y + 24 <= p.y + 30 && s.vy >= 0) {
        s.y = p.y - 24; s.vy = 0;
      }
    }
    s.x = Math.max(24, s.x);
    const hurt = (why: string) => {
      if (s.hurtT > 0) return;
      s.hp--; s.hurtT = 1.2; sfx.hit(); s.msg = why;
      if (s.hp <= 0) {
        s.lives--;
        if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
        else { const keep = { score: s.score, lives: s.lives, stage: s.stage }; sRef.current = fresh(keep.stage, keep.score, keep.lives); sRef.current.msg = '💥 Down! Back to the stage start.'; }
      }
    };
    if (s.y > H + 40) { s.hp = 0; hurt('🕳️ Into the pit! Grapple across the gaps.'); }
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) {
      const dir = s.vx < -20 ? -1 : 1;
      s.shots.push({ x: s.x + dir * 22, y: s.y - 4, vx: dir * 620, vy: 0, hp: 1 });
      s.fireCd = 0.2; sfx.click();
    }
    for (const f of s.foes) {
      f.t += dt;
      if (f.kind === 'soldier' && Math.abs(f.x - s.x) < 420) {
        f.dir = Math.sign(s.x - f.x) || -1;
        if (Math.abs(f.x - s.x) > 130) f.x += f.dir * 62 * dt;
      }
      f.shootT -= dt;
      if (f.shootT <= 0 && Math.abs(f.x - s.x) < 460) {
        f.shootT = f.kind === 'boss' ? 0.85 : 1.6;
        const dx = s.x - f.x, dy = s.y - f.y, m = Math.hypot(dx, dy) || 1;
        s.ebullets.push({ x: f.x, y: f.y - 8, vx: dx / m * 300, vy: dy / m * 300, hp: 1 });
        if (f.kind === 'boss') s.ebullets.push({ x: f.x, y: f.y - 30, vx: dx / m * 300, vy: (dy / m - 0.35) * 300, hp: 1 });
      }
      if (Math.abs(f.x - s.x) < 34 && Math.abs(f.y - s.y) < 40) hurt('💥 Enemy contact! Keep your distance and shoot.');
    }
    for (const p of s.shots) {
      p.x += p.vx * dt;
      for (const f of s.foes) {
        const r = f.kind === 'boss' ? 52 : 26;
        if (Math.abs(f.x - p.x) < r && Math.abs(f.y - p.y) < r + 14) {
          p.hp = 0; f.hp--;
          if (f.kind === 'boss') s.bossHp = Math.max(0, f.hp);
          if (f.hp <= 0) { s.kills++; s.score += f.kind === 'boss' ? 2500 : f.kind === 'turret' ? 250 : 150; sfx.score(); s.msg = f.kind === 'boss' ? '🎉 Mech destroyed! Reach the gate!' : '💥 Enemy down!'; }
          break;
        }
      }
    }
    s.shots = s.shots.filter((p) => p.hp > 0 && Math.abs(p.x - s.x) < 700);
    s.foes = s.foes.filter((f) => f.hp > 0);
    for (const b of s.ebullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.abs(b.x - s.x) < 20 && Math.abs(b.y - s.y) < 26) { b.hp = 0; hurt('💥 Shot! Swing to dodge the fire.'); }
    }
    s.ebullets = s.ebullets.filter((b) => b.hp > 0 && Math.abs(b.x - s.x) < 800);
    s.camX = Math.max(0, Math.min(st.len - W, s.x - 260));
    if (s.x > st.len - 90 && phaseRef.current === 'playing') {
      if (s.stage >= 3) {
        if (s.foes.some((f) => f.kind === 'boss')) s.msg = '🛡️ The mech still guards the gate — destroy it first!';
        else { s.score += 3000; submit(s.score); setPhase('over'); sfx.win(); s.msg = '🏆 Mission complete!'; }
      } else {
        const next = fresh(s.stage + 1, s.score + 1000, s.lives);
        next.msg = `🎉 Stage ${s.stage} cleared! +1000. Stage ${s.stage + 1} — longer gaps!`;
        sRef.current = next; sfx.win();
      }
    }
    const cur = sRef.current;
    setHud({ score: cur.score, lives: Math.max(0, cur.lives), stage: cur.stage, hp: Math.max(0, cur.hp), prog: Math.min(100, Math.round(cur.x / STAGES[Math.min(2, cur.stage - 1)].len * 100)) });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const st = STAGES[Math.min(2, s.stage - 1)];
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#164e63'); grad.addColorStop(1, '#0f172a');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#155e75';
    for (let i = 0; i < 9; i++) { const x = ((i * 180 - s.camX * 0.4) % (W + 180) + W + 180) % (W + 180) - 90; g.fillRect(x, 90 + (i % 3) * 30, 90, H); }
    g.fillStyle = '#334155'; g.fillRect(0, 34, W, 22);
    g.fillStyle = '#facc15';
    for (let x = -((s.camX) % 60); x < W; x += 60) g.fillRect(x, 43, 30, 4);
    for (const p of st.plats) {
      const x = p.x - s.camX;
      if (x + p.w < 0 || x > W) continue;
      g.fillStyle = '#475569'; g.fillRect(x, p.y, p.w, H - p.y);
      g.fillStyle = '#94a3b8'; g.fillRect(x, p.y, p.w, 7);
    }
    g.font = '44px serif'; g.textAlign = 'center';
    g.fillText('🚪', st.len - 60 - s.camX, GROUND - 8);
    for (const f of s.foes) {
      g.font = f.kind === 'boss' ? '76px serif' : '36px serif';
      g.fillText(f.kind === 'boss' ? '🤖' : f.kind === 'turret' ? '🗼' : '🪖', f.x - s.camX, f.y + 16);
    }
    if (s.stage === 3 && s.foes.some((f) => f.kind === 'boss')) {
      g.fillStyle = '#3f3f46'; g.fillRect(W - 260, 64, 240, 12);
      g.fillStyle = '#ef4444'; g.fillRect(W - 260, 64, 240 * s.bossHp / 34, 12);
      g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.fillText('MECH', W - 140, 74);
    }
    g.fillStyle = '#fde68a';
    for (const p of s.shots) g.fillRect(p.x - s.camX - 5, p.y - 2, 10, 4);
    g.fillStyle = '#f472b6';
    for (const b of s.ebullets) { g.beginPath(); g.arc(b.x - s.camX, b.y, 5, 0, 7); g.fill(); }
    if (s.grapple) {
      g.strokeStyle = '#e2e8f0'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(s.x - s.camX, s.y - 12); g.lineTo(s.grapple.x - s.camX, s.grapple.y); g.stroke();
      g.font = '20px serif'; g.fillText('🪝', s.grapple.x - s.camX, s.grapple.y + 6);
    }
    if (!(s.hurtT > 0 && Math.floor(performance.now() / 90) % 2)) {
      g.font = '40px serif'; g.fillText('🦾', s.x - s.camX, s.y + 15);
    }
  };
  const press = (k: string, d: boolean) => {
    if (d) window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    else window.dispatchEvent(new KeyboardEvent('keyup', { key: k }));
  };
  const btn = (k: string, label: string, primary = false) => (
    <button type="button" className={`${primary ? 'btn-primary' : 'btn-secondary'} min-w-0 !py-3`}
      onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
  );
  return (
    <div data-testid="grapple-board" data-score={hud.score} data-stage={hud.stage} data-prog={hud.prog} data-hp={hud.hp} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Lives', '🦾'.repeat(hud.lives)], ['Stage', `${hud.stage}/3`], ['HP', '❤️'.repeat(hud.hp)], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">
        {phase === 'over' ? (hud.prog >= 95 && hud.stage === 3 ? `🏆 Mission complete — score ${hud.score}!` : `💥 Mission failed on stage ${hud.stage} — score ${hud.score}.`) : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Grapple Commando game canvas" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        {btn('ArrowLeft', '◀')}{btn('ArrowRight', '▶')}{btn('ArrowUp', '🪝 Grapple', true)}{btn(' ', '🔫 Fire', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · hold ▲ grapple and swing (pump with ◀ ▶, release to fly) · Space shoots. No jump button — the arm is your jump!</p>
    </div>
  );
}
