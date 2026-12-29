import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Slalom (Nikoli's Suraromu): draw ONE loop from the circled number,
// passing straight through every dotted gate exactly once, never running
// along a gate and never entering a black square. The number in the
// circle is the gate count; numbers on black squares at a gate's ends
// say when that gate is passed (1 = first after leaving the circle, in
// either direction). Puzzles are generated around a hidden loop with
// gates laid across its straight stretches; any loop satisfying the
// rules wins.
const N_ = 1, E_ = 2, S_ = 4, W_ = 8;
const DIRS: [number, number, number, number][] = [[0, -1, N_, S_], [1, 0, E_, W_], [0, 1, S_, N_], [-1, 0, W_, E_]];
const PATTERNS = [0, E_ | W_, N_ | S_, N_ | E_, E_ | S_, S_ | W_, W_ | N_];
const shuffle = <T,>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

interface Gate { cross: number; cells: number[]; blacks: number[]; axis: 'h' | 'v'; num: number }
interface Puzzle { n: number; solution: number[]; gates: Gate[]; black: Set<number>; circle: number }
function buildLoop(n: number): [number, number][] {
  const lo = 1, hi = n - 2;
  const path: [number, number][] = [];
  const push = (x: number, y: number) => { if (!path.length || path[path.length - 1][0] !== x || path[path.length - 1][1] !== y) path.push([x, y]); };
  const notchTop = n >= 8, notchBottom = n >= 8;
  for (let x = lo; x <= hi; x++) {
    if (notchTop && x === 3) { push(3, lo); push(3, lo + 1); push(4, lo + 1); push(5, lo + 1); push(5, lo); x = 5; continue; }
    push(x, lo);
  }
  for (let y = lo + 1; y <= hi; y++) push(hi, y);
  for (let x = hi - 1; x >= lo; x--) {
    if (notchBottom && x === n - 4) { push(n - 4, hi); push(n - 4, hi - 1); push(n - 5, hi - 1); push(n - 6, hi - 1); push(n - 6, hi); x = n - 6; continue; }
    push(x, hi);
  }
  for (let y = hi - 1; y > lo; y--) push(lo, y);
  return path;
}
function makePuzzle(n: number): Puzzle {
  const idx = (x: number, y: number) => y * n + x;
  for (let outer = 0; outer < 40; outer++) {
    const t = Math.floor(Math.random() * 8);
    const map = ([x, y]: [number, number]): [number, number] => {
      let a = x, b = y;
      if (t & 1) a = n - 1 - a;
      if (t & 2) b = n - 1 - b;
      if (t & 4) [a, b] = [b, a];
      return [a, b];
    };
    const path = buildLoop(n).map(map);
    const loopSet = new Set(path.map(([x, y]) => idx(x, y)));
    const solution = Array(n * n).fill(0);
    path.forEach(([x, y], i) => {
      const [px, py] = path[(i - 1 + path.length) % path.length];
      const [qx, qy] = path[(i + 1) % path.length];
      let mask = 0;
      for (const [dx, dy, bit] of DIRS) {
        if (x + dx === px && y + dy === py) mask |= bit;
        if (x + dx === qx && y + dy === qy) mask |= bit;
      }
      solution[idx(x, y)] = mask;
    });
    const straights: { x: number; y: number; i: number; axis: 'h' | 'v' }[] = [];
    path.forEach(([x, y], i) => {
      const [px, py] = path[(i - 1 + path.length) % path.length];
      const [qx, qy] = path[(i + 1) % path.length];
      if (px === qx) straights.push({ x, y, i, axis: 'v' });
      else if (py === qy) straights.push({ x, y, i, axis: 'h' });
    });
    for (let attempt = 0; attempt < 300; attempt++) {
      const cands: Omit<Gate, 'num'>[] = [];
      for (const st of straights) {
        const [gdx, gdy] = st.axis === 'h' ? [0, 1] : [1, 0];
        for (const len of [3, 2]) {
          for (let back = 0; back < len; back++) {
            const cells: number[] = [];
            let ok = true;
            for (let k = -back; k < len - back; k++) {
              const x = st.x + gdx * k, y = st.y + gdy * k;
              if (x < 0 || y < 0 || x >= n || y >= n) { ok = false; break; }
              const id = idx(x, y);
              if (k !== 0 && loopSet.has(id)) { ok = false; break; }
              cells.push(id);
            }
            if (!ok) continue;
            const blacks: number[] = [];
            for (const k of [-back - 1, len - back]) {
              const x = st.x + gdx * k, y = st.y + gdy * k;
              if (x < 0 || y < 0 || x >= n || y >= n) continue;
              const id = idx(x, y);
              if (loopSet.has(id)) { ok = false; break; }
              blacks.push(id);
            }
            if (!ok || !blacks.length) continue;
            cands.push({ cross: idx(st.x, st.y), cells, blacks, axis: st.axis });
          }
        }
      }
      const picked: (Omit<Gate, 'num'> & { loopIdx: number })[] = [];
      const used = new Set<number>();
      for (const cand of shuffle(cands)) {
        if (picked.length >= 7) break;
        const all = [...cand.cells, ...cand.blacks];
        if (all.some((id) => used.has(id))) continue;
        const loopIdx = path.findIndex(([x, y]) => idx(x, y) === cand.cross);
        if (picked.some((g) => Math.abs(g.loopIdx - loopIdx) < 2)) continue;
        picked.push({ ...cand, loopIdx });
        all.forEach((id) => used.add(id));
      }
      if (picked.length >= 4) {
        picked.sort((a, b) => a.loopIdx - b.loopIdx);
        const gates: Gate[] = picked.map((g, i) => ({ cross: g.cross, cells: g.cells, blacks: g.blacks, axis: g.axis, num: i + 1 }));
        const black = new Set<number>();
        gates.forEach((g) => g.blacks.forEach((id) => black.add(id)));
        // extra decorative black squares off the loop and gates
        for (let i = 0; i < n * n; i++) {
          if (!loopSet.has(i) && !used.has(i) && Math.random() < 0.22) black.add(i);
        }
        return { n, solution, gates, black, circle: idx(path[0][0], path[0][1]) };
      }
    }
  }
  // fallback (should not happen): plain ring, no gates
  const path = buildLoop(n);
  return { n, solution: Array(n * n).fill(0), gates: [], black: new Set(), circle: idx(path[0][0], path[0][1]) };
}
function checkSlalom(puzzle: Puzzle, grid: number[]): { solved: boolean; gatesOk: number } {
  const { n, gates, black, circle } = puzzle;
  const idx = (x: number, y: number) => y * n + x;
  const deg = (m: number) => [N_, E_, S_, W_].filter((b) => m & b).length;
  let gatesOk = 0;
  const crossGate = new Map<number, Gate>();
  for (const gate of gates) {
    const usedCells = gate.cells.filter((id) => grid[id] !== 0);
    const wantMask = gate.axis === 'h' ? E_ | W_ : N_ | S_;
    if (usedCells.length === 1 && grid[usedCells[0]] === wantMask) {
      gatesOk++;
      crossGate.set(usedCells[0], gate);
    }
  }
  let valid = true;
  let loopCells = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = idx(x, y);
    const m = grid[i];
    if (m === 0) continue;
    if (black.has(i)) valid = false;
    loopCells++;
    if (deg(m) !== 2) valid = false;
    for (const [dx, dy, bit, opp] of DIRS) {
      if (!(m & bit)) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n || !(grid[idx(nx, ny)] & opp)) valid = false;
    }
  }
  if (!valid || loopCells === 0 || grid[circle] === 0 || gatesOk !== gates.length) return { solved: false, gatesOk };
  // walk the loop from the circle, recording gate order
  const order: number[] = [];
  let prev = -1; let cur = circle; let visited = 0;
  for (let guard = 0; guard <= loopCells; guard++) {
    visited++;
    const gate = crossGate.get(cur);
    if (gate) order.push(gate.num);
    const x = cur % n, y = Math.floor(cur / n);
    let next = -1;
    for (const [dx, dy, bit] of DIRS) {
      if (!(grid[cur] & bit)) continue;
      const ni = idx(x + dx, y + dy);
      if (ni !== prev) { next = ni; break; }
    }
    if (next === -1) break;
    prev = cur; cur = next;
    if (cur === circle) break;
  }
  if (cur !== circle || visited !== loopCells) return { solved: false, gatesOk };
  const ascending = order.every((v, i) => v === i + 1);
  const descending = order.every((v, i) => v === order.length - i);
  return { solved: ascending || descending, gatesOk };
}
const SIZES = [6, 7, 8];

