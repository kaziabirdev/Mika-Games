import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Kropki Sudoku: normal Sudoku plus dots between cells — a white dot means
// the two digits are consecutive, a black dot means one is double the
// other (1-2 takes a black dot), and NO dot means neither. Every dot is
// shown. Puzzles are generated and solver-verified to have one solution.
type Dot = 0 | 1 | 2; // none, white (consecutive), black (double)
interface Puzzle { solution: number[]; givens: boolean[]; hDots: Dot[]; vDots: Dot[] } // hDots: between (r,c)-(r,c+1) r*8+c; vDots: (r,c)-(r+1,c) r*9+c
const shuffle = <T,>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
function makeSolution(): number[] {
  const base = Array.from({ length: 81 }, (_, i) => { const r = Math.floor(i / 9), c = i % 9; return ((r * 3 + Math.floor(r / 3) + c) % 9) + 1; });
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const perm = (order: number[]) => order;
  const bandOrder = shuffle([0, 1, 2]);
  const rows: number[] = []; const cols: number[] = [];
  for (const b of bandOrder) rows.push(...shuffle([0, 1, 2]).map((x) => b * 3 + x));
  for (const b of shuffle([0, 1, 2])) cols.push(...shuffle([0, 1, 2]).map((x) => b * 3 + x));
  void perm;
  const transpose = Math.random() < 0.5;
  const out = Array(81).fill(0);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const v = digits[base[rows[r] * 9 + cols[c]] - 1];
    out[transpose ? c * 9 + r : r * 9 + c] = v;
  }
  return out;
}
function dotsFor(sol: number[]): { hDots: Dot[]; vDots: Dot[] } {
  const dot = (a: number, b: number): Dot => (a * 2 === b || b * 2 === a) ? 2 : Math.abs(a - b) === 1 ? 1 : 0;
  const hDots: Dot[] = []; const vDots: Dot[] = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 8; c++) hDots.push(dot(sol[r * 9 + c], sol[r * 9 + c + 1]));
  for (let r = 0; r < 8; r++) for (let c = 0; c < 9; c++) vDots.push(dot(sol[r * 9 + c], sol[(r + 1) * 9 + c]));
  return { hDots, vDots };
}
function countSolutions(grid: number[], hDots: Dot[], vDots: Dot[], cap = 2): number {
  const g = [...grid];
  const ok = (i: number, v: number): boolean => {
    const r = Math.floor(i / 9), c = i % 9;
    for (let k = 0; k < 9; k++) if (g[r * 9 + k] === v || g[k * 9 + c] === v) return false;
    const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) if (g[(br + dr) * 9 + bc + dc] === v) return false;
    const pair = (other: number, d: Dot) => {
      if (!other) return true;
      const isDouble = v * 2 === other || other * 2 === v;
      const isConsec = Math.abs(v - other) === 1;
      return d === 2 ? isDouble : d === 1 ? (isConsec && !isDouble) : (!isDouble && !isConsec);
    };
    if (c > 0 && !pair(g[i - 1], hDots[r * 8 + c - 1])) return false;
    if (c < 8 && !pair(g[i + 1], hDots[r * 8 + c])) return false;
    if (r > 0 && !pair(g[i - 9], vDots[(r - 1) * 9 + c])) return false;
    if (r < 8 && !pair(g[i + 9], vDots[r * 9 + c])) return false;
    return true;
  };
  let count = 0;
  const solve = (): boolean => {
    // MRV
    let bestI = -1; let bestOpts: number[] | null = null;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const opts: number[] = [];
      for (let v = 1; v <= 9; v++) if (ok(i, v)) opts.push(v);
      if (!opts.length) return false;
      if (!bestOpts || opts.length < bestOpts.length) { bestI = i; bestOpts = opts; if (opts.length === 1) break; }
    }
    if (bestI === -1) { count++; return count >= cap; }
    for (const v of bestOpts!) {
      g[bestI] = v;
      if (solve()) return true;
      g[bestI] = 0;
    }
    return false;
  };
  solve();
  return count;
}
function makePuzzle(extraGivens: number): Puzzle {
  for (let attempt = 0; attempt < 24; attempt++) {
    const solution = makeSolution();
    const { hDots, vDots } = dotsFor(solution);
    const givens = Array(81).fill(false);
    const grid = Array(81).fill(0);
    // seed a few givens, then add until the solver proves uniqueness
    const order = shuffle(Array.from({ length: 81 }, (_, i) => i));
    let seeded = 0;
    for (const i of order) {
      if (seeded >= 6) break;
      givens[i] = true; grid[i] = solution[i]; seeded++;
    }
    let guard = 0;
    while (countSolutions(grid, hDots, vDots) !== 1 && guard++ < 60) {
      const empty = order.filter((i) => !givens[i]);
      if (!empty.length) break;
      const i = empty[0];
      givens[i] = true; grid[i] = solution[i];
    }
    if (countSolutions(grid, hDots, vDots) !== 1) continue;
    // difficulty: extra givens beyond the unique minimum
    let added = 0;
    for (const i of order) {
      if (added >= extraGivens) break;
      if (!givens[i]) { givens[i] = true; added++; }
    }
    return { solution, givens, hDots, vDots };
  }
  // fallback (should not happen): full givens
  const solution = makeSolution();
  return { solution, givens: Array(81).fill(true), ...dotsFor(solution) };
}
const DIFFS = [{ name: 'Easy', extra: 22 }, { name: 'Medium', extra: 10 }, { name: 'Hard', extra: 0 }];

