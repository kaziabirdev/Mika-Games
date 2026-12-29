import { useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Yajilin (Nikoli): shade cells so each numbered arrow counts exactly
// that many shaded cells in its direction; shaded cells never share an
// edge; then draw ONE loop through every cell that is neither shaded
// nor a clue. Boards are generated from a known solution (concentric
// loop rings around a shaded/clue core, randomly rotated/reflected);
// winning is checked by the rules, not by matching the generator.
interface Clue { count: number; dir: number } // 0 up 1 right 2 down 3 left
interface Puzzle {
  n: number; clues: Map<number, Clue>; solShades: Set<number>; solEdges: Set<string>;
}
const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]] as const;
const ARROWS = ['⬆', '➡', '⬇', '⬅'];
const ekey = (a: number, b: number) => a < b ? `${a}-${b}` : `${b}-${a}`;
function ringCells(n: number, inset: number): number[] {
  const cells: number[] = [];
  const lo = inset, hi = n - 1 - inset;
  for (let c = lo; c <= hi; c++) cells.push(lo * n + c);
  for (let r = lo + 1; r <= hi; r++) cells.push(r * n + hi);
  for (let c = hi - 1; c >= lo; c--) cells.push(hi * n + c);
  for (let r = hi - 1; r > lo; r--) cells.push(r * n + lo);
  return cells;
}
function makePuzzle(n: number): Puzzle {
  const rings = (n - 4) / 2; // interior 4x4 core
  const edges = new Set<string>();
  for (let k = 0; k < rings; k++) {
    const cells = ringCells(n, k);
    cells.forEach((cell, i) => edges.add(ekey(cell, cells[(i + 1) % cells.length])));
  }
  // splice adjacent rings into one big loop along the top side
  for (let k = 0; k + 1 < rings; k++) {
    const x = k + 1 + Math.floor(Math.random() * (n - 2 * k - 3));
    edges.delete(ekey(k * n + x, k * n + x + 1));
    edges.delete(ekey((k + 1) * n + x, (k + 1) * n + x + 1));
    edges.add(ekey(k * n + x, (k + 1) * n + x));
    edges.add(ekey(k * n + x + 1, (k + 1) * n + x + 1));
  }
  const shades = new Set<number>();
  const clueCells: number[] = [];
  const parity = Math.floor(Math.random() * 2);
  for (let r = rings; r < rings + 4; r++) for (let c = rings; c < rings + 4; c++) {
    if ((r + c) % 2 === parity) shades.add(r * n + c);
    else clueCells.push(r * n + c);
  }
  const clues = new Map<number, Clue>();
  for (const cell of clueCells) {
    const r = Math.floor(cell / n), c = cell % n;
    const options = DIRS.map(([dr, dc], dir) => {
      let count = 0, rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < n && cc >= 0 && cc < n) {
        if (shades.has(rr * n + cc)) count++;
        rr += dr; cc += dc;
      }
      return { count, dir };
    });
    // prefer informative clues, sometimes allow a zero
    const good = options.filter((o) => o.count > 0);
    const pick = good.length && Math.random() < 0.85
      ? good[Math.floor(Math.random() * good.length)]
      : options[Math.floor(Math.random() * 4)];
    clues.set(cell, pick);
  }
  // random rotation / reflection for variety
  const rot = Math.floor(Math.random() * 4);
  const flip = Math.random() < 0.5;
  const mapCell = (cell: number) => {
    let r = Math.floor(cell / n), c = cell % n;
    if (flip) c = n - 1 - c;
    for (let i = 0; i < rot; i++) { const nr = c, nc = n - 1 - r; r = nr; c = nc; }
    return r * n + c;
  };
  const mapDir = (dir: number) => {
    let dr: number = DIRS[dir][0], dc: number = DIRS[dir][1];
    if (flip) dc = -dc;
    for (let i = 0; i < rot; i++) { const ndr = dc, ndc = -dr; dr = ndr; dc = ndc; }
    return DIRS.findIndex(([a, b]) => a === dr && b === dc);
  };
  const solShades = new Set([...shades].map(mapCell));
  const solEdges = new Set([...edges].map((e) => {
    const [a, b] = e.split('-').map(Number);
    return ekey(mapCell(a), mapCell(b));
  }));
  const mappedClues = new Map<number, Clue>();
  clues.forEach((clue, cell) => mappedClues.set(mapCell(cell), { count: clue.count, dir: mapDir(clue.dir) }));
  return { n, clues: mappedClues, solShades, solEdges };
}
const SIZES = [{ name: '6×6', n: 6 }, { name: '8×8', n: 8 }, { name: '10×10', n: 10 }];

