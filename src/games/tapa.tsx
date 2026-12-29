import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Tapa — paint a single connected wall of black cells. Number clues tell you
// the lengths of consecutive black runs in the eight surrounding cells, in
// order (a gap of at least one white cell separates runs). No 2×2 area may
// be all black, clue cells stay white, and the wall must be one connected
// group. Puzzles are generated from a real wall, so a solution always
// exists; any wall satisfying every clue wins.
interface Puzzle { n: number; solution: boolean[]; clues: Map<number, number[]> }
const DIRS8 = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]] as const;
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function clueSequence(n: number, black: boolean[], x: number, y: number): number[] {
  const ring = DIRS8.map(([dx, dy]) => {
    const nx = x + dx, ny = y + dy;
    return nx >= 0 && nx < n && ny >= 0 && ny < n && black[ny * n + nx];
  });
  if (!ring.some(Boolean)) return [0];
  // Rotate so we start at a white cell, then measure black runs.
  const start = ring.findIndex((v) => !v);
  const runs: number[] = [];
  let run = 0;
  for (let i = 0; i < 8; i++) {
    const v = ring[(start + i) % 8];
    if (v) run++;
    else if (run) { runs.push(run); run = 0; }
  }
  if (run) runs.push(run);
  return runs.sort((a, b) => b - a);
}
function creates2x2(n: number, black: boolean[], x: number, y: number): boolean {
  for (const [ox, oy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const) {
    const cells = [[x + ox, y + oy], [x + ox + 1, y + oy], [x + ox, y + oy + 1], [x + ox + 1, y + oy + 1]];
    if (cells.every(([cx, cy]) => cx >= 0 && cx < n && cy >= 0 && cy < n && (black[cy * n + cx] || (cx === x && cy === y)))) return true;
  }
  return false;
}
function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 80; attempt++) {
    const black = Array(n * n).fill(false) as boolean[];
    const start = Math.floor(Math.random() * n * n);
    black[start] = true;
    let count = 1;
    const target = Math.round(n * n * (0.34 + Math.random() * 0.06));
    let guard = 0;
    while (count < target && guard++ < 4000) {
      const frontier: number[] = [];
      black.forEach((v, i) => {
        if (!v) return;
        const x = i % n, y = Math.floor(i / n);
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && nx < n && ny >= 0 && ny < n && !black[ny * n + nx]) frontier.push(ny * n + nx);
        }
      });
      if (!frontier.length) break;
      const pick = frontier[Math.floor(Math.random() * frontier.length)];
      const x = pick % n, y = Math.floor(pick / n);
      if (creates2x2(n, black, x, y)) continue;
      black[pick] = true;
      count++;
    }
    if (count < target * 0.82) continue;
    // Choose clue cells among the white cells.
    const clues = new Map<number, number[]>();
    const density = n === 6 ? 0.55 : n === 8 ? 0.48 : 0.43;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (black[i]) continue;
      const seq = clueSequence(n, black, x, y);
      const p = seq[0] === 0 ? density * 0.45 : density;
      if (Math.random() < p) clues.set(i, seq);
    }
    if (clues.size < n) continue;
    return { n, solution: black, clues };
  }
  // Defensive fallback: a simple ring wall (never expected in practice).
  const black = Array(n * n).fill(false) as boolean[];
  for (let i = 1; i < n - 1; i++) { black[n + i] = true; black[(n - 2) * n + i] = true; black[i * n + 1] = true; black[i * n + n - 2] = true; }
  const clues = new Map<number, number[]>();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    if (!black[i] && (x + y) % 2 === 0) clues.set(i, clueSequence(n, black, x, y));
  }
  return { n, solution: black, clues };
}

