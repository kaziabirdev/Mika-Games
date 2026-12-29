import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Rastan-style barbarian platformer: sword through skeleton warriors
// and archers across ruined temples, then face the stage guardian.
const W = 720, H = 430, GY = 372;
type Phase = 'ready' | 'play' | 'paused' | 'over';
interface Enemy { x: number; y: number; hp: number; kind: 'skeleton' | 'archer' | 'beast' | 'boss'; t: number; dir: number }
interface Arrow { x: number; y: number; vx: number }
interface S {
  phase: Phase; x: number; y: number; vx: number; vy: number; face: number; onGround: boolean;
  hp: number; lives: number; score: number; kills: number; stage: number; swing: number; inv: number;
  enemies: Enemy[]; arrows: Arrow[]; keys: Set<string>; swingQ: boolean; jumpQ: boolean; msg: string; bossDown: boolean;
}
const WORLD = 2500;
const PLATFORMS: [number, number, number][] = [ // x, y, width (world coords)
  [260, 292, 170], [560, 238, 160], [860, 292, 180], [1180, 232, 170], [1500, 292, 180], [1820, 238, 160],
];
function fresh(stage = 1, score = 0, lives = 3): S {
  const kinds: Enemy['kind'][] = ['skeleton', 'archer', 'skeleton', 'beast', 'archer', 'skeleton', 'beast'];
  return {
    phase: 'play', x: 60, y: GY, vx: 0, vy: 0, face: 1, onGround: true,
    hp: 100, lives, score, kills: 0, stage, swing: 0, inv: 0,
    enemies: [
      ...kinds.map((kind, i) => ({ x: 420 + i * 270, y: GY, hp: kind === 'beast' ? 3 : 2, kind, t: Math.random() * 2, dir: -1 })),
      { x: 2320, y: GY, hp: 14 + stage * 4, kind: 'boss' as const, t: 0, dir: -1 },
    ],
    arrows: [], keys: new Set(), swingQ: false, jumpQ: false, bossDown: false,
    msg: `Stage ${stage}: fight through the temple and slay the guardian at the gate!`,
  };
}

