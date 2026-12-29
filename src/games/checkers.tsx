import { useEffect, useMemo, useState } from 'react';
import { Bot, Crown, RotateCcw, Users } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

type Side = 'r' | 'b';
interface Piece { side: Side; king: boolean }
type Board = (Piece | null)[];
interface Move { from: number; to: number; captured: number | null }

const rc = (i: number) => [Math.floor(i / 8), i % 8] as const;
const idx = (r: number, c: number) => r * 8 + c;
const inside = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const opp = (s: Side): Side => (s === 'r' ? 'b' : 'r');

function initialBoard(): Board {
  const b: Board = Array(64).fill(null);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = { side: 'b', king: false };
  for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = { side: 'r', king: false };
  return b;
}
function pieceMoves(b: Board, i: number, capturesOnly = false): Move[] {
  const p = b[i]; if (!p) return [];
  const [r, c] = rc(i);
  const dirs = p.king ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : p.side === 'r' ? [[-1, -1], [-1, 1]] : [[1, -1], [1, 1]];
  const out: Move[] = [];
  for (const [dr, dc] of dirs) {
    const r1 = r + dr, c1 = c + dc, r2 = r + 2 * dr, c2 = c + 2 * dc;
    if (inside(r2, c2) && b[idx(r1, c1)]?.side === opp(p.side) && !b[idx(r2, c2)])
      out.push({ from: i, to: idx(r2, c2), captured: idx(r1, c1) });
    else if (!capturesOnly && inside(r1, c1) && !b[idx(r1, c1)])
      out.push({ from: i, to: idx(r1, c1), captured: null });
  }
  return out;
}
function legalMoves(b: Board, side: Side): Move[] {
  const all: Move[] = [];
  b.forEach((p, i) => { if (p?.side === side) all.push(...pieceMoves(b, i)); });
  const caps = all.filter((m) => m.captured !== null);
  return caps.length ? caps : all; // forced captures
}
function applyMove(b: Board, m: Move): { board: Board; crowned: boolean } {
  const next = [...b];
  const p = next[m.from]!;
  next[m.from] = null;
  if (m.captured !== null) next[m.captured] = null;
  const [r] = rc(m.to);
  const crowned = !p.king && ((p.side === 'r' && r === 0) || (p.side === 'b' && r === 7));
  next[m.to] = { side: p.side, king: p.king || crowned };
  return { board: next, crowned };
}
function evaluate(b: Board): number {
  let s = 0;
  b.forEach((p, i) => {
    if (!p) return;
    const [r] = rc(i);
    const v = (p.king ? 300 : 100) + (p.side === 'b' ? r * 4 : (7 - r) * 4);
    s += p.side === 'b' ? v : -v;
  });
  return s;
}
function minimax(b: Board, side: Side, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(b, side);
  if (depth === 0 || moves.length === 0) return moves.length === 0 ? (side === 'b' ? -100000 - depth : 100000 + depth) : evaluate(b);
  if (side === 'b') {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, minimax(applyMove(b, m).board, 'r', depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, minimax(applyMove(b, m).board, 'b', depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}
function aiMove(b: Board, difficulty: string): Move | null {
  const moves = legalMoves(b, 'b');
  if (!moves.length) return null;
  if (difficulty === 'Easy' && Math.random() < 0.55) return moves[Math.floor(Math.random() * moves.length)];
  const depth = difficulty === 'Easy' ? 2 : difficulty === 'Medium' ? 4 : 6;
  let best = -Infinity; let chosen = moves[0];
  for (const m of moves) {
    const s = minimax(applyMove(b, m).board, 'r', depth - 1, -Infinity, Infinity) + Math.random() * 6;
    if (s > best) { best = s; chosen = m; }
  }
  return chosen;
}

export default function Checkers() {
  const [board, setBoard] = useState<Board>(initialBoard);
  const [turn, setTurn] = useState<Side>('r');
  const [selected, setSelected] = useState<number | null>(null);
  const [mustContinue, setMustContinue] = useState<number | null>(null);
  const [mode, setMode] = useState<'cpu' | '2p'>('cpu');
  const [difficulty, setDifficulty] = useState('Medium');
  const [tally, setTally] = useState({ r: 0, b: 0 });
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const { best, submit } = useHighScore('checkers-wins');

  const moves = useMemo(() => legalMoves(board, turn), [board, turn]);
  const over = moves.length === 0;
  const winner: Side | null = over ? opp(turn) : null;
  const counts = useMemo(() => ({
    r: board.filter((p) => p?.side === 'r').length,
    b: board.filter((p) => p?.side === 'b').length,
  }), [board]);
  const targets = selected !== null ? moves.filter((m) => m.from === selected) : [];
  const movable = useMemo(() => new Set(moves.map((m) => m.from)), [moves]);
  const humanTurn = mode === '2p' || turn === 'r';

  const doMove = (b: Board, m: Move, side: Side) => {
    const { board: next, crowned } = applyMove(b, m);
    setBoard(next); setLastMove(m);
    if (m.captured !== null) sfx.hit(); else sfx.click();
    if (crowned) sfx.score();
    // Multi-jump: same piece must keep capturing (unless just crowned).
    if (m.captured !== null && !crowned) {
      const more = pieceMoves(next, m.to, true);
      if (more.length) { setMustContinue(m.to); setSelected(m.to); return next; }
    }
    setMustContinue(null); setSelected(null); setTurn(opp(side));
    return next;
  };

  useEffect(() => {
    if (!over || !winner) return;
    sfx.win();
    setTally((t) => {
      const next = { ...t, [winner]: t[winner] + 1 };
      if (mode === 'cpu') submit(next.r);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useEffect(() => {
    if (mode !== 'cpu' || turn !== 'b' || over) return;
    const t = setTimeout(() => {
      let b = board; let guard = 0;
      // AI performs its full turn incl. multi-jumps.
      const step = () => {
        const m = aiMove(b, difficulty);
        if (!m) return;
        const { board: next, crowned } = applyMove(b, m);
        b = next; setBoard(next); setLastMove(m);
        if (m.captured !== null) sfx.hit(); else sfx.click();
        if (m.captured !== null && !crowned && pieceMoves(next, m.to, true).length && guard++ < 8) {
          setTimeout(step, 420);
        } else { setTurn('r'); }
      };
      step();
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, turn, over]);

  const clickSquare = (i: number) => {
    if (over || !humanTurn) return;
    const target = targets.find((m) => m.to === i);
    if (target && selected !== null) { doMove(board, target, turn); return; }
    if (mustContinue !== null) return;
    if (board[i]?.side === turn && movable.has(i)) { setSelected(i); sfx.click(); }
    else setSelected(null);
  };
  const restart = () => { setBoard(initialBoard()); setTurn('r'); setSelected(null); setMustContinue(null); setLastMove(null); };
  const status = over
    ? mode === 'cpu' ? (winner === 'r' ? '🏆 You win!' : 'Computer wins') : winner === 'r' ? '🏆 Red wins!' : '🏆 Black wins!'
    : mustContinue !== null ? 'Jump again! Capture continues…'
    : mode === 'cpu' ? (turn === 'r' ? 'Your turn (Red)' : 'Computer thinking…')
    : turn === 'r' ? 'Red to move' : 'Black to move';

  return (
    <div>
      <Hud items={[['Status', status], ['Red', counts.r], ['Black', counts.b], ['Wins', mode === 'cpu' ? `${tally.r}–${tally.b}` : `${tally.r}–${tally.b}`], ['Best wins', best]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Mode">
        <button type="button" className={`chip ${mode === 'cpu' ? 'chip-active' : ''}`} onClick={() => { setMode('cpu'); restart(); }}><Bot size={15} /> vs Computer</button>
        <button type="button" className={`chip ${mode === '2p' ? 'chip-active' : ''}`} onClick={() => { setMode('2p'); restart(); }}><Users size={15} /> 2 Players</button>
        {mode === 'cpu' && ['Easy', 'Medium', 'Hard'].map((d) => (
          <button key={d} type="button" className={`chip ${difficulty === d ? 'chip-active' : ''}`} onClick={() => setDifficulty(d)}>{d}</button>
        ))}
      </div>
      <div className="mx-auto w-full max-w-[520px]">
        <div className="grid grid-cols-8 overflow-hidden rounded-2xl border-4 border-amber-900/70 shadow-lg" data-testid="checkers-board" role="grid" aria-label="Checkers board">
          {board.map((p, i) => {
            const [r, c] = rc(i);
            const dark = (r + c) % 2 === 1;
            const isTarget = targets.some((m) => m.to === i);
            const isLast = lastMove && (lastMove.from === i || lastMove.to === i);
            return (
              <button key={i} type="button" data-square={i} onClick={() => clickSquare(i)}
                aria-label={`Square ${'abcdefgh'[c]}${8 - r}${p ? `, ${p.side === 'r' ? 'red' : 'black'}${p.king ? ' king' : ''}` : ''}`}
                className={`relative aspect-square ${dark ? 'bg-amber-800' : 'bg-amber-100'} ${isLast ? 'brightness-125' : ''} ${selected === i ? 'ring-4 ring-inset ring-violet-400' : ''}`}>
                {isTarget && <span className="absolute inset-0 m-auto h-1/3 w-1/3 rounded-full bg-emerald-400/90 ring-2 ring-emerald-700" />}
                {p && (
                  <span className={`absolute inset-[7%] grid place-items-center rounded-full shadow-md ring-2 ${p.side === 'r' ? 'bg-gradient-to-br from-rose-400 to-red-700 ring-red-900/50' : 'bg-gradient-to-br from-neutral-600 to-neutral-950 ring-black/60'} ${humanTurn && movable.has(i) && !over ? 'cursor-pointer' : ''}`}>
                    <span className={`grid h-[68%] w-[68%] place-items-center rounded-full border-2 border-dashed ${p.side === 'r' ? 'border-red-200/70' : 'border-neutral-400/70'}`}>
                      {p.king && <Crown size={18} className="text-amber-300" aria-label="King" />}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-center text-sm opacity-70">Captures are forced. Reach the far row to crown a King 👑 — kings move both ways.</p>
      </div>
    </div>
  );
}