type CellState = 0 | 1 | 2; // unknown, black, white dot
function validate(puzzle: Puzzle, cells: CellState[]): { won: boolean; problems: string[] } {
  const { n, clues } = puzzle;
  const problems: string[] = [];
  const black = cells.map((c) => c === 1);
  let decided = 0;
  cells.forEach((c, i) => { if (clues.has(i) || c !== 0) decided++; });
  // 2×2 blocks
  let blocks = 0;
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    if (black[y * n + x] && black[y * n + x + 1] && black[(y + 1) * n + x] && black[(y + 1) * n + x + 1]) blocks++;
  }
  if (blocks) problems.push(`${blocks} all-black 2×2 block${blocks > 1 ? 's' : ''}`);
  const allDecided = decided === n * n;
  if (allDecided) {
    // connectivity of the wall
    const blacks = black.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    if (!blacks.length) problems.push('the wall is empty');
    else {
      const seen = new Set([blacks[0]]);
      const queue = [blacks[0]];
      while (queue.length) {
        const cur = queue.pop()!;
        const x = cur % n, y = Math.floor(cur / n);
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx, ny = y + dy;
          const ni = ny * n + nx;
          if (nx >= 0 && nx < n && ny >= 0 && ny < n && black[ni] && !seen.has(ni)) { seen.add(ni); queue.push(ni); }
        }
      }
      if (seen.size !== blacks.length) problems.push('the black wall is not one connected group');
    }
    let badClues = 0;
    clues.forEach((seq, i) => {
      const actual = clueSequence(n, black, i % n, Math.floor(i / n));
      if (actual.join(',') !== seq.join(',')) badClues++;
    });
    if (badClues) problems.push(`${badClues} clue${badClues > 1 ? 's do' : ' does'} not match`);
  }
  return { won: allDecided && problems.length === 0, problems };
}

