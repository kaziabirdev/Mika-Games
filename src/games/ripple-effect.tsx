import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Ripple Effect (Hakyuu): fill each coloured region with 1..size, each
// number once. Equal numbers in a row/column must sit further apart
// than their value — a pair of 3s needs at least 3 cells between them.
// Regions grown by random-weight Dijkstra (connected), solution found
// by solver, clues removed while the solution stays unique
// (prototype-checked in Node: 5x5/6x6 fast and reliable).
interface Puzzle { n: number; owner: number[]; solution: number[]; givens: boolean[] }
function makeRegions(n: number): number[] {
  const nReg = Math.round((n * n) / 3);
  const seeds: number[] = [];
  while (seeds.length < nReg) {
    const s = Math.floor(Math.random() * n * n);
    if (!seeds.includes(s)) seeds.push(s);
  }
  const owner = Array(n * n).fill(-1);
  const dist = Array(n * n).fill(Infinity);
  const pq: [number, number, number][] = [];
  seeds.forEach((s, i) => { dist[s] = 0; owner[s] = i; pq.push([0, s, i]); });
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, cell, id] = pq.shift()!;
    if (d > dist[cell]) continue;
    const r = Math.floor(cell / n), c = cell % n;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
      const j = nr * n + nc;
      const nd = d + 0.4 + Math.random();
      if (nd < dist[j]) { dist[j] = nd; owner[j] = id; pq.push([nd, j, id]); }
    }
  }
  return owner;
}
function solveRipple(n: number, owner: number[], clues: number[], limit = 2): { count: number; sol: number[] | null } {
  const sizes: Record<number, number> = {};
  owner.forEach((o) => { sizes[o] = (sizes[o] || 0) + 1; });
  const grid = [...clues];
  let count = 0;
  let sol: number[] | null = null;
  const okCell = (i: number, v: number) => {
    for (let j = 0; j < n * n; j++) {
      if (grid[j] !== v || j === i) continue;
      if (owner[j] === owner[i]) return false;
      const r1 = Math.floor(i / n), c1 = i % n, r2 = Math.floor(j / n), c2 = j % n;
      if (r1 === r2 && Math.abs(c1 - c2) <= v) return false;
      if (c1 === c2 && Math.abs(r1 - r2) <= v) return false;
    }
    return true;
  };
  const candidates = (i: number) => {
    const out: number[] = [];
    for (let v = 1; v <= sizes[owner[i]]; v++) if (okCell(i, v)) out.push(v);
    return out;
  };
  const solve = () => {
    if (count >= limit) return;
    let best = -1, bestC: number[] | null = null;
    for (let i = 0; i < n * n; i++) if (!grid[i]) {
      const cs = candidates(i);
      if (!cs.length) return;
      if (!bestC || cs.length < bestC.length) { best = i; bestC = cs; if (cs.length === 1) break; }
    }
    if (best === -1) { count++; sol = [...grid]; return; }
    for (const v of bestC!) {
      grid[best] = v;
      solve();
      grid[best] = 0;
      if (count >= limit) return;
    }
  };
  solve();
  return { count, sol };
}
function makePuzzle(n: number, targetClues: number): Puzzle {
  for (let attempt = 0; attempt < 300; attempt++) {
    const owner = makeRegions(n);
    const sizes: Record<number, number> = {};
    owner.forEach((o) => { sizes[o] = (sizes[o] || 0) + 1; });
    if (Math.max(...Object.values(sizes)) > 5) continue;
    const { sol } = solveRipple(n, owner, Array(n * n).fill(0), 1);
    if (!sol) continue;
    const clues = [...sol];
    let left = n * n;
    const order = [...Array(n * n).keys()].sort(() => Math.random() - 0.5);
    for (const i of order) {
      if (left <= targetClues) break;
      const keep = clues[i];
      clues[i] = 0;
      if (solveRipple(n, owner, clues).count !== 1) clues[i] = keep;
      else left--;
    }
    return { n, owner, solution: sol, givens: clues.map((v) => v !== 0) };
  }
  // Extremely unlikely fallback: full givens, still a valid puzzle.
  const owner = makeRegions(n);
  const sol = solveRipple(n, owner, Array(n * n).fill(0), 1).sol ?? Array(n * n).fill(1);
  return { n, owner, solution: sol, givens: Array(n * n).fill(true) };
}
const DIFFS = [
  { name: 'Easy 5×5', n: 5, clues: 8 },
  { name: 'Medium 6×6', n: 6, clues: 11 },
  { name: 'Hard 6×6', n: 6, clues: 8 },
];
const REGION_COLORS = [
  'bg-rose-100 dark:bg-rose-900/40', 'bg-sky-100 dark:bg-sky-900/40',
  'bg-emerald-100 dark:bg-emerald-900/40', 'bg-amber-100 dark:bg-amber-900/40',
  'bg-violet-100 dark:bg-violet-900/40', 'bg-pink-100 dark:bg-pink-900/40',
  'bg-teal-100 dark:bg-teal-900/40', 'bg-orange-100 dark:bg-orange-900/40',
  'bg-lime-100 dark:bg-lime-900/40', 'bg-indigo-100 dark:bg-indigo-900/40',
  'bg-cyan-100 dark:bg-cyan-900/40', 'bg-fuchsia-100 dark:bg-fuchsia-900/40',
];

