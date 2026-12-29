import { useMemo, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Mini Sudoku 6x6: rows, columns and 2x3 boxes hold 1-6.
// Puzzles are generated with a solver-verified unique solution.
type Grid = number[];
function shuffled<T>(a: T[]): T[] { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
function valid(g: Grid, i: number, v: number): boolean {
  const r = Math.floor(i / 6), c = i % 6;
  for (let k = 0; k < 6; k++) if (g[r * 6 + k] === v || g[k * 6 + c] === v) return false;
  const br = Math.floor(r / 2) * 2, bc = Math.floor(c / 3) * 3;
  for (let dr = 0; dr < 2; dr++) for (let dc = 0; dc < 3; dc++) if (g[(br + dr) * 6 + bc + dc] === v) return false;
  return true;
}
function solveCount(g: Grid, limit: number): number {
  const i = g.indexOf(0);
  if (i < 0) return 1;
  let n = 0;
  for (let v = 1; v <= 6; v++) if (valid(g, i, v)) {
    g[i] = v; n += solveCount(g, limit); g[i] = 0;
    if (n >= limit) return n;
  }
  return n;
}
function fullGrid(): Grid {
  const g = Array(36).fill(0);
  const fill = (): boolean => {
    const i = g.indexOf(0); if (i < 0) return true;
    for (const v of shuffled([1, 2, 3, 4, 5, 6])) if (valid(g, i, v)) { g[i] = v; if (fill()) return true; g[i] = 0; }
    return false;
  };
  fill(); return g;
}
function makePuzzle(givensTarget: number): { puzzle: Grid; solution: Grid } {
  const solution = fullGrid();
  const puzzle = [...solution];
  let givens = 36;
  for (const i of shuffled([...Array(36).keys()])) {
    if (givens <= givensTarget) break;
    const keep = puzzle[i]; puzzle[i] = 0;
    if (solveCount([...puzzle], 2) !== 1) puzzle[i] = keep;
    else givens--;
  }
  return { puzzle, solution };
}
const LEVELS = [{ name: 'Easy', givens: 18 }, { name: 'Medium', givens: 13 }, { name: 'Hard', givens: 9 }];
export default function MiniSudoku() {
  const [level, setLevel] = useState(1);
  const [seed, setSeed] = useState(0);
  const { puzzle, solution } = useMemo(() => makePuzzle(LEVELS[level].givens), [level, seed]); // eslint-disable-line
  const [cells, setCells] = useState<Grid>(puzzle);
  const [notes, setNotes] = useState<Record<number, number[]>>({});
  const [sel, setSel] = useState(-1);
  const [noteMode, setNoteMode] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [startedAt] = useState(Date.now());
  const { best, submit } = useHighScore('mini-sudoku');
  const filled = cells.filter(Boolean).length;
  const conflicts = cells.filter((v, i) => v && v !== solution[i]).length;
  const won = filled === 36 && conflicts === 0;
  const newGame = (lv = level) => {
    setLevel(lv); setSeed((x) => x + 1);
    // cells reset in effect below via key change trick
    setMistakes(0); setHints(0); setSel(-1); setNotes({}); setPaused(false);
    setTimeout(() => setCells(makePuzzleCache.current), 0);
  };
  const makePuzzleCache = useMemo(() => ({ current: puzzle }), [puzzle]);
  // keep cells in sync when puzzle changes
  const [lastPuzzle, setLastPuzzle] = useState(puzzle);
  if (puzzle !== lastPuzzle) { setLastPuzzle(puzzle); setCells(puzzle); }
  const place = (v: number) => {
    if (sel < 0 || puzzle[sel] || paused || won) return;
    if (noteMode && v !== 0) {
      setNotes((n) => {
        const cur = n[sel] || [];
        return { ...n, [sel]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v].sort() };
      });
      return;
    }
    const next = [...cells]; next[sel] = v; setCells(next);
    if (v && v !== solution[sel]) { setMistakes((m) => m + 1); sfx.hit(); } else if (v) sfx.click();
    if (next.every((x, i) => x === solution[i])) {
      const secs = Math.round((Date.now() - startedAt) / 1000);
      submit(Math.max(100, 1200 + level * 500 - mistakes * 60 - hints * 80 - secs));
      sfx.win();
    }
  };
  const hint = () => {
    const empties = cells.map((v, i) => (v !== solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!empties.length || paused) return;
    const i = sel >= 0 && cells[sel] !== solution[sel] && !puzzle[sel] ? sel : empties[0];
    const next = [...cells]; next[i] = solution[i]; setCells(next); setSel(i); setHints((h) => h + 1); sfx.score();
    if (next.every((x, j) => x === solution[j])) { submit(Math.max(100, 1000 + level * 400 - hints * 80)); sfx.win(); }
  };
  return (
    <div data-testid="mini-sudoku-board" data-won={won ? 1 : 0} data-filled={filled} data-conflicts={conflicts} data-mistakes={mistakes}>
      <Hud items={[['Filled', `${filled}/36`], ['Mistakes', mistakes], ['Hints', hints], ['Best', best]]}>
        {LEVELS.map((l, i) => (
          <button key={l.name} type="button" className={level === i ? 'btn-primary' : 'btn-secondary'} onClick={() => newGame(i)}>{l.name}</button>
        ))}
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame()}><RotateCcw size={15} /> New</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">
        {won ? `🎉 Solved! ${LEVELS[level].name} mini sudoku complete with ${mistakes} mistakes.` : paused ? 'Paused.' : 'Rows, columns and 2×3 boxes must each hold 1–6. Tap a cell, then a number.'}
      </p>
      <div className="mx-auto grid w-full max-w-[440px] grid-cols-6 overflow-hidden rounded-2xl border-4 border-neutral-800 shadow dark:border-neutral-200">
        {cells.map((v, i) => {
          const r = Math.floor(i / 6), c = i % 6;
          const given = puzzle[i] !== 0;
          const wrong = v !== 0 && v !== solution[i];
          return (
            <button key={i} type="button" data-cell={i} disabled={paused}
              aria-label={`Row ${r + 1} column ${c + 1} ${v || 'empty'}`}
              onClick={() => setSel(i)}
              className={`relative aspect-square text-2xl font-bold sm:text-3xl
                ${sel === i ? 'bg-cyan-200 dark:bg-cyan-800' : given ? 'bg-neutral-100 dark:bg-neutral-800' : 'bg-white dark:bg-neutral-900'}
                ${wrong ? 'text-red-600' : given ? '' : 'text-cyan-700 dark:text-cyan-300'}
                ${c % 3 === 2 && c < 5 ? 'border-r-4 border-r-neutral-800 dark:border-r-neutral-200' : 'border-r border-r-neutral-300 dark:border-r-neutral-700'}
                ${r % 2 === 1 && r < 5 ? 'border-b-4 border-b-neutral-800 dark:border-b-neutral-200' : 'border-b border-b-neutral-300 dark:border-b-neutral-700'}`}>
              {paused ? '' : v || (
                <span className="grid grid-cols-3 text-[10px] font-medium leading-tight opacity-70">
                  {[1, 2, 3, 4, 5, 6].map((n) => <span key={n}>{(notes[i] || []).includes(n) ? n : ''}</span>)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mx-auto mt-3 grid max-w-[440px] grid-cols-8 gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((v) => (
          <button key={v} type="button" className="btn-secondary min-w-0 !px-0 !py-3.5 text-lg font-bold" onClick={() => place(v)}>{v}</button>
        ))}
        <button type="button" className="btn-secondary min-w-0 !px-0" aria-label="Erase" onClick={() => place(0)}><Eraser size={17} className="mx-auto" /></button>
        <button type="button" className={noteMode ? 'btn-primary min-w-0 !px-0 text-xs' : 'btn-secondary min-w-0 !px-0 text-xs'} onClick={() => setNoteMode(!noteMode)}>✏️ Notes</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Every puzzle has exactly one solution. Notes mode pencils candidates.</p>
    </div>
  );
}
