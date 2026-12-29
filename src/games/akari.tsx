import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Akari (Light Up) — place bulbs so every white cell is lit, no bulb shines
// on another, and numbered walls touch exactly that many bulbs. Puzzles are
// generated from a real solution, so they are always solvable; any valid
// lighting wins. Three sizes, hints, check and a timer.
interface Puzzle { n: number; walls: Map<string, number>; solution: Set<string> } // wall value -1 = no number
const key = (x: number, y: number) => `${x},${y}`;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function litCells(n: number, walls: Set<string>, bulbs: Set<string>): Set<string> {
  const lit = new Set<string>();
  bulbs.forEach((b) => {
    const [x, y] = b.split(',').map(Number);
    lit.add(b);
    for (const [dx, dy] of DIRS) {
      let cx = x + dx, cy = y + dy;
      while (cx >= 0 && cx < n && cy >= 0 && cy < n && !walls.has(key(cx, cy))) {
        lit.add(key(cx, cy));
        cx += dx; cy += dy;
      }
    }
  });
  return lit;
}
function attacked(n: number, walls: Set<string>, bulbs: Set<string>): Set<string> {
  const bad = new Set<string>();
  bulbs.forEach((b) => {
    const [x, y] = b.split(',').map(Number);
    for (const [dx, dy] of DIRS) {
      let cx = x + dx, cy = y + dy;
      while (cx >= 0 && cx < n && cy >= 0 && cy < n && !walls.has(key(cx, cy))) {
        if (bulbs.has(key(cx, cy))) { bad.add(b); bad.add(key(cx, cy)); }
        cx += dx; cy += dy;
      }
    }
  });
  return bad;
}

function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 60; attempt++) {
    // 1) Place a covering set of non-attacking bulbs on an empty board.
    const cells: [number, number][] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) cells.push([x, y]);
    cells.sort(() => Math.random() - 0.5);
    const bulbs = new Set<string>();
    for (const [x, y] of cells) {
      const trial = new Set(bulbs); trial.add(key(x, y));
      if (attacked(n, new Set(), trial).size === 0 && Math.random() < 0.75) bulbs.add(key(x, y));
    }
    // Cover anything still dark (an unlit cell can always take a bulb safely).
    let lit = litCells(n, new Set(), bulbs);
    for (const [x, y] of cells) {
      if (!lit.has(key(x, y))) { bulbs.add(key(x, y)); lit = litCells(n, new Set(), bulbs); }
    }
    if (attacked(n, new Set(), bulbs).size > 0) continue;
    // 2) Add walls that keep the solution valid (all cells still lit).
    const walls = new Set<string>();
    const wallTarget = Math.floor(n * n * 0.17);
    const candidates = cells.filter(([x, y]) => !bulbs.has(key(x, y))).sort(() => Math.random() - 0.5);
    for (const [x, y] of candidates) {
      if (walls.size >= wallTarget) break;
      const trial = new Set(walls); trial.add(key(x, y));
      const stillLit = litCells(n, trial, bulbs);
      let ok = true;
      for (let cy = 0; cy < n && ok; cy++) for (let cx = 0; cx < n; cx++) {
        if (!trial.has(key(cx, cy)) && !stillLit.has(key(cx, cy))) { ok = false; break; }
      }
      if (ok) walls.add(key(x, y));
    }
    if (walls.size < wallTarget * 0.6) continue;
    // 3) Number about 60% of walls from the solution.
    const wallMap = new Map<string, number>();
    walls.forEach((w) => {
      const [x, y] = w.split(',').map(Number);
      const count = DIRS.filter(([dx, dy]) => bulbs.has(key(x + dx, y + dy))).length;
      wallMap.set(w, Math.random() < 0.62 ? count : -1);
    });
    return { n, walls: wallMap, solution: bulbs };
  }
  // Extremely defensive fallback (never expected): empty board, bulb grid.
  const solution = new Set<string>();
  for (let y = 0; y < n; y += 3) for (let x = 0; x < n; x++) solution.add(key(x, y));
  return { n, walls: new Map(), solution };
}

