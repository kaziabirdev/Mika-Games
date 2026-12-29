import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Country Road (Nikoli-style, streamlined): draw ONE loop through cell
// centres. The loop must visit every coloured region, in one continuous
// stretch per region, and a numbered cell tells exactly how many loop
// cells its region contains. Click to cycle track, or drag to draw.
const N_ = 1, E_ = 2, S_ = 4, W_ = 8;
const DIRS: [number, number, number, number][] = [[0, -1, N_, S_], [1, 0, E_, W_], [0, 1, S_, N_], [-1, 0, W_, E_]];
const PATTERNS = [0, E_ | W_, N_ | S_, N_ | E_, E_ | S_, S_ | W_, W_ | N_];
const COLORS = ['bg-rose-100 dark:bg-rose-950/60', 'bg-sky-100 dark:bg-sky-950/60', 'bg-emerald-100 dark:bg-emerald-950/60',
  'bg-amber-100 dark:bg-amber-950/60', 'bg-violet-100 dark:bg-violet-950/60', 'bg-cyan-100 dark:bg-cyan-950/60',
  'bg-lime-100 dark:bg-lime-950/60', 'bg-fuchsia-100 dark:bg-fuchsia-950/60', 'bg-orange-100 dark:bg-orange-950/60',
  'bg-teal-100 dark:bg-teal-950/60', 'bg-indigo-100 dark:bg-indigo-950/60', 'bg-pink-100 dark:bg-pink-950/60'];
