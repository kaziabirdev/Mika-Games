import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Calcudoku: Latin-square arithmetic cages on 5×5, 6×6 or 7×7. Every row
// and column holds 1–N once; each bold cage must make its target with
// +, −, × or ÷. Generated from a real solution; winning is rule-based
// (any grid satisfying every row, column and cage wins).
interface Cage { cells: number[]; target: number; op: string }
interface Puzzle { n: number; solution: number[]; cages: Cage[]; cageOf: number[] }

function generate(n: number): Puzzle {
  // random Latin square: permuted cyclic pattern with row/col shuffles
  const perm = (arr: number[]) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const symbols = perm(Array.from({ length: n }, (_, i) => i + 1));
  const rows = perm(Array.from({ length: n }, (_, i) => i));
  const cols = perm(Array.from({ length: n }, (_, i) => i));
  const solution: number[] = Array(n * n).fill(0);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    solution[y * n + x] = symbols[(rows[y] + cols[x]) % n];
  }
  // cage partition by random growth
  const cageOf = Array(n * n).fill(-1);
  const cages: Cage[] = [];
  const order = perm(Array.from({ length: n * n }, (_, i) => i));
  for (const start of order) {
    if (cageOf[start] !== -1) continue;
    const id = cages.length;
    const cells = [start];
    cageOf[start] = id;
    const want = 1 + Math.floor(Math.random() * 3.4); // 1–4, mostly 2–3
    let guard = 0;
    while (cells.length < want && guard++ < 24) {
      const from = cells[Math.floor(Math.random() * cells.length)];
      const fx = from % n, fy = Math.floor(from / n);
      const dirs = perm([0, 1, 2, 3]);
      let grew = false;
      for (const d of dirs) {
        const nx = fx + [1, -1, 0, 0][d], ny = fy + [0, 0, 1, -1][d];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const ni = ny * n + nx;
        if (cageOf[ni] === -1) { cageOf[ni] = id; cells.push(ni); grew = true; break; }
      }
      if (!grew) break;
    }
    const vals = cells.map((c) => solution[c]);
    let target: number, op: string;
    if (cells.length === 1) { target = vals[0]; op = ''; }
    else if (cells.length === 2) {
      const [a, b] = vals;
      const options: [number, string][] = [[a + b, '+'], [Math.abs(a - b), '−'], [a * b, '×']];
      if (Math.max(a, b) % Math.min(a, b) === 0) options.push([Math.max(a, b) / Math.min(a, b), '÷']);
      [target, op] = options[Math.floor(Math.random() * options.length)];
    } else if (Math.random() < 0.55) { target = vals.reduce((a, b) => a + b, 0); op = '+'; }
    else { target = vals.reduce((a, b) => a * b, 1); op = '×'; }
    cages.push({ cells, target, op });
  }
  return { n, solution, cages, cageOf };
}

function cageOk(_p: Puzzle, grid: number[], cage: Cage): boolean | null {
  const vals = cage.cells.map((c) => grid[c]);
  if (vals.some((v) => v === 0)) return null;
  if (cage.op === '') return vals[0] === cage.target;
  if (cage.op === '+') return vals.reduce((a, b) => a + b, 0) === cage.target;
  if (cage.op === '×') return vals.reduce((a, b) => a * b, 1) === cage.target;
  if (cage.op === '−') return Math.abs(vals[0] - vals[1]) === cage.target;
  return Math.max(...vals) / Math.min(...vals) === cage.target;
}

