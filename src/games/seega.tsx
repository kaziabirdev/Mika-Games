import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Seega (Egyptian board game): 5×5 board, centre starts empty and is safe.
// Placement: players alternate putting 2 pieces at a time (12 each), centre
// stays empty. Then movement: slide one piece orthogonally into an empty
// square; an enemy sandwiched between your moved piece and another of yours
// (or the board edge pattern of two allies) is captured. Moving into a
// sandwich yourself is safe. Capture all enemy pieces (or block them) to win.
type Owner = 0 | 1 | 2; // empty, you, CPU
const CENTER = 12;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const idx = (x: number, y: number) => y * 5 + x;
const xy = (i: number): [number, number] => [i % 5, Math.floor(i / 5)];

function capturesAfter(board: Owner[], at: number, me: Owner): number[] {
  const foe = (me === 1 ? 2 : 1) as Owner;
  const [x, y] = xy(at);
  const taken: number[] = [];
  for (const [dx, dy] of DIRS) {
    const mx = x + dx, my = y + dy, bx = x + 2 * dx, by = y + 2 * dy;
    if (bx < 0 || bx > 4 || by < 0 || by > 4) continue;
    if (idx(mx, my) === CENTER) continue; // centre is safe
    if (board[idx(mx, my)] === foe && board[idx(bx, by)] === me) taken.push(idx(mx, my));
  }
  return taken;
}
function movesFor(board: Owner[], me: Owner): { from: number; to: number; captures: number[] }[] {
  const out: { from: number; to: number; captures: number[] }[] = [];
  board.forEach((v, i) => {
    if (v !== me) return;
    const [x, y] = xy(i);
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx > 4 || ny < 0 || ny > 4) continue;
      const to = idx(nx, ny);
      if (board[to] !== 0) continue;
      const next = [...board]; next[i] = 0; next[to] = me;
      out.push({ from: i, to, captures: capturesAfter(next, to, me) });
    }
  });
  return out;
}
const count = (board: Owner[], me: Owner) => board.filter((v) => v === me).length;

function cpuMove(board: Owner[], level: number): { from: number; to: number } | null {
  const moves = movesFor(board, 2);
  if (!moves.length) return null;
  const scored = moves.map((m) => {
    const next = [...board]; next[m.from] = 0; next[m.to] = 2;
    m.captures.forEach((c) => { next[c] = 0; });
    // danger: can the human capture next?
    const reply = movesFor(next, 1);
    const worstReply = reply.reduce((a, r) => Math.max(a, r.captures.length), 0);
    const mobility = movesFor(next, 2).length;
    const centerBonus = m.to === CENTER ? 0.6 : 0;
    const score = m.captures.length * 10 - worstReply * (level >= 2 ? 7 : 2) + mobility * 0.15 + centerBonus + Math.random() * (level === 1 ? 6 : level === 2 ? 1.5 : 0.3);
    return { m, score };
  }).sort((a, b) => b.score - a.score);
  return scored[0].m;
}
function cpuPlace(board: Owner[], level: number): number {
  const empties = board.map((v, i) => (v === 0 && i !== CENTER ? i : -1)).filter((i) => i >= 0);
  // Prefer squares next to own pieces (sets up sandwiches), avoid gifting.
  const scored = empties.map((i) => {
    const [x, y] = xy(i);
    let s = Math.random() * (level === 1 ? 3 : 0.8);
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx > 4 || ny < 0 || ny > 4) continue;
      if (board[idx(nx, ny)] === 2) s += 1.2;
      if (board[idx(nx, ny)] === 1) s += 0.4;
    }
    return { i, s };
  }).sort((a, b) => b.s - a.s);
  return scored[0].i;
}

