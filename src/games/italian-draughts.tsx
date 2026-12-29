import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { sfx, useHighScore } from '../lib/game';
import { Hud } from '../components/GameShell';

// Italian Draughts (Dama Italiana) 8×8: men move AND capture diagonally
// forwards only, and a man may never capture a king. Kings step one
// square any diagonal. Capture is compulsory with strict priority:
// most pieces, then capture with a king, then most kings taken, then
// the king taken earliest. Promotion ends the move at once.
type P = 0 | 1 | 2 | 3 | 4;
const side = (p: P) => (p === 1 || p === 2 ? 1 : p === 3 || p === 4 ? 2 : 0);
const isKing = (p: P) => p === 2 || p === 4;
interface Move { from: number; to: number; captures: number[]; victimKings: boolean[]; byKing: boolean; board: P[] }
function start(): P[] {
  const b: P[] = Array(64).fill(0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) b[r * 8 + c] = 3;
  for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2) b[r * 8 + c] = 1;
  return b;
}
function capturesFrom(b: P[], i: number, caps: number[], vk: boolean[], out: Move[], origin: number, byKing: boolean) {
  const p = b[i]; const r = Math.floor(i / 8), c = i % 8;
  const dirs = isKing(p) ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : [[side(p) === 1 ? -1 : 1, -1], [side(p) === 1 ? -1 : 1, 1]];
  let extended = false;
  for (const [dr, dc] of dirs) {
    const vr = r + dr, vc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
    if (lr < 0 || lr > 7 || lc < 0 || lc > 7) continue;
    const victim = vr * 8 + vc, land = lr * 8 + lc;
    if (side(b[victim]) === 0 || side(b[victim]) === side(p) || caps.includes(victim) || b[land] !== 0) continue;
    if (!isKing(p) && isKing(b[victim])) continue; // a man cannot take a king
    extended = true;
    const nb = [...b]; nb[i] = 0; nb[victim] = 0; nb[land] = p;
    const promoted = !isKing(p) && (lr === 0 || lr === 7);
    if (promoted) {
      nb[land] = (p === 1 ? 2 : 4) as P;
      out.push({ from: origin, to: land, captures: [...caps, victim], victimKings: [...vk, isKing(b[victim])], byKing, board: nb });
    } else {
      const before = out.length;
      capturesFrom(nb, land, [...caps, victim], [...vk, isKing(b[victim])], out, origin, byKing);
      if (out.length === before) out.push({ from: origin, to: land, captures: [...caps, victim], victimKings: [...vk, isKing(b[victim])], byKing, board: nb });
    }
  }
  return extended;
}
function priority(m: Move): [number, number, number, number] {
  const kingsTaken = m.victimKings.filter(Boolean).length;
  const firstKingAt = m.victimKings.indexOf(true);
  return [m.captures.length, m.byKing ? 1 : 0, kingsTaken, firstKingAt === -1 ? -99 : -firstKingAt];
}
function moves(b: P[], turn: number): Move[] {
  const caps: Move[] = [];
  for (let i = 0; i < 64; i++) if (side(b[i]) === turn) capturesFrom(b, i, [], [], caps, i, isKing(b[i]));
  if (caps.length) {
    const best = caps.map(priority).sort((a, z) => z[0] - a[0] || z[1] - a[1] || z[2] - a[2] || z[3] - a[3])[0];
    return caps.filter((m) => priority(m).join() === best.join());
  }
  const out: Move[] = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (side(p) !== turn) continue;
    const r = Math.floor(i / 8), c = i % 8;
    const dirs = isKing(p) ? [[-1, -1], [-1, 1], [1, -1], [1, 1]] : [[turn === 1 ? -1 : 1, -1], [turn === 1 ? -1 : 1, 1]];
    for (const [dr, dc] of dirs) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || rr > 7 || cc < 0 || cc > 7 || b[rr * 8 + cc] !== 0) continue;
      const nb = [...b]; nb[i] = 0;
      nb[rr * 8 + cc] = (!isKing(p) && (rr === 0 || rr === 7)) ? ((turn === 1 ? 2 : 4) as P) : p;
      out.push({ from: i, to: rr * 8 + cc, captures: [], victimKings: [], byKing: isKing(p), board: nb });
    }
  }
  return out;
}
const evaluate = (b: P[]) => b.reduce<number>((s, p, i) => {
  if (!p) return s;
  const r = Math.floor(i / 8);
  const v = isKing(p) ? 320 : 100 + (side(p) === 1 ? (7 - r) * 5 : r * 5);
  return s + (side(p) === 1 ? v : -v);
}, 0);
function search(b: P[], turn: number, depth: number, alpha: number, beta: number): number {
  const ms = moves(b, turn);
  if (!ms.length) return turn === 1 ? -100000 - depth : 100000 + depth;
  if (depth === 0) return evaluate(b);
  if (turn === 1) { let best = -Infinity; for (const m of ms) { best = Math.max(best, search(m.board, 2, depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; } return best; }
  let best = Infinity; for (const m of ms) { best = Math.min(best, search(m.board, 1, depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; } return best;
}

export default function ItalianDraughts() {
  const [board, setBoard] = useState<P[]>(start);
  const [turn, setTurn] = useState(1);
  const [sel, setSel] = useState<number | null>(null);
  const [level, setLevel] = useState(2);
  const [twoP, setTwoP] = useState(false);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('White to move. Men capture forwards only — and never a king!');
  const [moveNo, setMoveNo] = useState(0);
  const { best, submit } = useHighScore('italian-draughts');
  const legal = useMemo(() => moves(board, turn), [board, turn]);
  const winner = legal.length === 0 ? (turn === 1 ? 2 : 1) : 0;
  const stateRef = useRef({ board, turn, level, twoP, paused, winner });
  stateRef.current = { board, turn, level, twoP, paused, winner };
  const apply = (m: Move, t: number) => {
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
      apply(bestMove, 2);
    }, 620);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, twoP, paused, winner, board]);
  const tap = (i: number) => {
    if (paused || winner || (!twoP && turn === 2)) return;
    if (sel !== null) {
      const m = legal.find((x) => x.from === sel && x.to === i);
      if (m) { apply(m, turn); return; }
    }
    if (legal.some((x) => x.from === i)) { setSel(i); sfx.click(); }
  };
  const reset = (tp = twoP) => { setBoard(start()); setTurn(1); setSel(null); setMoveNo(0); setTwoP(tp); setPaused(false); setMsg('White to move. Men capture forwards only — and never a king!'); };
  const targets = sel !== null ? legal.filter((m) => m.from === sel).map((m) => m.to) : [];
  const mustCapture = legal.length > 0 && legal[0].captures.length > 0;
  return (
    <div data-testid="italian-board" data-turn={turn} data-winner={winner} data-moves={moveNo} data-pieces={board.filter(Boolean).length}>
      <Hud items={[['Turn', winner ? '—' : turn === 1 ? '⚪ White' : '⚫ Black'], ['White', board.filter((p) => side(p) === 1).length], ['Black', board.filter((p) => side(p) === 2).length], ['Best', best]]}>
        {[1, 2, 3].map((l) => <button key={l} type="button" className={!twoP && level === l ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(l); reset(false); }}>{['Easy', 'Medium', 'Hard'][l - 1]}</button>)}
        <button type="button" className={twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => reset(true)}>2P</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => reset()}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">
        {paused ? 'Paused.' : winner ? msg : `${msg}${mustCapture ? ' Capture is compulsory — Italian priority rules apply!' : ''}`}
      </p>
      <div className="mx-auto grid w-full max-w-[480px] grid-cols-8 overflow-hidden rounded-xl border-4 border-emerald-900 shadow-lg">
        {board.map((p, i) => {
          const r = Math.floor(i / 8), c = i % 8; const dark = (r + c) % 2 === 1;
          return (
            <button key={i} type="button" data-cell={i} aria-label={`Square ${'abcdefgh'[c]}${8 - r}${p ? ` ${side(p) === 1 ? 'white' : 'black'} ${isKing(p) ? 'king' : 'man'}` : ''}`} onClick={() => tap(i)}
              className={`relative aspect-square ${dark ? 'bg-emerald-800' : 'bg-emerald-50'} ${sel === i ? 'ring-4 ring-inset ring-amber-400' : ''}`}>
              {targets.includes(i) && <span className="absolute inset-0 m-auto h-3.5 w-3.5 rounded-full bg-amber-400/95" />}
              {p !== 0 && <span className={`absolute inset-[7%] grid place-items-center rounded-full text-lg shadow-md ${side(p) === 1 ? 'bg-neutral-50 text-neutral-800 ring-2 ring-neutral-300' : 'bg-neutral-900 text-amber-200 ring-2 ring-neutral-600'}`}>{isKing(p) ? '♛' : ''}</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Italian rules: kings ♛ step one square; men capture forwards only and cannot take a king; capture priority — most pieces, then by a king, then most kings.</p>
    </div>
  );
}
