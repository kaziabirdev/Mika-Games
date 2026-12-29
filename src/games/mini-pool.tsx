import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Mini Pool: clear all 10 coloured balls in as few shots as you can.
// Drag back from the cue ball to aim (guide line shows direction), release
// to strike. Potting the cue ball is a scratch: it respawns, +1 shot penalty.
const W = 720, H = 460, RAIL = 34, BR = 13;
const COLORS = ['#facc15', '#2563eb', '#ef4444', '#7c3aed', '#f97316', '#16a34a', '#7c2d12', '#111827', '#facc15', '#2563eb'];
interface Ball { x: number; y: number; vx: number; vy: number; color: string; num: number; cue?: boolean; potted: boolean }
const POCKETS = [
  { x: RAIL, y: RAIL }, { x: W / 2, y: RAIL - 6 }, { x: W - RAIL, y: RAIL },
  { x: RAIL, y: H - RAIL }, { x: W / 2, y: H - RAIL + 6 }, { x: W - RAIL, y: H - RAIL },
];

function rack(): Ball[] {
  const balls: Ball[] = [{ x: 180, y: H / 2, vx: 0, vy: 0, color: '#ffffff', num: 0, cue: true, potted: false }];
  let n = 0;
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row <= col; row++) {
      balls.push({
        x: 500 + col * (BR * 2 + 1.5), y: H / 2 + (row - col / 2) * (BR * 2 + 1.5),
        vx: 0, vy: 0, color: COLORS[n], num: n + 1, potted: false,
      });
      n++;
    }
  }
  return balls;
}

