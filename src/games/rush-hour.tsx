import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Rush Hour traffic puzzle: slide cars and trucks (they only move along their
// own axis) to free the red car through the exit. Puzzles are generated and
// BFS-verified solvable with a minimum-move target; Hint plays the next
// optimal move from a fresh BFS solve of your current position.
const N = 6;
interface Vehicle { x: number; y: number; len: number; horiz: boolean; color: string; emoji: string }
const COLORS = ['#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ec4899', '#06b6d4', '#f97316', '#84cc16', '#6366f1', '#14b8a6', '#f43f5e', '#0ea5e9'];

function cellsOf(v: Vehicle, x = v.x, y = v.y): [number, number][] {
  return Array.from({ length: v.len }, (_, i) => (v.horiz ? [x + i, y] : [x, y + i]) as [number, number]);
}
function occupancy(vehicles: Vehicle[], skip = -1): Set<string> {
  const occ = new Set<string>();
  vehicles.forEach((v, i) => { if (i !== skip) cellsOf(v).forEach(([x, y]) => occ.add(`${x},${y}`)); });
  return occ;
}
function canSlide(vehicles: Vehicle[], i: number, dx: number, dy: number): boolean {
  const v = vehicles[i];
  if (v.horiz && dy !== 0) return false;
  if (!v.horiz && dx !== 0) return false;
  const nx = v.x + dx, ny = v.y + dy;
  const occ = occupancy(vehicles, i);
  return cellsOf(v, nx, ny).every(([x, y]) => x >= 0 && y >= 0 && x < N && y < N && !occ.has(`${x},${y}`));
}
const isSolved = (vehicles: Vehicle[]) => vehicles[0].x + vehicles[0].len >= N; // red car reaches exit edge

/** BFS minimum slides to solve (bitmask occupancy); returns first move and distance, or null. */
function bfsSolve(vehicles: Vehicle[], cap = 160000): { dist: number; first: [number, number, number] } | null {
  if (isSolved(vehicles)) return { dist: 0, first: [-1, 0, 0] };
  // Precompute a 36-bit cell mask for every vehicle at every axis position.
  const masks = vehicles.map((v) => {
    const arr: bigint[] = [];
    for (let pos = 0; pos <= N - v.len; pos++) {
      let mask = 0n;
      for (let k = 0; k < v.len; k++) {
        const x = v.horiz ? pos + k : v.x;
        const y = v.horiz ? v.y : pos + k;
        mask |= 1n << BigInt(y * N + x);
      }
      arr.push(mask);
    }
    return arr;
  });
  const startPos = vehicles.map((v) => (v.horiz ? v.x : v.y));
  const keyOf = (pos: number[]) => pos.join(',');
  const seen = new Map<string, { prev: string; move: [number, number, number] }>();
  seen.set(keyOf(startPos), { prev: '', move: [-1, 0, 0] });
  let frontier: number[][] = [startPos];
  let dist = 0;
  while (frontier.length && seen.size < cap) {
    dist++;
    const next: number[][] = [];
    for (const state of frontier) {
      const key = keyOf(state);
      let occAll = 0n;
      for (let i = 0; i < state.length; i++) occAll |= masks[i][state[i]];
      for (let i = 0; i < state.length; i++) {
        const occWithout = occAll ^ masks[i][state[i]];
        for (const dir of [-1, 1]) {
          let pos = state[i];
          let steps = 0;
          while (pos + dir >= 0 && pos + dir <= N - vehicles[i].len && (masks[i][pos + dir] & occWithout) === 0n) {
            pos += dir; steps++;
            const ns = [...state]; ns[i] = pos;
            const k = keyOf(ns);
            if (seen.has(k)) continue;
            const v = vehicles[i];
            seen.set(k, { prev: key, move: [i, v.horiz ? dir * steps : 0, v.horiz ? 0 : dir * steps] });
            if (ns[0] + vehicles[0].len >= N) {
              let ck = k;
              let first = seen.get(ck)!.move;
              while (seen.get(ck)!.prev && seen.get(seen.get(ck)!.prev)!.prev) {
                ck = seen.get(ck)!.prev;
                first = seen.get(ck)!.move;
              }
              if (seen.get(ck)!.prev) first = seen.get(ck)!.move;
              return { dist, first };
            }
            next.push(ns);
          }
        }
      }
    }
    frontier = next;
  }
  return null;
}

function generate(level: number): { vehicles: Vehicle[]; optimal: number } {
  const vehicleCount = Math.min(8 + level, 13);
  const minDist = 4 + level * 2;
  for (let attempt = 0; attempt < 400; attempt++) {
    const vehicles: Vehicle[] = [{ x: 0, y: 2, len: 2, horiz: true, color: '#ef4444', emoji: '🚗' }];
    let guard = 0;
    while (vehicles.length < vehicleCount && guard++ < 300) {
      const horiz = Math.random() < 0.5;
      const len = Math.random() < 0.32 ? 3 : 2;
      const x = Math.floor(Math.random() * (horiz ? N - len + 1 : N));
      const y = Math.floor(Math.random() * (horiz ? N : N - len + 1));
      if (y === 2 && horiz && x < 3) continue; // keep red car's start lane partly clear
      const cand: Vehicle = { x, y, len, horiz, color: COLORS[(vehicles.length - 1) % COLORS.length], emoji: len === 3 ? '🚚' : '🚙' };
      const occ = occupancy(vehicles);
      if (cellsOf(cand).some(([cx, cy]) => occ.has(`${cx},${cy}`))) continue;
      vehicles.push(cand);
    }
    // Must block the exit lane
    const blocked = vehicles.slice(1).some((v) => cellsOf(v).some(([x, y]) => y === 2 && x >= 2));
    if (!blocked) continue;
    const solved = bfsSolve(vehicles, 60000);
    if (solved && solved.dist >= minDist && solved.dist <= minDist + 22) {
      return { vehicles, optimal: solved.dist };
    }
  }
  // Fallback simple verified layout
  const vehicles: Vehicle[] = [
    { x: 0, y: 2, len: 2, horiz: true, color: '#ef4444', emoji: '🚗' },
    { x: 4, y: 0, len: 3, horiz: false, color: COLORS[0], emoji: '🚚' },
    { x: 2, y: 4, len: 2, horiz: true, color: COLORS[1], emoji: '🚙' },
    { x: 0, y: 5, len: 3, horiz: true, color: COLORS[2], emoji: '🚚' },
    { x: 5, y: 4, len: 2, horiz: false, color: COLORS[3], emoji: '🚙' },
  ];
  return { vehicles, optimal: bfsSolve(vehicles)?.dist ?? 3 };
}

export default function RushHour() {
  const [level, setLevel] = useState(1);
  const [initial] = useState(() => generate(1));
  const [vehicles, setVehicles] = useState<Vehicle[]>(initial.vehicles);
  const [optimal, setOptimal] = useState(initial.optimal);
  const [selected, setSelected] = useState(0);
  const [moves, setMoves] = useState(0);
  const [history, setHistory] = useState<Vehicle[][]>([]);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const dragRef = useRef<{ i: number; startX: number; startY: number; moved: boolean } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const { best, submit } = useHighScore('rush-hour-solved');
  const solvedRef = useRef(best);

  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const newGame = (lv: number) => {
    const g = generate(lv);
    setLevel(lv); setVehicles(g.vehicles); setOptimal(g.optimal);
    setSelected(0); setMoves(0); setHistory([]); setWon(false);
    setSeconds(0); setHints(0); setPaused(false);
  };

  const applySlide = (i: number, dx: number, dy: number, countMove = true) => {
    if (paused || won) return false;
    // slide as far as requested, step by step
    let cur = vehicles;
    let steps = 0;
    const stepX = Math.sign(dx), stepY = Math.sign(dy);
    const total = Math.abs(dx) + Math.abs(dy);
    while (steps < total && canSlide(cur, i, stepX, stepY)) {
      cur = cur.map((v, j) => (j === i ? { ...v, x: v.x + stepX, y: v.y + stepY } : v));
      steps++;
    }
    if (!steps) return false;
    setHistory((h) => [...h.slice(-60), vehicles]);
    setVehicles(cur);
    if (countMove) setMoves((m) => m + 1);
    sfx.click();
    if (isSolved(cur)) {
      setWon(true);
      solvedRef.current += 1;
      submit(solvedRef.current);
      sfx.win();
    }
    return true;
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow')) e.preventDefault();
    if (paused || won) return;
    const v = vehicles[selected];
    if (!v) return;
    if (k === 'arrowleft' || k === 'a') applySlide(selected, -1, 0);
    else if (k === 'arrowright' || k === 'd') applySlide(selected, 1, 0);
    else if (k === 'arrowup' || k === 'w') applySlide(selected, 0, -1);
    else if (k === 'arrowdown' || k === 's') applySlide(selected, 0, 1);
    else if (k === 'tab') { e.preventDefault(); setSelected((selected + 1) % vehicles.length); }
  }, [vehicles, selected, paused, won]);

  const undo = () => {
    if (!history.length || paused) return;
    setVehicles(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setMoves((m) => Math.max(0, m - 1));
    setWon(false);
  };

  const hint = () => {
    if (paused || won) return;
    const solved = bfsSolve(vehicles);
    if (!solved || solved.first[0] < 0) return;
    const [i, dx, dy] = solved.first;
    setSelected(i);
    setHints((h) => h + 1);
    applySlide(i, dx, dy);
  };

  const cellSize = 100 / N;
  const fmt = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  const message = useMemo(() => won
    ? `🎉 Escaped in ${moves} moves (optimal ${optimal}) and ${fmt(seconds)}!`
    : 'Slide vehicles along their axis. Get the red car 🚗 out the right exit!',
  [won, moves, optimal, seconds]);

  return (
    <div data-testid="rush-hour-board" data-moves={moves} data-won={won ? '1' : '0'} data-vehicles={vehicles.length}>
      <Hud items={[['Level', level], ['Moves', moves], ['Optimal', optimal || '—'], ['Time', fmt(seconds)], ['Solved', Math.max(best, solvedRef.current)]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newGame(level)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {[1, 2, 3, 4, 5].map((lv) => (
          <button key={lv} type="button" onClick={() => newGame(lv)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === lv ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>Level {lv}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={undo} disabled={!history.length}><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint move ({hints})</button>
      </div>
      <div className="relative mx-auto w-fit max-w-full">
        <div ref={boardRef} className="relative rounded-2xl border-4 border-neutral-700 bg-neutral-300 shadow-lg dark:bg-neutral-800"
          style={{ width: 'min(calc(92vw - 44px), 480px)', aspectRatio: '1' }} role="grid" aria-label="Rush Hour board">
          {/* grid cells */}
          {Array.from({ length: N * N }, (_, i) => (
            <div key={i} className="absolute border border-neutral-400/40 dark:border-neutral-700"
              style={{ left: `${(i % N) * cellSize}%`, top: `${Math.floor(i / N) * cellSize}%`, width: `${cellSize}%`, height: `${cellSize}%` }} />
          ))}
          {/* exit */}
          <div className="absolute grid place-items-center text-2xl" aria-label="Exit"
            style={{ right: -34, top: `${2 * cellSize}%`, width: 32, height: `${cellSize}%` }}>➡️</div>
          <div className="absolute bg-green-500/50" style={{ right: 0, top: `${2 * cellSize}%`, width: 6, height: `${cellSize}%` }} />
          {vehicles.map((v, i) => (
            <button key={i} type="button" data-vehicle={i} disabled={paused || won}
              aria-label={`${i === 0 ? 'Red car' : v.len === 3 ? 'Truck' : 'Car'} ${v.horiz ? 'horizontal' : 'vertical'}`}
              onClick={() => setSelected(i)}
              onPointerDown={(e) => { dragRef.current = { i, startX: e.clientX, startY: e.clientY, moved: false }; setSelected(i); }}
              onPointerMove={(e) => {
                const drag = dragRef.current;
                if (!drag || drag.i !== i || !boardRef.current) return;
                const cellPx = boardRef.current.getBoundingClientRect().width / N;
                const dxCells = Math.round((e.clientX - drag.startX) / cellPx);
                const dyCells = Math.round((e.clientY - drag.startY) / cellPx);
                if (v.horiz && dxCells !== 0) {
                  if (applySlide(i, dxCells, 0, !drag.moved)) { drag.moved = true; drag.startX = e.clientX; }
                } else if (!v.horiz && dyCells !== 0) {
                  if (applySlide(i, 0, dyCells, !drag.moved)) { drag.moved = true; drag.startY = e.clientY; }
                }
              }}
              onPointerUp={() => { dragRef.current = null; }}
              className={`absolute grid place-items-center rounded-xl text-3xl shadow-md transition-all duration-150 touch-none select-none ${selected === i ? 'ring-4 ring-white ring-offset-2 ring-offset-neutral-500 z-10' : ''}`}
              style={{
                left: `calc(${v.x * cellSize}% + 3px)`, top: `calc(${v.y * cellSize}% + 3px)`,
                width: `calc(${(v.horiz ? v.len : 1) * cellSize}% - 6px)`,
                height: `calc(${(!v.horiz ? v.len : 1) * cellSize}% - 6px)`,
                backgroundColor: v.color,
              }}>
              <span style={{ transform: v.horiz ? 'none' : 'rotate(90deg)' }}>{v.emoji}</span>
            </button>
          ))}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-xl font-black text-white">Paused</div>}
      </div>
      <p data-testid="rush-hour-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : message}</p>
      {won && <div className="mt-2 text-center"><button type="button" className="btn-primary" onClick={() => newGame(Math.min(5, level + 1))}>Next level</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Drag a vehicle, or tap to select then use arrow keys/WASD (Tab switches vehicle). Vehicles only slide along their own axis. Every puzzle is verified solvable — beat the optimal move count!</p>
    </div>
  );
}
