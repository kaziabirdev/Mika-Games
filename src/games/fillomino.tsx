import { useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Fillomino: divide the grid into polyominoes. A clue number must sit inside
// a region of exactly that many cells, all filled with that number, and two
// regions of the same size may not touch orthogonally. Generated from a real
// partition; any filling that satisfies the rules wins.
interface Puzzle { n: number; clues: (number | null)[]; solution: number[] }
const SIZES = [5, 6, 7];

// Solver-verified partitions (region sizes; adjacent regions always differ).
const TEMPLATES: Record<number, number[][]> = {
  5: [
    [4,3,3,4,4,4,4,3,4,3,4,3,5,4,3,3,3,5,5,3,2,2,5,5,1],
    [4,4,4,4,3,3,5,1,3,3,3,5,5,4,4,3,5,3,4,4,1,5,3,3,1],
    [4,4,3,4,4,4,3,3,2,4,4,5,4,2,4,5,5,4,3,3,5,5,4,4,3],
    [3,4,3,4,4,3,4,3,3,4,3,4,5,1,4,2,4,5,5,2,2,1,5,5,2],
  ],
  6: [
    [4,4,3,3,4,3,4,2,3,4,4,3,4,2,4,1,4,3,3,4,4,4,3,1,3,2,3,1,3,3,3,2,3,3,2,2],
    [4,4,4,3,4,4,3,4,3,3,4,4,3,3,4,4,3,3,4,4,3,4,4,3,4,5,3,3,2,2,4,5,5,5,5,1],
    [4,4,4,3,3,4,4,3,1,3,4,4,2,3,3,4,3,4,2,5,4,4,3,2,5,5,1,4,3,2,1,5,5,2,2,1],
    [4,4,3,3,4,4,4,3,4,3,4,4,4,3,4,4,3,3,2,3,2,4,3,4,2,4,2,3,4,4,4,4,4,3,3,4],
  ],
  7: [
    [4,4,4,4,3,4,4,3,3,3,2,3,5,4,4,4,4,2,3,5,4,4,3,2,4,4,5,5,2,3,2,4,3,5,4,2,3,5,4,3,3,4,5,5,5,5,1,4,4],
    [4,3,3,4,4,4,3,4,4,3,5,4,3,3,4,3,4,5,5,5,5,5,3,4,3,3,3,4,5,3,4,2,5,4,4,5,5,4,2,5,5,4,5,3,3,3,5,5,1],
    [4,4,3,4,4,3,3,4,5,3,3,4,4,3,4,5,5,4,3,3,4,3,3,5,4,4,3,4,3,4,5,4,3,5,4,2,4,1,3,3,5,4,2,4,4,1,5,5,5],
    [3,3,4,3,3,3,4,4,3,4,4,2,2,4,4,4,3,4,3,1,4,3,4,3,5,3,3,4,3,5,3,5,2,2,3,3,5,1,5,5,5,3,5,5,5,2,2,1,3],
  ],
};
function generate(n: number): Puzzle {
  const base = TEMPLATES[n][Math.floor(Math.random() * TEMPLATES[n].length)];
  // random dihedral transform for variety
  const rot = Math.floor(Math.random() * 4), flip = Math.random() < 0.5;
  const solution = Array(n * n).fill(0);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let nx = flip ? n - 1 - x : x, ny = y;
    for (let r = 0; r < rot; r++) { const tx = n - 1 - ny, ty = nx; nx = tx; ny = ty; }
    solution[ny * n + nx] = base[y * n + x];
  }
  // one clue per connected region (sometimes two for size 4-5)
  const clues: (number | null)[] = Array(n * n).fill(null);
  const seen = Array(n * n).fill(false);
  for (let i = 0; i < n * n; i++) {
    if (seen[i]) continue;
    const v = solution[i]; const region: number[] = []; const stack = [i]; seen[i] = true;
    while (stack.length) {
      const cur = stack.pop()!; region.push(cur);
      const x = cur % n, y = Math.floor(cur / n);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
        const j = ny * n + nx;
        if (!seen[j] && solution[j] === v) { seen[j] = true; stack.push(j); }
      }
    }
    const shuffled = [...region].sort(() => Math.random() - 0.5);
    clues[shuffled[0]] = v;
    if (v >= 4 && Math.random() < 0.5) clues[shuffled[1]] = v;
  }
  return { n, clues, solution };
}

function checkWin(n: number, grid: (number | null)[], clues: (number | null)[]): boolean {
  if (grid.some((v) => v === null)) return false;
  const seen = Array(n * n).fill(false);
  for (let i = 0; i < n * n; i++) {
    if (grid[i] !== clues[i] && clues[i] !== null) return false;
    if (seen[i]) continue;
    const v = grid[i]!;
    const stack = [i]; seen[i] = true; let size = 0;
    while (stack.length) {
      const cur = stack.pop()!; size++;
      const x = cur % n, y = Math.floor(cur / n);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
        const j = ny * n + nx;
        if (!seen[j] && grid[j] === v) { seen[j] = true; stack.push(j); }
      }
    }
    if (size !== v) return false;
  }
  return true;
}

const COLORS = ['', 'bg-pink-200 dark:bg-pink-800', 'bg-sky-200 dark:bg-sky-800', 'bg-emerald-200 dark:bg-emerald-800', 'bg-amber-200 dark:bg-amber-800', 'bg-violet-200 dark:bg-violet-800', 'bg-rose-200 dark:bg-rose-800', 'bg-cyan-200 dark:bg-cyan-800'];

