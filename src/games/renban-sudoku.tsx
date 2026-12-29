import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Renban Sudoku: classic Sudoku plus purple renban lines. The digits
// on each line are all different and form a set of consecutive digits
// in ANY order (a 4-cell line might be 6-4-7-5). Puzzles are generated
// with a solver-verified unique solution; notes and hints included.
const LINE_COLORS = ['bg-purple-300/70 dark:bg-purple-500/40', 'bg-fuchsia-300/70 dark:bg-fuchsia-500/40', 'bg-violet-300/70 dark:bg-violet-500/40', 'bg-pink-300/70 dark:bg-pink-500/40', 'bg-indigo-300/70 dark:bg-indigo-500/40'];
function fullGrid(): number[][] {
  const base: number[][] = [];
  for (let r = 0; r < 9; r++) { base.push([]); for (let c = 0; c < 9; c++) base[r].push((r * 3 + Math.floor(r / 3) + c) % 9 + 1); }
  const sh = (a: number[]) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const digits = sh([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const rows = sh([0, 1, 2]).flatMap((b) => sh([0, 1, 2]).map((r) => b * 3 + r));
  const cols = sh([0, 1, 2]).flatMap((b) => sh([0, 1, 2]).map((c) => b * 3 + c));
  const g = rows.map((r) => cols.map((c) => digits[base[r][c] - 1]));
  return Math.random() < 0.5 ? g : g[0].map((_, c) => g.map((r) => r[c]));
}
function findLines(sol: number[][]): number[][] {
  const used = new Set<number>(); const lines: number[][] = [];
  for (let tries = 0; tries < 6000 && lines.length < 5; tries++) {
    const len = 4 + Math.floor(Math.random() * 3);
    let r = Math.floor(Math.random() * 9), c = Math.floor(Math.random() * 9);
    const path: [number, number][] = [[r, c]];
    const seen = new Set([r * 9 + c]);
    while (path.length < len) {
      const opts = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dr, dc]) => [r + dr, c + dc] as [number, number])
        .filter(([nr, nc]) => nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && !seen.has(nr * 9 + nc) && !used.has(nr * 9 + nc));
      if (!opts.length) break;
      [r, c] = opts[Math.floor(Math.random() * opts.length)];
      path.push([r, c]); seen.add(r * 9 + c);
    }
    if (path.length < len || path.some(([pr, pc]) => used.has(pr * 9 + pc))) continue;
    const vals = path.map(([pr, pc]) => sol[pr][pc]);
    if (new Set(vals).size !== len) continue;
    if (Math.max(...vals) - Math.min(...vals) !== len - 1) continue;
    path.forEach(([pr, pc]) => used.add(pr * 9 + pc));
    lines.push(path.map(([pr, pc]) => pr * 9 + pc));
  }
  return lines;
}
function countSolutions(grid: number[], lines: number[][], cap = 2): number {
  const g = [...grid]; let count = 0;
  const lineOf = new Map<number, number>();
  lines.forEach((l, i) => l.forEach((cell) => lineOf.set(cell, i)));
  const candidates = (i: number) => {
    const r = Math.floor(i / 9), c = i % 9, used = new Set<number>();
    for (let k = 0; k < 9; k++) { used.add(g[r * 9 + k]); used.add(g[k * 9 + c]); }
    const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) used.add(g[(br + dr) * 9 + bc + dc]);
    let out = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d));
    const li = lineOf.get(i);
    if (li !== undefined) {
      const line = lines[li], vals = line.map((cell) => g[cell]).filter((v) => v);
      out = out.filter((d) => !vals.includes(d) && Math.max(...vals, d) - Math.min(...vals, d) <= line.length - 1);
    }
    return out;
  };
  const bt = () => {
    if (count >= cap) return;
    let best = -1; let bestC: number[] | null = null;
    for (let i = 0; i < 81; i++) if (!g[i]) {
      const cand = candidates(i);
      if (!cand.length) return;
      if (!bestC || cand.length < bestC.length) { best = i; bestC = cand; if (cand.length === 1) break; }
    }
    if (best === -1) { count++; return; }
    for (const d of bestC!) { g[best] = d; bt(); g[best] = 0; if (count >= cap) return; }
  };
  bt();
  return count;
}
interface Puzzle { givens: number[]; solution: number[]; lines: number[][] }
function generate(targetGivens: number): Puzzle {
  let sol = fullGrid(); let lines = findLines(sol);
  while (lines.length < 4) { sol = fullGrid(); lines = findLines(sol); }
  const solution = sol.flat();
  const givens = [...solution];
  const order = [...Array(81).keys()].sort(() => Math.random() - 0.5);
  let count = 81;
  for (const i of order) {
    if (count <= targetGivens) break;
    const keep = givens[i]; givens[i] = 0;
    if (countSolutions(givens, lines) !== 1) givens[i] = keep; else count--;
  }
  return { givens, solution, lines };
}

