import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Masyu: draw ONE loop through every circled cell. White circle: the loop
// goes straight through it and turns in at least one neighbouring cell.
// Black circle: the loop turns on it and goes straight through both
// neighbours. Click a cell to cycle its track, or drag between cells.
const N_ = 1, E_ = 2, S_ = 4, W_ = 8;
const DIRS: [number, number, number, number][] = [[0, -1, N_, S_], [1, 0, E_, W_], [0, 1, S_, N_], [-1, 0, W_, E_]];
const PATTERNS = [0, E_ | W_, N_ | S_, N_ | E_, E_ | S_, S_ | W_, W_ | N_];
interface Puzzle { n: number; solution: number[]; clues: Map<number, 'white' | 'black'> }
function buildLoop(n: number): [number, number][] {
  // Rounded rectangle ring with rectangular notches (turns stay isolated).
  const lo = 1, hi = n - 2;
  const path: [number, number][] = [];
  const push = (x: number, y: number) => { if (!path.length || path[path.length - 1][0] !== x || path[path.length - 1][1] !== y) path.push([x, y]); };
  const notchTop = n >= 8, notchBottom = n >= 8, notchLeft = n >= 10;
  // top edge left->right
  for (let x = lo; x <= hi; x++) {
    if (notchTop && x === 3) { push(3, lo); push(3, lo + 1); push(4, lo + 1); push(5, lo + 1); push(5, lo); x = 5; continue; }
    push(x, lo);
  }
  // right edge top->bottom
  for (let y = lo + 1; y <= hi; y++) push(hi, y);
  // bottom edge right->left
  for (let x = hi - 1; x >= lo; x--) {
    if (notchBottom && x === n - 4) { push(n - 4, hi); push(n - 4, hi - 1); push(n - 5, hi - 1); push(n - 6, hi - 1); push(n - 6, hi); x = n - 6; continue; }
    push(x, hi);
  }
  // left edge bottom->top
  for (let y = hi - 1; y > lo; y--) {
    if (notchLeft && y === n - 4) { push(lo, n - 4); push(lo + 1, n - 4); push(lo + 1, n - 5); push(lo + 1, n - 6); push(lo, n - 6); y = n - 6; continue; }
    push(lo, y);
  }
  return path;
}
function makePuzzle(n: number): Puzzle {
  const path = buildLoop(n);
  // random symmetry transform
  const t = Math.floor(Math.random() * 4);
  const map = ([x, y]: [number, number]): [number, number] =>
    t === 0 ? [x, y] : t === 1 ? [n - 1 - x, y] : t === 2 ? [x, n - 1 - y] : [y, x];
  const pts = path.map(map);
  const solution = Array(n * n).fill(0);
  const idx = (x: number, y: number) => y * n + x;
  pts.forEach(([x, y], i) => {
    const [px, py] = pts[(i - 1 + pts.length) % pts.length];
    const [qx, qy] = pts[(i + 1) % pts.length];
    let mask = 0;
    for (const [dx, dy, bit] of DIRS) {
      if (x + dx === px && y + dy === py) mask |= bit;
      if (x + dx === qx && y + dy === qy) mask |= bit;
    }
    solution[idx(x, y)] = mask;
  });
  const isStraight = (m: number) => m === (E_ | W_) || m === (N_ | S_);
  const clues = new Map<number, 'white' | 'black'>();
  pts.forEach(([x, y], i) => {
    const mask = solution[idx(x, y)];
    const [px, py] = pts[(i - 1 + pts.length) % pts.length];
    const [qx, qy] = pts[(i + 1) % pts.length];
    const prevStraight = isStraight(solution[idx(px, py)]);
    const nextStraight = isStraight(solution[idx(qx, qy)]);
    if (!isStraight(mask) && prevStraight && nextStraight) clues.set(idx(x, y), 'black');
    else if (isStraight(mask) && (!prevStraight || !nextStraight) && i % 2 === 0) clues.set(idx(x, y), 'white');
  });
  return { n, solution, clues };
}
function checkLoop(n: number, grid: number[], clues: Map<number, 'white' | 'black'>): { solved: boolean; circlesOk: number; loopCells: number } {
  const idx = (x: number, y: number) => y * n + x;
  let circlesOk = 0;
  const isStraight = (m: number) => m === (E_ | W_) || m === (N_ | S_);
  const deg = (m: number) => [N_, E_, S_, W_].filter((b) => m & b).length;
  let valid = true;
  let loopCells = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const m = grid[idx(x, y)];
    if (m === 0) continue;
    loopCells++;
    if (deg(m) !== 2) valid = false;
    for (const [dx, dy, bit, opp] of DIRS) {
      if (!(m & bit)) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n || !(grid[idx(nx, ny)] & opp)) valid = false;
    }
  }
  for (const [i, kind] of clues) {
    const x = i % n, y = Math.floor(i / n);
    const m = grid[i];
    if (deg(m) !== 2) continue;
    const neigh: number[] = [];
    for (const [dx, dy, bit] of DIRS) if (m & bit) neigh.push(grid[idx(x + dx, y + dy)]);
    if (kind === 'white' && isStraight(m) && neigh.some((nm) => !isStraight(nm) && deg(nm) === 2)) circlesOk++;
    if (kind === 'black' && !isStraight(m) && neigh.every((nm) => isStraight(nm))) circlesOk++;
  }
  if (!valid || loopCells === 0 || circlesOk !== clues.size) return { solved: false, circlesOk, loopCells };
  // single cycle?
  const start = grid.findIndex((m) => m !== 0);
  let prev = -1; let cur = start; let visited = 0;
  for (let guard = 0; guard <= loopCells; guard++) {
    visited++;
    const x = cur % n, y = Math.floor(cur / n);
    let next = -1;
    for (const [dx, dy, bit] of DIRS) {
      if (!(grid[cur] & bit)) continue;
      const ni = idx(x + dx, y + dy);
      if (ni !== prev) { next = ni; break; }
    }
    if (next === -1) break;
    prev = cur; cur = next;
    if (cur === start) break;
  }
  return { solved: cur === start && visited === loopCells, circlesOk, loopCells };
}
const SIZES = [6, 8, 10];

