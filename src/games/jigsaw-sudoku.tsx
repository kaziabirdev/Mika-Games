import { useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Jigsaw Sudoku: the 3x3 boxes are replaced by nine irregular regions.
// Rows, columns and every wiggly region must hold 1-9 exactly once.
// Base puzzle solver-verified unique at all three difficulties; new
// games apply digit permutations and board symmetries.
const REGIONS = [0, 0, 1, 1, 1, 2, 2, 2, 2, 0, 0, 0, 0, 1, 1, 1, 2, 2, 0, 0, 3, 1, 1, 4, 2, 2, 5, 0, 3, 4, 1, 4, 5, 2, 5, 5, 3, 3, 3, 3, 4, 4, 4, 5, 5, 3, 3, 6, 4, 4, 7, 5, 5, 8, 3, 6, 7, 4, 7, 8, 5, 8, 8, 6, 6, 6, 6, 7, 7, 7, 8, 8, 6, 6, 6, 7, 7, 7, 8, 8, 8];
const SOLUTION = [8, 7, 2, 5, 9, 3, 1, 4, 6, 6, 5, 1, 3, 7, 4, 8, 9, 2, 9, 2, 5, 6, 3, 1, 7, 8, 4, 4, 3, 9, 1, 2, 8, 5, 6, 7, 2, 4, 8, 9, 6, 7, 3, 1, 5, 1, 6, 7, 4, 5, 2, 9, 3, 8, 7, 9, 3, 8, 4, 6, 2, 5, 1, 3, 1, 4, 2, 8, 5, 6, 7, 9, 5, 8, 6, 7, 1, 9, 4, 2, 3];
const GIVENS: Record<number, number[]> = {
  0: [8, 7, 2, 5, 9, 3, 0, 0, 0, 0, 5, 1, 3, 0, 4, 8, 0, 0, 9, 0, 5, 0, 0, 1, 7, 0, 0, 0, 3, 9, 0, 2, 0, 5, 0, 0, 0, 4, 8, 9, 0, 7, 0, 0, 0, 0, 0, 7, 4, 0, 2, 0, 3, 8, 0, 0, 0, 8, 4, 6, 2, 5, 1, 0, 0, 4, 2, 8, 0, 6, 0, 9, 0, 8, 0, 7, 1, 9, 0, 2, 3],
  1: [0, 0, 2, 5, 0, 0, 1, 4, 0, 0, 5, 1, 3, 0, 0, 8, 9, 2, 0, 0, 5, 6, 3, 1, 0, 0, 4, 0, 0, 9, 0, 2, 0, 5, 6, 0, 2, 4, 0, 9, 6, 0, 0, 0, 5, 0, 6, 0, 0, 5, 0, 0, 0, 0, 7, 9, 0, 8, 0, 0, 2, 0, 0, 3, 1, 0, 0, 0, 0, 0, 7, 0, 0, 0, 6, 0, 0, 0, 4, 0, 0],
  2: [0, 0, 0, 5, 0, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 6, 0, 1, 0, 0, 0, 4, 0, 9, 0, 2, 0, 5, 0, 7, 2, 0, 8, 9, 0, 7, 0, 1, 0, 0, 0, 7, 0, 0, 0, 0, 3, 0, 0, 9, 3, 8, 4, 0, 0, 5, 0, 0, 1, 4, 0, 8, 5, 0, 0, 0, 5, 8, 6, 0, 1, 0, 0, 0, 0],
};
const COLORS = ['bg-rose-100 dark:bg-rose-900/50', 'bg-amber-100 dark:bg-amber-900/50', 'bg-lime-100 dark:bg-lime-900/50', 'bg-teal-100 dark:bg-teal-900/50', 'bg-sky-100 dark:bg-sky-900/50', 'bg-violet-100 dark:bg-violet-900/50', 'bg-pink-100 dark:bg-pink-900/50', 'bg-orange-100 dark:bg-orange-900/50', 'bg-emerald-100 dark:bg-emerald-900/50'];

interface Puzzle { regions: number[]; givens: number[]; solution: number[] }
function makePuzzle(diff: number): Puzzle {
  // random symmetry (rotate/reflect) + digit permutation
  const transforms: ((r: number, c: number) => [number, number])[] = [
    (r, c) => [r, c], (r, c) => [c, 8 - r], (r, c) => [8 - r, 8 - c], (r, c) => [8 - c, r],
    (r, c) => [r, 8 - c], (r, c) => [8 - r, c], (r, c) => [c, r], (r, c) => [8 - c, 8 - r],
  ];
  const t = transforms[Math.floor(Math.random() * transforms.length)];
  const perm = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = 8; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const regions = Array(81).fill(0), givens = Array(81).fill(0), solution = Array(81).fill(0);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    const [nr, nc] = t(r, c); const i = r * 9 + c, j = nr * 9 + nc;
    regions[j] = REGIONS[i];
    givens[j] = GIVENS[diff][i] ? perm[GIVENS[diff][i] - 1] : 0;
    solution[j] = perm[SOLUTION[i] - 1];
  }
  return { regions, givens, solution };
}

