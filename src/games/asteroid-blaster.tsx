import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

const W = 680, H = 500;
interface Rock { x: number; y: number; vx: number; vy: number; r: number; size: number; rot: number; vr: number; shape: number[] }
interface Bullet { x: number; y: number; vx: number; vy: number; life: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }

const wrap = (v: number, max: number) => (v < -30 ? max + 30 : v > max + 30 ? -30 : v);
function makeRock(x: number, y: number, size: number, speedMul = 1): Rock {
  const a = Math.random() * Math.PI * 2;
  const sp = (34 + Math.random() * 46) * speedMul * (size === 3 ? 0.8 : size === 2 ? 1.15 : 1.5);
  return {
    x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
    r: size === 3 ? 44 : size === 2 ? 27 : 15, size,
    rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 1.6,
    shape: Array.from({ length: 11 }, () => 0.72 + Math.random() * 0.42),
  };
}

export default function AsteroidBlaster() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [wave, setWave] = useState(1);
  const { best, submit } = useHighScore('asteroid-blaster');
  const keys = useRef<Set<string>>(new Set());
  const g = useRef({
    x: W / 2, y: H / 2, vx: 0, vy: 0, angle: -Math.PI / 2, invuln: 0, fireCd: 0,
    rocks: [] as Rock[], bullets: [] as Bullet[], particles: [] as Particle[],
    stars: Array.from({ length: 110 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.8 + 0.4 })),
    thrusting: false,
  });

  const spawnWave = useCallback((w: number) => {
    const s = g.current;
    s.rocks = [];
    const n = 3 + w;
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0;
      do { x = Math.random() * W; y = Math.random() * H; } while (Math.hypot(x - W / 2, y - H / 2) < 150);
      s.rocks.push(makeRock(x, y, 3, 1 + w * 0.07));
    }
  }, []);
  const resetShip = () => { const s = g.current; s.x = W / 2; s.y = H / 2; s.vx = 0; s.vy = 0; s.angle = -Math.PI / 2; s.invuln = 2.5; };

  useEffect(() => { spawnWave(1); draw(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { submit(score); }, [score, submit]);

  const start = () => {
    if (state === 'over') { setScore(0); setLives(3); setWave(1); spawnWave(1); resetShip(); }
    setState('playing'); sfx.click();
  };
  const restart = () => { setScore(0); setLives(3); setWave(1); spawnWave(1); resetShip(); g.current.bullets = []; setState('playing'); };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      keys.current.add(e.key.toLowerCase());
      if (e.key === 'p' || e.key === 'P') setState((s) => (s === 'playing' ? 'paused' : s));
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const explode = (x: number, y: number, color: string, n = 16) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * 150;
      g.current.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + Math.random() * 0.5, color });
    }
  };

  const update = (dt: number) => {
    const s = g.current, k = keys.current;
    if (k.has('arrowleft') || k.has('a')) s.angle -= 3.6 * dt;
    if (k.has('arrowright') || k.has('d')) s.angle += 3.6 * dt;
    s.thrusting = k.has('arrowup') || k.has('w') || k.has('thrust');
    if (s.thrusting) {
      s.vx += Math.cos(s.angle) * 260 * dt;
      s.vy += Math.sin(s.angle) * 260 * dt;
      if (Math.random() < 0.5) s.particles.push({ x: s.x - Math.cos(s.angle) * 14, y: s.y - Math.sin(s.angle) * 14, vx: -Math.cos(s.angle) * 90 + (Math.random() - 0.5) * 40, vy: -Math.sin(s.angle) * 90 + (Math.random() - 0.5) * 40, life: 0.35, color: '#fb923c' });
    }
    s.vx *= Math.pow(0.55, dt); s.vy *= Math.pow(0.55, dt);
    s.x = wrap(s.x + s.vx * dt, W); s.y = wrap(s.y + s.vy * dt, H);
    if (s.invuln > 0) s.invuln -= dt;
    s.fireCd -= dt;
    if ((k.has(' ') || k.has('fire')) && s.fireCd <= 0) {
      s.fireCd = 0.16;
      s.bullets.push({ x: s.x + Math.cos(s.angle) * 16, y: s.y + Math.sin(s.angle) * 16, vx: Math.cos(s.angle) * 460 + s.vx, vy: Math.sin(s.angle) * 460 + s.vy, life: 0.85 });
      beep(920, 0.05, 'square', 0.025);
    }
    if (k.has('shift') || k.has('hyperspace')) {
      k.delete('shift'); k.delete('hyperspace');
      explode(s.x, s.y, '#a78bfa', 10);
      s.x = 60 + Math.random() * (W - 120); s.y = 60 + Math.random() * (H - 120); s.vx = 0; s.vy = 0; s.invuln = Math.max(s.invuln, 1);
      sfx.click();
    }
    s.bullets = s.bullets.filter((b) => (b.life -= dt) > 0);
    s.bullets.forEach((b) => { b.x = wrap(b.x + b.vx * dt, W); b.y = wrap(b.y + b.vy * dt, H); });
    s.particles = s.particles.filter((p) => (p.life -= dt) > 0);
    s.particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; });
    for (const r of s.rocks) { r.x = wrap(r.x + r.vx * dt, W); r.y = wrap(r.y + r.vy * dt, H); r.rot += r.vr * dt; }

    // Bullets vs rocks
    const deadBullets = new Set<Bullet>(), deadRocks = new Set<Rock>(), spawned: Rock[] = [];
    for (const b of s.bullets) for (const r of s.rocks) {
      if (deadRocks.has(r)) continue;
      if (Math.hypot(b.x - r.x, b.y - r.y) < r.r) {
        deadBullets.add(b); deadRocks.add(r);
        setScore((v) => v + (r.size === 3 ? 20 : r.size === 2 ? 50 : 100));
        explode(r.x, r.y, '#c4b5fd', r.size * 7);
        beep(r.size === 3 ? 140 : 220, 0.12, 'sawtooth', 0.04);
        if (r.size > 1) { spawned.push(makeRock(r.x, r.y, r.size - 1), makeRock(r.x, r.y, r.size - 1)); }
        break;
      }
    }
    s.bullets = s.bullets.filter((b) => !deadBullets.has(b));
    s.rocks = [...s.rocks.filter((r) => !deadRocks.has(r)), ...spawned];
    if (s.rocks.length === 0) {
      const w = wave + 1; setWave(w); spawnWave(w); resetShip(); sfx.win(); draw(); return;
    }
    // Ship vs rocks
    if (s.invuln <= 0) {
      for (const r of s.rocks) {
        if (Math.hypot(s.x - r.x, s.y - r.y) < r.r * 0.85 + 9) {
          explode(s.x, s.y, '#facc15', 30); sfx.over();
          if (lives <= 1) { setLives(0); setState('over'); }
          else { setLives((l) => l - 1); resetShip(); }
          break;
        }
      }
    }
    draw();
  };
  useRaf(state === 'playing', update);
  useEffect(() => { draw(); /* eslint-disable-next-line */ }, [state, score]);

  function draw() {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = g.current;
    ctx.fillStyle = '#050510'; ctx.fillRect(0, 0, W, H);
    for (const st of s.stars) { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(st.x, st.y, st.s, st.s); }
    for (const r of s.rocks) {
      ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot);
      ctx.beginPath();
      r.shape.forEach((m, i) => {
        const a = (i / r.shape.length) * Math.PI * 2;
        const x = Math.cos(a) * r.r * m, y = Math.sin(a) * r.r * m;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = '#292524'; ctx.fill();
      ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#fde047';
    for (const b of s.bullets) { ctx.beginPath(); ctx.arc(b.x, b.y, 3, 0, Math.PI * 2); ctx.fill(); }
    for (const p of s.particles) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
    ctx.globalAlpha = 1;
    // Ship (blink while invulnerable)
    if (state !== 'over' && !(s.invuln > 0 && Math.floor(performance.now() / 140) % 2 === 0)) {
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
      if (s.thrusting && state === 'playing') {
        ctx.fillStyle = '#f97316';
        ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(-24 - Math.random() * 10, 0); ctx.lineTo(-12, -6); ctx.closePath(); ctx.fill();
      }
      ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-12, 11); ctx.lineTo(-7, 0); ctx.lineTo(-12, -11); ctx.closePath();
      ctx.fillStyle = '#0f172a'; ctx.fill();
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2.2; ctx.stroke();
      ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(4, 0, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (state !== 'playing') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 34px system-ui';
      ctx.fillText(state === 'over' ? 'Game Over' : state === 'paused' ? 'Paused' : 'Asteroid Blaster', W / 2, H / 2 - 10);
      ctx.font = '16px system-ui';
      ctx.fillText(state === 'over' ? `Score ${score} · Wave ${wave} — press Play to retry` : '◀ ▶ rotate · ▲ thrust · Space fire · Shift hyperspace', W / 2, H / 2 + 26);
    }
  }

  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key),
    onPointerLeave: () => keys.current.delete(key),
    onPointerCancel: () => keys.current.delete(key),
  });
  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', '🚀'.repeat(Math.max(0, lives)) || '0'], ['Wave', wave], ['Rocks', g.current.rocks.length]]}>
        {state === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setState('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={start}><Play size={15} /> Play</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[680px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="asteroid-board"
          className="game-canvas h-auto w-full rounded-2xl shadow-lg ring-1 ring-violet-500/40" aria-label="Asteroid Blaster game board" />
      </div>
      <div className="mx-auto mt-4 flex max-w-[680px] items-center justify-between gap-2 sm:hidden" aria-label="Touch controls">
        <div className="flex gap-2">
          <button type="button" className="btn-secondary !px-5 !py-4" aria-label="Rotate left" {...hold('arrowleft')}>◀</button>
          <button type="button" className="btn-secondary !px-5 !py-4" aria-label="Rotate right" {...hold('arrowright')}>▶</button>
        </div>
        <button type="button" className="btn-secondary !px-5 !py-4" aria-label="Hyperspace" {...hold('hyperspace')}>✦</button>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary !px-5 !py-4" aria-label="Thrust" {...hold('thrust')}>▲</button>
          <button type="button" className="btn-primary !px-5 !py-4" aria-label="Fire" {...hold('fire')}>●</button>
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Big rocks split into medium, then small. Small rocks score 100! Shift = hyperspace escape.</p>
    </div>
  );
}
