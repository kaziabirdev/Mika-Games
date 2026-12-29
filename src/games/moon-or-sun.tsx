import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Moon or Sun (Nikoli): draw ONE loop through every cell.
// 🌙 Moon: the loop TURNS in the moon cell and goes STRAIGHT in at
// least one neighbouring cell. ☀️ Sun: the loop goes STRAIGHT through
// the sun cell and TURNS in at least one neighbouring cell.
type Edge = string;
const ek = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
function baseCycle(n: number): number[] {
  const order: number[] = [];
  const id = (r: number, c: number) => r * n + c;
  for (let c = 0; c < n; c++) order.push(id(0, c));
  for (let r = 1; r < n - 1; r++) {
    if (r % 2 === 1) { for (let c = n - 1; c >= 1; c--) order.push(id(r, c)); }
    else { for (let c = 1; c < n; c++) order.push(id(r, c)); }
  }
  for (let c = n - 1; c >= 0; c--) order.push(id(n - 1, c));
  for (let r = n - 2; r >= 1; r--) order.push(id(r, 0));
  return order;
}
function generate(n: number): { solution: Set<Edge>; clues: Map<number, 'moon' | 'sun'> } {
  let order = baseCycle(n);
  const edgesOf = (ord: number[]) => new Set(ord.map((cell, i) => ek(cell, ord[(i + 1) % ord.length])));
  // random 2x2 switchbacks that keep a single cycle
  for (let attempt = 0; attempt < n * 90; attempt++) {
    const r = Math.floor(Math.random() * (n - 1)), c = Math.floor(Math.random() * (n - 1));
    const a = r * n + c, b = a + 1, d = a + n, e = d + 1;
    const edges = edgesOf(order);
    const horiz = edges.has(ek(a, b)) && edges.has(ek(d, e));
    const vert = edges.has(ek(a, d)) && edges.has(ek(b, e));
    if (!horiz && !vert) continue;
    const next = new Set(edges);
    if (horiz) { next.delete(ek(a, b)); next.delete(ek(d, e)); next.add(ek(a, d)); next.add(ek(b, e)); }
    else { next.delete(ek(a, d)); next.delete(ek(b, e)); next.add(ek(a, b)); next.add(ek(d, e)); }
    // walk the new cycle; accept only if it covers every cell
    const adj = new Map<number, number[]>();
    next.forEach((e2) => { const [x, y] = e2.split('-').map(Number); adj.set(x, [...(adj.get(x) ?? []), y]); adj.set(y, [...(adj.get(y) ?? []), x]); });
    const walk = [0]; let prev = -1, cur = 0;
    for (let i = 0; i < n * n; i++) {
      const nb = (adj.get(cur) ?? []).find((x) => x !== prev);
      if (nb === undefined) break;
      prev = cur; cur = nb;
      if (cur !== 0) walk.push(cur);
    }
    if (walk.length === n * n && cur === 0) order = walk;
  }
  const solution = edgesOf(order);
  const turnAt = (cell: number) => {
    const i = order.indexOf(cell);
    const p = order[(i - 1 + order.length) % order.length], q = order[(i + 1) % order.length];
    return Math.floor(p / n) !== Math.floor(q / n) && p % n !== q % n;
  };
  const candidates: [number, 'moon' | 'sun'][] = [];
  for (let cell = 0; cell < n * n; cell++) {
    const i = order.indexOf(cell);
    const nbs = [order[(i - 1 + order.length) % order.length], order[(i + 1) % order.length]];
    if (turnAt(cell) && nbs.some((x) => !turnAt(x))) candidates.push([cell, 'moon']);
    if (!turnAt(cell) && nbs.some((x) => turnAt(x))) candidates.push([cell, 'sun']);
  }
  candidates.sort(() => Math.random() - 0.5);
  const clues = new Map<number, 'moon' | 'sun'>();
  const want = n === 6 ? 11 : 17;
  for (const [cell, kind] of candidates) {
    if (clues.size >= want) break;
    clues.set(cell, kind);
  }
  return { solution, clues };
}

