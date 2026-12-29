import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Battleship Puzzle (Bimaru): place the fleet so row/column counts
// match the clues. Ships are straight, never touch — not even
// diagonally. Tap cycles ship -> water -> empty. Hints reveal cells.
const N = 8;
const FLEET = [4, 3, 3, 2, 2, 1, 1, 1];
interface Puzzle { sol: boolean[]; rows: number[]; cols: number[]; given: (0 | 1 | 2)[] }
function generate(): Puzzle {
  for (let attempt = 0; attempt < 200; attempt++) {
    const sol = Array(N * N).fill(false);
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let t = 0; t < 300 && !placed; t++) {
        const horiz = Math.random() < 0.5;
        const r = Math.floor(Math.random() * (horiz ? N : N - len + 1));
        const c = Math.floor(Math.random() * (horiz ? N - len + 1 : N));
        const cells = Array.from({ length: len }, (_, k) => (r + (horiz ? 0 : k)) * N + c + (horiz ? k : 0));
        const clear = cells.every((i) => !sol[i]) && cells.every((i) => {
          const rr = Math.floor(i / N), cc = i % N;
          for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            const r2 = rr + dr, c2 = cc + dc;
            if (r2 >= 0 && r2 < N && c2 >= 0 && c2 < N && sol[r2 * N + c2] && !cells.includes(r2 * N + c2)) return false;
          }
          return true;
        });
        if (clear) { cells.forEach((i) => { sol[i] = true; }); placed = true; }
      }
      if (!placed) { ok = false; break; }
    }
    if (!ok) continue;
    const rows = Array.from({ length: N }, (_, r) => sol.slice(r * N, r * N + N).filter(Boolean).length);
    const cols = Array.from({ length: N }, (_, c) => sol.filter((_, i) => i % N === c && sol[i]).length);
    // givens: a few ship segments (with shape hints) and waters
    const given: (0 | 1 | 2)[] = Array(N * N).fill(0);
    const shipCells = sol.map((v, i) => (v ? i : -1)).filter((i) => i >= 0).sort(() => Math.random() - 0.5);
    shipCells.slice(0, 5).forEach((i) => { given[i] = 1; });
    const water = sol.map((v, i) => (!v ? i : -1)).filter((i) => i >= 0).sort(() => Math.random() - 0.5);
    water.slice(0, 6).forEach((i) => { given[i] = 2; });
    return { sol, rows, cols, given };
  }
  throw new Error('generation failed');
}
function validate(grid: (0 | 1 | 2)[], rows: number[], cols: number[]): boolean {
  for (let r = 0; r < N; r++) if (grid.slice(r * N, r * N + N).filter((v) => v === 1).length !== rows[r]) return false;
  for (let c = 0; c < N; c++) if (grid.filter((v, i) => i % N === c && v === 1).length !== cols[c]) return false;
  const seen = new Set<number>(); const sizes: number[] = [];
  for (let i = 0; i < N * N; i++) {
    if (grid[i] !== 1 || seen.has(i)) continue;
    const comp: number[] = []; const stack = [i]; seen.add(i);
    while (stack.length) {
      const cur = stack.pop()!; comp.push(cur);
      const r = Math.floor(cur / N), c = cur % N;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const r2 = r + dr, c2 = c + dc, j = r2 * N + c2;
        if (r2 >= 0 && r2 < N && c2 >= 0 && c2 < N && grid[j] === 1 && !seen.has(j)) { seen.add(j); stack.push(j); }
      }
    }
    const rs = new Set(comp.map((x) => Math.floor(x / N))), cs = new Set(comp.map((x) => x % N));
    if (rs.size > 1 && cs.size > 1) return false; // bent ship
    sizes.push(comp.length);
  }
  if (sizes.sort((a, b) => b - a).join() !== [...FLEET].sort((a, b) => b - a).join()) return false;
  for (let i = 0; i < N * N; i++) if (grid[i] === 1) {
    const r = Math.floor(i / N), c = i % N;
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const r2 = r + dr, c2 = c + dc;
      if (r2 >= 0 && r2 < N && c2 >= 0 && c2 < N && grid[r2 * N + c2] === 1) return false;
    }
  }
  return true;
}

