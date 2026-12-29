import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Shirokuro (Nikoli-style, streamlined): connect each pair of
// same-coloured circles with a path. Paths never cross or share
// cells. Click a circle, then its matching partner — the path is
// drawn for you if a route exists. Click a connected pair to undo.
interface Pair { a: number; b: number; color: 0 | 1 }
interface Puzzle { size: number; pairs: Pair[]; solution: number[][] }
function route(size: number, from: number, to: number, blocked: Set<number>): number[] | null {
  const prev = new Map<number, number>(); const q = [from]; const seen = new Set([from]);
  while (q.length) {
    const cur = q.shift()!;
    if (cur === to) { const path = [cur]; let c = cur; while (prev.has(c)) { c = prev.get(c)!; path.unshift(c); } return path; }
    const r = Math.floor(cur / size), c = cur % size;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc; if (nr < 0 || nc < 0 || nr >= size || nc >= size) continue;
      const n = nr * size + nc;
      if (seen.has(n) || (blocked.has(n) && n !== to)) continue;
      seen.add(n); prev.set(n, cur); q.push(n);
    }
  }
  return null;
}
function generate(size: number, pairCount: number): Puzzle {
  for (let attempt = 0; attempt < 300; attempt++) {
    const cells = [...Array(size * size).keys()].sort(() => Math.random() - 0.5);
    const pairs: Pair[] = [];
    for (let i = 0; i < pairCount; i++) pairs.push({ a: cells[i * 2], b: cells[i * 2 + 1], color: (i % 2) as 0 | 1 });
    const circles = new Set(pairs.flatMap((p) => [p.a, p.b]));
    const occupied = new Set<number>(); const solution: number[][] = []; let ok = true;
    // route longest pairs first for a feasible construction
    const order = [...pairs].sort((x, y) => Math.abs(Math.floor(y.a / size) - Math.floor(y.b / size)) - Math.abs(Math.floor(x.a / size) - Math.floor(x.b / size)));
    for (const p of order) {
      const blocked = new Set([...occupied, ...[...circles].filter((c) => c !== p.a && c !== p.b)]);
      const path = route(size, p.a, p.b, blocked);
      if (!path) { ok = false; break; }
      path.forEach((c) => occupied.add(c));
      solution[pairs.indexOf(p)] = path;
    }
    if (ok) return { size, pairs, solution };
  }
  // fallback tiny guaranteed puzzle
  return { size: 6, pairs: [{ a: 0, b: 5, color: 0 }, { a: 30, b: 35, color: 1 }],
    solution: [[0, 1, 2, 3, 4, 5], [30, 31, 32, 33, 34, 35]] };
}

