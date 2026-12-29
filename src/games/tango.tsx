import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Tango (LinkedIn-style): fill 6×6 with suns ☀️ and moons 🌙 — three of
// each per row/column, never three alike adjacent, = means same, ✕ means
// different. Puzzles generated with a uniqueness-checking solver.
const N = 6;
interface Puzzle { solution: number[]; givens: boolean[]; eq: [number, number, boolean][] } // val 0 sun 1 moon
function validPartial(grid: number[], eq: [number, number, boolean][]): boolean {
  for (let r = 0; r < N; r++) {
    let suns = 0, moons = 0;
    for (let c = 0; c < N; c++) { const v = grid[r * N + c]; if (v === 0) suns++; if (v === 1) moons++; }
    if (suns > 3 || moons > 3) return false;
    for (let c = 0; c + 2 < N; c++) {
      const a = grid[r * N + c];
      if (a >= 0 && a === grid[r * N + c + 1] && a === grid[r * N + c + 2]) return false;
    }
  }
  for (let c = 0; c < N; c++) {
    let suns = 0, moons = 0;
    for (let r = 0; r < N; r++) { const v = grid[r * N + c]; if (v === 0) suns++; if (v === 1) moons++; }
    if (suns > 3 || moons > 3) return false;
    for (let r = 0; r + 2 < N; r++) {
      const a = grid[r * N + c];
      if (a >= 0 && a === grid[(r + 1) * N + c] && a === grid[(r + 2) * N + c]) return false;
    }
  }
  for (const [a, b, same] of eq) {
    if (grid[a] >= 0 && grid[b] >= 0 && (grid[a] === grid[b]) !== same) return false;
  }
  return true;
}
function countSolutions(grid: number[], eq: [number, number, boolean][], cap: number): number {
  const i = grid.indexOf(-1);
  if (i === -1) return validPartial(grid, eq) ? 1 : 0;
  let total = 0;
  for (const v of [0, 1]) {
    grid[i] = v;
    if (validPartial(grid, eq)) total += countSolutions(grid, eq, cap);
    grid[i] = -1;
    if (total >= cap) return total;
  }
  return total;
}
function generate(): Puzzle {
  // random full solution via backtracking with shuffled values
  const sol = Array(N * N).fill(-1);
  const fill = (i: number): boolean => {
    if (i === N * N) return true;
    const vals = Math.random() < 0.5 ? [0, 1] : [1, 0];
    for (const v of vals) {
      sol[i] = v;
      if (validPartial(sol, []) && fill(i + 1)) return true;
      sol[i] = -1;
    }
    return false;
  };
  fill(0);
  // constraints from solution
  const pairs: [number, number, boolean][] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const i = r * N + c;
    if (c + 1 < N) pairs.push([i, i + 1, sol[i] === sol[i + 1]]);
    if (r + 1 < N) pairs.push([i, i + N, sol[i] === sol[i + N]]);
  }
  pairs.sort(() => Math.random() - 0.5);
  const eq = pairs.slice(0, 8);
  // reveal givens until unique
  const order = Array.from({ length: N * N }, (_, i) => i).sort(() => Math.random() - 0.5);
  const givens = Array(N * N).fill(false);
  const grid = Array(N * N).fill(-1);
  for (const i of order.slice(0, 10)) { givens[i] = true; grid[i] = sol[i]; }
  let idx = 10;
  while (countSolutions([...grid], eq, 2) !== 1 && idx < N * N) {
    const i = order[idx++]; givens[i] = true; grid[i] = sol[i];
  }
  return { solution: sol, givens, eq };
}