export default function Tapa() {
  const [size, setSize] = useState(8);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(8));
  const [cells, setCells] = useState<CellState[]>(() => Array(64).fill(0));
  const [mode, setMode] = useState<'black' | 'white'>('black');
  const [cursor, setCursor] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [message, setMessage] = useState('Paint the black wall. Clue numbers = black run lengths around that cell.');
  const { best, submit } = useHighScore('tapa-wins');
  const winsRef = useRef(best);
  const decided = useMemo(() => cells.filter((c, i) => puzzle.clues.has(i) || c !== 0).length, [cells, puzzle]);
  const blacks = cells.filter((c) => c === 1).length;

  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const apply = useCallback((next: CellState[]) => {
    setCells(next);
    const result = validate(puzzle, next);
    if (result.won && !won) {
      setWon(true);
      winsRef.current += 1;
      submit(winsRef.current);
      sfx.win();
      setMessage(`🎉 Wall complete in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} — one connected wall, every clue satisfied!`);
    }
  }, [puzzle, won, seconds, submit]);

  const newPuzzle = useCallback((n: number) => {
    setSize(n);
    setPuzzle(generate(n));
    setCells(Array(n * n).fill(0));
    setSeconds(0); setWon(false); setPaused(false); setCursor(0);
    setMessage('New puzzle — paint the black wall.');
  }, []);

  const tap = (i: number, force?: CellState) => {
    if (paused || won || puzzle.clues.has(i)) return;
    setCursor(i);
    const next = [...cells];
    if (force !== undefined) next[i] = next[i] === force ? 0 : force;
    else if (mode === 'black') next[i] = next[i] === 1 ? 0 : 1;
    else next[i] = next[i] === 2 ? 0 : 2;
    sfx.click();
    apply(next);
  };
  const hint = () => {
    if (paused || won) return;
    const next = [...cells];
    for (let i = 0; i < cells.length; i++) {
      if (puzzle.clues.has(i)) continue;
      const correct: CellState = puzzle.solution[i] ? 1 : 2;
      if (next[i] !== correct) {
        next[i] = correct;
        setCursor(i);
        setMessage(correct === 1 ? 'Hint: this cell is part of the wall. ⬛' : 'Hint: this cell stays white. ·');
        sfx.score();
        apply(next);
        return;
      }
    }
    setMessage('Everything matches a solution — check the clues.');
  };
  const check = () => {
    const result = validate(puzzle, cells);
    if (result.won) setMessage('🎉 Solved!');
    else if (result.problems.length) setMessage(`⚠️ ${result.problems.join('; ')}.`);
    else setMessage(`So far so good — ${decided}/${puzzle.n * puzzle.n} cells decided.`);
    sfx.click();
  };

  useKeys((e) => {
    const n = puzzle.n;
    const x = cursor % n, y = Math.floor(cursor / n);
    if (e.key === 'ArrowLeft') { setCursor(y * n + Math.max(0, x - 1)); e.preventDefault(); }
    if (e.key === 'ArrowRight') { setCursor(y * n + Math.min(n - 1, x + 1)); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setCursor(Math.max(0, y - 1) * n + x); e.preventDefault(); }
    if (e.key === 'ArrowDown') { setCursor(Math.min(n - 1, y + 1) * n + x); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { tap(cursor, e.shiftKey ? 2 : 1); e.preventDefault(); }
  }, [cursor, cells, puzzle, paused, won, mode]);

  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div data-testid="tapa-board" data-size={puzzle.n} data-decided={decided} data-blacks={blacks} data-won={won ? '1' : '0'}>
      <Hud items={[['Size', `${puzzle.n}×${puzzle.n}`], ['Decided', `${decided}/${puzzle.n * puzzle.n}`], ['Wall cells', blacks], ['Time', time], ['Solved', Math.max(best, winsRef.current)]]}>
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
        <div className="grid gap-1 rounded-2xl bg-neutral-800 p-2 shadow-inner dark:bg-neutral-950"
          style={{ gridTemplateColumns: `repeat(${puzzle.n}, minmax(0,1fr))` }} role="grid" aria-label="Tapa board">
          {cells.map((state, i) => {
            const clue = puzzle.clues.get(i);
            const isClue = clue !== undefined;
            return (
              <button key={i} type="button" data-cell={i} disabled={isClue}
                aria-label={isClue ? `Clue ${clue.join(' ')}` : `Cell ${(i % puzzle.n) + 1},${Math.floor(i / puzzle.n) + 1}${state === 1 ? ' black' : state === 2 ? ' white' : ''}`}
                onClick={() => tap(i)}
                onContextMenu={(e) => { e.preventDefault(); tap(i, 2); }}
                className={`grid aspect-square place-items-center rounded-md font-black transition ${isClue
                  ? 'bg-amber-100 text-neutral-900 dark:bg-amber-200'
                  : state === 1 ? 'bg-neutral-950 ring-1 ring-neutral-600'
                  : state === 2 ? 'bg-neutral-100 dark:bg-neutral-700'
                  : 'bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700'} ${cursor === i ? 'ring-2 ring-violet-500 ring-inset' : ''}`}>
                {isClue
                  ? <span className={clue.length > 2 ? 'text-[10px] leading-tight sm:text-xs' : 'text-sm sm:text-base'}>{clue.join(' ')}</span>
                  : state === 2 ? <span className="text-neutral-400">·</span> : ''}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60 text-2xl font-black text-white">⏸ Paused</div>}
      </div>

      <p className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" aria-pressed={mode === 'black'} onClick={() => setMode('black')}
          className={`btn-secondary ${mode === 'black' ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>⬛ Paint black</button>
        <button type="button" aria-pressed={mode === 'white'} onClick={() => setMode('white')}
          className={`btn-secondary ${mode === 'white' ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>· Mark white</button>
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={16} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={check}>Check</button>
        {won && <button type="button" className="btn-primary" onClick={() => newPuzzle(size)}>Next puzzle</button>}
      </div>
      <p className="mx-auto mt-3 max-w-xl text-center text-sm opacity-70">
        Clue numbers list the lengths of consecutive black runs in the eight cells around the clue, in order —
        “3 1” means a run of three blacks and a single black, separated by white. The wall is one connected group,
        no 2×2 square is all black, and clue cells stay white. Right-click marks white.
      </p>
    </div>
  );
}
