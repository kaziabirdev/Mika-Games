import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const W = 640, H = 480, COLS = 10, ROWS = 6;
const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#22c55e', '#06b6d4', '#8b5cf6'];
interface Brick { x: number; y: number; w: number; h: number; alive: boolean; color: string; row: number; }
function makeBricks(level: number): Brick[] {
  const bw = (W - 40) / COLS, bh = 22, out: Brick[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (level > 1 && (r + c + level) % 7 === 0) continue; // gaps on later levels
    out.push({ x: 20 + c * bw + 2, y: 50 + r * (bh + 5), w: bw - 4, h: bh, alive: true, color: COLORS[r], row: r });
  }
  return out;
}

export default function Breakout() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ paddle: W / 2, ball: { x: W / 2, y: H - 60, vx: 220, vy: -280 }, bricks: makeBricks(1), keys: new Set<string>() });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const { best, submit } = useHighScore('breakout');
  const scoreRef = useRef(0); scoreRef.current = score;

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const dark = document.documentElement.classList.contains('dark');
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, dark ? '#1e1b4b' : '#e0e7ff'); grad.addColorStop(1, dark ? '#0f172a' : '#f5f3ff');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    for (const b of st.current.bricks) {
      if (!b.alive) continue;
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, 5);
    }
    const { paddle, ball } = st.current;
    ctx.fillStyle = '#7c3aed';
    ctx.beginPath(); ctx.roundRect(paddle - 55, H - 28, 110, 14, 7); ctx.fill();
    ctx.fillStyle = '#ec4899';
    ctx.beginPath(); ctx.arc(ball.x, ball.y, 9, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.arc(ball.x - 3, ball.y - 3, 3, 0, 7); ctx.fill();
  }, []);

  const resetBall = useCallback(() => {
    const speed = 300 + level * 30;
    const angle = (Math.random() * 0.6 - 0.3) - Math.PI / 2;
    st.current.ball = { x: st.current.paddle, y: H - 48, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
  }, [level]);

  const restart = useCallback(() => {
    st.current.bricks = makeBricks(1); st.current.paddle = W / 2;
    setScore(0); setLives(3); setLevel(1); setStatus('ready');
    st.current.ball = { x: W / 2, y: H - 48, vx: 200, vy: -300 };
    draw();
  }, [draw]);

  useEffect(() => { draw(); }, [draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current;
      if (s.keys.has('left')) s.paddle -= 520 * dt;
      if (s.keys.has('right')) s.paddle += 520 * dt;
      s.paddle = Math.max(55, Math.min(W - 55, s.paddle));
      const b = s.ball;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < 9) { b.x = 9; b.vx = Math.abs(b.vx); sfx.hit(); }
      if (b.x > W - 9) { b.x = W - 9; b.vx = -Math.abs(b.vx); sfx.hit(); }
      if (b.y < 9) { b.y = 9; b.vy = Math.abs(b.vy); sfx.hit(); }
      // paddle bounce with angle control
      if (b.vy > 0 && b.y > H - 42 && b.y < H - 14 && Math.abs(b.x - s.paddle) < 62) {
        const rel = (b.x - s.paddle) / 62;
        const speed = Math.min(560, Math.hypot(b.vx, b.vy) * 1.02);
        const angle = rel * 1.1 - Math.PI / 2;
        b.vx = Math.cos(angle) * speed; b.vy = Math.sin(angle) * speed; b.y = H - 42;
        sfx.click();
      }
      for (const brick of s.bricks) {
        if (!brick.alive) continue;
        if (b.x > brick.x - 8 && b.x < brick.x + brick.w + 8 && b.y > brick.y - 8 && b.y < brick.y + brick.h + 8) {
          brick.alive = false;
          const overlapX = Math.min(b.x - (brick.x - 8), brick.x + brick.w + 8 - b.x);
          const overlapY = Math.min(b.y - (brick.y - 8), brick.y + brick.h + 8 - b.y);
          if (overlapX < overlapY) b.vx = -b.vx; else b.vy = -b.vy;
          const pts = (ROWS - brick.row) * 10;
          setScore((sc) => { const ns = sc + pts; submit(ns); return ns; });
          sfx.eat();
          break;
        }
      }
      if (s.bricks.every((x) => !x.alive)) {
        const next = level + 1; setLevel(next); s.bricks = makeBricks(next); resetBall(); sfx.win();
      }
      if (b.y > H + 12) {
        setLives((l) => {
          if (l <= 1) { setStatus('over'); sfx.over(); return 0; }
          resetBall(); sfx.hit(); return l - 1;
        });
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, level, resetBall, submit]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') { st.current.keys.add('left'); e.preventDefault(); }
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') { st.current.keys.add('right'); e.preventDefault(); }
      if (e.key === ' ' || e.key.toLowerCase() === 'p') { e.preventDefault(); setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' || s === 'ready' ? 'playing' : s)); }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') st.current.keys.delete('left');
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') st.current.keys.delete('right');
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const movePaddle = (clientX: number) => {
    const cv = canvasRef.current; if (!cv) return;
    const rect = cv.getBoundingClientRect();
    st.current.paddle = Math.max(55, Math.min(W - 55, ((clientX - rect.left) / rect.width) * W));
    if (status !== 'playing') draw();
  };
  const start = () => { if (status === 'over') restart(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', `${lives} ${'❤️'.repeat(lives)}`], ['Level', level]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[640px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full rounded-2xl shadow-inner" role="img" aria-label="Breakout game board" data-testid="breakout-board"
          onMouseMove={(e) => movePaddle(e.clientX)}
          onTouchMove={(e) => { movePaddle(e.touches[0].clientX); }}
          onClick={() => { if (status === 'ready') start(); }} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div>
              <p className="text-2xl font-black">{status === 'over' ? `Game over — ${score} points` : status === 'paused' ? 'Paused' : 'Ready?'}</p>
              <p className="mt-1 text-sm opacity-85">Mouse, touch, or arrow keys move the paddle</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
