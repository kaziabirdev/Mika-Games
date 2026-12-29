import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Fanorona (Madagascar): 9×5 board, 22 pieces each, centre empty. Move one
// step along a line to an empty point. Capture by APPROACH (step toward an
// enemy; the whole contiguous enemy line beyond is taken) or by WITHDRAWAL
// (step away; the contiguous enemy line behind you is taken). Captures are
// compulsory when available, and after a capture the same piece may keep
// capturing in a chain (never revisiting a point this turn) or stop.
// Diagonal lines exist only where (x+y) is even. Capture all enemy pieces,
// or leave them without a move, to win.
const W = 9, H = 5;
const idx = (x: number, y: number) => y * W + x;
const xy = (i: number): [number, number] => [i % W, Math.floor(i / W)];
type Owner = 0 | 1 | 2; // empty, you (violet), CPU (dark)

function dirsFrom(i: number): [number, number][] {
  const [x, y] = xy(i);
  const base: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if ((x + y) % 2 === 0) base.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  return base;
}
interface Move { from: number; to: number; captures: number[]; kind: 'approach' | 'withdrawal' | 'step' }
function lineOf(board: Owner[], x: number, y: number, dx: number, dy: number, foe: Owner): number[] {
  const out: number[] = [];
  let cx = x, cy = y;
  while (cx >= 0 && cx < W && cy >= 0 && cy < H && board[idx(cx, cy)] === foe) {
    out.push(idx(cx, cy)); cx += dx; cy += dy;
  }
  return out;
}
function movesFor(board: Owner[], me: Owner, onlyFrom?: number, visited?: Set<number>): Move[] {
  const foe = (me === 1 ? 2 : 1) as Owner;
  const captures: Move[] = [];
  const steps: Move[] = [];
  board.forEach((v, i) => {
    if (v !== me) return;
    if (onlyFrom !== undefined && i !== onlyFrom) return;
    const [x, y] = xy(i);
    for (const [dx, dy] of dirsFrom(i)) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const to = idx(nx, ny);
      if (board[to] !== 0) continue;
      if (visited?.has(to)) continue;
      const approach = lineOf(board, nx + dx, ny + dy, dx, dy, foe);
      const withdrawal = lineOf(board, x - dx, y - dy, -dx, -dy, foe);
      if (approach.length) captures.push({ from: i, to, captures: approach, kind: 'approach' });
      if (withdrawal.length) captures.push({ from: i, to, captures: withdrawal, kind: 'withdrawal' });
      if (!approach.length && !withdrawal.length) steps.push({ from: i, to, captures: [], kind: 'step' });
    }
  });
  // Captures are compulsory; during a chain only captures continue.
  if (onlyFrom !== undefined) return captures;
  return captures.length ? captures : steps;
}
function applyMove(board: Owner[], m: Move, me: Owner): Owner[] {
  const next = [...board];
  next[m.from] = 0; next[m.to] = me;
  m.captures.forEach((c) => { next[c] = 0; });
  return next;
}
const count = (b: Owner[], me: Owner) => b.filter((v) => v === me).length;

function initialBoard(): Owner[] {
  const b: Owner[] = Array(W * H).fill(0);
  for (let x = 0; x < W; x++) { b[idx(x, 0)] = 2; b[idx(x, 1)] = 2; b[idx(x, 3)] = 1; b[idx(x, 4)] = 1; }
  // middle row: B B W W _ W W B B  (CPU=2 top, you=1 bottom)
  const mid: Owner[] = [2, 2, 1, 1, 0, 1, 1, 2, 2];
  mid.forEach((v, x) => { b[idx(x, 2)] = v; });
  return b;
}

