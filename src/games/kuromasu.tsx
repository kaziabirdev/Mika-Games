import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Kuromasu (Kurodoko) — shade cells black so every numbered cell sees
// exactly that many white cells (including itself) in its row and column,
// black cells never touch side-by-side, and all white cells stay connected.
// Puzzles are generated from a valid shading; any valid shading wins.
interface Puzzle { n: number; clues: Map<string, number>; solutionBlack: Set<string> }
const key = (x: number, y: number) => `${x},${y}`;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function whitesConnected(n: number, black: Set<string>): boolean {
  const whites: string[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!black.has(key(x, y))) whites.push(key(x, y));
  if (!whites.length) return false;
  const seen = new Set([whites[0]]);
  const queue = [whites[0]];
  while (queue.length) {
    const [x, y] = queue.pop()!.split(',').map(Number);
    for (const [dx, dy] of DIRS) {
      const k = key(x + dx, y + dy);
      if (x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n && !black.has(k) && !seen.has(k)) {
        seen.add(k); queue.push(k);
      }
    }
  }
  return seen.size === whites.length;
}
function visibleCount(n: number, black: Set<string>, x: number, y: number): number {
  let count = 1;
  for (const [dx, dy] of DIRS) {
    let cx = x + dx, cy = y + dy;
    while (cx >= 0 && cx < n && cy >= 0 && cy < n && !black.has(key(cx, cy))) {
      count++; cx += dx; cy += dy;
    }
  }
  return count;
}

function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 200; attempt++) {
    const black = new Set<string>();
    const cells: [number, number][] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) cells.push([x, y]);
    cells.sort(() => Math.random() - 0.5);
    const target = Math.floor(n * n * 0.21);
    for (const [x, y] of cells) {
      if (black.size >= target) break;
      if (DIRS.some(([dx, dy]) => black.has(key(x + dx, y + dy)))) continue;
      black.add(key(x, y));
      if (!whitesConnected(n, black)) black.delete(key(x, y));
    }
    if (black.size < target * 0.75) continue;
    const clues = new Map<string, number>();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (black.has(key(x, y))) continue;
      if (Math.random() < 0.42) clues.set(key(x, y), visibleCount(n, black, x, y));
    }
    if (clues.size < n) continue;
    return { n, clues, solutionBlack: black };
  }
  return { n, clues: new Map([[key(0, 0), 2 * n - 1]]), solutionBlack: new Set() };
}

