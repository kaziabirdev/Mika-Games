import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Slovak Draughts (dáma): men move/capture forward only, flying kings,
// compulsory capture with KING priority (no maximum rule). Distinctive
// Slovak rule: a man reaching the back rank MID-CAPTURE is promoted at
// once and continues the same capture as a flying king.
type P = 0 | 1 | 2 | 3 | 4; // 1 white man 2 white king 3 black man 4 black king
type Board = P[];
const rc = (i: number) => [Math.floor(i / 8), i % 8] as const;
const idx = (r: number, c: number) => r * 8 + c;
const inB = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const side = (p: P) => (p === 1 || p === 2 ? 1 : p ? 2 : 0);
const isKing = (p: P) => p === 2 || p === 4;
interface Move { from: number; to: number; caps: number[]; }
function capturesFrom(b: Board, i: number, captured: Set<number>): Move[] {
  const p = b[i]; if (!p) return [];
  const [r, c] = rc(i); const out: Move[] = [];
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    if (isKing(p)) {
      let rr = r + dr, cc = c + dc;
      while (inB(rr, cc) && b[idx(rr, cc)] === 0) { rr += dr; cc += dc; }
      if (!inB(rr, cc)) continue;
      const victim = idx(rr, cc);
      if (side(b[victim]) === side(p) || captured.has(victim)) continue;
      let lr = rr + dr, lc = cc + dc;
      while (inB(lr, lc) && b[idx(lr, lc)] === 0) {
        const nb = [...b] as Board; nb[i] = 0; nb[victim] = 0; nb[idx(lr, lc)] = p;
        const next = capturesFrom(nb, idx(lr, lc), new Set([...captured, victim]));
        if (next.length) next.forEach((m) => out.push({ from: i, to: m.to, caps: [victim, ...m.caps] }));
        else out.push({ from: i, to: idx(lr, lc), caps: [victim] });
        lr += dr; lc += dc;
      }
    } else {
      if (dr !== (side(p) === 1 ? -1 : 1)) continue;
      const vr = r + dr, vc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
      if (!inB(lr, lc)) continue;
      const victim = idx(vr, vc);
      if (!b[victim] || side(b[victim]) === side(p) || captured.has(victim) || b[idx(lr, lc)] !== 0) continue;
      const nb = [...b] as Board; nb[i] = 0; nb[victim] = 0;
      // Slovak mid-jump promotion: land on back rank -> king, keep capturing
      nb[idx(lr, lc)] = (p === 1 && lr === 0) ? 2 : (p === 3 && lr === 7) ? 4 : p;
      const next = capturesFrom(nb, idx(lr, lc), new Set([...captured, victim]));
      if (next.length) next.forEach((m) => out.push({ from: i, to: m.to, caps: [victim, ...m.caps] }));
      else out.push({ from: i, to: idx(lr, lc), caps: [victim] });
    }
  }
  return out;
}
function legalMoves(b: Board, turn: number): Move[] {
  const caps: Move[] = [];
  b.forEach((p, i) => { if (side(p) === turn) caps.push(...capturesFrom(b, i, new Set())); });
  if (caps.length) { const kingCaps = caps.filter((m) => isKing(b[m.from])); return kingCaps.length ? kingCaps : caps; }
  const out: Move[] = [];
  b.forEach((p, i) => {
    if (side(p) !== turn) return;
    const [r, c] = rc(i);
    if (isKing(p)) {
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        let rr = r + dr, cc = c + dc;
        while (inB(rr, cc) && b[idx(rr, cc)] === 0) { out.push({ from: i, to: idx(rr, cc), caps: [] }); rr += dr; cc += dc; }
      }
    } else {
      const dr = turn === 1 ? -1 : 1;
      for (const dc of [-1, 1]) if (inB(r + dr, c + dc) && b[idx(r + dr, c + dc)] === 0) out.push({ from: i, to: idx(r + dr, c + dc), caps: [] });
    }
  });
  return out;
}
function apply(b: Board, m: Move): Board {
  const nb = [...b] as Board; let p = nb[m.from]; nb[m.from] = 0;
  m.caps.forEach((v) => { nb[v] = 0; });
  const [r] = rc(m.to);
  if (p === 1 && r === 0) p = 2; if (p === 3 && r === 7) p = 4;
  nb[m.to] = p; return nb;
}
function evaluate(b: Board): number {
  let s = 0;
  b.forEach((p, i) => {
    const [r] = rc(i);
    if (p === 1) s += 100 + (7 - r) * 4; else if (p === 2) s += 320;
    else if (p === 3) s -= 100 + r * 4; else if (p === 4) s -= 320;
  });
  return s;
}
function search(b: Board, turn: number, depth: number, alpha: number, beta: number): number {
  const moves = legalMoves(b, turn);
  if (!moves.length) return turn === 1 ? -100000 - depth : 100000 + depth;
  if (depth === 0) return evaluate(b);
  if (turn === 1) {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, search(apply(b, m), 2, depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, search(apply(b, m), 1, depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}
function startBoard(): Board {
  const b = Array(64).fill(0) as Board;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = 3;
  for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = 1;
  return b;
}
export default function SlovakDraughts() {
  const [board, setBoard] = useState<Board>(startBoard);
  const [turn, setTurn] = useState(1);
  const [sel, setSel] = useState(-1);
  const [level, setLevel] = useState(2);
  const [twoP, setTwoP] = useState(false);
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(0);
  const hist = useRef<{ b: Board; t: number }[]>([]);
  const { best, submit } = useHighScore('slovak-draughts');
  const legal = legalMoves(board, turn);
  const winner = legal.length === 0 ? (turn === 1 ? 2 : 1) : 0;
  const white = board.filter((p) => side(p) === 1).length;
  const black = board.filter((p) => side(p) === 2).length;
  useEffect(() => { if (winner === 1 && !twoP) { submit(300 + white * 20); sfx.win(); } }, [winner]); // eslint-disable-line
  useEffect(() => {
    if (twoP || paused || turn !== 2 || winner) return;
    const t = setTimeout(() => {
      const ms = legalMoves(board, 2);
      if (!ms.length) return;
      const depth = level === 1 ? 2 : level === 2 ? 4 : 6;
      let bestM = ms[0], bestV = Infinity;
      const shuffled = [...ms].sort(() => Math.random() - 0.5);
      for (const m of shuffled) {
        const v = search(apply(board, m), 1, depth - 1, -Infinity, Infinity) + (level === 1 ? Math.random() * 90 : 0);
        if (v < bestV) { bestV = v; bestM = m; }
      }
      hist.current.push({ b: board, t: turn });
      setBoard(apply(board, bestM)); setTurn(1); setSel(-1); setMoves((n) => n + 1);
      if (bestM.caps.length) sfx.hit(); else sfx.click();
    }, 550);
    return () => clearTimeout(t);
  }, [board, turn, twoP, paused, level, winner]);
  const click = (i: number) => {
    if (paused || winner || (!twoP && turn !== 1)) return;
    if (sel >= 0) {
      const m = legal.find((x) => x.from === sel && x.to === i);
      if (m) {
        hist.current.push({ b: board, t: turn });
        setBoard(apply(board, m)); setTurn(turn === 1 ? 2 : 1); setSel(-1); setMoves((n) => n + 1);
        if (m.caps.length) sfx.hit(); else sfx.click();
        return;
      }
    }
    if (side(board[i]) === turn && legal.some((x) => x.from === i)) setSel(i);
  };
  const targets = sel >= 0 ? legal.filter((m) => m.from === sel).map((m) => m.to) : [];
  const restart = () => { setBoard(startBoard()); setTurn(1); setSel(-1); setMoves(0); hist.current = []; setPaused(false); };
  const undo = () => {
    const steps = twoP ? 1 : 2;
    let last: { b: Board; t: number } | undefined;
    for (let i = 0; i < steps; i++) last = hist.current.pop() || last;
    if (last) { setBoard(last.b); setTurn(last.t); setSel(-1); }
  };
  return (
    <div data-testid="slovak-board" data-turn={turn} data-winner={winner} data-moves={moves} data-pieces={white + black}>
      <Hud items={[['⚪ You', white], ['⚫ CPU', black], ['Moves', moves], ['Best', best]]}>
        {(['Easy', 'Medium', 'Hard'] as const).map((n, i) => (
          <button key={n} type="button" className={level === i + 1 && !twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(i + 1); setTwoP(false); restart(); }}>{n}</button>
        ))}
        <button type="button" className={twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setTwoP(true); restart(); }}>2P</button>
        <button type="button" className="btn-secondary" onClick={undo}><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {winner ? (winner === 1 ? '🏆 White wins — dáma champion!' : '⚫ Black wins. Rematch?')
          : paused ? 'Paused.'
          : legal[0]?.caps.length ? `⚔️ Capture is compulsory${legal.some(m=>isKing(board[m.from])) ? ' — king priority: the king must capture!' : ''} ${turn === 1 ? 'Your move.' : 'CPU thinking…'}`
          : turn === 1 ? 'Your move — tap a white piece, then a highlighted square. Men capture forwards only!' : 'CPU thinking…'}
      </p>
      <div className="mx-auto grid w-full max-w-[520px] grid-cols-8 overflow-hidden rounded-2xl shadow">
        {board.map((p, i) => {
          const [r, c] = rc(i); const dark = (r + c) % 2 === 1;
          return (
            <button key={i} type="button" data-cell={i} onClick={() => click(i)}
              aria-label={`${'abcdefgh'[c]}${8 - r} ${p === 1 ? 'white' : p === 2 ? 'white king' : p === 3 ? 'black' : p === 4 ? 'black king' : 'empty'}`}
              className={`relative aspect-square ${dark ? 'bg-sky-900' : 'bg-amber-100'} ${sel === i ? 'ring-4 ring-inset ring-yellow-400' : ''}`}>
              {targets.includes(i) && <span className="absolute inset-0 grid place-items-center"><span className="h-4 w-4 rounded-full bg-yellow-400/90 ring-2 ring-yellow-600" /></span>}
              {p !== 0 && (
                <span className={`absolute inset-[9%] grid place-items-center rounded-full text-lg shadow-md sm:text-2xl ${side(p) === 1 ? 'bg-gradient-to-br from-white to-neutral-300 text-amber-600 ring-2 ring-neutral-400' : 'bg-gradient-to-br from-neutral-700 to-black text-amber-400 ring-2 ring-neutral-600'}`}>
                  {isKing(p) ? '♛' : '●'}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Slovak draughts (dáma): men capture forwards only · flying kings · king priority · mid-jump promotion continues as king!</p>
    </div>
  );
}
