import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Robot Arena (Robotron-style twin-stick): move with WASD, fire with the
// arrow keys (or hold mouse / right-thumb stick). Rescue the wandering
// humans for bonus points, clear every robot to advance the wave. Hulks
// are indestructible — avoid them. Electrodes kill on touch.
const W = 760, H = 540;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; hp: number; t: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export default function RobotArena() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    px: W / 2, py: H / 2, robots: [] as Ent[], humans: [] as Ent[], bullets: [] as Ent[],
    score: 0, lives: 3, wave: 1, rescued: 0, fireT: 0, invuln: 0, keys: new Set<string>(),
    mouse: null as { x: number; y: number } | null, moveStick: null as { x: number; y: number } | null,
    fireStick: null as { x: number; y: number } | null, msg: '',
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1, robots: 0, rescued: 0 });
  const [msg, setMsg] = useState('WASD move · Arrow keys fire (or mouse). Rescue humans 🧑, blast robots 🤖!');
  const { best, submit } = useHighScore('robot-arena');
  const statusRef = useRef(status); statusRef.current = status;

  const startWave = useCallback((wave: number) => {
    const s = st.current;
    s.wave = wave; s.bullets = []; s.invuln = 1.5;
    s.px = W / 2; s.py = H / 2;
    const far = () => { let x = 0, y = 0; do { x = rnd(40, W - 40); y = rnd(40, H - 40); } while (Math.hypot(x - s.px, y - s.py) < 170); return { x, y }; };
    s.robots = [];
    const grunts = 8 + wave * 3;
    for (let i = 0; i < grunts; i++) s.robots.push({ ...far(), vx: 0, vy: 0, kind: 'grunt', hp: 1, t: rnd(0, 2) });
    for (let i = 0; i < Math.min(2 + wave, 7); i++) s.robots.push({ ...far(), vx: 0, vy: 0, kind: 'enforcer', hp: 1, t: rnd(0, 2) });
    for (let i = 0; i < Math.min(1 + Math.floor(wave / 2), 5); i++) s.robots.push({ ...far(), vx: 0, vy: 0, kind: 'hulk', hp: 999, t: 0 });
    for (let i = 0; i < Math.min(4 + wave, 12); i++) s.robots.push({ ...far(), vx: 0, vy: 0, kind: 'electrode', hp: 1, t: 0 });
    if (wave >= 3) for (let i = 0; i < wave - 2; i++) s.robots.push({ ...far(), vx: 0, vy: 0, kind: 'brain', hp: 2, t: rnd(0, 2) });
    s.humans = Array.from({ length: 5 }, () => ({ ...far(), vx: 0, vy: 0, kind: 'human', hp: 1, t: rnd(0, 3) }));
    setMsg(`Wave ${wave} — ${s.robots.filter((r) => r.kind !== 'hulk').length} robots to destroy. Rescue the humans!`);
  }, []);
  const reset = useCallback(() => {
    const s = st.current;
    s.score = 0; s.lives = 3; s.rescued = 0; s.keys.clear();
    startWave(1);
    setHud({ score: 0, lives: 3, wave: 1, robots: s.robots.length, rescued: 0 });
  }, [startWave]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(99,102,241,.18)'; ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 38) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 38) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = '#6366f1'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const h of s.humans) { ctx.font = '24px system-ui'; ctx.fillText('🧑', h.x, h.y); }
    for (const r of s.robots) {
      ctx.font = r.kind === 'hulk' ? '34px system-ui' : '26px system-ui';
      ctx.fillText(r.kind === 'grunt' ? '🤖' : r.kind === 'enforcer' ? '👾' : r.kind === 'hulk' ? '🦍' : r.kind === 'brain' ? '🧠' : '⚡', r.x, r.y);
    }
    ctx.fillStyle = '#fde68a';
    for (const b of s.bullets) { ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, 7); ctx.fill(); }
    if (s.invuln <= 0 || Math.floor(performance.now() / 110) % 2 === 0) {
      ctx.font = '32px system-ui'; ctx.fillText('🦸', s.px, s.py);
    }
    if (statusRef.current === 'ready' || statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(5,8,20,.74)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '900 42px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '🤖 ROBOT ARENA' : 'GAME OVER', W / 2, H / 2 - 24);
      ctx.font = '600 19px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? 'Press Play — save the humans!' : `Score ${s.score} · Wave ${s.wave} · Rescued ${s.rescued}`, W / 2, H / 2 + 18);
    }
  }, []);

  const step = useCallback((dt: number) => {
    const s = st.current;
    s.invuln = Math.max(0, s.invuln - dt); s.fireT -= dt;
    // movement
    let mx = (s.keys.has('d') ? 1 : 0) - (s.keys.has('a') ? 1 : 0);
    let my = (s.keys.has('s') ? 1 : 0) - (s.keys.has('w') ? 1 : 0);
    if (s.moveStick) { mx = s.moveStick.x; my = s.moveStick.y; }
    const ml = Math.hypot(mx, my);
    if (ml > 0.1) { s.px += (mx / Math.max(1, ml)) * 265 * dt; s.py += (my / Math.max(1, ml)) * 265 * dt; }
    s.px = Math.max(22, Math.min(W - 22, s.px)); s.py = Math.max(22, Math.min(H - 22, s.py));
    // firing: arrows / mouse / right stick
    let fx = (s.keys.has('ArrowRight') ? 1 : 0) - (s.keys.has('ArrowLeft') ? 1 : 0);
    let fy = (s.keys.has('ArrowDown') ? 1 : 0) - (s.keys.has('ArrowUp') ? 1 : 0);
    if (s.mouse) { const dx = s.mouse.x - s.px, dy = s.mouse.y - s.py; const l = Math.hypot(dx, dy) || 1; fx = dx / l; fy = dy / l; }
    if (s.fireStick && Math.hypot(s.fireStick.x, s.fireStick.y) > 0.35) { fx = s.fireStick.x; fy = s.fireStick.y; }
    const fl = Math.hypot(fx, fy);
    if (fl > 0.1 && s.fireT <= 0) {
      s.bullets.push({ x: s.px + (fx / fl) * 18, y: s.py + (fy / fl) * 18, vx: (fx / fl) * 560, vy: (fy / fl) * 560, kind: 'b', hp: 1, t: 0 });
      s.fireT = 0.13; beep(760, 0.04, 'square', 0.02);
    }
    for (const b of s.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    s.bullets = s.bullets.filter((b) => b.x > 8 && b.x < W - 8 && b.y > 8 && b.y < H - 8);
    // robots AI
    const chase = (r: Ent, speed: number, wobble: number) => {
      const dx = s.px - r.x, dy = s.py - r.y; const l = Math.hypot(dx, dy) || 1;
      r.t -= dt;
      const w = Math.sin(performance.now() / 300 + r.x) * wobble;
      r.x += ((dx / l) + (-dy / l) * w) * speed * dt;
      r.y += ((dy / l) + (dx / l) * w) * speed * dt;
    };
    for (const r of s.robots) {
      if (r.kind === 'grunt') chase(r, 62 + s.wave * 5, 0.25);
      else if (r.kind === 'enforcer') { chase(r, 88 + s.wave * 5, 0.7); }
      else if (r.kind === 'hulk') {
        // hunts humans first
        const target = s.humans[0];
        if (target) { const dx = target.x - r.x, dy = target.y - r.y; const l = Math.hypot(dx, dy) || 1; r.x += (dx / l) * 46 * dt; r.y += (dy / l) * 46 * dt; }
        else chase(r, 46, 0);
      } else if (r.kind === 'brain') {
        chase(r, 74, 0.4);
        r.t -= dt;
        if (r.t <= 0) { // fire a cruise missile (a slow grunt)
          s.robots.push({ x: r.x, y: r.y, vx: 0, vy: 0, kind: 'grunt', hp: 1, t: 0 });
          r.t = 2.6;
        }
      }
      r.x = Math.max(18, Math.min(W - 18, r.x)); r.y = Math.max(18, Math.min(H - 18, r.y));
    }
    // humans wander, flee robots a little
    for (const h of s.humans) {
      h.t -= dt;
      if (h.t <= 0) { const a = rnd(0, Math.PI * 2); h.vx = Math.cos(a) * 42; h.vy = Math.sin(a) * 42; h.t = rnd(1, 2.6); }
      h.x += h.vx * dt; h.y += h.vy * dt;
      if (h.x < 24 || h.x > W - 24) h.vx *= -1;
      if (h.y < 24 || h.y > H - 24) h.vy *= -1;
      h.x = Math.max(20, Math.min(W - 20, h.x)); h.y = Math.max(20, Math.min(H - 20, h.y));
    }
    // bullets vs robots
    for (const b of [...s.bullets]) {
      const hit = s.robots.find((r) => r.kind !== 'hulk' && Math.hypot(r.x - b.x, r.y - b.y) < 19);
      if (hit) {
        s.bullets.splice(s.bullets.indexOf(b), 1);
        hit.hp--;
        if (hit.hp <= 0) {
          s.robots.splice(s.robots.indexOf(hit), 1);
          s.score += hit.kind === 'brain' ? 500 : hit.kind === 'enforcer' ? 150 : hit.kind === 'electrode' ? 25 : 100;
          sfx.score();
        }
      }
    }
    // rescue + human deaths
    for (const h of [...s.humans]) {
      if (Math.hypot(h.x - s.px, h.y - s.py) < 30) {
        s.humans.splice(s.humans.indexOf(h), 1);
        s.rescued++; const bonus = 1000; s.score += bonus; sfx.win();
        setMsg(`🧑 Human rescued! +${bonus}`);
      } else if (s.robots.some((r) => (r.kind === 'hulk' || r.kind === 'brain') && Math.hypot(r.x - h.x, r.y - h.y) < 24)) {
        s.humans.splice(s.humans.indexOf(h), 1);
        setMsg('💀 A human was caught!');
        sfx.hit();
      }
    }
    // player death
    if (s.invuln <= 0 && s.robots.some((r) => Math.hypot(r.x - s.px, r.y - s.py) < (r.kind === 'hulk' ? 30 : 24))) {
      s.lives--; sfx.hit();
      if (s.lives <= 0) { setStatus('over'); submit(s.score); sfx.over(); setMsg(`Game over — score ${s.score}.`); }
      else {
        setMsg(`💥 Caught! ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left — wave restarts.`);
        const wave = s.wave; startWave(wave);
      }
    }
    // wave clear (hulks may remain)
    if (statusRef.current === 'playing' && s.robots.every((r) => r.kind === 'hulk')) {
      s.score += 500 * s.wave; sfx.win();
      if (s.wave % 3 === 0) { s.lives = Math.min(5, s.lives + 1); setMsg('Wave clear! Bonus life ❤️'); }
      startWave(s.wave + 1);
    }
    setHud({ score: s.score, lives: Math.max(0, s.lives), wave: s.wave, robots: s.robots.filter((r) => r.kind !== 'hulk').length, rescued: s.rescued });
    draw();
  }, [draw, startWave, submit]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);
  useKeys((e) => {
    if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
    st.current.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const toGame = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };
  const stick = (which: 'moveStick' | 'fireStick') => ({
    onPointerDown: (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); },
    onPointerMove: (e: React.PointerEvent) => {
      if (!e.buttons) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      st.current[which] = {
        x: Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1)),
        y: Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1)),
      };
    },
    onPointerUp: () => { st.current[which] = null; },
    onPointerCancel: () => { st.current[which] = null; },
  });

  return (
    <div data-testid="robot-arena-board" data-score={hud.score} data-wave={hud.wave} data-robots={hud.robots} data-rescued={hud.rescued}>
      <Hud items={[['Score', hud.score], ['Wave', hud.wave], ['Lives', '❤️'.repeat(hud.lives) || '0'], ['Robots', hud.robots], ['Rescued', hud.rescued], ['Best', best]]}>
        {status !== 'playing'
          ? <button type="button" className="btn-primary" onClick={() => { if (status === 'over') reset(); setStatus('playing'); }}><Play size={16} /> Play</button>
          : <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl bg-neutral-950" aria-label="Robot Arena game canvas"
        onPointerDown={(e) => { st.current.mouse = toGame(e); }}
        onPointerMove={(e) => { if (e.buttons) st.current.mouse = toGame(e); }}
        onPointerUp={() => { st.current.mouse = null; }} onPointerLeave={() => { st.current.mouse = null; }} />
      <p className="mt-2 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused — press Play to resume.' : msg}</p>
      <div className="mt-2 flex items-center justify-between sm:hidden">
        <div className="grid h-28 w-28 touch-none place-items-center rounded-full bg-neutral-200/70 text-xs font-bold dark:bg-neutral-800" aria-label="Move stick" {...stick('moveStick')}>MOVE</div>
        <div className="grid h-28 w-28 touch-none place-items-center rounded-full bg-red-200/80 text-xs font-bold dark:bg-red-900/60" aria-label="Fire stick" {...stick('fireStick')}>FIRE</div>
      </div>
    </div>
  );
}