export default function Yajilin() {
  const [sizeIdx, setSizeIdx] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(6));
  const [shades, setShades] = useState<Set<number>>(new Set());
  const [dots, setDots] = useState<Set<number>>(new Set());
  const [edges, setEdges] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState(0);
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('🏹 Shade cells for the arrows, then draw one loop through everything else!');
  const dragFrom = useRef<number | null>(null);
  const dragMoved = useRef(false);
  const dragEdges = useRef<Set<string>>(new Set());
  const { best, submit } = useHighScore('yajilin');
  const n = puzzle.n;

  const check = useMemo(() => {
    const problems: string[] = [];
    const isClue = (i: number) => puzzle.clues.has(i);
    for (const i of shades) {
      if (isClue(i)) problems.push('A clue cell is shaded.');
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of DIRS) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < n && cc >= 0 && cc < n && shades.has(rr * n + cc)) problems.push('Shaded cells touch.');
      }
    }
    puzzle.clues.forEach((clue, cell) => {
      const [dr, dc] = DIRS[clue.dir];
      let count = 0, r = Math.floor(cell / n) + dr, c = cell % n + dc;
      while (r >= 0 && r < n && c >= 0 && c < n) {
        if (shades.has(r * n + c)) count++;
        r += dr; c += dc;
      }
      if (count !== clue.count) problems.push(`Arrow wants ${clue.count}, sees ${count}.`);
    });
    const degree = new Map<number, number>();
    const adj = new Map<number, number[]>();
    edges.forEach((e) => {
      const [a, b] = e.split('-').map(Number);
      degree.set(a, (degree.get(a) ?? 0) + 1);
      degree.set(b, (degree.get(b) ?? 0) + 1);
      adj.set(a, [...(adj.get(a) ?? []), b]);
      adj.set(b, [...(adj.get(b) ?? []), a]);
      if (isClue(a) || isClue(b) || shades.has(a) || shades.has(b)) problems.push('Loop enters a shaded/clue cell.');
    });
    const loopCells: number[] = [];
    for (let i = 0; i < n * n; i++) {
      if (isClue(i) || shades.has(i)) continue;
      loopCells.push(i);
      if ((degree.get(i) ?? 0) !== 2) problems.push('A loop cell does not have exactly two lines.');
    }
    let single = false;
    if (loopCells.length && loopCells.every((i) => (degree.get(i) ?? 0) === 2)) {
      const seen = new Set<number>();
      const stack = [loopCells[0]];
      while (stack.length) {
        const cur = stack.pop()!;
        if (seen.has(cur)) continue;
        seen.add(cur);
        for (const nb of adj.get(cur) ?? []) stack.push(nb);
      }
      single = seen.size === loopCells.length;
      if (!single) problems.push('More than one loop.');
    }
    const solved = problems.length === 0 && single;
    return { problems: [...new Set(problems)], solved, loopCells: loopCells.length };
  }, [puzzle, shades, edges, n]);
  const decided = shades.size + edges.size;
  const score = Math.max(0, decided * 5 - hints * 20 + (check.solved ? 600 : 0));
  const submitted = useRef(false);
  if (check.solved && !submitted.current) {
    submitted.current = true;
    submit(score);
    sfx.win();
  }
  const newGame = (idx: number) => {
    setSizeIdx(idx);
    setPuzzle(makePuzzle(SIZES[idx].n));
    setShades(new Set()); setDots(new Set()); setEdges(new Set());
    setHints(0); setPaused(false); setCursor(0);
    submitted.current = false;
    setMsg('🏹 Arrows count shaded cells. Shaded cells never touch. One loop through the rest!');
  };
  const toggleShade = (i: number) => {
    if (paused || check.solved || puzzle.clues.has(i)) return;
    if (shades.has(i)) {
      setShades((s) => { const x = new Set(s); x.delete(i); return x; });
      setDots((s) => new Set(s).add(i));
    } else if (dots.has(i)) {
      setDots((s) => { const x = new Set(s); x.delete(i); return x; });
    } else {
      setShades((s) => new Set(s).add(i));
      setEdges((s) => new Set([...s].filter((e) => !e.split('-').map(Number).includes(i))));
    }
    sfx.click();
  };
  const toggleEdge = (a: number, b: number) => {
    if (paused || check.solved) return;
    if (puzzle.clues.has(a) || puzzle.clues.has(b) || shades.has(a) || shades.has(b)) return;
    const k = ekey(a, b);
    setEdges((s) => { const x = new Set(s); if (x.has(k)) x.delete(k); else x.add(k); return x; });
    setDots((s) => new Set(s).add(a).add(b));
    sfx.click();
  };
  const adjacent = (a: number, b: number) =>
    Math.abs(Math.floor(a / n) - Math.floor(b / n)) + Math.abs(a % n - b % n) === 1;
  const hint = () => {
    if (paused || check.solved) return;
    // fix one shade first, then one edge
    for (let i = 0; i < n * n; i++) {
      if (puzzle.clues.has(i)) continue;
      const want = puzzle.solShades.has(i);
      if (want !== shades.has(i)) {
        if (want) {
          setShades((s) => new Set(s).add(i));
          setEdges((s) => new Set([...s].filter((e) => !e.split('-').map(Number).includes(i))));
          setMsg('💡 Hint: shaded that cell.');
        } else {
          setShades((s) => { const x = new Set(s); x.delete(i); return x; });
          setMsg('💡 Hint: unshaded that cell — it belongs to the loop.');
        }
        setCursor(i); setHints((h) => h + 1); sfx.score();
        return;
      }
    }
    for (const e of edges) {
      if (!puzzle.solEdges.has(e)) {
        setEdges((s) => { const x = new Set(s); x.delete(e); return x; });
        setMsg('💡 Hint: removed a wrong loop line.');
        setHints((h) => h + 1); sfx.score();
        return;
      }
    }
    for (const e of puzzle.solEdges) {
      if (!edges.has(e)) {
        setEdges((s) => new Set(s).add(e));
        setMsg('💡 Hint: drew a loop line.');
        setHints((h) => h + 1); sfx.score();
        return;
      }
    }
  };
  const doCheck = () => {
    if (check.solved) setMsg('🎉 Solved! One perfect loop.');
    else if (!check.problems.length) setMsg('Almost — finish the loop so every open cell has two lines.');
    else setMsg(`🔍 ${check.problems[0]} (${check.problems.length} kind${check.problems.length > 1 ? 's' : ''} of problem)`);
    sfx.click();
  };
  useKeys((e) => {
    const r = Math.floor(cursor / n), c = cursor % n;
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const nr = e.key === 'ArrowUp' ? Math.max(0, r - 1) : e.key === 'ArrowDown' ? Math.min(n - 1, r + 1) : r;
      const nc = e.key === 'ArrowLeft' ? Math.max(0, c - 1) : e.key === 'ArrowRight' ? Math.min(n - 1, c + 1) : c;
      setCursor(nr * n + nc);
    } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleShade(cursor); }
    else if ('wasd'.includes(e.key.toLowerCase())) {
      const dir = 'wasd'.indexOf(e.key.toLowerCase());
      const [dr, dc] = [DIRS[0], DIRS[3], DIRS[2], DIRS[1]][dir];
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
        toggleEdge(cursor, nr * n + nc);
        setCursor(nr * n + nc);
      }
    }
  }, [cursor, shades, dots, edges, paused, puzzle, check.solved]); // eslint-disable-line
  const cellSize = n === 6 ? 64 : n === 8 ? 56 : 48;
  return (
    <div data-testid="yajilin-board" data-solved={check.solved ? 1 : 0} data-decided={decided} data-hints={hints} data-score={score} data-size={n}>
      <Hud items={[['Score', score], ['Best', best], ['Hints', hints], ['Shaded', shades.size], ['Lines', edges.size]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(sizeIdx)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((sz, i) => (
          <button key={sz.name} type="button" onClick={() => newGame(i)} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz.name}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={doCheck}>🔍 Check</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={() => { setShades(new Set()); setDots(new Set()); setEdges(new Set()); }}><Eraser size={15} /> Clear</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {paused ? 'Paused.' : check.solved ? `🎉 Solved with ${hints} hints! One loop, every arrow satisfied.` : msg}
      </p>
      <div className="relative mx-auto w-fit max-w-full overflow-x-auto">
        <div className="grid overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
          style={{ gridTemplateColumns: `repeat(${n}, ${cellSize}px)` }} role="grid" aria-label="Yajilin board">
          {Array.from({ length: n * n }, (_, i) => {
            const clue = puzzle.clues.get(i);
            const shaded = shades.has(i);
            return (
              <button key={i} type="button" data-cell={i}
                aria-label={clue ? `Clue ${clue.count} ${['up', 'right', 'down', 'left'][clue.dir]}` : shaded ? 'Shaded cell' : 'Cell'}
                onPointerDown={(e) => { e.preventDefault(); dragFrom.current = i; dragMoved.current = false; dragEdges.current = new Set(); setCursor(i); }}
                onPointerEnter={(e) => {
                  if (e.buttons !== 1 || dragFrom.current === null) return;
                  const from = dragFrom.current;
                  if (from !== i && adjacent(from, i)) {
                    const k = ekey(from, i);
                    if (!dragEdges.current.has(k)) {
                      dragEdges.current.add(k);
                      dragMoved.current = true;
                      toggleEdge(from, i);
                    }
                    dragFrom.current = i;
                    setCursor(i);
                  }
                }}
                onPointerUp={() => {
                  if (!dragMoved.current && dragFrom.current === i) toggleShade(i);
                  dragFrom.current = null;
                }}
                className={`relative touch-none border border-neutral-300 dark:border-neutral-700
                  ${clue ? 'bg-amber-100 dark:bg-amber-900/50' : shaded ? 'bg-neutral-800 dark:bg-neutral-200' : 'bg-white dark:bg-neutral-900'}
                  ${cursor === i ? 'ring-4 ring-inset ring-violet-400' : ''}`}
                style={{ width: cellSize, height: cellSize }}>
                {clue && !paused && (
                  <span className="text-base font-black text-amber-800 dark:text-amber-200">
                    {clue.count}<span className="text-sm">{ARROWS[clue.dir]}</span>
                  </span>
                )}
                {!clue && dots.has(i) && !shaded && <span className="absolute inset-0 m-auto h-2 w-2 rounded-full bg-violet-400" />}
              </button>
            );
          })}
        </div>
        {!paused && (
          <svg viewBox={`0 0 ${n * cellSize} ${n * cellSize}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            {[...edges].map((e) => {
              const [a, b] = e.split('-').map(Number);
              const cx = (i: number) => (i % n) * cellSize + cellSize / 2;
              const cy = (i: number) => Math.floor(i / n) * cellSize + cellSize / 2;
              return <line key={e} x1={cx(a)} y1={cy(a)} x2={cx(b)} y2={cy(b)} stroke="#7c3aed" strokeWidth={7} strokeLinecap="round" />;
            })}
          </svg>
        )}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">
        Tap = shade → dot → clear · drag between cells = draw loop · arrows + Space, WASD draws · shaded cells never touch · one loop through every unshaded non-clue cell.
      </p>
    </div>
  );
}
