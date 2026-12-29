import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Dotchi Loop (Nikoli): draw ONE loop through every white circle,
// avoiding black circles. Inside each room the loop must go
// straight through ALL its white circles, or turn at ALL of them —
// you decide which. Generated from a real loop + rooms; any loop
// obeying every rule wins (rule-based validation).
interface Puzzle {
  n: number;
  regions: number[];
  white: Set<number>;
  black: Set<number>;
  solution: Set<string>; // edge keys "a-b" with a<b
}
const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const neighbours = (i: number, n: number) => {
  const r = Math.floor(i / n), c = i % n, out: number[] = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
};
function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 60; attempt++) {
    // start from a rectangle perimeter cycle, then deform it
    const cycle: number[] = [];
    const lo = 1, hi = n - 2;
    for (let c = lo; c <= hi; c++) cycle.push(lo * n + c);
    for (let r = lo + 1; r <= hi; r++) cycle.push(r * n + hi);
    for (let c = hi - 1; c >= lo; c--) cycle.push(hi * n + c);
    for (let r = hi - 1; r > lo; r--) cycle.push(r * n + lo);
    const inCycle = new Set(cycle);
    for (let d = 0; d < n * 3; d++) {
      const i = Math.floor(Math.random() * cycle.length);
      const a = cycle[i], b = cycle[(i + 1) % cycle.length];
      const ar = Math.floor(a / n), ac = a % n, br = Math.floor(b / n), bc = b % n;
      const dr = br - ar, dc = bc - ac;
      // perpendicular detour a -> a' -> b' -> b
      for (const [pr, pc] of [[dc, dr], [-dc, -dr]] as const) {
        const a2 = (ar + pr) * n + (ac + pc), b2 = (br + pr) * n + (bc + pc);
        const inBounds = (x: number) => x >= 0 && x < n * n;
        if (!inBounds(a2) || !inBounds(b2)) continue;
        if (Math.floor(a2 / n) !== ar + pr || Math.floor(b2 / n) !== br + pr) continue;
        if (inCycle.has(a2) || inCycle.has(b2)) continue;
        // keep the loop simple: new cells must not touch other cycle cells
        const touches = (x: number, ok: number[]) => neighbours(x, n).some((y) => inCycle.has(y) && !ok.includes(y));
        if (touches(a2, [a]) || touches(b2, [b])) continue;
        cycle.splice(i + 1, 0, a2, b2);
        inCycle.add(a2); inCycle.add(b2);
        break;
      }
    }
    const solution = new Set<string>();
    for (let i = 0; i < cycle.length; i++) solution.add(edgeKey(cycle[i], cycle[(i + 1) % cycle.length]));
    const kindOf = (i: number): 'straight' | 'turn' => {
      const idx = cycle.indexOf(i);
      const prev = cycle[(idx - 1 + cycle.length) % cycle.length];
      const next = cycle[(idx + 1) % cycle.length];
      return Math.floor(prev / n) === Math.floor(next / n) || prev % n === next % n ? 'straight' : 'turn';
    };
    // carve rooms by random growth
    const regions = new Array(n * n).fill(-1);
    let regionId = 0;
    const order = [...Array(n * n).keys()].sort(() => Math.random() - 0.5);
    for (const seed of order) {
      if (regions[seed] !== -1) continue;
      const size = 3 + Math.floor(Math.random() * 4);
      const room = [seed]; regions[seed] = regionId;
      let guard = 0;
      while (room.length < size && guard++ < 40) {
        const frontier = room.flatMap((x) => neighbours(x, n)).filter((x) => regions[x] === -1);
        if (!frontier.length) break;
        const pick = frontier[Math.floor(Math.random() * frontier.length)];
        regions[pick] = regionId; room.push(pick);
      }
      regionId++;
    }
    // white circles: per room, circle loop cells of ONE kind only
    const white = new Set<number>();
    for (let r = 0; r < regionId; r++) {
      const cells = cycle.filter((i) => regions[i] === r);
      if (!cells.length) continue;
      const straights = cells.filter((i) => kindOf(i) === 'straight');
      const turns = cells.filter((i) => kindOf(i) === 'turn');
      const pool = straights.length && turns.length
        ? (Math.random() < 0.5 ? straights : turns)
        : (straights.length ? straights : turns);
      const shuffled = [...pool].sort(() => Math.random() - 0.5);
      for (const i of shuffled.slice(0, Math.min(2, shuffled.length))) white.add(i);
    }
    if (white.size < Math.max(5, n - 1)) continue;
    const black = new Set<number>();
    for (let i = 0; i < n * n; i++) if (!inCycle.has(i) && Math.random() < 0.4) black.add(i);
    if (black.size < 2) continue;
    return { n, regions, white, black, solution };
  }
  // deterministic fallback: plain rectangle, one region per row band
  const n2 = n;
  const regions = Array.from({ length: n2 * n2 }, (_, i) => Math.floor(i / n2));
  const white = new Set([n2 + 1, n2 + n2 - 2, (n2 - 2) * n2 + 1]);
  const black = new Set([0, n2 * n2 - 1]);
  const solution = new Set<string>();
  const cyc: number[] = [];
  for (let c = 1; c <= n2 - 2; c++) cyc.push(n2 + c);
  for (let r = 2; r <= n2 - 2; r++) cyc.push(r * n2 + n2 - 2);
  for (let c = n2 - 3; c >= 1; c--) cyc.push((n2 - 2) * n2 + c);
  for (let r = n2 - 3; r > 1; r--) cyc.push(r * n2 + 1);
  for (let i = 0; i < cyc.length; i++) solution.add(edgeKey(cyc[i], cyc[(i + 1) % cyc.length]));
  return { n: n2, regions, white, black, solution };
}
function validate(p: Puzzle, edges: Set<string>): { ok: boolean; why: string } {
  const deg = new Array(p.n * p.n).fill(0);
  const adj = new Map<number, number[]>();
  for (const e of edges) {
    const [a, b] = e.split('-').map(Number);
    deg[a]++; deg[b]++;
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  }
  for (const i of p.black) if (deg[i] > 0) return { ok: false, why: 'Loop enters a black circle.' };
  for (const i of p.white) if (deg[i] !== 2) return { ok: false, why: 'Every white circle must be on the loop.' };
  const onLoop = deg.map((d, i) => (d > 0 ? i : -1)).filter((i) => i >= 0);
  if (!onLoop.length) return { ok: false, why: 'Draw the loop!' };
  for (const i of onLoop) if (deg[i] !== 2) return { ok: false, why: 'Loop cells need exactly two links — no branches or dead ends.' };
  // single cycle?
  const seen = new Set<number>();
  const stack = [onLoop[0]];
  while (stack.length) {
    const x = stack.pop()!;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const y of adj.get(x) ?? []) stack.push(y);
  }
  if (seen.size !== onLoop.length) return { ok: false, why: 'That is more than one loop.' };
  // room rule
  const kind = (i: number) => {
    const [a, b] = adj.get(i)!;
    return Math.floor(a / p.n) === Math.floor(b / p.n) || a % p.n === b % p.n ? 'straight' : 'turn';
  };
  const byRoom = new Map<number, Set<string>>();
  for (const i of p.white) {
    const room = p.regions[i];
    if (!byRoom.has(room)) byRoom.set(room, new Set());
    byRoom.get(room)!.add(kind(i));
  }
  for (const kinds of byRoom.values()) if (kinds.size > 1) return { ok: false, why: 'A room mixes straight and turning white circles — each room must agree!' };
  return { ok: true, why: 'Perfect loop!' };
}