export default function JigsawSudoku() {
  const [diff, setDiff] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(0));
  const [grid, setGrid] = useState<number[]>(() => [...puzzle.givens]);
  const [notes, setNotes] = useState<Set<number>[]>(() => Array.from({ length: 81 }, () => new Set()));
  const [noteMode, setNoteMode] = useState(false);
  const [selected, setSelected] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const { best, submit } = useHighScore('jigsaw-sudoku');
  const correct = grid.filter((v, i) => v === puzzle.solution[i]).length;
  const solved = correct === 81;
  const score = Math.max(0, correct * 10 - hints * 30 - mistakes * 15 + (solved ? 500 + diff * 250 : 0));

  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    for (let i = 0; i < 81; i++) {
      if (!grid[i]) continue;
      const r = Math.floor(i / 9), c = i % 9;
      for (let j = 0; j < 81; j++) {
        if (i === j || grid[j] !== grid[i]) continue;
        const r2 = Math.floor(j / 9), c2 = j % 9;
        if (r === r2 || c === c2 || puzzle.regions[i] === puzzle.regions[j]) bad.add(i);
      }
    }
    return bad;
  }, [grid, puzzle]);

  const newGame = (d: number) => {
    const p = makePuzzle(d);
    setDiff(d); setPuzzle(p); setGrid([...p.givens]);
    setNotes(Array.from({ length: 81 }, () => new Set()));
    setHints(0); setMistakes(0); setPaused(false); setSelected(p.givens.findIndex((v) => !v));
  };
  const enter = (digit: number) => {
    if (paused || solved || puzzle.givens[selected]) return;
    if (noteMode && digit) {
      setNotes((ns) => ns.map((s, i) => {
        if (i !== selected) return s;
        const next = new Set(s);
        if (next.has(digit)) next.delete(digit); else next.add(digit);
        return next;
      }));
      sfx.click(); return;
    }
    if (digit && digit !== puzzle.solution[selected] && grid[selected] !== digit) setMistakes((m) => m + 1);
    const next = grid.map((v, i) => (i === selected ? digit : v));
    setGrid(next);
    if (digit === puzzle.solution[selected]) sfx.score(); else sfx.click();
    if (next.every((v, i) => v === puzzle.solution[i])) { submit(score + 500); sfx.win(); }
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((v, i) => ({ v, i })).filter(({ v, i }) => v !== puzzle.solution[i]);
    if (!wrong.length) return;
    const pick = wrong[Math.floor(Math.random() * wrong.length)].i;
    setGrid((g) => g.map((v, i) => (i === pick ? puzzle.solution[pick] : v)));
    setSelected(pick); setHints((h) => h + 1); sfx.score();
  };
  useKeys((e) => {
    const r = Math.floor(selected / 9), c = selected % 9;
    if (e.key === 'ArrowUp') setSelected(Math.max(0, r - 1) * 9 + c);
    else if (e.key === 'ArrowDown') setSelected(Math.min(8, r + 1) * 9 + c);
    else if (e.key === 'ArrowLeft') setSelected(r * 9 + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setSelected(r * 9 + Math.min(8, c + 1));
    else if (/^[1-9]$/.test(e.key)) enter(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') enter(0);
    else if (e.key.toLowerCase() === 'n') setNoteMode((m) => !m);
  }, [selected, grid, puzzle, paused, noteMode, solved]);

  return (
    <div data-testid="jigsaw-board" data-solved={solved ? 1 : 0} data-correct={correct} data-hints={hints} data-diff={diff}>
      <Hud items={[['Score', score], ['Best', best], ['Correct', `${correct}/81`], ['Mistakes', mistakes], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(diff)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {['Easy', 'Medium', 'Hard'].map((name, d) => (
          <button key={name} type="button" onClick={() => newGame(d)} className={diff === d ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{name}</button>
        ))}
        <button type="button" onClick={() => setNoteMode((m) => !m)} className={noteMode ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>✏️ Notes {noteMode ? 'on' : 'off'}</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}>💡 Hint</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-fuchsia-50 px-4 py-2 text-sm font-medium dark:bg-fuchsia-950/40" aria-live="polite">
        {paused ? 'Paused.' : solved ? '🎉 Solved! Every row, column and jigsaw region holds 1–9.' : 'No 3×3 boxes here — each coloured jigsaw region must hold 1–9 exactly once.'}
      </p>
      <div className="mx-auto grid w-full max-w-[500px] grid-cols-9 gap-[3px] rounded-2xl bg-neutral-800 p-[6px] dark:bg-neutral-200" role="grid" aria-label="Jigsaw Sudoku board">
        {grid.map((v, i) => {
          const given = puzzle.givens[i] !== 0;
          return (
            <button key={i} type="button" data-cell={i} onClick={() => setSelected(i)}
              aria-label={`Row ${Math.floor(i / 9) + 1} column ${(i % 9) + 1}${v ? ` value ${v}` : ' empty'} region ${puzzle.regions[i] + 1}`}
              className={`relative aspect-square rounded-[4px] text-lg font-bold ${COLORS[puzzle.regions[i]]} ${given ? 'text-neutral-900 dark:text-white' : 'text-violet-700 dark:text-violet-300'} ${conflicts.has(i) ? '!bg-red-300 text-red-800' : ''} ${selected === i ? 'ring-[3px] ring-violet-600' : ''}`}>
              {v || (notes[i].size ? <span className="grid grid-cols-3 text-[8px] leading-tight opacity-70">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <span key={d}>{notes[i].has(d) ? d : ''}</span>)}</span> : '')}
            </button>
          );
        })}
      </div>
      <div className="mx-auto mt-3 grid max-w-[500px] grid-cols-10 gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => (
          <button key={d} type="button" className="btn-secondary !px-0 !py-2.5 text-base font-bold" onClick={() => enter(d)}>{d || '⌫'}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows move · 1–9 type · N toggles notes · red = conflict in row, column or region.</p>
    </div>
  );
}
