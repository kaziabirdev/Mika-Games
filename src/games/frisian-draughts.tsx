import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Frisian Draughts (Fries dammen), rules verified against FMJD/Wikipedia:
// 10x10, 20 men each. Men move one square diagonally forward but capture
// in EIGHT directions — diagonally AND orthogonally (the orthogonal
// neighbour dark square is two squares away). Kings fly diagonally and
// capture at range in all eight directions. Capture is compulsory and
// must take the highest VALUE: a king is worth more than a man but less
// than two (k kings = 2k - 0.5 men); at equal value the king must
// capture. A king may not make more than three consecutive non-capturing
// moves while its side still has a man. Promotion only if the move ENDS
// on the king row.
type P = 0 | 1 | 2 | 3 | 4; // 1 white man 2 white king 3 black man 4 black king
type Board = P[];
const rc = (i: number) => [Math.floor(i / 10), i % 10] as const;
const idx = (r: number, c: number) => r * 10 + c;
const inB = (r: number, c: number) => r >= 0 && r < 10 && c >= 0 && c < 10;
const side = (p: P) => (p === 1 || p === 2 ? 1 : p ? 2 : 0);
const isKing = (p: P) => p === 2 || p === 4;
// [dr, dc] unit steps between dark squares: diagonals step 1, orthogonal step 2
const DIRS: [number, number][] = [[-1, -1], [-1, 1], [1, -1], [1, 1], [-2, 0], [2, 0], [0, -2], [0, 2]];
interface Move { from: number; to: number; caps: number[]; }
function capturesFrom(b: Board, i: number, captured: Set<number>): Move[] {
  const p = b[i]; if (!p) return [];
  const [r, c] = rc(i); const out: Move[] = [];
  for (const [dr, dc] of DIRS) {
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
      const vr = r + dr, vc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
      if (!inB(lr, lc)) continue;
      const victim = idx(vr, vc);
      if (!b[victim] || side(b[victim]) === side(p) || captured.has(victim) || b[idx(lr, lc)] !== 0) continue;
      const nb = [...b] as Board; nb[i] = 0; nb[victim] = 0; nb[idx(lr, lc)] = p; // stays a man mid-capture
      const next = capturesFrom(nb, idx(lr, lc), new Set([...captured, victim]));
      if (next.length) next.forEach((m) => out.push({ from: i, to: m.to, caps: [victim, ...m.caps] }));
      else out.push({ from: i, to: idx(lr, lc), caps: [victim] });
    }
  }
  return out;
}
const shotValue = (b: Board, m: Move) => {
  let men = 0, kings = 0;
  m.caps.forEach((v) => { if (isKing(b[v])) kings++; else men++; });
  return men + (kings ? 2 * kings - 0.5 : 0);
};
interface Streak { at: number; count: number; }
function legalMoves(b: Board, turn: number, streak?: Streak): Move[] {
  const caps: Move[] = [];
  b.forEach((p, i) => { if (side(p) === turn) caps.push(...capturesFrom(b, i, new Set())); });
  if (caps.length) {
    const best = Math.max(...caps.map((m) => shotValue(b, m)));
    const top = caps.filter((m) => shotValue(b, m) === best);
    const kingCaps = top.filter((m) => isKing(b[m.from]));
    return kingCaps.length ? kingCaps : top;
  }
  const out: Move[] = [];
  b.forEach((p, i) => {
    if (side(p) !== turn) return;
    const [r, c] = rc(i);
    if (isKing(p)) {
      for (const [dr, dc] of DIRS.slice(0, 4)) {
        let rr = r + dr, cc = c + dc;
        while (inB(rr, cc) && b[idx(rr, cc)] === 0) { out.push({ from: i, to: idx(rr, cc), caps: [] }); rr += dr; cc += dc; }
      }
    } else {
      const dr = turn === 1 ? -1 : 1;
      for (const dc of [-1, 1]) if (inB(r + dr, c + dc) && b[idx(r + dr, c + dc)] === 0) out.push({ from: i, to: idx(r + dr, c + dc), caps: [] });
    }
  });
  // Three-move king limit (only while the side still has a man)
  if (streak && streak.count >= 3 && streak.at >= 0 && b.some((p) => p === (turn === 1 ? 1 : 3))) {
    const filtered = out.filter((m) => m.from !== streak.at);
    if (filtered.length) return filtered;
  }
  return out;
}
function apply(b: Board, m: Move): Board {
  const nb = [...b] as Board; let p = nb[m.from]; nb[m.from] = 0;
  m.caps.forEach((v) => { nb[v] = 0; });
  const [r] = rc(m.to);
  if (p === 1 && r === 0) p = 2; if (p === 3 && r === 9) p = 4;
  nb[m.to] = p; return nb;
}
function evaluate(b: Board): number {
  let s = 0;
  b.forEach((p, i) => {
    const [r] = rc(i);
    if (p === 1) s += 100 + (9 - r) * 3; else if (p === 2) s += 340;
    else if (p === 3) s -= 100 + r * 3; else if (p === 4) s -= 340;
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
  const b = Array(100).fill(0) as Board;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = 3;
  for (let r = 6; r < 10; r++) for (let c = 0; c < 10; c++) if ((r + c) % 2 === 1) b[idx(r, c)] = 1;
  return b;
}
export default function FrisianDraughts() {
  const [board, setBoard] = useState<Board>(startBoard);
  const [turn, setTurn] = useState(1);
  const [sel, setSel] = useState(-1);
  const [level, setLevel] = useState(2);
  const [twoP, setTwoP] = useState(false);
  const [paused, setPaused] = useState(false);
  const [moves, setMoves] = useState(0);
  const [streaks, setStreaks] = useState<Streak[]>([{ at: -1, count: 0 }, { at: -1, count: 0 }]);
  const hist = useRef<{ b: Board; t: number; st: Streak[]; mv: number }[]>([]);
  const { best, submit } = useHighScore('frisian-draughts');
  const legal = legalMoves(board, turn, streaks[turn - 1]);
  const winner = legal.length === 0 ? (turn === 1 ? 2 : 1) : 0;
  const white = board.filter((p) => side(p) === 1).length;
  const black = board.filter((p) => side(p) === 2).length;
  useEffect(() => { if (winner === 1 && !twoP) { submit(300 + white * 20); sfx.win(); } }, [winner]); // eslint-disable-line
  const doMove = (b: Board, t: number, st: Streak[], m: Move) => {
    hist.current.push({ b, t, st, mv: moves });
    const nst = st.map((x) => ({ ...x }));
    if (isKing(b[m.from]) && m.caps.length === 0) {
      nst[t - 1] = st[t - 1].at === m.from ? { at: m.to, count: st[t - 1].count + 1 } : { at: m.to, count: 1 };
    } else nst[t - 1] = { at: -1, count: 0 };
    setStreaks(nst);
    setBoard(apply(b, m)); setTurn(t === 1 ? 2 : 1); setSel(-1); setMoves((n) => n + 1);
    if (m.caps.length) sfx.hit(); else sfx.click();
  };
  useEffect(() => {
    if (twoP || paused || turn !== 2 || winner) return;
    const t = setTimeout(() => {
      const ms = legalMoves(board, 2, streaks[1]);
      if (!ms.length) return;
      const depth = level === 1 ? 2 : level === 2 ? 4 : 5;
      let bestM = ms[0], bestV = Infinity;
      const shuffled = [...ms].sort(() => Math.random() - 0.5);
      for (const m of shuffled) {
        const v = search(apply(board, m), 1, depth - 1, -Infinity, Infinity) + (level === 1 ? Math.random() * 90 : 0);
        if (v < bestV) { bestV = v; bestM = m; }
      }
      doMove(board, 2, streaks, bestM);
    }, 550);
    return () => clearTimeout(t);
  }, [board, turn, twoP, paused, level, winner]); // eslint-disable-line
  const click = (i: number) => {
    if (paused || winner || (!twoP && turn !== 1)) return;
    if (sel >= 0) {
      const m = legal.find((x) => x.from === sel && x.to === i);
      if (m) { doMove(board, turn, streaks, m); return; }
    }
    if (side(board[i]) === turn && legal.some((x) => x.from === i)) setSel(i);
  };
  const targets = sel >= 0 ? legal.filter((m) => m.from === sel).map((m) => m.to) : [];
  const restart = () => { setBoard(startBoard()); setTurn(1); setSel(-1); setMoves(0); hist.current = []; setPaused(false); setStreaks([{ at: -1, count: 0 }, { at: -1, count: 0 }]); };
  const undo = () => {
    const steps = twoP ? 1 : 2;
    let last: { b: Board; t: number; st: Streak[]; mv: number } | undefined;
    for (let i = 0; i < steps; i++) last = hist.current.pop() || last;
    if (last) { setBoard(last.b); setTurn(last.t); setStreaks(last.st); setMoves(last.mv); setSel(-1); }
  };
  return (
    <div data-testid="frisian-board" data-turn={turn} data-winner={winner} data-moves={moves} data-pieces={white + black}>
      <Hud items={[['⚪ You', white], ['⚫ CPU', black], ['Moves', moves], ['Best', best]]}>
        {(['Easy', 'Medium', 'Hard'] as const).map((n, i) => (
          <button key={n} type="button" className={level === i + 1 && !twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(i + 1); setTwoP(false); restart(); }}>{n}</button>
        ))}
        <button type="button" className={twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setTwoP(true); restart(); }}>2P</button>
        <button type="button" className="btn-secondary" onClick={undo}><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">
        {winner ? (winner === 1 ? '🏆 White wins — Frisian champion!' : '⚫ Black wins. Rematch?')
          : paused ? 'Paused.'
          : legal[0]?.caps.length ? `⚔️ Capture is compulsory — highest value shot (king = 1½ men)! ${turn === 1 ? 'Your move.' : 'CPU thinking…'}`
          : turn === 1 ? 'Your move — men step diagonally forwards, but capture in all 8 directions!' : 'CPU thinking…'}
      </p>
      <div className="mx-auto grid w-full max-w-[540px] grid-cols-10 overflow-hidden rounded-2xl shadow">
        {board.map((p, i) => {
          const [r, c] = rc(i); const dark = (r + c) % 2 === 1;
          return (
            <button key={i} type="button" data-cell={i} onClick={() => click(i)}
              aria-label={`${'abcdefghij'[c]}${10 - r} ${p === 1 ? 'white' : p === 2 ? 'white king' : p === 3 ? 'black' : p === 4 ? 'black king' : 'empty'}`}
              className={`relative aspect-square ${dark ? 'bg-orange-900' : 'bg-amber-100'} ${sel === i ? 'ring-4 ring-inset ring-yellow-400' : ''}`}>
              {targets.includes(i) && <span className="absolute inset-0 grid place-items-center"><span className="h-3.5 w-3.5 rounded-full bg-yellow-400/90 ring-2 ring-yellow-600" /></span>}
              {p !== 0 && (
                <span className={`absolute inset-[8%] grid place-items-center rounded-full text-base shadow-md sm:text-xl ${side(p) === 1 ? 'bg-gradient-to-br from-white to-neutral-300 text-amber-600 ring-2 ring-neutral-400' : 'bg-gradient-to-br from-neutral-700 to-black text-amber-400 ring-2 ring-neutral-600'}`}>
                  {isKing(p) ? '♛' : '●'}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Frisian draughts: capture diagonally AND orthogonally · king worth 1½ men in the majority rule · king may not run more than 3 moves in a row.</p>
    </div>
  );
}