export default function Slalom() {
  const [sizeIdx, setSizeIdx] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(7));
  const [grid, setGrid] = useState<number[]>(() => Array(49).fill(0));
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('⛷️ Draw one loop from the circle, straight through every dotted gate in number order!');
  const dragFrom = useRef<number | null>(null);
  const { best, submit } = useHighScore('slalom');
  const n = puzzle.n;
  const status = useMemo(() => checkSlalom(puzzle, grid), [puzzle, grid]);
  const solved = status.solved;
  const score = Math.max(0, status.gatesOk * 60 - hints * 30 + (solved ? 500 : 0));
  const submitted = useRef(false);
  useEffect(() => {
    if (solved && !submitted.current) { submitted.current = true; submit(score); sfx.win(); setMsg(`🎉 Perfect run! All ${puzzle.gates.length} gates cleared in order.`); }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  const newGame = (si: number) => {
    const p = makePuzzle(SIZES[si]);
    setPuzzle(p); setGrid(Array(p.n * p.n).fill(0));
    setHints(0); setSeconds(0); setPaused(false); submitted.current = false;
    setMsg(`⛷️ ${p.gates.length} gates to clear in order — gate 1 first, either direction from the circle.`);
  };
  const cycle = (i: number) => {
    if (paused || solved || puzzle.black.has(i)) return;
    setGrid((g) => g.map((m, k) => k === i ? PATTERNS[(PATTERNS.indexOf(m) + 1) % PATTERNS.length] : m));
    sfx.click();
  };
  const toggleEdge = (a: number, b: number) => {
    if (paused || solved || puzzle.black.has(a) || puzzle.black.has(b)) return;
    const ax = a % n, ay = Math.floor(a / n), bx = b % n, by = Math.floor(b / n);
    const dir = DIRS.find(([dx, dy]) => ax + dx === bx && ay + dy === by);
    if (!dir) return;
    const [, , bit, opp] = dir;
    setGrid((g) => {
      const next = [...g];
      const adding = !(next[a] & bit);
      const setBit = (i: number, bbit: number, on: boolean) => {
        let m = on ? next[i] | bbit : next[i] & ~bbit;
        const arms = [N_, E_, S_, W_].filter((x) => m & x);
        if (arms.length > 2) { const drop = arms.find((x) => x !== bbit)!; m &= ~drop; }
        next[i] = m;
      };
      setBit(a, bit, adding);
      setBit(b, opp, adding);
      return next;
    });
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((m, i) => m !== puzzle.solution[i] ? i : -1).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[0];
    setGrid((g) => g.map((m, k) => k === i ? puzzle.solution[i] : m));
    setHints((h) => h + 1);
    setMsg('💡 Hint placed one track piece.');
    sfx.score();
  };
  useKeys((e) => { if (e.key === 'h' || e.key === 'H') hint(); }, [grid, paused, solved, puzzle]);
  const gateOf = new Map<number, Gate>();
  puzzle.gates.forEach((g) => g.cells.forEach((id) => gateOf.set(id, g)));
  const blackNum = new Map<number, number>();
  puzzle.gates.forEach((g) => g.blacks.forEach((id) => blackNum.set(id, g.num)));
  const cellSvg = (m: number, i: number) => {
    const gate = gateOf.get(i);
    return (
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
        {gate && (gate.axis === 'h'
          ? <line x1="50" y1="2" x2="50" y2="98" stroke="#f59e0b" strokeWidth="6" strokeDasharray="2 9" strokeLinecap="round" />
          : <line x1="2" y1="50" x2="98" y2="50" stroke="#f59e0b" strokeWidth="6" strokeDasharray="2 9" strokeLinecap="round" />)}
        {(m & N_) !== 0 && <line x1="50" y1="50" x2="50" y2="0" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
        {(m & S_) !== 0 && <line x1="50" y1="50" x2="50" y2="100" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
        {(m & W_) !== 0 && <line x1="50" y1="50" x2="0" y2="50" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
        {(m & E_) !== 0 && <line x1="50" y1="50" x2="100" y2="50" stroke="#8b5cf6" strokeWidth="13" strokeLinecap="round" />}
        {m !== 0 && <circle cx="50" cy="50" r="8" fill="#8b5cf6" />}
      </svg>
    );
  };
  return (
    <div data-testid="slalom-board" data-solved={solved ? 1 : 0} data-gates={`${status.gatesOk}/${puzzle.gates.length}`} data-hints={hints} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['Gates', `${status.gatesOk}/${puzzle.gates.length}`], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(sizeIdx)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((sz, i) => (
          <button key={sz} type="button" onClick={() => { setSizeIdx(i); newGame(i); }} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz}×{sz}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={() => { setGrid(Array(n * n).fill(0)); }}><Eraser size={15} /> Clear</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[500px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Slalom board">
        {grid.map((m, i) => {
          const isBlack = puzzle.black.has(i);
          const num = blackNum.get(i);
          return (
            <button key={i} type="button" data-cell={i}
              aria-label={`Cell ${Math.floor(i / n) + 1},${i % n + 1}${isBlack ? ` black${num ? ` gate ${num}` : ''}` : i === puzzle.circle ? ' start circle' : gateOf.has(i) ? ' gate' : ''}`}
              onClick={() => cycle(i)}
              onPointerDown={() => { dragFrom.current = i; }}
              onPointerEnter={(e) => {
                if (e.buttons && dragFrom.current !== null && dragFrom.current !== i) {
                  toggleEdge(dragFrom.current, i);
                  dragFrom.current = i;
                }
              }}
              onPointerUp={() => { dragFrom.current = null; }}
              className={`relative aspect-square border border-neutral-200 dark:border-neutral-700 ${isBlack ? 'bg-neutral-900 dark:bg-neutral-950' : 'bg-white dark:bg-neutral-900'}`}>
              {!paused && !isBlack && cellSvg(m, i)}
              {isBlack && num !== undefined && (
                <span aria-hidden className="absolute inset-0 grid place-items-center text-[clamp(13px,3.6vw,20px)] font-black text-amber-400">{num}</span>
              )}
              {i === puzzle.circle && (
                <span aria-hidden className="absolute left-1/2 top-1/2 z-10 grid h-[56%] w-[56%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px] border-sky-600 bg-sky-100/90 text-[clamp(13px,3.6vw,20px)] font-black text-sky-800">
                  {puzzle.gates.length}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Click a cell to cycle its track, or drag between cells. Cross each dotted gate straight, exactly once, in number order from the circle. Black squares are walls.</p>
    </div>
  );
}
