import { useMemo, useState } from 'react';
import { Eraser, Lightbulb, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// KenKen 4x4: fill 1-4 in every row/column; each outlined cage must make its
// target with the shown operation. Puzzles are generated from a Latin-square
// solution with connected cages; any grid satisfying all rules wins.
interface Cage { cells: number[]; target: number; op: '+' | '×' | '−' | '÷' | '=' }
interface Puzzle { solution: number[]; cages: Cage[]; cageOf: number[] }

function generate(): Puzzle {
  // Random Latin square via row/col/symbol permutations of the cyclic square.
  const perm = (a: number[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const rows = perm([0, 1, 2, 3]), cols = perm([0, 1, 2, 3]), syms = perm([1, 2, 3, 4]);
  const solution = Array.from({ length: 16 }, (_, i) => syms[(rows[Math.floor(i / 4)] + cols[i % 4]) % 4]);
  // Partition into connected cages of size 1-3 by random growth.
  const cageOf = Array(16).fill(-1);
  const cages: Cage[] = [];
  const order = perm(Array.from({ length: 16 }, (_, i) => i));
  for (const start of order) {
    if (cageOf[start] !== -1) continue;
    const size = 1 + Math.floor(Math.random() * 3);
    const cells = [start]; cageOf[start] = cages.length;
    while (cells.length < size) {
      const frontier: number[] = [];
      for (const c of cells) {
        const r = Math.floor(c / 4), col = c % 4;
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nr = r + dr, nc = col + dc;
          if (nr >= 0 && nr < 4 && nc >= 0 && nc < 4 && cageOf[nr * 4 + nc] === -1) frontier.push(nr * 4 + nc);
        }
      }
      if (!frontier.length) break;
      const next = frontier[Math.floor(Math.random() * frontier.length)];
      cells.push(next); cageOf[next] = cages.length;
    }
    const vals = cells.map((c) => solution[c]);
    let op: Cage['op'], target: number;
    if (cells.length === 1) { op = '='; target = vals[0]; }
    else if (cells.length === 2 && Math.random() < 0.45) {
      const [a, b] = vals;
      if (a % b === 0 || b % a === 0) { op = '÷'; target = Math.max(a, b) / Math.min(a, b); }
      else { op = '−'; target = Math.abs(a - b); }
    } else if (Math.random() < 0.4) { op = '×'; target = vals.reduce((x, y) => x * y, 1); }
    else { op = '+'; target = vals.reduce((x, y) => x + y, 0); }
    cages.push({ cells, target, op });
  }
  return { solution, cages, cageOf };
}

function cageOk(cage: Cage, grid: number[]): boolean | null {
  const vals = cage.cells.map((c) => grid[c]);
  if (vals.some((v) => !v)) return null;
  if (cage.op === '=') return vals[0] === cage.target;
  if (cage.op === '+') return vals.reduce((a, b) => a + b, 0) === cage.target;
  if (cage.op === '×') return vals.reduce((a, b) => a * b, 1) === cage.target;
  if (cage.op === '−') return Math.abs(vals[0] - vals[1]) === cage.target;
  return Math.max(...vals) / Math.min(...vals) === cage.target;
}

export default function KenKen() {
  const [puzzle, setPuzzle] = useState<Puzzle>(generate);
  const [grid, setGrid] = useState<number[]>(Array(16).fill(0));
  const [sel, setSel] = useState(0);
  const [moves, setMoves] = useState(0);
  const [hints, setHints] = useState(0);
  const [level, setLevel] = useState(1);
  const { best, submit } = useHighScore('kenken-solved');

  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const v = grid[r * 4 + c]; if (!v) continue;
      for (let k = 0; k < 4; k++) {
        if (k !== c && grid[r * 4 + k] === v) bad.add(r * 4 + c);
        if (k !== r && grid[k * 4 + c] === v) bad.add(r * 4 + c);
      }
    }
    return bad;
  }, [grid]);
  const cageStates = puzzle.cages.map((c) => cageOk(c, grid));
  const won = grid.every((v) => v > 0) && conflicts.size === 0 && cageStates.every((s) => s === true);
  const [countedFor, setCountedFor] = useState(0);
  if (won && countedFor !== level) { setCountedFor(level); submit(best + 1); sfx.win(); }

  const place = (v: number) => {
    if (won) return;
    setGrid((g) => g.map((x, i) => (i === sel ? v : x)));
    setMoves((m) => m + 1);
    sfx.click();
  };
  const hint = () => {
    if (won) return;
    const wrong = grid.findIndex((v, i) => v !== puzzle.solution[i]);
    if (wrong === -1) return;
    setSel(wrong);
    setGrid((g) => g.map((x, i) => (i === wrong ? puzzle.solution[i] : x)));
    setHints((h) => h + 1); setMoves((m) => m + 1); sfx.score();
  };
  const newPuzzle = () => {
    setPuzzle(generate()); setGrid(Array(16).fill(0)); setSel(0); setMoves(0); setHints(0);
    setLevel((l) => l + 1); sfx.click();
  };
  useKeys((e) => {
    const r = Math.floor(sel / 4), c = sel % 4;
    if (e.key >= '1' && e.key <= '4') place(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(0, r - 1) * 4 + c); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(3, r + 1) * 4 + c); }
    else if (e.key === 'ArrowLeft') setSel(r * 4 + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setSel(r * 4 + Math.min(3, c + 1));
  }, [sel, grid, won, puzzle]);

  const border = (i: number, dir: 't' | 'b' | 'l' | 'r') => {
    const r = Math.floor(i / 4), c = i % 4;
    const n = dir === 't' ? (r ? i - 4 : -1) : dir === 'b' ? (r < 3 ? i + 4 : -1) : dir === 'l' ? (c ? i - 1 : -1) : (c < 3 ? i + 1 : -1);
    return n === -1 || puzzle.cageOf[n] !== puzzle.cageOf[i] ? '3px solid currentColor' : '1px solid rgba(128,128,128,.35)';
  };

  return (
    <div>
      <Hud items={[['Puzzle', level], ['Moves', moves], ['Hints', hints], ['Solved', best]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={newPuzzle}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="kenken-message" aria-live="polite">
        {won ? '🎉 Solved! Every row, column and cage checks out.' : 'Fill 1–4 in every row and column. Each bold cage must make its target.'}
      </p>
      <div className="mx-auto grid w-full max-w-[420px] grid-cols-4" data-testid="kenken-board">
        {grid.map((v, i) => {
          const cage = puzzle.cages[puzzle.cageOf[i]];
          const labelCell = Math.min(...cage.cells) === i;
          const state = cageStates[puzzle.cageOf[i]];
          return (
            <button key={i} type="button" data-cell={i} data-value={v}
              aria-label={`Row ${Math.floor(i / 4) + 1} column ${(i % 4) + 1}${v ? `, ${v}` : ', empty'}${labelCell ? `, cage ${cage.target}${cage.op === '=' ? '' : cage.op}` : ''}`}
              onClick={() => setSel(i)}
              className={`relative aspect-square text-3xl font-black transition ${sel === i ? 'bg-violet-200 dark:bg-violet-800' : 'bg-white dark:bg-neutral-900'} ${conflicts.has(i) ? 'text-red-500' : state === false ? 'text-amber-600 dark:text-amber-400' : ''}`}
              style={{ borderTop: border(i, 't'), borderBottom: border(i, 'b'), borderLeft: border(i, 'l'), borderRight: border(i, 'r') }}>
              {labelCell && <span className="absolute left-1 top-0.5 text-[13px] font-bold opacity-70">{cage.target}{cage.op === '=' ? '' : cage.op}</span>}
              {v || ''}
            </button>
          );
        })}
      </div>
      <div className="mx-auto mt-4 flex max-w-[420px] gap-2">
        {[1, 2, 3, 4].map((n) => (
          <button key={n} type="button" className="btn-primary flex-1 !py-3 text-lg" onClick={() => place(n)} aria-label={`Place ${n}`}>{n}</button>
        ))}
        <button type="button" className="btn-secondary flex-1 !py-3" onClick={() => place(0)} aria-label="Erase cell"><Eraser size={18} /></button>
      </div>
      {won && <div className="mt-4 text-center"><button type="button" className="btn-primary" onClick={newPuzzle}>Next puzzle →</button></div>}
    </div>
  );
}