export default function Fillomino() {
  const [sizeIdx, setSizeIdx] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(SIZES[1]));
  const [grid, setGrid] = useState<(number | null)[]>(() => puzzle.clues);
  const [tool, setTool] = useState(3);
  const [erase, setErase] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [message, setMessage] = useState('Fill every cell. Each number region must contain exactly that many cells.');
  const { best, submit } = useHighScore('fillomino');
  const n = puzzle.n;
  const filled = grid.filter((v) => v !== null).length;
  const won = useMemo(() => checkWin(n, grid, puzzle.clues), [n, grid, puzzle.clues]);
  const score = solvedCount * 300 + filled * 2 - hints * 25;

  const newGame = (idx = sizeIdx) => {
    const p = generate(SIZES[idx]);
    setPuzzle(p); setGrid(p.clues); setHints(0); setPaused(false);
    setMessage('Fill every cell. Each number region must contain exactly that many cells.');
  };
  const paint = (i: number, value: number | null) => {
    if (paused || won || puzzle.clues[i] !== null) return;
    const next = [...grid]; next[i] = value; setGrid(next); sfx.click();
    if (checkWin(n, next, puzzle.clues)) {
      const total = (solvedCount + 1) * 300 + n * n * 2 - hints * 25;
      setSolvedCount(solvedCount + 1); submit(total); sfx.win();
      setMessage('🎉 Solved! Every region is exactly the right size.');
    }
  };
  const hint = () => {
    if (paused || won) return;
    const wrong = grid.map((v, i) => (puzzle.clues[i] === null && v !== puzzle.solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) { setMessage('Everything filled so far matches a solution — keep going!'); return; }
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    setHints(hints + 1);
    const next = [...grid]; next[i] = puzzle.solution[i]; setGrid(next); sfx.score();
    setMessage(`Hint: that cell is ${puzzle.solution[i]}.`);
    if (checkWin(n, next, puzzle.clues)) { setSolvedCount(solvedCount + 1); sfx.win(); setMessage('🎉 Solved with a hint!'); }
  };
  const check = () => {
    if (won) return;
    // report region problems without revealing the solution
    const seen = Array(n * n).fill(false);
    let bad = 0, incomplete = 0;
    for (let i = 0; i < n * n; i++) {
      if (grid[i] === null || seen[i]) continue;
      const v = grid[i]!; const stack = [i]; seen[i] = true; let size = 0; let touchesEmpty = false;
      while (stack.length) {
        const cur = stack.pop()!; size++;
        const x = cur % n, y = Math.floor(cur / n);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
          const j = ny * n + nx;
          if (grid[j] === null) touchesEmpty = true;
          if (!seen[j] && grid[j] === v) { seen[j] = true; stack.push(j); }
        }
      }
      if (size > v) bad++;
      else if (size < v && !touchesEmpty) bad++;
      else if (size < v) incomplete++;
    }
    setMessage(bad ? `⚠️ ${bad} region${bad > 1 ? 's are' : ' is'} the wrong size and cannot grow correctly.` : incomplete ? `So far so good — ${incomplete} region${incomplete > 1 ? 's' : ''} still need${incomplete > 1 ? '' : 's'} to grow.` : 'All complete regions are correct!');
    sfx.click();
  };
  useKeys((e) => {
    const num = Number(e.key);
    if (num >= 1 && num <= 7) { setTool(num); setErase(false); }
    if (e.key.toLowerCase() === 'e') setErase(true);
  }, []);

  return (
    <div data-testid="fillomino-board" data-filled={filled} data-won={won ? 1 : 0} data-size={n}>
      <Hud items={[['Score', score], ['Best', best], ['Filled', `${filled}/${n * n}`], ['Solved', solvedCount], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((s, i) => (
          <button key={s} type="button" onClick={() => { setSizeIdx(i); newGame(i); }} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{s}×{s}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={check}>Check</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}>💡 Hint</button>
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-semibold dark:bg-violet-900/30" role="status">{paused ? 'Paused.' : message}</p>
      <div className="mx-auto grid w-full max-w-[440px] gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Fillomino grid">
        {grid.map((v, i) => (
          <button key={i} type="button" disabled={puzzle.clues[i] !== null}
            aria-label={`Cell ${i % n + 1},${Math.floor(i / n) + 1}${v ? ` value ${v}` : ' empty'}${puzzle.clues[i] ? ' clue' : ''}`}
            onClick={() => paint(i, erase ? null : tool)}
            onContextMenu={(e) => { e.preventDefault(); paint(i, null); }}
            className={`grid aspect-square place-items-center rounded-lg border text-xl font-black transition ${v ? COLORS[v] : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700'} ${puzzle.clues[i] !== null ? 'border-neutral-800 dark:border-neutral-200' : 'border-neutral-300 dark:border-neutral-700'}`}>
            {v ?? ''}
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="Number tools">
        {[1, 2, 3, 4, 5, 6, 7].map((num) => (
          <button key={num} type="button" onClick={() => { setTool(num); setErase(false); }}
            className={`h-11 w-11 rounded-xl border text-lg font-black ${COLORS[num]} ${!erase && tool === num ? 'ring-4 ring-violet-500' : 'border-neutral-300 dark:border-neutral-700'}`}>{num}</button>
        ))}
        <button type="button" onClick={() => setErase(true)} className={`h-11 rounded-xl border px-3 font-bold ${erase ? 'ring-4 ring-violet-500' : 'border-neutral-300 dark:border-neutral-700'}`}>⌫ Erase</button>
      </div>
      {won && <div className="mt-4 text-center"><button type="button" className="btn-primary" onClick={() => newGame()}>Next puzzle</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Pick a number (or press 1–7), tap cells to fill · right-click erases · same-size regions must not touch</p>
    </div>
  );
}
