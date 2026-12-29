import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Takuzu / Binary Puzzle: fill 0s and 1s — equal numbers per row/column,
// never three in a row, and every row/column unique. Generated with a
// solver so each puzzle has exactly one solution.
type Cell = -1 | 0 | 1;
function validPartial(g: Cell[], n: number): boolean {
  const lines: Cell[][] = [];
  for (let r = 0; r < n; r++) lines.push(g.slice(r * n, r * n + n));
  for (let c = 0; c < n; c++) lines.push(Array.from({ length: n }, (_, r) => g[r * n + c]));
  for (const line of lines) {
    const ones = line.filter((v) => v === 1).length;
    const zeros = line.filter((v) => v === 0).length;
    if (ones > n / 2 || zeros > n / 2) return false;
    for (let i = 0; i + 2 < n; i++) if (line[i] !== -1 && line[i] === line[i + 1] && line[i] === line[i + 2]) return false;
  }
  const rows = lines.slice(0, n).filter((l) => l.every((v) => v !== -1)).map((l) => l.join(''));
  const cols = lines.slice(n).filter((l) => l.every((v) => v !== -1)).map((l) => l.join(''));
  return new Set(rows).size === rows.length && new Set(cols).size === cols.length;
}
function countSolutions(g: Cell[], n: number, cap = 2): number {
  const idx = g.indexOf(-1);
  if (idx === -1) return validPartial(g, n) ? 1 : 0;
  let total = 0;
  for (const v of [0, 1] as const) {
    g[idx] = v;
    if (validPartial(g, n)) total += countSolutions(g, n, cap);
    g[idx] = -1;
    if (total >= cap) return total;
  }
  return total;
}
function solveOne(g: Cell[], n: number): Cell[] | null {
  const idx = g.indexOf(-1);
  if (idx === -1) return validPartial(g, n) ? [...g] : null;
  const order = Math.random() < 0.5 ? [0, 1] : [1, 0];
  for (const v of order as (0 | 1)[]) {
    g[idx] = v;
    if (validPartial(g, n)) { const r = solveOne(g, n); if (r) return r; }
    g[idx] = -1;
  }
  return null;
}
function generate(n: number): { puzzle: Cell[]; solution: Cell[] } {
  const solution = solveOne(Array(n * n).fill(-1), n)!;
  const puzzle = [...solution];
  const cells = Array.from({ length: n * n }, (_, i) => i).sort(() => Math.random() - 0.5);
  for (const i of cells) {
    const keep = puzzle[i];
    puzzle[i] = -1;
    if (countSolutions([...puzzle], n) !== 1) puzzle[i] = keep;
  }
  return { puzzle, solution };
}

export default function Takuzu() {
  const [size, setSize] = useState(6);
  const [game, setGame] = useState(() => generate(6));
  const [grid, setGrid] = useState<Cell[]>(game.puzzle);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [msg, setMsg] = useState('Tap a cell to cycle empty → 0 → 1. Equal 0s and 1s in every row and column!');
  const started = useRef(Date.now());
  const { best, submit } = useHighScore('takuzu');
  const n = size;
  const given = useMemo(() => new Set(game.puzzle.map((v, i) => (v !== -1 ? i : -1)).filter((v) => v >= 0)), [game]);
  const filled = grid.filter((v) => v !== -1).length;
  const won = filled === n * n && grid.every((v, i) => v === game.solution[i]);
  const score = Math.max(100, n * 160 - hints * 50 - mistakes * 25);

  const newGame = (sz: number) => {
    const g = generate(sz);
    setSize(sz); setGame(g); setGrid(g.puzzle); setHints(0); setMistakes(0); setPaused(false); started.current = Date.now();
    setMsg(`${sz}×${sz} puzzle — exactly one solution. No three identical in a row, rows and columns all unique.`);
  };
  const tap = (i: number) => {
    if (paused || won || given.has(i)) return;
    const next: Cell = grid[i] === -1 ? 0 : grid[i] === 0 ? 1 : -1;
    const ng = [...grid]; ng[i] = next; setGrid(ng);
    if (next !== -1 && next !== game.solution[i]) { setMistakes((m) => m + 1); sfx.hit(); }
    else sfx.click();
    if (ng.every((v, j) => v === game.solution[j])) { submit(score); sfx.win(); }
  };
  const hint = () => {
    const i = grid.findIndex((v, j) => v !== game.solution[j]);
    if (i < 0) return;
    const ng = [...grid]; ng[i] = game.solution[i]; setGrid(ng); setHints((h) => h + 1);
    setMsg('Hint placed (−50).'); sfx.click();
    if (ng.every((v, j) => v === game.solution[j])) { submit(Math.max(100, score - 50)); sfx.win(); }
  };
  const lineState = (line: Cell[]) => {
    const ones = line.filter((v) => v === 1).length, zeros = line.filter((v) => v === 0).length;
    return { ones, zeros, bad: ones > n / 2 || zeros > n / 2 || line.some((v, i) => i + 2 < n && v !== -1 && v === line[i + 1] && v === line[i + 2]) };
  };
  return (
    <div data-testid="takuzu-board" data-filled={filled} data-won={won ? 1 : 0} data-size={n}>
      <Hud items={[['Size', `${n}×${n}`], ['Filled', `${filled}/${n * n}`], ['Hints', hints], ['Mistakes', mistakes], ['Best', best]]}>
        {[6, 8].map((sz) => <button key={sz} type="button" className={size === sz ? 'btn-primary' : 'btn-secondary'} onClick={() => newGame(sz)}>{sz}×{sz}</button>)}
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">
        {paused ? 'Paused.' : won ? `🎉 Solved in ${Math.round((Date.now() - started.current) / 1000)}s! Score ${score}.` : msg}
      </p>
      <div className="mx-auto w-full max-w-[440px]">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${n + 1}, minmax(0,1fr))` }}>
          {Array.from({ length: n }, (_, r) => {
            const row = grid.slice(r * n, r * n + n);
            const st = lineState(row);
            return [
              ...row.map((v, c) => {
                const i = r * n + c;
                const wrong = v !== -1 && !given.has(i) && v !== game.solution[i];
                return (
                  <button key={i} type="button" data-cell={i} aria-label={`Cell ${r + 1},${c + 1} ${v === -1 ? 'empty' : v}${given.has(i) ? ' given' : ''}`} onClick={() => tap(i)}
                    className={`aspect-square rounded-lg text-2xl font-black shadow-sm transition ${v === 1 ? 'bg-indigo-600 text-white' : v === 0 ? 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-100' : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800'} ${given.has(i) ? 'ring-2 ring-neutral-400' : ''} ${wrong ? 'outline outline-2 outline-red-400' : ''}`}>
                    {v === -1 ? '' : v}
                  </button>
                );
              }),
              <div key={`r${r}`} className={`grid place-items-center text-xs font-bold ${st.bad ? 'text-red-500' : 'opacity-55'}`}>{st.zeros}·{st.ones}</div>,
            ];
          })}
          {Array.from({ length: n }, (_, c) => {
            const col = Array.from({ length: n }, (_, r) => grid[r * n + c]);
            const st = lineState(col);
            return <div key={`c${c}`} className={`grid place-items-center py-1 text-xs font-bold ${st.bad ? 'text-red-500' : 'opacity-55'}`}>{st.zeros}·{st.ones}</div>;
          })}
          <div />
        </div>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Side counts show 0s·1s per line ({n / 2} each when complete). Ringed cells are givens. Red outline = wrong value.</p>
    </div>
  );
}
