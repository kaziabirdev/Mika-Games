import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Slitherlink: draw ONE loop along the grid lines. Each number tells how
// many of that cell's four sides belong to the loop. Puzzles are generated
// from a real loop, and any loop satisfying every clue wins.
type EdgeState = 0 | 1 | 2; // none, line, cross
interface Puzzle {
  n: number;
  clues: (number | null)[][];
  solutionH: boolean[][]; // (n+1) x n
  solutionV: boolean[][]; // n x (n+1)
}

function generate(n: number, reveal: number): Puzzle {
  for (let attempt = 0; attempt < 4000; attempt++) {
    // Grow a random blob of cells; its boundary is the loop.
    const inside = Array.from({ length: n }, () => Array(n).fill(false));
    const target = Math.floor(n * n * (0.34 + Math.random() * 0.22));
    let cells: [number, number][] = [[Math.floor(n / 2), Math.floor(n / 2)]];
    inside[cells[0][0]][cells[0][1]] = true;
    let count = 1;
    while (count < target) {
      const frontier: [number, number][] = [];
      for (const [r, c] of cells) {
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && !inside[nr][nc]) frontier.push([nr, nc]);
        }
      }
      if (!frontier.length) break;
      const [r, c] = frontier[Math.floor(Math.random() * frontier.length)];
      if (!inside[r][c]) { inside[r][c] = true; cells.push([r, c]); count++; }
    }
    const solutionH = Array.from({ length: n + 1 }, () => Array(n).fill(false));
    const solutionV = Array.from({ length: n }, () => Array(n + 1).fill(false));
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!inside[r][c]) continue;
      if (r === 0 || !inside[r - 1][c]) solutionH[r][c] = true;
      if (r === n - 1 || !inside[r + 1][c]) solutionH[r + 1][c] = true;
      if (c === 0 || !inside[r][c - 1]) solutionV[r][c] = true;
      if (c === n - 1 || !inside[r][c + 1]) solutionV[r][c + 1] = true;
    }
    // Boundary must be a single loop: every touched vertex has degree 2.
    const degree = Array.from({ length: n + 1 }, () => Array(n + 1).fill(0));
    let edgeCount = 0;
    solutionH.forEach((row, r) => row.forEach((v, c) => { if (v) { degree[r][c]++; degree[r][c + 1]++; edgeCount++; } }));
    solutionV.forEach((row, r) => row.forEach((v, c) => { if (v) { degree[r][c]++; degree[r + 1][c]++; edgeCount++; } }));
    if (!degree.flat().every((d) => d === 0 || d === 2)) continue;
    // Connectivity of the loop
    const start = degree.flat().findIndex((d) => d === 2);
    const seen = new Set<number>([start]);
    const stack = [start];
    while (stack.length) {
      const cur = stack.pop()!;
      const r = Math.floor(cur / (n + 1)), c = cur % (n + 1);
      const nbrs: number[] = [];
      if (c < n && solutionH[r][c]) nbrs.push(r * (n + 1) + c + 1);
      if (c > 0 && solutionH[r][c - 1]) nbrs.push(r * (n + 1) + c - 1);
      if (r < n && solutionV[r][c]) nbrs.push((r + 1) * (n + 1) + c);
      if (r > 0 && solutionV[r - 1][c]) nbrs.push((r - 1) * (n + 1) + c);
      for (const nb of nbrs) if (!seen.has(nb)) { seen.add(nb); stack.push(nb); }
    }
    if (seen.size !== edgeCount) continue; // multiple loops / hole
    const clues: (number | null)[][] = Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (_, c) => {
        const v = [solutionH[r][c], solutionH[r + 1][c], solutionV[r][c], solutionV[r][c + 1]].filter(Boolean).length;
        return Math.random() < reveal ? v : null;
      }));
    return { n, clues, solutionH, solutionV };
  }
  throw new Error('generation failed');
}

const LEVELS = [
  { name: 'Easy 5×5', n: 5, reveal: 0.88 },
  { name: 'Medium 7×7', n: 7, reveal: 0.74 },
  { name: 'Hard 9×9', n: 9, reveal: 0.6 },
];

