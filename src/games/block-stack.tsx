import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const COLS = 10, ROWS = 20, CELL = 26;
const SHAPES: Record<string, number[][]> = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};
const COLORS: Record<string, string> = { I: '#22d3ee', O: '#facc15', T: '#a855f7', S: '#22c55e', Z: '#ef4444', J: '#3b82f6', L: '#f97316' };
const KEYS = Object.keys(SHAPES);
type Grid = (string | null)[][];
const emptyGrid = (): Grid => Array.from({ length: ROWS }, () => Array(COLS).fill(null));
interface Piece { type: string; shape: number[][]; x: number; y: number; }

function collides(grid: Grid, p: Piece): boolean {
  return p.shape.some((row, dy) => row.some((v, dx) => {
    if (!v) return false;
    const x = p.x + dx, y = p.y + dy;
    return x < 0 || x >= COLS || y >= ROWS || (y >= 0 && grid[y][x]);
  }));
}
function rotate(shape: number[][]): number[][] {
  return shape[0].map((_, i) => shape.map((r) => r[i]).reverse());
}

export default function BlockStack() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nextRef = useRef<HTMLCanvasElement>(null);
  const st = useRef<{ grid: Grid; piece: Piece | null; next: string; bag: string[]; acc: number }>({
    grid: emptyGrid(), piece: null, next: 'T', bag: [], acc: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [lines, setLines] = useState(0);
  const [level, setLevel] = useState(1);
  const { best, submit } = useHighScore('block-stack');
  const levelRef = useRef(1);

  const drawCell = (ctx: CanvasRenderingContext2D, x: number, y: number, color: string, cell = CELL, ghost = false) => {
    ctx.fillStyle = color; ctx.globalAlpha = ghost ? 0.25 : 1;
    ctx.beginPath(); ctx.roundRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2, 4); ctx.fill();
    ctx.globalAlpha = ghost ? 0.25 : 0.35; ctx.fillStyle = '#fff';
    ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, 5);
    ctx.globalAlpha = 1;
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const dark = document.documentElement.classList.contains('dark');
    ctx.fillStyle = dark ? '#111827' : '#eef2ff'; ctx.fillRect(0, 0, COLS * CELL, ROWS * CELL);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)';
    for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, ROWS * CELL); ctx.stroke(); }
    const s = st.current;
    s.grid.forEach((row, y) => row.forEach((v, x) => { if (v) drawCell(ctx, x, y, COLORS[v]); }));
    if (s.piece) {
      const ghost = { ...s.piece };
      while (!collides(s.grid, { ...ghost, y: ghost.y + 1 })) ghost.y++;
      ghost.shape.forEach((row, dy) => row.forEach((v, dx) => { if (v && ghost.y + dy >= 0) drawCell(ctx, ghost.x + dx, ghost.y + dy, COLORS[ghost.type], CELL, true); }));
      s.piece.shape.forEach((row, dy) => row.forEach((v, dx) => { if (v && s.piece!.y + dy >= 0) drawCell(ctx, s.piece!.x + dx, s.piece!.y + dy, COLORS[s.piece!.type]); }));
    }
    const nv = nextRef.current; const nctx = nv?.getContext('2d');
    if (nv && nctx) {
      nctx.clearRect(0, 0, nv.width, nv.height);
      const shape = SHAPES[s.next];
      const offX = (4 - shape[0].length) / 2, offY = (4 - shape.length) / 2;
      shape.forEach((row, dy) => row.forEach((v, dx) => { if (v) drawCell(nctx, offX + dx, offY + dy, COLORS[s.next], 22); }));
    }
  }, []);

  const spawn = useCallback((): boolean => {
    const s = st.current;
    if (!s.bag.length) s.bag = [...KEYS].sort(() => Math.random() - 0.5);
    const type = s.next;
    s.next = s.bag.pop()!;
    const shape = SHAPES[type].map((r) => [...r]);
    s.piece = { type, shape, x: Math.floor((COLS - shape[0].length) / 2), y: type === 'I' ? -1 : 0 };
    return !collides(s.grid, s.piece);
  }, []);

  const reset = useCallback(() => {
    st.current = { grid: emptyGrid(), piece: null, next: KEYS[Math.floor(Math.random() * KEYS.length)], bag: [], acc: 0 };
    setScore(0); setLines(0); setLevel(1); levelRef.current = 1;
    spawn(); draw();
  }, [draw, spawn]);

  useEffect(() => { reset(); }, [reset]);

  const lock = useCallback(() => {
    const s = st.current; if (!s.piece) return;
    let aboveTop = false;
    s.piece.shape.forEach((row, dy) => row.forEach((v, dx) => {
      if (!v) return;
      const y = s.piece!.y + dy, x = s.piece!.x + dx;
      if (y < 0) aboveTop = true; else s.grid[y][x] = s.piece!.type;
    }));
    const clearedRows = s.grid.filter((row) => row.every(Boolean)).length;
    if (clearedRows) {
      s.grid = s.grid.filter((row) => !row.every(Boolean));
      while (s.grid.length < ROWS) s.grid.unshift(Array(COLS).fill(null));
      const pts = [0, 100, 300, 500, 800][clearedRows] * levelRef.current;
      setScore((sc) => { const ns = sc + pts; submit(ns); return ns; });
      setLines((l) => { const nl = l + clearedRows; const lv = Math.floor(nl / 10) + 1; levelRef.current = lv; setLevel(lv); return nl; });
      sfx.score();
    } else sfx.hit();
    if (aboveTop || !spawn()) { setStatus('over'); sfx.over(); }
    draw();
  }, [draw, spawn, submit]);

  const move = useCallback((dx: number, dy: number) => {
    const s = st.current; if (!s.piece) return;
    const next = { ...s.piece, x: s.piece.x + dx, y: s.piece.y + dy };
    if (!collides(s.grid, next)) { s.piece = next; draw(); }
    else if (dy > 0) lock();
  }, [draw, lock]);

  const rotatePiece = useCallback(() => {
    const s = st.current; if (!s.piece) return;
    const rotated = { ...s.piece, shape: rotate(s.piece.shape) };
    for (const kick of [0, -1, 1, -2, 2]) {
      const candidate = { ...rotated, x: rotated.x + kick };
      if (!collides(s.grid, candidate)) { s.piece = candidate; sfx.click(); draw(); return; }
    }
  }, [draw]);

  const hardDrop = useCallback(() => {
    const s = st.current; if (!s.piece) return;
    let dist = 0;
    while (!collides(s.grid, { ...s.piece, y: s.piece.y + 1 })) { s.piece.y++; dist++; }
    setScore((sc) => sc + dist * 2);
    lock();
  }, [lock]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = (t - last) / 1000; last = t;
      const s = st.current;
      s.acc += dt;
      const interval = Math.max(0.09, 0.75 - (levelRef.current - 1) * 0.07);
      if (s.acc >= interval) { s.acc = 0; move(0, 1); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, move]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (status !== 'playing') {
        if (e.key === ' ' && status === 'ready') { e.preventDefault(); setStatus('playing'); }
        return;
      }
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') { e.preventDefault(); move(-1, 0); }
      else if (e.key === 'ArrowRight' || k === 'd') { e.preventDefault(); move(1, 0); }
      else if (e.key === 'ArrowDown' || k === 's') { e.preventDefault(); move(0, 1); setScore((sc) => sc + 1); }
      else if (e.key === 'ArrowUp' || k === 'w' || k === 'x') { e.preventDefault(); rotatePiece(); }
      else if (e.key === ' ') { e.preventDefault(); hardDrop(); }
      else if (k === 'p') setStatus('paused');
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [status, move, rotatePiece, hardDrop]);

  const start = () => { if (status === 'over') reset(); setStatus('playing'); sfx.click(); };
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lines', lines], ['Level', level]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="flex flex-wrap items-start justify-center gap-4">
        <div className="relative">
          <canvas ref={canvasRef} width={COLS * CELL} height={ROWS * CELL} className="game-canvas max-w-full rounded-2xl shadow-inner" role="img" aria-label="Block Stack board" data-testid="block-stack-board"
            onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() }; }}
            onTouchEnd={(e) => {
              if (!touch.current || status !== 'playing') return;
              const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y;
              if (Math.hypot(dx, dy) < 18) rotatePiece();
              else if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, 0);
              else if (dy > 60) hardDrop();
              else move(0, 1);
              touch.current = null;
            }} />
          {status !== 'playing' && (
            <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
              <div>
                <p className="text-2xl font-black">{status === 'over' ? `Game over — ${score}` : status === 'paused' ? 'Paused' : 'Ready?'}</p>
                <p className="mt-1 px-3 text-sm opacity-85">Arrows move · ↑ rotate · Space hard drop</p>
                <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
              </div>
            </div>
          )}
        </div>
        <div className="panel !p-4 text-center">
          <p className="text-xs font-bold uppercase tracking-wider opacity-55">Next</p>
          <canvas ref={nextRef} width={88} height={88} aria-label="Next block" />
          <p className="mt-2 max-w-32 text-xs opacity-60">Clear 10 lines to level up. Speed rises each level.</p>
        </div>
      </div>
      <div className="mx-auto mt-4 grid max-w-sm grid-cols-4 gap-2 sm:hidden" aria-label="Touch controls">
        <button type="button" className="btn-secondary !px-0" aria-label="Move left" onClick={() => status === 'playing' && move(-1, 0)}><ArrowLeft /></button>
        <button type="button" className="btn-secondary !px-0" aria-label="Rotate" onClick={() => status === 'playing' && rotatePiece()}><ArrowUp /></button>
        <button type="button" className="btn-secondary !px-0" aria-label="Move right" onClick={() => status === 'playing' && move(1, 0)}><ArrowRight /></button>
        <button type="button" className="btn-secondary !px-0" aria-label="Drop" onClick={() => status === 'playing' && hardDrop()}><ArrowDown /></button>
      </div>
    </div>
  );
}