export default function RenbanSudoku() {
  const [diff, setDiff] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(32));
  const [grid, setGrid] = useState<number[]>(puzzle.givens);
  const [notes, setNotes] = useState<Record<number, number[]>>({});
  const [notesMode, setNotesMode] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('Purple lines hold consecutive digits in any order — no repeats, no gaps.');
  const { best, submit } = useHighScore('renban-sudoku');
  const solvedRef = useRef(false);

  const lineOf = useMemo(() => {
    const m = new Map<number, number>();
    puzzle.lines.forEach((l, i) => l.forEach((cell) => m.set(cell, i)));
    return m;
  }, [puzzle]);
  const correct = grid.filter((v, i) => v === puzzle.solution[i]).length;
  const solved = correct === 81;
  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    for (let i = 0; i < 81; i++) {
      if (!grid[i]) continue;
      const r = Math.floor(i / 9), c = i % 9;
      for (let j = 0; j < 81; j++) {
        if (j === i || grid[j] !== grid[i]) continue;
        const r2 = Math.floor(j / 9), c2 = j % 9;
        if (r === r2 || c === c2 || (Math.floor(r / 3) === Math.floor(r2 / 3) && Math.floor(c / 3) === Math.floor(c2 / 3))) bad.add(i);
      }
    }
    for (const line of puzzle.lines) {
      const vals = line.map((cell) => grid[cell]).filter((v) => v);
      const dup = new Set(vals).size !== vals.length;
      const rangeBad = vals.length > 1 && Math.max(...vals) - Math.min(...vals) > line.length - 1;
      const fullBad = vals.length === line.length && Math.max(...vals) - Math.min(...vals) !== line.length - 1;
      if (dup || rangeBad || fullBad) line.forEach((cell) => { if (grid[cell]) bad.add(cell); });
    }
    return bad;
  }, [grid, puzzle]);

  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  useEffect(() => {
    if (solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, 3000 - seconds * 3 - hints * 150 + diff * 500);
      submit(score); sfx.win();
      setMessage(`🎉 Solved in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}! Score ${score}. Every purple line is a consecutive set.`);
    }
  }, [solved]); // eslint-disable-line

  const newGame = (d = diff) => {
    const p = generate([38, 32, 26][d]);
    setDiff(d); setPuzzle(p); setGrid(p.givens); setNotes({}); setSelected(null);
    setSeconds(0); setHints(0); setPaused(false); solvedRef.current = false;
    setMessage('New puzzle — purple lines hold consecutive digits in any order.');
  };
  const enter = (d: number) => {
    if (selected === null || paused || solved || puzzle.givens[selected]) return;
    if (notesMode && d !== 0) {
      setNotes((n) => {
        const cur = n[selected] ?? [];
        return { ...n, [selected]: cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort() };
      });
      sfx.click();
      return;
    }
    setGrid((g) => g.map((v, i) => (i === selected ? d : v)));
    if (d && d === puzzle.solution[selected]) sfx.eat(); else if (d) sfx.hit();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((v, i) => (v !== puzzle.solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = selected !== null && wrong.includes(selected) ? selected : wrong[0];
    setGrid((g) => g.map((v, j) => (j === i ? puzzle.solution[i] : v)));
    setSelected(i); setHints((h) => h + 1); sfx.score();
    setMessage('💡 Hint filled one cell correctly (−150 score).');
  };
  useKeys((e) => {
    if (selected === null) return;
    const r = Math.floor(selected / 9), c = selected % 9;
    if (e.key === 'ArrowUp') setSelected(Math.max(0, r - 1) * 9 + c);
    else if (e.key === 'ArrowDown') setSelected(Math.min(8, r + 1) * 9 + c);
    else if (e.key === 'ArrowLeft') setSelected(r * 9 + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setSelected(r * 9 + Math.min(8, c + 1));
    else if (/^[1-9]$/.test(e.key)) enter(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') enter(0);
    else if (e.key === 'n' || e.key === 'N') setNotesMode((m) => !m);
  }, [selected, grid, notesMode, paused, puzzle]); // eslint-disable-line

  return (
    <div data-testid="renban-board" data-solved={solved ? 1 : 0} data-correct={correct} data-lines={puzzle.lines.length} data-hints={hints}>
      <Hud items={[['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Lines', puzzle.lines.length], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {['Easy', 'Medium', 'Hard'].map((n, i) => (
          <button key={n} type="button" onClick={() => newGame(i)} className={diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}</button>
        ))}
        <button type="button" onClick={() => setNotesMode((m) => !m)} aria-pressed={notesMode} className={notesMode ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>✏️ Notes {notesMode ? 'ON' : 'off'}</button>
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" role="status">{paused ? 'Paused.' : message}</p>
      <div className="mx-auto grid w-full max-w-[520px] grid-cols-9 overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200" role="grid" aria-label="Renban Sudoku grid">
        {grid.map((v, i) => {
          const r = Math.floor(i / 9), c = i % 9;
          const li = lineOf.get(i);
          const given = puzzle.givens[i] !== 0;
          return (
            <button key={i} type="button" onClick={() => setSelected(i)}
              aria-label={`Row ${r + 1} column ${c + 1}${v ? ` value ${v}` : ' empty'}${li !== undefined ? ' renban line' : ''}`}
              className={`relative aspect-square border-neutral-300 text-[clamp(15px,4.4vw,24px)] font-black dark:border-neutral-700
                ${c % 3 === 2 && c !== 8 ? 'border-r-2 border-r-neutral-700 dark:border-r-neutral-300' : 'border-r'}
                ${r % 3 === 2 && r !== 8 ? 'border-b-2 border-b-neutral-700 dark:border-b-neutral-300' : 'border-b'}
                ${li !== undefined ? LINE_COLORS[li % LINE_COLORS.length] : 'bg-white dark:bg-neutral-900'}
                ${selected === i ? 'ring-4 ring-inset ring-violet-500' : ''}
                ${conflicts.has(i) ? 'text-red-600' : given ? 'text-neutral-900 dark:text-white' : 'text-violet-700 dark:text-violet-300'}`}>
              {paused ? '' : v || (notes[i]?.length ? <span className="grid grid-cols-3 text-[9px] font-bold leading-tight opacity-70">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <span key={d}>{notes[i].includes(d) ? d : ''}</span>)}</span> : '')}
            </button>
          );
        })}
      </div>
      <div className="mx-auto mt-3 flex max-w-[520px] flex-wrap justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <button key={d} type="button" onClick={() => enter(d)} aria-label={`Enter ${d}`} className="btn-secondary !px-4 !py-2.5 text-lg font-black">{d}</button>
        ))}
        <button type="button" onClick={() => enter(0)} aria-label="Erase" className="btn-secondary !px-4 !py-2.5">⌫</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Each purple line = consecutive digits, any order, no repeats (5 cells always contain 5!). Unique solution guaranteed.</p>
    </div>
  );
}