export default function Slitherlink() {
  const [level, setLevel] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(LEVELS[0].n, LEVELS[0].reveal));
  const [hEdges, setHEdges] = useState<EdgeState[][]>(() => Array.from({ length: 6 }, () => Array(5).fill(0)));
  const [vEdges, setVEdges] = useState<EdgeState[][]>(() => Array.from({ length: 5 }, () => Array(6).fill(0)));
  const [crossMode, setCrossMode] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [moves, setMoves] = useState(0);
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const [message, setMessage] = useState('Draw one loop. Numbers count loop sides around that cell.');
  const { best, submit } = useHighScore('slitherlink-solved');
  const solvedRef = useRef(best);
  const n = puzzle.n;

  const newGame = useCallback((lv: number) => {
    const p = generate(LEVELS[lv].n, LEVELS[lv].reveal);
    setPuzzle(p);
    setHEdges(Array.from({ length: p.n + 1 }, () => Array(p.n).fill(0)));
    setVEdges(Array.from({ length: p.n }, () => Array(p.n + 1).fill(0)));
    setSeconds(0); setMoves(0); setPaused(false); setCursor([0, 0]);
    setMessage('Draw one loop. Numbers count loop sides around that cell.');
  }, []);

  const analysis = useMemo(() => {
    const degree = Array.from({ length: n + 1 }, () => Array(n + 1).fill(0));
    let edgeCount = 0;
    hEdges.forEach((row, r) => row.forEach((v, c) => { if (v === 1) { degree[r][c]++; degree[r][c + 1]++; edgeCount++; } }));
    vEdges.forEach((row, r) => row.forEach((v, c) => { if (v === 1) { degree[r][c]++; degree[r + 1][c]++; edgeCount++; } }));
    const badVertex = degree.flat().some((d) => d > 2);
    const clueState = puzzle.clues.map((row, r) => row.map((clue, c) => {
      if (clue === null) return 'none';
      const sides = [hEdges[r][c], hEdges[r + 1][c], vEdges[r][c], vEdges[r][c + 1]];
      const lines = sides.filter((v) => v === 1).length;
      const decided = sides.filter((v) => v !== 0).length;
      if (lines > clue) return 'bad';
      if (lines === clue && decided === 4) return 'done';
      if (lines === clue) return 'satisfied';
      if (decided === 4) return 'bad';
      return 'open';
    }));
    const allCluesDone = clueState.flat().every((s) => s === 'none' || s === 'done' || s === 'satisfied');
    const degreesOk = degree.flat().every((d) => d === 0 || d === 2);
    let singleLoop = false;
    if (edgeCount > 0 && degreesOk) {
      const start = degree.flat().findIndex((d) => d === 2);
      const seen = new Set<number>([start]);
      const stack = [start];
      while (stack.length) {
        const cur = stack.pop()!;
        const r = Math.floor(cur / (n + 1)), c = cur % (n + 1);
        const nbrs: number[] = [];
        if (c < n && hEdges[r][c] === 1) nbrs.push(r * (n + 1) + c + 1);
        if (c > 0 && hEdges[r][c - 1] === 1) nbrs.push(r * (n + 1) + c - 1);
        if (r < n && vEdges[r][c] === 1) nbrs.push((r + 1) * (n + 1) + c);
        if (r > 0 && vEdges[r - 1][c] === 1) nbrs.push((r - 1) * (n + 1) + c);
        for (const nb of nbrs) if (!seen.has(nb)) { seen.add(nb); stack.push(nb); }
      }
      singleLoop = seen.size === edgeCount;
    }
    return { edgeCount, badVertex, clueState, solved: allCluesDone && degreesOk && singleLoop && edgeCount >= 8 };
  }, [hEdges, vEdges, puzzle, n]);

  const wasSolved = useRef(false);
  useEffect(() => {
    if (analysis.solved && !wasSolved.current) {
      wasSolved.current = true;
      solvedRef.current += 1;
      submit(solvedRef.current);
      sfx.win();
      setMessage(`🎉 Loop complete in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} with ${moves} moves!`);
    }
    if (!analysis.solved) wasSolved.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis.solved]);

  useEffect(() => {
    if (paused || analysis.solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, analysis.solved]);

  const toggleH = (r: number, c: number, forceCross = false) => {
    if (paused || analysis.solved) return;
    setHEdges((prev) => {
      const next = prev.map((row) => [...row]);
      const cur = next[r][c];
      next[r][c] = forceCross || crossMode ? (cur === 2 ? 0 : 2) : cur === 1 ? 0 : 1;
      return next;
    });
    setMoves((m) => m + 1); sfx.click();
  };
  const toggleV = (r: number, c: number, forceCross = false) => {
    if (paused || analysis.solved) return;
    setVEdges((prev) => {
      const next = prev.map((row) => [...row]);
      const cur = next[r][c];
      next[r][c] = forceCross || crossMode ? (cur === 2 ? 0 : 2) : cur === 1 ? 0 : 1;
      return next;
    });
    setMoves((m) => m + 1); sfx.click();
  };

  const hint = () => {
    if (paused || analysis.solved) return;
    // First remove a wrong line, else add a missing solution edge.
    for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) {
      if (hEdges[r][c] === 1 && !puzzle.solutionH[r][c]) {
        setHEdges((prev) => { const x = prev.map((row) => [...row]); x[r][c] = 2; return x; });
        setMessage('Hint: that line cannot be part of the loop (marked ✕).'); sfx.score(); return;
      }
    }
    for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) {
      if (vEdges[r][c] === 1 && !puzzle.solutionV[r][c]) {
        setVEdges((prev) => { const x = prev.map((row) => [...row]); x[r][c] = 2; return x; });
        setMessage('Hint: that line cannot be part of the loop (marked ✕).'); sfx.score(); return;
      }
    }
    const missing: (() => void)[] = [];
    puzzle.solutionH.forEach((row, r) => row.forEach((v, c) => {
      if (v && hEdges[r][c] !== 1) missing.push(() => setHEdges((prev) => { const x = prev.map((rw) => [...rw]); x[r][c] = 1; return x; }));
    }));
    puzzle.solutionV.forEach((row, r) => row.forEach((v, c) => {
      if (v && vEdges[r][c] !== 1) missing.push(() => setVEdges((prev) => { const x = prev.map((rw) => [...rw]); x[r][c] = 1; return x; }));
    }));
    if (missing.length) {
      missing[Math.floor(Math.random() * missing.length)]();
      setMessage('Hint: one true loop segment drawn for you.');
      sfx.score();
    }
  };

  useKeys((e) => {
    const [r, c] = cursor;
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow')) {
      e.preventDefault();
      if (e.shiftKey) {
        if (k === 'arrowup') toggleH(r, c);
        if (k === 'arrowdown') toggleH(r + 1, c);
        if (k === 'arrowleft') toggleV(r, c);
        if (k === 'arrowright') toggleV(r, c + 1);
      } else {
        setCursor([
          Math.max(0, Math.min(n - 1, r + (k === 'arrowdown' ? 1 : k === 'arrowup' ? -1 : 0))),
          Math.max(0, Math.min(n - 1, c + (k === 'arrowright' ? 1 : k === 'arrowleft' ? -1 : 0))),
        ]);
      }
    }
    if (k === 'x') setCrossMode((v) => !v);
  }, [cursor, crossMode, paused, analysis.solved, hEdges, vEdges]);

  const CELL = 52;
  const size = n * CELL;
  return (
    <div data-testid="slitherlink-board" data-edges={analysis.edgeCount} data-solved={analysis.solved ? '1' : '0'} data-size={n}>
      <Hud items={[['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Moves', moves], ['Solved', Math.max(best, solvedRef.current)], ['Loop segments', analysis.edgeCount]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newGame(level)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {LEVELS.map((l, i) => (
          <button key={l.name} type="button" onClick={() => { setLevel(i); newGame(i); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === i ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>{l.name}</button>
        ))}
        <button type="button" onClick={() => setCrossMode(!crossMode)} aria-pressed={crossMode} className={`rounded-full px-4 py-1.5 text-sm font-bold ${crossMode ? 'bg-rose-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>✕ Cross mode</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
      </div>

      <div className="mx-auto w-full max-w-[520px] rounded-3xl bg-indigo-50 p-3 shadow-inner dark:bg-indigo-950/50 sm:p-5">
        <svg viewBox={`-14 -14 ${size + 28} ${size + 28}`} className="w-full select-none" role="grid" aria-label="Slitherlink board">
          {puzzle.clues.map((row, r) => row.map((clue, c) => (
            <g key={`${r}-${c}`}>
              {cursor[0] === r && cursor[1] === c && <rect x={c * CELL + 3} y={r * CELL + 3} width={CELL - 6} height={CELL - 6} rx={8} className="fill-violet-300/50 dark:fill-violet-500/30" />}
              {clue !== null && (
                <text x={c * CELL + CELL / 2} y={r * CELL + CELL / 2 + 8} textAnchor="middle" fontSize={25} fontWeight={800}
                  className={analysis.clueState[r][c] === 'bad' ? 'fill-rose-600' : analysis.clueState[r][c] === 'done' || analysis.clueState[r][c] === 'satisfied' ? 'fill-emerald-600 dark:fill-emerald-400' : 'fill-neutral-800 dark:fill-neutral-100'}>
                  {clue}
                </text>
              )}
            </g>
          )))}
          {/* Dots */}
          {Array.from({ length: n + 1 }, (_, r) => Array.from({ length: n + 1 }, (_, c) => (
            <circle key={`d${r}-${c}`} cx={c * CELL} cy={r * CELL} r={3.4} className="fill-neutral-500 dark:fill-neutral-300" />
          )))}
          {/* Horizontal edges */}
          {hEdges.map((row, r) => row.map((v, c) => (
            <g key={`h${r}-${c}`} data-edge={`h-${r}-${c}`} data-state={v}
              onClick={() => toggleH(r, c)} onContextMenu={(e) => { e.preventDefault(); toggleH(r, c, true); }}
              className="cursor-pointer" role="button" aria-label={`Horizontal edge row ${r + 1} column ${c + 1}`}>
              <rect x={c * CELL + 6} y={r * CELL - 13} width={CELL - 12} height={26} fill="transparent" />
              {v === 1 && <line x1={c * CELL} y1={r * CELL} x2={(c + 1) * CELL} y2={r * CELL} strokeWidth={6} strokeLinecap="round" className={analysis.solved ? 'stroke-emerald-500' : 'stroke-violet-600 dark:stroke-violet-400'} />}
              {v === 2 && <text x={c * CELL + CELL / 2} y={r * CELL + 5} textAnchor="middle" fontSize={15} fontWeight={700} className="fill-rose-500">✕</text>}
            </g>
          )))}
          {/* Vertical edges */}
          {vEdges.map((row, r) => row.map((v, c) => (
            <g key={`v${r}-${c}`} data-edge={`v-${r}-${c}`} data-state={v}
              onClick={() => toggleV(r, c)} onContextMenu={(e) => { e.preventDefault(); toggleV(r, c, true); }}
              className="cursor-pointer" role="button" aria-label={`Vertical edge row ${r + 1} column ${c + 1}`}>
              <rect x={c * CELL - 13} y={r * CELL + 6} width={26} height={CELL - 12} fill="transparent" />
              {v === 1 && <line x1={c * CELL} y1={r * CELL} x2={c * CELL} y2={(r + 1) * CELL} strokeWidth={6} strokeLinecap="round" className={analysis.solved ? 'stroke-emerald-500' : 'stroke-violet-600 dark:stroke-violet-400'} />}
              {v === 2 && <text x={c * CELL} y={r * CELL + CELL / 2 + 5} textAnchor="middle" fontSize={15} fontWeight={700} className="fill-rose-500">✕</text>}
            </g>
          )))}
        </svg>
      </div>
      <p data-testid="slitherlink-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">
        {paused ? 'Paused' : analysis.badVertex ? '⚠️ A dot has more than 2 lines — the loop cannot branch.' : message}
      </p>
      {analysis.solved && <div className="mt-2 text-center"><button type="button" className="btn-primary" onClick={() => newGame(level)}>Next puzzle</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Click between dots to draw/remove a line. Right-click (or ✕ Cross mode) marks an edge impossible. Green numbers are satisfied, red are broken. Arrow keys move the cell, Shift+arrows toggle its sides, X switches cross mode.</p>
    </div>
  );
}
