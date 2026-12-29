import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Basketball Hoops: drag back and release to shoot. The hoop slides faster
// as you score; swishes (no rim/board touch) earn bonus. 60 seconds.
const W = 720, H = 520, FLOOR = H - 54;
interface Ball { x: number; y: number; vx: number; vy: number; flying: boolean; scored: boolean; touched: boolean; spin: number }

export default function BasketballHoops() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    ball: { x: 150, y: FLOOR - 26, vx: 0, vy: 0, flying: false, scored: false, touched: false, spin: 0 } as Ball,
    hoopX: 560, hoopY: 190, hoopDir: 1, t: 0, score: 0, streak: 0, shots: 0, makes: 0,
    drag: null as { x: number; y: number } | null, resetT: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [time, setTime] = useState(60);
  const { best, submit } = useHighScore('basketball-hoops');
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    st.current = {
      ball: { x: 150, y: FLOOR - 26, vx: 0, vy: 0, flying: false, scored: false, touched: false, spin: 0 },
      hoopX: 560, hoopY: 190, hoopDir: 1, t: 0, score: 0, streak: 0, shots: 0, makes: 0, drag: null, resetT: 0,
    };
    setScore(0); setStreak(0); setTime(60);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current, b = s.ball;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1e3a8a'); bg.addColorStop(0.75, '#2563eb'); bg.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    for (let i = 0; i < 26; i++) ctx.fillRect((i * 137) % W, 24 + (i % 4) * 26, 22, 10);
    // court
    ctx.fillStyle = '#d97706'; ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = '#b45309';
    for (let x = 0; x < W; x += 46) ctx.fillRect(x, FLOOR, 3, H - FLOOR);
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(150, FLOOR + 4, 88, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, FLOOR); ctx.lineTo(W, FLOOR); ctx.stroke();
    // hoop: pole, backboard, rim, net
    const hx = s.hoopX, hy = s.hoopY;
    ctx.fillStyle = '#334155'; ctx.fillRect(hx + 46, hy - 66, 10, FLOOR - hy + 66);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.beginPath(); ctx.roundRect(hx + 18, hy - 72, 34, 58, 4); ctx.fill();
    ctx.strokeStyle = '#f97316'; ctx.lineWidth = 3;
    ctx.strokeRect(hx + 26, hy - 44, 18, 24);
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(hx, hy, 27, 7, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(hx + i * 12, hy + 4);
      ctx.quadraticCurveTo(hx + i * 7, hy + 26, hx + i * 5, hy + 44);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(hx, hy + 44, 13, 4, 0, 0, 7); ctx.stroke();
    // aim trajectory
    if (s.drag && !b.flying) {
      const vx = (b.x - s.drag.x) * 3.1, vy = (b.y - s.drag.y) * 3.1;
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      let x = b.x, y = b.y, vy2 = vy;
      for (let i = 0; i < 26; i++) {
        vy2 += 620 * 0.055; x += vx * 0.055; y += vy2 * 0.055;
        if (y > FLOOR) break;
        ctx.globalAlpha = 1 - i / 30;
        ctx.beginPath(); ctx.arc(x, y, 4.4 - i * 0.1, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // ball
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.spin);
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-24, 0); ctx.lineTo(24, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(0, 24); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 24, 0, 0, 7); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.font = '900 24px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`${s.makes}/${s.shots}`, 16, 36);
  }, []);

  useEffect(() => { draw(); }, [draw]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current, b = s.ball;
    s.t += dt;
    const left = Math.max(0, 60 - s.t);
    setTime(Math.ceil(left));
    if (left <= 0 && !b.flying) { setStatus('over'); submit(s.score); sfx.over(); draw(); return; }
    const hoopSpeed = 34 + Math.min(120, s.score * 1.15);
    s.hoopX += s.hoopDir * hoopSpeed * dt;
    if (s.hoopX > 618) { s.hoopX = 618; s.hoopDir = -1; }
    if (s.hoopX < 420) { s.hoopX = 420; s.hoopDir = 1; }
    s.hoopY = 188 + Math.sin(s.t * 0.9) * 26;
    if (b.flying) {
      const prevY = b.y;
      b.vy += 620 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.spin += b.vx * dt * 0.02;
      // score: crossing rim plane downward inside rim
      if (!b.scored && prevY < s.hoopY && b.y >= s.hoopY && b.vy > 0 && Math.abs(b.x - s.hoopX) < 19) {
        b.scored = true; s.makes++; s.streak++;
        const pts = b.touched ? 2 : 3;
        s.score += pts + (s.streak >= 3 ? 1 : 0);
        setScore(s.score); setStreak(s.streak);
        if (b.touched) sfx.score(); else beep(1560, 0.14, 'triangle', 0.07);
        b.vx *= 0.25; b.x += (s.hoopX - b.x) * 0.5;
      }
      // rim points bounce
      for (const rx of [s.hoopX - 27, s.hoopX + 27]) {
        const dx = b.x - rx, dy = b.y - s.hoopY, d = Math.hypot(dx, dy);
        if (d < 27 && d > 0.01) {
          b.touched = true;
          const nx = dx / d, ny = dy / d;
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) { b.vx -= 1.72 * dot * nx; b.vy -= 1.72 * dot * ny; b.vx *= 0.82; b.vy *= 0.82; beep(300, 0.06, 'square', 0.04); }
          b.x = rx + nx * 27; b.y = s.hoopY + ny * 27;
        }
      }
      // backboard
      if (b.x + 24 > s.hoopX + 18 && b.x < s.hoopX + 52 && b.y > s.hoopY - 72 && b.y < s.hoopY - 14 && b.vx > 0) {
        b.x = s.hoopX + 18 - 24; b.vx *= -0.62; b.touched = true; beep(190, 0.07, 'square', 0.04);
      }
      if (b.y + 24 >= FLOOR) {
        b.y = FLOOR - 24;
        if (Math.abs(b.vy) > 130) { b.vy *= -0.52; b.vx *= 0.78; beep(150, 0.06, 'sine', 0.04); }
        else { b.vy = 0; b.vx *= 0.9; }
      }
      if (b.x < 24) { b.x = 24; b.vx *= -0.6; }
      if (b.x > W - 24) { b.x = W - 24; b.vx *= -0.6; }
      const settled = b.y >= FLOOR - 25 && Math.abs(b.vy) < 40;
      if (settled || s.t > 60.4) {
        s.resetT += dt;
        if (s.resetT > 0.55) {
          if (!b.scored) { s.streak = 0; setStreak(0); }
          s.ball = { x: 120 + Math.random() * 90, y: FLOOR - 26, vx: 0, vy: 0, flying: false, scored: false, touched: false, spin: 0 };
          s.resetT = 0;
          if (left <= 0) { setStatus('over'); submit(s.score); sfx.over(); }
        }
      }
    }
    draw();
  });

  const start = () => { if (status === 'over' || status === 'ready') reset(); setStatus('playing'); sfx.click(); };
  const point = (clientX: number, clientY: number) => {
    const cv = canvasRef.current; if (!cv) return { x: 0, y: 0 };
    const rect = cv.getBoundingClientRect();
    return { x: (clientX - rect.left) * (W / rect.width), y: (clientY - rect.top) * (H / rect.height) };
  };
  const release = () => {
    const s = st.current, b = s.ball;
    if (!s.drag || b.flying || statusRef.current !== 'playing') { s.drag = null; return; }
    const vx = (b.x - s.drag.x) * 3.1, vy = (b.y - s.drag.y) * 3.1;
    s.drag = null;
    if (Math.hypot(vx, vy) < 120) { draw(); return; }
    b.vx = Math.max(-620, Math.min(720, vx));
    b.vy = Math.max(-760, Math.min(120, vy));
    b.flying = true; s.shots++;
    beep(520, 0.06, 'triangle', 0.05);
  };
  useKeys((e) => {
    if (e.code === 'Space') { e.preventDefault(); if (statusRef.current === 'playing') setStatus('paused'); else start(); }
  }, [status]);

  return (
    <div>
      <Hud items={[['Score', score], ['Best', best], ['Streak', streak ? `🔥${streak}` : 0], ['Time', `${time}s`]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="hoops-board"
          className="w-full touch-none select-none rounded-2xl shadow"
          onPointerDown={(e) => { if (statusRef.current === 'playing' && !st.current.ball.flying) st.current.drag = point(e.clientX, e.clientY); }}
          onPointerMove={(e) => { if (st.current.drag) { st.current.drag = point(e.clientX, e.clientY); draw(); } }}
          onPointerUp={release} onPointerLeave={() => { st.current.drag = null; draw(); }}
          aria-label="Basketball Hoops game board" />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/40 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'over' ? `🏀 Score ${score}` : status === 'paused' ? 'Paused' : 'Drag back & shoot!'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, score)}` : '60 seconds · basket 2 pts · swish 3 pts · streaks +1'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