function cpuPick(board: Owner[], level: number, chainFrom?: number, visited?: Set<number>): Move | null {
  const moves = movesFor(board, 2, chainFrom, visited);
  if (!moves.length) return null;
  const scored = moves.map((m) => {
    const next = applyMove(board, m, 2);
    // chain potential + danger of reply capture
    const chain = m.captures.length
      ? movesFor(next, 2, m.to, new Set([...(visited ?? []), m.from])).reduce((a, c) => Math.max(a, c.captures.length), 0)
      : 0;
    const reply = level >= 2 ? movesFor(next, 1).reduce((a, r) => Math.max(a, r.captures.length), 0) : 0;
    const score = m.captures.length * 10 + chain * 6 - reply * (level === 3 ? 8 : 4)
      + Math.random() * (level === 1 ? 14 : level === 2 ? 3 : 0.5);
    return { m, score };
  }).sort((a, b) => b.score - a.score);
  return scored[0].m;
}

export default function Fanorona() {
  const [board, setBoard] = useState<Owner[]>(initialBoard);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [chainFrom, setChainFrom] = useState<number | null>(null);
  const [visited, setVisited] = useState<Set<number>>(new Set());
  const [cursor, setCursor] = useState(idx(4, 4));
  const [level, setLevel] = useState(2);
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState<0 | 1 | 2>(0);
  const [message, setMessage] = useState('Your move. Captures are compulsory — approach or withdraw to take a whole line!');
  const { best, submit } = useHighScore('fanorona-wins');
  const winsRef = useRef(best);
  const stRef = useRef({ board, turn, chainFrom, visited, paused, winner, level });
  stRef.current = { board, turn, chainFrom, visited, paused, winner, level };

  const reset = useCallback((lv = level) => {
    setBoard(initialBoard()); setTurn(1); setSelected(null); setChainFrom(null);
    setVisited(new Set()); setWinner(0); setPaused(false); setLevel(lv);
    setMessage('Your move. Captures are compulsory — approach or withdraw to take a whole line!');
  }, [level]);

  const endTurn = useCallback((next: Owner[], who: 1 | 2, note: string) => {
    const foe = (who === 1 ? 2 : 1) as 1 | 2;
    setChainFrom(null); setVisited(new Set()); setSelected(null);
    if (count(next, foe) === 0 || movesFor(next, foe).length === 0) {
      setWinner(who);
      if (who === 1) { winsRef.current += 1; submit(winsRef.current); sfx.win(); setMessage('🏆 You captured the board — Fanorona champion!'); }
      else { sfx.over(); setMessage('The CPU took your last pieces. Rematch?'); }
      return;
    }
    setTurn(foe);
    setMessage(note);
  }, [submit]);

  const doMove = useCallback((who: 1 | 2, m: Move) => {
    const s = stRef.current;
    const next = applyMove(s.board, m, who);
    setBoard(next);
    if (m.captures.length) {
      sfx.score();
      const newVisited = new Set(s.visited); newVisited.add(m.from);
      const cont = movesFor(next, who, m.to, newVisited);
      if (cont.length) {
        setChainFrom(m.to); setVisited(newVisited); setSelected(who === 1 ? m.to : null);
        setMessage(who === 1
          ? `Captured ${m.captures.length} by ${m.kind}! Keep capturing with the same piece, or End turn.`
          : `CPU captured ${m.captures.length} by ${m.kind} and may continue…`);
        return;
      }
    } else sfx.click();
    endTurn(next, who, who === 1 ? 'CPU to move…' : 'Your move.');
  }, [endTurn]);

  useEffect(() => {
    if (paused || winner || turn !== 2) return;
    const t = window.setTimeout(() => {
      const s = stRef.current;
      if (s.paused || s.winner || s.turn !== 2) return;
      const m = cpuPick(s.board, s.level, s.chainFrom ?? undefined, s.visited);
      if (m) doMove(2, m);
      else endTurn(s.board, 2, 'Your move.');
    }, 700);
    return () => window.clearTimeout(t);
  }, [turn, board, chainFrom, paused, winner, doMove, endTurn]);

  const myMoves = useMemo(
    () => (turn === 1 && !winner ? movesFor(board, 1, chainFrom ?? undefined, visited) : []),
    [board, turn, winner, chainFrom, visited],
  );
  const targets = useMemo(
    () => new Map(myMoves.filter((m) => m.from === selected).map((m) => [m.to, m])),
    [myMoves, selected],
  );
  const mustCapture = myMoves.some((m) => m.captures.length);

  const tap = useCallback((i: number) => {
    if (paused || winner || turn !== 1) return;
    setCursor(i);
    if (targets.has(i)) { doMove(1, targets.get(i)!); return; }
    if (board[i] === 1 && (chainFrom === null || chainFrom === i)) {
      if (myMoves.some((m) => m.from === i)) { setSelected(i); sfx.click(); }
      else setMessage(mustCapture ? 'A capture is available — you must take it with another piece.' : 'That piece has no move.');
    }
  }, [paused, winner, turn, targets, board, chainFrom, myMoves, mustCapture, doMove]);

  useKeys((e) => {
    const [x, y] = xy(cursor);
    if (e.key === 'ArrowLeft') setCursor(idx(Math.max(0, x - 1), y));
    if (e.key === 'ArrowRight') setCursor(idx(Math.min(W - 1, x + 1), y));
    if (e.key === 'ArrowUp') setCursor(idx(x, Math.max(0, y - 1)));
    if (e.key === 'ArrowDown') setCursor(idx(x, Math.min(H - 1, y + 1)));
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(cursor); }
    if ((e.key === 'e' || e.key === 'E') && chainFrom !== null && turn === 1) endTurn(board, 1, 'CPU to move…');
  }, [cursor, tap, chainFrom, turn, board, endTurn]);

  return (
    <div data-testid="fanorona-board" data-you={count(board, 1)} data-cpu={count(board, 2)} data-turn={turn} data-winner={winner}>
      <Hud items={[['Your pieces', count(board, 1)], ['CPU pieces', count(board, 2)], ['Turn', winner ? 'Over' : turn === 1 ? 'You' : 'CPU'], ['Wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => reset()}><RotateCcw size={16} /> New game</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Difficulty">
        {['Easy', 'Medium', 'Hard'].map((name, i) => (
          <button key={name} type="button" aria-pressed={level === i + 1} onClick={() => reset(i + 1)} className={`chip ${level === i + 1 ? 'chip-active' : ''}`}>{name}</button>
        ))}
        {chainFrom !== null && turn === 1 && !winner && (
          <button type="button" className="btn-primary !px-4 !py-1.5" onClick={() => endTurn(board, 1, 'CPU to move…')}>End turn (E)</button>
        )}
      </div>
      <p className="mb-3 text-center text-sm font-medium" role="status">{paused ? '⏸ Paused' : message}</p>
      <div className="mx-auto w-full max-w-xl rounded-2xl bg-amber-900 p-2.5">
        <div className="grid grid-cols-9 gap-1" role="grid" aria-label="Fanorona board">
          {board.map((v, i) => {
            const [x, y] = xy(i);
            const diag = (x + y) % 2 === 0;
            return (
              <button key={i} type="button" data-cell={i} data-owner={v}
                aria-label={`Point ${x + 1},${y + 1}${v === 1 ? ' your piece' : v === 2 ? ' CPU piece' : ''}`}
                onClick={() => tap(i)}
                className={`relative grid aspect-square place-items-center rounded-md transition ${diag ? 'bg-amber-200 dark:bg-amber-700' : 'bg-amber-100 dark:bg-amber-800'} ${selected === i ? 'ring-4 ring-violet-500' : ''} ${targets.has(i) ? 'ring-4 ring-emerald-400' : ''} ${cursor === i ? 'outline outline-2 outline-violet-400' : ''}`}>
                {diag && <span aria-hidden className="absolute inset-0 grid place-items-center text-[10px] text-amber-900/40 dark:text-amber-100/40">✕</span>}
                {v === 1 && <span className="relative grid h-4/5 w-4/5 place-items-center rounded-full bg-violet-600 text-white shadow">●</span>}
                {v === 2 && <span className="relative grid h-4/5 w-4/5 place-items-center rounded-full bg-neutral-800 text-white shadow">●</span>}
                {v === 0 && targets.has(i) && <span className="relative h-3 w-3 rounded-full bg-emerald-500" aria-hidden />}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-xs opacity-65">Step toward an enemy line to capture by approach, or step away to capture by withdrawal. ✕ points have diagonal lines. Chains can take many pieces in one turn!</p>
    </div>
  );
}
