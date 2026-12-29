import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Canvas space shooter: waves, 3 enemy types, power-ups (double shot / shield / life), lives.
const W = 480, H = 560;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: number; t: number }
interface Bullet { x: number; y: number; vx: number; vy: number; foe?: boolean }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }

export default function SpaceShooter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [wave, setWave] = useState(1);
  const { best, submit } = useHighScore('space-shooter');
  const st = useRef({
    px: W / 2, py: H - 60, keys: new Set<string>(), firing: false, cool: 0,
    enemies: [] as Ent[], bullets: [] as Bullet[], parts: [] as Particle[],
    power: [] as Ent[], stars: Array.from({ length: 90 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 2 + 0.4 })),
    spawn: 0, toSpawn: 8, wave: 1, score: 0, lives: 3, double: 0, shield: 0, invuln: 0, shake: 0,
  });
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    const s = st.current;
    Object.assign(s, { px: W / 2, py: H - 60, enemies: [], bullets: [], parts: [], power: [], spawn: 0, toSpawn: 8, wave: 1, score: 0, lives: 3, double: 0, shield: 0, invuln: 0, shake: 0, cool: 0 });
    setScore(0); setLives(3); setWave(1);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0b0620'); grad.addColorStop(1, '#1e1040');
    ctx.fillStyle = grad; ctx.fillRect(-10, -10, W + 20, H + 20);
    ctx.fillStyle = '#fff';
    for (const star of s.stars) { ctx.globalAlpha = 0.35 + star.s / 3; ctx.fillRect(star.x, star.y, star.s, star.s * 2.4); }
    ctx.globalAlpha = 1;
    // power-ups
    ctx.font = '22px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of s.power) ctx.fillText(['⚡', '🛡️', '❤️'][p.kind], p.x, p.y);
    // enemies
    for (const e of s.enemies) {
      ctx.font = `${e.kind === 2 ? 44 : 34}px serif`;
      ctx.fillText(['👾', '🛸', '👽'][e.kind], e.x, e.y);
      if (e.hp > 1) { ctx.fillStyle = '#f43f5e'; ctx.fillRect(e.x - 16, e.y - 26, 32 * (e.hp / (e.kind === 2 ? 8 : 3)), 4); }
    }
    // bullets
    for (const b of s.bullets) {
      ctx.fillStyle = b.foe ? '#fb7185' : '#facc15';
      ctx.beginPath(); ctx.roundRect(b.x - 2.5, b.y - 8, 5, 14, 3); ctx.fill();
    }
    // particles
    for (const p of s.parts) { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    // player ship
    if (!(s.invuln > 0 && Math.floor(s.invuln * 10) % 2 === 0)) {
      ctx.font = '42px serif';
      ctx.fillText('🚀', s.px, s.py);
      if (s.shield > 0) { ctx.strokeStyle = 'rgba(56,189,248,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s.px, s.py, 34, 0, 7); ctx.stroke(); }
    }
    ctx.restore();
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const boom = (x: number, y: number, color: string) => {
      for (let i = 0; i < 16; i++) { const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 140; st.current.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.7, color }); }
    };
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const s = st.current;
      for (const star of s.stars) { star.y += (30 + star.s * 45) * dt; if (star.y > H) { star.y = -4; star.x = Math.random() * W; } }
      const spd = 330;
      if (s.keys.has('arrowleft') || s.keys.has('a')) s.px -= spd * dt;
      if (s.keys.has('arrowright') || s.keys.has('d')) s.px += spd * dt;
      if (s.keys.has('arrowup') || s.keys.has('w')) s.py -= spd * dt;
      if (s.keys.has('arrowdown') || s.keys.has('s')) s.py += spd * dt;
      s.px = Math.max(24, Math.min(W - 24, s.px)); s.py = Math.max(H * 0.35, Math.min(H - 30, s.py));
      s.cool -= dt; s.double = Math.max(0, s.double - dt); s.shield = Math.max(0, s.shield - dt);
      s.invuln = Math.max(0, s.invuln - dt); s.shake = Math.max(0, s.shake - dt * 22);
      if ((s.firing || s.keys.has(' ')) && s.cool <= 0) {
        s.cool = 0.16;
        if (s.double > 0) s.bullets.push({ x: s.px - 13, y: s.py - 22, vx: -35, vy: -560 }, { x: s.px + 13, y: s.py - 22, vx: 35, vy: -560 });
        else s.bullets.push({ x: s.px, y: s.py - 26, vx: 0, vy: -600 });
        sfx.click();
      }
      // spawning / waves
      s.spawn -= dt;
      if (s.toSpawn > 0 && s.spawn <= 0) {
        s.spawn = Math.max(0.35, 1.05 - s.wave * 0.07); s.toSpawn--;
        const kind = Math.random() < 0.12 + s.wave * 0.01 ? 2 : Math.random() < 0.4 ? 1 : 0;
        s.enemies.push({ x: 36 + Math.random() * (W - 72), y: -30, vx: 0, vy: 55 + s.wave * 9 + Math.random() * 35, hp: kind === 2 ? 8 : kind === 1 ? 3 : 1, kind, t: Math.random() * 6 });
      }
      if (s.toSpawn === 0 && !s.enemies.length) {
        s.wave++; setWave(s.wave); s.toSpawn = 8 + s.wave * 3; s.score += 100; setScore(s.score); sfx.score();
      }
      for (const e of s.enemies) {
        e.t += dt; e.y += e.vy * dt;
        if (e.kind === 1) e.x += Math.sin(e.t * 3.2) * 95 * dt;
        if (e.kind === 2 && Math.random() < dt * 0.55) s.bullets.push({ x: e.x, y: e.y + 20, vx: (s.px - e.x) * 0.55, vy: 240, foe: true });
      }
      s.enemies = s.enemies.filter((e) => e.y < H + 40);
      for (const b of s.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
      // bullet vs enemy
      s.bullets = s.bullets.filter((b) => {
        if (b.y < -20 || b.y > H + 20) return false;
        if (!b.foe) {
          const e = s.enemies.find((en) => Math.hypot(en.x - b.x, en.y - b.y) < (en.kind === 2 ? 32 : 24));
          if (e) {
            e.hp--;
            if (e.hp <= 0) {
              s.enemies = s.enemies.filter((en) => en !== e);
              s.score += [50, 100, 300][e.kind]; setScore(s.score); boom(e.x, e.y, '#f59e0b'); sfx.hit();
              if (Math.random() < 0.16) s.power.push({ x: e.x, y: e.y, vx: 0, vy: 95, hp: 1, kind: Math.floor(Math.random() * 3), t: 0 });
            }
            return false;
          }
        }
        return true;
      });
      // power-ups
      for (const p of s.power) p.y += p.vy * dt;
      s.power = s.power.filter((p) => {
        if (Math.hypot(p.x - s.px, p.y - s.py) < 36) {
          if (p.kind === 0) s.double = 12; else if (p.kind === 1) s.shield = 10; else { s.lives = Math.min(5, s.lives + 1); setLives(s.lives); }
          sfx.score(); return false;
        }
        return p.y < H + 30;
      });
      // player hit
      const hurt = () => {
        if (s.shield > 0) { s.shield = 0; s.invuln = 1.2; sfx.hit(); return; }
        s.lives--; setLives(s.lives); s.shake = 14; boom(s.px, s.py, '#38bdf8'); sfx.over();
        if (s.lives <= 0) { setStatus('over'); submit(s.score); } else s.invuln = 2;
      };
      if (s.invuln <= 0) {
        const e = s.enemies.find((en) => Math.hypot(en.x - s.px, en.y - s.py) < 36);
        if (e) { s.enemies = s.enemies.filter((en) => en !== e); boom(e.x, e.y, '#f43f5e'); hurt(); }
        else {
          const b = s.bullets.find((bb) => bb.foe && Math.hypot(bb.x - s.px, bb.y - s.py) < 24);
          if (b) { s.bullets = s.bullets.filter((bb) => bb !== b); hurt(); }
        }
      }
      for (const p of s.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      s.parts = s.parts.filter((p) => p.life > 0);
      draw();
      if (statusRef.current === 'playing') raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, submit]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      st.current.keys.add(k);
      if (k === 'p') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const pointer = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    st.current.px = ((e.clientX - rect.left) / rect.width) * W;
    st.current.py = Math.max(H * 0.35, ((e.clientY - rect.top) / rect.height) * H);
  };
  const start = () => { if (status === 'over') reset(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', '❤️'.repeat(Math.max(0, lives)) || '0'], ['Wave', wave]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[480px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="shooter-board" role="img" aria-label="Space shooter game"
          className="game-canvas w-full cursor-crosshair rounded-2xl shadow-lg"
          onPointerMove={(e) => { if (e.pointerType === 'mouse' || st.current.firing) pointer(e); }}
          onPointerDown={(e) => { pointer(e); st.current.firing = true; if (statusRef.current === 'ready') start(); }}
          onPointerUp={() => { st.current.firing = false; }} onPointerLeave={() => { st.current.firing = false; }} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-2xl font-black">{status === 'over' ? `Game over — ${score} points` : status === 'paused' ? 'Paused' : 'Defend the galaxy!'}</p>
              <p className="mt-1 text-sm opacity-85">Move with mouse, touch or arrows · hold to shoot · grab ⚡ 🛡️ ❤️</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
