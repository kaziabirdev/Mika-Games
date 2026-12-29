import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Neon Arena: twin-stick arena shooter. Move with WASD, aim with the mouse
// and hold to fire (touch: left stick moves, right stick aims and fires).
// Collect green geoms to raise your multiplier, bomb with Space when
// surrounded. Chasers, wanderers, spinners and weavers swarm in waves.
const W = 760, H = 500;
type Kind = 'chaser' | 'wanderer' | 'spinner' | 'weaver' | 'mini';
interface Enemy { x: number; y: number; vx: number; vy: number; kind: Kind; hp: number; phase: number; r: number }
interface Bullet { x: number; y: number; vx: number; vy: number }
interface Geom { x: number; y: number; vx: number; vy: number; life: number }
interface State {
  px: number; py: number; pvx: number; pvy: number; aim: number; firing: boolean;
  enemies: Enemy[]; bullets: Bullet[]; geoms: Geom[];
  score: number; mult: number; geomsCollected: number; lives: number; bombs: number;
  spawnCd: number; elapsed: number; shootCd: number; invuln: number; kills: number;
  particles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[];
  msg: string; bombFlash: number;
}
const fresh = (): State => ({
  px: W / 2, py: H / 2, pvx: 0, pvy: 0, aim: 0, firing: false,
  enemies: [], bullets: [], geoms: [],
  score: 0, mult: 1, geomsCollected: 0, lives: 3, bombs: 3,
  spawnCd: 0.4, elapsed: 0, shootCd: 0, invuln: 0, kills: 0, particles: [], msg: '', bombFlash: 0,
});
const COLORS: Record<Kind, string> = { chaser: '#f472b6', wanderer: '#38bdf8', spinner: '#a78bfa', weaver: '#fbbf24', mini: '#fb7185' };
const POINTS: Record<Kind, number> = { chaser: 50, wanderer: 25, spinner: 100, weaver: 75, mini: 25 };