export default function Rastan() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('rastan');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat && e.key === ' ') sRef.current.swingQ = true;
      if (!e.repeat && (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w')) sRef.current.jumpQ = true;
      sRef.current.keys.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  const hurt = (cur: S, dmg: number, why: string) => {
    if (cur.inv > 0) return;
    cur.hp -= dmg; cur.inv = 0.9; sfx.hit();
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) {
        cur.phase = 'over'; cur.msg = `${why} Game over — score ${cur.score}.`;
        submit(cur.score); sfx.over();
      } else {
        cur.hp = 100; cur.x = Math.max(60, cur.x - 220); cur.y = GY;
        cur.msg = `${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      }
    }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = cur.keys;
    cur.inv = Math.max(0, cur.inv - dt);
    cur.swing = Math.max(0, cur.swing - dt);
    const move = (k.has('arrowleft') || k.has('a') ? -1 : 0) + (k.has('arrowright') || k.has('d') ? 1 : 0);
    if (move) cur.face = move;
    cur.vx = move * 235;
    if (cur.jumpQ && cur.onGround) { cur.vy = -560; cur.onGround = false; sfx.click(); }
    cur.jumpQ = false;
    cur.vy += 1450 * dt;
    cur.x = Math.max(24, Math.min(WORLD - 30, cur.x + cur.vx * dt));
    const prevY = cur.y;
    cur.y += cur.vy * dt;
    cur.onGround = false;
    if (cur.y >= GY) { cur.y = GY; cur.vy = 0; cur.onGround = true; }
    for (const [px, py, pw] of PLATFORMS) {
      if (cur.vy >= 0 && prevY <= py + 4 && cur.y >= py && cur.x > px - 14 && cur.x < px + pw + 14) {
        cur.y = py; cur.vy = 0; cur.onGround = true;
      }
    }
    if (cur.swingQ) {
      cur.swingQ = false; cur.swing = 0.28; sfx.click();
      for (const e of cur.enemies) {
        const dx = (e.x - cur.x) * cur.face;
        if (dx > -14 && dx < 122 && Math.abs(e.y - cur.y) < 84) {
          e.hp--; e.x += cur.face * 16; cur.score += 25;
          if (e.hp <= 0) {
            cur.kills++;
            const pts = e.kind === 'boss' ? 2000 : e.kind === 'beast' ? 300 : 150;
            cur.score += pts;
            if (e.kind === 'boss') { cur.bossDown = true; cur.msg = '👹 Guardian slain! Reach the glowing gate!'; }
            else cur.msg = `⚔️ ${e.kind} slain +${pts}`;
            sfx.score();
          }
        }
      }
      cur.enemies = cur.enemies.filter((e) => e.hp > 0);
      // sword cuts arrows
      cur.arrows = cur.arrows.filter((a) => Math.abs(a.x - cur.x) > 80 || Math.abs(a.y - (cur.y - 44)) > 60);
    }
    for (const e of cur.enemies) {
      e.t += dt;
      const dist = cur.x - e.x;
      if (Math.abs(dist) < 460) {
        e.dir = dist >= 0 ? 1 : -1;
        if (e.kind === 'archer') {
          if (e.t > 1.7 && Math.abs(dist) > 130) { e.t = 0; cur.arrows.push({ x: e.x, y: e.y - 52, vx: e.dir * 300 }); }
          if (Math.abs(dist) < 150) e.x -= e.dir * 55 * dt;
        } else {
          const sp = e.kind === 'boss' ? 62 : e.kind === 'beast' ? 96 : 72;
          if (Math.abs(dist) > (e.kind === 'boss' ? 64 : 44)) e.x += e.dir * sp * dt;
          else if (e.t > (e.kind === 'boss' ? 1.1 : 1.4)) {
            e.t = 0;
            if (Math.abs(e.y - cur.y) < 70) hurt(cur, e.kind === 'boss' ? 26 : e.kind === 'beast' ? 18 : 13, e.kind === 'boss' ? '👹 The guardian smashed you!' : `💀 The ${e.kind} struck you!`);
          }
        }
      }
    }
    for (const a of cur.arrows) {
      a.x += a.vx * dt;
      if (Math.abs(a.x - cur.x) < 24 && Math.abs(a.y - (cur.y - 44)) < 46) { a.x = -9999; hurt(cur, 12, '🏹 An arrow hit you!'); }
    }
    cur.arrows = cur.arrows.filter((a) => a.x > -100 && a.x < WORLD + 100);
    if (cur.bossDown && cur.x > WORLD - 90) {
      const next = fresh(cur.stage + 1, cur.score + 1000, cur.lives);
      next.kills = cur.kills;
      next.msg = `🎉 Stage clear! +1000. Stage ${next.stage} — tougher guardians!`;
      sRef.current = next; sfx.win();
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const cam = Math.max(0, Math.min(WORLD - W, cur.x - W / 2));
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#451a03'); grad.addColorStop(0.65, '#7c2d12'); grad.addColorStop(1, '#431407');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '44px serif'; g.textAlign = 'center';
    for (let i = 0; i < 8; i++) {
      const x = i * 340 - (cam * 0.4 % 340);
      g.globalAlpha = 0.5; g.fillText('🏛️', x, 150); g.globalAlpha = 1;
    }
    g.fillStyle = '#57534e'; g.fillRect(0, GY, W, H - GY);
    g.fillStyle = '#78716c'; g.fillRect(0, GY, W, 8);
    for (const [px, py, pw] of PLATFORMS) {
      g.fillStyle = '#a8a29e'; g.beginPath(); g.roundRect(px - cam, py, pw, 16, 5); g.fill();
      g.fillStyle = '#78716c'; g.fillRect(px - cam + 10, py + 16, 14, GY - py - 16); g.fillRect(px - cam + pw - 24, py + 16, 14, GY - py - 16);
    }
    // gate
    const gx = WORLD - 70 - cam;
    g.font = '64px serif'; g.fillText(cur.bossDown ? '🌟' : '🚪', gx, GY - 8);
    g.font = '15px sans-serif'; g.fillStyle = '#fde68a'; g.fillText(cur.bossDown ? 'EXIT' : 'GUARDED', gx, GY - 76);
    const emoji: Record<Enemy['kind'], string> = { skeleton: '💀', archer: '🏹', beast: '🦁', boss: '👹' };
    for (const e of cur.enemies) {
      g.font = e.kind === 'boss' ? '76px serif' : '46px serif';
      g.fillText(emoji[e.kind], e.x - cam, e.y - 4);
      if (e.kind === 'boss') {
        g.fillStyle = '#00000088'; g.fillRect(e.x - cam - 55, e.y - 112, 110, 12);
        g.fillStyle = '#ef4444'; g.fillRect(e.x - cam - 53, e.y - 110, 106 * Math.max(0, e.hp) / (14 + cur.stage * 4), 8);
      }
    }
    g.strokeStyle = '#fde68a'; g.lineWidth = 3;
    for (const a of cur.arrows) { g.beginPath(); g.moveTo(a.x - cam - Math.sign(a.vx) * 16, a.y); g.lineTo(a.x - cam, a.y); g.stroke(); }
    if (!(cur.inv > 0 && Math.floor(cur.inv * 12) % 2)) {
      g.font = '52px serif';
      g.fillText('🦸', cur.x - cam, cur.y - 4);
      if (cur.swing > 0) {
        g.strokeStyle = '#e2e8f0'; g.lineWidth = 6;
        g.beginPath(); g.arc(cur.x - cam, cur.y - 44, 62, cur.face > 0 ? -1.1 : Math.PI - 0.4, cur.face > 0 ? 0.5 : Math.PI + 1.1); g.stroke();
      }
    }
    g.textAlign = 'left';
  };
  useEffect(draw);

  const press = (key: string, down: boolean) => { if (down) s.keys.add(key); else s.keys.delete(key); };
  return (
    <div data-testid="rastan-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-hp={Math.max(0, Math.ceil(s.hp))} data-stage={s.stage} data-progress={Math.round((s.x / WORLD) * 100)}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['HP', `${Math.max(0, Math.ceil(s.hp))}`], ['Lives', '🦸'.repeat(Math.max(0, s.lives)) || '—']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-2 h-3 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><div className="h-full bg-red-500 transition-all" style={{ width: `${Math.max(0, s.hp)}%` }} /></div>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => press('arrowleft', true)} onPointerUp={() => press('arrowleft', false)} onPointerLeave={() => press('arrowleft', false)}>◀ Run</button>
        <button type="button" className="btn-secondary" onPointerDown={() => press('arrowright', true)} onPointerUp={() => press('arrowright', false)} onPointerLeave={() => press('arrowright', false)}>Run ▶</button>
        <button type="button" className="btn-secondary" onPointerDown={() => { s.jumpQ = true; }}>▲ Jump</button>
        <button type="button" className="btn-primary" onPointerDown={() => { s.swingQ = true; }}>⚔️ Sword</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump · Space sword (cuts arrows too) · slay the guardian, then reach the gate.</p>
    </div>
  );
}
