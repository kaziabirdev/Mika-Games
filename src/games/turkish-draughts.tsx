import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Turkish draughts (Dama): 8×8, pieces move/capture orthogonally (men
// forward or sideways, never backwards), kings fly orthogonally.
// Capture is compulsory; chains continue while captures exist.
type P = 0 | 1 | 2 | 3 | 4; // 1/2 men you/cpu, 3/4 kings
type Board = P[];
const owner = (p: P) => (p === 1 || p === 3 ? 1 : p === 2 || p === 4 ? 2 : 0);
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const inside = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
function initial(): Board {
  const b: Board = Array(64).fill(0);
  for (let r = 1; r < 3; r++) for (let c = 0; c < 8; c++) b[r * 8 + c] = 2;
  for (let r = 5; r < 7; r++) for (let c = 0; c < 8; c++) b[r * 8 + c] = 1;
  return b;
}
interface Move { from: number; to: number; captured: number[]; board: Board }
// All capture sequences starting at idx (captured pieces removed as we go,
// so no piece can be jumped twice — standard Dama simplification noted).
function capturesFrom(b: Board, idx: number, acc: number[] = []): Move[] {
  const p = b[idx]; if (!p) return [];
  const me = owner(p); const r = Math.floor(idx / 8), c = idx % 8;
  const dirs = p === 3 || p === 4 ? DIRS : DIRS.filter(([dr]) => (me === 1 ? dr <= 0 : dr >= 0));
  const out: Move[] = [];
  for (const [dr, dc] of dirs) {
    if (p === 3 || p === 4) {
      // flying king: slide until enemy, land any empty beyond
      let rr = r + dr, cc = c + dc;
      while (inside(rr, cc) && b[rr * 8 + cc] === 0) { rr += dr; cc += dc; }
      if (!inside(rr, cc) || owner(b[rr * 8 + cc]) === me) continue;
      const cap = rr * 8 + cc;
      let lr = rr + dr, lc = cc + dc;
      while (inside(lr, lc) && b[lr * 8 + lc] === 0) {
        const nb = [...b]; nb[idx] = 0; nb[cap] = 0; nb[lr * 8 + lc] = p;
        const deeper = capturesFrom(nb, lr * 8 + lc, [...acc, cap]);
        if (deeper.length) out.push(...deeper.map((m) => ({ ...m, from: idx })));
        else out.push({ from: idx, to: lr * 8 + lc, captured: [...acc, cap], board: nb });
        lr += dr; lc += dc;
      }
    } else {
      const mr = r + dr, mc = c + dc, lr = r + dr * 2, lc = c + dc * 2;
      if (!inside(lr, lc)) continue;
      const mid = b[mr * 8 + mc];
      if (!mid || owner(mid) === me || b[lr * 8 + lc] !== 0) continue;
      const nb = [...b]; nb[idx] = 0; nb[mr * 8 + mc] = 0;
      let np: P = p;
      if ((me === 1 && lr === 0) || (me === 2 && lr === 7)) np = me === 1 ? 3 : 4;
      nb[lr * 8 + lc] = np;
      const deeper = np === p ? capturesFrom(nb, lr * 8 + lc, [...acc, mr * 8 + mc]) : [];
      if (deeper.length) out.push(...deeper.map((m) => ({ ...m, from: idx })));
      else out.push({ from: idx, to: lr * 8 + lc, captured: [...acc, mr * 8 + mc], board: nb });
    }
  }
  return out;
}
function quietMoves(b: Board, idx: number): Move[] {
  const p = b[idx]; if (!p) return [];
  const me = owner(p); const r = Math.floor(idx / 8), c = idx % 8; const out: Move[] = [];
  const dirs = p === 3 || p === 4 ? DIRS : DIRS.filter(([dr]) => (me === 1 ? dr <= 0 : dr >= 0));
  for (const [dr, dc] of dirs) {
    let rr = r + dr, cc = c + dc;
    while (inside(rr, cc) && b[rr * 8 + cc] === 0) {
      const nb = [...b]; nb[idx] = 0;
      let np: P = p;
      if (p <= 2 && ((me === 1 && rr === 0) || (me === 2 && rr === 7))) np = me === 1 ? 3 : 4;
      nb[rr * 8 + cc] = np;
      out.push({ from: idx, to: rr * 8 + cc, captured: [], board: nb });
      if (p <= 2) break;
      rr += dr; cc += dc;
    }
  }
  return out;
}
function allMoves(b: Board, who: 1 | 2): Move[] {
  const caps: Move[] = []; const quiet: Move[] = [];
  b.forEach((p, i) => { if (owner(p) === who) { caps.push(...capturesFrom(b, i)); quiet.push(...quietMoves(b, i)); } });
  if (caps.length) {
    const max = Math.max(...caps.map((m) => m.captured.length));
    return caps.filter((m) => m.captured.length === max); // majority capture rule
  }
  return quiet;
}
function evaluate(b: Board): number {
  let s = 0;
  b.forEach((p, i) => {
    const r = Math.floor(i / 8);
    if (p === 1) s += 100 + (7 - r) * 4; else if (p === 3) s += 300;
    else if (p === 2) s -= 100 + r * 4; else if (p === 4) s -= 300;
  });
  return s;
}
function search(b: Board, who: 1 | 2, depth: number, alpha: number, beta: number): number {
  const moves = allMoves(b, who);
  if (!moves.length) return who === 1 ? -10000 - depth : 10000 + depth;
  if (depth === 0) return evaluate(b);
  if (who === 1) {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, search(m.board, 2, depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, search(m.board, 1, depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}
function cpuMove(b: Board, level: number): Move | null {
  const moves = allMoves(b, 2);
  if (!moves.length) return null;
  if (level === 0 && Math.random() < 0.5) return moves[Math.floor(Math.random() * moves.length)];
  const depth = level === 0 ? 2 : level === 1 ? 4 : 6;
  let best: Move | null = null; let bestScore = Infinity;
  for (const m of moves) {
    const s = search(m.board, 1, depth - 1, -Infinity, Infinity) + Math.random() * (level === 0 ? 30 : 2);
    if (s < bestScore) { bestScore = s; best = m; }
  }
  return best;
}

export default function TurkishDraughts() {
  const [board, setBoard] = useState<Board>(initial);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [sel, setSel] = useState<number | null>(null);
  const [level, setLevel] = useState(1);
  const [twoP, setTwoP] = useState(false);
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(0);
  const [msg, setMsg] = useState('You are White (bottom). Men move forwards or sideways — never backwards. Capture is compulsory!');
  const timer = useRef<number>(0);
  const { best, submit } = useHighScore('turkish-draughts');
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const legal = useMemo(() => allMoves(board, turn), [board, turn]);
  const winner = legal.length === 0 ? (turn === 1 ? 2 : 1) : 0;
  const counts = { you: board.filter((p) => owner(p) === 1).length, cpu: board.filter((p) => owner(p) === 2).length };
  const targets = sel === null ? [] : legal.filter((m) => m.from === sel);

  const apply = (m: Move) => {
    setBoard(m.board); setSel(null); setMoves((n) => n + 1);
    if (m.captured.length) sfx.score(); else sfx.click();
    const next: 1 | 2 = turn === 1 ? 2 : 1;
    setTurn(next);
    const nextMoves = allMoves(m.board, next);
    if (!nextMoves.length) {
      const w = turn;
      setMsg(w === 1 ? '🏆 You win — CPU has no move left!' : twoP ? '🏆 Player 2 wins!' : 'CPU wins — no moves left. Rematch?');
      if (w === 1) { submit(500 + counts.you * 25); sfx.win(); } else sfx.over();
      return;
    }
    setMsg(m.captured.length > 1 ? `Chain capture ×${m.captured.length}!` : next === 1 ? 'Your move.' : twoP ? 'Player 2 to move.' : 'CPU is thinking…');
    if (!twoP && next === 2) {
      timer.current = window.setTimeout(() => {
        const cm = cpuMove(m.board, level);
        if (cm) { setBoard(cm.board); setMoves((n) => n + 1); setTurn(1); if (cm.captured.length) sfx.hit(); setMsg(cm.captured.length ? `CPU captured ${cm.captured.length}. Your move.` : 'Your move.'); if (!allMoves(cm.board, 1).length) { setMsg('CPU wins — you have no moves left.'); sfx.over(); } }
      }, 650);
    }
  };
  const click = (i: number) => {
    if (paused || winner || (!twoP && turn === 2)) return;
    const t = targets.find((m) => m.to === i);
    if (t) { apply(t); return; }
    if (owner(board[i]) === turn && legal.some((m) => m.from === i)) setSel(i === sel ? null : i);
  };
  const restart = () => { window.clearTimeout(timer.current); setBoard(initial()); setTurn(1); setSel(null); setMoves(0); setPaused(false); setMsg('New game. Capture is compulsory — longest chain wins the choice.'); };
  return (
    <div data-testid="dama-board" data-turn={turn} data-winner={winner} data-you={counts.you} data-cpu={counts.cpu} data-moves={moves}>
      <Hud items={[['You', counts.you], ['CPU', counts.cpu], ['Moves', moves], ['Best', best]]}>
        {[0, 1, 2].map((l) => <button key={l} type="button" className={level === l && !twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(l); setTwoP(false); restart(); }}>{['Easy', 'Medium', 'Hard'][l]}</button>)}
        <button type="button" className={twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setTwoP(true); restart(); }}>2 Players</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[480px] grid-cols-8 overflow-hidden rounded-xl border-4 border-amber-900 shadow">
        {board.map((p, i) => {
          const r = Math.floor(i / 8), c = i % 8;
          const isTarget = targets.some((m) => m.to === i);
          const movable = owner(p) === turn && legal.some((m) => m.from === i) && !winner;
          return (
            <button key={i} type="button" data-owner={owner(p)} aria-label={`Square ${r + 1},${c + 1}${p ? ` ${owner(p) === 1 ? 'white' : 'black'}${p >= 3 ? ' king' : ''}` : ''}`} onClick={() => click(i)}
              className={`relative aspect-square ${(r + c) % 2 ? 'bg-amber-700' : 'bg-amber-100'} ${sel === i ? 'ring-4 ring-inset ring-violet-500' : ''}`}>
              {isTarget && <span className="absolute inset-0 m-auto h-3.5 w-3.5 rounded-full bg-emerald-400/90 ring-2 ring-emerald-700" />}
              {p > 0 && <span className={`absolute inset-[7%] grid place-items-center rounded-full text-lg font-black shadow-md ${owner(p) === 1 ? 'bg-neutral-50 text-amber-700 ring-2 ring-neutral-300' : 'bg-neutral-900 text-amber-300 ring-2 ring-neutral-600'} ${movable ? 'ring-violet-400' : ''}`}>{p >= 3 ? '♛' : ''}</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Turkish draughts (Dama): orthogonal movement, flying kings, compulsory majority capture.</p>
    </div>
  );
}
