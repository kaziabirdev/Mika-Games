import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Gomoku (five in a row) on 15x15 vs CPU. AI scores every empty point by the
// lines it creates/blocks (open fours, fours, open threes...) with an
// attack/defence weight per difficulty. Keyboard cursor + click/tap.
const N = 15, CELL = 34, PAD = 26, SIZE = PAD * 2 + CELL * (N - 1);
type Cell = 0 | 1 | 2; // 1 you (black), 2 cpu (white)
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;

function lineInfo(b: Cell[], x: number, y: number, p: Cell, dx: number, dy: number) {
  let count = 1, open = 0;
  for (const sgn of [1, -1]) {
    let i = 1;
    while (true) {
      const nx = x + dx * i * sgn, ny = y + dy * i * sgn;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) break;
      const v = b[ny * N + nx];
      if (v === p) { count++; i++; }
      else { if (v === 0) open++; break; }
    }
  }
  return { count, open };
}
function pointScore(b: Cell[], x: number, y: number, p: Cell) {
  let total = 0, threats = 0;
  for (const [dx, dy] of DIRS) {
    const { count, open } = lineInfo(b, x, y, p, dx, dy);
    if (count >= 5) total += 1_000_000;
    else if (count === 4) { total += open === 2 ? 120_000 : open === 1 ? 12_000 : 0; if (open > 0) threats++; }
    else if (count === 3) { total += open === 2 ? 6_000 : open === 1 ? 600 : 0; if (open === 2) threats++; }
    else if (count === 2) total += open === 2 ? 220 : open === 1 ? 40 : 0;
    else total += open === 2 ? 12 : 2;
  }
  if (threats >= 2) total += 80_000; // double threat
  return total;
}
function winnerAt(b: Cell[], x: number, y: number, p: Cell): [number, number][] | null {
  for (const [dx, dy] of DIRS) {
    const cells: [number, number][] = [[x, y]];
    for (const sgn of [1, -1]) {
      let i = 1;
      while (true) {
        const nx = x + dx * i * sgn, ny = y + dy * i * sgn;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N || b[ny * N + nx] !== p) break;
        cells.push([nx, ny]); i++;
      }
    }
    if (cells.length >= 5) return cells;
  }
  return null;
}

