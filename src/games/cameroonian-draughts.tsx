import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Cameroonian draughts: Cameroon is a powerhouse of International 10x10
// draughts (home of grandmaster Jean Marc Ndjofang) — 20 pieces each, men
// move diagonally forwards but capture forwards AND backwards, capture
// compulsory AND the maximum number of pieces must be taken. Captured
// pieces stay as blockers until the sequence ends and may not be jumped
// twice. Kings fly any distance and land anywhere beyond. Promotion only
// when a man stops on the far row. Win by taking every enemy piece or
// blocking. This edition adds a notation move list, a Hint that shows
// the engine's best move, and Undo (vs CPU takes back a full round).
type Piece = 0 | 1 | 2 | 3 | 4; // 1/2 men (you/CPU), 3/4 kings
type Board = Piece[];
const N = 10;
const owner = (p: Piece) => (p === 0 ? 0 : p % 2 === 1 ? 1 : 2);
const isKing = (p: Piece) => p >= 3;
const idx = (r: number, c: number) => r * N + c;
const inside = (r: number, c: number) => r >= 0 && r < N && c >= 0 && c < N;
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;

interface Move { from: number; path: number[]; captured: number[]; board: Board }
function initial(): Board {
  const b: Board = Array(N * N).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < N; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = 2;
  for (let r = 6; r < 10; r++) for (let c = 0; c < N; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = 1;
  return b;
}
// Capture sequences; captured pieces remain as blockers until the end.
function capturesFrom(board: Board, pos: number, piece: Piece, captured: number[], path: number[], out: Move[]) {
  const r = Math.floor(pos / N), c = pos % N;
  let extended = false;
  const dirs = DIRS; // men capture forwards and backwards
  for (const [dr, dc] of dirs) {
    if (isKing(piece)) {
      let step = 1;
      while (inside(r + dr * step, c + dc * step)) {
        const sq = idx(r + dr * step, c + dc * step);
        const p = board[sq];
        if (p === 0) { step++; continue; }
        if (owner(p) !== owner(piece) && !captured.includes(sq)) {
          // land on any empty square beyond
          let land = step + 1;
          while (inside(r + dr * land, c + dc * land) && board[idx(r + dr * land, c + dc * land)] === 0) {
            extended = true;
            const nb = [...board]; nb[pos] = 0; nb[idx(r + dr * land, c + dc * land)] = piece;
            capturesFrom(nb, idx(r + dr * land, c + dc * land), piece, [...captured, sq], [...path, idx(r + dr * land, c + dc * land)], out);
            land++;
          }
        }
        break;
      }
    } else {
      const mr = r + dr, mc = c + dc, lr = r + dr * 2, lc = c + dc * 2;
      if (!inside(lr, lc)) continue;
      const mid = idx(mr, mc), land = idx(lr, lc);
      if (board[land] === 0 && owner(board[mid]) !== 0 && owner(board[mid]) !== owner(piece) && !captured.includes(mid)) {
        extended = true;
        const nb = [...board]; nb[pos] = 0; nb[land] = piece;
        capturesFrom(nb, land, piece, [...captured, mid], [...path, land], out);
      }
    }
  }
  if (!extended && captured.length) {
    const nb = [...board];
    for (const sq of captured) nb[sq] = 0;
    // promotion only when the man stops on the far edge
    const endRow = Math.floor(pos / N);
    if (!isKing(piece) && (endRow === 0 || endRow === N - 1)) nb[pos] = (owner(piece) === 1 ? 3 : 4) as Piece;
    out.push({ from: path[0], path: [...path], captured: [...captured], board: nb });
  }
}
function legalMoves(board: Board, player: number): Move[] {
  const caps: Move[] = [];
  for (let i = 0; i < N * N; i++) if (owner(board[i]) === player) capturesFrom(board, i, board[i], [], [i], caps);
  if (caps.length) { const max = Math.max(...caps.map((m) => m.captured.length)); return caps.filter((m) => m.captured.length === max); } // compulsory MAXIMUM capture
  const moves: Move[] = [];
  for (let i = 0; i < N * N; i++) {
    const p = board[i]; if (owner(p) !== player) continue;
    const r = Math.floor(i / N), c = i % N;
    if (isKing(p)) {
      for (const [dr, dc] of DIRS) {
        let step = 1;
        while (inside(r + dr * step, c + dc * step) && board[idx(r + dr * step, c + dc * step)] === 0) {
          const nb = [...board]; nb[i] = 0; nb[idx(r + dr * step, c + dc * step)] = p;
          moves.push({ from: i, path: [i, idx(r + dr * step, c + dc * step)], captured: [], board: nb });
          step++;
        }
      }
    } else {
      const dr = player === 1 ? -1 : 1;
      for (const dc of [-1, 1]) {
        if (!inside(r + dr, c + dc)) continue;
        const land = idx(r + dr, c + dc);
        if (board[land] !== 0) continue;
        const nb = [...board]; nb[i] = 0;
        nb[land] = (r + dr === 0 || r + dr === N - 1) ? ((player === 1 ? 3 : 4) as Piece) : p;
        moves.push({ from: i, path: [i, land], captured: [], board: nb });
      }
    }
  }
  return moves;
}
function evaluate(board: Board): number {
  let s = 0;
  for (let i = 0; i < N * N; i++) {
    const p = board[i]; if (!p) continue;
    const r = Math.floor(i / N);
    const v = isKing(p) ? 330 : 100 + (owner(p) === 2 ? r * 5 : (N - 1 - r) * 5);
    s += owner(p) === 2 ? v : -v;
  }
  return s;
}
function search(board: Board, player: number, depth: number, alpha: number, beta: number): number {
  const c1 = board.filter((p) => owner(p) === 1).length;
  const c2 = board.filter((p) => owner(p) === 2).length;
  if (c2 === 0) return -100000 - depth;
  if (c1 === 0) return 100000 + depth;
  const moves = legalMoves(board, player);
  if (!moves.length) return player === 2 ? -100000 - depth : 100000 + depth;
  if (depth === 0) return evaluate(board);
  if (player === 2) {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, search(m.board, 1, depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, search(m.board, 2, depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}
function cpuMove(board: Board, diff: number): Move | null {
  const moves = legalMoves(board, 2);
  if (!moves.length) return null;
  if (diff === 0 && Math.random() < 0.45) return moves[Math.floor(Math.random() * moves.length)];
  const depth = diff === 0 ? 2 : diff === 1 ? 3 : 4;
  let best = -Infinity; let pick = moves[0];
  for (const m of moves) {
    const v = search(m.board, 1, depth - 1, -Infinity, Infinity) + Math.random() * 2;
    if (v > best) { best = v; pick = m; }
  }
  return pick;
}

export default function CameroonianDraughts() {
  const [board, setBoard] = useState<Board>(initial);
  const [turn, setTurn] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [stepPath, setStepPath] = useState<number[]>([]);
  const [diff, setDiff] = useState(1);
  const [twoPlayer, setTwoPlayer] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cursor, setCursor] = useState(idx(8, 1));
  const [movesMade, setMovesMade] = useState(0);
  const [message, setMessage] = useState('Your move. Capture is compulsory — and you must take the maximum pieces.');
  const [history, setHistory] = useState<{ board: Board; turn: number; note: string }[]>([]);
  const [hintFrom, setHintFrom] = useState<number | null>(null);
  const { best, submit } = useHighScore('cameroonian-draughts');
  const moves = useMemo(() => legalMoves(board, turn), [board, turn]);
  const counts0 = [board.filter((p) => owner(p) === 1).length, board.filter((p) => owner(p) === 2).length];
  const winner = counts0[0] === 0 ? 2 : counts0[1] === 0 ? 1 : moves.length === 0 ? (turn === 1 ? 2 : 1) : 0;
  const counts = counts0;
  const score = Math.max(0, (20 - counts[1]) * 40 + (winner === 1 ? 600 : 0));
  useEffect(() => { if (winner === 1) { submit(score); sfx.win(); } else if (winner === 2) sfx.over(); }, [winner]); // eslint-disable-line
  const applyMove = (m: Move, who: number) => {
    const sq = (i: number) => `${'abcdefghij'[i % N]}${N - Math.floor(i / N)}`;
    setHistory((h) => [...h, { board, turn: who, note: `${who === 1 ? 'You' : twoPlayer ? 'P2' : 'CPU'} ${m.path.map(sq).join(m.captured.length ? '×' : '-')}` }]);
    setHintFrom(null);
    setBoard(m.board); setMovesMade((n) => n + 1); setSelected(null); setStepPath([]);
    setTurn(who === 1 ? 2 : 1);
    if (m.captured.length) sfx.eat(); else sfx.click();
    setMessage(m.captured.length ? `Captured ${m.captured.length} piece${m.captured.length > 1 ? 's' : ''}!` : 'Move played.');
  };
  useEffect(() => {
    if (paused || twoPlayer || turn !== 2 || winner) return;
    const t = setTimeout(() => { const m = cpuMove(board, diff); if (m) applyMove(m, 2); }, 600);
    return () => clearTimeout(t);
  }, [board, turn, paused, twoPlayer, diff, winner]); // eslint-disable-line
  const humanTurn = !winner && !paused && (twoPlayer || turn === 1);
  const clickSquare = (i: number) => {
    setCursor(i);
    if (!humanTurn) return;
    if (selected !== null) {
      const candidates = moves.filter((m) => m.from === selected && m.path.slice(1, stepPath.length + 2).join() === [...stepPath, i].join());
      if (candidates.length) {
        const done = candidates.find((m) => m.path.length === stepPath.length + 2);
        if (done && !candidates.some((m) => m.path.length > stepPath.length + 2)) { applyMove(done, turn); return; }
        setStepPath([...stepPath, i]); sfx.click(); return;
      }
    }
    if (owner(board[i]) === turn && moves.some((m) => m.from === i)) { setSelected(i); setStepPath([]); sfx.click(); }
    else if (moves.some((m) => m.captured.length)) setMessage('Maximum capture is compulsory — pick a highlighted piece.');
  };
  useKeys((e) => {
    const r = Math.floor(cursor / N), c = cursor % N;
    if (e.key === 'ArrowUp') setCursor(idx(Math.max(0, r - 1), c));
    else if (e.key === 'ArrowDown') setCursor(idx(Math.min(N - 1, r + 1), c));
    else if (e.key === 'ArrowLeft') setCursor(idx(r, Math.max(0, c - 1)));
    else if (e.key === 'ArrowRight') setCursor(idx(r, Math.min(N - 1, c + 1)));
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); clickSquare(cursor); }
  }, [cursor, board, turn, selected, stepPath, paused, twoPlayer]);
  const restart = () => { setBoard(initial()); setTurn(1); setMovesMade(0); setSelected(null); setStepPath([]); setPaused(false); setHistory([]); setHintFrom(null); setMessage('Your move. Men capture both ways.'); };
  const showHint = () => {
    if (!humanTurn || !moves.length) return;
    let bestM = moves[0]; let bestV = Infinity;
    for (const m of moves) { const v = search(m.board, 2, 3, -Infinity, Infinity); if (v < bestV) { bestV = v; bestM = m; } }
    setHintFrom(bestM.from); setSelected(bestM.from); setStepPath([]);
    setMessage(`💡 Hint: move the highlighted piece${bestM.captured.length ? ` — it captures ${bestM.captured.length}` : ''}.`);
    sfx.score();
  };
  const undo = () => {
    if (paused || !history.length) return;
    const back = twoPlayer ? 1 : Math.min(2, history.length);
    const target = history[history.length - back];
    setBoard(target.board); setTurn(target.turn); setHistory(history.slice(0, history.length - back));
    setMovesMade((n) => Math.max(0, n - back)); setSelected(null); setStepPath([]); setHintFrom(null);
    setMessage('Undone. Your move again.');
    sfx.click();
  };
  const targets = selected === null ? [] : moves.filter((m) => m.from === selected && m.path.slice(1, stepPath.length + 1).join() === stepPath.join()).map((m) => m.path[stepPath.length + 1]);
  const movable = new Set(moves.map((m) => m.from));
  return (
    <div data-testid="cameroonian-board" data-moves={movesMade} data-turn={turn} data-winner={winner} data-you={counts[0]} data-cpu={counts[1]}>
      <Hud items={[['Score', score], ['Best', best], ['You', counts[0]], [twoPlayer ? 'Player 2' : 'CPU', counts[1]]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {['Easy', 'Medium', 'Hard'].map((n, i) => (
          <button key={n} type="button" onClick={() => { setDiff(i); setTwoPlayer(false); }} className={!twoPlayer && diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}</button>
        ))}
        <button type="button" onClick={() => setTwoPlayer(true)} className={twoPlayer ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>2 Players</button>
        <button type="button" onClick={showHint} disabled={!humanTurn} className="btn-secondary !px-4 !py-1.5">💡 Hint</button>
        <button type="button" onClick={undo} disabled={!history.length} className="btn-secondary !px-4 !py-1.5">↩ Undo</button>
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-semibold dark:bg-violet-900/30" role="status">
        {winner ? (winner === 1 ? '🏆 You win!' : twoPlayer ? 'Player 2 wins!' : 'CPU wins.') : paused ? 'Paused.' : `${turn === 1 ? 'Your' : twoPlayer ? "Player 2's" : "CPU's"} turn. ${message}`}
      </p>
      <div className="mx-auto grid w-full max-w-[560px] grid-cols-10 overflow-hidden rounded-xl border-4 border-green-950 shadow-lg" role="grid" aria-label="Cameroonian draughts board">
        {board.map((p, i) => {
          const r = Math.floor(i / N), c = i % N;
          const dark = (r + c) % 2 === 1;
          const isTarget = targets.includes(i);
          const isPath = stepPath.includes(i) || selected === i;
          return (
            <button key={i} type="button" onClick={() => clickSquare(i)} data-owner={owner(p)}
              aria-label={`Square ${r + 1},${c + 1}${p ? ` ${owner(p) === 1 ? 'white' : 'black'} ${isKing(p) ? 'king' : 'piece'}` : ''}`}
              className={`relative aspect-square ${dark ? 'bg-green-800' : 'bg-amber-100'} ${isPath ? 'ring-4 ring-inset ring-emerald-400' : ''} ${cursor === i ? 'outline outline-2 outline-violet-500' : ''}`}>
              {isTarget && <span className="absolute inset-0 m-auto h-2.5 w-2.5 rounded-full bg-emerald-400/90" />}
              {p !== 0 && (
                <span className={`absolute inset-[7%] grid place-items-center rounded-full border-2 text-[clamp(10px,3vw,18px)] font-black shadow ${owner(p) === 1 ? 'border-yellow-200 bg-gradient-to-br from-yellow-400 to-amber-600 text-white' : 'border-neutral-500 bg-gradient-to-br from-neutral-600 to-neutral-900 text-white'} ${hintFrom === i ? 'ring-4 ring-amber-400' : humanTurn && movable.has(i) && owner(p) === turn ? 'ring-2 ring-emerald-300' : ''}`}>
                  {isKing(p) ? '♛' : ''}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {history.length > 0 && (
        <p className="mx-auto mt-3 max-w-[560px] rounded-xl bg-neutral-100 px-3 py-2 text-xs leading-relaxed dark:bg-neutral-800" aria-label="Move list">
          <b>Moves:</b> {history.slice(-14).map((h, i) => `${history.length - Math.min(14, history.length) + i + 1}. ${h.note}`).join('  ')}
        </p>
      )}
      <p className="mt-3 text-center text-sm opacity-70">Cameroonian (International rules): 10×10, 20 pieces each · men capture <b>both ways</b> · <b>maximum capture</b> compulsory · kings fly · Hint shows the best move, Undo takes back a round!</p>
    </div>
  );
}
