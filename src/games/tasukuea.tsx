import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Tasukuea (Nikoli): shade cells black so every black section is a
// solid square (1x1, 2x2, 3x3...). Squares may touch at corners but
// never along an edge. A numbered white cell adds the total areas
// of the distinct black squares touching its edges (a 2x2 counts 4);
// '?' touches at least one square. Clue cells stay white, and all
// white cells must form one connected area. Puzzles are generated
// from planted squares; winning is rule-based.
const SIZES = [6, 8, 10];
interface Puzzle { solution: number[]; clues: Map<number, number>; squares: number }
const neigh = (i: number, n: number) => {
  const r = Math.floor(i / n), c = i % n, out: number[] = [];
  if (r > 0) out.push(i - n); if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1); if (c < n - 1) out.push(i + 1);
  return out;
};
function whiteConnected(grid: number[], n: number): boolean {
  const whites = grid.map((v, i) => (v === 1 ? -1 : i)).filter((i) => i >= 0);
  if (!whites.length) return false;
  const seen = new Set([whites[0]]); const stack = [whites[0]];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const nb of neigh(cur, n)) if (grid[nb] !== 1 && !seen.has(nb)) { seen.add(nb); stack.push(nb); }
  }
  return seen.size === whites.length;
}
function makePuzzle(n: number): Puzzle {
  for (let attempt = 0; attempt < 400; attempt++) {
    const grid = Array(n * n).fill(0);
    const squares: { cells: number[]; area: number }[] = [];
    const target = Math.floor(n * n * 0.24);
    let shaded = 0;
    for (let tries = 0; tries < 300 && shaded < target; tries++) {
      const size = Math.random() < (n >= 10 ? 0.22 : 0.3) ? 2 : 1;
      const r = Math.floor(Math.random() * (n - size + 1));
      const c = Math.floor(Math.random() * (n - size + 1));
      const cells: number[] = [];
      for (let dr = 0; dr < size; dr++) for (let dc = 0; dc < size; dc++) cells.push((r + dr) * n + c + dc);
      // no edge contact with an existing square (corners allowed)
      const touches = cells.some((i) => grid[i] === 1 || neigh(i, n).some((nb) => grid[nb] === 1 && !cells.includes(nb)));
      if (touches) continue;
      cells.forEach((i) => { grid[i] = 1; });
      if (!whiteConnected(grid, n)) { cells.forEach((i) => { grid[i] = 0; }); continue; }
      squares.push({ cells, area: size * size });
      shaded += size * size;
    }
    if (shaded < target * 0.7 || squares.length < 4) continue;
    // clues: cover every square at least once, then add a few extra
    const clueValue = (i: number) => {
      const touched = squares.filter((sq) => sq.cells.some((cell) => neigh(i, n).includes(cell)));
      return touched.reduce((a, sq) => a + sq.area, 0);
    };
    const candidates = grid.map((v, i) => (v === 0 && clueValue(i) > 0 ? i : -1)).filter((i) => i >= 0);
    const clues = new Map<number, number>();
    const uncovered = new Set(squares.map((_, i) => i));
    const shuffled = [...candidates].sort(() => Math.random() - 0.5);
    for (const i of shuffled) {
      const touchedIdx = squares.map((sq, si) => (sq.cells.some((cell) => neigh(i, n).includes(cell)) ? si : -1)).filter((x) => x >= 0);
      if (touchedIdx.some((si) => uncovered.has(si))) {
        clues.set(i, Math.random() < 0.18 ? -1 : clueValue(i));
        touchedIdx.forEach((si) => uncovered.delete(si));
      }
      if (!uncovered.size && clues.size >= Math.floor(n * 0.9)) break;
    }
    if (uncovered.size) continue;
    return { solution: grid, clues, squares: squares.length };
  }
  // deterministic fallback: four single squares
  const grid = Array(n * n).fill(0);
  const spots = [n + 1, n + n - 2, (n - 2) * n + 1, (n - 2) * n + n - 2];
  spots.forEach((i) => { grid[i] = 1; });
  const clues = new Map<number, number>(spots.map((i) => [i + 1, 1]));
  return { solution: grid, clues, squares: 4 };
}
function validate(part: number[], clues: Map<number, number>, n: number): boolean {
  if (part.some((v) => v < 0)) return false;
  // black components must be solid squares
  const seen = new Set<number>();
  const compOf = new Map<number, number>();
  const areas: number[] = [];
  for (let i = 0; i < n * n; i++) {
    if (part[i] !== 1 || seen.has(i)) continue;
    const comp: number[] = []; const stack = [i]; seen.add(i);
    while (stack.length) {
      const cur = stack.pop()!; comp.push(cur);
      for (const nb of neigh(cur, n)) if (part[nb] === 1 && !seen.has(nb)) { seen.add(nb); stack.push(nb); }
    }
    const rows = comp.map((x) => Math.floor(x / n)), cols = comp.map((x) => x % n);
    const h = Math.max(...rows) - Math.min(...rows) + 1;
    const w = Math.max(...cols) - Math.min(...cols) + 1;
    if (h !== w || comp.length !== h * w) return false;
    const id = areas.length; areas.push(comp.length);
    comp.forEach((x) => compOf.set(x, id));
  }
  if (!areas.length) return false;
  for (const [i, clue] of clues) {
    if (part[i] === 1) return false;
    const touched = new Set(neigh(i, n).filter((nb) => part[nb] === 1).map((nb) => compOf.get(nb)!));
    const total = [...touched].reduce((a, id) => a + areas[id], 0);
    if (clue === -1 ? total === 0 : total !== clue) return false;
  }
  return whiteConnected(part, n);
}

