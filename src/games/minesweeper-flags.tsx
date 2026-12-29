import { useEffect, useRef, useState } from 'react';
import { Flag, Pause, Play, RotateCcw, Shovel } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Minesweeper Flags: the two-player race. A shared 12x12 field hides 25
// mines. On your turn, dig a square for information or plant a flag —
// flag a real mine to score and play again; flag a safe square and it is
// revealed, turn over. First to 13 flags (a majority) wins. The CPU
// deduces mines from the numbers, just like you.
const N = 12, MINES = 25, TARGET = 13;
interface S {
  phase: 'play' | 'paused' | 'over'; mines: Set<number>; open: Set<number>;
  flags: Map<number, 0 | 1>; turn: 0 | 1; score: [number, number]; moves: number;
  mode: 'dig' | 'flag'; level: number; msg: string; last: number;
}
const neigh = (i: number) => {
  const r = Math.floor(i / N), c = i % N, out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < N && cc >= 0 && cc < N) out.push(rr * N + cc);
  }
  return out;
};
const count = (s: S, i: number) => neigh(i).filter((j) => s.mines.has(j)).length;
function fresh(level = 1, carry: [number, number] = [0, 0]): S {
  const cells = [...Array(N * N).keys()].sort(() => Math.random() - 0.5);
  return {
    phase: 'play', mines: new Set(cells.slice(0, MINES)), open: new Set(), flags: new Map(),
    turn: 0, score: [...carry] as [number, number], moves: 0, mode: 'dig', level, last: -1,
    msg: `Match ${level} — dig for clues, flag mines to score. First to ${TARGET} flags wins!`,
  };
}
export default function MinesweeperFlags() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('minesweeper-flags');
  const s = ref.current;

  const reveal = (cur: S, i: number) => {
    // flood reveal zeros
    const stack = [i];
    while (stack.length) {
      const j = stack.pop()!;
      if (cur.open.has(j) || cur.flags.has(j) || cur.mines.has(j)) continue;
      cur.open.add(j);
      if (count(cur, j) === 0) stack.push(...neigh(j));
    }
  };
  const act = (cur: S, who: 0 | 1, i: number, mode: 'dig' | 'flag') => {
    cur.moves++; cur.last = i;
    if (mode === 'flag') {
      if (cur.mines.has(i)) {
        cur.flags.set(i, who); cur.score[who]++; sfx.score();
        cur.msg = who === 0 ? `🚩 Mine flagged! You ${cur.score[0]}–${cur.score[1]} CPU. Flag again!` : `🤖 CPU flags a mine. You ${cur.score[0]}–${cur.score[1]} CPU.`;
        if (cur.score[who] >= TARGET) return endMatch(cur, who);
        return; // same player again
      }
      reveal(cur, i); sfx.hit();
      cur.msg = who === 0 ? '😖 No mine there — square revealed, CPU turn.' : '🤖 CPU flagged a safe square! Your turn.';
    } else {
      if (cur.mines.has(i)) {
        // digging a mine hands the flag point to the opponent
        cur.flags.set(i, (1 - who) as 0 | 1); cur.score[1 - who]++; sfx.hit();
        cur.msg = who === 0 ? `💥 You dug a mine — CPU gets the flag! ${cur.score[0]}–${cur.score[1]}` : `💥 CPU dug a mine — you get the flag! ${cur.score[0]}–${cur.score[1]}`;
        if (cur.score[1 - who] >= TARGET) return endMatch(cur, (1 - who) as 0 | 1);
      } else {
        reveal(cur, i); sfx.click();
        cur.msg = who === 0 ? `Dug safely (${count(cur, i)} neighbouring mines). CPU turn.` : '🤖 CPU dug safely. Your turn.';
      }
    }
    cur.turn = (1 - who) as 0 | 1;
  };
  const endMatch = (cur: S, winner: 0 | 1) => {
    cur.phase = 'over';
    const pts = cur.score[0] * 100 + (winner === 0 ? 500 : 0);
    submit(pts);
    cur.msg = winner === 0 ? `🏆 You win the flag race ${cur.score[0]}–${cur.score[1]}! Score ${pts}.` : `🤖 CPU wins ${cur.score[1]}–${cur.score[0]}. Rematch?`;
    if (winner === 0) sfx.win(); else sfx.over();
  };
  const click = (i: number) => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.turn !== 0 || cur.open.has(i) || cur.flags.has(i)) return;
    act(cur, 0, i, cur.mode); sync();
  };
  // CPU: deduce certain mines from numbers; else dig a likely-safe square
  useEffect(() => {
    if (s.phase !== 'play' || s.turn !== 1) return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'play' || cur.turn !== 1) return;
      const covered = [...Array(N * N).keys()].filter((i) => !cur.open.has(i) && !cur.flags.has(i));
      let flagTarget = -1; let safeDig = -1;
      for (const i of cur.open) {
        const n = count(cur, i);
        const cov = neigh(i).filter((j) => !cur.open.has(j) && !cur.flags.has(j));
        const flagged = neigh(i).filter((j) => cur.flags.has(j)).length;
        if (cov.length && n - flagged === cov.length) { flagTarget = cov[0]; break; }
        if (cov.length && n === flagged && safeDig < 0) safeDig = cov[0];
      }
      if (flagTarget >= 0 && Math.random() < 0.92) act(cur, 1, flagTarget, 'flag');
      else if (safeDig >= 0) act(cur, 1, safeDig, 'dig');
      else if (covered.length) {
        // guess: prefer squares far from open numbers early, else random flag gamble
        const guess = covered[Math.floor(Math.random() * covered.length)];
        act(cur, 1, guess, Math.random() < 0.45 ? 'flag' : 'dig');
      }
      sync();
    }, 650);
    return () => clearTimeout(t);
  }); // eslint-disable-line

  const numColor = ['', 'text-blue-600', 'text-green-600', 'text-red-600', 'text-indigo-800', 'text-amber-700', 'text-teal-600', 'text-neutral-800', 'text-neutral-500'];
  return (
    <div data-testid="minesweeper-flags-board" data-phase={s.phase} data-you={s.score[0]} data-cpu={s.score[1]} data-moves={s.moves} data-open={s.open.size} data-turn={s.turn} data-level={s.level}>
      <Hud items={[['You 🚩', s.score[0]], ['CPU 🚩', s.score[1]], ['Target', TARGET], ['Match', s.level], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium dark:bg-red-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 flex flex-wrap justify-center gap-2">
        <button type="button" aria-pressed={s.mode === 'dig'} onClick={() => { ref.current.mode = 'dig'; sync(); }}
          className={s.mode === 'dig' ? 'btn-primary' : 'btn-secondary'}><Shovel size={15} /> Dig mode</button>
        <button type="button" aria-pressed={s.mode === 'flag'} onClick={() => { ref.current.mode = 'flag'; sync(); }}
          className={s.mode === 'flag' ? 'btn-primary' : 'btn-secondary'}><Flag size={15} /> Flag mode</button>
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={() => { ref.current = fresh(s.level + 1); sync(); }}>Next match ▶</button>}
        <span className="self-center text-sm font-bold">{s.turn === 0 && s.phase === 'play' ? '🟢 Your turn' : s.phase === 'play' ? '🤖 CPU thinking…' : ''}</span>
      </div>
      <div className="mx-auto grid w-full max-w-[520px] grid-cols-12 gap-0.5" role="grid" aria-label="Minesweeper Flags field">
        {[...Array(N * N).keys()].map((i) => {
          const isOpen = s.open.has(i); const flagOwner = s.flags.get(i);
          const n = isOpen ? count(s, i) : 0;
          return (
            <button key={i} type="button" role="gridcell"
              aria-label={`Cell ${Math.floor(i / N) + 1}-${(i % N) + 1}${isOpen ? ` number ${n}` : flagOwner !== undefined ? ` flagged by ${flagOwner === 0 ? 'you' : 'CPU'}` : ' covered'}`}
              disabled={s.phase !== 'play' || s.turn !== 0 || isOpen || flagOwner !== undefined}
              onClick={() => click(i)}
              onContextMenu={(e) => { e.preventDefault(); const cur = ref.current; if (cur.phase === 'play' && cur.turn === 0 && !cur.open.has(i) && !cur.flags.has(i)) { act(cur, 0, i, 'flag'); sync(); } }}
              className={`aspect-square rounded text-sm font-black sm:text-base ${isOpen ? 'bg-neutral-200 dark:bg-neutral-800' : 'bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-800'} ${i === s.last ? 'ring-2 ring-amber-400' : ''} ${numColor[n] || ''}`}>
              {flagOwner !== undefined ? (flagOwner === 0 ? '🚩' : '🏴') : isOpen && n > 0 ? n : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Dig = clue (digging a mine gifts CPU the flag!) · Flag a mine = point + go again · right-click flags · first to {TARGET} of {MINES} mines wins</p>
    </div>
  );
}