interface Puzzle { n: number; solution: number[]; regions: number[]; regionCount: number; clues: Map<number, number> }
function buildLoop(n: number): [number, number][] {
  const lo = 1, hi = n - 2;
  const path: [number, number][] = [];
  const push = (x: number, y: number) => { if (!path.length || path[path.length - 1][0] !== x || path[path.length - 1][1] !== y) path.push([x, y]); };
  for (let x = lo; x <= hi; x++) {
    if (n >= 8 && x === 3) { push(3, lo); push(3, lo + 1); push(4, lo + 1); push(5, lo + 1); push(5, lo); x = 5; continue; }
    push(x, lo);
  }
  for (let y = lo + 1; y <= hi; y++) push(hi, y);
  for (let x = hi - 1; x >= lo; x--) {
    if (n >= 8 && x === n - 4) { push(n - 4, hi); push(n - 4, hi - 1); push(n - 5, hi - 1); push(n - 6, hi - 1); push(n - 6, hi); x = n - 6; continue; }
    push(x, hi);
  }
  for (let y = hi - 1; y > lo; y--) push(lo, y);
  return path;
}
function makePuzzle(n: number): Puzzle {
  const idx = (x: number, y: number) => y * n + x;
  for (let attempt = 0; attempt < 300; attempt++) {
    const t = Math.floor(Math.random() * 4);
    const map = ([x, y]: [number, number]): [number, number] =>
      t === 0 ? [x, y] : t === 1 ? [n - 1 - x, y] : t === 2 ? [x, n - 1 - y] : [y, x];
    const pts = buildLoop(n).map(map);
    const solution = Array(n * n).fill(0);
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
    // regions: seeds along the loop, multi-source BFS growth
    const regionCount = n === 6 ? 6 : n === 8 ? 8 : 10;
    const seeds: number[] = [];
    for (let k = 0; k < regionCount; k++) {
      const [x, y] = pts[Math.floor((k * pts.length) / regionCount)];
      seeds.push(idx(x, y));
    }
    if (new Set(seeds).size !== regionCount) continue;
    const regions = Array(n * n).fill(-1);
    const queue: number[] = [];
    seeds.forEach((sd, r) => { regions[sd] = r; queue.push(sd); });
    while (queue.length) {
      const cur = queue.shift()!;
      const cx = cur % n, cy = Math.floor(cur / n);
      const order = [...DIRS].sort(() => Math.random() - 0.5);
      for (const [dx, dy] of order) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const ni = idx(nx, ny);
        if (regions[ni] === -1) { regions[ni] = regions[cur]; queue.push(ni); }
      }
    }
    // solution must visit each region in ONE continuous stretch
    const stretches = Array(regionCount).fill(0);
    pts.forEach(([x, y], i) => {
      const [px, py] = pts[(i - 1 + pts.length) % pts.length];
      if (regions[idx(x, y)] !== regions[idx(px, py)]) stretches[regions[idx(x, y)]]++;
    });
    if (stretches.some((v) => v !== 1)) continue;
    const clues = new Map<number, number>();
    for (let r = 0; r < regionCount; r++) {
      const loopCells = pts.filter(([x, y]) => regions[idx(x, y)] === r);
      if (!loopCells.length) continue;
      const [cx, cy] = loopCells[Math.floor(loopCells.length / 2)];
      clues.set(idx(cx, cy), loopCells.length);
    }
    return { n, solution, regions, regionCount, clues };
  }
  // fallback (should not happen): plain ring, one region per row band
  const solution = Array(n * n).fill(0);
  return { n, solution, regions: Array(n * n).fill(0), regionCount: 1, clues: new Map() };
}
function check(n: number, grid: number[], p: Puzzle): { solved: boolean; regionsOk: number; loopCells: number } {
  const idx = (x: number, y: number) => y * n + x;
  const deg = (m: number) => [N_, E_, S_, W_].filter((b) => m & b).length;
  let valid = true; let loopCells = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const m = grid[idx(x, y)];
    if (!m) continue;
    loopCells++;
    if (deg(m) !== 2) valid = false;
    for (const [dx, dy, bit, opp] of DIRS) {
      if (!(m & bit)) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n || !(grid[idx(nx, ny)] & opp)) valid = false;
    }
  }
  let regionsOk = 0;
  for (let r = 0; r < p.regionCount; r++) {
    const cells: number[] = [];
    for (let i = 0; i < n * n; i++) if (p.regions[i] === r && grid[i]) cells.push(i);
    if (!cells.length) continue;
    // contiguous along the loop: neighbours within region link them
    const set = new Set(cells); const seen = new Set([cells[0]]); const stack = [cells[0]];
    while (stack.length) {
      const cur = stack.pop()!; const cx = cur % n, cy = Math.floor(cur / n);
      for (const [dx, dy, bit] of DIRS) {
        if (!(grid[cur] & bit)) continue;
        const ni = idx(cx + dx, cy + dy);
        if (set.has(ni) && !seen.has(ni)) { seen.add(ni); stack.push(ni); }
      }
    }
    const clueEntry = [...p.clues.entries()].find(([i]) => p.regions[i] === r);
    if (seen.size === cells.length && (!clueEntry || clueEntry[1] === cells.length)) regionsOk++;
  }
  if (!valid || !loopCells || regionsOk !== p.regionCount) return { solved: false, regionsOk, loopCells };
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
  return { solved: cur === start && visited === loopCells, regionsOk, loopCells };
}
const SIZES = [6, 8, 10];

