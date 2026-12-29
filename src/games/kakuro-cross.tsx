import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Kakuro Cross: cross-shaped Kakuro variant — fill white cells with 1-9 so every run sums to its clue and no
// digit repeats inside a run. Three levels are digit-permutations / mirrors
// of a hand-verified base puzzle; clues are computed from the solution and
// the win check is rule-based, so any valid filling wins.
const MASK = [
  'BBBBBBB',
  'B..B..B',
  'B.....B',
  'BB...BB',
  'B.....B',
  'B..B..B',
  'BBBBBBB',
];
const SOLUTION = [
  [0, 0, 0, 0, 0, 0, 0],
  [0, 2, 4, 0, 9, 2, 0],
  [0, 6, 8, 3, 2, 1, 0],
  [0, 0, 3, 5, 6, 0, 0],
  [0, 9, 7, 1, 8, 2, 0],
  [0, 8, 6, 0, 7, 8, 0],
  [0, 0, 0, 0, 0, 0, 0],
];
const N = 7;
interface Run { cells: [number, number][]; sum: number; dir: 'across' | 'down'; clueAt: [number, number] }

function buildLevel(level: number) {
  // level 1: base; 2: digit permutation; 3: mirrored + permutation
  const perm = [0, 5, 9, 2, 7, 1, 8, 3, 6, 4];
  const mask: string[][] = MASK.map((r) => r.split(''));
  const sol = SOLUTION.map((r) => [...r]);
  if (level >= 2) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (sol[y][x]) sol[y][x] = perm[sol[y][x]];
  if (level >= 3) {
    for (let y = 0; y < N; y++) { mask[y].reverse(); sol[y].reverse(); }
  }
  const runs: Run[] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (mask[y][x] !== 'B') continue;
    // across run starting right of this black cell
    if (x + 1 < N && mask[y][x + 1] === '.') {
      const cells: [number, number][] = [];
      let cx = x + 1;
      while (cx < N && mask[y][cx] === '.') { cells.push([cx, y]); cx++; }
      if (cells.length >= 2) runs.push({ cells, sum: cells.reduce((a, [cx2, cy2]) => a + sol[cy2][cx2], 0), dir: 'across', clueAt: [x, y] });
    }
    if (y + 1 < N && mask[y + 1][x] === '.') {
      const cells: [number, number][] = [];
      let cy = y + 1;
      while (cy < N && mask[cy][x] === '.') { cells.push([x, cy]); cy++; }
      if (cells.length >= 2) runs.push({ cells, sum: cells.reduce((a, [cx2, cy2]) => a + sol[cy2][cx2], 0), dir: 'down', clueAt: [x, y] });
    }
  }
  return { mask, sol, runs };
}