export default function Gomoku() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [board, setBoard] = useState<Cell[]>(() => Array(N * N).fill(0));
  const [turn, setTurn] = useState<1 | 2>(1);
  const [win, setWin] = useState<{ p: Cell; cells: [number, number][] } | null>(null);
  const [draw, setDraw] = useState(false);
  const [cursor, setCursor] = useState<[number, number]>([7, 7]);
  const [level, setLevel] = useState(2);
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(0);
  const [wins, setWins] = useState(0);
  const { best, submit } = useHighScore('gomoku-wins');
  const winsRef = useRef(0);

  const reset = useCallback((first: 1 | 2 = 1) => {
    const b: Cell[] = Array(N * N).fill(0);
    if (first === 2) b[7 * N + 7] = 2;
    setBoard(b); setTurn(1); setWin(null); setDraw(false); setMoves(first === 2 ? 1 : 0); setCursor([7, 7]); setPaused(false);
  }, []);

  const place = useCallback((x: number, y: number, p: Cell, b: Cell[]) => {
    const nb = [...b]; nb[y * N + x] = p;
    setBoard(nb); setMoves((m) => m + 1);
    const w = winnerAt(nb, x, y, p);
    if (w) {
      setWin({ p, cells: w });
      if (p === 1) { winsRef.current += 1; setWins(winsRef.current); submit(winsRef.current); sfx.win(); } else sfx.over();
    } else if (nb.every((c) => c !== 0)) setDraw(true);
    else setTurn(p === 1 ? 2 : 1);
    return nb;
  }, [submit]);

  useEffect(() => {
    if (paused || turn !== 2 || win || draw) return;
    const t = setTimeout(() => {
      let bestScore = -1; const cands: [number, number][] = [];
      const atkW = [0.7, 1, 1.12][level - 1], defW = [0.75, 1.02, 1.05][level - 1];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (board[y * N + x] !== 0) continue;
        // Only consider points near existing stones.
        let near = false;
        for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < N && ny < N && board[ny * N + nx] !== 0) { near = true; break; }
        }
        if (!near) continue;
        let sc = pointScore(board, x, y, 2) * atkW + pointScore(board, x, y, 1) * defW;
        sc += (7 - Math.abs(7 - x) - Math.abs(7 - y)) * 0.4;
        if (level === 1) sc *= 0.75 + Math.random() * 0.6; // easy makes mistakes
        if (sc > bestScore + 0.001) { bestScore = sc; cands.length = 0; cands.push([x, y]); }
        else if (sc > bestScore - 0.001) cands.push([x, y]);
      }
      const [x, y] = cands[Math.floor(Math.random() * cands.length)] ?? [7, 7];
      sfx.click(); place(x, y, 2, board);
    }, 420);
    return () => clearTimeout(t);
  }, [turn, board, win, draw, paused, level, place]);

  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.fillStyle = '#dcb36a'; ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = 'rgba(90,60,20,.75)'; ctx.lineWidth = 1;
    for (let i = 0; i < N; i++) {
      ctx.beginPath(); ctx.moveTo(PAD, PAD + i * CELL); ctx.lineTo(SIZE - PAD, PAD + i * CELL); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(PAD + i * CELL, PAD); ctx.lineTo(PAD + i * CELL, SIZE - PAD); ctx.stroke();
    }
    ctx.fillStyle = '#5a3c14';
    for (const i of [3, 7, 11]) for (const j of [3, 7, 11]) { ctx.beginPath(); ctx.arc(PAD + i * CELL, PAD + j * CELL, 4, 0, 7); ctx.fill(); }
    // keyboard cursor
    if (!win && turn === 1) {
      ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 2.5;
      ctx.strokeRect(PAD + cursor[0] * CELL - 14, PAD + cursor[1] * CELL - 14, 28, 28);
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = board[y * N + x]; if (!v) continue;
      const cx = PAD + x * CELL, cy = PAD + y * CELL;
      const grad = ctx.createRadialGradient(cx - 5, cy - 6, 3, cx, cy, 15);
      if (v === 1) { grad.addColorStop(0, '#555'); grad.addColorStop(1, '#0a0a0a'); }
      else { grad.addColorStop(0, '#fff'); grad.addColorStop(1, '#c9c9c9'); }
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, 14.5, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.stroke();
    }
    if (win) {
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      const sorted = [...win.cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      ctx.beginPath();
      ctx.moveTo(PAD + sorted[0][0] * CELL, PAD + sorted[0][1] * CELL);
      ctx.lineTo(PAD + sorted[sorted.length - 1][0] * CELL, PAD + sorted[sorted.length - 1][1] * CELL);
      ctx.stroke();
    }
  }, [board, cursor, win, turn]);

  const tryPlace = (x: number, y: number) => {
    if (paused || win || draw || turn !== 1 || board[y * N + x] !== 0) return;
    sfx.click(); place(x, y, 1, board);
  };
  useKeys((e) => {
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      setCursor(([x, y]) => [Math.max(0, Math.min(N - 1, x + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0))), Math.max(0, Math.min(N - 1, y + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0)))]);
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tryPlace(cursor[0], cursor[1]); }
  }, [cursor, board, turn, win, draw, paused]);

  return (
    <div>
      <Hud items={[['Moves', moves], ['Wins', wins], ['Best wins', Math.max(best, wins)], ['Turn', win ? (win.p === 1 ? 'You win!' : 'CPU wins') : draw ? 'Draw' : turn === 1 ? 'You ⚫' : 'CPU ⚪']]}>
        {[1, 2, 3].map((l) => (
          <button key={l} type="button" className={`${level === l ? 'btn-primary' : 'btn-secondary'} !px-3 !py-2`} onClick={() => { setLevel(l); reset(); }}>{['Easy', 'Medium', 'Hard'][l - 1]}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => reset()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[560px]">
        <canvas ref={canvasRef} width={SIZE} height={SIZE} data-testid="gomoku-board" data-moves={moves}
          className="w-full touch-manipulation rounded-xl shadow-lg" role="img" aria-label="Gomoku board, click an intersection to place a stone"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const x = Math.round(((e.clientX - r.left) / r.width * SIZE - PAD) / CELL);
            const y = Math.round(((e.clientY - r.top) / r.height * SIZE - PAD) / CELL);
            if (x >= 0 && y >= 0 && x < N && y < N) { setCursor([x, y]); tryPlace(x, y); }
          }} />
      </div>
      {(win || draw) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary" onClick={() => reset(1)}>Play again (you first)</button>
          <button type="button" className="btn-secondary" onClick={() => reset(2)}>CPU first</button>
        </div>
      )}
      <p className="mt-3 text-center text-sm opacity-70">First to five stones in a row — across, down or diagonal. Watch for open threes and double threats!</p>
    </div>
  );
}