export default function Calcudoku() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [grid, setGrid] = useState<number[]>(() => Array(36).fill(0));
  const [given, setGiven] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [message, setMessage] = useState('Fill 1–6 in every row and column. Each cage must make its maths target!');
  const { best, submit } = useHighScore('calcudoku-solved');
  const solvedRef = useRef(best);
  const startRef = useRef(Date.now());

  const newGame = useCallback((n = size) => {
    const p = generate(n);
    const g = Array(n * n).fill(0);
    const giv = new Set<number>();
    p.cages.forEach((cage) => {
      if (cage.cells.length === 1) { g[cage.cells[0]] = cage.target; giv.add(cage.cells[0]); }
    });
    setSize(n); setPuzzle(p); setGrid(g); setGiven(giv);
    setSelected(null); setSeconds(0); setHints(0); setPaused(false); setWon(false);
    startRef.current = Date.now();
    setMessage(`Fill 1–${n} in every row and column. Each cage must make its maths target!`);
  }, [size]);

  useEffect(() => { newGame(6); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  useEffect(() => {
    if (paused || won) return;
    const t = window.setInterval(() => setSeconds(Math.floor((Date.now() - startRef.current) / 1000)), 500);
    return () => window.clearInterval(t);
  }, [paused, won]);

  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    const n = puzzle.n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = grid[y * n + x];
      if (!v) continue;
      for (let k = 0; k < n; k++) {
        if (k !== x && grid[y * n + k] === v) { bad.add(y * n + x); bad.add(y * n + k); }
        if (k !== y && grid[k * n + x] === v) { bad.add(y * n + x); bad.add(k * n + x); }
      }
    }
    return bad;
  }, [grid, puzzle]);

  const checkWin = useCallback((g: number[]) => {
    if (g.some((v) => v === 0)) return false;
    const n = puzzle.n;
    for (let y = 0; y < n; y++) {
      if (new Set(g.slice(y * n, y * n + n)).size !== n) return false;
      if (new Set(Array.from({ length: n }, (_, k) => g[k * n + y])).size !== n) return false;
    }
    return puzzle.cages.every((cage) => cageOk(puzzle, g, cage) === true);
  }, [puzzle]);

  const place = useCallback((value: number) => {
    if (paused || won || selected === null || given.has(selected)) return;
    const next = [...grid];
    next[selected] = value;
    setGrid(next);
    sfx.click();
    if (checkWin(next)) {
      setWon(true);
      solvedRef.current += 1; submit(solvedRef.current); sfx.win();
      setMessage(`🏆 Solved in ${seconds}s with ${hints} hint${hints === 1 ? '' : 's'}! Every cage checks out.`);
    }
  }, [paused, won, selected, given, grid, checkWin, seconds, hints, submit]);

  const hint = useCallback(() => {
    if (paused || won) return;
    const wrong = grid.map((v, i) => (v !== puzzle.solution[i] && !given.has(i) ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const cell = selected !== null && wrong.includes(selected) ? selected : wrong[Math.floor(Math.random() * wrong.length)];
    const next = [...grid];
    next[cell] = puzzle.solution[cell];
    setGrid(next); setSelected(cell); setHints((h) => h + 1);
    sfx.score();
    if (checkWin(next)) {
      setWon(true);
      solvedRef.current += 1; submit(solvedRef.current); sfx.win();
      setMessage(`🏆 Solved in ${seconds}s with ${hints + 1} hints!`);
    }
  }, [paused, won, grid, puzzle, given, selected, checkWin, seconds, hints, submit]);

  useKeys((e) => {
    const n = puzzle.n;
    if (selected !== null) {
      const x = selected % n, y = Math.floor(selected / n);
      if (e.key === 'ArrowLeft') setSelected(y * n + Math.max(0, x - 1));
      if (e.key === 'ArrowRight') setSelected(y * n + Math.min(n - 1, x + 1));
      if (e.key === 'ArrowUp') setSelected(Math.max(0, y - 1) * n + x);
      if (e.key === 'ArrowDown') setSelected(Math.min(n - 1, y + 1) * n + x);
    }
    const v = Number(e.key);
    if (v >= 1 && v <= n) place(v);
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    if (e.key === 'h' || e.key === 'H') hint();
  }, [selected, puzzle, place, hint]);

  const n = puzzle.n;
  const filled = grid.filter((v) => v !== 0).length;
  const cageLabel = new Map<number, string>();
  puzzle.cages.forEach((cage) => {
    const first = Math.min(...cage.cells);
    cageLabel.set(first, `${cage.target}${cage.op}`);
  });

  return (
    <div data-testid="calcudoku-board" data-size={n} data-filled={filled} data-won={won ? 1 : 0} data-hints={hints}>
      <Hud items={[['Size', `${n}×${n}`], ['Filled', `${filled}/${n * n}`], ['Time', `${seconds}s`], ['Hints', hints], ['Solved', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={16} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Grid size">
        {[5, 6, 7].map((s) => (
          <button key={s} type="button" aria-pressed={size === s} onClick={() => newGame(s)} className={`chip ${size === s ? 'chip-active' : ''}`}>{s}×{s}</button>
        ))}
        <button type="button" className="chip" onClick={hint}>💡 Hint (H)</button>
      </div>
      <p className="mb-3 text-center text-sm font-medium" role="status">{paused ? '⏸ Paused' : message}</p>
      <div className="mx-auto w-full max-w-md rounded-xl bg-neutral-800 p-1.5 dark:bg-neutral-700">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Calcudoku grid">
          {grid.map((v, i) => {
            const x = i % n, y = Math.floor(i / n);
            const cageId = puzzle.cageOf[i];
            const border = (dx: number, dy: number) => {
              const nx = x + dx, ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= n || ny >= n) return '3px solid #171717';
              return puzzle.cageOf[ny * n + nx] !== cageId ? '3px solid #171717' : '1px solid #d4d4d8';
            };
            const cageState = cageOk(puzzle, grid, puzzle.cages[cageId]);
            return (
              <button key={i} type="button" data-cell={i} data-value={v}
                aria-label={`Cell ${x + 1},${y + 1}${v ? ` value ${v}` : ''}${cageLabel.has(i) ? ` cage ${cageLabel.get(i)}` : ''}`}
                onClick={() => setSelected(i)}
                style={{ borderTop: border(0, -1), borderBottom: border(0, 1), borderLeft: border(-1, 0), borderRight: border(1, 0) }}
                className={`relative aspect-square text-xl font-black transition sm:text-2xl ${selected === i ? 'bg-violet-200 dark:bg-violet-800' : 'bg-white dark:bg-neutral-900'} ${conflicts.has(i) ? 'text-red-600' : given.has(i) ? 'text-neutral-500' : 'text-violet-700 dark:text-violet-300'}`}>
                {cageLabel.has(i) && (
                  <span className={`absolute left-0.5 top-0 text-[10px] font-bold sm:text-[11px] ${cageState === true ? 'text-emerald-600' : cageState === false ? 'text-red-500' : 'text-neutral-500 dark:text-neutral-400'}`}>
                    {cageLabel.get(i)}
                  </span>
                )}
                {v || ''}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        {Array.from({ length: n }, (_, i) => i + 1).map((v) => (
          <button key={v} type="button" aria-label={`Place ${v}`} onClick={() => place(v)}
            className="h-11 w-11 rounded-xl bg-violet-100 text-lg font-black text-violet-800 transition hover:bg-violet-200 dark:bg-violet-900/60 dark:text-violet-100">
            {v}
          </button>
        ))}
        <button type="button" aria-label="Erase" onClick={() => place(0)}
          className="h-11 rounded-xl bg-neutral-200 px-4 font-bold dark:bg-neutral-800">⌫ Erase</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">Cage labels turn green when satisfied, red when impossible as filled. − and ÷ cages use the two numbers in either order.</p>
    </div>
  );
}
