import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Lunar Lander: rotate and burn your main engine against moon gravity.
// Touch down gently and upright on a marked pad — narrow pads pay more.
// Fuel is precious, wind picks up on later levels, you have 3 landers.
const W = 760, H = 480;
interface Pad { x1: number; x2: number; y: number; mult: number }
interface State {
  x: number; y: number; vx: number; vy: number; angle: number; fuel: number;
  terrain: { x: number; y: number }[]; pads: Pad[];
  score: number; level: number; lives: number; wind: number;
  status: 'flying' | 'landed' | 'crashed'; timer: number; msg: string; thrusting: boolean;
  particles: { x: number; y: number; vx: number; vy: number; life: number }[];
}
function makeTerrain(level: number): { terrain: { x: number; y: number }[]; pads: Pad[] } {
  const pts: { x: number; y: number }[] = [];
  let y = 350 + Math.random() * 40;
  for (let x = 0; x <= W; x += 38) {
    y = Math.max(300, Math.min(445, y + (Math.random() - 0.5) * (46 + level * 8)));
    pts.push({ x, y });
  }
  const pads: Pad[] = [];
  const padDefs = [{ at: 0.16, w: 86, mult: 2 }, { at: 0.5, w: 62, mult: 3 }, { at: 0.83, w: 44, mult: 5 }];
  for (const def of padDefs) {
    const cx = W * def.at + (Math.random() - 0.5) * 50;
    const x1 = cx - def.w / 2, x2 = cx + def.w / 2;
    const py = 372 + Math.random() * 52;
    pads.push({ x1, x2, y: py, mult: def.mult });
    for (const p of pts) if (p.x >= x1 - 38 && p.x <= x2 + 38) {
      const d = p.x < x1 ? x1 - p.x : p.x > x2 ? p.x - x2 : 0;
      p.y = d === 0 ? py : p.y + (py - p.y) * Math.max(0, 1 - d / 76);
    }
  }
  return { terrain: pts, pads };
}
const terrainY = (s: State, x: number) => {
  const t = s.terrain;
  for (let i = 0; i < t.length - 1; i++) {
    if (x >= t[i].x && x <= t[i + 1].x) {
      const f = (x - t[i].x) / (t[i + 1].x - t[i].x);
      return t[i].y + (t[i + 1].y - t[i].y) * f;
    }
  }
  return t[t.length - 1].y;
};
const fresh = (level = 1, score = 0, lives = 3): State => {
  const { terrain, pads } = makeTerrain(level);
  return {
    x: 90 + Math.random() * 120, y: 62, vx: 34, vy: 6, angle: 0,
    fuel: Math.max(520, 900 - level * 45), terrain, pads,
    score, level, lives, wind: level >= 2 ? (Math.random() - 0.5) * 7 * level : 0,
    status: 'flying', timer: 0, msg: '', thrusting: false, particles: [],
  };
};
const STARS = Array.from({ length: 90 }, (_, i) => ({ x: (i * 149) % W, y: (i * 67) % 280, r: (i % 3) * 0.5 + 0.5 }));

