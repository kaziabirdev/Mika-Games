import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Numberlink (Flow): connect each pair of matching dots with a pipe and
// fill every cell. Puzzles are generated from a Hamiltonian snake split
// into paths, so a full-board solution always exists.
const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ec4899', '#06b6d4', '#f97316', '#84cc16'];
interface Puzzle { n: number; ends: [number, number][]; solution: number[] }
function generate(n: number): Puzzle {
  // Hamiltonian snake (random orientation) split into path segments.
  const order: number[] = [];
  const transpose = Math.random() < 0.5;
  for (let r = 0; r < n; r++) {
    const cols = Array.from({ length: n }, (_, c) => c);
    if (r % 2) cols.reverse();
    for (const c of cols) order.push(transpose ? c * n + r : r * n + c);
  }
  const solution = Array(n * n).fill(-1);
  const ends: [number, number][] = [];
  let i = 0; let color = 0;
  while (i < order.length) {
    const remaining = order.length - i;
    let len = 3 + Math.floor(Math.random() * 4);
    if (remaining - len < 3) len = remaining;
    const seg = order.slice(i, i + len);
    seg.forEach((cell) => { solution[cell] = color; });
    ends.push([seg[0], seg[seg.length - 1]]);
    i += len; color++;
  }
  return { n, ends, solution };
}

