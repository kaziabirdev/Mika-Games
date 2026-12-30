import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const N = 20;
type Pt = { x: number; y: number };
const randFood = (snake: Pt[]): Pt => {
  for (;;) { const p = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) }; if (!snake.some((s) => s.x === p.x && s.y === p.y)) return p; }
};

export default function Snake() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef<{ snake: Pt[]; dir: Pt; queue: Pt[]; food: Pt; acc: number }>({ snake: [], dir: { x: 1, y: 0 }, queue: [], food: { x: 15, y: 10 }, acc: 0 });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const { best, submit } = useHighScore('snake');
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    const snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
    state.current = { snake, dir: { x: 1, y: 0 }, queue: [], food: randFood(snake), acc: 0 };
    setScore(0);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cell = cv.width / N; const dark = document.documentElement.classList.contains('dark');
    ctx.fillStyle = dark ? '#14532d' : '#dcfce7'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = dark ? '#166534' : '#bbf7d0';
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if ((x + y) % 2 === 0) ctx.fillRect(x * cell, y * cell, cell, cell);
    const { snake, food } = state.current;
    // Vector apple drawn fully inside its cell — an emoji glyph is taller than
    // its font size and clipped at the board edge when food spawned in row 0.
    const ax = (food.x + 0.5) * cell, ay = (food.y + 0.56) * cell, ar = cell * 0.34;
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(ax - ar * 0.42, ay, ar * 0.78, 0, 7); ctx.arc(ax + ar * 0.42, ay, ar * 0.78, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(ax, ay + ar * 0.28, ar * 0.82, 0, 7); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = Math.max(1.5, cell * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ax, ay - ar * 0.55); ctx.quadraticCurveTo(ax + ar * 0.12, ay - ar * 1.05, ax + ar * 0.34, ay - ar * 1.18); ctx.stroke();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.ellipse(ax + ar * 0.52, ay - ar * 1.02, ar * 0.42, ar * 0.2, -0.5, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(ax - ar * 0.38, ay - ar * 0.3, ar * 0.2, ar * 0.34, 0.5, 0, 7); ctx.fill();
    snake.forEach((s, i) => {
      const t = i / Math.max(1, snake.length);
      ctx.fillStyle = i === 0 ? '#16a34a' : `rgb(${34 + t * 60},${197 - t * 60},94)`;
      const pad = i === 0 ? 1 : 2 + t * 2;
      ctx.beginPath(); ctx.roundRect(s.x * cell + pad, s.y * cell + pad, cell - pad * 2, cell - pad * 2, 6); ctx.fill();
      if (i === 0) {
        ctx.fillStyle = '#fff';
        const ex = state.current.dir.x * 3, ey = state.current.dir.y * 3;
        ctx.beginPath(); ctx.arc((s.x + 0.35) * cell + ex, (s.y + 0.4) * cell + ey, 2.6, 0, 7); ctx.arc((s.x + 0.65) * cell + ex, (s.y + 0.4) * cell + ey, 2.6, 0, 7); ctx.fill();
      }
    });
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = (t - last) / 1000; last = t;
      const st = state.current;
      const speed = Math.min(16, 7 + Math.floor(score / 50)); // cells per second, ramps up
      st.acc += dt * speed;
      while (st.acc >= 1) {
        st.acc -= 1;
        if (st.queue.length) { const d = st.queue.shift()!; if (d.x !== -st.dir.x || d.y !== -st.dir.y) st.dir = d; }
        const head = { x: st.snake[0].x + st.dir.x, y: st.snake[0].y + st.dir.y };
        if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N || st.snake.some((s) => s.x === head.x && s.y === head.y)) {
          setStatus('over'); submit(score); sfx.over(); draw(); return;
        }
        st.snake.unshift(head);
        if (head.x === st.food.x && head.y === st.food.y) { setScore((s) => s + 10); sfx.eat(); st.food = randFood(st.snake); }
        else st.snake.pop();
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, score, draw, submit]);

  const turn = useCallback((x: number, y: number) => {
    const st = state.current;
    const last = st.queue[st.queue.length - 1] || st.dir;
    if (last.x === x && last.y === y) return;
    if (st.queue.length < 3) st.queue.push({ x, y });
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const map: Record<string, [number, number]> = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
      if (map[k]) { e.preventDefault(); if (statusRef.current === 'ready') setStatus('playing'); turn(...map[k]); }
      if (k === ' ' || k === 'p') { e.preventDefault(); setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' || s === 'ready' ? 'playing' : s)); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [turn]);

  const touch = useRef<Pt | null>(null);
  const start = () => { if (status === 'over') reset(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Length', state.current.snake.length || 3]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[480px]">
        <canvas ref={canvasRef} width={480} height={480} className="game-canvas w-full rounded-2xl shadow-inner" role="img" aria-label="Snake game board" data-testid="snake-board"
          onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchMove={(e) => {
            if (!touch.current) return;
            const dx = e.touches[0].clientX - touch.current.x, dy = e.touches[0].clientY - touch.current.y;
            if (Math.hypot(dx, dy) < 24) return;
            if (statusRef.current === 'ready') setStatus('playing');
            turn(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0, Math.abs(dx) > Math.abs(dy) ? 0 : Math.sign(dy));
            touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div>
              <p className="text-2xl font-black">{status === 'over' ? `Game over — ${score} points` : status === 'paused' ? 'Paused' : 'Ready?'}</p>
              <p className="mt-1 text-sm opacity-85">{status === 'ready' ? 'Arrow keys, WASD, or swipe to steer' : status === 'over' && score >= best && score > 0 ? '🏆 New high score!' : ''}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-4 grid w-44 grid-cols-3 gap-1.5 sm:hidden" aria-label="Direction pad">
        <span /><button type="button" className="btn-secondary !px-0" aria-label="Up" onClick={() => { if (status === 'ready') setStatus('playing'); turn(0, -1); }}>⬆️</button><span />
        <button type="button" className="btn-secondary !px-0" aria-label="Left" onClick={() => turn(-1, 0)}>⬅️</button>
        <button type="button" className="btn-secondary !px-0" aria-label="Down" onClick={() => turn(0, 1)}>⬇️</button>
        <button type="button" className="btn-secondary !px-0" aria-label="Right" onClick={() => turn(1, 0)}>➡️</button>
      </div>
    </div>
  );
}