export default function CountryRoad() {
  const [sizeIdx, setSizeIdx] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(8));
  const [grid, setGrid] = useState<number[]>(() => Array(64).fill(0));
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('🛣️ One loop through every coloured region. A number = loop cells in its region!');
  const dragFrom = useRef<number | null>(null);
  const { best, submit } = useHighScore('country-road');
  const n = puzzle.n;
  const status = useMemo(() => check(n, grid, puzzle), [n, grid, puzzle]);
  const solved = status.solved;
  const score = Math.max(0, status.regionsOk * 60 - hints * 30 + (solved ? 500 : 0));
  const submitted = useRef(false);
  useEffect(() => {
    if (solved && !submitted.current) { submitted.current = true; submit(score); sfx.win(); setMsg(`🎉 Country road complete! The loop tours all ${puzzle.regionCount} regions.`); }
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
    setMsg('🛣️ One loop, every region, numbers count loop cells per region.');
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
        const arms = [N_, E_, S_, W_].filter((x) => m & x);
        if (arms.length > 2) { const drop = arms.find((x) => x !== bbit)!; m &= ~drop; }
        next[i] = m;
      };
      setBit(a, bit, adding); setBit(b, opp, adding);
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
    setHints((h) => h + 1); setMsg('💡 Hint placed one road piece.'); sfx.score();
  };
  useKeys((e) => { if (e.key === 'h' || e.key === 'H') hint(); }, [grid, paused, solved, puzzle]); // eslint-disable-line
  const cellSvg = (m: number) => (
    <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
      {(m & N_) !== 0 && <line x1="50" y1="50" x2="50" y2="0" stroke="#059669" strokeWidth="14" strokeLinecap="round" />}
      {(m & S_) !== 0 && <line x1="50" y1="50" x2="50" y2="100" stroke="#059669" strokeWidth="14" strokeLinecap="round" />}
      {(m & W_) !== 0 && <line x1="50" y1="50" x2="0" y2="50" stroke="#059669" strokeWidth="14" strokeLinecap="round" />}
      {(m & E_) !== 0 && <line x1="50" y1="50" x2="100" y2="50" stroke="#059669" strokeWidth="14" strokeLinecap="round" />}
      {m !== 0 && <circle cx="50" cy="50" r="8" fill="#059669" />}
    </svg>
  );
  return (
    <div data-testid="country-road-board" data-solved={solved ? 1 : 0} data-regions={`${status.regionsOk}/${puzzle.regionCount}`} data-hints={hints} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['Regions', `${status.regionsOk}/${puzzle.regionCount}`], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(sizeIdx)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((sz, i) => (
          <button key={sz} type="button" onClick={() => { setSizeIdx(i); newGame(i); }} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz}×{sz}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={() => setGrid(Array(n * n).fill(0))}><Eraser size={15} /> Clear</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[500px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Country Road board">
        {grid.map((m, i) => {
          const clue = puzzle.clues.get(i);
          const x = i % n, y = Math.floor(i / n);
          const r = puzzle.regions[i];
          const edge = (dx: number, dy: number) => {
            const nx = x + dx, ny = y + dy;
            return nx < 0 || ny < 0 || nx >= n || ny >= n || puzzle.regions[ny * n + nx] !== r;
          };
          return (
            <button key={i} type="button" data-cell={i}
              aria-label={`Cell ${y + 1},${x + 1} region ${r + 1}${clue ? ` clue ${clue}` : ''}`}
              onClick={() => cycle(i)}
              onPointerDown={() => { dragFrom.current = i; }}
              onPointerEnter={(e) => { if (e.buttons && dragFrom.current !== null && dragFrom.current !== i) { toggleEdge(dragFrom.current, i); dragFrom.current = i; } }}
              onPointerUp={() => { dragFrom.current = null; }}
              className={`relative aspect-square ${COLORS[r % COLORS.length]}`}
              style={{
                borderTop: edge(0, -1) ? '3px solid #404040' : '1px solid rgba(0,0,0,.08)',
                borderBottom: edge(0, 1) ? '3px solid #404040' : '1px solid rgba(0,0,0,.08)',
                borderLeft: edge(-1, 0) ? '3px solid #404040' : '1px solid rgba(0,0,0,.08)',
                borderRight: edge(1, 0) ? '3px solid #404040' : '1px solid rgba(0,0,0,.08)',
              }}>
              {!paused && cellSvg(m)}
              {clue !== undefined && (
                <span aria-hidden className="absolute left-1/2 top-1/2 z-10 grid h-[46%] w-[46%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-sm font-black text-neutral-900 shadow">{clue}</span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Click a cell to cycle its road, or drag between neighbours. One loop, every region once, numbers count loop cells. (streamlined Country Road)</p>
    </div>
  );
}
