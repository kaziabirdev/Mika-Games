import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Five Cells (Nikoli): partition the grid into pentominoes —
// regions of exactly five orthogonally connected cells. A clue
// number counts how many of that cell's four edges are region
// borders (including the outer grid boundary). Puzzles are
// generated from a real pentomino tiling; winning is rule-based,
// so any valid partition satisfying the clues counts.
const COLORS = ['bg-rose-300', 'bg-sky-300', 'bg-emerald-300', 'bg-amber-300', 'bg-violet-300', 'bg-pink-300', 'bg-teal-300', 'bg-orange-300', 'bg-indigo-300', 'bg-lime-300'];
const SIZES = [{ rows: 5, cols: 5, label: '5×5' }, { rows: 6, cols: 5, label: '6×5' }, { rows: 10, cols: 5, label: '10×5' }];

function generate(rows: number, cols: number): number[] {
  const n = rows * cols;
  const grid = Array(n).fill(-1);
  const neigh = (i: number) => {
    const r = Math.floor(i / cols), c = i % cols, out: number[] = [];
    if (r > 0) out.push(i - cols); if (r < rows - 1) out.push(i + cols);
    if (c > 0) out.push(i - 1); if (c < cols - 1) out.push(i + 1);
    return out;
  };
  // all connected 5-sets containing start, via frontier expansion
  function shapes(start: number): number[][] {
    const seen = new Set<string>(); const out: number[][] = [];
    const grow = (cells: number[]) => {
      if (cells.length === 5) { const k = [...cells].sort((a, b) => a - b).join(','); if (!seen.has(k)) { seen.add(k); out.push([...cells]); } return; }
      const frontier = new Set<number>();
      for (const c of cells) for (const nb of neigh(c)) if (grid[nb] === -1 && !cells.includes(nb)) frontier.add(nb);
      for (const f of frontier) grow([...cells, f]);
    };
    grow([start]);
    return out.sort(() => Math.random() - 0.5);
  }
  let nodes = 0;
  function solve(id: number): boolean {
    if (++nodes > 20000) return false;
    const start = grid.indexOf(-1);
    if (start === -1) return true;
    for (const shape of shapes(start)) {
      for (const c of shape) grid[c] = id;
      if (solve(id + 1)) return true;
      for (const c of shape) grid[c] = -1;
      if (nodes > 20000) return false;
    }
    return false;
  }
  if (!solve(0)) { // fallback: horizontal strips of five
    for (let i = 0; i < n; i++) grid[i] = Math.floor(i / 5);
  }
  return grid;
}
function borderCount(part: number[], i: number, rows: number, cols: number): number {
  const r = Math.floor(i / cols), c = i % cols; let k = 0;
  if (r === 0 || part[i - cols] !== part[i]) k++;
  if (r === rows - 1 || part[i + cols] !== part[i]) k++;
  if (c === 0 || part[i - 1] !== part[i]) k++;
  if (c === cols - 1 || part[i + 1] !== part[i]) k++;
  return k;
}
interface Puzzle { solution: number[]; clues: Map<number, number> }
function makePuzzle(rows: number, cols: number): Puzzle {
  const solution = generate(rows, cols);
  const clues = new Map<number, number>();
  for (let i = 0; i < rows * cols; i++) if (Math.random() < 0.42) clues.set(i, borderCount(solution, i, rows, cols));
  return { solution, clues };
}

