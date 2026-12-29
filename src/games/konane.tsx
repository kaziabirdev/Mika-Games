import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Konane — Hawaiian checkers on an 8×8 board filled in a checker pattern.
// The two centre stones are removed to open the game; after that every move
// is an orthogonal jump over an enemy stone into an empty square, capturing
// it. Chain jumps with the same stone are allowed (stop any time). If you
// cannot jump on your turn, you lose — stone count does not matter.
type Owner = 0 | 1 | 2; // empty, you/dark, cpu/light
const N = 8;
const idx = (x: number, y: number) => y * N + x;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function initialBoard(): Owner[] {
  const b: Owner[] = Array.from({ length: 64 }, (_, i) => (((i % N) + Math.floor(i / N)) % 2 === 0 ? 1 : 2));
  b[idx(3, 3)] = 0; // a dark centre stone removed
  b[idx(4, 3)] = 0; // an adjacent light centre stone removed
  return b;
}
interface Jump { from: number; over: number; to: number }
function jumpsFrom(board: Owner[], at: number): Jump[] {
  const owner = board[at];
  if (!owner) return [];
  const x = at % N, y = Math.floor(at / N);
  const out: Jump[] = [];
  for (const [dx, dy] of DIRS) {
    const mx = x + dx, my = y + dy, tx = x + dx * 2, ty = y + dy * 2;
    if (tx < 0 || tx >= N || ty < 0 || ty >= N) continue;
    if (board[idx(mx, my)] !== 0 && board[idx(mx, my)] !== owner && board[idx(tx, ty)] === 0) {
      out.push({ from: at, over: idx(mx, my), to: idx(tx, ty) });
    }
  }
  return out;
}
function applyJump(board: Owner[], j: Jump): Owner[] {
  const next = [...board];
  next[j.to] = next[j.from]; next[j.from] = 0; next[j.over] = 0;
  return next;
}
function allJumps(board: Owner[], owner: Owner): Jump[] {
  const out: Jump[] = [];
  board.forEach((v, i) => { if (v === owner) out.push(...jumpsFrom(board, i)); });
  return out;
}
// Every complete turn (a jump plus any chain continuation, stopping anywhere).
function turnOptions(board: Owner[], owner: Owner): Owner[][] {
  const results: Owner[][] = [];
  const seen = new Set<string>();
  const walk = (b: Owner[], at: number, depth: number) => {
    for (const j of jumpsFrom(b, at)) {
      const next = applyJump(b, j);
      const key = next.join('');
      if (!seen.has(key)) { seen.add(key); results.push(next); }
      if (depth < 8) walk(next, j.to, depth + 1);
    }
  };
  board.forEach((v, i) => { if (v === owner) walk(board, i, 0); });
  return results;
}
function evaluate(board: Owner[]): number {
  const cpu = board.filter((v) => v === 2).length;
  const you = board.filter((v) => v === 1).length;
  const cpuMob = allJumps(board, 2).length;
  const youMob = allJumps(board, 1).length;
  return (cpu - you) * 12 + (cpuMob - youMob) * 3;
}
function minimax(board: Owner[], turn: Owner, depth: number, alpha: number, beta: number): number {
  const options = turnOptions(board, turn);
  if (!options.length) return turn === 2 ? -10000 - depth : 10000 + depth;
  if (depth === 0) return evaluate(board);
  if (turn === 2) {
    let best = -Infinity;
    for (const next of options) {
      best = Math.max(best, minimax(next, 1, depth - 1, alpha, beta));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const next of options) {
    best = Math.min(best, minimax(next, 2, depth - 1, alpha, beta));
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}
function cpuMove(board: Owner[], level: number): Owner[] | null {
  const options = turnOptions(board, 2);
  if (!options.length) return null;
  if (level === 1 && Math.random() < 0.45) return options[Math.floor(Math.random() * options.length)];
  const depth = level === 1 ? 1 : level === 2 ? 2 : 3;
  let bestScore = -Infinity;
  let best: Owner[][] = [];
  for (const next of options) {
    const score = minimax(next, 1, depth - 1, -Infinity, Infinity) + Math.random() * 0.5;
    if (score > bestScore + 0.001) { bestScore = score; best = [next]; }
    else if (Math.abs(score - bestScore) <= 0.001) best.push(next);
  }
  return best[Math.floor(Math.random() * best.length)];
}

export default function Konane() {
  const [board, setBoard] = useState<Owner[]>(initialBoard);
  const [turn, setTurn] = useState<Owner>(1);
  const [selected, setSelected] = useState(-1);
  const [chainAt, setChainAt] = useState(-1); // stone that may continue jumping
  const [level, setLevel] = useState(2);
  const [twoPlayer, setTwoPlayer] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cursor, setCursor] = useState(27);
  const [history, setHistory] = useState<{ board: Owner[]; turn: Owner }[]>([]);
  const [message, setMessage] = useState('You are dark. Jump over a light stone into an empty square to capture it.');
  const { best, submit } = useHighScore('konane-wins');
  const winsRef = useRef(best);
  const countedRef = useRef(false);

  const youCount = board.filter((v) => v === 1).length;
  const cpuCount = board.filter((v) => v === 2).length;
  const legal = useMemo(() => allJumps(board, turn), [board, turn]);
  const winner: Owner = legal.length === 0 ? (turn === 1 ? 2 : 1) : 0;
  const targets = useMemo(() => {
    if (selected < 0) return new Map<number, Jump>();
    return new Map(jumpsFrom(board, selected).map((j) => [j.to, j]));
  }, [board, selected]);
  const humanTurn = winner === 0 && !paused && (twoPlayer || turn === 1);

  useEffect(() => {
    if (winner === 1 && !twoPlayer && !countedRef.current) {
      countedRef.current = true;
      winsRef.current += 1; submit(winsRef.current); sfx.win();
    }
    if (winner !== 0) {
      setMessage(winner === 1
        ? (twoPlayer ? '🏆 Dark wins — Light has no jump!' : '🏆 You win — the CPU has no jump left!')
        : (twoPlayer ? '🏆 Light wins — Dark has no jump!' : 'The CPU wins — you have no jump left. Rematch?'));
    }
  }, [winner, twoPlayer, submit]);

  const endTurn = useCallback((nextBoard: Owner[]) => {
    setSelected(-1); setChainAt(-1);
    setTurn((t) => (t === 1 ? 2 : 1));
    void nextBoard;
  }, []);

  const doJump = useCallback((j: Jump) => {
    setHistory((h) => [...h.slice(-40), { board, turn }]);
    const next = applyJump(board, j);
    sfx.hit();
    setBoard(next);
    const more = jumpsFrom(next, j.to);
    if (more.length) {
      setChainAt(j.to); setSelected(j.to);
      setMessage('Captured! Chain another jump with the same stone, or end your turn.');
    } else {
      setMessage(turn === 1 ? 'Captured! CPU to move.' : 'Captured! Your move.');
      endTurn(next);
    }
  }, [board, turn, endTurn]);

  useEffect(() => {
    if (twoPlayer || paused || winner !== 0 || turn !== 2) return;
    const t = setTimeout(() => {
      const next = cpuMove(board, level);
      if (!next) return;
      setHistory((h) => [...h.slice(-40), { board, turn }]);
      setBoard(next); setSelected(-1); setChainAt(-1); setTurn(1);
      sfx.click();
      setMessage('CPU jumped. Your move — find a capture!');
    }, 650);
    return () => clearTimeout(t);
  }, [board, turn, level, paused, twoPlayer, winner]);

  const tap = (i: number) => {
    if (!humanTurn) return;
    setCursor(i);
    if (targets.has(i)) { doJump(targets.get(i)!); return; }
    if (chainAt >= 0) { setMessage('Finish the chain with the highlighted stone, or press End turn.'); return; }
    if (board[i] === turn) {
      if (jumpsFrom(board, i).length) { setSelected(i); sfx.click(); }
      else setMessage('That stone has no jump. Every move must capture.');
    }
  };

  const restart = (lv = level, tp = twoPlayer) => {
    setLevel(lv); setTwoPlayer(tp);
    setBoard(initialBoard()); setTurn(1); setSelected(-1); setChainAt(-1);
    setHistory([]); setPaused(false); countedRef.current = false;
    setMessage(tp ? 'Dark to move. Jump to capture — no jump means you lose.' : 'You are dark. Jump over a light stone into an empty square to capture it.');
  };
  const undo = () => {
    if (!history.length || paused) return;
    // In CPU mode undo a full round (your move + CPU reply) when possible.
    const steps = !twoPlayer && history.length >= 2 && turn === 1 ? 2 : 1;
    const target = history[history.length - steps];
    setBoard(target.board); setTurn(target.turn);
    setHistory(history.slice(0, history.length - steps));
    setSelected(-1); setChainAt(-1); countedRef.current = false;
    setMessage('Undone. Your move.');
  };

  useKeys((e) => {
    const x = cursor % N, y = Math.floor(cursor / N);
    if (e.key === 'ArrowLeft') { setCursor(idx(Math.max(0, x - 1), y)); e.preventDefault(); }
    if (e.key === 'ArrowRight') { setCursor(idx(Math.min(N - 1, x + 1), y)); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setCursor(idx(x, Math.max(0, y - 1))); e.preventDefault(); }
    if (e.key === 'ArrowDown') { setCursor(idx(x, Math.min(N - 1, y + 1))); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { tap(cursor); e.preventDefault(); }
    if (e.key.toLowerCase() === 'e' && chainAt >= 0 && humanTurn) endTurn(board);
  }, [cursor, board, chainAt, humanTurn, turn, selected, paused, winner, twoPlayer]);

  return (
    <div data-testid="konane-board" data-you={youCount} data-cpu={cpuCount} data-turn={turn} data-winner={winner} data-legal={legal.length}>
      <Hud items={[['Dark (you)', youCount], ['Light (CPU)', cpuCount], ['Captured by you', 31 - cpuCount], ['Wins', Math.max(best, winsRef.current)]]}>
        {[1, 2, 3].map((lv) => (
          <button key={lv} type="button" aria-pressed={level === lv && !twoPlayer} onClick={() => restart(lv, false)}
            className={`btn-secondary !px-3 !py-2 ${level === lv && !twoPlayer ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>
            {lv === 1 ? 'Easy' : lv === 2 ? 'Medium' : 'Hard'}
          </button>
        ))}
        <button type="button" aria-pressed={twoPlayer} onClick={() => restart(level, true)}
          className={`btn-secondary !px-3 !py-2 ${twoPlayer ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>2 Players</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => restart()}><RotateCcw size={15} /> Restart</button>
      </Hud>

      <div className="relative mx-auto w-full max-w-[520px]">
        <div className="grid grid-cols-8 gap-1 rounded-2xl bg-amber-900 p-2 shadow-inner" role="grid" aria-label="Konane board">
          {board.map((v, i) => {
            const x = i % N, y = Math.floor(i / N);
            const dark = (x + y) % 2 === 0;
            const isTarget = targets.has(i);
            const canMove = humanTurn && v === turn && chainAt < 0 && jumpsFrom(board, i).length > 0;
            return (
              <button key={i} type="button" data-cell={i} data-owner={v}
                aria-label={`${x + 1},${y + 1}${v === 1 ? ' dark stone' : v === 2 ? ' light stone' : ' empty'}${isTarget ? ' jump here' : ''}`}
                onClick={() => tap(i)}
                className={`grid aspect-square place-items-center rounded-md transition ${dark ? 'bg-amber-200' : 'bg-amber-700'} ${isTarget ? 'ring-4 ring-emerald-400 ring-inset' : ''} ${cursor === i ? 'outline outline-2 outline-violet-500' : ''}`}>
                {v !== 0 && (
                  <span className={`block h-[78%] w-[78%] rounded-full shadow-md ${v === 1 ? 'bg-neutral-900' : 'bg-neutral-50'} ${selected === i ? 'ring-4 ring-violet-500' : canMove ? 'ring-2 ring-emerald-500/70' : ''}`} />
                )}
                {isTarget && <span className="text-lg font-black text-emerald-600">●</span>}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60 text-2xl font-black text-white">⏸ Paused</div>}
      </div>

      <p className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">
        {winner !== 0 ? message : `${twoPlayer ? (turn === 1 ? 'Dark' : 'Light') : turn === 1 ? 'Your' : 'CPU'} turn · ${message}`}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {chainAt >= 0 && humanTurn && <button type="button" className="btn-primary" onClick={() => endTurn(board)}>End turn (E)</button>}
        <button type="button" className="btn-secondary" onClick={undo} disabled={!history.length}><Undo2 size={16} /> Undo</button>
        {winner !== 0 && <button type="button" className="btn-primary" onClick={() => restart()}>Play again</button>}
      </div>
      <p className="mx-auto mt-3 max-w-xl text-center text-sm opacity-70">
        Every move is a jump: hop orthogonally over an enemy stone into the empty square beyond to capture it.
        Chain jumps with the same stone if you can. No legal jump on your turn = you lose, however many stones remain.
      </p>
    </div>
  );
}