export default function LunarLander() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, level: 1, lives: 3, fuel: 855, vs: 0, hs: 0, msg: '' });
  const { best, submit } = useHighScore('lunar-lander');
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    keysRef.current.add(k);
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keysRef.current.add(k); },
    onPointerUp: () => keysRef.current.delete(k),
    onPointerLeave: () => keysRef.current.delete(k),
    onPointerCancel: () => keysRef.current.delete(k),
  });

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    if (s.status !== 'flying') {
      s.timer -= dt;
      s.particles = s.particles.filter((p) => (p.life -= dt) > 0);
      s.particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; });
      if (s.timer <= 0) {
        if (s.status === 'landed') {
          const next = fresh(s.level + 1, s.score, s.lives);
          next.msg = `Level ${next.level}${next.wind ? ` — wind ${next.wind > 0 ? '→' : '←'} ${Math.abs(next.wind).toFixed(0)}` : ''}`;
          stateRef.current = next;
        } else if (s.lives > 0) {
          const next = fresh(s.level, s.score, s.lives);
          next.msg = `${s.lives} lander${s.lives > 1 ? 's' : ''} left — easy does it.`;
          stateRef.current = next;
        } else {
          submit(s.score); setPhase('over');
        }
      }
      setHud({ score: s.score, level: s.level, lives: s.lives, fuel: Math.round(s.fuel), vs: 0, hs: 0, msg: s.msg });
      draw();
      return;
    }

    const rot = 1.9 * dt;
    if (keys.has('arrowleft') || keys.has('a')) s.angle -= rot;
    if (keys.has('arrowright') || keys.has('d')) s.angle += rot;
    s.angle = Math.max(-1.35, Math.min(1.35, s.angle));
    const gravity = 25 + s.level * 1.2;
    s.vy += gravity * dt;
    s.vx += s.wind * dt;
    s.thrusting = (keys.has('arrowup') || keys.has('w') || keys.has(' ')) && s.fuel > 0;
    if (s.thrusting) {
      const power = 62;
      s.vx += Math.sin(s.angle) * power * dt;
      s.vy -= Math.cos(s.angle) * power * dt;
      s.fuel = Math.max(0, s.fuel - 115 * dt);
      if (Math.random() < 0.75) {
        s.particles.push({
          x: s.x - Math.sin(s.angle) * 16, y: s.y + Math.cos(s.angle) * 16,
          vx: -Math.sin(s.angle) * 90 + (Math.random() - 0.5) * 26,
          vy: Math.cos(s.angle) * 90 + (Math.random() - 0.5) * 26, life: 0.45,
        });
      }
      if (Math.random() < 0.3) beep(72, 0.07, 'sawtooth', 0.02);
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.x < 14) { s.x = 14; s.vx = Math.max(0, s.vx); }
    if (s.x > W - 14) { s.x = W - 14; s.vx = Math.min(0, s.vx); }
    if (s.y < 16) { s.y = 16; s.vy = Math.max(0, s.vy); }
    s.particles = s.particles.filter((p) => (p.life -= dt) > 0);
    s.particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; });

    const groundY = terrainY(s, s.x);
    if (s.y + 13 >= groundY) {
      const pad = s.pads.find((p) => s.x >= p.x1 + 6 && s.x <= p.x2 - 6 && Math.abs(groundY - p.y) < 3);
      const gentle = Math.abs(s.vx) <= 15 && s.vy <= 21 && Math.abs(s.angle) <= 0.14;
      s.y = groundY - 13;
      if (pad && gentle) {
        const pts = pad.mult * 100 + Math.round(s.fuel / 4);
        s.score += pts;
        s.status = 'landed'; s.timer = 2.2; s.angle = 0; s.vx = 0; s.vy = 0;
        s.msg = `🎉 Touchdown on the ×${pad.mult} pad! +${pts} (fuel bonus included)`;
        sfx.win();
      } else {
        s.status = 'crashed'; s.timer = 2.2; s.lives--;
        const why = !pad ? 'You hit rough terrain — land on a marked pad.' : Math.abs(s.angle) > 0.14 ? 'Too tilted — level the lander.' : s.vy > 21 ? 'Too fast vertically — burn earlier.' : 'Too much sideways drift.';
        s.msg = `💥 Crashed! ${why}`;
        for (let i = 0; i < 42; i++) {
          const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * 130;
          s.particles.push({ x: s.x, y: s.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.7 + Math.random() * 0.6 });
        }
        beep(80, 0.4, 'sawtooth', 0.08); sfx.over();
      }
    }
    setHud({ score: s.score, level: s.level, lives: s.lives, fuel: Math.round(s.fuel), vs: Math.round(s.vy), hs: Math.round(s.vx), msg: s.msg });
    draw();
  });

  const draw = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#020617'); sky.addColorStop(1, '#172554');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const st of STARS) { ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill(); }
    // Earth
    const eg = ctx.createRadialGradient(688, 54, 4, 700, 64, 30);
    eg.addColorStop(0, '#7dd3fc'); eg.addColorStop(0.6, '#2563eb'); eg.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(700, 64, 27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(52,211,153,0.8)';
    ctx.beginPath(); ctx.ellipse(690, 56, 11, 6, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(708, 74, 8, 5, -0.4, 0, Math.PI * 2); ctx.fill();
    // Terrain
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (const p of s.terrain) ctx.lineTo(p.x, p.y);
    ctx.lineTo(W, H); ctx.closePath();
    const tg = ctx.createLinearGradient(0, 300, 0, H);
    tg.addColorStop(0, '#a8a29e'); tg.addColorStop(1, '#57534e');
    ctx.fillStyle = tg; ctx.fill();
    ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 2;
    ctx.beginPath();
    s.terrain.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    // Craters
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (const cx of [90, 330, 610]) { ctx.beginPath(); ctx.ellipse(cx, terrainY(s, cx) + 26, 30, 7, 0, 0, Math.PI * 2); ctx.fill(); }
    // Pads
    for (const pad of s.pads) {
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(pad.x1, pad.y - 3, pad.x2 - pad.x1, 5);
      ctx.fillStyle = '#fff';
      for (let x = pad.x1 + 4; x < pad.x2 - 4; x += 12) ctx.fillRect(x, pad.y - 3, 6, 2);
      ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`×${pad.mult}`, (pad.x1 + pad.x2) / 2, pad.y + 20);
      // beacon lights
      const blink = Math.floor(performance.now() / 450) % 2 === 0;
      ctx.fillStyle = blink ? '#ef4444' : '#7f1d1d';
      ctx.beginPath(); ctx.arc(pad.x1, pad.y - 8, 3.4, 0, Math.PI * 2); ctx.arc(pad.x2, pad.y - 8, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    // Particles
    for (const p of s.particles) {
      ctx.fillStyle = s.status === 'crashed' ? 'rgba(251,146,60,0.9)' : 'rgba(125,211,252,0.8)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // Lander
    if (s.status !== 'crashed') {
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
      if (s.thrusting && s.status === 'flying') {
        const fl = 16 + Math.random() * 14;
        const fg = ctx.createLinearGradient(0, 12, 0, 12 + fl);
        fg.addColorStop(0, '#fef9c3'); fg.addColorStop(0.5, '#f97316'); fg.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.fillStyle = fg;
        ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(0, 12 + fl); ctx.lineTo(6, 12); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-8, 6); ctx.lineTo(-14, 14); ctx.moveTo(8, 6); ctx.lineTo(14, 14);
      ctx.moveTo(-17, 14); ctx.lineTo(-11, 14); ctx.moveTo(11, 14); ctx.lineTo(17, 14);
      ctx.stroke();
      const bg = ctx.createLinearGradient(-11, -12, 11, 10);
      bg.addColorStop(0, '#fde68a'); bg.addColorStop(1, '#d97706');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.moveTo(-11, 8); ctx.lineTo(-8, -6); ctx.lineTo(0, -13); ctx.lineTo(8, -6); ctx.lineTo(11, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#0ea5e9'; ctx.beginPath(); ctx.arc(0, -4, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // Instruments
    if (phaseRef.current === 'playing') {
      ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'left';
      const vOk = s.vy <= 21, hOk = Math.abs(s.vx) <= 15;
      ctx.fillStyle = vOk ? '#4ade80' : '#f87171';
      ctx.fillText(`▼ ${Math.max(0, Math.round(s.vy))}`, 14, 26);
      ctx.fillStyle = hOk ? '#4ade80' : '#f87171';
      ctx.fillText(`${s.vx >= 0 ? '▶' : '◀'} ${Math.abs(Math.round(s.vx))}`, 14, 48);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`ALT ${Math.max(0, Math.round(terrainY(s, s.x) - s.y - 13))}`, 14, 70);
      // Fuel bar
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(14, 80, 130, 10);
      ctx.fillStyle = s.fuel > 220 ? '#4ade80' : '#f87171';
      ctx.fillRect(14, 80, Math.min(130, (s.fuel / 900) * 130), 10);
    }
  };
  useEffect(() => { draw(); });

  return (
    <div data-testid="lunar-lander-board" data-score={hud.score} data-level={hud.level} data-lives={hud.lives} data-fuel={hud.fuel}>
      <Hud items={[['Score', hud.score], ['Best', Math.max(best, hud.score)], ['Level', hud.level], ['Landers', '🛸'.repeat(Math.max(0, hud.lives)) || '0'], ['Fuel', hud.fuel]]}>
        {phase === 'playing' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} aria-label="Lunar Lander play area" className="w-full rounded-2xl shadow-lg" />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55">
            <div className="text-center text-white">
              <div className="text-5xl">🌕</div>
              <p className="mt-2 max-w-sm px-4 font-semibold">{phase === 'over' ? `Mission over — final score ${hud.score}.` : 'Land gently and upright on a glowing pad. Narrow pads pay ×5 — watch your fuel!'}</p>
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
      <div className="mt-3 flex items-center justify-center gap-3 sm:hidden">
        <button type="button" aria-label="Rotate left" className="btn-secondary !px-6 !py-3 text-lg" {...hold('arrowleft')}>⟲</button>
        <button type="button" aria-label="Thrust" className="btn-primary !px-8 !py-3 text-lg" {...hold('arrowup')}>🔥</button>
        <button type="button" aria-label="Rotate right" className="btn-secondary !px-6 !py-3 text-lg" {...hold('arrowright')}>⟳</button>
      </div>
      <p className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">{phase === 'playing' ? hud.msg : ''}</p>
      <p className="text-center text-sm opacity-70">◀ ▶ rotate, ▲ / Space thrust. Land upright with green speeds (▼ ≤ 21, sideways ≤ 15) on a pad. Leftover fuel becomes bonus points; wind arrives from level 2.</p>
    </div>
  );
}
