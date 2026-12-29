import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Xiangqi (Chinese Chess) vs CPU. Full rules: palace-bound general/advisors,
// river-bound elephants with blocked eyes, hobbled horses, cannons that jump
// exactly one screen to capture, soldiers that gain sideways moves across
// the river, and the flying-generals rule. Checkmate or stalemate loses.
// Negamax AI with alpha-beta at three depths.
type Side = 'red' | 'black';
type Kind = 'K' | 'A' | 'B' | 'N' | 'R' | 'C' | 'P';
interface Piece { side: Side; kind: Kind }
type Board = (Piece | null)[][]; // [y][x], y 0 = black back rank, y 9 = red back rank
const GLYPH: Record<Side, Record<Kind, string>> = {
  red: { K: '帥', A: '仕', B: '相', N: '傌', R: '俥', C: '炮', P: '兵' },
  black: { K: '將', A: '士', B: '象', N: '馬', R: '車', C: '炮', P: '卒' },
};
const NAME: Record<Kind, string> = { K: 'General', A: 'Advisor', B: 'Elephant', N: 'Horse', R: 'Chariot', C: 'Cannon', P: 'Soldier' };
const VALUE: Record<Kind, number> = { K: 10000, R: 600, C: 300, N: 270, B: 120, A: 120, P: 60 };
const inBoard = (x: number, y: number) => x >= 0 && x < 9 && y >= 0 && y < 10;
const inPalace = (side: Side, x: number, y: number) => x >= 3 && x <= 5 && (side === 'black' ? y <= 2 : y >= 7);
const ownHalf = (side: Side, y: number) => (side === 'black' ? y <= 4 : y >= 5);
const crossed = (side: Side, y: number) => (side === 'black' ? y >= 5 : y <= 4);

function setup(): Board {
  const b: Board = Array.from({ length: 10 }, () => Array(9).fill(null));
  const back: Kind[] = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];
  back.forEach((k, x) => { b[0][x] = { side: 'black', kind: k }; b[9][x] = { side: 'red', kind: k }; });
  b[2][1] = { side: 'black', kind: 'C' }; b[2][7] = { side: 'black', kind: 'C' };
  b[7][1] = { side: 'red', kind: 'C' }; b[7][7] = { side: 'red', kind: 'C' };
  [0, 2, 4, 6, 8].forEach((x) => { b[3][x] = { side: 'black', kind: 'P' }; b[6][x] = { side: 'red', kind: 'P' }; });
  return b;
}