type CellState = 0 | 1 | 2; // empty, bulb, cross
export default function Akari() {
  const [size, setSize] = useState(7);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(7));
  const [cells, setCells] = useState<CellState[]>(() => Array(49).fill(0));
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [message, setMessage] = useState('Tap a cell to place a bulb. Right-click marks ✕ (no bulb).');
  const { best, submit } = useHighScore('akari-wins');
  const winsRef = useRef(best);
  const wallSet = useMemo(() => new Set(puzzle.walls.keys()), [puzzle]);
  const bulbs = useMemo(() => {
    const set = new Set<string>();
    cells.forEach((c, i) => { if (c === 1) set.add(key(i % puzzle.n, Math.floor(i / puzzle.n))); });
    return set;
  }, [cells, puzzle]);
  const lit = useMemo(() => litCells(puzzle.n, wallSet, bulbs), [puzzle, wallSet, bulbs]);
  const badBulbs = useMemo(() => attacked(puzzle.n, wallSet, bulbs), [puzzle, wallSet, bulbs]);
  const wallState = useCallback((x: number, y: number): 'ok' | 'bad' | 'open' => {
    const clue = puzzle.walls.get(key(x, y));
    if (clue === undefined || clue < 0) return 'open';
    let count = 0, undecided = 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx >= puzzle.n || ny < 0 || ny >= puzzle.n || wallSet.has(key(nx, ny))) continue;
      const c = cells[ny * puzzle.n + nx];
      if (c === 1) count++;
      else if (c === 0) undecided++;
    }
    if (count > clue || count + undecided < clue) return 'bad';
    return count === clue ? 'ok' : 'open';
  }, [puzzle, wallSet, cells]);

  const checkWin = useCallback((nextCells: CellState[]) => {
    const set = new Set<string>();
    nextCells.forEach((c, i) => { if (c === 1) set.add(key(i % puzzle.n, Math.floor(i / puzzle.n))); });
    if (attacked(puzzle.n, wallSet, set).size > 0) return false;
    const litNow = litCells(puzzle.n, wallSet, set);
    for (let y = 0; y < puzzle.n; y++) for (let x = 0; x < puzzle.n; x++) {
      if (!wallSet.has(key(x, y)) && !litNow.has(key(x, y))) return false;
    }
    for (const [w, clue] of puzzle.walls) {
      if (clue < 0) continue;
      const [x, y] = w.split(',').map(Number);
      const count = DIRS.filter(([dx, dy]) => set.has(key(x + dx, y + dy))).length;
      if (count !== clue) return false;
    }
    return true;
  }, [puzzle, wallSet]);

  const applyCells = useCallback((next: CellState[]) => {
    setCells(next);
    if (!won && checkWin(next)) {
      setWon(true);
      winsRef.current += 1; submit(winsRef.current);
      sfx.win();
      setMessage(`🎉 Fully lit in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}! Every cell glows and no bulb sees another.`);
    }
  }, [checkWin, won, seconds, submit]);

  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const newPuzzle = useCallback((n: number) => {
    setSize(n);
    setPuzzle(generate(n));
    setCells(Array(n * n).fill(0));
    setSeconds(0); setWon(false); setPaused(false);
    setMessage('New puzzle — light every white cell.');
  }, []);

  const tap = (x: number, y: number, cross: boolean) => {
    if (paused || won || wallSet.has(key(x, y))) return;
    setCursor([x, y]);
    const next = [...cells];
    const i = y * puzzle.n + x;
    next[i] = cross ? (next[i] === 2 ? 0 : 2) : (next[i] === 1 ? 0 : 1);
    sfx.click();
    applyCells(next);
  };

  const hint = () => {
    if (paused || won) return;
    const next = [...cells];
    // Remove a bulb that is not in the known solution, else add a missing one.
    const wrong = [...bulbs].find((b) => !puzzle.solution.has(b));
    if (wrong) {
      const [x, y] = wrong.split(',').map(Number);
      next[y * puzzle.n + x] = 2;
      setMessage('Hint: that bulb cannot be part of the solution — marked ✕.');
    } else {
      const missing = [...puzzle.solution].find((b) => !bulbs.has(b));
      if (!missing) { setMessage('All solution bulbs are placed — check the numbered walls.'); return; }
      const [x, y] = missing.split(',').map(Number);
      next[y * puzzle.n + x] = 1;
      setCursor([x, y]);
      setMessage('Hint: a bulb belongs here. 💡');
    }
    sfx.score();
    applyCells(next);
  };

  const check = () => {
    const dark = puzzle.n * puzzle.n - wallSet.size - lit.size;
    const badWalls = [...puzzle.walls.keys()].filter((w) => { const [x, y] = w.split(',').map(Number); return wallState(x, y) === 'bad'; }).length;
    if (badBulbs.size) setMessage(`⚠️ ${badBulbs.size} bulb(s) shine on each other (red).`);
    else if (badWalls) setMessage(`⚠️ ${badWalls} numbered wall(s) can no longer be satisfied.`);
    else if (dark > 0) setMessage(`So far so good — ${dark} cell(s) still dark.`);
    else setMessage('Everything is lit — verify the numbered walls!');
    sfx.click();
  };

  useKeys((e) => {
    const [cx, cy] = cursor;
    if (e.key === 'ArrowLeft') { setCursor([Math.max(0, cx - 1), cy]); e.preventDefault(); }
    if (e.key === 'ArrowRight') { setCursor([Math.min(puzzle.n - 1, cx + 1), cy]); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setCursor([cx, Math.max(0, cy - 1)]); e.preventDefault(); }
    if (e.key === 'ArrowDown') { setCursor([cx, Math.min(puzzle.n - 1, cy + 1)]); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { tap(cx, cy, e.shiftKey); e.preventDefault(); }
  }, [cursor, cells, puzzle, paused, won]);

  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div data-testid="akari-board" data-size={puzzle.n} data-bulbs={bulbs.size} data-won={won ? '1' : '0'}>
      <Hud items={[['Size', `${puzzle.n}×${puzzle.n}`], ['Bulbs', bulbs.size], ['Time', time], ['Solved', Math.max(best, winsRef.current)]]}>
        {[7, 9, 11].map((n) => (
          <button key={n} type="button" aria-pressed={size === n} onClick={() => newPuzzle(n)}
            className={`btn-secondary !px-3 !py-2 ${size === n ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>
            {n === 7 ? 'Easy 7' : n === 9 ? 'Medium 9' : 'Hard 11'}
          </button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newPuzzle(size)}><RotateCcw size={15} /> New</button>
      </Hud>

      <div className="relative mx-auto w-full max-w-[520px]">
        <div className="grid gap-1 rounded-2xl bg-neutral-800 p-2 shadow-inner dark:bg-neutral-950"
          style={{ gridTemplateColumns: `repeat(${puzzle.n}, minmax(0,1fr))` }} role="grid" aria-label="Akari board">
          {Array.from({ length: puzzle.n * puzzle.n }, (_, i) => {
            const x = i % puzzle.n, y = Math.floor(i / puzzle.n);
            const clue = puzzle.walls.get(key(x, y));
            const isWall = clue !== undefined;
            const state = cells[i];
            const isLit = lit.has(key(x, y));
            const isBad = badBulbs.has(key(x, y));
            const ws = isWall ? wallState(x, y) : 'open';
            return (
              <button key={i} type="button" data-cell={`${x},${y}`} disabled={isWall}
                aria-label={isWall ? `Wall${clue >= 0 ? ` needing ${clue} bulbs` : ''}` : `${x + 1},${y + 1}${state === 1 ? ' bulb' : state === 2 ? ' crossed' : ''}${isLit ? ' lit' : ' dark'}`}
                onClick={() => tap(x, y, false)}
                onContextMenu={(e) => { e.preventDefault(); tap(x, y, true); }}
                className={`relative aspect-square rounded-md text-lg font-black transition sm:text-xl ${isWall
                  ? ws === 'ok' ? 'bg-emerald-700 text-white' : ws === 'bad' ? 'bg-red-800 text-white' : 'bg-neutral-950 text-amber-300'
                  : isBad ? 'bg-red-300 dark:bg-red-900'
                  : isLit ? 'bg-amber-200 dark:bg-amber-300/80'
                  : 'bg-neutral-100 hover:bg-amber-100 dark:bg-neutral-800 dark:hover:bg-neutral-700'} ${cursor[0] === x && cursor[1] === y ? 'ring-2 ring-violet-500 ring-inset' : ''}`}>
                {isWall ? (clue >= 0 ? clue : '') : state === 1 ? '💡' : state === 2 ? <span className="text-neutral-400">✕</span> : ''}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60 text-2xl font-black text-white">⏸ Paused</div>}
      </div>

      <p data-testid="akari-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={16} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={check}>Check</button>
        {won && <button type="button" className="btn-primary" onClick={() => newPuzzle(size)}>Next puzzle</button>}
      </div>
      <p className="mx-auto mt-3 max-w-xl text-center text-sm opacity-70">A bulb lights its whole row and column until a wall. No two bulbs may shine on each other, every white cell must be lit, and a numbered wall touches exactly that many bulbs. Right-click (or Shift+Enter) marks ✕.</p>
    </div>
  );
}