export default function KakuroCross() {
  const [level, setLevel] = useState(1);
  const puzzle = useMemo(() => buildLevel(level), [level]);
  const [values, setValues] = useState<number[]>(() => Array(N * N).fill(0));
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [hints, setHints] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const { best, submit } = useHighScore('kakuro-cross-wins');
  const winsRef = useRef(0);

  const reset = (lv: number) => {
    setLevel(lv); setValues(Array(N * N).fill(0)); setSelected(null);
    setHints(0); setSeconds(0); setPaused(false); setWon(false);
  };
  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    for (const run of puzzle.runs) {
      const vals = run.cells.map(([x, y]) => values[y * N + x]);
      const filled = vals.filter((v) => v !== 0);
      const dup = filled.length !== new Set(filled).size;
      const sum = filled.reduce((a, b) => a + b, 0);
      const over = sum > run.sum || (filled.length === run.cells.length && sum !== run.sum);
      if (dup || over) run.cells.forEach(([x, y]) => { if (values[y * N + x]) bad.add(y * N + x); });
    }
    return bad;
  }, [values, puzzle]);

  const filledCount = values.filter((v) => v !== 0).length;
  const totalCells = puzzle.mask.flat().filter((c) => c === '.').length;

  const checkWin = (next: number[]) => {
    const complete = puzzle.runs.every((run) => {
      const vals = run.cells.map(([x, y]) => next[y * N + x]);
      return vals.every((v) => v !== 0) && new Set(vals).size === vals.length && vals.reduce((a, b) => a + b, 0) === run.sum;
    });
    if (complete && !won) {
      setWon(true); winsRef.current += 1; submit(winsRef.current); sfx.win();
    }
  };
  const place = (d: number) => {
    if (!selected || paused || won) return;
    const [x, y] = selected;
    const next = [...values]; next[y * N + x] = d;
    setValues(next); sfx.click(); checkWin(next);
    // advance to next empty white cell
    if (d !== 0) {
      for (let i = y * N + x + 1; i < N * N; i++) {
        if (puzzle.mask[Math.floor(i / N)][i % N] === '.' && next[i] === 0) { setSelected([i % N, Math.floor(i / N)]); break; }
      }
    }
  };
  const hint = () => {
    const empties: [number, number][] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (puzzle.mask[y][x] === '.' && values[y * N + x] !== puzzle.sol[y][x]) empties.push([x, y]);
    }
    if (!empties.length || paused || won) return;
    const [x, y] = empties[Math.floor(Math.random() * empties.length)];
    const next = [...values]; next[y * N + x] = puzzle.sol[y][x];
    setValues(next); setHints((h) => h + 1); setSelected([x, y]); sfx.score(); checkWin(next);
  };

  useKeys((e) => {
    if (/^[1-9]$/.test(e.key)) place(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    else if (e.key.startsWith('Arrow') && selected) {
      e.preventDefault();
      let [x, y] = selected;
      const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      for (let i = 0; i < N; i++) {
        x += dx; y += dy;
        if (x < 0 || y < 0 || x >= N || y >= N) break;
        if (puzzle.mask[y][x] === '.') { setSelected([x, y]); break; }
      }
    }
  }, [selected, values, paused, won, puzzle]);

  const clueFor = (x: number, y: number, dir: 'across' | 'down') =>
    puzzle.runs.find((r) => r.clueAt[0] === x && r.clueAt[1] === y && r.dir === dir)?.sum;

  return (
    <div>
      <Hud items={[['Filled', `${filledCount}/${totalCells}`], ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Hints', hints], ['Wins', Math.max(best, winsRef.current)]]}>
        {[1, 2, 3].map((l) => (
          <button key={l} type="button" className={`${level === l ? 'btn-primary' : 'btn-secondary'} !px-3 !py-2`} onClick={() => reset(l)}>Level {l}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}>Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => reset(level)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[500px]">
        <div data-testid="kakuro-cross-board" data-filled={filledCount} data-total={totalCells} data-won={won ? 1 : 0} data-hints={hints} className="grid grid-cols-7 gap-1 rounded-2xl bg-neutral-800 p-2 dark:bg-neutral-900">
          {puzzle.mask.map((row, y) => row.map((cell, x) => {
            if (cell === 'B') {
              const across = clueFor(x, y, 'across');
              const down = clueFor(x, y, 'down');
              return (
                <div key={`${x}-${y}`} className="relative aspect-square rounded-md bg-neutral-950 text-white">
                  {(across !== undefined || down !== undefined) && (
                    <>
                      <span className="absolute inset-0" style={{ background: 'linear-gradient(to top right, transparent 49.4%, rgba(255,255,255,.45) 49.4%, rgba(255,255,255,.45) 50.6%, transparent 50.6%)' }} />
                      {across !== undefined && <span className="absolute right-1 top-0.5 text-[13px] font-black sm:text-sm">{across}</span>}
                      {down !== undefined && <span className="absolute bottom-0.5 left-1 text-[13px] font-black sm:text-sm">{down}</span>}
                    </>
                  )}
                </div>
              );
            }
            const v = values[y * N + x];
            const isSel = selected?.[0] === x && selected?.[1] === y;
            const bad = conflicts.has(y * N + x);
            return (
              <button key={`${x}-${y}`} type="button" data-cell={`${x},${y}`} data-value={v}
                aria-label={`Cell ${x + 1},${y + 1}${v ? ` value ${v}` : ' empty'}`}
                onClick={() => setSelected([x, y])}
                className={`aspect-square rounded-md text-xl font-black transition sm:text-2xl ${isSel ? 'bg-violet-500 text-white ring-2 ring-violet-300' : bad ? 'bg-red-200 text-red-700 dark:bg-red-900/60 dark:text-red-200' : 'bg-white text-neutral-900 hover:bg-violet-100 dark:bg-neutral-100'}`}>
                {paused ? '' : v || ''}
              </button>
            );
          }))}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-xl font-black text-white">Paused</div>}
      </div>
      {won && (
        <div className="mt-4 text-center">
          <p className="mb-2 text-xl font-black">🎉 Solved in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} with {hints} hints!</p>
          {level < 3 && <button type="button" className="btn-primary" onClick={() => reset(level + 1)}>Next level</button>}
        </div>
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <button key={d} type="button" aria-label={`Place ${d}`} className="btn-secondary !px-3.5 !py-2 text-base font-black" onClick={() => place(d)}>{d}</button>
        ))}
        <button type="button" aria-label="Erase" className="btn-secondary !px-3.5 !py-2" onClick={() => place(0)}>⌫</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Top-right clue = sum of the run to its right; bottom-left = sum below. Digits 1–9, never repeated inside a run. Red cells clash.</p>
    </div>
  );
}