export default function RippleEffect() {
  const [diff, setDiff] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(DIFFS[1].n, DIFFS[1].clues));
  const [grid, setGrid] = useState<number[]>(() => puzzle.givens.map((g, i) => g ? puzzle.solution[i] : 0));
  const [sel, setSel] = useState<number | null>(null);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('🌊 Each region holds 1..size once. Equal numbers need room to ripple!');
  const { best, submit } = useHighScore('ripple-effect');
  const n = puzzle.n;
  const solved = grid.every((v, i) => v === puzzle.solution[i]);
  const correct = grid.filter((v, i) => v === puzzle.solution[i]).length;
  const score = Math.max(0, correct * 15 - hints * 30 - mistakes * 15 + (solved ? 600 : 0));
  const submitted = useRef(false);
  useEffect(() => {
    if (solved && !submitted.current) {
      submitted.current = true; submit(score); sfx.win();
      setMsg(`🎉 Solved in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} with ${hints} hints!`);
    }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    for (let i = 0; i < n * n; i++) {
      const v = grid[i]; if (!v) continue;
      for (let j = 0; j < n * n; j++) {
        if (j === i || grid[j] !== v) continue;
        const r1 = Math.floor(i / n), c1 = i % n, r2 = Math.floor(j / n), c2 = j % n;
        if (puzzle.owner[j] === puzzle.owner[i]) bad.add(i);
        if (r1 === r2 && Math.abs(c1 - c2) <= v) bad.add(i);
        if (c1 === c2 && Math.abs(r1 - r2) <= v) bad.add(i);
      }
    }
    return bad;
  }, [grid, puzzle, n]);
  const newGame = (d: number) => {
    const p = makePuzzle(DIFFS[d].n, DIFFS[d].clues);
    setPuzzle(p);
    setGrid(p.givens.map((g, i) => g ? p.solution[i] : 0));
    setSel(null); setHints(0); setMistakes(0); setSeconds(0); setPaused(false);
    submitted.current = false;
    setMsg('🌊 A pair of 3s needs at least 3 cells between them in a row or column.');
  };
  const regionSize = (i: number) => puzzle.owner.filter((o) => o === puzzle.owner[i]).length;
  const place = (v: number) => {
    if (sel === null || paused || solved || puzzle.givens[sel]) return;
    if (v > regionSize(sel)) { setMsg(`🚫 That region has only ${regionSize(sel)} cells — max number is ${regionSize(sel)}.`); return; }
    if (v !== 0 && v !== puzzle.solution[sel] && grid[sel] !== v) setMistakes((m) => m + 1);
    setGrid((g) => g.map((x, i) => i === sel ? v : x));
    if (v) sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((v, i) => v !== puzzle.solution[i] ? i : -1).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = sel !== null && wrong.includes(sel) ? sel : wrong[0];
    setGrid((g) => g.map((x, k) => k === i ? puzzle.solution[i] : x));
    setSel(i); setHints((h) => h + 1);
    setMsg(`💡 Hint: that cell is ${puzzle.solution[i]}.`);
    sfx.score();
  };
  useKeys((e) => {
    if (e.key >= '1' && e.key <= '5') place(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    else if (e.key.startsWith('Arrow') && sel !== null) {
      e.preventDefault();
      const r = Math.floor(sel / n), c = sel % n;
      const nr = e.key === 'ArrowUp' ? Math.max(0, r - 1) : e.key === 'ArrowDown' ? Math.min(n - 1, r + 1) : r;
      const nc = e.key === 'ArrowLeft' ? Math.max(0, c - 1) : e.key === 'ArrowRight' ? Math.min(n - 1, c + 1) : c;
      setSel(nr * n + nc);
    }
  }, [sel, grid, paused, solved, puzzle]); // eslint-disable-line
  return (
    <div data-testid="ripple-board" data-solved={solved ? 1 : 0} data-correct={correct} data-hints={hints} data-score={score} data-size={n}>
      <Hud items={[['Score', score], ['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Mistakes', mistakes], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(diff)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {DIFFS.map((d, i) => (
          <button key={d.name} type="button" onClick={() => { setDiff(i); newGame(i); }} className={diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{d.name}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto w-full max-w-[460px]">
        <div className="grid overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
          style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Ripple Effect board">
          {grid.map((v, i) => {
            const r = Math.floor(i / n), c = i % n;
            const given = puzzle.givens[i];
            const own = puzzle.owner[i];
            const border = (dir: number) => {
              const j = dir === 0 ? i - n : dir === 1 ? i + 1 : dir === 2 ? i + n : i - 1;
              const edge = dir === 0 ? r === 0 : dir === 1 ? c === n - 1 : dir === 2 ? r === n - 1 : c === 0;
              return edge || puzzle.owner[j] !== own;
            };
            return (
              <button key={i} type="button" onClick={() => setSel(i)} data-cell={i}
                aria-label={`Row ${r + 1} column ${c + 1}${v ? ` ${v}` : ''}${given ? ' given' : ''}`}
                className={`relative aspect-square text-[clamp(17px,5vw,27px)] font-black
                  ${REGION_COLORS[own % REGION_COLORS.length]}
                  ${border(0) ? 'border-t-[3px] border-t-neutral-700 dark:border-t-neutral-300' : 'border-t border-t-neutral-300/60'}
                  ${border(1) ? 'border-r-[3px] border-r-neutral-700 dark:border-r-neutral-300' : 'border-r border-r-neutral-300/60'}
                  ${border(2) ? 'border-b-[3px] border-b-neutral-700 dark:border-b-neutral-300' : 'border-b border-b-neutral-300/60'}
                  ${border(3) ? 'border-l-[3px] border-l-neutral-700 dark:border-l-neutral-300' : 'border-l border-l-neutral-300/60'}
                  ${sel === i ? 'ring-4 ring-inset ring-violet-500' : ''}
                  ${conflicts.has(i) ? 'text-red-600' : given ? 'text-neutral-900 dark:text-neutral-100' : 'text-violet-700 dark:text-violet-300'}`}>
                {paused ? '' : v || ''}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mx-auto mt-4 flex max-w-[420px] flex-wrap justify-center gap-1.5">
        {[1, 2, 3, 4, 5].map((num) => (
          <button key={num} type="button" className="btn-secondary !px-4 !py-2 text-base" onClick={() => place(num)}>{num}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => place(0)} aria-label="Erase"><Eraser size={16} /></button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">🌊 Region of 4 cells holds 1-2-3-4 · two 1s may touch? No — distance must exceed the number, so 1s need a gap too. Unique solution.</p>
    </div>
  );
}
