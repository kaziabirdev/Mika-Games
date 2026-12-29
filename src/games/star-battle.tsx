import { useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Star Battle: place exactly ONE star in every row, column and
// coloured region — and stars may never touch, not even diagonally.
// Tap cycles star → ✕ (mark empty) → clear. Check highlights rule
// breaks; hints place a true star.
const COLORS = ['bg-rose-200 dark:bg-rose-900/60', 'bg-sky-200 dark:bg-sky-900/60', 'bg-emerald-200 dark:bg-emerald-900/60',
  'bg-amber-200 dark:bg-amber-900/60', 'bg-violet-200 dark:bg-violet-900/60', 'bg-pink-200 dark:bg-pink-900/60',
  'bg-teal-200 dark:bg-teal-900/60', 'bg-orange-200 dark:bg-orange-900/60'];
const shuffle = <T,>(a: T[]): T[] => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
interface Puzzle { n: number; regions: number[]; solution: number[] }
function generate(n: number): Puzzle {
  // place one star per row/col, no touching (adjacent rows differ by ≥2 cols)
  let cols: number[] = [];
  const place = (row: number, used: Set<number>): boolean => {
    if (row === n) return true;
    for (const c of shuffle([...Array(n).keys()])) {
      if (used.has(c)) continue;
      if (row > 0 && Math.abs(cols[row - 1] - c) < 2) continue;
      cols[row] = c; used.add(c);
      if (place(row + 1, used)) return true;
      used.delete(c);
    }
    return false;
  };
  while (!place(0, new Set())) cols = [];
  const solution = cols.map((c, r) => r * n + c);
  // grow regions from each star by randomised multi-source BFS
  const regions = Array(n * n).fill(-1);
  solution.forEach((cell, i) => { regions[cell] = i; });
  let frontier = [...solution];
  while (frontier.length) {
    const next: number[] = [];
    for (const cell of shuffle(frontier)) {
      const r = Math.floor(cell / n), c = cell % n;
      for (const [dr, dc] of shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]])) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
        const ni = nr * n + nc;
        if (regions[ni] === -1) { regions[ni] = regions[cell]; next.push(ni); }
      }
    }
    frontier = next;
  }
  return { n, regions, solution };
}
interface S { puzzle: Puzzle; marks: number[]; hints: number; checks: number; paused: boolean; msg: string; bad: Set<number> }
const fresh = (n: number): S => ({
  puzzle: generate(n), marks: Array(n * n).fill(0), hints: 0, checks: 0, paused: false, bad: new Set(),
  msg: 'One star per row, column and colour — stars never touch, not even diagonally!',
});
export default function StarBattle() {
  const [size, setSize] = useState(6);
  const ref = useRef<S>(fresh(6)); const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('star-battle'); const s = ref.current;
  const { n, regions, solution } = s.puzzle;
  const stars = s.marks.map((m, i) => (m === 1 ? i : -1)).filter((i) => i >= 0);
  const solved = (() => {
    if (stars.length !== n) return false;
    const rows = new Set(stars.map((i) => Math.floor(i / n)));
    const colsS = new Set(stars.map((i) => i % n));
    const regs = new Set(stars.map((i) => regions[i]));
    if (rows.size !== n || colsS.size !== n || regs.size !== n) return false;
    for (const a of stars) for (const b of stars) {
      if (a >= b) continue;
      if (Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1) return false;
    }
    return true;
  })();
  const newGame = (sz: number) => { setSize(sz); ref.current = fresh(sz); sync(); };
  const tap = (i: number) => {
    const cur = ref.current; if (cur.paused || solved) return;
    cur.marks[i] = (cur.marks[i] + 1) % 3; cur.bad.delete(i); sfx.click(); sync();
    if (solvedNow(cur)) win(cur);
  };
  const solvedNow = (cur: S) => {
    const st = cur.marks.map((m, i) => (m === 1 ? i : -1)).filter((i) => i >= 0);
    if (st.length !== cur.puzzle.n) return false;
    const nn = cur.puzzle.n;
    if (new Set(st.map((i) => Math.floor(i / nn))).size !== nn) return false;
    if (new Set(st.map((i) => i % nn)).size !== nn) return false;
    if (new Set(st.map((i) => cur.puzzle.regions[i])).size !== nn) return false;
    for (const a of st) for (const b of st) if (a < b &&
      Math.abs(Math.floor(a / nn) - Math.floor(b / nn)) <= 1 && Math.abs((a % nn) - (b % nn)) <= 1) return false;
    return true;
  };
  const win = (cur: S) => {
    const score = Math.max(100, cur.puzzle.n * 150 - cur.hints * 40 - cur.checks * 10);
    submit(score); sfx.win();
    cur.msg = `⭐ Solved! Every row, column and region has its star. Score ${score}.`;
    sync();
  };
  const check = () => {
    const cur = ref.current; cur.checks++;
    const st = cur.marks.map((m, i) => (m === 1 ? i : -1)).filter((i) => i >= 0);
    const bad = new Set<number>();
    for (const a of st) for (const b of st) {
      if (a === b) continue;
      const sameRow = Math.floor(a / n) === Math.floor(b / n);
      const sameCol = a % n === b % n;
      const sameReg = regions[a] === regions[b];
      const touching = Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1;
      if (sameRow || sameCol || sameReg || touching) bad.add(a);
    }
    cur.bad = bad;
    cur.msg = bad.size ? `⚠️ ${bad.size} star(s) break a rule (highlighted).` : st.length === n ? 'All rules satisfied!' : `No conflicts so far — ${st.length}/${n} stars placed.`;
    if (bad.size) sfx.hit(); else sfx.click();
    sync();
  };
  const hint = () => {
    const cur = ref.current; if (cur.paused || solved) return;
    // remove a wrong star first, else place a missing true star
    const wrong = cur.marks.findIndex((m, i) => m === 1 && !solution.includes(i));
    if (wrong >= 0) { cur.marks[wrong] = 2; cur.hints++; cur.msg = 'Hint: that star is not in the hidden solution — marked ✕.'; }
    else {
      const missing = solution.find((i) => cur.marks[i] !== 1);
      if (missing === undefined) return;
      cur.marks[missing] = 1; cur.hints++; cur.msg = 'Hint: a true star placed ⭐.';
    }
    sfx.score(); sync();
    if (solvedNow(cur)) win(cur);
  };
  return (
    <div data-testid="star-battle-board" data-solved={solved ? 1 : 0} data-stars={stars.length} data-size={n} data-hints={s.hints}>
      <Hud items={[['Stars', `${stars.length}/${n}`], ['Size', `${n}×${n}`], ['Hints', s.hints], ['Best', best]]}>
        {[6, 7, 8].map((sz) => (
          <button key={sz} type="button" className={size === sz ? 'btn-primary' : 'btn-secondary'} onClick={() => newGame(sz)}>{sz}×{sz}</button>
        ))}
        {s.paused
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.paused = false; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { ref.current.paused = true; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.paused ? 'Paused.' : s.msg}</p>
      <div className="mx-auto grid w-full max-w-[480px] gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Star Battle grid">
        {s.marks.map((m, i) => (
          <button key={i} type="button" aria-label={`Row ${Math.floor(i / n) + 1} column ${(i % n) + 1}${m === 1 ? ' star' : m === 2 ? ' marked empty' : ''}`}
            onClick={() => tap(i)}
            className={`grid aspect-square place-items-center rounded-lg text-2xl font-black ${COLORS[regions[i] % COLORS.length]} ${s.bad.has(i) ? 'ring-4 ring-red-500' : ''} ${m === 1 ? 'text-amber-600 drop-shadow' : 'text-neutral-500'}`}>
            {s.paused ? '?' : m === 1 ? '⭐' : m === 2 ? '✕' : ''}
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-3" onClick={check}>✓ Check</button>
        <button type="button" className="btn-primary !px-6 !py-3" onClick={hint}><Lightbulb size={16} /> Hint</button>
        {solved && <button type="button" className="btn-primary !px-6 !py-3" onClick={() => newGame(size)}>Next puzzle ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Tap cycles ⭐ → ✕ → empty · one star per row, column and colour · stars never touch, even diagonally</p>
    </div>
  );
}