export default function Tasukuea() {
  const [sizeIdx, setSizeIdx] = useState(0);
  const n = SIZES[sizeIdx];
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(6));
  const [part, setPart] = useState<number[]>(() => Array(36).fill(-1));
  const [cursor, setCursor] = useState(0);
  const [hints, setHints] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('Shade black squares — a clue adds the areas of the squares touching it. Click cycles: black → white → clear.');
  const { best, submit } = useHighScore('tasukuea');
  const solvedRef = useRef(false);

  useEffect(() => {
    if (paused) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused]);

  const filled = part.filter((v) => v >= 0).length + puzzle.clues.size;
  const correct = part.filter((v, i) => puzzle.clues.has(i) || v === puzzle.solution[i]).length;
  const solved = useMemo(() => {
    const full = part.map((v, i) => (puzzle.clues.has(i) ? 0 : v));
    return validate(full, puzzle.clues, n);
  }, [part, puzzle, n]);

  if (solved && !solvedRef.current) {
    solvedRef.current = true;
    const score = Math.max(100, n * n * 30 - hints * 100 - seconds);
    submit(score); sfx.win();
    setMsg(`🎉 Solved! Every black section is a square, all ${puzzle.clues.size} clues match and the white cells connect. Score ${score}.`);
  }

  const newGame = (idx = sizeIdx) => {
    const size = SIZES[idx];
    setSizeIdx(idx); setPuzzle(makePuzzle(size));
    setPart(Array(size * size).fill(-1)); setCursor(0);
    setHints(0); setSeconds(0); setPaused(false); solvedRef.current = false;
    setMsg('New puzzle — shade solid black squares; squares may touch at corners, never along an edge.');
    sfx.click();
  };
  const paint = (i: number) => {
    if (paused || solved || puzzle.clues.has(i)) { setCursor(i); return; }
    setCursor(i);
    setPart((p) => p.map((v, j) => (j === i ? (v === -1 ? 1 : v === 1 ? 0 : -1) : v)));
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = part.map((v, i) => (!puzzle.clues.has(i) && v !== puzzle.solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[0];
    setPart((p) => p.map((v, j) => (j === i ? puzzle.solution[i] : v)));
    setCursor(i); setHints((h) => h + 1);
    setMsg('💡 Hint set one cell to its solution state (−100 score).');
    sfx.score();
  };
  useKeys((e) => {
    const r = Math.floor(cursor / n), c = cursor % n;
    if (e.key === 'ArrowUp') setCursor(Math.max(0, r - 1) * n + c);
    else if (e.key === 'ArrowDown') setCursor(Math.min(n - 1, r + 1) * n + c);
    else if (e.key === 'ArrowLeft') setCursor(r * n + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setCursor(r * n + Math.min(n - 1, c + 1));
    else if (e.key === ' ') { e.preventDefault(); paint(cursor); }
    else if (e.key.toLowerCase() === 'h') hint();
    else if (e.key.toLowerCase() === 'p') setPaused((p) => !p);
  }, [cursor, part, paused, puzzle, n]); // eslint-disable-line

  return (
    <div data-testid="tasukuea-board" data-solved={solved ? 1 : 0} data-filled={filled} data-correct={correct}
      data-clues={puzzle.clues.size} data-squares={puzzle.squares} data-hints={hints}>
      <Hud items={[['Best', best], ['Decided', `${filled}/${n * n}`], ['Squares', puzzle.squares], ['Clues', puzzle.clues.size], ['Hints', hints], ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((s, i) => (
          <button key={s} type="button" onClick={() => newGame(i)} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{s}×{s}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" role="status">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[440px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Tasukuea grid">
        {part.map((v, i) => {
          const clue = puzzle.clues.get(i);
          const isClue = clue !== undefined;
          return (
            <button key={i} type="button" onClick={() => paint(i)}
              aria-label={`Cell ${Math.floor(i / n) + 1},${(i % n) + 1}${isClue ? ` clue ${clue === -1 ? 'question' : clue}` : v === 1 ? ' black' : v === 0 ? ' white' : ''}`}
              className={`aspect-square border border-neutral-400/60 text-lg font-black ${isClue ? 'bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-50' : v === 1 ? 'bg-neutral-900 text-white' : v === 0 ? 'bg-white text-neutral-300 dark:bg-neutral-800' : 'bg-neutral-100 dark:bg-neutral-900'} ${cursor === i ? 'ring-4 ring-inset ring-teal-500' : ''}`}>
              {paused ? '' : isClue ? (clue === -1 ? '?' : clue) : v === 0 ? '·' : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Click cycles black → white (·) → clear. Every black section must be a solid square; a clue totals the areas of touching squares (2×2 = 4); ? touches at least one. All white cells must connect.</p>
    </div>
  );
}