export default function Numberlink() {
  const [level, setLevel] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(5));
  const [paths, setPaths] = useState<number[][]>(() => puzzle.ends.map(([a]) => [a]));
  const [active, setActive] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [startedAt, setStartedAt] = useState(Date.now());
  const [msg, setMsg] = useState('Drag from a dot to its matching dot. Fill every cell!');
  const drawing = useRef(false);
  const { best, submit } = useHighScore('numberlink');
  const n = puzzle.n;
  const owner = useMemo(() => {
    const o = Array(n * n).fill(-1);
    paths.forEach((p, ci) => p.forEach((cell) => { o[cell] = ci; }));
    return o;
  }, [paths, n]);
  const connected = puzzle.ends.map(([a, b], ci) => paths[ci][0] === a && paths[ci][paths[ci].length - 1] === b);
  const filled = owner.filter((v) => v >= 0).length;
  const won = connected.every(Boolean) && filled === n * n;
  const score = Math.max(0, level * 500 - hints * 60);

  const newGame = (lv: number) => {
    const size = lv === 1 ? 5 : lv === 2 ? 6 : 7;
    const p = generate(size);
    setPuzzle(p); setPaths(p.ends.map(([a]) => [a])); setActive(null); setHints(0); setStartedAt(Date.now()); setPaused(false);
    setMsg(`${size}×${size} board — connect ${p.ends.length} pairs and fill all ${size * size} cells.`);
  };
  const isEnd = (cell: number) => puzzle.ends.findIndex(([a, b]) => a === cell || b === cell);
  const startDraw = (cell: number) => {
    if (paused || won) return;
    const ci = isEnd(cell);
    if (ci >= 0) {
      const [a, b] = puzzle.ends[ci];
      setPaths((ps) => ps.map((p, i) => (i === ci ? [cell === a ? a : b] : p)));
      setActive(ci); drawing.current = true;
      return;
    }
    const o = owner[cell];
    if (o >= 0) {
      // resume drawing from a point on an existing pipe (truncate after it)
      const idx = paths[o].indexOf(cell);
      setPaths((ps) => ps.map((p, i) => (i === o ? p.slice(0, idx + 1) : p)));
      setActive(o); drawing.current = true;
    }
  };
  const extend = (cell: number) => {
    if (!drawing.current || active === null || paused || won) return;
    setPaths((ps) => {
      const path = ps[active];
      const head = path[path.length - 1];
      if (cell === head) return ps;
      const hr = Math.floor(head / n), hc = head % n, r = Math.floor(cell / n), c = cell % n;
      if (Math.abs(hr - r) + Math.abs(hc - c) !== 1) return ps;
      // backtrack
      if (path.length > 1 && path[path.length - 2] === cell) return ps.map((p, i) => (i === active ? p.slice(0, -1) : p));
      if (path.includes(cell)) return ps;
      const endOwner = isEnd(cell);
      if (endOwner >= 0 && endOwner !== active) return ps;
      // cut any other pipe we cross
      const next = ps.map((p, i) => {
        if (i === active) return [...p, cell];
        const idx = p.indexOf(cell);
        return idx >= 0 ? p.slice(0, Math.max(1, idx)) : p;
      });
      return next;
    });
  };
  const endDraw = () => {
    drawing.current = false;
    if (active !== null) {
      const [a, b] = puzzle.ends[active];
      const p = paths[active];
      if (p[p.length - 1] === b || p[p.length - 1] === a) { sfx.score(); setMsg(`Pair connected! ${connected.filter(Boolean).length + 1}/${puzzle.ends.length} — fill ${n * n - filled} more cells.`); }
    }
    setActive(null);
    if (won) { submit(score); sfx.win(); }
  };
  const hint = () => {
    const ci = connected.findIndex((c) => !c);
    if (ci < 0) return;
    // reveal solution cells of this colour as a path in snake order
    const cells = puzzle.solution.map((v, i) => (v === ci ? i : -1)).filter((v) => v >= 0);
    // order cells by walking neighbours from endpoint
    const [a] = puzzle.ends[ci];
    const ordered = [a]; const rest = new Set(cells.filter((c) => c !== a));
    while (rest.size) {
      const head = ordered[ordered.length - 1];
      const next = [...rest].find((c) => Math.abs(Math.floor(c / n) - Math.floor(head / n)) + Math.abs((c % n) - (head % n)) === 1);
      if (next === undefined) break;
      ordered.push(next); rest.delete(next);
    }
    setPaths((ps) => ps.map((p, i) => {
      if (i === ci) return ordered;
      return p.filter((cell) => !ordered.includes(cell)).length ? p.slice(0, Math.max(1, p.findIndex((cell) => ordered.includes(cell)) === -1 ? p.length : p.findIndex((cell) => ordered.includes(cell)))) : [puzzle.ends[i][0]];
    }));
    setHints((h) => h + 1); setMsg('Hint pipe drawn (−60).'); sfx.click();
  };
  const cellFromEvent = (e: React.PointerEvent) => {
    const el = (e.target as HTMLElement).closest('[data-cell]');
    return el ? Number(el.getAttribute('data-cell')) : null;
  };
  return (
    <div data-testid="numberlink-board" data-filled={filled} data-connected={connected.filter(Boolean).length} data-won={won ? 1 : 0} data-level={level}>
      <Hud items={[['Level', level], ['Filled', `${filled}/${n * n}`], ['Pairs', `${connected.filter(Boolean).length}/${puzzle.ends.length}`], ['Score', won ? score : '—'], ['Best', best]]}>
        {[1, 2, 3].map((lv) => <button key={lv} type="button" className={level === lv ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(lv); newGame(lv); }}>{lv === 1 ? '5×5' : lv === 2 ? '6×6' : '7×7'}</button>)}
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(level)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">
        {paused ? 'Paused.' : won ? `🎉 Board complete in ${Math.round((Date.now() - startedAt) / 1000)}s! Score ${score}. Try the next size!` : msg}
      </p>
      <div className="mx-auto grid w-full max-w-[460px] touch-none select-none overflow-hidden rounded-xl border-2 border-neutral-800 bg-neutral-900 p-1.5"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}
        onPointerDown={(e) => { const c = cellFromEvent(e); if (c !== null) startDraw(c); }}
        onPointerMove={(e) => { const c = cellFromEvent(e); if (c !== null) extend(c); }}
        onPointerUp={endDraw} onPointerLeave={endDraw}>
        {Array.from({ length: n * n }, (_, cell) => {
          const o = owner[cell];
          const end = isEnd(cell);
          const path = o >= 0 ? paths[o] : [];
          const idx = path.indexOf(cell);
          const prev = idx > 0 ? path[idx - 1] : -1;
          const next = idx >= 0 && idx < path.length - 1 ? path[idx + 1] : -1;
          const seg = (other: number) => {
            if (other < 0) return null;
            const dr = Math.floor(other / n) - Math.floor(cell / n), dc = (other % n) - (cell % n);
            const style: React.CSSProperties = { background: COLORS[o % COLORS.length] };
            if (dc === 1) Object.assign(style, { left: '50%', top: '38%', width: '52%', height: '24%' });
            if (dc === -1) Object.assign(style, { left: '-2%', top: '38%', width: '52%', height: '24%' });
            if (dr === 1) Object.assign(style, { left: '38%', top: '50%', width: '24%', height: '52%' });
            if (dr === -1) Object.assign(style, { left: '38%', top: '-2%', width: '24%', height: '52%' });
            return <span key={other} className="absolute rounded" style={style} />;
          };
          return (
            <div key={cell} data-cell={cell} className="relative aspect-square border border-white/10" role="button" aria-label={`Cell ${cell + 1}`}>
              {o >= 0 && <span className="absolute rounded-full" style={{ background: COLORS[o % COLORS.length], left: '38%', top: '38%', width: '24%', height: '24%' }} />}
              {seg(prev)}{seg(next)}
              {end >= 0 && <span className="absolute inset-[16%] grid place-items-center rounded-full text-sm font-black text-white shadow ring-2 ring-white/70" style={{ background: COLORS[end % COLORS.length] }}>{end + 1}</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Drag pipes between matching numbers. Crossing a pipe cuts it. Every cell must be filled to win.</p>
    </div>
  );
}