export default function Masyu() {
  const [sizeIdx, setSizeIdx] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(8));
  const [grid, setGrid] = useState<number[]>(() => Array(64).fill(0));
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('⚪ straight + turn next door · ⚫ turn here + straight next door. One loop through all circles!');
  const dragFrom = useRef<number | null>(null);
  const { best, submit } = useHighScore('masyu');
  const n = puzzle.n;
  const status = useMemo(() => checkLoop(n, grid, puzzle.clues), [n, grid, puzzle]);
  const solved = status.solved;
  const score = Math.max(0, status.circlesOk * 40 - hints * 30 + (solved ? 500 : 0));
  const submitted = useRef(false);
  useEffect(() => {
    if (solved && !submitted.current) { submitted.current = true; submit(score); sfx.win(); setMsg(`🎉 Perfect loop! All ${puzzle.clues.size} circles satisfied.`); }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  const newGame = (si: number) => {
    const p = makePuzzle(SIZES[si]);
    setPuzzle(p); setGrid(Array(p.n * p.n).fill(0));
    setHints(0); setSeconds(0); setPaused(false); submitted.current = false;
    setMsg('⚪ straight + turn next door · ⚫ turn here + straight next door.');
  };
  const cycle = (i: number) => {
    if (paused || solved) return;
    setGrid((g) => g.map((m, k) => k === i ? PATTERNS[(PATTERNS.indexOf(m) + 1) % PATTERNS.length] : m));
    sfx.click();
  };
  const toggleEdge = (a: number, b: number) => {
    if (paused || solved) return;
    const ax = a % n, ay = Math.floor(a / n), bx = b % n, by = Math.floor(b / n);
    const dir = DIRS.find(([dx, dy]) => ax + dx === bx && ay + dy === by);
    if (!dir) return;
    const [, , bit, opp] = dir;
    setGrid((g) => {
      const next = [...g];
      const adding = !(next[a] & bit);
      const setBit = (i: number, bbit: number, on: boolean) => {
        let m = on ? next[i] | bbit : next[i] & ~bbit;
        // keep degree <= 2: drop another arm if needed
        const arms = [N_, E_, S_, W_].filter((x) => m & x);
        if (arms.length > 2) { const drop = arms.find((x) => x !== bbit)!; m &= ~drop; }
        next[i] = m;
      };
      setBit(a, bit, adding);
      setBit(b, opp, adding);
      return next;
    });
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((m, i) => m !== puzzle.solution[i] ? i : -1).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[0];
    setGrid((g) => g.map((m, k) => k === i ? puzzle.solution[i] : m));
    setHints((h) => h + 1);
    setMsg('💡 Hint placed one track piece.');
    sfx.score();
  };
  useKeys((e) => { if (e.key === 'h' || e.key === 'H') hint(); }, [grid, paused, solved, puzzle]);
  const cellSvg = (m: number) => (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
      {(m & N_) !== 0 && <line x1="50" y1="50" x2="50" y2="0" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
      {(m & S_) !== 0 && <line x1="50" y1="50" x2="50" y2="100" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
      {(m & W_) !== 0 && <line x1="50" y1="50" x2="0" y2="50" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
      {(m & E_) !== 0 && <line x1="50" y1="50" x2="100" y2="50" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
      {m !== 0 && <circle cx="50" cy="50" r="8" fill="#8b5cf6" />}
    </svg>
  );
  return (
    <div data-testid="masyu-board" data-solved={solved ? 1 : 0} data-circles={`${status.circlesOk}/${puzzle.clues.size}`} data-hints={hints} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['Circles', `${status.circlesOk}/${puzzle.clues.size}`], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(sizeIdx)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((sz, i) => (
          <button key={sz} type="button" onClick={() => { setSizeIdx(i); newGame(i); }} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz}×{sz}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={() => { setGrid(Array(n * n).fill(0)); }}><Eraser size={15} /> Clear</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[500px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Masyu board">
        {grid.map((m, i) => {
          const clue = puzzle.clues.get(i);
          return (
            <button key={i} type="button" data-cell={i}
              aria-label={`Cell ${Math.floor(i / n) + 1},${i % n + 1}${clue ? ` ${clue} circle` : ''}`}
              onClick={() => cycle(i)}
              onPointerDown={() => { dragFrom.current = i; }}
              onPointerEnter={(e) => {
                if (e.buttons && dragFrom.current !== null && dragFrom.current !== i) {
                  toggleEdge(dragFrom.current, i);
                  dragFrom.current = i;
                }
              }}
              onPointerUp={() => { dragFrom.current = null; }}
              className="relative aspect-square border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
              {!paused && cellSvg(m)}
              {clue && (
                <span aria-hidden className={`absolute left-1/2 top-1/2 z-10 h-[52%] w-[52%] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] ${clue === 'black' ? 'border-neutral-900 bg-neutral-900 dark:border-neutral-100 dark:bg-neutral-100' : 'border-neutral-700 bg-white/85 dark:border-neutral-200'}`} />
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Click a cell to cycle its track, or drag between neighbouring cells to draw. The loop must be a single cycle through every circle.</p>
    </div>
  );
}