export default function MoonOrSun() {
  const [n, setN] = useState(6);
  const [puzzle, setPuzzle] = useState(() => generate(6));
  const [edges, setEdges] = useState<Set<Edge>>(new Set());
  const [cursor, setCursor] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('Click between cells to draw the loop through every cell.');
  const { best, submit } = useHighScore('moon-or-sun');
  const solvedRef = useRef(false);

  const check = useMemo(() => {
    const adj = new Map<number, number[]>();
    edges.forEach((e) => { const [x, y] = e.split('-').map(Number); adj.set(x, [...(adj.get(x) ?? []), y]); adj.set(y, [...(adj.get(y) ?? []), x]); });
    const degOk = [...Array(n * n).keys()].every((c) => (adj.get(c) ?? []).length === 2);
    let single = false;
    if (degOk) {
      const seen = new Set([0]); let prev = -1, cur = 0;
      for (let i = 0; i < n * n; i++) {
        const nb = (adj.get(cur) ?? []).find((x) => x !== prev);
        if (nb === undefined) break;
        prev = cur; cur = nb; seen.add(cur);
      }
      single = seen.size === n * n && cur === 0;
    }
    const turnAt = (cell: number) => {
      const nbs = adj.get(cell) ?? [];
      if (nbs.length !== 2) return null;
      return Math.floor(nbs[0] / n) !== Math.floor(nbs[1] / n) && nbs[0] % n !== nbs[1] % n;
    };
    let cluesOk = 0;
    puzzle.clues.forEach((kind, cell) => {
      const t = turnAt(cell);
      const nbs = adj.get(cell) ?? [];
      if (t === null) return;
      if (kind === 'moon' && t && nbs.some((x) => turnAt(x) === false)) cluesOk++;
      if (kind === 'sun' && !t && nbs.some((x) => turnAt(x) === true)) cluesOk++;
    });
    return { degOk, single, cluesOk, solved: single && cluesOk === puzzle.clues.size };
  }, [edges, n, puzzle]);
  const correctEdges = [...edges].filter((e) => puzzle.solution.has(e)).length;

  useEffect(() => {
    if (paused || check.solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, check.solved]);
  useEffect(() => {
    if (check.solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, 2500 - seconds * 3 - hints * 120 + (n - 6) * 700);
      submit(score); sfx.win();
      setMessage(`🎉 Loop complete! Every moon and sun is happy. Score ${score}.`);
    }
  }, [check.solved]); // eslint-disable-line

  const newGame = (size = n) => {
    setN(size); setPuzzle(generate(size)); setEdges(new Set()); setCursor(0);
    setSeconds(0); setHints(0); setPaused(false); solvedRef.current = false;
    setMessage('New puzzle — one loop through every cell, moons turn, suns go straight.');
  };
  const toggle = (a: number, b: number) => {
    if (paused || check.solved) return;
    const key = ek(a, b);
    setEdges((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    sfx.click();
  };
  const hint = () => {
    if (paused || check.solved) return;
    const wrong = [...edges].find((e) => !puzzle.solution.has(e));
    if (wrong) { setEdges((prev) => { const next = new Set(prev); next.delete(wrong); return next; }); }
    else {
      const missing = [...puzzle.solution].find((e) => !edges.has(e));
      if (!missing) return;
      setEdges((prev) => new Set(prev).add(missing));
    }
    setHints((h) => h + 1); sfx.score();
    setMessage('💡 Hint adjusted one loop segment (−120 score).');
  };
  useKeys((e) => {
    const r = Math.floor(cursor / n), c = cursor % n;
    const dirs: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    const nr = r + d[0], nc = c + d[1];
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) return;
    if (e.shiftKey) toggle(cursor, nr * n + nc);
    setCursor(nr * n + nc);
  }, [cursor, n, edges, paused, puzzle]); // eslint-disable-line

  const CELL = 520 / n;
  const center = (cell: number) => [(cell % n) * CELL + CELL / 2, Math.floor(cell / n) * CELL + CELL / 2] as const;
  const potential: [number, number][] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (c < n - 1) potential.push([r * n + c, r * n + c + 1]);
    if (r < n - 1) potential.push([r * n + c, (r + 1) * n + c]);
  }
  return (
    <div data-testid="moon-or-sun-board" data-solved={check.solved ? 1 : 0} data-edges={edges.size} data-correct={correctEdges} data-clues={check.cluesOk} data-size={n}>
      <Hud items={[['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Clues', `${check.cluesOk}/${puzzle.clues.size}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {[6, 8].map((size) => (
          <button key={size} type="button" onClick={() => newGame(size)} className={n === size ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{size}×{size}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" role="status">{paused ? 'Paused.' : message}</p>
      <svg viewBox="0 0 520 520" className="mx-auto w-full max-w-[520px] rounded-2xl bg-indigo-950 shadow-lg" role="grid" aria-label="Moon or Sun grid">
        {[...Array(n * n).keys()].map((cell) => {
          const [x, y] = center(cell);
          const clue = puzzle.clues.get(cell);
          return (
            <g key={cell}>
              <rect x={(cell % n) * CELL + 1} y={Math.floor(cell / n) * CELL + 1} width={CELL - 2} height={CELL - 2}
                fill={cursor === cell ? '#3730a3' : '#1e1b4b'} rx={8} onClick={() => setCursor(cell)} />
              {clue && !paused && <text x={x} y={y + CELL * 0.16} textAnchor="middle" fontSize={CELL * 0.52}>{clue === 'moon' ? '🌙' : '☀️'}</text>}
            </g>
          );
        })}
        {potential.map(([a, b]) => {
          const [x1, y1] = center(a); const [x2, y2] = center(b);
          const on = edges.has(ek(a, b));
          return (
            <g key={ek(a, b)}>
              {on && <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#facc15" strokeWidth={9} strokeLinecap="round" />}
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={CELL * 0.55}
                onClick={() => { setCursor(a); toggle(a, b); }} style={{ cursor: 'pointer' }}>
                <title>{`Toggle loop between cells ${a + 1} and ${b + 1}`}</title>
              </line>
            </g>
          );
        })}
        {[...Array(n * n).keys()].map((cell) => {
          const [x, y] = center(cell);
          return <circle key={`dot-${cell}`} cx={x} cy={y} r={4} fill="#c7d2fe" pointerEvents="none" />;
        })}
      </svg>
      <p className="mt-3 text-center text-sm opacity-70">🌙 loop <b>turns</b> on the moon, straight beside it · ☀️ loop goes <b>straight</b> through the sun, turns beside it. Click between cells; Shift+arrows also draw.</p>
    </div>
  );
}
