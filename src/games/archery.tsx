import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 720, H = 440;
const TARGET = { x: 560, y: 200, r: 118 };
const RINGS = [
  { r: 118, color: '#f8fafc', pts: 1 }, { r: 96, color: '#111827', pts: 3 },
  { r: 74, color: '#3b82f6', pts: 5 }, { r: 52, color: '#ef4444', pts: 7 },
  { r: 30, color: '#facc15', pts: 9 }, { r: 13, color: '#f59e0b', pts: 10 },
];
interface Shot { x: number; y: number; pts: number; }

export default function Archery() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [arrowsLeft, setArrowsLeft] = useState(10);
  const [wind, setWind] = useState(0);
  const [message, setMessage] = useState('Aim with mouse or finger — mind the wind and your swaying arm!');
  const { best, submit } = useHighScore('archery');
  const st = useRef({
    aimX: TARGET.x, aimY: TARGET.y, t: 0,
    arrow: null as null | { x: number; y: number; tx: number; ty: number; p: number },
    shots: [] as Shot[], wind: 0,
  });
  const statusRef = useRef(status); statusRef.current = status;
  const scoreRef = useRef(0);

  const newWind = useCallback(() => {
    const w = Math.round((Math.random() * 2 - 1) * 8);
    st.current.wind = w; setWind(w);
  }, []);
  const reset = useCallback(() => {
    st.current = { aimX: TARGET.x, aimY: TARGET.y, t: 0, arrow: null, shots: [], wind: 0 };
    scoreRef.current = 0; setScore(0); setArrowsLeft(10);
    setMessage('Aim with mouse or finger — mind the wind and your swaying arm!');
    newWind();
  }, [newWind]);
  useEffect(() => { reset(); }, [reset]);

  const sway = useCallback(() => {
    const t = st.current.t;
    const amp = 13;
    return { x: Math.sin(t * 1.7) * amp + Math.sin(t * 4.3) * 4, y: Math.cos(t * 2.3) * amp * 0.8 + Math.sin(t * 3.1) * 4 };
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(0.75, '#bae6fd'); sky.addColorStop(1, '#dcfce7');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(80, 64, 34, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (const [cx, cy] of [[210, 60], [420, 44], [640, 76]] as const) {
      const drift = ((cx + s.t * (6 + s.wind * 3)) % (W + 160)) - 80;
      ctx.beginPath(); ctx.ellipse(drift, cy, 36, 14, 0, 0, 7); ctx.ellipse(drift + 24, cy + 4, 24, 11, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#4ade80'; ctx.fillRect(0, H - 74, W, 74);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(0, H - 74, W, 8);
    // target stand
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(TARGET.x, TARGET.y + 60); ctx.lineTo(TARGET.x - 52, H - 66); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(TARGET.x, TARGET.y + 60); ctx.lineTo(TARGET.x + 52, H - 66); ctx.stroke();
    for (const ring of RINGS) {
      ctx.fillStyle = ring.color;
      ctx.beginPath(); ctx.arc(TARGET.x, TARGET.y, ring.r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.fillStyle = '#111827'; ctx.font = '900 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('10', TARGET.x, TARGET.y + 5);
    // stuck arrows
    for (const shot of s.shots) {
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(shot.x - 34, shot.y - 20); ctx.lineTo(shot.x, shot.y); ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(shot.x - 34, shot.y - 20); ctx.lineTo(shot.x - 46, shot.y - 26); ctx.lineTo(shot.x - 40, shot.y - 12); ctx.closePath(); ctx.fill();
    }
    // flying arrow
    if (s.arrow) {
      const a = s.arrow;
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(a.x - 46, a.y - 8); ctx.lineTo(a.x, a.y); ctx.stroke();
      ctx.fillStyle = '#374151';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x - 12, a.y - 5); ctx.lineTo(a.x - 12, a.y + 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.moveTo(a.x - 46, a.y - 8); ctx.lineTo(a.x - 60, a.y - 16); ctx.lineTo(a.x - 54, a.y + 2); ctx.closePath(); ctx.fill();
    }
    // bow + archer hint
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(86, 240, 74, -1.15, 1.15); ctx.stroke();
    ctx.strokeStyle = 'rgba(17,24,39,.7)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(86 + Math.cos(-1.15) * 74, 240 + Math.sin(-1.15) * 74);
    ctx.lineTo(112, 240);
    ctx.lineTo(86 + Math.cos(1.15) * 74, 240 + Math.sin(1.15) * 74);
    ctx.stroke();
    ctx.font = '44px serif'; ctx.fillText('🧑', 52, H - 92);
    // crosshair with sway
    if (statusRef.current === 'playing' && !s.arrow) {
      const sw = sway();
      const cx = s.aimX + sw.x; const cy = s.aimY + sw.y;
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, 17, 0, 7); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 8, cy); ctx.moveTo(cx + 8, cy); ctx.lineTo(cx + 26, cy);
      ctx.moveTo(cx, cy - 26); ctx.lineTo(cx, cy - 8); ctx.moveTo(cx, cy + 8); ctx.lineTo(cx, cy + 26);
      ctx.stroke();
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, 7); ctx.fill();
    }
    // wind flag
    ctx.fillStyle = '#111827'; ctx.font = '700 16px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Wind ${s.wind === 0 ? 'calm' : s.wind > 0 ? `→ ${s.wind}` : `← ${-s.wind}`}`, 18, 30);
    if (statusRef.current === 'ready' || statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(2,6,23,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.font = '900 38px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '🏹 Archery' : `Final score: ${scoreRef.current} / 100`, W / 2, H / 2 - 16);
      ctx.font = '600 17px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '10 arrows. Bullseye = 10 points!' : scoreRef.current >= 70 ? 'Olympic form! 🥇' : scoreRef.current >= 45 ? 'Great shooting! 🎯' : 'Keep practicing, archer!', W / 2, H / 2 + 24);
    }
  }, [sway]);

  useEffect(() => { draw(); }, [draw, status]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt;
    if (s.arrow) {
      const a = s.arrow;
      a.p += dt * 2.6;
      a.x = 150 + (a.tx - 150) * a.p;
      a.y = 240 + (a.ty - 240) * a.p - Math.sin(Math.min(1, a.p) * Math.PI) * 26;
      if (a.p >= 1) {
        const dist = Math.hypot(a.tx - TARGET.x, a.ty - TARGET.y);
        const ring = [...RINGS].reverse().find((r) => dist <= r.r);
        const pts = ring ? ring.pts : 0;
        s.shots.push({ x: a.tx, y: a.ty, pts });
        s.arrow = null;
        scoreRef.current += pts; setScore(scoreRef.current);
        if (pts === 10) { sfx.win(); setMessage('🎯 BULLSEYE! +10'); }
        else if (pts >= 7) { sfx.score(); setMessage(`Great shot! +${pts}`); }
        else if (pts > 0) { beep(700, 0.08); setMessage(`Hit! +${pts}`); }
        else { sfx.hit(); setMessage('Missed the target! 😖'); }
        setArrowsLeft((n) => {
          const next = n - 1;
          if (next <= 0) { setStatus('over'); submit(scoreRef.current); }
          else newWind();
          return next;
        });
      }
    }
    draw();
  });

  const shoot = useCallback(() => {
    if (status !== 'playing' || st.current.arrow) return;
    const s = st.current;
    const sw = sway();
    const tx = s.aimX + sw.x + s.wind * 7;
    const ty = s.aimY + sw.y;
    s.arrow = { x: 150, y: 240, tx, ty, p: 0 };
    beep(240, 0.12, 'sawtooth', 0.03);
  }, [status, sway]);

  const aim = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    st.current.aimX = ((e.clientX - rect.left) / rect.width) * W;
    st.current.aimY = ((e.clientY - rect.top) / rect.height) * H;
  };
  useKeys((e) => {
    const step = 14;
    if (e.key === 'ArrowLeft') st.current.aimX -= step;
    if (e.key === 'ArrowRight') st.current.aimX += step;
    if (e.key === 'ArrowUp') st.current.aimY -= step;
    if (e.key === 'ArrowDown') st.current.aimY += step;
    if (e.code === 'Space') { e.preventDefault(); if (status === 'playing') shoot(); else { reset(); setStatus('playing'); } }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [shoot, status, reset]);

  const start = () => { reset(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', `${score} / 100`], ['Arrows', '🏹'.repeat(Math.min(5, arrowsLeft)) + (arrowsLeft > 5 ? ` +${arrowsLeft - 5}` : '')], ['Wind', wind === 0 ? 'calm' : wind > 0 ? `→ ${wind}` : `← ${-wind}`], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Shoot again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="archery-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="archery-board"
          className="game-canvas h-auto w-full cursor-crosshair rounded-2xl shadow-lg"
          onPointerMove={aim}
          onPointerDown={(e) => { aim(e); if (status === 'playing') shoot(); }}
          aria-label="Archery game board — move to aim, click to shoot" />
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Move mouse/finger (or arrow keys) to aim, click/tap/Space to loose. Your arm sways and wind pushes arrows sideways!</p>
    </div>
  );
}
