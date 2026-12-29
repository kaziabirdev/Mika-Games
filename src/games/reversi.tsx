import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

type Cell = 0 | 1 | 2; // 1 black (you), 2 white
const DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const WEIGHTS = [
  [120,-20,20,5,5,20,-20,120],[-20,-40,-5,-5,-5,-5,-40,-20],[20,-5,15,3,3,15,-5,20],
  [5,-5,3,3,3,3,-5,5],[5,-5,3,3,3,3,-5,5],[20,-5,15,3,3,15,-5,20],
  [-20,-40,-5,-5,-5,-5,-40,-20],[120,-20,20,5,5,20,-20,120],
];
const startBoard = (): Cell[] => {
  const b = Array<Cell>(64).fill(0);
  b[27] = 2; b[28] = 1; b[35] = 1; b[36] = 2;
  return b;
};
function flipsFor(b: Cell[], idx: number, player: Cell): number[] {
  if (b[idx] !== 0) return [];
  const r = Math.floor(idx / 8); const c = idx % 8; const out: number[] = [];
  for (const [dr, dc] of DIRS) {
    const line: number[] = [];
    let nr = r + dr; let nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && b[nr * 8 + nc] === (player === 1 ? 2 : 1)) {
      line.push(nr * 8 + nc); nr += dr; nc += dc;
    }
    if (line.length && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && b[nr * 8 + nc] === player) out.push(...line);
  }
  return out;
}
const legal = (b: Cell[], player: Cell) => b.map((_, i) => i).filter((i) => flipsFor(b, i, player).length > 0);
function apply(b: Cell[], idx: number, player: Cell): Cell[] {
  const next = [...b] as Cell[];
  next[idx] = player;
  for (const f of flipsFor(b, idx, player)) next[f] = player;
  return next;
}
function evaluate(b: Cell[]): number {
  let s = 0;
  for (let i = 0; i < 64; i++) {
    if (b[i] === 2) s += WEIGHTS[Math.floor(i / 8)][i % 8];
    else if (b[i] === 1) s -= WEIGHTS[Math.floor(i / 8)][i % 8];
  }
  s += (legal(b, 2).length - legal(b, 1).length) * 6;
  return s;
}
function minimax(b: Cell[], depth: number, alpha: number, beta: number, turn: Cell): number {
  const moves = legal(b, turn);
  const other: Cell = turn === 1 ? 2 : 1;
  if (depth === 0 || (moves.length === 0 && legal(b, other).length === 0)) {
    const black = b.filter((x) => x === 1).length; const white = b.filter((x) => x === 2).length;
    if (moves.length === 0 && legal(b, other).length === 0) return (white - black) * 100;
    return evaluate(b);
  }
  if (moves.length === 0) return minimax(b, depth - 1, alpha, beta, other);
  if (turn === 2) {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, minimax(apply(b, m, 2), depth - 1, alpha, beta, 1)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, minimax(apply(b, m, 1), depth - 1, alpha, beta, 2)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}

export default function Reversi() {
  const [board, setBoard] = useState<Cell[]>(startBoard);
  const [turn, setTurn] = useState<Cell>(1);
  const [mode, setMode] = useState<'cpu' | '2p'>('cpu');
  const [level, setLevel] = useState(2);
  const [paused, setPaused] = useState(false);
  const [showHints, setShowHints] = useState(true);
  const [last, setLast] = useState(-1);
  const [message, setMessage] = useState('Black to move — tap a highlighted square.');
  const { best, submit } = useHighScore('reversi');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const black = board.filter((x) => x === 1).length;
  const white = board.filter((x) => x === 2).length;
  const moves = useMemo(() => legal(board, turn), [board, turn]);
  const over = legal(board, 1).length === 0 && legal(board, 2).length === 0;
  useEffect(() => { if (over) submit(black); }, [over, black, submit]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const reset = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setBoard(startBoard()); setTurn(1); setPaused(false); setLast(-1);
    setMessage('Black to move — tap a highlighted square.');
  }, []);

  const advance = useCallback((next: Cell[], player: Cell) => {
    const other: Cell = player === 1 ? 2 : 1;
    if (legal(next, other).length > 0) {
      setTurn(other);
      setMessage(other === 1 ? 'Black to move.' : mode === 'cpu' ? 'White (computer) is thinking…' : 'White to move.');
    } else if (legal(next, player).length > 0) {
      setTurn(player);
      setMessage(`${other === 1 ? 'Black' : 'White'} has no move and passes. ${player === 1 ? 'Black' : 'White'} again!`);
    } else {
      const b = next.filter((x) => x === 1).length; const w = next.filter((x) => x === 2).length;
      setMessage(b > w ? `🏆 Black wins ${b}–${w}!` : w > b ? `White wins ${w}–${b}.` : `Draw ${b}–${w}!`);
      if (b > w) sfx.win(); else sfx.over();
    }
  }, [mode]);

  const play = useCallback((idx: number, player: Cell, current: Cell[]) => {
    const flips = flipsFor(current, idx, player);
    if (!flips.length) return;
    const next = apply(current, idx, player);
    setBoard(next); setLast(idx);
    if (flips.length >= 4) sfx.score(); else sfx.click();
    advance(next, player);
  }, [advance]);

  useEffect(() => {
    if (mode !== 'cpu' || turn !== 2 || paused || over) return;
    timer.current = setTimeout(() => {
      const ms = legal(board, 2);
      if (!ms.length) return;
      const depth = [1, 3, 5][level - 1];
      let bestMove = ms[0]; let bestScore = -Infinity;
      for (const m of ms) {
        const s = minimax(apply(board, m, 2), depth - 1, -Infinity, Infinity, 1) + Math.random() * (level === 1 ? 30 : 2);
        if (s > bestScore) { bestScore = s; bestMove = m; }
      }
      play(bestMove, 2, board);
    }, 650);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [mode, turn, paused, over, board, level, play]);

  const humanTurn = !over && !paused && (mode === '2p' || turn === 1);

  return (
    <div>
      <Hud items={[['⚫ Black', black], ['⚪ White', white], ['Turn', over ? 'Game over' : turn === 1 ? 'Black' : 'White'], ['Best', Math.max(best, black)]]}>
        <select aria-label="Mode" value={mode} onChange={(e) => { setMode(e.target.value as 'cpu' | '2p'); reset(); }}
          className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold dark:border-neutral-700 dark:bg-neutral-900">
          <option value="cpu">Vs computer</option>
          <option value="2p">2 players</option>
        </select>
        {mode === 'cpu' && (
          <select aria-label="Difficulty" value={level} onChange={(e) => setLevel(Number(e.target.value))}
            className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold dark:border-neutral-700 dark:bg-neutral-900">
            <option value={1}>Easy</option><option value={2}>Medium</option><option value={3}>Hard</option>
          </select>
        )}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setShowHints((h) => !h)} aria-pressed={showHints}>💡 Hints {showHints ? 'on' : 'off'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="reversi-message" aria-live="polite">{paused ? '⏸ Paused' : message}</p>
      <div className="mx-auto w-full max-w-[520px] rounded-2xl bg-emerald-800 p-2.5 shadow-lg sm:p-3">
        <div className="grid grid-cols-8 gap-1" data-testid="reversi-board">
          {board.map((cell, i) => {
            const canPlay = humanTurn && moves.includes(i);
            return (
              <button key={i} type="button" data-square={i}
                aria-label={`Square ${'abcdefgh'[i % 8]}${Math.floor(i / 8) + 1}${cell === 1 ? ' black' : cell === 2 ? ' white' : canPlay ? ' — legal move' : ''}`}
                disabled={!canPlay}
                onClick={() => play(i, turn, board)}
                className={`relative aspect-square rounded-md bg-emerald-600 transition ${canPlay ? 'cursor-pointer hover:bg-emerald-500' : ''} ${last === i ? 'ring-2 ring-amber-300' : ''}`}>
                {cell !== 0 && (
                  <span className={`absolute inset-[7%] rounded-full shadow-md transition-transform duration-300 ${cell === 1 ? 'bg-neutral-900' : 'bg-white'}`}
                    style={{ boxShadow: cell === 1 ? 'inset -3px -4px 6px rgba(255,255,255,.25), 0 2px 4px rgba(0,0,0,.4)' : 'inset -3px -4px 6px rgba(0,0,0,.15), 0 2px 4px rgba(0,0,0,.4)' }} />
                )}
                {cell === 0 && canPlay && showHints && (
                  <span className="absolute inset-[38%] rounded-full bg-white/45" />
                )}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">
        Sandwich white discs between two black discs to flip them. Corners are gold — grab them!
        {over && <button type="button" className="btn-primary ml-3" onClick={reset}>Play again</button>}
      </p>
    </div>
  );
}