export default function FiveCells() {
  const [sizeIdx, setSizeIdx] = useState(0);
  const { rows, cols } = SIZES[sizeIdx];
  const regions = (rows * cols) / 5;
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(5, 5));
  const [part, setPart] = useState<number[]>(() => Array(25).fill(-1));
  const [brush, setBrush] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('Divide the grid into pentominoes of 5 connected cells. A clue counts that cell’s border edges (grid edge included).');
  const { best, submit } = useHighScore('five-cells');
  const solvedRef = useRef(false);

  const filled = part.filter((v) => v >= 0).length;
  const correct = part.filter((v, i) => v === puzzle.solution[i]).length;
  const solved = useMemo(() => {
    if (filled !== rows * cols) return false;
    for (let id = 0; id < regions; id++) {
      const cells = part.map((v, i) => (v === id ? i : -1)).filter((i) => i >= 0);
      if (cells.length !== 5) return false;
      const seen = new Set([cells[0]]); const stack = [cells[0]];
      while (stack.length) {
        const cur = stack.pop()!; const r = Math.floor(cur / cols), c = cur % cols;
        for (const nb of [r > 0 ? cur - cols : -1, r < rows - 1 ? cur + cols : -1, c > 0 ? cur - 1 : -1, c < cols - 1 ? cur + 1 : -1])
          if (nb >= 0 && part[nb] === id && !seen.has(nb)) { seen.add(nb); stack.push(nb); }
      }
      if (seen.size !== 5) return false;
    }
    for (const [i, clue] of puzzle.clues) if (borderCount(part, i, rows, cols) !== clue) return false;
    return true;
  }, [part, filled, rows, cols, regions, puzzle]);

  if (solved && !solvedRef.current) {
    solvedRef.current = true;
    const score = Math.max(100, regions * 400 - hints * 100 - seconds);
    submit(score); sfx.win();
    setMsg(`🎉 Solved! Every region is a pentomino and all ${puzzle.clues.size} clues match. Score ${score}.`);
  }

  const newGame = (idx = sizeIdx) => {
    const s = SIZES[idx];
    setSizeIdx(idx); setPuzzle(makePuzzle(s.rows, s.cols));
    setPart(Array(s.rows * s.cols).fill(-1)); setBrush(0); setCursor(0);
    setHints(0); setSeconds(0); setPaused(false); solvedRef.current = false;
    setMsg('New puzzle — paint each pentomino its own colour, five connected cells each.');
    sfx.click();
  };
  const paint = (i: number) => {
    if (paused || solved) return;
    setCursor(i);
    setPart((p) => p.map((v, j) => (j === i ? (v === brush ? -1 : brush) : v)));
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = part.map((v, i) => (v !== puzzle.solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[0];
    setPart((p) => p.map((v, j) => (j === i ? puzzle.solution[i] : v)));
    setBrush(puzzle.solution[i]); setCursor(i); setHints((h) => h + 1);
    setMsg('💡 Hint painted one cell with its region colour (−100 score).');
    sfx.score();
  };
  useKeys((e) => {
    const r = Math.floor(cursor / cols), c = cursor % cols;
    if (e.key === 'ArrowUp') setCursor(Math.max(0, r - 1) * cols + c);
    else if (e.key === 'ArrowDown') setCursor(Math.min(rows - 1, r + 1) * cols + c);
    else if (e.key === 'ArrowLeft') setCursor(r * cols + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setCursor(r * cols + Math.min(cols - 1, c + 1));
    else if (e.key === ' ') { e.preventDefault(); paint(cursor); }
    else if (/^[1-9]$/.test(e.key) && Number(e.key) <= regions) setBrush(Number(e.key) - 1);
    else if (e.key.toLowerCase() === 'h') hint();
  }, [cursor, brush, part, paused, puzzle]); // eslint-disable-line

  const counts = Array.from({ length: regions }, (_, id) => part.filter((v) => v === id).length);
  return (
    <div data-testid="five-cells-board" data-solved={solved ? 1 : 0} data-filled={filled} data-correct={correct}
      data-clues={puzzle.clues.size} data-regions={regions} data-hints={hints}>
      <Hud items={[['Best', best], ['Filled', `${filled}/${rows * cols}`], ['Pentominoes', regions], ['Clues', puzzle.clues.size], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((s, i) => (
          <button key={s.label} type="button" onClick={() => newGame(i)} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{s.label}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" role="status">{paused ? 'Paused.' : msg}</p>
      <div className="mb-3 flex flex-wrap justify-center gap-1.5" aria-label="Region brush">
        {counts.map((n, id) => (
          <button key={id} type="button" onClick={() => setBrush(id)} aria-label={`Brush region ${id + 1}`}
            className={`rounded-lg px-3 py-1.5 text-sm font-black text-neutral-800 ${COLORS[id]} ${brush === id ? 'ring-4 ring-violet-500' : ''} ${n === 5 ? 'opacity-70' : ''}`}>
            {id + 1} · {n}/5
          </button>
        ))}
      </div>
      <div className="mx-auto grid w-full max-w-[420px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }} role="grid" aria-label="Five Cells grid">
        {part.map((v, i) => {
          const clue = puzzle.clues.get(i);
          return (
            <button key={i} type="button" onClick={() => paint(i)}
              aria-label={`Cell ${Math.floor(i / cols) + 1},${(i % cols) + 1}${clue !== undefined ? ` clue ${clue}` : ''}${v >= 0 ? ` region ${v + 1}` : ''}`}
              className={`aspect-square border border-neutral-400/60 text-xl font-black text-neutral-800 ${v >= 0 ? COLORS[v] : 'bg-white dark:bg-neutral-900 dark:text-white'} ${cursor === i ? 'ring-4 ring-inset ring-violet-500' : ''}`}>
              {paused ? '' : clue ?? ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Pick a colour, paint exactly 5 connected cells per pentomino. Clue = number of border edges around that cell, outer boundary included. Click a painted cell again to erase.</p>
    </div>
  );
}