export default function Kropki() {
  const [diff, setDiff] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(DIFFS[1].extra));
  const [grid, setGrid] = useState<number[]>(() => puzzle.givens.map((g, i) => g ? puzzle.solution[i] : 0));
  const [notes, setNotes] = useState<Set<number>[]>(() => Array.from({ length: 81 }, () => new Set()));
  const [notesMode, setNotesMode] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('⚪ white dot = consecutive · ⚫ black dot = one is double · no dot = neither!');
  const { best, submit } = useHighScore('kropki');
  const solved = grid.every((v, i) => v === puzzle.solution[i]);
  const correct = grid.filter((v, i) => v === puzzle.solution[i]).length;
  const score = Math.max(0, correct * 10 - hints * 25 - mistakes * 15 + (solved ? 500 : 0));
  const submitted = useRef(false);
  useEffect(() => {
    if (solved && !submitted.current) { submitted.current = true; submit(score); sfx.win(); setMsg(`🎉 Solved in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} with ${hints} hints!`); }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    const pairBad = (a: number, b: number, d: Dot) => {
      if (!a || !b) return false;
      const isDouble = a * 2 === b || b * 2 === a;
      const isConsec = Math.abs(a - b) === 1;
      return d === 2 ? !isDouble : d === 1 ? !(isConsec && !isDouble) : (isDouble || isConsec);
    };
    for (let i = 0; i < 81; i++) {
      const v = grid[i]; if (!v) continue;
      const r = Math.floor(i / 9), c = i % 9;
      for (let k = 0; k < 9; k++) {
        if (k !== c && grid[r * 9 + k] === v) bad.add(i);
        if (k !== r && grid[k * 9 + c] === v) bad.add(i);
      }
      const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
      for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) {
        const j = (br + dr) * 9 + bc + dc;
        if (j !== i && grid[j] === v) bad.add(i);
      }
      if (c < 8 && pairBad(v, grid[i + 1], puzzle.hDots[r * 8 + c])) { bad.add(i); bad.add(i + 1); }
      if (r < 8 && pairBad(v, grid[i + 9], puzzle.vDots[r * 9 + c])) { bad.add(i); bad.add(i + 9); }
    }
    return bad;
  }, [grid, puzzle]);
  const newGame = (d: number) => {
    const p = makePuzzle(DIFFS[d].extra);
    setPuzzle(p);
    setGrid(p.givens.map((g, i) => g ? p.solution[i] : 0));
    setNotes(Array.from({ length: 81 }, () => new Set()));
    setSel(null); setHints(0); setMistakes(0); setSeconds(0); setPaused(false);
    submitted.current = false;
    setMsg('⚪ consecutive · ⚫ double · no dot = neither. Unique solution guaranteed.');
  };
  const place = (v: number) => {
    if (sel === null || paused || solved || puzzle.givens[sel]) return;
    if (notesMode && v !== 0) {
      setNotes((ns) => ns.map((set, i) => { if (i !== sel) return set; const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; }));
      sfx.click(); return;
    }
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
    if (e.key >= '1' && e.key <= '9') place(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    else if (e.key.startsWith('Arrow') && sel !== null) {
      e.preventDefault();
      const r = Math.floor(sel / 9), c = sel % 9;
      const nr = e.key === 'ArrowUp' ? Math.max(0, r - 1) : e.key === 'ArrowDown' ? Math.min(8, r + 1) : r;
      const nc = e.key === 'ArrowLeft' ? Math.max(0, c - 1) : e.key === 'ArrowRight' ? Math.min(8, c + 1) : c;
      setSel(nr * 9 + nc);
    }
  }, [sel, grid, notesMode, paused, solved, puzzle]);
  const dotEl = (d: Dot, horiz: boolean) => d === 0 ? null : (
    <span aria-hidden className={`pointer-events-none absolute z-10 h-3 w-3 rounded-full border ${d === 2 ? 'border-neutral-900 bg-neutral-900 dark:border-neutral-100 dark:bg-neutral-100' : 'border-neutral-500 bg-white'} ${horiz ? '-right-[7px] top-1/2 -translate-y-1/2' : '-bottom-[7px] left-1/2 -translate-x-1/2'}`} />
  );
  return (
    <div data-testid="kropki-board" data-solved={solved ? 1 : 0} data-correct={correct} data-hints={hints} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Mistakes', mistakes], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(diff)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {DIFFS.map((d, i) => (
          <button key={d.name} type="button" onClick={() => { setDiff(i); newGame(i); }} className={diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{d.name}</button>
        ))}
        <button type="button" onClick={() => setNotesMode((n) => !n)} className={notesMode ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>✏️ Notes {notesMode ? 'on' : 'off'}</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[500px] grid-cols-9 overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200" role="grid" aria-label="Kropki Sudoku board">
        {grid.map((v, i) => {
          const r = Math.floor(i / 9), c = i % 9;
          const given = puzzle.givens[i];
          return (
            <button key={i} type="button" onClick={() => setSel(i)} data-cell={i}
              aria-label={`Row ${r + 1} column ${c + 1}${v ? ` ${v}` : ''}${given ? ' given' : ''}`}
              className={`relative aspect-square border-neutral-300 text-[clamp(15px,4.5vw,24px)] font-bold dark:border-neutral-700
                ${c % 3 === 2 && c < 8 ? 'border-r-[3px] border-r-neutral-700 dark:border-r-neutral-300' : 'border-r'}
                ${r % 3 === 2 && r < 8 ? 'border-b-[3px] border-b-neutral-700 dark:border-b-neutral-300' : 'border-b'}
                ${sel === i ? 'bg-violet-300 dark:bg-violet-700' : given ? 'bg-neutral-100 dark:bg-neutral-800' : 'bg-white dark:bg-neutral-900'}
                ${conflicts.has(i) ? 'text-red-600' : given ? 'text-neutral-900 dark:text-neutral-100' : 'text-violet-700 dark:text-violet-300'}`}>
              {paused ? '' : v || (notes[i].size ? <span className="grid grid-cols-3 text-[9px] leading-tight opacity-70">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n}>{notes[i].has(n) ? n : ''}</span>)}</span> : '')}
              {c < 8 && dotEl(puzzle.hDots[r * 8 + c], true)}
              {r < 8 && dotEl(puzzle.vDots[r * 9 + c], false)}
            </button>
          );
        })}
      </div>
      <div className="mx-auto mt-4 flex max-w-[500px] flex-wrap justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} type="button" className="btn-secondary !px-4 !py-2 text-base" onClick={() => place(n)}>{n}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => place(0)} aria-label="Erase"><Eraser size={16} /></button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">⚪ = consecutive (4-5) · ⚫ = double (3-6, and 1-2) · no dot = neither. All dots are shown.</p>
    </div>
  );
}
