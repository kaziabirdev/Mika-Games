import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Mario Bros (1983 arcade style): sewer arena, bump platforms from
// below to flip Shellcreepers and Sidesteppers, then kick them away.
// POW block flips everything (3 uses). Coins bonus, phases rise.
const W = 720, H = 460;
interface Plat { x: number; y: number; w: number; bump: number }
const PLATS: Plat[] = [
  { x: 40, y: 150, w: 210, bump: 0 }, { x: 470, y: 150, w: 210, bump: 0 },
  { x: 215, y: 245, w: 290, bump: 0 },
  { x: 40, y: 340, w: 210, bump: 0 }, { x: 470, y: 340, w: 210, bump: 0 },
  { x: 0, y: 428, w: W, bump: 0 },
];
interface Enemy { x: number; y: number; vx: number; vy: number; kind: 'turtle' | 'crab' | 'fly'; flipped: number; hp: number; onGround: boolean }
interface Coin { x: number; y: number; vx: number; vy: number; onGround: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; pvx: number; pvy: number; face: number; onGround: boolean;
  enemies: Enemy[]; coins: Coin[]; spawnT: number; toSpawn: number; pow: number;
  score: number; lives: number; level: number; kills: number; invuln: number; keys: Set<string>; touch: number; msg: string;
}
const fresh = (): S => ({
  phase: 'ready', px: W / 2, py: 400, pvx: 0, pvy: 0, face: 1, onGround: true,
  enemies: [], coins: [], spawnT: 0, toSpawn: 6, pow: 3,
  score: 0, lives: 3, level: 1, kills: 0, invuln: 0, keys: new Set(), touch: 0,
  msg: 'Bump platforms from below to flip pests, then kick them! POW flips all!',
});
export default function MarioBros() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('mario-bros'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; PLATS.forEach((p) => { p.bump = 0; }); sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'play' && cur.onGround) { cur.pvy = -560; cur.onGround = false; sfx.click(); }
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w' || e.key === ' ') jump();
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.pvx += (move * 265 - cur.pvx) * Math.min(1, dt * (cur.onGround ? 14 : 5));
    if (move) cur.face = Math.sign(move);
    cur.pvy += 1500 * dt;
    const prevY = cur.py;
    cur.px += cur.pvx * dt; cur.py += cur.pvy * dt;
    if (cur.px < -14) cur.px = W + 14; if (cur.px > W + 14) cur.px = -14;
    cur.onGround = false;
    for (const p of PLATS) {
      p.bump = Math.max(0, p.bump - dt * 4);
      if (cur.px > p.x - 12 && cur.px < p.x + p.w + 12) {
        if (cur.pvy >= 0 && prevY + 26 <= p.y + 4 && cur.py + 26 >= p.y) { cur.py = p.y - 26; cur.pvy = 0; cur.onGround = true; }
        else if (cur.pvy < 0 && prevY - 26 >= p.y + 16 && cur.py - 26 <= p.y + 16 && p.y < 420) {
          cur.py = p.y + 42; cur.pvy = 60; p.bump = 1; sfx.hit();
          for (const e of cur.enemies) {
            if (e.onGround && Math.abs(e.y + 18 - p.y) < 6 && e.x > p.x - 10 && e.x < p.x + p.w + 10) {
              if (e.kind === 'crab' && e.hp > 1 && e.flipped <= 0) { e.hp--; e.vx *= 1.6; cur.msg = '🦀 Sidestepper angered — bump it again!'; }
              else { e.flipped = e.flipped > 0 ? 0 : 5; cur.score += 10; sfx.eat(); }
            }
          }
          // POW block sits under the middle platform centre
          if (p.y === 245 && Math.abs(cur.px - W / 2) < 30 && cur.pow > 0) {
            cur.pow--; PLATS.forEach((q) => { q.bump = 1; });
            cur.enemies.forEach((e) => { if (e.onGround) e.flipped = 5; });
            cur.msg = `💥 POW! Everything flipped! (${cur.pow} left)`; sfx.score();
          }
        }
      }
    }
    // spawning from top pipes
    cur.spawnT -= dt;
    if (cur.toSpawn > 0 && cur.spawnT <= 0 && cur.enemies.length < 5) {
      cur.spawnT = Math.max(1.2, 2.6 - cur.level * 0.2); cur.toSpawn--;
      const left = Math.random() < 0.5;
      const kind: Enemy['kind'] = cur.level >= 3 && Math.random() < 0.3 ? 'fly' : cur.level >= 2 && Math.random() < 0.45 ? 'crab' : 'turtle';
      cur.enemies.push({ x: left ? 60 : W - 60, y: 112, vx: (left ? 1 : -1) * (52 + cur.level * 7), vy: 0, kind, flipped: 0, hp: kind === 'crab' ? 2 : 1, onGround: false });
    }
    if (Math.random() < dt * 0.14) cur.coins.push({ x: Math.random() < 0.5 ? 60 : W - 60, y: 112, vx: (Math.random() < 0.5 ? 1 : -1) * 90, vy: 0, onGround: false });
    const stepBody = (b: { x: number; y: number; vx: number; vy: number; onGround: boolean }, half: number) => {
      b.vy += 1400 * dt; const py = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < -14) b.x = W + 14; if (b.x > W + 14) b.x = -14;
      b.onGround = false;
      for (const p of PLATS) {
        if (b.x > p.x - 8 && b.x < p.x + p.w + 8 && b.vy >= 0 && py + half <= p.y + 6 && b.y + half >= p.y) {
          b.y = p.y - half; b.vy = 0; b.onGround = true;
        }
      }
    };
    for (const e of cur.enemies) {
      if (e.flipped > 0) { e.flipped -= dt; if (e.flipped <= 0) { e.vx = Math.sign(e.vx || 1) * (70 + cur.level * 9); cur.msg = 'It flipped back — faster now!'; } }
      else if (e.kind === 'fly') {
        e.x += e.vx * dt; e.y += Math.sin(performance.now() / 280 + e.x / 40) * 46 * dt + 26 * dt;
        if (e.x < -14) e.x = W + 14; if (e.x > W + 14) e.x = -14;
        if (e.y > 400) e.y = 120;
        e.onGround = false;
      } else stepBody(e, 18);
      // player contact
      if (Math.abs(e.x - cur.px) < 42 && Math.abs(e.y - cur.py) < 44) {
        if (e.flipped > 0) {
          e.x = -9999; cur.kills++; cur.score += e.kind === 'crab' ? 300 : 200; sfx.score();
          cur.msg = `👟 Kicked away! +${e.kind === 'crab' ? 300 : 200}`;
        } else if (cur.invuln <= 0) {
          cur.lives--; sfx.over();
          if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `Game over in phase ${cur.level}. Score ${cur.score}.`; }
          else { cur.px = W / 2; cur.py = 400; cur.pvx = 0; cur.pvy = 0; cur.invuln = 2.5; cur.msg = `💀 Ouch! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`; }
        }
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.x > -1000);
    for (const c of cur.coins) {
      stepBody(c, 12);
      if (Math.abs(c.x - cur.px) < 34 && Math.abs(c.y - cur.py) < 40) { c.x = -9999; cur.score += 800; sfx.score(); cur.msg = '🪙 Coin +800!'; }
      if (c.y > 430) c.x = -9999;
    }
    cur.coins = cur.coins.filter((c) => c.x > -1000);
    if (cur.toSpawn <= 0 && cur.enemies.length === 0 && cur.phase === 'play') {
      cur.level++; cur.toSpawn = 5 + cur.level; cur.pow = Math.min(3, cur.pow + 1); cur.score += 500;
      cur.msg = `🎉 Phase ${cur.level}! Sidesteppers need two bumps. Bonus +500.`;
      sfx.win();
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    g.fillStyle = '#111827'; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    g.fillText('🟩', 60, 118); g.fillText('🟩', W - 60, 118);
    g.fillStyle = '#14532d'; g.fillRect(34, 96, 52, 22); g.fillRect(W - 86, 96, 52, 22);
    for (const p of PLATS) {
      const y = p.y - p.bump * 7;
      g.fillStyle = p.y > 420 ? '#7c2d12' : '#b45309'; g.fillRect(p.x, y, p.w, 16);
      g.fillStyle = '#f59e0b'; g.fillRect(p.x, y, p.w, 5);
    }
    // POW block
    if (cur.pow > 0) {
      g.fillStyle = '#2563eb'; g.fillRect(W / 2 - 26, 261, 52, 34);
      g.fillStyle = '#fff'; g.font = 'bold 17px sans-serif'; g.fillText('POW', W / 2, 284);
      g.font = '11px sans-serif'; g.fillText('×' + cur.pow, W / 2, 306);
    }
    g.font = '34px serif';
    for (const c of cur.coins) g.fillText('🪙', c.x, c.y + 12);
    for (const e of cur.enemies) {
      const emoji = e.kind === 'turtle' ? '🐢' : e.kind === 'crab' ? '🦀' : '🪰';
      g.save(); g.translate(e.x, e.y);
      if (e.flipped > 0) g.rotate(Math.PI);
      if (e.vx < 0) g.scale(-1, 1);
      g.fillText(emoji, 0, 13); g.restore();
      if (e.flipped > 0) { g.fillStyle = '#fbbf24'; g.font = 'bold 13px sans-serif'; g.fillText(Math.ceil(e.flipped) + '', e.x, e.y - 26); g.font = '34px serif'; }
    }
    if (cur.invuln <= 0 || Math.floor(performance.now() / 140) % 2 === 0) {
      g.save(); g.translate(cur.px, cur.py); if (cur.face < 0) g.scale(-1, 1);
      g.font = '42px serif'; g.fillText('🧑‍🔧', 0, 16); g.restore();
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Phase ${cur.level} · pests left ${cur.toSpawn + cur.enemies.length}`, 16, 28);
    g.textAlign = 'right'; g.fillText('❤️'.repeat(Math.max(0, cur.lives)), W - 16, 28);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; }, onPointerLeave: () => { ref.current.touch = 0; },
  });
  return (
    <div data-testid="mario-bros-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-level={s.level} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['Phase', s.level], ['Kicked', s.kills], ['POW', s.pow], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" disabled={s.phase !== 'play'} onClick={() => { ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium dark:bg-red-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Mario Bros sewer arena" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🧑‍🔧 Start phase 1</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again ▶</button>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-3">
        <button type="button" aria-label="Move left" className="btn-primary !px-8 !py-4 text-lg" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Jump" className="btn-primary !px-8 !py-4 text-lg" onPointerDown={(e) => { e.preventDefault(); jump(); }}>▲ Jump</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-8 !py-4 text-lg" {...pad(1)}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run (wraps around) · ▲/Space jump · bump from below to flip, touch flipped pests to kick · POW ×3 · crabs need 2 bumps</p>
    </div>
  );
}
