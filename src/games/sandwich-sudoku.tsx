import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Sandwich Sudoku: outside clues give the sum of digits strictly
// between the 1 and the 9 in that row/column (0 = they touch, 35 = they
// are at opposite ends). Puzzles generated in-browser and verified to
// have a unique solution by the solver below (prototype-checked in Node:
// 20-given puzzles in well under a second).
interface Puzzle { solution: number[]; givens: boolean[]; rowClues: number[]; colClues: number[] }
function makeSolution(): number[] {
  const sh = (a: number[]) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rows = [0, 1, 2].flatMap((b) => sh([0, 1, 2]).map((r) => b * 3 + r));
  const cols = [0, 1, 2].flatMap((b) => sh([0, 1, 2]).map((c) => b * 3 + c));
  const nums = sh([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const g = Array(81).fill(0);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) g[r * 9 + c] = nums[(rows[r] * 3 + Math.floor(rows[r] / 3) + cols[c]) % 9];
  return g;
}
const lineClue = (line: number[]) => {
  const i = line.indexOf(1), j = line.indexOf(9);
  return line.slice(Math.min(i, j) + 1, Math.max(i, j)).reduce((a, b) => a + b, 0);
};
function cluesOf(sol: number[]) {
  const rowClues: number[] = [], colClues: number[] = [];
  for (let r = 0; r < 9; r++) rowClues.push(lineClue(sol.slice(r * 9, r * 9 + 9)));
  for (let c = 0; c < 9; c++) colClues.push(lineClue(Array.from({ length: 9 }, (_, r) => sol[r * 9 + c])));
  return { rowClues, colClues };
}
function countSolutions(givensIn: number[], rowClues: number[], colClues: number[], limit = 2): number {
  const grid = [...givensIn];
  let count = 0;
  const lineOk = (line: number[], clue: number) => {
    const i1 = line.indexOf(1), i9 = line.indexOf(9);
    if (i1 < 0 || i9 < 0) return true;
    const lo = Math.min(i1, i9), hi = Math.max(i1, i9);
    let sum = 0, empty = 0;
    for (let k = lo + 1; k < hi; k++) { if (line[k]) sum += line[k]; else empty++; }
    if (sum > clue) return false;
    if (!empty && sum !== clue) return false;
    const used = new Set(line);
    const avail = [2, 3, 4, 5, 6, 7, 8].filter((d) => !used.has(d));
    if (empty > avail.length) return false;
    const min = avail.slice(0, empty).reduce((a, b) => a + b, 0);
    const max = avail.slice(avail.length - empty).reduce((a, b) => a + b, 0);
    if (sum + min > clue || sum + max < clue) return false;
    let out = 0;
    for (let k = 0; k < 9; k++) if (k < lo || k > hi) out += line[k];
    return out <= 35 - clue;
  };
  const cellOk = (i: number) => {
    const r = Math.floor(i / 9), c = i % 9;
    return lineOk(grid.slice(r * 9, r * 9 + 9), rowClues[r])
      && lineOk(Array.from({ length: 9 }, (_, k) => grid[k * 9 + c]), colClues[c]);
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
      if (cellOk(i)) out.push(d);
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
  for (let attempt = 0; attempt < 40; attempt++) {
    const solution = makeSolution();
    const { rowClues, colClues } = cluesOf(solution);
    const givens = [...solution];
    const order = [...Array(81).keys()].sort(() => Math.random() - 0.5);
    let left = 81;
    for (const i of order) {
      if (left <= targetGivens) break;
      const keep = givens[i];
      givens[i] = 0;
      if (countSolutions(givens, rowClues, colClues) !== 1) givens[i] = keep;
      else left--;
    }
    if (left <= targetGivens + 3) return { solution, givens: givens.map((v) => v !== 0), rowClues, colClues };
  }
  const solution = makeSolution();
  return { solution, givens: Array(81).fill(true), ...cluesOf(solution) };
}
const DIFFS = [{ name: 'Easy', givens: 34 }, { name: 'Medium', givens: 26 }, { name: 'Hard', givens: 20 }];

export default function SandwichSudoku() {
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
  const [msg, setMsg] = useState('🥪 Outside clues sum the digits between 1 and 9!');
  const { best, submit } = useHighScore('sandwich-sudoku');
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
    const checkLine = (cells: number[], clue: number) => {
      const line = cells.map((i) => grid[i]);
      const i1 = line.indexOf(1), i9 = line.indexOf(9);
      if (i1 < 0 || i9 < 0) return;
      const lo = Math.min(i1, i9), hi = Math.max(i1, i9);
      let sum = 0, empty = 0;
      for (let k = lo + 1; k < hi; k++) { if (line[k]) sum += line[k]; else empty++; }
      if (sum > clue || (!empty && sum !== clue)) cells.forEach((i) => bad.add(i));
    };
    for (let r = 0; r < 9; r++) checkLine(Array.from({ length: 9 }, (_, c) => r * 9 + c), puzzle.rowClues[r]);
    for (let c = 0; c < 9; c++) checkLine(Array.from({ length: 9 }, (_, r) => r * 9 + c), puzzle.colClues[c]);
    return bad;
  }, [grid, puzzle]);
  const newGame = (d: number) => {
    const p = makePuzzle(DIFFS[d].givens);
    setPuzzle(p);
    setGrid(p.givens.map((g, i) => g ? p.solution[i] : 0));
    setNotes(Array.from({ length: 81 }, () => new Set()));
    setSel(null); setHints(0); setMistakes(0); setSeconds(0); setPaused(false);
    submitted.current = false;
    setMsg('🥪 Between 1 and 9 sums to the outside clue. Unique solution guaranteed.');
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
    <div data-testid="sandwich-board" data-solved={solved ? 1 : 0} data-correct={correct} data-hints={hints} data-score={score} data-clues={puzzle.rowClues.length + puzzle.colClues.length}>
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
      <div className="mx-auto w-full max-w-[540px]">
        <div className="mb-1 ml-9 grid grid-cols-9 text-center text-sm font-black text-amber-600 dark:text-amber-400" aria-label="Column sandwich clues">
          {puzzle.colClues.map((c, i) => <span key={i}>{paused ? '·' : c}</span>)}
        </div>
        <div className="flex">
          <div className="mr-1 grid w-8 grid-rows-9 items-center text-center text-sm font-black text-amber-600 dark:text-amber-400" aria-label="Row sandwich clues">
            {puzzle.rowClues.map((c, i) => <span key={i}>{paused ? '·' : c}</span>)}
          </div>
        <div className="grid flex-1 grid-cols-9 overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200" role="grid" aria-label="Sandwich Sudoku board">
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
      <p className="mt-2 text-center text-xs opacity-60">🥪 Clue 0 = 1 and 9 touch · clue 35 = 1 and 9 at opposite ends · clue 3 = a single 3 between them · digits outside the sandwich sum to 35 − clue.</p>
    </div>
  );
}