interface Move { fx: number; fy: number; tx: number; ty: number }
function pseudoMoves(b: Board, x: number, y: number): Move[] {
  const p = b[y][x]; if (!p) return [];
  const moves: Move[] = [];
  const add = (tx: number, ty: number) => {
    if (!inBoard(tx, ty)) return;
    const t = b[ty][tx];
    if (!t || t.side !== p.side) moves.push({ fx: x, fy: y, tx, ty });
  };
  const fwd = p.side === 'red' ? -1 : 1;
  switch (p.kind) {
    case 'K':
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { if (inPalace(p.side, x + dx, y + dy)) add(x + dx, y + dy); });
      break;
    case 'A':
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([dx, dy]) => { if (inPalace(p.side, x + dx, y + dy)) add(x + dx, y + dy); });
      break;
    case 'B':
      [[2, 2], [2, -2], [-2, 2], [-2, -2]].forEach(([dx, dy]) => {
        if (ownHalf(p.side, y + dy) && inBoard(x + dx, y + dy) && !b[y + dy / 2][x + dx / 2]) add(x + dx, y + dy);
      });
      break;
    case 'N':
      [[1, 2], [-1, 2], [1, -2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]].forEach(([dx, dy]) => {
        const legX = Math.abs(dx) === 2 ? x + dx / 2 : x;
        const legY = Math.abs(dy) === 2 ? y + dy / 2 : y;
        if (inBoard(x + dx, y + dy) && !b[legY][legX]) add(x + dx, y + dy);
      });
      break;
    case 'R': case 'C':
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        let screens = 0;
        for (let s = 1; ; s++) {
          const tx = x + dx * s, ty = y + dy * s;
          if (!inBoard(tx, ty)) break;
          const t = b[ty][tx];
          if (p.kind === 'R') {
            if (!t) moves.push({ fx: x, fy: y, tx, ty });
            else { if (t.side !== p.side) moves.push({ fx: x, fy: y, tx, ty }); break; }
          } else if (screens === 0) {
            if (!t) moves.push({ fx: x, fy: y, tx, ty }); else screens = 1;
          } else if (t) {
            if (t.side !== p.side) moves.push({ fx: x, fy: y, tx, ty });
            break;
          }
        }
      });
      break;
    case 'P':
      add(x, y + fwd);
      if (crossed(p.side, y)) { add(x + 1, y); add(x - 1, y); }
      break;
  }
  return moves;
}
function apply(b: Board, m: Move): Board {
  const next = b.map((row) => [...row]);
  next[m.ty][m.tx] = next[m.fy][m.fx];
  next[m.fy][m.fx] = null;
  return next;
}
function generalsFacing(b: Board): boolean {
  let rx = -1, ry = -1, bx = -1, by = -1;
  for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
    const p = b[y][x];
    if (p?.kind === 'K' && p.side === 'red') { rx = x; ry = y; }
    if (p?.kind === 'K' && p.side === 'black') { bx = x; by = y; }
  }
  if (rx !== bx || rx < 0) return false;
  for (let y = Math.min(ry, by) + 1; y < Math.max(ry, by); y++) if (b[y][rx]) return false;
  return true;
}
function inCheck(b: Board, side: Side): boolean {
  if (generalsFacing(b)) return true;
  const foe: Side = side === 'red' ? 'black' : 'red';
  for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
    if (b[y][x]?.side !== foe) continue;
    for (const m of pseudoMoves(b, x, y)) if (b[m.ty][m.tx]?.kind === 'K' && b[m.ty][m.tx]?.side === side) return true;
  }
  return false;
}
function legalMoves(b: Board, side: Side): Move[] {
  const out: Move[] = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
    if (b[y][x]?.side !== side) continue;
    for (const m of pseudoMoves(b, x, y)) if (!inCheck(apply(b, m), side)) out.push(m);
  }
  return out;
}
function evaluate(b: Board): number { // from black's perspective
  let s = 0;
  for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
    const p = b[y][x]; if (!p) continue;
    let v = VALUE[p.kind];
    if (p.kind === 'P' && crossed(p.side, y)) v += 60;
    if (p.kind === 'N' || p.kind === 'C') v += (4 - Math.abs(4 - x)) * 4;
    s += p.side === 'black' ? v : -v;
  }
  return s;
}
function negamax(b: Board, side: Side, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(b, side);
  if (moves.length === 0) return -100000 - depth; // checkmate or stalemate loses
  if (depth === 0) return (side === 'black' ? 1 : -1) * evaluate(b);
  moves.sort((m1, m2) => (b[m2.ty][m2.tx] ? VALUE[b[m2.ty][m2.tx]!.kind] : 0) - (b[m1.ty][m1.tx] ? VALUE[b[m1.ty][m1.tx]!.kind] : 0));
  let best = -Infinity;
  const foe: Side = side === 'red' ? 'black' : 'red';
  for (const m of moves) {
    const score = -negamax(apply(b, m), foe, depth - 1, -beta, -alpha);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}
function cpuMove(b: Board, depth: number): Move | null {
  const moves = legalMoves(b, 'black');
  if (!moves.length) return null;
  let bestScore = -Infinity; let best: Move[] = [];
  for (const m of moves) {
    const score = -negamax(apply(b, m), 'red', depth - 1, -Infinity, Infinity) + (depth === 1 ? Math.random() * 60 : Math.random() * 4);
    if (score > bestScore + 0.001) { bestScore = score; best = [m]; }
    else if (Math.abs(score - bestScore) <= 0.001) best.push(m);
  }
  return best[Math.floor(Math.random() * best.length)];
}

export default function Xiangqi() {
  const [board, setBoard] = useState<Board>(setup);
  const [turn, setTurn] = useState<Side>('red');
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [cursor, setCursor] = useState<[number, number]>([4, 6]);
  const [difficulty, setDifficulty] = useState(2);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [history, setHistory] = useState<Board[]>([]);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const [message, setMessage] = useState('You are Red — tap a piece, then a highlighted point.');
  const { best, submit } = useHighScore('xiangqi-wins');
  const winsRef = useRef(best);
  const st = useRef({ board, turn, paused, over, difficulty });
  st.current = { board, turn, paused, over, difficulty };

  const legal = useMemo(() => (turn === 'red' && !over ? legalMoves(board, 'red') : []), [board, turn, over]);
  const targets = selected ? legal.filter((m) => m.fx === selected[0] && m.fy === selected[1]) : [];
  const captured = useMemo(() => {
    const start: Record<Kind, number> = { K: 1, A: 2, B: 2, N: 2, R: 2, C: 2, P: 5 };
    const now: Record<Side, Record<Kind, number>> = { red: { ...start }, black: { ...start } };
    board.flat().forEach((p) => { if (p) now[p.side][p.kind]--; });
    return now;
  }, [board]);

  const finishIfOver = useCallback((b: Board, next: Side): boolean => {
    if (legalMoves(b, next).length > 0) return false;
    const check = inCheck(b, next);
    if (next === 'black') {
      winsRef.current += 1; submit(winsRef.current); sfx.win();
      setOver(check ? '🏆 Checkmate — you win!' : '🏆 CPU has no legal move — you win!');
    } else {
      sfx.over();
      setOver(check ? 'Checkmate — CPU wins.' : 'No legal moves — CPU wins (stalemate loses in Xiangqi).');
    }
    return true;
  }, [submit]);

  const doMove = useCallback((m: Move, byCpu: boolean) => {
    const b = st.current.board;
    const capturedPiece = b[m.ty][m.tx];
    const next = apply(b, m);
    setHistory((h) => [...h, b]);
    setBoard(next); setLastMove(m); setSelected(null);
    if (capturedPiece) sfx.hit(); else sfx.click();
    const nextSide: Side = byCpu ? 'red' : 'black';
    setTurn(nextSide);
    if (finishIfOver(next, nextSide)) return;
    const check = inCheck(next, nextSide);
    setMessage(byCpu
      ? `CPU moved ${NAME[b[m.fy][m.fx]!.kind]}${capturedPiece ? ` and captured your ${NAME[capturedPiece.kind]}` : ''}.${check ? ' ⚠️ Check!' : ' Your move.'}`
      : check ? 'Check! CPU is thinking…' : 'CPU is thinking…');
  }, [finishIfOver]);

  useEffect(() => {
    if (turn !== 'black' || paused || over) return;
    const t = setTimeout(() => {
      if (st.current.turn !== 'black' || st.current.paused || st.current.over) return;
      const m = cpuMove(st.current.board, st.current.difficulty);
      if (m) doMove(m, true);
    }, 450);
    return () => clearTimeout(t);
  }, [turn, paused, over, board, doMove]);

  const tap = (x: number, y: number) => {
    if (turn !== 'red' || paused || over) return;
    setCursor([x, y]);
    if (selected) {
      const m = targets.find((t) => t.tx === x && t.ty === y);
      if (m) { doMove(m, false); return; }
    }
    if (board[y][x]?.side === 'red') { setSelected([x, y]); sfx.click(); }
    else setSelected(null);
  };

  useKeys((e) => {
    const [cx, cy] = cursor;
    if (e.key === 'ArrowLeft') { setCursor([Math.max(0, cx - 1), cy]); e.preventDefault(); }
    if (e.key === 'ArrowRight') { setCursor([Math.min(8, cx + 1), cy]); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setCursor([cx, Math.max(0, cy - 1)]); e.preventDefault(); }
    if (e.key === 'ArrowDown') { setCursor([cx, Math.min(9, cy + 1)]); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { tap(cx, cy); e.preventDefault(); }
  }, [cursor, board, selected, turn, paused, over]);

  const restart = () => {
    setBoard(setup()); setTurn('red'); setSelected(null); setOver(null); setHistory([]); setLastMove(null); setPaused(false);
    setMessage('New game — you are Red and move first.');
  };
  const undo = () => {
    if (history.length < 2 || turn !== 'red') return;
    setBoard(history[history.length - 2]);
    setHistory(history.slice(0, -2));
    setOver(null); setSelected(null); setLastMove(null);
    setMessage('Undone. Your move.');
  };

  const cell = 11.111; // % per file
  return (
    <div data-testid="xiangqi-board" data-turn={turn} data-moves={history.length}>
      <Hud items={[['You', 'Red 帥'], ['CPU', 'Black 將'], ['Moves', Math.ceil(history.length / 2)], ['Wins', Math.max(best, winsRef.current)]]}>
        {[1, 2, 3].map((d) => (
          <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}
            className={`btn-secondary !px-3 !py-2 ${difficulty === d ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>
            {['Easy', 'Medium', 'Hard'][d - 1]}
          </button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={undo} disabled={history.length < 2 || turn !== 'red'}><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>

      <div className="mx-auto w-full max-w-[520px]">
        <div className="mb-1 flex min-h-7 flex-wrap items-center gap-1 text-lg" aria-label="Pieces you captured">
          <span className="text-sm font-bold">Captured:</span>
          {(Object.keys(captured.black) as Kind[]).flatMap((k) => Array.from({ length: captured.black[k] }, (_, i) => (
            <span key={`b${k}${i}`} className="grid h-7 w-7 place-items-center rounded-full border-2 border-neutral-700 bg-amber-100 text-sm font-black text-neutral-900">{GLYPH.black[k]}</span>
          )))}
          {(Object.keys(captured.red) as Kind[]).flatMap((k) => Array.from({ length: captured.red[k] }, (_, i) => (
            <span key={`r${k}${i}`} className="grid h-7 w-7 place-items-center rounded-full border-2 border-red-700 bg-amber-100 text-sm font-black text-red-700 opacity-70">{GLYPH.red[k]}</span>
          )))}
        </div>

        <div className="relative aspect-[9/10] w-full rounded-2xl border-4 border-amber-900 bg-gradient-to-br from-amber-100 to-amber-200 shadow-inner dark:from-amber-200 dark:to-amber-300">
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 800 900" preserveAspectRatio="none" aria-hidden>
            {Array.from({ length: 10 }, (_, y) => <line key={`h${y}`} x1={50} y1={50 + y * 88.888} x2={750} y2={50 + y * 88.888} stroke="#92400e" strokeWidth={2} />)}
            {Array.from({ length: 9 }, (_, x) => (
              <g key={`v${x}`}>
                <line x1={50 + x * 87.5} y1={50} x2={50 + x * 87.5} y2={50 + 4 * 88.888} stroke="#92400e" strokeWidth={2} />
                <line x1={50 + x * 87.5} y1={50 + 5 * 88.888} x2={50 + x * 87.5} y2={850} stroke="#92400e" strokeWidth={2} />
              </g>
            ))}
            <line x1={50} y1={50 + 4 * 88.888} x2={50} y2={50 + 5 * 88.888} stroke="#92400e" strokeWidth={2} />
            <line x1={750} y1={50 + 4 * 88.888} x2={750} y2={50 + 5 * 88.888} stroke="#92400e" strokeWidth={2} />
            <path d={`M ${50 + 3 * 87.5} 50 L ${50 + 5 * 87.5} ${50 + 2 * 88.888} M ${50 + 5 * 87.5} 50 L ${50 + 3 * 87.5} ${50 + 2 * 88.888}`} stroke="#92400e" strokeWidth={2} fill="none" />
            <path d={`M ${50 + 3 * 87.5} ${50 + 7 * 88.888} L ${50 + 5 * 87.5} 850 M ${50 + 5 * 87.5} ${50 + 7 * 88.888} L ${50 + 3 * 87.5} 850`} stroke="#92400e" strokeWidth={2} fill="none" />
            <text x={200} y={50 + 4.62 * 88.888} fontSize={34} fill="#92400e" fontWeight="bold">楚 河</text>
            <text x={520} y={50 + 4.62 * 88.888} fontSize={34} fill="#92400e" fontWeight="bold">漢 界</text>
          </svg>
          {board.map((row, y) => row.map((p, x) => {
            const isTarget = targets.some((t) => t.tx === x && t.ty === y);
            const isSel = selected?.[0] === x && selected?.[1] === y;
            const isLast = lastMove && ((lastMove.fx === x && lastMove.fy === y) || (lastMove.tx === x && lastMove.ty === y));
            const isCursor = cursor[0] === x && cursor[1] === y;
            return (
              <button key={`${x}-${y}`} type="button" data-point={`${x},${y}`} data-piece={p ? `${p.side}-${p.kind}` : ''}
                aria-label={`${x + 1},${10 - y}${p ? ` ${p.side} ${NAME[p.kind]}` : ''}${isTarget ? ' (legal move)' : ''}`}
                onClick={() => tap(x, y)}
                className="absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full"
                style={{ left: `${(x + 0.5) * cell}%`, top: `${(y + 0.5) * 10}%`, width: '11%', height: '9.9%' }}>
                {isTarget && !p && <span className="h-3 w-3 rounded-full bg-emerald-600/80 ring-2 ring-white" />}
                {p && (
                  <span className={`grid h-[92%] w-[92%] place-items-center rounded-full border-[3px] bg-amber-50 font-black shadow transition ${p.side === 'red' ? 'border-red-700 text-red-700' : 'border-neutral-800 text-neutral-900'} ${isSel ? 'scale-110 ring-4 ring-pink-500' : ''} ${isTarget ? 'ring-4 ring-emerald-500' : ''} ${isLast && !isSel ? 'ring-2 ring-violet-400' : ''}`}
                    style={{ fontSize: 'clamp(15px, 4.6vw, 26px)' }}>
                    {GLYPH[p.side][p.kind]}
                  </span>
                )}
                {isCursor && <span className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-violet-600/70" />}
              </button>
            );
          }))}
          {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-2xl font-black text-white">⏸ Paused</div>}
        </div>
      </div>

      <p data-testid="xiangqi-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{over ?? message}</p>
      {over && <div className="mt-2 text-center"><button type="button" className="btn-primary" onClick={restart}>Play again</button></div>}
      <p className="mx-auto mt-3 max-w-xl text-center text-sm opacity-70">Chariots 車 slide like rooks; Cannons 炮 capture only by jumping exactly one screen; Horses 馬 can be hobbled; Elephants 象 guard their own half; Soldiers 兵 gain sideways moves across the river. Generals may never face each other on an open file. Arrow keys + Enter work too.</p>
    </div>
  );
}