type CellState = 0 | 1 | 2; // unknown, black, marked white (dot)
export default function Kuromasu() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [cells, setCells] = useState<CellState[]>(() => Array(36).fill(0));
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [message, setMessage] = useState('Tap to shade black, tap again for a white dot, again to clear. Numbered cells are always white.');
  const { best, submit } = useHighScore('kuromasu-wins');
  const winsRef = useRef(best);

  const black = useMemo(() => {
    const set = new Set<string>();
    cells.forEach((c, i) => { if (c === 1) set.add(key(i % puzzle.n, Math.floor(i / puzzle.n))); });
    return set;
  }, [cells, puzzle]);
  const adjacentBad = useMemo(() => {
    const bad = new Set<string>();
    black.forEach((b) => {
      const [x, y] = b.split(',').map(Number);
      for (const [dx, dy] of DIRS) if (black.has(key(x + dx, y + dy))) { bad.add(b); bad.add(key(x + dx, y + dy)); }
    });
    return bad;
  }, [black]);

  const clueState = useCallback((x: number, y: number, cellsNow: CellState[]): 'ok' | 'bad' | 'open' => {
    const clue = puzzle.clues.get(key(x, y));
    if (clue === undefined) return 'open';
    const blackNow = new Set<string>();
    cellsNow.forEach((c, i) => { if (c === 1) blackNow.add(key(i % puzzle.n, Math.floor(i / puzzle.n))); });
    // Minimum visible: count until first black/edge using current blacks.
    const minVisible = visibleCount(puzzle.n, blackNow, x, y);
    // Maximum visible: also stop at cells that must be white? Unknowns could
    // all turn white, so max = minVisible. Instead bound by: cells already
    // forced white (dots/clues) in line beyond a possible black are not
    // guaranteed visible. Use: if minVisible < clue, need some unknowns to
    // stay white — possible unless every path is blocked by dots... keep it
    // simple and honest: bad only when already over, or when even turning
    // every unknown white cannot reach the clue.
    if (minVisible > clue) return 'bad';
    // Cells that are definitely white in each direction before any unknown:
    let guaranteed = 1;
    for (const [dx, dy] of DIRS) {
      let cx = x + dx, cy = y + dy;
      while (cx >= 0 && cx < puzzle.n && cy >= 0 && cy < puzzle.n) {
        const c = cellsNow[cy * puzzle.n + cx];
        if (c === 1) break;
        if (c === 2 || puzzle.clues.has(key(cx, cy))) { guaranteed++; cx += dx; cy += dy; continue; }
        break;
      }
    }
    if (guaranteed > clue) return 'bad';
    return minVisible === clue ? 'ok' : 'open';
  }, [puzzle]);

  const checkWin = useCallback((cellsNow: CellState[]): boolean => {
    const blackNow = new Set<string>();
    cellsNow.forEach((c, i) => { if (c === 1) blackNow.add(key(i % puzzle.n, Math.floor(i / puzzle.n))); });
    for (const b of blackNow) {
      const [x, y] = b.split(',').map(Number);
      if (DIRS.some(([dx, dy]) => blackNow.has(key(x + dx, y + dy)))) return false;
    }
    if (!whitesConnected(puzzle.n, blackNow)) return false;
    for (const [k, clue] of puzzle.clues) {
      const [x, y] = k.split(',').map(Number);
      if (visibleCount(puzzle.n, blackNow, x, y) !== clue) return false;
    }
    // Every non-clue cell must be decided? No — unknown counts as white, but
    // require the player to have shaded at least the solution count minus 2
    // so an untouched board with lucky clues cannot "win" instantly.
    return blackNow.size >= Math.max(1, puzzle.solutionBlack.size - 2);
  }, [puzzle]);

  const applyCells = useCallback((next: CellState[]) => {
    setCells(next);
    if (!won && checkWin(next)) {
      setWon(true);
      winsRef.current += 1; submit(winsRef.current);
      sfx.win();
      setMessage(`🎉 Solved in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}! Every number sees exactly right.`);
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
    setMessage('New puzzle — shade cells black.');
  }, []);

  const tap = (x: number, y: number) => {
    if (paused || won || puzzle.clues.has(key(x, y))) return;
    setCursor([x, y]);
    const next = [...cells];
    const i = y * puzzle.n + x;
    next[i] = ((next[i] + 1) % 3) as CellState;
    sfx.click();
    applyCells(next);
  };

  const hint = () => {
    if (paused || won) return;
    const next = [...cells];
    // Fix a wrong black first, else shade a missing solution black, else dot a white.
    const wrongBlack = [...black].find((b) => !puzzle.solutionBlack.has(b));
    if (wrongBlack) {
      const [x, y] = wrongBlack.split(',').map(Number);
      next[y * puzzle.n + x] = 2;
      setCursor([x, y]);
      setMessage('Hint: this cell must stay white — dotted.');
    } else {
      const missing = [...puzzle.solutionBlack].find((b) => !black.has(b));
      if (missing) {
        const [x, y] = missing.split(',').map(Number);
        next[y * puzzle.n + x] = 1;
        setCursor([x, y]);
        setMessage('Hint: shade this cell black. ⬛');
      } else {
        setMessage('All solution blacks are shaded — check connectivity and numbers.');
        return;
      }
    }
    sfx.score();
    applyCells(next);
  };

  const check = () => {
    if (adjacentBad.size) { setMessage('⚠️ Black cells are touching side-by-side (red).'); return; }
    const badClues = [...puzzle.clues.keys()].filter((k) => { const [x, y] = k.split(',').map(Number); return clueState(x, y, cells) === 'bad'; }).length;
    if (badClues) { setMessage(`⚠️ ${badClues} numbered cell(s) already see too many whites.`); return; }
    if (!whitesConnected(puzzle.n, black)) { setMessage('⚠️ White cells are split into separate regions.'); return; }
    const okClues = [...puzzle.clues.keys()].filter((k) => { const [x, y] = k.split(',').map(Number); return clueState(x, y, cells) === 'ok'; }).length;
    setMessage(`No rule broken yet. ${okClues}/${puzzle.clues.size} numbers satisfied, ${black.size} cells shaded.`);
    sfx.click();
  };

  useKeys((e) => {
    const [cx, cy] = cursor;
    if (e.key === 'ArrowLeft') { setCursor([Math.max(0, cx - 1), cy]); e.preventDefault(); }
    if (e.key === 'ArrowRight') { setCursor([Math.min(puzzle.n - 1, cx + 1), cy]); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setCursor([cx, Math.max(0, cy - 1)]); e.preventDefault(); }
    if (e.key === 'ArrowDown') { setCursor([cx, Math.min(puzzle.n - 1, cy + 1)]); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { tap(cx, cy); e.preventDefault(); }
  }, [cursor, cells, puzzle, paused, won]);

  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div data-testid="kuromasu-board" data-size={puzzle.n} data-black={black.size} data-won={won ? '1' : '0'}>
      <Hud items={[['Size', `${puzzle.n}×${puzzle.n}`], ['Shaded', black.size], ['Time', time], ['Solved', Math.max(best, winsRef.current)]]}>
        {[6, 8, 10].map((n) => (
          <button key={n} type="button" aria-pressed={size === n} onClick={() => newPuzzle(n)}
            className={`btn-secondary !px-3 !py-2 ${size === n ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>
            {n === 6 ? 'Easy 6' : n === 8 ? 'Medium 8' : 'Hard 10'}
          </button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newPuzzle(size)}><RotateCcw size={15} /> New</button>
      </Hud>

      <div className="relative mx-auto w-full max-w-[520px]">
        <div className="grid gap-1 rounded-2xl bg-neutral-300 p-2 shadow-inner dark:bg-neutral-700"
          style={{ gridTemplateColumns: `repeat(${puzzle.n}, minmax(0,1fr))` }} role="grid" aria-label="Kuromasu board">
          {Array.from({ length: puzzle.n * puzzle.n }, (_, i) => {
            const x = i % puzzle.n, y = Math.floor(i / puzzle.n);
            const clue = puzzle.clues.get(key(x, y));
            const state = cells[i];
            const cs = clue !== undefined ? clueState(x, y, cells) : 'open';
            return (
              <button key={i} type="button" data-cell={`${x},${y}`} disabled={clue !== undefined}
                aria-label={clue !== undefined ? `Number ${clue}` : `${x + 1},${y + 1}${state === 1 ? ' black' : state === 2 ? ' white dot' : ''}`}
                onClick={() => tap(x, y)}
                className={`relative aspect-square rounded-md text-lg font-black transition sm:text-xl ${clue !== undefined
                  ? cs === 'ok' ? 'bg-emerald-200 text-emerald-900 dark:bg-emerald-800 dark:text-emerald-100'
                    : cs === 'bad' ? 'bg-red-300 text-red-900 dark:bg-red-900 dark:text-red-100'
                    : 'bg-amber-100 text-neutral-900 dark:bg-amber-200'
                  : state === 1
                    ? adjacentBad.has(key(x, y)) ? 'bg-red-800' : 'bg-neutral-900 dark:bg-black'
                    : 'bg-white hover:bg-violet-100 dark:bg-neutral-800 dark:hover:bg-neutral-700'} ${cursor[0] === x && cursor[1] === y ? 'ring-2 ring-violet-500 ring-inset' : ''}`}>
                {clue !== undefined ? clue : state === 2 ? <span className="text-violet-500">•</span> : ''}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60 text-2xl font-black text-white">⏸ Paused</div>}
      </div>

      <p data-testid="kuromasu-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={16} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={check}>Check</button>
        {won && <button type="button" className="btn-primary" onClick={() => newPuzzle(size)}>Next puzzle</button>}
      </div>
      <p className="mx-auto mt-3 max-w-xl text-center text-sm opacity-70">A number counts the white cells it can see up/down/left/right, including itself, until a black cell or the edge. Black cells never touch side-by-side, and all white cells must connect into one region.</p>
    </div>
  );
}
