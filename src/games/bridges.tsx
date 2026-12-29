import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Bridges (Hashiwokakero): connect every island with 1 or 2 horizontal /
// vertical bridges so each island's number equals its bridge count, bridges
// never cross, and the whole network is one connected group. Puzzles are
// generated from a real solution; any valid network wins.
interface Island { r: number; c: number; clue: number }
interface Puzzle { size: number; islands: Island[]; solution: Map<string, number> }
const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

function neighbours(islands: Island[], i: number): number[] {
  const a = islands[i];
  const result: number[] = [];
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dr, dc] of dirs) {
    let best = -1, bestDist = Infinity;
    islands.forEach((b, j) => {
      if (j === i) return;
      if (dr !== 0 && b.c === a.c && Math.sign(b.r - a.r) === dr && Math.abs(b.r - a.r) < bestDist) { best = j; bestDist = Math.abs(b.r - a.r); }
      if (dc !== 0 && b.r === a.r && Math.sign(b.c - a.c) === dc && Math.abs(b.c - a.c) < bestDist) { best = j; bestDist = Math.abs(b.c - a.c); }
    });
    if (best >= 0) result.push(best);
  }
  return result;
}
function crosses(islands: Island[], a: number, b: number, c: number, d: number): boolean {
  const A = islands[a], B = islands[b], C = islands[c], D = islands[d];
  const aHoriz = A.r === B.r, cHoriz = C.r === D.r;
  if (aHoriz === cHoriz) return false;
  const h = aHoriz ? [A, B] : [C, D];
  const v = aHoriz ? [C, D] : [A, B];
  const hr = h[0].r, hc1 = Math.min(h[0].c, h[1].c), hc2 = Math.max(h[0].c, h[1].c);
  const vc = v[0].c, vr1 = Math.min(v[0].r, v[1].r), vr2 = Math.max(v[0].r, v[1].r);
  return vc > hc1 && vc < hc2 && hr > vr1 && hr < vr2;
}

function generate(size: number, islandTarget: number): Puzzle {
  for (let attempt = 0; attempt < 6000; attempt++) {
    const islands: Island[] = [];
    const occupied = new Set<string>();
    let guard = 0;
    while (islands.length < islandTarget && guard++ < 600) {
      const r = Math.floor(Math.random() * size), c = Math.floor(Math.random() * size);
      if (occupied.has(`${r},${c}`)) continue;
      if (islands.some((i) => Math.abs(i.r - r) + Math.abs(i.c - c) < 2)) continue;
      islands.push({ r, c, clue: 0 });
      occupied.add(`${r},${c}`);
    }
    if (islands.length < islandTarget) continue;
    // Grow a connected solution network.
    const solution = new Map<string, number>();
    const degree = islands.map(() => 0);
    const connected = new Set<number>([0]);
    let ok = true;
    while (connected.size < islands.length) {
      const candidates: [number, number][] = [];
      for (const i of connected) {
        for (const j of neighbours(islands, i)) {
          if (connected.has(j)) continue;
          const blocked = [...solution.keys()].some((k) => {
            const [a, b] = k.split('-').map(Number);
            return crosses(islands, i, j, a, b);
          });
          if (!blocked && degree[i] < 7) candidates.push([i, j]);
        }
      }
      if (!candidates.length) { ok = false; break; }
      const [i, j] = candidates[Math.floor(Math.random() * candidates.length)];
      const count = Math.random() < 0.42 ? 2 : 1;
      solution.set(key(i, j), count);
      degree[i] += count; degree[j] += count;
      connected.add(j);
    }
    if (!ok) continue;
    // Add a few extra bridges for richer clues.
    for (let t = 0; t < islandTarget; t++) {
      const i = Math.floor(Math.random() * islands.length);
      const options = neighbours(islands, i).filter((j) => {
        if (solution.has(key(i, j)) || degree[i] >= 7 || degree[j] >= 7) return false;
        return ![...solution.keys()].some((k) => {
          const [a, b] = k.split('-').map(Number);
          return crosses(islands, i, j, a, b);
        });
      });
      if (!options.length) continue;
      const j = options[Math.floor(Math.random() * options.length)];
      const count = Math.random() < 0.35 ? 2 : 1;
      if (degree[i] + count > 8 || degree[j] + count > 8) continue;
      solution.set(key(i, j), count);
      degree[i] += count; degree[j] += count;
    }
    islands.forEach((isl, i) => { isl.clue = degree[i]; });
    if (islands.some((i) => i.clue === 0 || i.clue > 8)) continue;
    return { size, islands, solution };
  }
  throw new Error('generation failed');
}

const LEVELS = [
  { name: 'Easy 7×7', size: 7, islands: 10 },
  { name: 'Medium 9×9', size: 9, islands: 16 },
  { name: 'Hard 11×11', size: 11, islands: 23 },
];