export default function NeonArena() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const mouseRef = useRef({ x: W / 2 + 100, y: H / 2, down: false });
  const sticksRef = useRef<{ move?: { id: number; ox: number; oy: number; dx: number; dy: number }; aim?: { id: number; ox: number; oy: number; dx: number; dy: number } }>({});
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, mult: 1, lives: 3, bombs: 3, kills: 0, msg: '' });
  const { best, submit } = useHighScore('neon-arena');
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };

  const bomb = () => {
    const s = stateRef.current;
    if (phaseRef.current !== 'playing' || s.bombs <= 0) return;
    s.bombs--;
    s.bombFlash = 0.45;
    for (const e of s.enemies) burst(s, e.x, e.y, COLORS[e.kind], 8);
    s.score += s.enemies.reduce((a, e) => a + POINTS[e.kind], 0) * s.mult;
    s.kills += s.enemies.length;
    s.enemies = [];
    s.msg = '💣 Bomb! Arena cleared.';
    beep(70, 0.5, 'sawtooth', 0.1);
  };
  const burst = (s: State, x: number, y: number, color: string, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 220;
      s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.5, color });
    }
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    keysRef.current.add(k);
    if (k === ' ' || k === 'b') bomb();
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const toGame = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    const p = toGame(e);
    if (e.pointerType === 'touch') {
      const stick = { id: e.pointerId, ox: p.x, oy: p.y, dx: 0, dy: 0 };
      if (p.x < W / 2 && !sticksRef.current.move) sticksRef.current.move = stick;
      else if (!sticksRef.current.aim) sticksRef.current.aim = stick;
    } else {
      mouseRef.current = { ...p, down: true };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = toGame(e);
    if (e.pointerType === 'touch') {
      for (const key of ['move', 'aim'] as const) {
        const st = sticksRef.current[key];
        if (st && st.id === e.pointerId) {
          const dx = p.x - st.ox, dy = p.y - st.oy;
          const d = Math.hypot(dx, dy);
          const cl = Math.min(1, d / 55);
          st.dx = d > 4 ? (dx / d) * cl : 0;
          st.dy = d > 4 ? (dy / d) * cl : 0;
        }
      }
    } else {
      mouseRef.current.x = p.x; mouseRef.current.y = p.y;
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      if (sticksRef.current.move?.id === e.pointerId) sticksRef.current.move = undefined;
      if (sticksRef.current.aim?.id === e.pointerId) sticksRef.current.aim = undefined;
    } else mouseRef.current.down = false;
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    s.elapsed += dt;
    s.shootCd -= dt; s.invuln -= dt; s.bombFlash = Math.max(0, s.bombFlash - dt);

    // Movement
    let mx = 0, my = 0;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    const moveStick = sticksRef.current.move;
    if (moveStick) { mx += moveStick.dx; my += moveStick.dy; }
    const md = Math.hypot(mx, my);
    if (md > 0.1) {
      const cl = Math.min(1, md);
      s.pvx += (mx / (md || 1)) * cl * 2100 * dt;
      s.pvy += (my / (md || 1)) * cl * 2100 * dt;
    }
    s.pvx *= Math.pow(0.0018, dt); s.pvy *= Math.pow(0.0018, dt);
    const spd = Math.hypot(s.pvx, s.pvy), maxSpd = 318;
    if (spd > maxSpd) { s.pvx = (s.pvx / spd) * maxSpd; s.pvy = (s.pvy / spd) * maxSpd; }
    s.px = Math.max(16, Math.min(W - 16, s.px + s.pvx * dt));
    s.py = Math.max(16, Math.min(H - 16, s.py + s.pvy * dt));

    // Aim + fire
    const aimStick = sticksRef.current.aim;
    if (aimStick && Math.hypot(aimStick.dx, aimStick.dy) > 0.25) {
      s.aim = Math.atan2(aimStick.dy, aimStick.dx);
      s.firing = true;
    } else {
      s.aim = Math.atan2(mouseRef.current.y - s.py, mouseRef.current.x - s.px);
      s.firing = mouseRef.current.down;
    }
    if (s.firing && s.shootCd <= 0) {
      s.shootCd = 0.115;
      const spread = (Math.random() - 0.5) * 0.055;
      s.bullets.push({
        x: s.px + Math.cos(s.aim) * 16, y: s.py + Math.sin(s.aim) * 16,
        vx: Math.cos(s.aim + spread) * 640 + s.pvx * 0.25,
        vy: Math.sin(s.aim + spread) * 640 + s.pvy * 0.25,
      });
      beep(880 + Math.random() * 160, 0.03, 'square', 0.014);
    }

    // Spawning — rate and mix scale with time
    s.spawnCd -= dt;
    const interval = Math.max(0.16, 0.85 - s.elapsed * 0.008);
    if (s.spawnCd <= 0 && s.enemies.length < 90) {
      s.spawnCd = interval * (0.6 + Math.random() * 0.8);
      const roll = Math.random();
      const kind: Kind = roll < 0.42 ? 'chaser' : roll < 0.62 ? 'wanderer' : roll < 0.8 && s.elapsed > 25 ? 'spinner' : s.elapsed > 45 ? 'weaver' : 'chaser';
      // Spawn at edges, away from the player
      let x = 0, y = 0, tries = 0;
      do {
        const edge = Math.floor(Math.random() * 4);
        x = edge === 0 ? 20 : edge === 1 ? W - 20 : Math.random() * W;
        y = edge === 2 ? 20 : edge === 3 ? H - 20 : Math.random() * H;
        tries++;
      } while (Math.hypot(x - s.px, y - s.py) < 190 && tries < 12);
      const a = Math.random() * Math.PI * 2;
      s.enemies.push({
        x, y, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, kind,
        hp: kind === 'spinner' ? 3 : 1, phase: Math.random() * 6.28,
        r: kind === 'spinner' ? 17 : 14,
      });
      burst(s, x, y, COLORS[kind], 5);
    }

    // Enemies
    for (const e of s.enemies) {
      e.phase += dt * 4;
      const dx = s.px - e.x, dy = s.py - e.y, d = Math.hypot(dx, dy) || 1;
      const speedBase = 88 + Math.min(70, s.elapsed * 0.55);
      if (e.kind === 'chaser' || e.kind === 'mini') {
        e.vx += (dx / d) * 260 * dt; e.vy += (dy / d) * 260 * dt;
        const es = Math.hypot(e.vx, e.vy), cap = e.kind === 'mini' ? speedBase * 1.25 : speedBase;
        if (es > cap) { e.vx = (e.vx / es) * cap; e.vy = (e.vy / es) * cap; }
      } else if (e.kind === 'wanderer') {
        e.vx += Math.cos(e.phase * 0.7) * 90 * dt; e.vy += Math.sin(e.phase * 0.9) * 90 * dt;
        const es = Math.hypot(e.vx, e.vy);
        if (es > 105) { e.vx = (e.vx / es) * 105; e.vy = (e.vy / es) * 105; }
      } else if (e.kind === 'spinner') {
        e.vx += (dx / d) * 150 * dt; e.vy += (dy / d) * 150 * dt;
        const es = Math.hypot(e.vx, e.vy);
        if (es > speedBase * 0.72) { e.vx = (e.vx / es) * speedBase * 0.72; e.vy = (e.vy / es) * speedBase * 0.72; }
      } else { // weaver dodges bullets
        let dodgeX = 0, dodgeY = 0;
        for (const b of s.bullets) {
          const bd = Math.hypot(b.x - e.x, b.y - e.y);
          if (bd < 95) { dodgeX += (e.x - b.x) / bd; dodgeY += (e.y - b.y) / bd; }
        }
        e.vx += ((dx / d) * 240 + dodgeX * 620) * dt;
        e.vy += ((dy / d) * 240 + dodgeY * 620) * dt;
        const es = Math.hypot(e.vx, e.vy);
        if (es > speedBase * 1.08) { e.vx = (e.vx / es) * speedBase * 1.08; e.vy = (e.vy / es) * speedBase * 1.08; }
      }
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.x < e.r) { e.x = e.r; e.vx = Math.abs(e.vx); }
      if (e.x > W - e.r) { e.x = W - e.r; e.vx = -Math.abs(e.vx); }
      if (e.y < e.r) { e.y = e.r; e.vy = Math.abs(e.vy); }
      if (e.y > H - e.r) { e.y = H - e.r; e.vy = -Math.abs(e.vy); }
    }

    // Bullets vs enemies
    const keptBullets: Bullet[] = [];
    for (const b of s.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < -10 || b.x > W + 10 || b.y < -10 || b.y > H + 10) continue;
      let dead = false;
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 3) {
          e.hp--; dead = true;
          if (e.hp <= 0) {
            s.score += POINTS[e.kind] * s.mult;
            s.kills++;
            burst(s, e.x, e.y, COLORS[e.kind], 16);
            beep(300 + Math.random() * 240, 0.07, 'triangle', 0.035);
            const geomCount = e.kind === 'spinner' ? 3 : 1;
            for (let i = 0; i < geomCount; i++) {
              const a = Math.random() * Math.PI * 2;
              s.geoms.push({ x: e.x, y: e.y, vx: Math.cos(a) * 70, vy: Math.sin(a) * 70, life: 9 });
            }
            if (e.kind === 'spinner') {
              for (let i = 0; i < 3; i++) {
                const a = (i / 3) * Math.PI * 2 + e.phase;
                s.enemies.push({ x: e.x, y: e.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, kind: 'mini', hp: 1, phase: 0, r: 9 });
              }
            }
          } else burst(s, b.x, b.y, COLORS[e.kind], 4);
          break;
        }
      }
      if (!dead) keptBullets.push(b);
    }
    s.bullets = keptBullets;
    s.enemies = s.enemies.filter((e) => e.hp > 0);

    // Geoms drift, magnet to player, raise multiplier
    const keptGeoms: Geom[] = [];
    for (const g of s.geoms) {
      g.life -= dt;
      const dx = s.px - g.x, dy = s.py - g.y, d = Math.hypot(dx, dy);
      if (d < 130) { g.vx += (dx / d) * 950 * dt; g.vy += (dy / d) * 950 * dt; }
      g.vx *= Math.pow(0.02, dt); g.vy *= Math.pow(0.02, dt);
      g.x += g.vx * dt; g.y += g.vy * dt;
      if (d < 22) {
        s.geomsCollected++;
        const newMult = 1 + Math.floor(s.geomsCollected / 12);
        if (newMult > s.mult) { s.mult = newMult; s.msg = `✨ Multiplier ×${s.mult}!`; sfx.score(); }
        if (s.geomsCollected % 90 === 0) { s.bombs++; s.msg = '💣 Extra bomb earned!'; }
        beep(1180, 0.035, 'sine', 0.02);
        continue;
      }
      if (g.life > 0) keptGeoms.push(g);
    }
    s.geoms = keptGeoms;

    // Player collision
    if (s.invuln <= 0) {
      const hit = s.enemies.some((e) => Math.hypot(e.x - s.px, e.y - s.py) < e.r + 12);
      if (hit) {
        s.lives--;
        burst(s, s.px, s.py, '#f8fafc', 42);
        beep(90, 0.45, 'sawtooth', 0.1);
        if (s.lives <= 0) {
          submit(s.score); sfx.over(); setPhase('over');
          s.msg = `Ship destroyed. Score ${s.score} · ${s.kills} kills · ×${s.mult} multiplier.`;
        } else {
          s.enemies = s.enemies.filter((e) => Math.hypot(e.x - s.px, e.y - s.py) > 150);
          s.mult = 1; s.geomsCollected = 0; s.invuln = 2.4;
          s.msg = `💥 Ship lost! ${s.lives} left — multiplier reset.`;
        }
      }
    }

    s.particles = s.particles.filter((p) => (p.life -= dt) > 0);
    s.particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; });

    setHud({ score: s.score, mult: s.mult, lives: s.lives, bombs: s.bombs, kills: s.kills, msg: s.msg });
    draw();
  });

  const draw = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    ctx.fillStyle = '#030712'; ctx.fillRect(0, 0, W, H);
    // Neon grid
    ctx.strokeStyle = 'rgba(59,130,246,0.22)'; ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(236,72,153,0.75)'; ctx.lineWidth = 2.4;
    ctx.strokeRect(3, 3, W - 6, H - 6);
    if (s.bombFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${s.bombFlash * 1.4})`;
      ctx.fillRect(0, 0, W, H);
    }
    // Geoms
    ctx.fillStyle = '#4ade80';
    ctx.shadowColor = '#4ade80'; ctx.shadowBlur = 9;
    for (const g of s.geoms) {
      ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(performance.now() / 280);
      ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
      ctx.restore();
    }
    ctx.shadowBlur = 0;
    // Enemies
    for (const e of s.enemies) {
      ctx.save(); ctx.translate(e.x, e.y);
      ctx.strokeStyle = COLORS[e.kind]; ctx.fillStyle = COLORS[e.kind] + '33';
      ctx.lineWidth = 2.4; ctx.shadowColor = COLORS[e.kind]; ctx.shadowBlur = 13;
      ctx.beginPath();
      if (e.kind === 'chaser' || e.kind === 'mini') {
        ctx.rotate(e.phase * 0.6);
        ctx.rect(-e.r * 0.78, -e.r * 0.78, e.r * 1.56, e.r * 1.56);
      } else if (e.kind === 'wanderer') {
        ctx.rotate(e.phase * 0.4);
        ctx.moveTo(0, -e.r); ctx.lineTo(e.r, 0); ctx.lineTo(0, e.r); ctx.lineTo(-e.r, 0); ctx.closePath();
      } else if (e.kind === 'spinner') {
        ctx.rotate(e.phase * 1.7);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * e.r, Math.sin(a) * e.r);
          ctx.lineTo(Math.cos(a + 0.65) * e.r * 0.55, Math.sin(a + 0.65) * e.r * 0.55);
          ctx.closePath();
        }
      } else {
        const a = Math.atan2(e.vy, e.vx);
        ctx.rotate(a);
        ctx.moveTo(e.r + 4, 0); ctx.lineTo(-e.r, -e.r * 0.72); ctx.lineTo(-e.r * 0.45, 0); ctx.lineTo(-e.r, e.r * 0.72); ctx.closePath();
      }
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.shadowBlur = 0;
    // Bullets
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.shadowColor = '#facc15'; ctx.shadowBlur = 8;
    for (const b of s.bullets) {
      ctx.beginPath(); ctx.moveTo(b.x - b.vx * 0.016, b.y - b.vy * 0.016); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // Particles
    for (const p of s.particles) {
      ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, p.life * 1.8);
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
    // Player ship
    if (!(s.invuln > 0 && Math.floor(performance.now() / 100) % 2 === 0)) {
      ctx.save(); ctx.translate(s.px, s.py); ctx.rotate(s.aim);
      ctx.strokeStyle = '#f8fafc'; ctx.fillStyle = 'rgba(125,211,252,0.35)';
      ctx.lineWidth = 2.4; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(17, 0); ctx.lineTo(-11, -11); ctx.lineTo(-6, 0); ctx.lineTo(-11, 11); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.shadowBlur = 0;
    }
    // Touch sticks
    for (const st of [sticksRef.current.move, sticksRef.current.aim]) {
      if (!st) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(st.ox, st.oy, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(st.ox + st.dx * 40, st.oy + st.dy * 40, 17, 0, Math.PI * 2); ctx.fill();
    }
  };
  useEffect(() => { draw(); });

  return (
    <div data-testid="neon-arena-board" data-score={hud.score} data-kills={hud.kills} data-lives={hud.lives} data-mult={hud.mult}>
      <Hud items={[['Score', hud.score], ['Best', Math.max(best, hud.score)], ['Multiplier', `×${hud.mult}`], ['Lives', hud.lives], ['Bombs', hud.bombs]]}>
        {phase === 'playing' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} aria-label="Neon Arena play area — WASD to move, mouse to aim, hold to fire"
          className="w-full touch-none rounded-2xl shadow-lg"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55">
            <div className="text-center text-white">
              <div className="text-5xl">✨</div>
              <p className="mt-2 max-w-sm px-4 font-semibold">{phase === 'over' ? hud.msg : 'Twin-stick neon mayhem! WASD to move, mouse to aim, hold to fire. Collect geoms to raise your multiplier.'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {phase === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
        {phase === 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45">
            <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={16} /> Resume</button>
          </div>
        )}
      </div>
      <div className="mt-3 flex justify-center sm:hidden">
        <button type="button" className="btn-primary !px-8 !py-3" onClick={bomb}>💣 Bomb ({hud.bombs})</button>
      </div>
      <p className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">{phase === 'playing' ? hud.msg : ''}</p>
      <p className="text-center text-sm opacity-70">WASD move · mouse aim · hold click to fire · Space = bomb. On touch, left thumb moves and right thumb aims/fires. Green geoms raise your multiplier — dying resets it.</p>
    </div>
  );
}