export default function MiniPool() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ balls: rack(), drag: null as { x: number; y: number } | null, shots: 0, potted: 0, moving: false, message: '' });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [shots, setShots] = useState(0);
  const [potted, setPotted] = useState(0);
  const [msg, setMsg] = useState('Drag back from the cue ball, release to strike. Clear all 10 balls!');
  const { best, submit } = useHighScore('mini-pool-best'); // fewest shots; stored as 100-shots for max-score helper
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    st.current = { balls: rack(), drag: null, shots: 0, potted: 0, moving: false, message: '' };
    setShots(0); setPotted(0);
    setMsg('Drag back from the cue ball, release to strike. Clear all 10 balls!');
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#78350f'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#15803d';
    ctx.beginPath(); ctx.roundRect(RAIL - 12, RAIL - 12, W - (RAIL - 12) * 2, H - (RAIL - 12) * 2, 18); ctx.fill();
    ctx.fillStyle = '#16a34a';
    ctx.beginPath(); ctx.roundRect(RAIL, RAIL, W - RAIL * 2, H - RAIL * 2, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 4 + 40, RAIL); ctx.lineTo(W / 4 + 40, H - RAIL); ctx.stroke();
    for (const p of POCKETS) {
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.arc(p.x, p.y, 21, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, 21, 0, 7); ctx.stroke();
    }
    const cue = s.balls[0];
    if (s.drag && cue && !cue.potted && !s.moving) {
      const dx = cue.x - s.drag.x, dy = cue.y - s.drag.y;
      const len = Math.hypot(dx, dy);
      if (len > 8) {
        const ux = dx / len, uy = dy / len;
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 7]);
        ctx.beginPath(); ctx.moveTo(cue.x + ux * (BR + 3), cue.y + uy * (BR + 3));
        ctx.lineTo(cue.x + ux * Math.min(300, 90 + len * 1.6), cue.y + uy * Math.min(300, 90 + len * 1.6));
        ctx.stroke(); ctx.setLineDash([]);
        // cue stick
        ctx.strokeStyle = '#d6a35c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cue.x - ux * (BR + 10 + len * 0.35), cue.y - uy * (BR + 10 + len * 0.35));
        ctx.lineTo(cue.x - ux * (BR + 130 + len * 0.35), cue.y - uy * (BR + 130 + len * 0.35));
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,.45)';
        ctx.fillRect(cue.x - 42, cue.y - 44, 84, 9);
        ctx.fillStyle = len > 170 ? '#ef4444' : len > 95 ? '#f59e0b' : '#22c55e';
        ctx.fillRect(cue.x - 42, cue.y - 44, Math.min(84, len * 0.5), 9);
      }
    }
    for (const b of s.balls) {
      if (b.potted) continue;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(b.x + 2, b.y + 4, BR, BR * 0.8, 0, 0, 7); ctx.fill();
      const gr = ctx.createRadialGradient(b.x - 4, b.y - 5, 2, b.x, b.y, BR + 2);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, b.color); gr.addColorStop(1, b.color);
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(b.x, b.y, BR, 0, 7); ctx.fill();
      if (!b.cue) {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(b.x, b.y, 7.5, 0, 7); ctx.fill();
        ctx.fillStyle = '#111827'; ctx.font = '800 10px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(b.num), b.x, b.y + 0.5);
      } else {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath(); ctx.arc(b.x + 4, b.y - 3, 2.4, 0, 7); ctx.fill();
      }
    }
  }, []);

  useEffect(() => { draw(); }, [draw]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    const steps = 3, h = dt / steps;
    let anyMoving = false;
    for (let step = 0; step < steps; step++) {
      for (const b of s.balls) {
        if (b.potted) continue;
        b.x += b.vx * h; b.y += b.vy * h;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 0) {
          const ns = Math.max(0, sp - 150 * h);
          b.vx *= ns / sp; b.vy *= ns / sp;
          if (ns < 7) { b.vx = 0; b.vy = 0; }
        }
        if (b.x < RAIL + BR) { b.x = RAIL + BR; b.vx = Math.abs(b.vx) * 0.86; }
        if (b.x > W - RAIL - BR) { b.x = W - RAIL - BR; b.vx = -Math.abs(b.vx) * 0.86; }
        if (b.y < RAIL + BR) { b.y = RAIL + BR; b.vy = Math.abs(b.vy) * 0.86; }
        if (b.y > H - RAIL - BR) { b.y = H - RAIL - BR; b.vy = -Math.abs(b.vy) * 0.86; }
        for (const p of POCKETS) {
          if (Math.hypot(b.x - p.x, b.y - p.y) < 20 && !b.potted) {
            b.potted = true; b.vx = 0; b.vy = 0;
            if (b.cue) {
              s.shots++; setShots(s.shots);
              s.message = 'Scratch! Cue ball potted — respawned, +1 shot penalty.';
              setMsg(s.message); sfx.hit();
            } else {
              s.potted++; setPotted(s.potted);
              s.message = `Potted the ${b.num}! ${10 - s.potted} to go.`;
              setMsg(s.message); sfx.score();
            }
          }
        }
      }
      // ball-ball elastic collisions (equal mass)
      const live = s.balls.filter((b) => !b.potted);
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0.01 && d < BR * 2) {
          const nx = dx / d, ny = dy / d, overlap = (BR * 2 - d) / 2;
          a.x -= nx * overlap; a.y -= ny * overlap;
          b.x += nx * overlap; b.y += ny * overlap;
          const va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
          if (va - vb > 0) {
            a.vx += (vb - va) * nx * 0.96; a.vy += (vb - va) * ny * 0.96;
            b.vx += (va - vb) * nx * 0.96; b.vy += (va - vb) * ny * 0.96;
            if (va - vb > 60) beep(900, 0.04, 'triangle', 0.045);
          }
        }
      }
    }
    anyMoving = s.balls.some((b) => !b.potted && (b.vx !== 0 || b.vy !== 0));
    if (s.moving && !anyMoving) {
      const cue = s.balls[0];
      if (cue.potted) { cue.potted = false; cue.x = 180; cue.y = H / 2; cue.vx = 0; cue.vy = 0; }
      if (s.potted >= 10) {
        setStatus('over'); submit(Math.max(0, 100 - s.shots)); sfx.win();
        setMsg(`🏆 Table cleared in ${s.shots} shots!`);
      }
    }
    s.moving = anyMoving;
    draw();
  });

  const start = () => { if (status === 'over' || status === 'ready') reset(); setStatus('playing'); sfx.click(); };
  const point = (clientX: number, clientY: number) => {
    const cv = canvasRef.current; if (!cv) return { x: 0, y: 0 };
    const rect = cv.getBoundingClientRect();
    return { x: (clientX - rect.left) * (W / rect.width), y: (clientY - rect.top) * (H / rect.height) };
  };
  const release = () => {
    const s = st.current, cue = s.balls[0];
    if (!s.drag || s.moving || statusRef.current !== 'playing') { s.drag = null; draw(); return; }
    const dx = cue.x - s.drag.x, dy = cue.y - s.drag.y;
    s.drag = null;
    const len = Math.hypot(dx, dy);
    if (len < 14) { draw(); return; }
    const power = Math.min(880, len * 4.6);
    cue.vx = (dx / len) * power; cue.vy = (dy / len) * power;
    s.shots++; setShots(s.shots); s.moving = true;
    beep(480, 0.06, 'triangle', 0.06);
  };
  useKeys((e) => {
    if (e.code === 'Space') { e.preventDefault(); if (statusRef.current === 'playing') setStatus('paused'); else start(); }
  }, [status]);

  return (
    <div>
      <Hud items={[['Potted', `${potted}/10`], ['Shots', shots], ['Best clear', best ? `${100 - best} shots` : '—']]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="pool-message" aria-live="polite">{msg}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="pool-board"
          className="w-full touch-none select-none rounded-2xl shadow"
          onPointerDown={(e) => { if (statusRef.current === 'playing' && !st.current.moving) st.current.drag = point(e.clientX, e.clientY); }}
          onPointerMove={(e) => { if (st.current.drag) { st.current.drag = point(e.clientX, e.clientY); draw(); } }}
          onPointerUp={release} onPointerLeave={() => { st.current.drag = null; draw(); }}
          aria-label="Mini Pool game board" />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/40 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'over' ? `🎱 Cleared in ${shots} shots` : status === 'paused' ? 'Paused' : 'Mini Pool'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? 'Fewer shots next time?' : 'Drag back to aim, release to strike · clear 10 balls'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