export default function Bridges() {
  const [level, setLevel] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(LEVELS[0].size, LEVELS[0].islands));
  const [bridges, setBridges] = useState<Map<string, number>>(new Map());
  const [selected, setSelected] = useState(-1);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [moves, setMoves] = useState(0);
  const [message, setMessage] = useState('Tap an island, then a neighbour in line with it, to build bridges.');
  const { best, submit } = useHighScore('bridges-solved');
  const solvedRef = useRef(best);
  const { islands, size } = puzzle;

  const newGame = useCallback((lv: number) => {
    setPuzzle(generate(LEVELS[lv].size, LEVELS[lv].islands));
    setBridges(new Map()); setSelected(-1); setSeconds(0); setMoves(0); setPaused(false);
    setMessage('Tap an island, then a neighbour in line with it, to build bridges.');
  }, []);

  const counts = useMemo(() => {
    const c = islands.map(() => 0);
    bridges.forEach((v, k) => { const [a, b] = k.split('-').map(Number); c[a] += v; c[b] += v; });
    return c;
  }, [bridges, islands]);

  const solved = useMemo(() => {
    if (!islands.every((isl, i) => counts[i] === isl.clue)) return false;
    // Connectivity
    const adj = islands.map(() => [] as number[]);
    bridges.forEach((v, k) => { if (v > 0) { const [a, b] = k.split('-').map(Number); adj[a].push(b); adj[b].push(a); } });
    const seen = new Set<number>([0]);
    const stack = [0];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const nb of adj[cur]) if (!seen.has(nb)) { seen.add(nb); stack.push(nb); }
    }
    return seen.size === islands.length;
  }, [counts, islands, bridges]);

  const wasSolved = useRef(false);
  useEffect(() => {
    if (solved && !wasSolved.current) {
      wasSolved.current = true;
      solvedRef.current += 1;
      submit(solvedRef.current);
      sfx.win();
      setMessage(`🎉 Network complete in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}!`);
    }
    if (!solved) wasSolved.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solved]);

  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);

  const canConnect = (a: number, b: number): string | null => {
    if (a === b) return null;
    const A = islands[a], B = islands[b];
    if (A.r !== B.r && A.c !== B.c) return 'Bridges run only horizontally or vertically.';
    if (!neighbours(islands, a).includes(b)) return 'Another island is in the way.';
    const blocked = [...bridges.entries()].some(([k, v]) => {
      if (v === 0 || k === key(a, b)) return false;
      const [c, d] = k.split('-').map(Number);
      return crosses(islands, a, b, c, d);
    });
    if (blocked) return 'That bridge would cross another bridge.';
    return null;
  };

  const cycleBridge = (a: number, b: number) => {
    if (paused || solved) return;
    const problem = canConnect(a, b);
    if (problem) { setMessage(problem); return; }
    setBridges((prev) => {
      const next = new Map(prev);
      const cur = next.get(key(a, b)) ?? 0;
      const nv = (cur + 1) % 3;
      if (nv === 0) next.delete(key(a, b)); else next.set(key(a, b), nv);
      return next;
    });
    setMoves((m) => m + 1);
    sfx.click();
  };

  const clickIsland = (i: number) => {
    if (paused || solved) return;
    if (selected === -1 || selected === i) { setSelected(selected === i ? -1 : i); sfx.click(); return; }
    cycleBridge(selected, i);
    setSelected(i);
  };

  const hint = () => {
    if (paused || solved) return;
    // Remove a wrong bridge first, else set a missing one to its true count.
    for (const [k, v] of bridges) {
      if ((puzzle.solution.get(k) ?? 0) !== v) {
        const [a, b] = k.split('-').map(Number);
        const target = puzzle.solution.get(k) ?? 0;
        setBridges((prev) => { const next = new Map(prev); if (target === 0) next.delete(k); else next.set(k, target); return next; });
        setSelected(a);
        setMessage(`Hint: the bridge between the highlighted island and its neighbour should be ${target === 0 ? 'removed' : target === 1 ? 'single' : 'double'}.`);
        void b;
        sfx.score();
        return;
      }
    }
    for (const [k, v] of puzzle.solution) {
      if ((bridges.get(k) ?? 0) !== v) {
        const [a] = k.split('-').map(Number);
        setBridges((prev) => { const next = new Map(prev); next.set(k, v); return next; });
        setSelected(a);
        setMessage('Hint: one true bridge built for you from the highlighted island.');
        sfx.score();
        return;
      }
    }
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (!k.startsWith('arrow') && k !== 'enter') return;
    e.preventDefault();
    const cur = selected >= 0 ? selected : 0;
    if (k === 'enter') { clickIsland(cur); return; }
    const dirs: Record<string, [number, number]> = { arrowleft: [0, -1], arrowright: [0, 1], arrowup: [-1, 0], arrowdown: [1, 0] };
    const [dr, dc] = dirs[k];
    const a = islands[cur];
    let bestI = cur, bestScore = Infinity;
    islands.forEach((b, i) => {
      const vr = b.r - a.r, vc = b.c - a.c;
      if (vr * dr + vc * dc <= 0) return;
      const score = Math.abs(vr * dc - vc * dr) * 3 + Math.abs(vr) + Math.abs(vc);
      if (score < bestScore) { bestScore = score; bestI = i; }
    });
    if (e.shiftKey && bestI !== cur) { cycleBridge(cur, bestI); setSelected(bestI); }
    else setSelected(bestI);
  }, [selected, bridges, paused, solved, puzzle]);

  const CELL = 52;
  const dim = (size - 1) * CELL;
  const pos = (i: number) => ({ x: islands[i].c * CELL, y: islands[i].r * CELL });
  const totalBridges = [...bridges.values()].reduce((a, v) => a + v, 0);

  return (
    <div data-testid="bridges-board" data-bridges={totalBridges} data-solved={solved ? '1' : '0'} data-islands={islands.length}>
      <Hud items={[['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Moves', moves], ['Solved', Math.max(best, solvedRef.current)], ['Bridges', totalBridges]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newGame(level)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {LEVELS.map((l, i) => (
          <button key={l.name} type="button" onClick={() => { setLevel(i); newGame(i); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === i ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>{l.name}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
      </div>

      <div className="mx-auto w-full max-w-[540px] rounded-3xl bg-sky-100 p-3 shadow-inner dark:bg-sky-950/60 sm:p-5">
        <svg viewBox={`-30 -30 ${dim + 60} ${dim + 60}`} className="w-full select-none" role="grid" aria-label="Bridges puzzle board">
          {/* Bridges */}
          {[...bridges.entries()].map(([k, v]) => {
            const [a, b] = k.split('-').map(Number);
            const A = pos(a), B = pos(b);
            const horiz = A.y === B.y;
            const offsets = v === 2 ? [-5, 5] : [0];
            return (
              <g key={k} data-bridge={k} data-count={v} onClick={() => cycleBridge(a, b)} className="cursor-pointer" role="button" aria-label={`Bridge with ${v} lanes`}>
                <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="transparent" strokeWidth={26} />
                {offsets.map((o) => (
                  <line key={o}
                    x1={A.x + (horiz ? 0 : o)} y1={A.y + (horiz ? o : 0)}
                    x2={B.x + (horiz ? 0 : o)} y2={B.y + (horiz ? o : 0)}
                    strokeWidth={4.6} strokeLinecap="round"
                    className={solved ? 'stroke-emerald-600' : 'stroke-amber-800 dark:stroke-amber-300'} />
                ))}
              </g>
            );
          })}
          {/* Islands */}
          {islands.map((isl, i) => {
            const { x, y } = pos(i);
            const state = counts[i] > isl.clue ? 'over' : counts[i] === isl.clue ? 'done' : 'open';
            return (
              <g key={i} data-island={i} data-clue={isl.clue} data-count={counts[i]} onClick={() => clickIsland(i)}
                className="cursor-pointer" role="button" aria-label={`Island needing ${isl.clue} bridges, has ${counts[i]}`}>
                {selected === i && <circle cx={x} cy={y} r={27} fill="none" strokeWidth={3.4} strokeDasharray="6 5" className="stroke-violet-500" />}
                <circle cx={x} cy={y} r={21} strokeWidth={3}
                  className={state === 'done'
                    ? 'fill-emerald-200 stroke-emerald-600 dark:fill-emerald-900'
                    : state === 'over'
                      ? 'fill-rose-200 stroke-rose-600 dark:fill-rose-900'
                      : 'fill-amber-100 stroke-amber-700 dark:fill-amber-900 dark:stroke-amber-300'} />
                <text x={x} y={y + 7} textAnchor="middle" fontSize={21} fontWeight={800}
                  className={state === 'over' ? 'fill-rose-700 dark:fill-rose-200' : 'fill-neutral-900 dark:fill-neutral-50'}>
                  {isl.clue}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p data-testid="bridges-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : message}</p>
      {solved && <div className="mt-2 text-center"><button type="button" className="btn-primary" onClick={() => newGame(level)}>Next puzzle</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Tap an island, then a neighbour in the same row/column: each tap cycles no bridge → single → double → none. Numbers must match exactly, bridges never cross, and all islands must connect into one network. Arrow keys select, Shift+arrows build.</p>
    </div>
  );
}