export default function Tango() {
  const [puzzle, setPuzzle] = useState<Puzzle>(generate);
  const [grid, setGrid] = useState<number[]>(() => puzzle.solution.map((v, i) => (puzzle.givens[i] ? v : -1)));
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('Tap a cell to cycle ☀️ → 🌙. Three of each per row and column, never three alike in a row!');
  const started = useRef(Date.now());
  const { best, submit } = useHighScore('tango');
  const filled = grid.filter((v) => v >= 0).length;
  const won = filled === N * N && validPartial(grid, puzzle.eq);
  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    const line = (cells: number[]) => {
      const suns = cells.filter((i) => grid[i] === 0).length;
      const moons = cells.filter((i) => grid[i] === 1).length;
      if (suns > 3) cells.forEach((i) => { if (grid[i] === 0) bad.add(i); });
      if (moons > 3) cells.forEach((i) => { if (grid[i] === 1) bad.add(i); });
      for (let k = 0; k + 2 < cells.length; k++) {
        const a = grid[cells[k]];
        if (a >= 0 && a === grid[cells[k + 1]] && a === grid[cells[k + 2]]) { bad.add(cells[k]); bad.add(cells[k + 1]); bad.add(cells[k + 2]); }
      }
    };
    for (let r = 0; r < N; r++) line(Array.from({ length: N }, (_, c) => r * N + c));
    for (let c = 0; c < N; c++) line(Array.from({ length: N }, (_, r) => r * N + c));
    for (const [a, b, same] of puzzle.eq) {
      if (grid[a] >= 0 && grid[b] >= 0 && (grid[a] === grid[b]) !== same) { bad.add(a); bad.add(b); }
    }
    return bad;
  }, [grid, puzzle]);
  const score = Math.max(100, 900 - hints * 80);
  const newGame = () => {
    const p = generate();
    setPuzzle(p);
    setGrid(p.solution.map((v, i) => (p.givens[i] ? v : -1)));
    setHints(0); setPaused(false); started.current = Date.now();
    setMsg('New puzzle! = means the pair matches, ✕ means they differ.');
  };
  const checkWin = (next: number[], hintUsed: boolean) => {
    if (next.every((v) => v >= 0) && validPartial(next, puzzle.eq)) {
      submit(Math.max(100, score - (hintUsed ? 80 : 0))); sfx.win();
      setMsg(`🎉 Solved in ${Math.round((Date.now() - started.current) / 1000)}s!`);
    }
  };
  const tap = (i: number) => {
    if (paused || won || puzzle.givens[i]) return;
    const next = [...grid];
    next[i] = next[i] === -1 ? 0 : next[i] === 0 ? 1 : -1;
    setGrid(next); sfx.click(); checkWin(next, false);
  };
  const hint = () => {
    if (won || paused) return;
    const i = grid.findIndex((v, k) => v !== puzzle.solution[k]);
    if (i < 0) return;
    const next = [...grid]; next[i] = puzzle.solution[i];
    setGrid(next); setHints((h) => h + 1); sfx.click();
    setMsg('Hint placed (−80).');
    checkWin(next, true);
  };
  const eqRight = new Map<number, boolean>();
  const eqDown = new Map<number, boolean>();
  for (const [a, b, same] of puzzle.eq) {
    if (b === a + 1) eqRight.set(a, same);
    if (b === a + N) eqDown.set(a, same);
  }
  return (
    <div data-testid="tango-board" data-filled={filled} data-won={won ? 1 : 0} data-conflicts={conflicts.size}>
      <Hud items={[['Filled', `${filled}/36`], ['Conflicts', conflicts.size], ['Hints', hints], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={newGame}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[440px] grid-cols-6 gap-1.5">
        {grid.map((v, i) => (
          <div key={i} className="relative">
            <button type="button" data-cell={i} aria-label={`Cell ${Math.floor(i / N) + 1},${(i % N) + 1}${v === 0 ? ' sun' : v === 1 ? ' moon' : ' empty'}${puzzle.givens[i] ? ' given' : ''}`}
              onClick={() => tap(i)}
              className={`grid aspect-square w-full place-items-center rounded-xl text-3xl shadow-sm transition ${puzzle.givens[i] ? 'bg-amber-100 ring-2 ring-amber-300 dark:bg-amber-900/50' : 'bg-white hover:bg-amber-50 dark:bg-neutral-800'} ${conflicts.has(i) ? 'ring-4 ring-inset ring-red-500' : ''}`}>
              {v === 0 ? '☀️' : v === 1 ? '🌙' : ''}
            </button>
            {eqRight.has(i) && <span className="absolute -right-2.5 top-1/2 z-10 -translate-y-1/2 rounded-full bg-neutral-900 px-1 text-[11px] font-black text-white dark:bg-white dark:text-neutral-900">{eqRight.get(i) ? '=' : '✕'}</span>}
            {eqDown.has(i) && <span className="absolute -bottom-2.5 left-1/2 z-10 -translate-x-1/2 rounded-full bg-neutral-900 px-1 text-[11px] font-black text-white dark:bg-white dark:text-neutral-900">{eqDown.get(i) ? '=' : '✕'}</span>}
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">☀️×3 and 🌙×3 in every row and column · never three alike side by side · = same, ✕ different.</p>
    </div>
  );
}
