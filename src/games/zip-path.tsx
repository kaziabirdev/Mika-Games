import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Zip (LinkedIn-style): draw one path through every cell, visiting the
// numbered checkpoints in order, without crossing walls. Boards are built
// from a real Hamiltonian path (backbite-shuffled), so always solvable.
interface Puzzle { n: number; solution: number[]; checkpoints: Map<number, number>; walls: Set<string> }
const wallKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
function generate(n: number): Puzzle {
  // snake path, then backbite moves to scramble it
  let path: number[] = [];
  for (let r = 0; r < n; r++) {
    const cols = Array.from({ length: n }, (_, c) => c);
    if (r % 2) cols.reverse();
    for (const c of cols) path.push(r * n + c);
  }
  const neighbours = (i: number) => {
    const r = Math.floor(i / n), c = i % n, out: number[] = [];
    if (r > 0) out.push(i - n); if (r < n - 1) out.push(i + n);
    if (c > 0) out.push(i - 1); if (c < n - 1) out.push(i + 1);
    return out;
  };
  for (let k = 0; k < n * n * 14; k++) {
    const fromStart = Math.random() < 0.5;
    const end = fromStart ? path[0] : path[path.length - 1];
    const opts = neighbours(end).filter((cell) => {
      const idx = path.indexOf(cell);
      return fromStart ? idx > 1 : idx < path.length - 2;
    });
    if (!opts.length) continue;
    const cell = opts[Math.floor(Math.random() * opts.length)];
    const idx = path.indexOf(cell);
    if (fromStart) path = [...path.slice(0, idx).reverse(), ...path.slice(idx)];
    else path = [...path.slice(0, idx + 1), ...path.slice(idx + 1).reverse()];
  }
  const total = n * n;
  const cpCount = n === 6 ? 8 : n === 7 ? 10 : 12;
  const checkpoints = new Map<number, number>();
  for (let k = 0; k < cpCount; k++) {
    const idx = Math.round((k * (total - 1)) / (cpCount - 1));
    checkpoints.set(path[idx], k + 1);
  }
  const solEdges = new Set<string>();
  for (let i = 0; i + 1 < total; i++) solEdges.add(wallKey(path[i], path[i + 1]));
  const walls = new Set<string>();
  const candidates: string[] = [];
  for (let i = 0; i < total; i++) for (const j of neighbours(i)) if (j > i && !solEdges.has(wallKey(i, j))) candidates.push(wallKey(i, j));
  candidates.sort(() => Math.random() - 0.5);
  for (const w of candidates.slice(0, n + 4)) walls.add(w);
  return { n, solution: path, checkpoints, walls };
}

