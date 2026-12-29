import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { sfx, useHighScore } from '../lib/game';
import { Hud } from '../components/GameShell';

// Brazilian Draughts 8×8: men move diagonally forward, capture forwards
// AND backwards; kings fly any distance. Capture is compulsory AND
// maximum — the chain taking the most pieces must be played. A man only
// promotes if the move ENDS on the last rank.
type P = 0 | 1 | 2 | 3 | 4; // 1 white man 2 white king 3 black man 4 black king
const side = (p: P) => (p === 1 || p === 2 ? 1 : p === 3 || p === 4 ? 2 : 0);
const king = (p: P) => p === 2 || p === 4;
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
interface Move { from: number; to: number; captures: number[]; board: P[]; }
function start(): P[] {
  const b: P[] = Array(64).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) b[r * 8 + c] = 3;
  for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) b[r * 8 + c] = 1;
  return b;
}
function capturesFrom(b: P[], i: number, caps: number[], out: Move[], origin: number) {
  const p = b[i]; const r = Math.floor(i / 8), c = i % 8;
  for (const [dr, dc] of DIRS) {
    if (king(p)) {
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === 0) { rr += dr; cc += dc; }
      if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
      const victim = rr * 8 + cc;
      if (side(b[victim]) === 0 || side(b[victim]) === side(p) || caps.includes(victim)) continue;
      let lr = rr + dr, lc = cc + dc;
      while (lr >= 0 && lr < 8 && lc >= 0 && lc < 8 && b[lr * 8 + lc] === 0) {
        const nb = [...b]; nb[i] = 0; nb[victim] = 0; nb[lr * 8 + lc] = p;
        const before = out.length;
        capturesFrom(nb, lr * 8 + lc, [...caps, victim], out, origin);
        if (out.length === before) out.push({ from: origin, to: lr * 8 + lc, captures: [...caps, victim], board: nb });
        lr += dr; lc += dc;
      }
    } else {
      const vr = r + dr, vc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
      if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;
      const victim = vr * 8 + vc, land = lr * 8 + lc;
      if (side(b[victim]) === 0 || side(b[victim]) === side(p) || caps.includes(victim) || b[land] !== 0) continue;
      const nb = [...b]; nb[i] = 0; nb[victim] = 0; nb[land] = p;
      const before = out.length;
      capturesFrom(nb, land, [...caps, victim], out, origin);
      if (out.length === before) {
        const promoted = (p === 1 && lr === 0) || (p === 3 && lr === 7);
        if (promoted) nb[land] = (p === 1 ? 2 : 4) as P;
        out.push({ from: origin, to: land, captures: [...caps, victim], board: nb });
      }
    }
  }
}
function moves(b: P[], turn: number): Move[] {
  const caps: Move[] = [];
  for (let i = 0; i < 64; i++) if (side(b[i]) === turn) capturesFrom(b, i, [], caps, i);
  if (caps.length) { const max = Math.max(...caps.map((m) => m.captures.length)); return caps.filter((m) => m.captures.length === max); }
  const out: Move[] = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (side(p) !== turn) continue;
    const r = Math.floor(i / 8), c = i % 8;
    if (king(p)) {
      for (const [dr, dc] of DIRS) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && b[rr * 8 + cc] === 0) {
          const nb = [...b]; nb[i] = 0; nb[rr * 8 + cc] = p;
          out.push({ from: i, to: rr * 8 + cc, captures: [], board: nb });
          rr += dr; cc += dc;
        }
      }
    } else {
      const dr = turn === 1 ? -1 : 1;
      for (const dc of [-1, 1]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7 || b[rr * 8 + cc] !== 0) continue;
        const nb = [...b]; nb[i] = 0;
        nb[rr * 8 + cc] = (rr === 0 || rr === 7) ? ((turn === 1 ? 2 : 4) as P) : p;
        out.push({ from: i, to: rr * 8 + cc, captures: [], board: nb });
      }
    }
  }
  return out;
}
const evaluate = (b: P[]) => b.reduce<number>((s, p, i) => {
  if (!p) return s;
  const r = Math.floor(i / 8);
  const v = king(p) ? 300 : 100 + (side(p) === 1 ? (7 - r) * 4 : r * 4);
  return s + (side(p) === 1 ? v : -v);
}, 0);
function search(b: P[], turn: number, depth: number, alpha: number, beta: number): number {
  const ms = moves(b, turn);
  if (!ms.length) return turn === 1 ? -100000 - depth : 100000 + depth;
  if (depth === 0) return evaluate(b);
  ms.sort((a, z) => z.captures.length - a.captures.length);
  if (turn === 1) { let best = -Infinity; for (const m of ms) { best = Math.max(best, search(m.board, 2, depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; } return best; }
  let best = Infinity; for (const m of ms) { best = Math.min(best, search(m.board, 1, depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; } return best;
}

export default function BrazilianDraughts() {
  const [board, setBoard] = useState<P[]>(start);
  const [turn, setTurn] = useState(1);
  const [sel, setSel] = useState<number | null>(null);
  const [level, setLevel] = useState(2);
  const [twoP, setTwoP] = useState(false);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('White to move. Maximum capture is compulsory — men capture backwards too!');
  const [moveNo, setMoveNo] = useState(0);
  const { best, submit } = useHighScore('brazilian-draughts');
  const legal = useMemo(() => moves(board, turn), [board, turn]);
  const winner = legal.length === 0 ? (turn === 1 ? 2 : 1) : 0;
  const stateRef = useRef({ board, turn, level, twoP, paused, winner });
  stateRef.current = { board, turn, level, twoP, paused, winner };

  const apply = (m: Move, _b: P[], t: number) => {
    setBoard(m.board); setSel(null); setTurn(t === 1 ? 2 : 1); setMoveNo((n) => n + 1);
    const next = moves(m.board, t === 1 ? 2 : 1);
    if (!next.length) {
      setMsg(t === 1 ? '🏆 White wins — Black has no move!' : 'Black wins — White has no move.');
      if (t === 1 && !twoP) submit(500 + level * 250);
      (t === 1 ? sfx.win : sfx.over)();
    } else setMsg(m.captures.length ? `Captured ${m.captures.length}! ${t === 1 ? 'Black' : 'White'} to move.` : `${t === 1 ? 'Black' : 'White'} to move.`);
    if (m.captures.length) sfx.score(); else sfx.click();
  };
  useEffect(() => {
    if (twoP || turn !== 2 || paused || winner) return;
    const t = setTimeout(() => {
      const s = stateRef.current;
      if (s.turn !== 2 || s.paused || s.winner) return;
      const ms = moves(s.board, 2);
      if (!ms.length) return;
      const depth = [1, 3, 5][s.level - 1];
      let bestMove = ms[0]; let bestVal = Infinity;
      for (const m of ms) {
        const v = search(m.board, 1, depth - 1, -Infinity, Infinity) + (s.level === 1 ? Math.random() * 60 : 0);
        if (v < bestVal) { bestVal = v; bestMove = m; }
      }
      apply(bestMove, s.board, 2);
    }, 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, twoP, paused, winner, board]);

  const tap = (i: number) => {
    if (paused || winner || (!twoP && turn === 2)) return;
    if (sel !== null) {
      const m = legal.find((x) => x.from === sel && x.to === i);
      if (m) { apply(m, board, turn); return; }
    }
    if (legal.some((x) => x.from === i)) { setSel(i); sfx.click(); }
  };
  const reset = (tp = twoP) => { setBoard(start()); setTurn(1); setSel(null); setMoveNo(0); setTwoP(tp); setMsg('White to move. Maximum capture is compulsory — men capture backwards too!'); };
  const targets = sel !== null ? legal.filter((m) => m.from === sel).map((m) => m.to) : [];
  const mustCapture = legal.length > 0 && legal[0].captures.length > 0;
  return (
    <div data-testid="brazilian-board" data-turn={turn} data-winner={winner} data-moves={moveNo} data-pieces={board.filter(Boolean).length}>
      <Hud items={[['Turn', winner ? '—' : turn === 1 ? '⚪ White' : '⚫ Black'], ['White', board.filter((p) => side(p) === 1).length], ['Black', board.filter((p) => side(p) === 2).length], ['Best', best]]}>
        {[1, 2, 3].map((l) => <button key={l} type="button" className={!twoP && level === l ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(l); reset(false); }}>{['Easy', 'Medium', 'Hard'][l - 1]}</button>)}
        <button type="button" className={twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => reset(true)}>2P</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => reset()}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {paused ? 'Paused.' : winner ? msg : `${msg}${mustCapture ? ' Maximum capture required — take the longest chain!' : ''}`}
      </p>
      <div className="mx-auto grid w-full max-w-[480px] grid-cols-8 overflow-hidden rounded-xl border-4 border-amber-900 shadow-lg">
        {board.map((p, i) => {
          const r = Math.floor(i / 8), c = i % 8; const dark = (r + c) % 2 === 1;
          return (
            <button key={i} type="button" data-cell={i} aria-label={`Square ${'abcdefgh'[c]}${8 - r}${p ? ` ${side(p) === 1 ? 'white' : 'black'} ${king(p) ? 'king' : 'man'}` : ''}`} onClick={() => tap(i)}
              className={`relative aspect-square ${dark ? 'bg-amber-800' : 'bg-amber-100'} ${sel === i ? 'ring-4 ring-inset ring-emerald-400' : ''}`}>
              {targets.includes(i) && <span className="absolute inset-0 m-auto h-3.5 w-3.5 rounded-full bg-emerald-400/90" />}
              {p !== 0 && <span className={`absolute inset-[7%] grid place-items-center rounded-full text-lg shadow-md ${side(p) === 1 ? 'bg-neutral-50 text-neutral-800 ring-2 ring-neutral-300' : 'bg-neutral-900 text-amber-200 ring-2 ring-neutral-600'}`}>{king(p) ? '♛' : ''}</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Brazilian rules: flying kings ♛, compulsory MAXIMUM capture, promotion only when the move ends on the last rank.</p>
    </div>
  );
}
