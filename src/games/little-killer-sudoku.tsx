import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Little Killer Sudoku: normal Sudoku plus outside arrow clues. Each
// clue sums every digit on its diagonal; digits may repeat on a diagonal
// where row/column/box rules allow. Puzzles generated in-browser with
// 14 diagonal clues and verified unique by the solver below
// (prototype-checked in Node: 30/24/18 givens all fast).
interface Clue { cells: number[]; sum: number; dir: string; pos: string; at: number }
interface Puzzle { solution: number[]; givens: boolean[]; clues: Clue[] }
function makeSolution(): number[] {
  const sh = (a: number[]) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rows = [0, 1, 2].flatMap((b) => sh([0, 1, 2]).map((r) => b * 3 + r));
  const cols = [0, 1, 2].flatMap((b) => sh([0, 1, 2]).map((c) => b * 3 + c));
  const nums = sh([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const g = Array(81).fill(0);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) g[r * 9 + c] = nums[(rows[r] * 3 + Math.floor(rows[r] / 3) + cols[c]) % 9];
  return g;
}
const diagCells = (r: number, c: number, dr: number, dc: number) => {
  const out: number[] = [];
  while (r >= 0 && r < 9 && c >= 0 && c < 9) { out.push(r * 9 + c); r += dr; c += dc; }
  return out;
};
function allClues(sol: number[]): Clue[] {
  const out: Clue[] = [];
  for (let c = 0; c < 9; c++) {
    out.push({ cells: diagCells(0, c, 1, 1), sum: 0, dir: '↘', pos: 'top', at: c });
    out.push({ cells: diagCells(0, c, 1, -1), sum: 0, dir: '↙', pos: 'top', at: c });
  }
  for (let r = 1; r < 9; r++) {
    out.push({ cells: diagCells(r, 0, 1, 1), sum: 0, dir: '↘', pos: 'left', at: r });
    out.push({ cells: diagCells(r, 8, 1, -1), sum: 0, dir: '↙', pos: 'right', at: r });
  }
  return out.filter((cl) => cl.cells.length >= 2)
    .map((cl) => ({ ...cl, sum: cl.cells.reduce((a, i) => a + sol[i], 0) }));
}
function countSolutions(givensIn: number[], clues: Clue[], limit = 2): number {
  const grid = [...givensIn];
  let count = 0;
  const cellClues: number[][] = Array.from({ length: 81 }, () => []);
  clues.forEach((cl, ci) => cl.cells.forEach((i) => cellClues[i].push(ci)));
  const diagOk = (ci: number) => {
    const cl = clues[ci];
    let sum = 0, empty = 0;
    for (const i of cl.cells) { if (grid[i]) sum += grid[i]; else empty++; }
    if (sum > cl.sum) return false;
    if (!empty) return sum === cl.sum;
    return sum + empty <= cl.sum && sum + empty * 9 >= cl.sum;
  };
  const candidates = (i: number) => {
    const r = Math.floor(i / 9), c = i % 9;
    const used = new Set<number>();
    for (let k = 0; k < 9; k++) { used.add(grid[r * 9 + k]); used.add(grid[k * 9 + c]); }
    const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) used.add(grid[(br + dr) * 9 + bc + dc]);
    const out: number[] = [];
    for (let d = 1; d <= 9; d++) if (!used.has(d)) {
      grid[i] = d;
      if (cellClues[i].every(diagOk)) out.push(d);
      grid[i] = 0;
    }
    return out;
  };
  const solve = () => {
    if (count >= limit) return;
    let best = -1, bestC: number[] | null = null;
    for (let i = 0; i < 81; i++) if (!grid[i]) {
      const cs = candidates(i);
      if (!cs.length) return;
      if (!bestC || cs.length < bestC.length) { best = i; bestC = cs; if (cs.length === 1) break; }
    }
    if (best === -1) { count++; return; }
    for (const d of bestC!) {
      grid[best] = d;
      solve();
      grid[best] = 0;
      if (count >= limit) return;
    }
  };
  solve();
  return count;
}
function makePuzzle(targetGivens: number): Puzzle {
  for (let attempt = 0; attempt < 24; attempt++) {
    const solution = makeSolution();
    const clues = allClues(solution).sort(() => Math.random() - 0.5).slice(0, 14);
    const givens = [...solution];
    const order = [...Array(81).keys()].sort(() => Math.random() - 0.5);
    let left = 81;
    for (const i of order) {
      if (left <= targetGivens) break;
      const keep = givens[i];
      givens[i] = 0;
      if (countSolutions(givens, clues) !== 1) givens[i] = keep;
      else left--;
    }
    if (left <= targetGivens + 3) return { solution, givens: givens.map((v) => v !== 0), clues };
  }
  const solution = makeSolution();
  return { solution, givens: Array(81).fill(true), clues: allClues(solution).slice(0, 14) };
}
const DIFFS = [{ name: 'Easy', givens: 30 }, { name: 'Medium', givens: 24 }, { name: 'Hard', givens: 18 }];