export default function ZipPath() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [path, setPath] = useState<number[]>(() => [puzzle.solution[0]]);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('Draw a path from 1 through every checkpoint in order, filling every cell. Drag or tap neighbours!');
  const dragging = useRef(false);
  const started = useRef(Date.now());
  const { best, submit } = useHighScore('zip-path');
  const n = puzzle.n;
  const total = n * n;
  const won = path.length === total;
  const nextCp = useMemo(() => {
    let reached = 1;
    for (const cell of path) { const cp = puzzle.checkpoints.get(cell); if (cp === reached + 1) reached = cp; }
    return reached + 1;
  }, [path, puzzle]);
  const score = Math.max(100, n * 160 - hints * 70);
  const newGame = (sz: number) => {
    const p = generate(sz);
    setSize(sz); setPuzzle(p); setPath([p.solution[0]]);
    setHints(0); setPaused(false); started.current = Date.now();
    setMsg(`${sz}×${sz} — path from 1 to ${p.checkpoints.size}, fill all ${sz * sz} cells. Walls block you!`);
  };
  const tryExtend = (cell: number, cur: number[]): number[] | null => {
    const head = cur[cur.length - 1];
    if (cell === cur[cur.length - 2]) return cur.slice(0, -1); // backtrack
    if (cur.includes(cell)) return null;
    const hr = Math.floor(head / n), hc = head % n, r = Math.floor(cell / n), c = cell % n;
    if (Math.abs(hr - r) + Math.abs(hc - c) !== 1) return null;
    if (puzzle.walls.has(wallKey(head, cell))) { setMsg('🧱 Wall! The path cannot cross there.'); return null; }
    const cp = puzzle.checkpoints.get(cell);
    if (cp !== undefined && cp !== nextCp) { setMsg(`Checkpoint ${cp} is not next — reach ${nextCp} first!`); return null; }
    return [...cur, cell];
  };
  const apply = (next: number[]) => {
    setPath(next); sfx.click();
    if (next.length === total) {
      submit(score); sfx.win();
      setMsg(`🎉 Path complete in ${Math.round((Date.now() - started.current) / 1000)}s! Score ${score}.`);
    }
  };
  const tap = (cell: number) => {
    if (paused || won) return;
    const next = tryExtend(cell, path);
    if (next) apply(next);
  };
  const hint = () => {
    if (paused || won) return;
    // extend along the solution if our path is a prefix of it, else reset to solution prefix
    const isPrefix = path.every((cell, i) => puzzle.solution[i] === cell);
    const next = isPrefix ? puzzle.solution.slice(0, path.length + 1) : puzzle.solution.slice(0, Math.max(2, path.length));
    setHints((h) => h + 1);
    setMsg(isPrefix ? 'Hint extended the path (−70).' : 'Hint reset you onto a true path (−70).');
    apply(next);
  };
  const posInPath = new Map(path.map((cell, i) => [cell, i]));
  return (
    <div data-testid="zip-board" data-filled={path.length} data-total={total} data-won={won ? 1 : 0} data-next={nextCp}>
      <Hud items={[['Filled', `${path.length}/${total}`], ['Next checkpoint', nextCp > puzzle.checkpoints.size ? '🏁' : nextCp], ['Hints', hints], ['Best', best]]}>
        {[6, 7, 8].map((sz) => <button key={sz} type="button" className={size === sz ? 'btn-primary' : 'btn-secondary'} onClick={() => newGame(sz)}>{sz}×{sz}</button>)}
        <button type="button" className="btn-secondary" onClick={() => { if (path.length > 1) setPath(path.slice(0, -1)); }}>↩ Undo</button>
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[460px] gap-1 select-none" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}
        onPointerUp={() => { dragging.current = false; }} onPointerLeave={() => { dragging.current = false; }}>
        {Array.from({ length: total }, (_, i) => {
          const cp = puzzle.checkpoints.get(i);
          const inPath = posInPath.has(i);
          const isHead = path[path.length - 1] === i;
          const wallR = i % n < n - 1 && puzzle.walls.has(wallKey(i, i + 1));
          const wallB = i + n < total && puzzle.walls.has(wallKey(i, i + n));
          return (
            <button key={i} type="button" data-cell={i}
              aria-label={`Cell ${Math.floor(i / n) + 1},${(i % n) + 1}${cp ? ` checkpoint ${cp}` : ''}${inPath ? ' on path' : ''}`}
              onPointerDown={(e) => { e.preventDefault(); dragging.current = true; tap(i); }}
              onPointerEnter={() => { if (dragging.current) tap(i); }}
              className={`relative grid aspect-square place-items-center rounded-lg text-lg font-black shadow-sm transition ${isHead ? 'bg-cyan-500 text-white ring-4 ring-cyan-300' : inPath ? 'bg-cyan-200 text-cyan-900 dark:bg-cyan-800 dark:text-cyan-100' : 'bg-white dark:bg-neutral-800'}`}
              style={{ boxShadow: `${wallR ? 'inset -5px 0 0 #292524' : ''}${wallR && wallB ? ', ' : ''}${wallB ? 'inset 0 -5px 0 #292524' : ''}` }}>
              {cp !== undefined && <span className={`grid h-8 w-8 place-items-center rounded-full text-base ${cp < nextCp ? 'bg-emerald-500 text-white' : 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'}`}>{cp}</span>}
              {inPath && cp === undefined && <span className="h-2.5 w-2.5 rounded-full bg-cyan-700 dark:bg-cyan-200" />}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">One path, every cell, checkpoints in order. Drag to draw, drag back to undo. Thick edges are walls.</p>
    </div>
  );
}
