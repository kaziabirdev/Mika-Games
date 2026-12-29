import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 440, H = 640, GOAL_W = 150, PADDLE_R = 34, PUCK_R = 17, WIN = 7;

export default function AirHockey() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [playerScore, setPlayerScore] = useState(0);
  const [cpuScore, setCpuScore] = useState(0);
  const [level, setLevel] = useState(2);
  const { best, submit } = useHighScore('air-hockey');
  const st = useRef({
    puck: { x: W / 2, y: H / 2, vx: 120, vy: 260 },
    player: { x: W / 2, y: H - 90, px: W / 2, py: H - 90 },
    cpu: { x: W / 2, y: 90 },
    flash: 0, goalText: '', keys: new Set<string>(),
  });
  const statusRef = useRef(status); statusRef.current = status;
  const scoreRef = useRef({ p: 0, c: 0 });

  const serve = useCallback((towardPlayer: boolean) => {
    st.current.puck = {
      x: W / 2, y: H / 2,
      vx: (Math.random() * 2 - 1) * 140,
      vy: (towardPlayer ? 1 : -1) * 280,
    };
  }, []);
  const reset = useCallback(() => {
    scoreRef.current = { p: 0, c: 0 };
    setPlayerScore(0); setCpuScore(0);
    st.current.player = { x: W / 2, y: H - 90, px: W / 2, py: H - 90 };
    st.current.cpu = { x: W / 2, y: 90 };
    st.current.goalText = '';
    serve(true);
  }, [serve]);
  useEffect(() => { reset(); }, [reset]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const table = ctx.createLinearGradient(0, 0, 0, H);
    table.addColorStop(0, '#eff6ff'); table.addColorStop(0.5, '#ffffff'); table.addColorStop(1, '#fff1f2');
    ctx.fillStyle = table; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 62, 0, 7); ctx.stroke();
    ctx.fillStyle = '#3b82f6'; ctx.beginPath(); ctx.arc(W / 2, H / 2, 7, 0, 7); ctx.fill();
    for (const gy of [0, H]) {
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(W / 2, gy, 74, gy === 0 ? 0 : Math.PI, gy === 0 ? Math.PI : Math.PI * 2); ctx.stroke();
    }
    // goals
    ctx.fillStyle = '#111827';
    ctx.fillRect(W / 2 - GOAL_W / 2, 0, GOAL_W, 12);
    ctx.fillRect(W / 2 - GOAL_W / 2, H - 12, GOAL_W, 12);
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4;
    ctx.strokeRect(W / 2 - GOAL_W / 2, 0, GOAL_W, 12);
    ctx.strokeRect(W / 2 - GOAL_W / 2, H - 12, GOAL_W, 12);
    // puck trail + puck
    ctx.fillStyle = 'rgba(239,68,68,.25)';
    ctx.beginPath(); ctx.arc(s.puck.x - s.puck.vx * 0.03, s.puck.y - s.puck.vy * 0.03, PUCK_R, 0, 7); ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(s.puck.x, s.puck.y, PUCK_R, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.arc(s.puck.x - 5, s.puck.y - 5, 6, 0, 7); ctx.fill();
    const paddle = (x: number, y: number, color: string, label: string) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, PADDLE_R, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.arc(x, y, PADDLE_R * 0.58, 0, 7); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, PADDLE_R * 0.34, 0, 7); ctx.fill();
      ctx.font = '700 12px system-ui'; ctx.textAlign = 'center';
      ctx.fillStyle = '#334155'; ctx.fillText(label, x, y + PADDLE_R + 16);
    };
    paddle(s.cpu.x, s.cpu.y, '#2563eb', 'CPU');
    paddle(s.player.x, s.player.y, '#dc2626', 'YOU');
    if (s.flash > 0) {
      ctx.fillStyle = `rgba(250,204,21,${s.flash * 0.35})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#111827'; ctx.font = '900 44px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.goalText, W / 2, H / 2 - 90);
    }
    if (statusRef.current === 'ready' || statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(2,6,23,.5)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.font = '900 38px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '🏒 Air Hockey' : scoreRef.current.p > scoreRef.current.c ? '🏆 You win!' : 'CPU wins', W / 2, H / 2 - 18);
      ctx.font = '700 20px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? `First to ${WIN} goals` : `${scoreRef.current.p} — ${scoreRef.current.c}`, W / 2, H / 2 + 24);
    }
  }, []);
  useEffect(() => { draw(); }, [draw, status]);

  const goal = useCallback((playerScored: boolean) => {
    const s = st.current;
    if (playerScored) { scoreRef.current.p++; setPlayerScore(scoreRef.current.p); s.goalText = 'GOAL! 🎉'; sfx.score(); }
    else { scoreRef.current.c++; setCpuScore(scoreRef.current.c); s.goalText = 'CPU GOAL'; sfx.hit(); }
    s.flash = 1;
    if (scoreRef.current.p >= WIN || scoreRef.current.c >= WIN) {
      setStatus('over');
      submit(scoreRef.current.p * 100 - scoreRef.current.c * 40 + (scoreRef.current.p >= WIN ? 300 : 0));
      if (scoreRef.current.p >= WIN) sfx.win(); else sfx.over();
      return;
    }
    serve(!playerScored);
  }, [serve, submit]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 1.6);
    // keyboard paddle
    const speed = 520;
    if (s.keys.has('ArrowLeft') || s.keys.has('a')) s.player.x -= speed * dt;
    if (s.keys.has('ArrowRight') || s.keys.has('d')) s.player.x += speed * dt;
    if (s.keys.has('ArrowUp') || s.keys.has('w')) s.player.y -= speed * dt;
    if (s.keys.has('ArrowDown') || s.keys.has('s')) s.player.y += speed * dt;
    s.player.x = Math.max(PADDLE_R, Math.min(W - PADDLE_R, s.player.x));
    s.player.y = Math.max(H / 2 + PADDLE_R, Math.min(H - PADDLE_R - 8, s.player.y));
    const pvx = (s.player.x - s.player.px) / Math.max(dt, 0.001);
    const pvy = (s.player.y - s.player.py) / Math.max(dt, 0.001);
    s.player.px = s.player.x; s.player.py = s.player.y;

    // CPU AI
    const cpuSpeed = [240, 340, 460][level - 1];
    const defendY = 92;
    let tx = W / 2 + (s.puck.x - W / 2) * 0.45;
    let ty = defendY;
    if (s.puck.y < H / 2) {
      // attack: get behind puck relative to player goal
      tx = s.puck.x + (s.puck.x - W / 2) * 0.12;
      ty = Math.max(PADDLE_R + 8, s.puck.y - 44);
      if (s.puck.vy < -60) { tx = s.puck.x + s.puck.vx * 0.12; ty = Math.max(PADDLE_R + 8, s.puck.y - 30); }
    }
    const dx = tx - s.cpu.x; const dy = ty - s.cpu.y;
    const dist = Math.hypot(dx, dy) || 1;
    const step = Math.min(dist, cpuSpeed * dt);
    s.cpu.x += (dx / dist) * step; s.cpu.y += (dy / dist) * step;
    s.cpu.x = Math.max(PADDLE_R, Math.min(W - PADDLE_R, s.cpu.x));
    s.cpu.y = Math.max(PADDLE_R + 8, Math.min(H / 2 - PADDLE_R, s.cpu.y));

    // puck physics (substeps to avoid tunnelling)
    const steps = 3;
    for (let k = 0; k < steps; k++) {
      const p = s.puck;
      p.x += (p.vx * dt) / steps; p.y += (p.vy * dt) / steps;
      p.vx *= 0.999; p.vy *= 0.999;
      const inGoalX = Math.abs(p.x - W / 2) < GOAL_W / 2 - 4;
      if (p.x < PUCK_R) { p.x = PUCK_R; p.vx = Math.abs(p.vx); beep(420, 0.04); }
      if (p.x > W - PUCK_R) { p.x = W - PUCK_R; p.vx = -Math.abs(p.vx); beep(420, 0.04); }
      if (p.y < PUCK_R && !inGoalX) { p.y = PUCK_R; p.vy = Math.abs(p.vy); beep(420, 0.04); }
      if (p.y > H - PUCK_R && !inGoalX) { p.y = H - PUCK_R; p.vy = -Math.abs(p.vy); beep(420, 0.04); }
      if (p.y < -PUCK_R) { goal(true); break; }
      if (p.y > H + PUCK_R) { goal(false); break; }
      for (const pad of [{ x: s.player.x, y: s.player.y, vx: pvx, vy: pvy }, { x: s.cpu.x, y: s.cpu.y, vx: (dx / dist) * cpuSpeed * 0.6, vy: (dy / dist) * cpuSpeed * 0.6 }]) {
        const ddx = p.x - pad.x; const ddy = p.y - pad.y;
        const d = Math.hypot(ddx, ddy);
        const minD = PADDLE_R + PUCK_R;
        if (d > 0 && d < minD) {
          const nx = ddx / d; const ny = ddy / d;
          p.x = pad.x + nx * minD; p.y = pad.y + ny * minD;
          const relVx = p.vx - pad.vx; const relVy = p.vy - pad.vy;
          const dot = relVx * nx + relVy * ny;
          if (dot < 0) {
            p.vx -= 1.9 * dot * nx; p.vy -= 1.9 * dot * ny;
            p.vx += pad.vx * 0.22; p.vy += pad.vy * 0.22;
            const sp = Math.hypot(p.vx, p.vy);
            const maxSp = 980;
            if (sp > maxSp) { p.vx *= maxSp / sp; p.vy *= maxSp / sp; }
            if (sp < 240) { p.vx *= 240 / (sp || 1); p.vy *= 240 / (sp || 1); }
            beep(560, 0.05, 'square', 0.03);
          }
        }
      }
    }
    draw();
  });

  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    st.current.player.x = ((e.clientX - rect.left) / rect.width) * W;
    st.current.player.y = ((e.clientY - rect.top) / rect.height) * H;
  };
  const start = () => { reset(); setStatus('playing'); sfx.click(); };
  useKeys((e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'd', 'w', 's'].includes(e.key)) { st.current.keys.add(e.key); e.preventDefault(); }
    if (e.code === 'Space') { e.preventDefault(); if (status !== 'playing') start(); }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [status]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  return (
    <div>
      <Hud items={[['🔴 You', playerScore], ['🔵 CPU', cpuScore], ['First to', WIN], ['Best', best]]}>
        <select aria-label="Difficulty" value={level} onChange={(e) => setLevel(Number(e.target.value))}
          className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold dark:border-neutral-700 dark:bg-neutral-900">
          <option value={1}>Easy</option><option value={2}>Medium</option><option value={3}>Hard</option>
        </select>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[440px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="air-hockey-board"
          className="game-canvas h-auto w-full rounded-2xl shadow-lg"
          onPointerMove={pointer} onPointerDown={pointer}
          aria-label="Air Hockey table — move mouse or finger to control your paddle" />
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Move mouse/finger (or WASD/arrows) — your paddle stays in your half. Smash the puck into the top goal!</p>
    </div>
  );
}