export default function DotchiLoop() {
  const [sizeIdx, setSizeIdx] = useState(0);
  const sizes = [6, 8, 10];
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [edges, setEdges] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('⚪ Draw one loop through every white circle, avoiding ⚫ black. In each room, white circles all go straight — or all turn!');
  const { best, submit } = useHighScore('dotchi-loop');
  const solvedRef = useRef(false);
  const result = useMemo(() => validate(puzzle, edges), [puzzle, edges]);
  const solved = result.ok;

  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  useEffect(() => {
    if (solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, 2500 - seconds * 3 - hints * 120 + sizeIdx * 700);
      submit(score); sfx.win();
      setMessage(`🎉 Dotchi Loop solved in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}! Score ${score}. Every room agreed!`);
    }
  }, [solved]); // eslint-disable-line

  const newGame = (idx = sizeIdx) => {
    setSizeIdx(idx);
    setPuzzle(generate(sizes[idx]));
    setEdges(new Set()); setSelected(null); setSeconds(0); setHints(0);
    setPaused(false); solvedRef.current = false;
    setMessage(`New ${sizes[idx]}×${sizes[idx]} puzzle — tap a cell, then a neighbour, to toggle a link.`);
  };
  const tap = (i: number) => {
    if (paused || solved) return;
    if (selected === null) { setSelected(i); sfx.click(); return; }
    if (selected === i) { setSelected(null); return; }
    if (!neighbours(selected, puzzle.n).includes(i)) { setSelected(i); return; }
    const key = edgeKey(selected, i);
    setEdges((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
    setSelected(i);
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = [...edges].filter((e) => !puzzle.solution.has(e));
    const missing = [...puzzle.solution].filter((e) => !edges.has(e));
    setEdges((prev) => {
      const next = new Set(prev);
      if (wrong.length) next.delete(wrong[0]);
      else if (missing.length) next.add(missing[0]);
      return next;
    });
    setHints((h) => h + 1); sfx.score();
    setMessage(wrong.length ? '💡 Hint removed a wrong link (−120 score).' : '💡 Hint added a correct link (−120 score).');
  };
  const check = () => {
    if (solved) return;
    setMessage(result.ok ? '🎉 Perfect!' : `🔍 ${result.why}`);
    if (!result.ok) sfx.hit();
  };
  useKeys((e) => {
    if (e.key.toLowerCase() === 'h') hint();
    if (e.key.toLowerCase() === 'p') setPaused((p) => !p);
  }, [edges, puzzle, paused, solved]); // eslint-disable-line

  const n = puzzle.n;
  const cell = 480 / n;
  const centre = (i: number) => ({ x: (i % n) * cell + cell / 2, y: Math.floor(i / n) * cell + cell / 2 });
  return (
    <div data-testid="dotchi-board" data-solved={solved ? 1 : 0} data-edges={edges.size}
      data-white={puzzle.white.size} data-black={puzzle.black.size} data-hints={hints} data-size={n}>
      <Hud items={[['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['⚪ circles', puzzle.white.size], ['Links', edges.size], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {sizes.map((sz, i) => (
          <button key={sz} type="button" onClick={() => newGame(i)} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz}×{sz}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
        <button type="button" onClick={check} className="btn-secondary !px-4 !py-1.5">✓ Check</button>
        <button type="button" onClick={() => { setEdges(new Set()); setSelected(null); }} className="btn-secondary !px-4 !py-1.5">Clear</button>
      </div>
      <p className="mb-3 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" role="status">{paused ? 'Paused.' : message}</p>
      <div className="relative mx-auto w-full max-w-[480px]">
        <svg viewBox="0 0 480 480" className="w-full rounded-xl border-4 border-neutral-800 bg-white shadow-lg dark:border-neutral-200 dark:bg-neutral-900" role="grid" aria-label="Dotchi Loop grid">
          {Array.from({ length: n * n }, (_, i) => {
            const r = Math.floor(i / n), c = i % n;
            const room = puzzle.regions[i];
            const rightRoom = c < n - 1 ? puzzle.regions[i + 1] : -1;
            const downRoom = r < n - 1 ? puzzle.regions[i + n] : -1;
            return (
              <g key={i}>
                <rect x={c * cell} y={r * cell} width={cell} height={cell}
                  fill={selected === i ? 'rgba(20,184,166,0.35)' : room % 2 ? 'rgba(20,184,166,0.07)' : 'transparent'}
                  stroke="#d4d4d8" strokeWidth="1" />
                {rightRoom !== room && <line x1={(c + 1) * cell} y1={r * cell} x2={(c + 1) * cell} y2={(r + 1) * cell} stroke="#262626" strokeWidth="4" />}
                {downRoom !== room && <line x1={c * cell} y1={(r + 1) * cell} x2={(c + 1) * cell} y2={(r + 1) * cell} stroke="#262626" strokeWidth="4" />}
              </g>
            );
          })}
          {[...edges].map((e) => {
            const [a, b] = e.split('-').map(Number);
            const pa = centre(a), pb = centre(b);
            return <line key={e} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="#0d9488" strokeWidth={cell * 0.22} strokeLinecap="round" />;
          })}
          {[...puzzle.white].map((i) => { const p = centre(i); return <circle key={`w${i}`} cx={p.x} cy={p.y} r={cell * 0.3} fill="white" stroke="#262626" strokeWidth="3" />; })}
          {[...puzzle.black].map((i) => { const p = centre(i); return <circle key={`b${i}`} cx={p.x} cy={p.y} r={cell * 0.3} fill="#262626" stroke="#262626" strokeWidth="3" />; })}
          {Array.from({ length: n * n }, (_, i) => (
            <rect key={`hit${i}`} x={(i % n) * cell} y={Math.floor(i / n) * cell} width={cell} height={cell}
              fill="transparent" onClick={() => tap(i)} style={{ cursor: 'pointer' }}
              aria-label={`Cell row ${Math.floor(i / n) + 1} column ${(i % n) + 1}`} />
          ))}
        </svg>
        {paused && <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/60 text-2xl font-black text-white">Paused</div>}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Tap a cell then a neighbour to toggle a link. One loop, every ⚪, no ⚫ — and each room's ⚪ circles all straight or all turning!</p>
    </div>
  );
}