export default function BattleshipPuzzle() {
  const [puzzle, setPuzzle] = useState<Puzzle>(generate);
  const [grid, setGrid] = useState<(0 | 1 | 2)[]>(puzzle.given);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [msg, setMsg] = useState('Place the fleet: 4 · 3 · 3 · 2 · 2 · 1 · 1 · 1. Numbers count ship segments in each row and column. Ships never touch, even diagonally!');
  const { best, submit } = useHighScore('battleship-puzzle');
  const solvedRef = useRef(false);
  const solved = useMemo(() => validate(grid, puzzle.rows, puzzle.cols), [grid, puzzle]);
  const placed = grid.filter((v) => v === 1).length;
  const totalSegs = FLEET.reduce((a, b) => a + b, 0);
  if (solved && !solvedRef.current) {
    solvedRef.current = true;
    const score = Math.max(100, 2000 - seconds * 2 - hints * 120);
    submit(score); sfx.win();
    setTimeout(() => setMsg(`🎉 Fleet found! Every count matches. Score ${score}.`), 0);
  }
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  const newGame = () => {
    const p = generate(); setPuzzle(p); setGrid(p.given); setHints(0); setSeconds(0);
    setPaused(false); solvedRef.current = false;
    setMsg('New fleet hidden! Match every row and column count.');
  };
  const tap = (i: number) => {
    setCursor(i);
    if (paused || solved || puzzle.given[i]) return;
    setGrid((g) => g.map((v, j) => (j === i ? (((v + 1) % 3) as 0 | 1 | 2) : v)));
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    let wrong = grid.map((v, i) => ((v === 1) !== puzzle.sol[i] && !puzzle.given[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) wrong = grid.map((v, i) => (puzzle.sol[i] && v !== 1 ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    setGrid((g) => g.map((v, j) => (j === i ? (puzzle.sol[i] ? 1 : 2) : v)));
    setCursor(i); setHints((h) => h + 1); sfx.score();
    setMsg(`💡 Hint: that cell is ${puzzle.sol[i] ? 'a ship segment 🚢' : 'water 🌊'} (−120 score).`);
  };
  const check = () => {
    const wrongShips = grid.filter((v, i) => v === 1 && !puzzle.sol[i]).length;
    const missed = puzzle.sol.filter((v, i) => v && grid[i] !== 1).length;
    setMsg(solved ? '🎉 Perfect fleet!' : `🔍 ${placed}/${totalSegs} segments placed · ${wrongShips} in wrong water · ${missed} still hidden.`);
    if (!solved) sfx.hit();
  };
  useKeys((e) => {
    const r = Math.floor(cursor / N), c = cursor % N;
    if (e.key === 'ArrowUp') setCursor(Math.max(0, r - 1) * N + c);
    else if (e.key === 'ArrowDown') setCursor(Math.min(N - 1, r + 1) * N + c);
    else if (e.key === 'ArrowLeft') setCursor(r * N + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setCursor(r * N + Math.min(N - 1, c + 1));
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(cursor); }
    else if (e.key.toLowerCase() === 'h') hint();
  }, [cursor, grid, paused, puzzle]); // eslint-disable-line
  const rowNow = (r: number) => grid.slice(r * N, r * N + N).filter((v) => v === 1).length;
  const colNow = (c: number) => grid.filter((v, i) => i % N === c && v === 1).length;
  return (
    <div data-testid="battleship-board" data-solved={solved ? 1 : 0} data-placed={placed} data-hints={hints}>
      <Hud items={[['🚢 Segments', `${placed}/${totalSegs}`], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Hints', hints], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={newGame}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
        <button type="button" onClick={check} className="btn-secondary !px-4 !py-1.5">🔍 Check</button>
        <span className="self-center text-sm font-bold opacity-70">Fleet: 🚢🚢🚢🚢 · 🚢🚢🚢 ×2 · 🚢🚢 ×2 · 🚢 ×3</span>
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" role="status">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto w-full max-w-[520px]">
        <div className="grid grid-cols-9 gap-0.5" role="grid" aria-label="Battleship puzzle grid">
          <span />
          {puzzle.cols.map((n, c) => (
            <span key={c} className={`grid place-items-center text-sm font-black ${colNow(c) === n ? 'text-emerald-600' : colNow(c) > n ? 'text-red-600' : 'opacity-60'}`}>{n}</span>
          ))}
          {grid.map((v, i) => {
            const r = Math.floor(i / N), c = i % N;
            return [
              c === 0 ? <span key={`r${r}`} className={`grid place-items-center text-sm font-black ${rowNow(r) === puzzle.rows[r] ? 'text-emerald-600' : rowNow(r) > puzzle.rows[r] ? 'text-red-600' : 'opacity-60'}`}>{puzzle.rows[r]}</span> : null,
              <button key={i} type="button" onClick={() => tap(i)} disabled={!!puzzle.given[i]}
                aria-label={`Row ${r + 1} column ${c + 1} ${v === 1 ? 'ship' : v === 2 ? 'water' : 'unknown'}${puzzle.given[i] ? ' given' : ''}`}
                className={`aspect-square rounded-md text-[clamp(14px,4vw,22px)] transition ${v === 1 ? 'bg-slate-700 text-white dark:bg-slate-300 dark:text-slate-900' : v === 2 ? 'bg-sky-200 dark:bg-sky-900' : 'bg-sky-100 hover:bg-sky-200 dark:bg-sky-950 dark:hover:bg-sky-900'} ${cursor === i ? 'ring-4 ring-inset ring-violet-500' : ''} ${puzzle.given[i] ? 'opacity-90 ring-2 ring-inset ring-amber-400' : ''}`}>
                {paused ? '' : v === 1 ? '🚢' : v === 2 ? '🌊' : ''}
              </button>,
            ];
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Tap cycles 🚢 ship → 🌊 water → empty. Amber-ringed cells are givens. Green counts are satisfied!</p>
    </div>
  );
}
