import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Hitori: shade cells so no number repeats in any row/column among unshaded
// cells, shaded cells never touch side-by-side, and all unshaded cells stay
// connected. Puzzles are generated from a valid solution; any grid obeying
// all three rules wins. Tap cycles: blank → shaded → circled (safe).
type Mark = 0 | 1 | 2; // 0 blank, 1 shaded, 2 circled
interface Puzzle { n: number; nums: number[]; solutionBlack: boolean[] }

function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 200; attempt++) {
    // Choose shaded cells: no orthogonal adjacency, whites stay connected.
    const black = new Array(n * n).fill(false);
    const order = [...Array(n * n).keys()].sort(() => Math.random() - 0.5);
    const target = Math.floor(n * n * 0.2);
    let placed = 0;
    for (const i of order) {
      if (placed >= target) break;
      const x = i % n, y = Math.floor(i / n);
      const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const nx = x + dx, ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < n && ny < n && black[ny * n + nx];
      });
      if (!adj) { black[i] = true; placed++; }
    }
    // White connectivity check
    const whites = black.map((b, i) => (b ? -1 : i)).filter((i) => i >= 0);
    const seen = new Set<number>([whites[0]]);
    const stack = [whites[0]];
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % n, y = Math.floor(i / n);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        if (!black[j] && !seen.has(j)) { seen.add(j); stack.push(j); }
      }
    }
    if (seen.size !== whites.length) continue;
    // Numbers: permuted Latin pattern for whites (no row/col duplicates),
    // shaded cells copy a white neighbour's number to create the duplicates.
    const rowPerm = [...Array(n).keys()].sort(() => Math.random() - 0.5);
    const colPerm = [...Array(n).keys()].sort(() => Math.random() - 0.5);
    const symPerm = [...Array(n).keys()].sort(() => Math.random() - 0.5);
    const nums = new Array(n * n).fill(0);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      nums[y * n + x] = symPerm[(rowPerm[y] + colPerm[x]) % n] + 1;
    }
    for (let i = 0; i < n * n; i++) {
      if (!black[i]) continue;
      const x = i % n, y = Math.floor(i / n);
      // Copy the number of a white cell in the same row (creates a real duplicate to resolve)
      const rowWhites = [...Array(n).keys()].filter((cx) => !black[y * n + cx] && cx !== x);
      if (rowWhites.length) nums[i] = nums[y * n + rowWhites[Math.floor(Math.random() * rowWhites.length)]];
    }
    return { n, nums, solutionBlack: black };
  }
  // Fallback (extremely unlikely): empty shading
  const n2 = n;
  return { n: n2, nums: Array.from({ length: n2 * n2 }, (_, i) => ((Math.floor(i / n2) + (i % n2)) % n2) + 1), solutionBlack: new Array(n2 * n2).fill(false) };
}

function violations(p: Puzzle, marks: Mark[]): Set<number> {
  const { n, nums } = p;
  const bad = new Set<number>();
  const isWhite = (i: number) => marks[i] !== 1;
  // Duplicate numbers among whites in a row/column
  for (let y = 0; y < n; y++) {
    const seen = new Map<number, number>();
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (!isWhite(i)) continue;
      if (seen.has(nums[i])) { bad.add(i); bad.add(seen.get(nums[i])!); }
      else seen.set(nums[i], i);
    }
  }
  for (let x = 0; x < n; x++) {
    const seen = new Map<number, number>();
    for (let y = 0; y < n; y++) {
      const i = y * n + x;
      if (!isWhite(i)) continue;
      if (seen.has(nums[i])) { bad.add(i); bad.add(seen.get(nums[i])!); }
      else seen.set(nums[i], i);
    }
  }
  // Adjacent shaded cells
  for (let i = 0; i < n * n; i++) {
    if (marks[i] !== 1) continue;
    const x = i % n, y = Math.floor(i / n);
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < n && ny < n && marks[ny * n + nx] === 1) { bad.add(i); bad.add(ny * n + nx); }
    }
  }
  return bad;
}
function whitesConnected(p: Puzzle, marks: Mark[]): boolean {
  const { n } = p;
  const whites = marks.map((m, i) => (m === 1 ? -1 : i)).filter((i) => i >= 0);
  if (!whites.length) return false;
  const seen = new Set<number>([whites[0]]);
  const stack = [whites[0]];
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % n, y = Math.floor(i / n);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const j = ny * n + nx;
      if (marks[j] !== 1 && !seen.has(j)) { seen.add(j); stack.push(j); }
    }
  }
  return seen.size === whites.length;
}

const LEVELS = [
  { name: 'Easy 5×5', n: 5 },
  { name: 'Medium 6×6', n: 6 },
  { name: 'Hard 8×8', n: 8 },
];

