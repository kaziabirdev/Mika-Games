import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Pause, Play, RotateCcw, Users } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const W = 640, H = 420, PH = 84, WIN = 7;

export default function Pong() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ left: H / 2, right: H / 2, ball: { x: W / 2, y: H / 2, vx: 300, vy: 140 }, keys: new Set<string>(), serveAt: 0 });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [mode, setMode] = useState<'cpu' | '2p'>('cpu');
  const [score, setScore] = useState({ left: 0, right: 0 });
  const { best, submit } = useHighScore('pong-wins');
  const modeRef = useRef(mode); modeRef.current = mode;
  const scoreRef = useRef(score); scoreRef.current = score;

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; ctx.setLineDash([12, 12]);
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 58, 0, 7); ctx.stroke();
    const s = st.current;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.roundRect(18, s.left - PH / 2, 13, PH, 6); ctx.fill();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath(); ctx.roundRect(W - 31, s.right - PH / 2, 13, PH, 6); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(s.ball.x, s.ball.y, 10, 0, 7); ctx.fill();
    ctx.font = '900 54px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(125,211,252,.9)'; ctx.fillText(String(scoreRef.current.left), W / 2 - 70, 66);
    ctx.fillStyle = 'rgba(253,164,175,.9)'; ctx.fillText(String(scoreRef.current.right), W / 2 + 70, 66);
  }, []);

  const serve = useCallback((towardLeft: boolean) => {
    const angle = (Math.random() * 0.7 - 0.35);
    const speed = 330;
    st.current.ball = { x: W / 2, y: H / 2, vx: Math.cos(angle) * speed * (towardLeft ? -1 : 1), vy: Math.sin(angle) * speed };
    st.current.serveAt = performance.now() + 650;
  }, []);

  const restart = useCallback(() => {
    st.current.left = H / 2; st.current.right = H / 2;
    setScore({ left: 0, right: 0 }); scoreRef.current = { left: 0, right: 0 };
    setStatus('ready'); serve(Math.random() < 0.5); draw();
  }, [draw, serve]);

  useEffect(() => { serve(true); draw(); }, [draw, serve]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current;
      const paddleSpeed = 460;
      if (s.keys.has('w')) s.left -= paddleSpeed * dt;
      if (s.keys.has('s')) s.left += paddleSpeed * dt;
      if (modeRef.current === '2p') {
        if (s.keys.has('up')) s.right -= paddleSpeed * dt;
        if (s.keys.has('down')) s.right += paddleSpeed * dt;
      } else {
        // CPU: tracks with capped speed + small error so it's beatable
        const target = s.ball.vx > 0 ? s.ball.y : H / 2;
        const diff = target - s.right;
        s.right += Math.max(-360 * dt, Math.min(360 * dt, diff * 6 * dt));
      }
      s.left = Math.max(PH / 2, Math.min(H - PH / 2, s.left));
      s.right = Math.max(PH / 2, Math.min(H - PH / 2, s.right));
      if (t >= s.serveAt) {
        const b = s.ball;
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.y < 10) { b.y = 10; b.vy = Math.abs(b.vy); sfx.hit(); }
        if (b.y > H - 10) { b.y = H - 10; b.vy = -Math.abs(b.vy); sfx.hit(); }
        const bounce = (paddleY: number, dir: 1 | -1) => {
          const rel = Math.max(-1, Math.min(1, (b.y - paddleY) / (PH / 2)));
          const speed = Math.min(720, Math.hypot(b.vx, b.vy) * 1.045);
          const angle = rel * 1.05;
          b.vx = Math.cos(angle) * speed * dir; b.vy = Math.sin(angle) * speed;
          sfx.click();
        };
        if (b.vx < 0 && b.x < 44 && b.x > 18 && Math.abs(b.y - s.left) < PH / 2 + 10) { b.x = 44; bounce(s.left, 1); }
        if (b.vx > 0 && b.x > W - 44 && b.x < W - 18 && Math.abs(b.y - s.right) < PH / 2 + 10) { b.x = W - 44; bounce(s.right, -1); }
        if (b.x < -16 || b.x > W + 16) {
          const leftScored = b.x > W + 16;
          const ns = { left: scoreRef.current.left + (leftScored ? 1 : 0), right: scoreRef.current.right + (leftScored ? 0 : 1) };
          scoreRef.current = ns; setScore(ns);
          if (ns.left >= WIN || ns.right >= WIN) {
            setStatus('over');
            if (modeRef.current === 'cpu' && ns.left > ns.right) { submit(best + 1); sfx.win(); } else sfx.over();
            draw(); return;
          }
          sfx.score(); serve(leftScored);
        }
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, serve, best, submit]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 's') st.current.keys.add(k);
      if (e.key === 'ArrowUp') { st.current.keys.add('up'); e.preventDefault(); }
      if (e.key === 'ArrowDown') { st.current.keys.add('down'); e.preventDefault(); }
      if (e.key === ' ' || k === 'p') { e.preventDefault(); setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' || s === 'ready' ? 'playing' : s)); }
    };
    const up = (e: KeyboardEvent) => {
      st.current.keys.delete(e.key.toLowerCase());
      if (e.key === 'ArrowUp') st.current.keys.delete('up');
      if (e.key === 'ArrowDown') st.current.keys.delete('down');
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const moveMouse = (clientY: number) => {
    const cv = canvasRef.current; if (!cv || mode === '2p') return;
    const rect = cv.getBoundingClientRect();
    st.current.left = Math.max(PH / 2, Math.min(H - PH / 2, ((clientY - rect.top) / rect.height) * H));
    if (status !== 'playing') draw();
  };
  const start = () => { if (status === 'over') restart(); setStatus('playing'); sfx.click(); };
  const winner = score.left >= WIN ? 'left' : score.right >= WIN ? 'right' : null;

  return (
    <div>
      <Hud items={[['You', score.left], [mode === 'cpu' ? 'Computer' : 'Player 2', score.right], ['Match wins', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        <button type="button" aria-pressed={mode === 'cpu'} onClick={() => { setMode('cpu'); restart(); }} className={`chip ${mode === 'cpu' ? 'chip-active' : ''}`}><Bot size={15} /> Vs Computer</button>
        <button type="button" aria-pressed={mode === '2p'} onClick={() => { setMode('2p'); restart(); }} className={`chip ${mode === '2p' ? 'chip-active' : ''}`}><Users size={15} /> 2 Players (W/S vs ↑/↓)</button>
      </div>
      <div className="relative mx-auto w-full max-w-[640px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full rounded-2xl shadow-inner" role="img" aria-label="Pong game board" data-testid="pong-board"
          onMouseMove={(e) => moveMouse(e.clientY)}
          onTouchMove={(e) => moveMouse(e.touches[0].clientY)} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div>
              <p className="text-2xl font-black">
                {status === 'over' ? (mode === 'cpu' ? (winner === 'left' ? '🎉 You win!' : '🤖 Computer wins') : `🎉 ${winner === 'left' ? 'Player 1' : 'Player 2'} wins!`)
                  : status === 'paused' ? 'Paused' : `First to ${WIN} wins`}
              </p>
              <p className="mt-1 text-sm opacity-85">{mode === 'cpu' ? 'Mouse, touch, or W/S keys' : 'Player 1: W/S · Player 2: ↑/↓'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
