import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Nine Men's Morris vs CPU (minimax) or 2 players. Place 9 pieces, form
// mills (3 in a row) to remove rival pieces, then slide — and fly when
// down to 3 pieces. Win by reducing the rival below 3 or blocking them.
const PTS: [number, number][] = [
  [0, 0], [3, 0], [6, 0], [6, 3], [6, 6], [3, 6], [0, 6], [0, 3],
  [1, 1], [3, 1], [5, 1], [5, 3], [5, 5], [3, 5], [1, 5], [1, 3],
  [2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3],
];
const ADJ: number[][] = [
  [1, 7], [0, 2, 9], [1, 3], [2, 4, 11], [3, 5], [4, 6, 13], [5, 7], [6, 0, 15],
  [9, 15], [8, 10, 1, 17], [9, 11], [10, 12, 3, 19], [11, 13], [12, 14, 5, 21], [13, 15], [14, 8, 7, 23],
  [17, 23], [16, 18, 9], [17, 19], [18, 20, 11], [19, 21], [20, 22, 13], [21, 23], [22, 16, 15],
];
const MILLS = [
  [0, 1, 2], [2, 3, 4], [4, 5, 6], [6, 7, 0], [8, 9, 10], [10, 11, 12], [12, 13, 14], [14, 15, 8],
  [16, 17, 18], [18, 19, 20], [20, 21, 22], [22, 23, 16], [1, 9, 17], [3, 11, 19], [5, 13, 21], [7, 15, 23],
];
type Player = 1 | 2;
interface State { board: number[]; toPlace: [number, number]; turn: Player }
interface Move { from: number; to: number; remove: number }
const fresh = (): State => ({ board: Array(24).fill(0), toPlace: [9, 9], turn: 1 });
const count = (b: number[], p: Player) => b.filter((x) => x === p).length;
const inMill = (b: number[], i: number) => MILLS.some((m) => m.includes(i) && m.every((j) => b[j] === b[i] && b[i] !== 0));