export default function Hitori() {
  const [level, setLevel] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(5));
  const [marks, setMarks] = useState<Mark[]>(() => new Array(25).fill(0));
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [won, setWon] = useState(false);
  const [showBad, setShowBad] = useState(false);
  const { best, submit } = useHighScore('hitori-solved');
  const solvedRef = useRef(best);

  const bad = useMemo(() => violations(puzzle, marks), [puzzle, marks]);
  const shaded = marks.filter((m) => m === 1).length;

  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const newGame = (lv: number) => {
    const p = generate(LEVELS[lv].n);
    setLevel(lv); setPuzzle(p);
    setMarks(new Array(p.n * p.n).fill(0));
    setSeconds(0); setHints(0); setWon(false); setPaused(false); setShowBad(false);
  };

  const tap = (i: number) => {
    if (paused || won) return;
    const next = marks.map((m, j) => (j === i ? (((m + 1) % 3) as Mark) : m));
    setMarks(next);
    sfx.click();
    // Win: no violations, whites connected, and at least one cell shaded
    if (next.some((m) => m === 1) && violations(puzzle, next).size === 0 && whitesConnected(puzzle, next)) {
      setWon(true);
      solvedRef.current += 1;
      submit(solvedRef.current);
      sfx.win();
    }
  };

  const hint = () => {
    if (paused || won) return;
    // Reveal one cell that differs from the generated solution.
    const wrong = marks.map((m, i) => ({ m, i })).filter(({ m, i }) => (puzzle.solutionBlack[i] ? m !== 1 : m === 1));
    if (!wrong.length) return;
    const pick = wrong[Math.floor(Math.random() * wrong.length)];
    const next = marks.map((m, j) => (j === pick.i ? (puzzle.solutionBlack[pick.i] ? 1 : 2) as Mark : m));
    setMarks(next);
    setHints((h) => h + 1);
    setSeconds((s) => s + 15);
    sfx.score();
    if (next.some((m) => m === 1) && violations(puzzle, next).size === 0 && whitesConnected(puzzle, next)) {
      setWon(true); solvedRef.current += 1; submit(solvedRef.current); sfx.win();
    }
  };

  const fmt = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

  return (
    <div data-testid="hitori-board" data-shaded={shaded} data-won={won ? '1' : '0'}>
      <Hud items={[['Time', fmt(seconds)], ['Shaded', shaded], ['Hints', hints], ['Solved', Math.max(best, solvedRef.current)]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newGame(level)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {LEVELS.map((l, i) => (
          <button key={l.name} type="button" onClick={() => newGame(i)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === i ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>{l.name}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint (+15s)</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={() => setShowBad(!showBad)}>{showBad ? 'Hide mistakes' : 'Check'}</button>
      </div>
      <div className="relative mx-auto w-fit max-w-full">
        <div className="grid gap-1 rounded-2xl bg-neutral-200 p-2 dark:bg-neutral-800" style={{ gridTemplateColumns: `repeat(${puzzle.n}, minmax(0,1fr))`, width: `min(92vw, ${puzzle.n * 56}px)` }} role="grid" aria-label="Hitori board">
          {puzzle.nums.map((num, i) => {
            const m = marks[i];
            const isBad = showBad && bad.has(i);
            return (
              <button key={i} type="button" data-cell={i} data-mark={m} disabled={paused || won}
                aria-label={`Cell ${num}${m === 1 ? ' shaded' : m === 2 ? ' circled' : ''}`}
                onClick={() => tap(i)}
                className={`grid aspect-square place-items-center rounded-lg text-xl font-black transition sm:text-2xl ${m === 1 ? 'bg-neutral-800 text-neutral-500 dark:bg-black' : 'bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100'} ${isBad ? 'ring-4 ring-red-500' : ''}`}>
                {m === 2 ? <span className="grid h-9 w-9 place-items-center rounded-full border-[3px] border-emerald-500 sm:h-10 sm:w-10">{num}</span> : num}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-xl font-black text-white">Paused</div>}
      </div>
      <p data-testid="hitori-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">
        {won ? `🎉 Solved in ${fmt(seconds)} with ${hints} hint${hints === 1 ? '' : 's'}!`
          : showBad ? (bad.size ? `${bad.size} cell${bad.size === 1 ? '' : 's'} break a rule (red). ${whitesConnected(puzzle, marks) ? '' : 'Unshaded cells are split!'}` : whitesConnected(puzzle, marks) ? 'No rule broken so far — keep going!' : 'Unshaded cells are split into islands!')
            : 'Tap a cell to shade it, tap again to circle it as safe, tap again to clear.'}
      </p>
      {won && <div className="mt-2 text-center"><button type="button" className="btn-primary" onClick={() => newGame(level)}>Next puzzle</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Rules: no number may repeat in a row or column among unshaded cells; shaded cells never touch side-by-side; all unshaded cells must stay connected in one group.</p>
    </div>
  );
}