export default function LittleKillerSudoku() {
  const [diff, setDiff] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(DIFFS[1].givens));
  const [grid, setGrid] = useState<number[]>(() => puzzle.givens.map((g, i) => g ? puzzle.solution[i] : 0));
  const [notes, setNotes] = useState<Set<number>[]>(() => Array.from({ length: 81 }, () => new Set()));
  const [notesMode, setNotesMode] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('🏹 Outside arrows sum their whole diagonal — digits may repeat on it!');
  const { best, submit } = useHighScore('little-killer-sudoku');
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
    }
    for (const cl of puzzle.clues) {
      let sum = 0, empty = 0;
      for (const i of cl.cells) { if (grid[i]) sum += grid[i]; else empty++; }
      if (sum > cl.sum || (!empty && sum !== cl.sum)) cl.cells.forEach((i) => bad.add(i));
    }
    return bad;
  }, [grid, puzzle]);
  const newGame = (d: number) => {
    const p = makePuzzle(DIFFS[d].givens);
    setPuzzle(p);
    setGrid(p.givens.map((g, i) => g ? p.solution[i] : 0));
    setNotes(Array.from({ length: 81 }, () => new Set()));
    setSel(null); setHints(0); setMistakes(0); setSeconds(0); setPaused(false);
    submitted.current = false;
    setMsg('🏹 Each arrow sums its diagonal. Unique solution guaranteed.');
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
  }, [sel, grid, notesMode, paused, solved, puzzle]); // eslint-disable-line
  return (
    <div data-testid="little-killer-board" data-solved={solved ? 1 : 0} data-correct={correct} data-hints={hints} data-score={score} data-clues={puzzle.clues.length}>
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
      <div className="mx-auto mb-2 flex w-full max-w-[560px] flex-wrap justify-center gap-1.5" aria-label="Diagonal clues">
        {puzzle.clues.map((cl, i) => {
          const done = cl.cells.every((c) => grid[c] !== 0);
          const sum = cl.cells.reduce((a, c) => a + grid[c], 0);
          const okClue = done && sum === cl.sum;
          return (
            <button key={i} type="button" onClick={() => setSel(cl.cells[0])}
              aria-label={`Clue ${cl.sum} ${cl.dir} from ${cl.pos} ${cl.at + 1}, ${cl.cells.length} cells`}
              className={`rounded-full px-2.5 py-1 text-xs font-black ${okClue ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' : done ? 'bg-red-100 text-red-600 dark:bg-red-900/50' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'}`}>
              {paused ? '·' : `${cl.sum}${cl.dir}`}
            </button>
          );
        })}
      </div>
      <div className="mx-auto w-full max-w-[540px]">
        <div className="flex">
        <div className="grid flex-1 grid-cols-9 overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200" role="grid" aria-label="Little Killer Sudoku board">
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
                <span className="relative z-20">{paused ? '' : v || (notes[i].size ? <span className="grid grid-cols-3 text-[9px] leading-tight opacity-70">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n}>{notes[i].has(n) ? n : ''}</span>)}</span> : '')}</span>
              </button>
            );
          })}
        </div>
        </div>
      </div>
      <div className="mx-auto mt-4 flex max-w-[500px] flex-wrap justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} type="button" className="btn-secondary !px-4 !py-2 text-base" onClick={() => place(n)}>{n}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => place(0)} aria-label="Erase"><Eraser size={16} /></button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">🏹 Tap a clue chip to jump to its diagonal start · short corner diagonals are tightest · repeats allowed on a diagonal unless a box forbids.</p>
    </div>
  );
}
