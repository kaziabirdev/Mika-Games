import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Blade Runner Ninja (Strider-style): plasma-blade platformer across neon
// rooftops — cartwheel dash, double jump, robot sentries, 3 stages, boss.
const W = 720, H = 420;
interface Plat { x: number; y: number; w: number }
interface Foe { x: number; y: number; vx: number; hp: number; kind: string; t: number; shootT: number }
interface S {
  x: number; y: number; vx: number; vy: number; face: number; hp: number; score: number;
  stage: number; cam: number; plats: Plat[]; foes: Foe[]; shots: { x: number; y: number; vx: number }[];
  keys: Set<string>; jumps: number; slashT: number; dashT: number; hurtT: number; msg: string; gateX: number; boss: boolean;
}
function stageData(stage: number): { plats: Plat[]; foes: Foe[]; gateX: number } {
  const plats: Plat[] = [{ x: -40, y: 360, w: 420 }];
  let x = 380;
  for (let i = 0; i < 11; i++) {
    const w = 150 + Math.random() * 130;
    plats.push({ x, y: 210 + Math.random() * 150, w });
    x += w + 70 + Math.random() * 60;
  }
  plats.push({ x, y: 360, w: 520 });
  const foes: Foe[] = [];
  for (let i = 1; i < plats.length - 1; i++) {
    const p = plats[i];
    if (i % 2 === 0) foes.push({ x: p.x + p.w / 2, y: p.y - 18, vx: 55 + stage * 12, hp: 2, kind: 'sentry', t: Math.random() * 3, shootT: 1 + Math.random() });
    if (i % 3 === 0) foes.push({ x: p.x + 40, y: p.y - 90, vx: 70, hp: 1, kind: 'drone', t: Math.random() * 3, shootT: 2 });
  }
  if (stage === 3) foes.push({ x: x + 330, y: 316, vx: 90, hp: 18, kind: 'boss', t: 0, shootT: 1 });
  return { plats, foes, gateX: x + 450 };
}
function fresh(stage: number, score: number, hp: number): S {
  const d = stageData(stage);
  return { x: 70, y: 320, vx: 0, vy: 0, face: 1, hp, score, stage, cam: 0, plats: d.plats, foes: d.foes,
    shots: [], keys: new Set(), jumps: 0, slashT: 0, dashT: 0, hurtT: 0, gateX: d.gateX, boss: stage === 3,
    msg: stage === 3 ? 'Stage 3: defeat the 🤖 Blade Golem, then reach the gate!' : `Stage ${stage}: slash through the rooftops to the ⛩️ gate!` };
}
export default function BladeRunnerNinja() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 6));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, hp: 6, stage: 1, foes: 0 });
  const { best, submit } = useHighScore('blade-runner-ninja');
  const start = () => { sRef.current = fresh(1, 0, 6); setPhase('playing'); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      const s = sRef.current;
      if (!e.repeat && (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') && phaseRef.current === 'playing' && s.jumps < 2) {
        s.vy = -520; s.jumps++; sfx.click();
      }
      if (!e.repeat && (e.key.toLowerCase() === 'z' || e.key === ' ') && phaseRef.current === 'playing' && s.slashT <= 0) {
        s.slashT = 0.22; sfx.click();
        for (const f of s.foes) {
          const dx = (f.x - s.x) * s.face;
          if (dx > -10 && dx < 78 && Math.abs(f.y - s.y) < 52) {
            f.hp -= 2;
            if (f.hp <= 0) { s.score += f.kind === 'boss' ? 2000 : f.kind === 'drone' ? 150 : 200; sfx.score(); if (f.kind === 'boss') { s.boss = false; s.msg = '💥 Blade Golem destroyed! Reach the gate!'; } }
          }
        }
        s.foes = s.foes.filter((f) => f.hp > 0);
      }
      if (!e.repeat && e.key.toLowerCase() === 'x' && phaseRef.current === 'playing' && s.dashT <= 0) {
        s.dashT = 0.32; s.vx = s.face * 620; sfx.click();
      }
      s.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && phaseRef.current === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const left = s.keys.has('arrowleft') || s.keys.has('a');
    const right = s.keys.has('arrowright') || s.keys.has('d');
    if (s.dashT > 0) s.dashT -= dt;
    else s.vx = left ? -265 : right ? 265 : 0;
    if (left) s.face = -1; if (right) s.face = 1;
    s.vy += 1450 * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.slashT = Math.max(0, s.slashT - dt); s.hurtT = Math.max(0, s.hurtT - dt);
    let grounded = false;
    for (const p of s.plats) {
      if (s.x > p.x - 12 && s.x < p.x + p.w + 12 && s.vy >= 0 && s.y + 20 >= p.y && s.y + 20 <= p.y + 26) {
        s.y = p.y - 20; s.vy = 0; grounded = true;
      }
    }
    if (grounded) s.jumps = 0;
    s.cam = Math.max(0, Math.min(s.gateX - W + 160, s.x - 240));
    for (const f of s.foes) {
      f.t += dt; f.shootT -= dt;
      if (f.kind === 'drone') { f.x += Math.sin(f.t * 1.6) * 60 * dt; f.y += Math.cos(f.t * 2.4) * 34 * dt; }
      else {
        const plat = s.plats.find((p) => f.x > p.x && f.x < p.x + p.w);
        f.x += f.vx * dt;
        if (plat && (f.x < plat.x + 24 || f.x > plat.x + plat.w - 24)) f.vx *= -1;
        if (f.kind === 'boss' && Math.abs(s.x - f.x) < 420 && f.shootT <= 0) {
          f.shootT = 1.1;
          s.shots.push({ x: f.x - 20, y: f.y - 10, vx: s.x < f.x ? -300 : 300 });
        }
      }
      if (Math.abs(f.x - s.x) < 30 && Math.abs(f.y - s.y) < 36 && s.hurtT <= 0 && s.dashT <= 0) {
        s.hp--; s.hurtT = 1; s.vx = (s.x < f.x ? -1 : 1) * 260; s.vy = -260; sfx.hit();
        s.msg = '💥 Hit! Slash with Z, dash through with X.';
      }
    }
    for (const sh of s.shots) {
      sh.x += sh.vx * dt;
      if (Math.abs(sh.x - s.x) < 18 && Math.abs(sh.y - s.y) < 26 && s.hurtT <= 0) { s.hp--; s.hurtT = 1; sh.x = -9999; sfx.hit(); }
    }
    s.shots = s.shots.filter((sh) => Math.abs(sh.x - s.x) < 900);
    if (s.y > H + 80) { s.hp--; s.x = Math.max(70, s.cam + 90); s.y = 200; s.vy = 0; s.hurtT = 1; s.msg = 'You fell! Watch the gaps.'; }
    if (s.hp <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
    else if (s.x >= s.gateX && !s.boss) {
      if (s.stage >= 3) { s.score += 1500; submit(s.score); setPhase('won'); sfx.win(); }
      else { const k = fresh(s.stage + 1, s.score + 750, Math.min(6, s.hp + 2)); sRef.current = k; sfx.win(); }
    } else if (s.x >= s.gateX && s.boss) { s.x = s.gateX - 30; s.msg = '⛔ The gate is sealed — destroy the Blade Golem!'; }
    const cur = sRef.current;
    setHud({ score: cur.score, hp: Math.max(0, cur.hp), stage: cur.stage, foes: cur.foes.length });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#0f172a'); grad.addColorStop(1, '#312e81');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f8fafc'; g.beginPath(); g.arc(640, 58, 26, 0, 7); g.fill();
    g.fillStyle = '#1e293b';
    for (let i = 0; i < 9; i++) { const bx = ((i * 190 - s.cam * 0.35) % (W + 190) + W + 190) % (W + 190) - 95; g.fillRect(bx, 150 + (i % 3) * 36, 110, 270); }
    g.fillStyle = '#f472b6';
    for (let i = 0; i < 26; i++) g.fillRect((i * 137 - s.cam * 0.35) % W, 190 + (i * 53) % 170, 5, 7);
    for (const p of s.plats) {
      g.fillStyle = '#334155'; g.fillRect(p.x - s.cam, p.y, p.w, 16);
      g.fillStyle = '#22d3ee'; g.fillRect(p.x - s.cam, p.y, p.w, 3);
    }
    g.font = '42px serif'; g.textAlign = 'center';
    g.fillText('⛩️', s.gateX - s.cam, 356);
    for (const f of s.foes) g.fillText(f.kind === 'boss' ? '🤖' : f.kind === 'drone' ? '🛸' : '🦿', f.x - s.cam, f.y + 14);
    const boss = s.foes.find((f) => f.kind === 'boss');
    if (boss) { g.fillStyle = '#450a0a'; g.fillRect(210, 14, 300, 14); g.fillStyle = '#ef4444'; g.fillRect(210, 14, 300 * Math.max(0, boss.hp) / 18, 14); }
    g.fillStyle = '#fda4af';
    for (const sh of s.shots) { g.beginPath(); g.arc(sh.x - s.cam, sh.y, 5, 0, 7); g.fill(); }
    // ninja
    const nx = s.x - s.cam;
    if (!(s.hurtT > 0 && Math.floor(performance.now() / 90) % 2)) {
      g.font = '36px serif'; g.fillText('🥷', nx, s.y + 14);
      if (s.slashT > 0) {
        g.strokeStyle = '#67e8f9'; g.lineWidth = 5;
        g.beginPath(); g.arc(nx + s.face * 16, s.y, 42, s.face > 0 ? -1.1 : 2.0, s.face > 0 ? 0.9 : 4.2); g.stroke();
      }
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
    <div data-testid="blade-ninja-board" data-score={hud.score} data-hp={hud.hp} data-stage={hud.stage} data-foes={hud.foes}>
      <Hud items={[['Score', hud.score], ['Health', '❤️'.repeat(hud.hp)], ['Stage', `${hud.stage}/3`], ['Foes', hud.foes], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' || phase === 'won' ? 'Play again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">
        {phase === 'won' ? `🏆 City liberated! Final score ${hud.score}.` : phase === 'over' ? `💀 The ninja falls — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Blade Runner Ninja game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {btn('ArrowLeft', '◀')}{btn('ArrowRight', '▶')}{btn('ArrowUp', '▲ Jump')}{btn('z', '⚔️ Slash', true)}{btn('x', '💨 Dash', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀▶ run · ▲ jump (twice = double jump) · Z plasma slash · X cartwheel dash (invincible).</p>
    </div>
  );
}
