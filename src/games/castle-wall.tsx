import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Castle Wall: draw ONE loop through cell centres. The loop never
// enters a clue cell. White clues must end INSIDE the loop, black
// clues OUTSIDE. A number+arrow counts the total length of loop
// segments running in that direction along the clue's row/column.
// Puzzles are generated from a real loop with derived clues; any
// loop satisfying every clue wins.
interface Clue { cell: number; white: boolean; arrow: number; count: number } // arrow 0=none 1=→ 2=← 3=↓ 4=↑
interface Puzzle { n: number; clues: Clue[]; solution: Set<string> }
const ekey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
function genLoop(n: number): [number, number][] {
  // Start as a rectangular ring (guaranteed enclosed interior), then
  // deform it by pushing edges outward into free cells.
  const lo = 1, hi = n - 2;
  const loop: [number, number][] = [];
  for (let c = lo; c <= hi; c++) loop.push([lo, c]);
  for (let r = lo + 1; r <= hi; r++) loop.push([r, hi]);
  for (let c = hi - 1; c >= lo; c--) loop.push([hi, c]);
  for (let r = hi - 1; r > lo; r--) loop.push([r, lo]);
  for (let iter = 0; iter < n * 2; iter++) {
    const inLoop = new Set(loop.map(([r, cc]) => r * n + cc));
    const i = Math.floor(Math.random() * loop.length);
    const a = loop[i], b = loop[(i + 1) % loop.length];
    const dr = b[0] - a[0], dc = b[1] - a[1];
    for (const sgn of [Math.random() < 0.5 ? 1 : -1, 1, -1]) {
      const pr = dc * sgn, pc = -dr * sgn;
      const a2: [number, number] = [a[0] + pr, a[1] + pc], b2: [number, number] = [b[0] + pr, b[1] + pc];
      if ([a2, b2].some(([r, cc]) => r < 0 || cc < 0 || r >= n || cc >= n)) continue;
      if (inLoop.has(a2[0] * n + a2[1]) || inLoop.has(b2[0] * n + b2[1])) continue;
      if (loop.length > n * n * 0.55) continue;
      loop.splice(i + 1, 0, a2, b2);
      break;
    }
  }
  return loop;
}
function insideCells(n: number, loopCells: Set<number>): Set<number> {
  const seen = new Set<number>(); const queue: number[] = [];
  for (let i = 0; i < n; i++) for (const cell of [i, (n - 1) * n + i, i * n, i * n + n - 1]) {
    if (!loopCells.has(cell) && !seen.has(cell)) { seen.add(cell); queue.push(cell); }
  }
  while (queue.length) {
    const cell = queue.pop()!; const r = Math.floor(cell / n), c = cell % n;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
      const nb = nr * n + nc;
      if (!loopCells.has(nb) && !seen.has(nb)) { seen.add(nb); queue.push(nb); }
    }
  }
  const inside = new Set<number>();
  for (let cell = 0; cell < n * n; cell++) if (!loopCells.has(cell) && !seen.has(cell)) inside.add(cell);
  return inside;
}
function arrowCount(n: number, edges: Set<string>, cell: number, arrow: number): number {
  const r = Math.floor(cell / n), c = cell % n; let total = 0;
  if (arrow === 1) for (let cc = c + 1; cc < n - 1; cc++) if (edges.has(ekey(r * n + cc, r * n + cc + 1))) total++;
  if (arrow === 2) for (let cc = c - 1; cc > 0; cc--) if (edges.has(ekey(r * n + cc, r * n + cc - 1))) total++;
  if (arrow === 3) for (let rr = r + 1; rr < n - 1; rr++) if (edges.has(ekey(rr * n + c, (rr + 1) * n + c))) total++;
  if (arrow === 4) for (let rr = r - 1; rr > 0; rr--) if (edges.has(ekey(rr * n + c, (rr - 1) * n + c))) total++;
  return total;
}
function makePuzzle(n: number): Puzzle {
  for (let attempt = 0; attempt < 60; attempt++) {
    const loop = genLoop(n);
    const loopCells = new Set(loop.map(([r, c]) => r * n + c));
    const inside = insideCells(n, loopCells);
    if (inside.size < 2 && attempt < 40) continue;
    const solution = new Set<string>();
    loop.forEach(([r, c], i) => { const [nr, nc] = loop[(i + 1) % loop.length]; solution.add(ekey(r * n + c, nr * n + nc)); });
    const free = Array.from({ length: n * n }, (_, i) => i).filter((cell) => !loopCells.has(cell));
    // shuffle, take ~55% as clues, ensure some white and some black
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
    const chosen = free.slice(0, Math.max(6, Math.floor(free.length * 0.55)));
    if (attempt < 40 && (!chosen.some((cell) => inside.has(cell)) || !chosen.some((cell) => !inside.has(cell)))) continue;
    const clues: Clue[] = chosen.map((cell) => {
      const arrow = Math.random() < 0.72 ? 1 + Math.floor(Math.random() * 4) : 0;
      return { cell, white: inside.has(cell), arrow, count: arrow ? arrowCount(n, solution, cell, arrow) : 0 };
    });
    return { n, clues, solution };
  }
  return makePuzzle(n);
}
const ARROWS = ['', '→', '←', '↓', '↑'];
const SIZES = [6, 8, 10];
export default function CastleWall() {
  const [sizeIdx, setSizeIdx] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(6));
  const [edges, setEdges] = useState<Set<string>>(new Set());
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [wins, setWins] = useState(0);
  const [msg, setMsg] = useState('Tap between two cells to draw the wall. White clues inside, black outside!');
  const startRef = useRef(Date.now());
  const { best, submit } = useHighScore('castle-wall');
  const n = puzzle.n;
  const clueMap = useMemo(() => new Map(puzzle.clues.map((c) => [c.cell, c])), [puzzle]);

  const evaluate = (es: Set<string>): { solved: boolean; note: string } => {
    const degree = new Map<number, number>();
    es.forEach((e) => { const [a, b] = e.split('-').map(Number); degree.set(a, (degree.get(a) ?? 0) + 1); degree.set(b, (degree.get(b) ?? 0) + 1); });
    if ([...degree.values()].some((d) => d > 2)) return { solved: false, note: '⚠️ The wall branches — a cell has 3+ segments.' };
    if (!es.size || [...degree.values()].some((d) => d !== 2)) return { solved: false, note: `${es.size} segments drawn. Close the loop!` };
    // single cycle?
    const adj = new Map<number, number[]>();
    es.forEach((e) => { const [a, b] = e.split('-').map(Number); adj.set(a, [...(adj.get(a) ?? []), b]); adj.set(b, [...(adj.get(b) ?? []), a]); });
    const start = [...adj.keys()][0]; const seen = new Set([start]); const queue = [start];
    while (queue.length) { const cur = queue.pop()!; for (const nb of adj.get(cur) ?? []) if (!seen.has(nb)) { seen.add(nb); queue.push(nb); } }
    if (seen.size !== adj.size) return { solved: false, note: '⚠️ Two separate loops — the wall must be ONE loop.' };
    const inside = insideCells(n, new Set(adj.keys()));
    for (const clue of puzzle.clues) {
      if (clue.white !== inside.has(clue.cell)) return { solved: false, note: `⚠️ A ${clue.white ? 'white clue is outside' : 'black clue is inside'} the wall.` };
      if (clue.arrow && arrowCount(n, es, clue.cell, clue.arrow) !== clue.count) return { solved: false, note: `⚠️ An arrow count is wrong (${clue.count}${ARROWS[clue.arrow]} clue).` };
    }
    return { solved: true, note: '🏰 The castle wall stands — every clue satisfied!' };
  };
  const solved = evaluate(edges).solved;
  const toggle = (a: number, b: number) => {
    if (paused || solved) return;
    if (clueMap.has(a) || clueMap.has(b)) { setMsg('🚫 The wall never enters a clue cell.'); return; }
    const next = new Set(edges);
    const key = ekey(a, b);
    if (next.has(key)) next.delete(key); else next.add(key);
    setEdges(next); sfx.click();
    const ev = evaluate(next);
    setMsg(ev.note);
    if (ev.solved) {
      const seconds = Math.floor((Date.now() - startRef.current) / 1000);
      const score = Math.max(100, n * 220 - seconds * 2 - hints * 120);
      submit(score); setWins((w) => w + 1); sfx.win();
      setMsg(`🏰 Solved in ${seconds}s! Score ${score}. New castle?`);
    }
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = [...edges].find((e) => !puzzle.solution.has(e));
    const next = new Set(edges);
    if (wrong) { next.delete(wrong); setMsg('💡 Removed a segment that cannot be in the wall.'); }
    else {
      const missing = [...puzzle.solution].find((e) => !edges.has(e));
      if (missing) { next.add(missing); setMsg('💡 Added one true wall segment.'); }
    }
    setHints((h) => h + 1); setEdges(next); sfx.score();
  };
  const newGame = (idx = sizeIdx) => {
    setSizeIdx(idx); setPuzzle(makePuzzle(SIZES[idx])); setEdges(new Set()); setHints(0); setPaused(false);
    startRef.current = Date.now();
    setMsg(`New ${SIZES[idx]}×${SIZES[idx]} castle. White inside, black outside, arrows count the wall!`);
  };
  const cell = 460 / n;
  const satisfied = puzzle.clues.filter((c) => !c.arrow || arrowCount(n, edges, c.cell, c.arrow) === c.count).length;
  return (
    <div data-testid="castle-wall-board" data-solved={solved ? 1 : 0} data-segments={edges.size} data-clues={puzzle.clues.length} data-size={n}>
      <Hud items={[['Size', `${n}×${n}`], ['Segments', edges.size], ['Arrows ok', `${satisfied}/${puzzle.clues.length}`], ['Wins', wins], ['Best', best]]}>
        {SIZES.map((sz, i) => (
          <button key={sz} type="button" className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'} onClick={() => newGame(i)}>{sz}×{sz}</button>
        ))}
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        {paused
          ? <button type="button" className="btn-primary" onClick={() => setPaused(false)}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused(true)}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => newGame()}><RotateCcw size={15} /> New</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-stone-100 px-4 py-2 text-sm font-medium dark:bg-stone-900" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto w-full max-w-[480px]">
        <svg viewBox={`0 0 ${n * cell} ${n * cell}`} className="block h-auto w-full rounded-2xl border-2 border-stone-400 bg-amber-50 dark:bg-stone-900" role="img" aria-label="Castle Wall puzzle">
          {Array.from({ length: n * n }, (_, i) => {
            const r = Math.floor(i / n), c = i % n; const clue = clueMap.get(i);
            return (
              <g key={i}>
                <rect x={c * cell} y={r * cell} width={cell} height={cell} fill={clue ? (clue.white ? '#ffffff' : '#292524') : 'transparent'} stroke="#d6d3d1" strokeWidth={1} />
                {clue && (
                  <>
                    <rect x={c * cell + 3} y={r * cell + 3} width={cell - 6} height={cell - 6} fill="none" stroke={clue.white ? '#78716c' : '#a8a29e'} strokeWidth={2.5} rx={5} />
                    {clue.arrow > 0 && (
                      <text x={c * cell + cell / 2} y={r * cell + cell / 2 + cell * 0.16} textAnchor="middle" fontSize={cell * 0.42} fontWeight="bold" fill={clue.white ? '#44403c' : '#fafaf9'}>
                        {clue.count}{ARROWS[clue.arrow]}
                      </text>
                    )}
                  </>
                )}
                <circle cx={c * cell + cell / 2} cy={r * cell + cell / 2} r={2.5} fill="#a8a29e" opacity={clue ? 0 : 0.7} />
              </g>
            );
          })}
          {[...edges].map((e) => {
            const [a, b] = e.split('-').map(Number);
            return <line key={e} x1={(a % n) * cell + cell / 2} y1={Math.floor(a / n) * cell + cell / 2} x2={(b % n) * cell + cell / 2} y2={Math.floor(b / n) * cell + cell / 2} stroke="#b45309" strokeWidth={cell * 0.16} strokeLinecap="round" />;
          })}
          {!paused && Array.from({ length: n * n }, (_, i) => {
            const r = Math.floor(i / n), c = i % n;
            const targets: [number, number][] = [];
            if (c + 1 < n) targets.push([i, i + 1]);
            if (r + 1 < n) targets.push([i, i + n]);
            return targets.map(([a, b]) => (
              <line key={`${a}-${b}`} data-edge={`${a}-${b}`}
                x1={c * cell + cell / 2} y1={r * cell + cell / 2}
                x2={(b % n) * cell + cell / 2} y2={Math.floor(b / n) * cell + cell / 2}
                stroke="transparent" strokeWidth={cell * 0.55} style={{ cursor: 'pointer' }}
                onClick={() => toggle(a, b)}>
                <title>{`Wall segment ${a}-${b}`}</title>
              </line>
            ));
          })}
        </svg>
      </div>
      {solved && <div className="mt-3 text-center"><button type="button" className="btn-primary !px-7 !py-3" onClick={() => newGame()}>Next castle ▶</button></div>}
      <p className="mt-3 text-center text-xs opacity-70">Tap between two cell centres to lay/remove wall. ⚪ white clue = inside · ⚫ black clue = outside · 3→ = three wall segments run rightward in that row.</p>
    </div>
  );
}