export default function Shirokuro() {
  const [diff, setDiff] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6, 4));
  const [paths, setPaths] = useState<Record<number, number[]>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('⚪⚫ Connect each pair of same-coloured circles. Click a circle, then its partner!');
  const { best, submit } = useHighScore('shirokuro');
  const solvedRef = useRef(false);
  const connected = Object.keys(paths).length;
  const solved = connected === puzzle.pairs.length;

  const cellPair = useMemo(() => {
    const m = new Map<number, number>();
    puzzle.pairs.forEach((p, i) => { m.set(p.a, i); m.set(p.b, i); });
    return m;
  }, [puzzle]);
  const pathCells = useMemo(() => {
    const m = new Map<number, number>();
    Object.entries(paths).forEach(([i, path]) => path.forEach((c) => m.set(c, Number(i))));
    return m;
  }, [paths]);

  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  useEffect(() => {
    if (solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, 2000 - seconds * 3 - hints * 150 + diff * 600);
      submit(score); sfx.win();
      setMessage(`🎉 All ${puzzle.pairs.length} pairs connected! Score ${score}.`);
    }
  }, [solved]); // eslint-disable-line

  const newGame = (d = diff) => {
    const p = generate([6, 8, 10][d], [4, 6, 8][d]);
    setDiff(d); setPuzzle(p); setPaths({}); setSelected(null);
    setSeconds(0); setHints(0); setPaused(false); solvedRef.current = false;
    setMessage('New puzzle — connect black to black, white to white. Paths cannot cross!');
  };
  const tryConnect = (i: number, current: Record<number, number[]>): Record<number, number[]> | null => {
    const p = puzzle.pairs[i];
    const occupied = new Set<number>();
    Object.entries(current).forEach(([k, path]) => { if (Number(k) !== i) path.forEach((c) => occupied.add(c)); });
    puzzle.pairs.forEach((q, qi) => { if (qi !== i) { occupied.add(q.a); occupied.add(q.b); } });
    const path = route(puzzle.size, p.a, p.b, occupied);
    return path ? { ...current, [i]: path } : null;
  };
  const clickCell = (cell: number) => {
    if (paused || solved) return;
    const pi = cellPair.get(cell);
    if (pi === undefined) { setSelected(null); return; }
    if (paths[pi]) {
      setPaths((cur) => { const n = { ...cur }; delete n[pi]; return n; });
      setSelected(null); sfx.click();
      setMessage('↩️ Pair disconnected — try another route.');
      return;
    }
    if (selected === null) { setSelected(pi); sfx.click(); setMessage(`${puzzle.pairs[pi].color === 0 ? '⚫ Black' : '⚪ White'} circle selected — click its partner!`); return; }
    if (selected === pi) {
      const next = tryConnect(pi, paths);
      if (next) { setPaths(next); setSelected(null); sfx.score(); setMessage(`✅ Connected! ${Object.keys(next).length}/${puzzle.pairs.length} pairs.`); }
      else { sfx.hit(); setMessage('🚧 No route — another path blocks it. Disconnect a pair and reroute!'); }
      return;
    }
    if (puzzle.pairs[selected].color !== puzzle.pairs[pi].color) {
      sfx.hit(); setMessage('❌ Colours must match — black to black, white to white!'); setSelected(pi); return;
    }
    setSelected(pi);
    setMessage('That is a different pair — click it again to connect it.');
  };
  const hint = () => {
    if (paused || solved) return;
    // reset to solution routes progressively: connect first unconnected via solution, clearing blockers
    const idx = puzzle.pairs.findIndex((_, i) => !paths[i]);
    if (idx < 0) return;
    setPaths((cur) => {
      const next = { ...cur };
      const solCells = new Set(puzzle.solution[idx]);
      Object.keys(next).forEach((k) => { if (next[Number(k)].some((c) => solCells.has(c))) delete next[Number(k)]; });
      next[idx] = puzzle.solution[idx];
      return next;
    });
    setHints((h) => h + 1); sfx.score();
    setMessage('💡 Hint connected one pair (−150 score).');
  };
  useKeys((e) => { if (e.key.toLowerCase() === 'h') hint(); }, [paths, puzzle, paused]); // eslint-disable-line

  const size = puzzle.size;
  return (
    <div data-testid="shirokuro-board" data-solved={solved ? 1 : 0} data-connected={connected} data-pairs={puzzle.pairs.length} data-hints={hints} data-size={size}>
      <Hud items={[['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Connected', `${connected}/${puzzle.pairs.length}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {['Easy 6×6', 'Medium 8×8', 'Hard 10×10'].map((n, i) => (
          <button key={n} type="button" onClick={() => newGame(i)} className={diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 rounded-xl bg-neutral-100 px-4 py-2 text-sm font-medium dark:bg-neutral-800" role="status">{paused ? 'Paused.' : message}</p>
      <div className="mx-auto grid w-full max-w-[520px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))` }} role="grid" aria-label="Shirokuro grid">
        {Array.from({ length: size * size }, (_, cell) => {
          const pi = cellPair.get(cell);
          const onPath = pathCells.get(cell);
          const pair = pi !== undefined ? puzzle.pairs[pi] : onPath !== undefined ? puzzle.pairs[onPath] : null;
          return (
            <button key={cell} type="button" onClick={() => clickCell(cell)}
              aria-label={pi !== undefined ? `${puzzle.pairs[pi].color === 0 ? 'Black' : 'White'} circle pair ${pi + 1}` : `Cell ${cell + 1}`}
              className={`aspect-square border border-neutral-300 text-[clamp(16px,4.5vw,28px)] leading-none dark:border-neutral-700
                ${pair ? (pair.color === 0 ? 'bg-neutral-700/70' : 'bg-amber-100 dark:bg-amber-900/50') : 'bg-white dark:bg-neutral-900'}
                ${pi !== undefined && selected === pi ? 'ring-4 ring-inset ring-violet-500' : ''}`}>
              {paused ? '' : pi !== undefined ? (puzzle.pairs[pi].color === 0 ? '⚫' : '⚪') : onPath !== undefined ? '·' : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Connect same colours; paths never cross or share cells. Click a connected pair to undo it.</p>
    </div>
  );
}
