import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Mancala (Kalah rules) vs CPU or 2 players. Sow stones counter-clockwise,
// skip the rival store, land in your store for another turn, land in an empty
// own pit to capture the opposite pit. CPU uses alpha-beta minimax.
type Player = 0 | 1;
// board[0..5] = your pits, board[6] = your store, board[7..12] = CPU pits (right→left visually), board[13] = CPU store
const freshBoard = () => [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0];
const storeOf = (p: Player) => (p === 0 ? 6 : 13);
const pitsOf = (p: Player) => (p === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);
const sideEmpty = (b: number[], p: Player) => pitsOf(p).every((i) => b[i] === 0);

interface MoveResult { board: number[]; extraTurn: boolean; captured: number; over: boolean }
function applyMove(board: number[], pit: number, p: Player): MoveResult {
  const b = [...board];
  let stones = b[pit]; b[pit] = 0;
  let i = pit;
  while (stones > 0) {
    i = (i + 1) % 14;
    if (i === storeOf((1 - p) as Player)) continue; // skip rival store
    b[i]++; stones--;
  }
  let captured = 0;
  const ownPits = pitsOf(p);
  if (ownPits.includes(i) && b[i] === 1) {
    const opposite = 12 - i;
    if (b[opposite] > 0) {
      captured = b[opposite] + 1;
      b[storeOf(p)] += captured;
      b[i] = 0; b[opposite] = 0;
    }
  }
  const extraTurn = i === storeOf(p);
  let over = false;
  if (sideEmpty(b, 0) || sideEmpty(b, 1)) {
    over = true;
    for (const pl of [0, 1] as Player[]) {
      for (const idx of pitsOf(pl)) { b[storeOf(pl)] += b[idx]; b[idx] = 0; }
    }
  }
  return { board: b, extraTurn, captured, over };
}