export default function Seega() {
  const [board, setBoard] = useState<Owner[]>(() => Array(25).fill(0));
  const [placed, setPlaced] = useState<[number, number]>([0, 0]); // you, cpu
  const [turn, setTurn] = useState<1 | 2>(1);
  const [placedThisTurn, setPlacedThisTurn] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [level, setLevel] = useState(2);
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState<0 | 1 | 2>(0);
  const [message, setMessage] = useState('Placement: tap 2 empty squares to place your pieces (centre stays empty).');
  const { best, submit } = useHighScore('seega-wins');
  const winsRef = useRef(best);
  const phase: 'place' | 'move' = placed[0] < 12 || placed[1] < 12 ? 'place' : 'move';
  const stateRef = useRef({ board, placed, turn, placedThisTurn, paused, winner, level });
  stateRef.current = { board, placed, turn, placedThisTurn, paused, winner, level };

  const reset = useCallback((lv = level) => {
    setBoard(Array(25).fill(0)); setPlaced([0, 0]); setTurn(1); setPlacedThisTurn(0);
    setSelected(null); setWinner(0); setPaused(false); setLevel(lv);
    setMessage('Placement: tap 2 empty squares to place your pieces (centre stays empty).');
  }, [level]);

  const finishIfNeeded = useCallback((next: Owner[], nextTurn: 1 | 2): boolean => {
    const you = count(next, 1), cpu = count(next, 2);
    if (cpu === 0 || (nextTurn === 2 && movesFor(next, 2).length === 0)) {
      setWinner(1); winsRef.current += 1; submit(winsRef.current); sfx.win();
      setMessage(cpu === 0 ? '🏆 You captured every CPU piece — you win!' : '🏆 The CPU has no move left — you win!');
      return true;
    }
    if (you === 0 || (nextTurn === 1 && movesFor(next, 1).length === 0)) {
      setWinner(2); sfx.over();
      setMessage(you === 0 ? 'The CPU captured all your pieces. Try again!' : 'You have no move left — CPU wins.');
      return true;
    }
    return false;
  }, [submit]);

  const doPlace = useCallback((who: 1 | 2, at: number) => {
    const s = stateRef.current;
    const next = [...s.board]; next[at] = who;
    const nextPlaced: [number, number] = who === 1 ? [s.placed[0] + 1, s.placed[1]] : [s.placed[0], s.placed[1] + 1];
    const done = s.placedThisTurn + 1 >= 2 || nextPlaced[who - 1] >= 12;
    setBoard(next); setPlaced(nextPlaced);
    if (done) {
      setPlacedThisTurn(0);
      const nt = (who === 1 ? 2 : 1) as 1 | 2;
      setTurn(nt);
      if (nextPlaced[0] >= 12 && nextPlaced[1] >= 12) {
        setMessage('All pieces placed! Slide a piece into an empty square — sandwich an enemy to capture it.');
        if (finishIfNeeded(next, nt)) return;
      } else setMessage(who === 1 ? 'CPU is placing…' : 'Your turn: place 2 pieces.');
    } else {
      setPlacedThisTurn(s.placedThisTurn + 1);
      if (who === 1) setMessage('One more piece to place.');
    }
    sfx.click();
  }, [finishIfNeeded]);

  const doMove = useCallback((who: 1 | 2, from: number, to: number) => {
    const s = stateRef.current;
    const next = [...s.board]; next[from] = 0; next[to] = who;
    const taken = capturesAfter(next, to, who);
    taken.forEach((c) => { next[c] = 0; });
    setBoard(next); setSelected(null);
    const nt = (who === 1 ? 2 : 1) as 1 | 2;
    setTurn(nt);
    if (taken.length) { sfx.score(); setMessage(`${who === 1 ? 'You' : 'CPU'} captured ${taken.length} piece${taken.length > 1 ? 's' : ''}!`); }
    else { sfx.click(); setMessage(who === 1 ? 'CPU to move…' : 'Your move: select a piece, then an empty neighbour.'); }
    finishIfNeeded(next, nt);
  }, [finishIfNeeded]);

  // CPU driver
  useEffect(() => {
    if (paused || winner || turn !== 2) return;
    const t = window.setTimeout(() => {
      const s = stateRef.current;
      if (s.paused || s.winner || s.turn !== 2) return;
      if (s.placed[1] < 12) doPlace(2, cpuPlace(s.board, s.level));
      else {
        const m = cpuMove(s.board, s.level);
        if (m) doMove(2, m.from, m.to);
        else finishIfNeeded(s.board, 2);
      }
    }, 620);
    return () => window.clearTimeout(t);
  }, [turn, board, placed, placedThisTurn, paused, winner, doPlace, doMove, finishIfNeeded]);

  const myMoves = useMemo(() => (phase === 'move' && turn === 1 && !winner ? movesFor(board, 1) : []), [board, phase, turn, winner]);
  const targets = useMemo(() => new Set(myMoves.filter((m) => m.from === selected).map((m) => m.to)), [myMoves, selected]);

  const tap = useCallback((i: number) => {
    if (paused || winner || turn !== 1) return;
    setCursor(i);
    if (phase === 'place') {
      if (board[i] === 0 && i !== CENTER && placed[0] < 12) doPlace(1, i);
      else if (i === CENTER) setMessage('The centre square stays empty during placement — it is safe ground.');
      return;
    }
    if (board[i] === 1) { setSelected(i); sfx.click(); return; }
    if (selected !== null && targets.has(i)) doMove(1, selected, i);
  }, [paused, winner, turn, phase, board, placed, selected, targets, doPlace, doMove]);

  useKeys((e) => {
    const [x, y] = xy(cursor);
    if (e.key === 'ArrowLeft') setCursor(idx(Math.max(0, x - 1), y));
    if (e.key === 'ArrowRight') setCursor(idx(Math.min(4, x + 1), y));
    if (e.key === 'ArrowUp') setCursor(idx(x, Math.max(0, y - 1)));
    if (e.key === 'ArrowDown') setCursor(idx(x, Math.min(4, y + 1)));
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(cursor); }
  }, [cursor, tap]);

  return (
    <div data-testid="seega-board" data-phase={phase} data-you={count(board, 1)} data-cpu={count(board, 2)} data-placed={placed.join('-')} data-winner={winner}>
      <Hud items={[['Your pieces', phase === 'place' ? `${placed[0]}/12` : count(board, 1)], ['CPU pieces', phase === 'place' ? `${placed[1]}/12` : count(board, 2)], ['Phase', phase === 'place' ? 'Placement' : 'Movement'], ['Wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => reset()}><RotateCcw size={16} /> New game</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Difficulty">
        {['Easy', 'Medium', 'Hard'].map((name, i) => (
          <button key={name} type="button" aria-pressed={level === i + 1} onClick={() => reset(i + 1)} className={`chip ${level === i + 1 ? 'chip-active' : ''}`}>{name}</button>
        ))}
      </div>
      <p className="mb-3 text-center text-sm font-medium" role="status">{paused ? '⏸ Paused' : message}</p>
      <div className="mx-auto grid w-full max-w-md grid-cols-5 gap-1.5 rounded-2xl bg-amber-900 p-2.5" role="grid" aria-label="Seega board">
        {board.map((v, i) => (
          <button key={i} type="button" data-cell={i} data-owner={v}
            aria-label={`Square ${i % 5 + 1},${Math.floor(i / 5) + 1}${i === CENTER ? ' centre (safe)' : ''}${v === 1 ? ' your piece' : v === 2 ? ' CPU piece' : ''}`}
            onClick={() => tap(i)}
            className={`grid aspect-square place-items-center rounded-lg text-3xl transition ${i === CENTER ? 'bg-amber-200 dark:bg-amber-700' : 'bg-amber-100 dark:bg-amber-800'} ${selected === i ? 'ring-4 ring-violet-500' : ''} ${targets.has(i) ? 'ring-4 ring-emerald-400' : ''} ${cursor === i ? 'outline outline-2 outline-violet-400' : ''}`}>
            {v === 1 && <span className="grid h-4/5 w-4/5 place-items-center rounded-full bg-violet-600 text-lg text-white shadow">●</span>}
            {v === 2 && <span className="grid h-4/5 w-4/5 place-items-center rounded-full bg-neutral-800 text-lg text-white shadow">●</span>}
            {v === 0 && i === CENTER && <span aria-hidden>✦</span>}
            {v === 0 && targets.has(i) && <span className="h-3 w-3 rounded-full bg-emerald-500" aria-hidden />}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-xs opacity-65">Sandwich an enemy between two of your pieces to capture it. The centre ✦ is safe. Moving into a sandwich is safe too.</p>
    </div>
  );
}