function legalMoves(s: State): Move[] {
  const p = s.turn, opp = (3 - p) as Player;
  const moves: Move[] = [];
  const dests: [number, number][] = []; // [from,to]
  if (s.toPlace[p - 1] > 0) {
    for (let i = 0; i < 24; i++) if (s.board[i] === 0) dests.push([-1, i]);
  } else if (count(s.board, p) === 3) {
    for (let i = 0; i < 24; i++) if (s.board[i] === p)
      for (let j = 0; j < 24; j++) if (s.board[j] === 0) dests.push([i, j]);
  } else {
    for (let i = 0; i < 24; i++) if (s.board[i] === p)
      for (const j of ADJ[i]) if (s.board[j] === 0) dests.push([i, j]);
  }
  for (const [from, to] of dests) {
    const b = [...s.board];
    if (from >= 0) b[from] = 0;
    b[to] = p;
    if (inMill(b, to) && count(b, opp) > 0) {
      const oppPieces = b.map((v, i) => (v === opp ? i : -1)).filter((i) => i >= 0);
      const free = oppPieces.filter((i) => !inMill(b, i));
      for (const rem of free.length ? free : oppPieces) moves.push({ from, to, remove: rem });
    } else moves.push({ from, to, remove: -1 });
  }
  return moves;
}
function applyMove(s: State, m: Move): State {
  const board = [...s.board];
  if (m.from >= 0) board[m.from] = 0;
  board[m.to] = s.turn;
  if (m.remove >= 0) board[m.remove] = 0;
  const toPlace: [number, number] = [...s.toPlace] as [number, number];
  if (m.from === -1) toPlace[s.turn - 1]--;
  return { board, toPlace, turn: (3 - s.turn) as Player };
}
function winnerOf(s: State): Player | 0 {
  for (const p of [1, 2] as Player[]) {
    if (count(s.board, p) + s.toPlace[p - 1] < 3) return (3 - p) as Player;
  }
  if (s.toPlace[s.turn - 1] === 0 && legalMoves(s).length === 0) return (3 - s.turn) as Player;
  return 0;
}
function evaluate(s: State): number {
  // From CPU (player 2) perspective.
  const w = winnerOf(s);
  if (w === 2) return 100000;
  if (w === 1) return -100000;
  let score = (count(s.board, 2) - count(s.board, 1)) * 120;
  score += (s.toPlace[1] - s.toPlace[0]) * 10;
  for (const m of MILLS) {
    const vals = m.map((i) => s.board[i]);
    const c2 = vals.filter((v) => v === 2).length, c1 = vals.filter((v) => v === 1).length, empty = vals.filter((v) => v === 0).length;
    if (c2 === 3) score += 45; else if (c2 === 2 && empty === 1) score += 18;
    if (c1 === 3) score -= 45; else if (c1 === 2 && empty === 1) score -= 18;
  }
  // Mobility / blocked pieces
  for (let i = 0; i < 24; i++) {
    if (s.board[i] === 0) continue;
    const open = ADJ[i].some((j) => s.board[j] === 0);
    if (s.board[i] === 2) score += open ? 3 : -8; else score += open ? -3 : 8;
  }
  return score;
}
function minimax(s: State, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || winnerOf(s)) return evaluate(s);
  const moves = legalMoves(s);
  if (moves.length === 0) return evaluate(s);
  if (s.turn === 2) {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, minimax(applyMove(s, m), depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, minimax(applyMove(s, m), depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}
function cpuChoose(s: State, level: number): Move {
  const moves = legalMoves(s);
  if (level === 0 && Math.random() < 0.35) return moves[Math.floor(Math.random() * moves.length)];
  const depth = [2, 3, 4][level];
  let best = moves[0], bestScore = -Infinity;
  for (const m of moves) {
    const sc = minimax(applyMove(s, m), depth - 1, -Infinity, Infinity) + Math.random() * 2;
    if (sc > bestScore) { bestScore = sc; best = m; }
  }
  return best;
}

export default function NineMensMorris() {
  const [state, setState] = useState<State>(fresh);
  const [selected, setSelected] = useState(-1);
  const [pending, setPending] = useState<{ from: number; to: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState(1);
  const [twoPlayer, setTwoPlayer] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [message, setMessage] = useState('Place your pieces — three in a row (a mill) lets you remove a CPU piece.');
  const { best, submit } = useHighScore('morris-wins');
  const winsRef = useRef(best);
  const winner = winnerOf(state);
  const names = twoPlayer ? ['Player 1', 'Player 2'] : ['You', 'CPU'];
  const humanTurn = !winner && !paused && (twoPlayer || state.turn === 1);

  const reset = useCallback(() => {
    setState(fresh()); setSelected(-1); setPending(null); setPaused(false);
    setMessage('Place your pieces — three in a row (a mill) lets you remove a rival piece.');
  }, []);

  const finishMove = useCallback((s: State, m: Move) => {
    const next = applyMove(s, m);
    setState(next); setSelected(-1); setPending(null);
    const w = winnerOf(next);
    if (w) {
      if (!twoPlayer && w === 1) { winsRef.current += 1; submit(winsRef.current); sfx.win(); } else sfx.over();
      setMessage(w === 1 ? `🏆 ${names[0]} win${twoPlayer ? 's' : ''}!` : `${names[1]} wins.`);
    } else if (m.remove >= 0) {
      sfx.score();
      setMessage(`Mill! ${names[s.turn - 1]} removed a piece. ${names[next.turn - 1]} to move.`);
    } else {
      sfx.click();
      const phase = next.toPlace[next.turn - 1] > 0 ? `place a piece (${next.toPlace[next.turn - 1]} left)` : count(next.board, next.turn) === 3 ? 'fly to any empty point' : 'slide a piece';
      setMessage(`${names[next.turn - 1]} to ${phase}.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [twoPlayer, submit]);

  useEffect(() => {
    if (paused || winner || twoPlayer || state.turn !== 2) return;
    const t = setTimeout(() => finishMove(state, cpuChoose(state, level)), 650);
    return () => clearTimeout(t);
  }, [state, paused, winner, twoPlayer, level, finishMove]);

  const removable = pending
    ? (() => {
        const b = [...state.board];
        if (pending.from >= 0) b[pending.from] = 0;
        b[pending.to] = state.turn;
        const opp = (3 - state.turn) as Player;
        const pieces = b.map((v, i) => (v === opp ? i : -1)).filter((i) => i >= 0);
        const free = pieces.filter((i) => !inMill(b, i));
        return free.length ? free : pieces;
      })()
    : [];

  const clickPoint = (i: number) => {
    if (!humanTurn) return;
    setCursor(i);
    if (pending) {
      if (removable.includes(i)) finishMove(state, { ...pending, remove: i });
      else setMessage('Choose a highlighted rival piece to remove.');
      return;
    }
    const p = state.turn;
    if (state.toPlace[p - 1] > 0) {
      if (state.board[i] !== 0) return;
      const b = [...state.board]; b[i] = p;
      if (inMill(b, i) && count(b, (3 - p) as Player) > 0) { setPending({ from: -1, to: i }); setMessage('Mill! Tap a highlighted rival piece to remove it.'); sfx.score(); }
      else finishMove(state, { from: -1, to: i, remove: -1 });
      return;
    }
    if (state.board[i] === p) { setSelected(i === selected ? -1 : i); sfx.click(); return; }
    if (selected >= 0 && state.board[i] === 0) {
      const flying = count(state.board, p) === 3;
      if (!flying && !ADJ[selected].includes(i)) { setMessage('Pieces slide to a neighbouring empty point (fly anywhere when you have 3 left).'); return; }
      const b = [...state.board]; b[selected] = 0; b[i] = p;
      if (inMill(b, i) && count(b, (3 - p) as Player) > 0) { setPending({ from: selected, to: i }); setMessage('Mill! Tap a highlighted rival piece to remove it.'); sfx.score(); }
      else finishMove(state, { from: selected, to: i, remove: -1 });
    }
  };

  useKeys((e) => {
    const dirs: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    const k = e.key.toLowerCase();
    if (dirs[k]) {
      e.preventDefault();
      const [dx, dy] = dirs[k];
      const [cx, cy] = PTS[cursor];
      let bestI = cursor, bestScore = Infinity;
      PTS.forEach(([x, y], i) => {
        const vx = x - cx, vy = y - cy;
        if (vx * dx + vy * dy <= 0) return;
        const score = Math.abs(vx * dy - vy * dx) * 3 + Math.abs(vx) + Math.abs(vy);
        if (score < bestScore) { bestScore = score; bestI = i; }
      });
      setCursor(bestI);
    }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickPoint(cursor); }
  }, [cursor, state, pending, selected, paused, twoPlayer]);

  const displayBoard = pending ? (() => { const b = [...state.board]; if (pending.from >= 0) b[pending.from] = 0; b[pending.to] = state.turn; return b; })() : state.board;
  const phaseLabel = winner ? 'Game over' : state.toPlace[state.turn - 1] > 0 ? 'Placing' : count(state.board, state.turn) === 3 ? 'Flying' : 'Sliding';

  return (
    <div data-testid="morris-board" data-turn={state.turn} data-you={count(state.board, 1)} data-cpu={count(state.board, 2)} data-winner={winner}>
      <Hud items={[['Your pieces', count(state.board, 1)], ['CPU pieces', count(state.board, 2)], ['To place', state.toPlace[0]], ['Phase', phaseLabel], ['Wins', Math.max(best, winsRef.current)]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {['Easy', 'Medium', 'Hard'].map((l, i) => (
          <button key={l} type="button" disabled={twoPlayer} onClick={() => { setLevel(i); reset(); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === i && !twoPlayer ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>{l}</button>
        ))}
        <button type="button" onClick={() => { setTwoPlayer(!twoPlayer); reset(); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${twoPlayer ? 'bg-pink-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>2 players</button>
      </div>

      <div className="mx-auto w-full max-w-[520px] rounded-3xl bg-amber-100 p-3 shadow-inner dark:bg-amber-950/60 sm:p-5">
        <svg viewBox="-0.6 -0.6 7.2 7.2" className="w-full" role="grid" aria-label="Nine Men's Morris board">
          {[0, 1, 2].map((s) => (
            <rect key={s} x={s} y={s} width={6 - 2 * s} height={6 - 2 * s} fill="none" strokeWidth={0.07} className="stroke-amber-800 dark:stroke-amber-200" />
          ))}
          {[[3, 0, 3, 2], [3, 4, 3, 6], [0, 3, 2, 3], [4, 3, 6, 3]].map(([x1, y1, x2, y2], i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={0.07} className="stroke-amber-800 dark:stroke-amber-200" />
          ))}
          {PTS.map(([x, y], i) => {
            const owner = displayBoard[i];
            const isRemovable = removable.includes(i);
            return (
              <g key={i} data-point={i} data-owner={owner} onClick={() => clickPoint(i)} className={humanTurn ? 'cursor-pointer' : ''} role="button" aria-label={`Point ${i + 1}${owner ? `, ${names[owner - 1]}` : ', empty'}`}>
                <circle cx={x} cy={y} r={0.42} fill="transparent" />
                {cursor === i && <circle cx={x} cy={y} r={0.34} fill="none" strokeWidth={0.05} strokeDasharray="0.12 0.08" className="stroke-violet-500" />}
                {owner === 0 && <circle cx={x} cy={y} r={0.11} className="fill-amber-800/60 dark:fill-amber-200/60" />}
                {owner !== 0 && (
                  <>
                    <circle cx={x} cy={y} r={0.3} strokeWidth={0.06}
                      className={`${owner === 1 ? 'fill-violet-600 stroke-violet-900' : 'fill-rose-500 stroke-rose-900'} ${selected === i ? 'stroke-pink-300' : ''} ${isRemovable ? 'animate-pulse stroke-yellow-300' : ''}`} />
                    <circle cx={x - 0.09} cy={y - 0.09} r={0.09} fill="white" opacity={0.55} />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <p data-testid="morris-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : message}</p>
      {winner !== 0 && <div className="mt-2 text-center"><button type="button" className="btn-primary" onClick={reset}>Play again</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Place 9 pieces, then slide along the lines. Three in a row (a mill) removes a rival piece — pieces inside a mill are protected unless all are. Down to 3 pieces you may fly anywhere. Reduce the CPU below 3 pieces or block every move to win. Arrow keys + Enter also work.</p>
    </div>
  );
}