function evaluate(b: number[]): number {
  // From CPU (player 1) perspective.
  let score = (b[13] - b[6]) * 2;
  for (const i of pitsOf(1)) score += b[i] * 0.08;
  for (const i of pitsOf(0)) score -= b[i] * 0.08;
  return score;
}
function minimax(b: number[], turn: Player, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || sideEmpty(b, 0) || sideEmpty(b, 1)) {
    if (sideEmpty(b, 0) || sideEmpty(b, 1)) {
      const end = [...b];
      for (const pl of [0, 1] as Player[]) for (const idx of pitsOf(pl)) { end[storeOf(pl)] += end[idx]; end[idx] = 0; }
      return (end[13] - end[6]) * 10;
    }
    return evaluate(b);
  }
  const moves = pitsOf(turn).filter((i) => b[i] > 0);
  if (turn === 1) {
    let best = -Infinity;
    for (const m of moves) {
      const r = applyMove(b, m, 1);
      best = Math.max(best, minimax(r.board, r.extraTurn && !r.over ? 1 : 0, depth - 1, alpha, beta));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    const r = applyMove(b, m, 0);
    best = Math.min(best, minimax(r.board, r.extraTurn && !r.over ? 0 : 1, depth - 1, alpha, beta));
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}
function cpuChoose(b: number[], level: number): number {
  const moves = pitsOf(1).filter((i) => b[i] > 0);
  if (level === 0 && Math.random() < 0.45) return moves[Math.floor(Math.random() * moves.length)];
  const depth = [3, 5, 8][level];
  let bestMove = moves[0], bestScore = -Infinity;
  for (const m of moves) {
    const r = applyMove(b, m, 1);
    const score = minimax(r.board, r.extraTurn && !r.over ? 1 : 0, depth - 1, -Infinity, Infinity) + Math.random() * 0.01;
    if (score > bestScore) { bestScore = score; bestMove = m; }
  }
  return bestMove;
}

export default function Mancala() {
  const [board, setBoard] = useState<number[]>(freshBoard);
  const [turn, setTurn] = useState<Player>(0);
  const [over, setOver] = useState(false);
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState(1);
  const [twoPlayer, setTwoPlayer] = useState(false);
  const [message, setMessage] = useState('Your move — tap one of your pits (bottom row).');
  const [lastPit, setLastPit] = useState(-1);
  const { best, submit } = useHighScore('mancala-wins');
  const winsRef = useRef(best);
  const names = twoPlayer ? ['Player 1', 'Player 2'] : ['You', 'CPU'];

  const reset = useCallback(() => {
    setBoard(freshBoard()); setTurn(0); setOver(false); setPaused(false); setLastPit(-1);
    setMessage('Your move — tap one of your pits (bottom row).');
  }, []);

  const doMove = useCallback((pit: number, p: Player, cur: number[]) => {
    const r = applyMove(cur, pit, p);
    setBoard(r.board); setLastPit(pit);
    if (r.captured > 0) sfx.score(); else sfx.click();
    if (r.over) {
      setOver(true);
      const you = r.board[6], cpu = r.board[13];
      if (!twoPlayer && you > cpu) { winsRef.current += 1; submit(winsRef.current); sfx.win(); }
      else if (you !== cpu) sfx.over();
      setMessage(you === cpu ? `Draw ${you}–${cpu}!` : `${you > cpu ? names[0] : names[1]} win${!twoPlayer && you > cpu ? '' : 's'} ${Math.max(you, cpu)}–${Math.min(you, cpu)}!`);
      return;
    }
    const next: Player = r.extraTurn ? p : ((1 - p) as Player);
    setTurn(next);
    setMessage(
      r.captured > 0 ? `${names[p]} captured ${r.captured} stones! ${r.extraTurn ? 'Another turn.' : `${names[next]} to move.`}`
        : r.extraTurn ? `${names[p]} landed in the store — go again!`
          : `${names[next]} to move.`,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names[0], names[1], twoPlayer, submit]);

  useEffect(() => {
    if (paused || over || twoPlayer || turn !== 1) return;
    const t = setTimeout(() => doMove(cpuChoose(board, level), 1, board), 700);
    return () => clearTimeout(t);
  }, [board, turn, over, paused, twoPlayer, level, doMove]);

  const humanTurn = !over && !paused && (twoPlayer || turn === 0);
  const pitBtn = (i: number, owner: Player) => {
    const playable = humanTurn && turn === owner && board[i] > 0 && (twoPlayer || owner === 0);
    return (
      <button key={i} type="button" data-pit={i} data-stones={board[i]} disabled={!playable}
        aria-label={`${names[owner]} pit with ${board[i]} stones`}
        onClick={() => doMove(i, owner, board)}
        className={`grid aspect-square w-full place-items-center rounded-full border-4 text-lg font-black shadow-inner transition sm:text-2xl ${owner === 0 ? 'border-violet-300 bg-violet-100 text-violet-900 dark:border-violet-700 dark:bg-violet-900/50 dark:text-violet-100' : 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100'} ${playable ? 'hover:scale-105 hover:border-pink-500 cursor-pointer' : ''} ${lastPit === i ? 'ring-4 ring-pink-400' : ''}`}>
        <span>{board[i]}<span className="block text-[10px] leading-none opacity-60">{'●'.repeat(Math.min(6, board[i]))}</span></span>
      </button>
    );
  };
  const store = (i: number, owner: Player) => (
    <div className={`grid h-full min-h-28 w-full place-items-center rounded-3xl border-4 text-center ${owner === 0 ? 'border-violet-400 bg-violet-200/70 dark:bg-violet-800/50' : 'border-amber-400 bg-amber-200/70 dark:bg-amber-800/40'}`} aria-label={`${names[owner]} store ${board[i]}`}>
      <div><div className="text-3xl font-black">{board[i]}</div><div className="text-[11px] font-bold uppercase tracking-wide opacity-70">{names[owner]} store</div></div>
    </div>
  );

  return (
    <div data-testid="mancala-board" data-turn={turn} data-over={over ? '1' : '0'}>
      <Hud items={[['Your store', board[6]], ['CPU store', board[13]], ['Wins', Math.max(best, winsRef.current)], ['Turn', over ? '—' : names[turn]]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {['Easy', 'Medium', 'Hard'].map((l, i) => (
          <button key={l} type="button" disabled={twoPlayer} onClick={() => { setLevel(i); reset(); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === i && !twoPlayer ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>{l}</button>
        ))}
        <button type="button" onClick={() => { setTwoPlayer(!twoPlayer); reset(); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${twoPlayer ? 'bg-pink-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>2 players</button>
      </div>
      <div className="mx-auto grid max-w-2xl grid-cols-[3.5rem_1fr_3.5rem] items-stretch gap-2 rounded-3xl bg-amber-800/90 p-3 shadow-lg dark:bg-amber-950 sm:grid-cols-[5rem_1fr_5rem] sm:gap-3 sm:p-4">
        {store(13, 1)}
        <div className="grid grid-rows-2 gap-2 sm:gap-3">
          <div className="grid grid-cols-6 gap-1.5 sm:gap-2">{[12, 11, 10, 9, 8, 7].map((i) => pitBtn(i, 1))}</div>
          <div className="grid grid-cols-6 gap-1.5 sm:gap-2">{[0, 1, 2, 3, 4, 5].map((i) => pitBtn(i, 0))}</div>
        </div>
        {store(6, 0)}
      </div>
      <p data-testid="mancala-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : message}</p>
      {over && <div className="mt-2 text-center"><button type="button" className="btn-primary" onClick={reset}>Play again</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Sow counter-clockwise, skipping the rival store. Land your last stone in your store for another turn; land in an empty pit on your side to capture the opposite pit. Most stones in your store wins.</p>
    </div>
  );
}
