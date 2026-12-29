import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Domino Pips: cover the numbered board with dominoes from the tray. A
// domino may only cover two neighbouring cells whose numbers match its two
// ends (either way round). Boards are generated from a real tiling, so a
// full covering always exists. Use every domino exactly once.
interface Domino { id: number; a: number; b: number; used: boolean }
interface Puzzle { n: number; grid: number[]; dominoes: Domino[]; solution: [number, number][] }
function generate(n: number): Puzzle {
  // random domino tiling of n×n (n even) via backtracking
  const cover = Array(n * n).fill(-1);
  const pairs: [number, number][] = [];
  const place = (): boolean => {
    const i = cover.indexOf(-1);
    if (i === -1) return true;
    const r = Math.floor(i / n), c = i % n;
    const opts = [[0, 1], [1, 0]].sort(() => Math.random() - 0.5);
    for (const [dr, dc] of opts) {
      const rr = r + dr, cc = c + dc;
      if (rr >= n || cc >= n || cover[rr * n + cc] !== -1) continue;
      cover[i] = cover[rr * n + cc] = pairs.length;
      pairs.push([i, rr * n + cc]);
      if (place()) return true;
      pairs.pop(); cover[i] = cover[rr * n + cc] = -1;
    }
    return false;
  };
  place();
  const grid = Array(n * n).fill(0);
  const dominoes: Domino[] = pairs.map(([i, j], id) => {
    const a = Math.floor(Math.random() * 7), b = Math.floor(Math.random() * 7);
    grid[i] = a; grid[j] = b;
    return { id, a, b, used: false };
  });
  return { n, grid, dominoes: [...dominoes].sort(() => Math.random() - 0.5), solution: pairs };
}
const PIPS: Record<number, [number, number][]> = {
  0: [], 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [1, 0], [2, 0], [0, 2], [1, 2], [2, 2]],
};
function Pips({ v, small }: { v: number; small?: boolean }) {
  return (
    <span className={`relative inline-block ${small ? 'h-7 w-7' : 'h-9 w-9'}`} aria-hidden>
      {PIPS[v].map(([r, c], i) => (
        <span key={i} className="absolute h-[22%] w-[22%] rounded-full bg-current" style={{ left: `${8 + c * 32}%`, top: `${8 + r * 32}%` }} />
      ))}
      {v === 0 && <span className="absolute inset-0 grid place-items-center text-[10px] opacity-50">0</span>}
    </span>
  );
}

export default function DominoPips() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [placed, setPlaced] = useState<Map<number, number>>(new Map()); // cell -> domino id
  const [selDom, setSelDom] = useState<number | null>(null);
  const [selCell, setSelCell] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [msg, setMsg] = useState('Pick a domino from the tray, then tap two neighbouring cells matching its pips.');
  const started = useRef(Date.now());
  const { best, submit } = useHighScore('domino-pips');
  const n = puzzle.n;
  const covered = placed.size;
  const won = covered === n * n;
  const score = Math.max(100, n * n * 22 - hints * 60 - mistakes * 30);
  const usedIds = useMemo(() => new Set(placed.values()), [placed]);

  const newGame = (sz: number) => {
    setSize(sz); setPuzzle(generate(sz)); setPlaced(new Map()); setSelDom(null); setSelCell(null);
    setHints(0); setMistakes(0); setPaused(false); started.current = Date.now();
    setMsg(`${sz}×${sz} board, ${(sz * sz) / 2} dominoes. Cover every cell exactly once!`);
  };
  const tryPlace = (dom: Domino, i: number, j: number, base: Map<number, number>) => {
    const ri = Math.floor(i / n), ci = i % n, rj = Math.floor(j / n), cj = j % n;
    if (Math.abs(ri - rj) + Math.abs(ci - cj) !== 1) return false;
    if (base.has(i) || base.has(j)) return false;
    const ok = (puzzle.grid[i] === dom.a && puzzle.grid[j] === dom.b) || (puzzle.grid[i] === dom.b && puzzle.grid[j] === dom.a);
    if (!ok) return false;
    base.set(i, dom.id); base.set(j, dom.id);
    return true;
  };
  const tapCell = (i: number) => {
    if (paused || won) return;
    if (placed.has(i)) { // lift that domino back to the tray
      const id = placed.get(i)!;
      const next = new Map([...placed].filter(([, v]) => v !== id));
      setPlaced(next); setSelDom(id); setSelCell(null); sfx.click();
      setMsg('Domino lifted back to the tray.');
      return;
    }
    if (selDom === null) { setMsg('Pick a domino from the tray first.'); return; }
    if (selCell === null) { setSelCell(i); sfx.click(); return; }
    const dom = puzzle.dominoes.find((d) => d.id === selDom)!;
    const next = new Map(placed);
    if (tryPlace(dom, selCell, i, next)) {
      setPlaced(next); setSelDom(null); setSelCell(null); sfx.score();
      if (next.size === n * n) { submit(score); sfx.win(); }
      else setMsg(`Placed! ${next.size / 2}/${(n * n) / 2} dominoes down.`);
    } else {
      setMistakes((m) => m + 1); setSelCell(null); sfx.hit();
      setMsg('Those cells do not match that domino — neighbours only, pips must match both ends.');
    }
  };
  const hint = () => {
    if (won) return;
    // find a solution pair not yet correctly placed; clear conflicts then place it
    for (const [i, j] of puzzle.solution) {
      if (placed.has(i) && placed.get(i) === placed.get(j)) continue;
      const next = new Map(placed);
      for (const cell of [i, j]) {
        const id = next.get(cell);
        if (id !== undefined) for (const [k, v] of [...next]) if (v === id) next.delete(k);
      }
      const dom = puzzle.dominoes.find((d) => !new Set(next.values()).has(d.id) &&
        ((puzzle.grid[i] === d.a && puzzle.grid[j] === d.b) || (puzzle.grid[i] === d.b && puzzle.grid[j] === d.a)));
      if (!dom) continue;
      next.set(i, dom.id); next.set(j, dom.id);
      setPlaced(next); setHints((h) => h + 1); setSelDom(null); setSelCell(null);
      setMsg('Hint domino placed (−60).'); sfx.click();
      if (next.size === n * n) { submit(Math.max(100, score - 60)); sfx.win(); }
      return;
    }
  };
  return (
    <div data-testid="domino-pips-board" data-covered={covered} data-won={won ? 1 : 0} data-size={n}>
      <Hud items={[['Board', `${n}×${n}`], ['Covered', `${covered}/${n * n}`], ['Hints', hints], ['Mistakes', mistakes], ['Best', best]]}>
        {[4, 6, 8].map((sz) => <button key={sz} type="button" className={size === sz ? 'btn-primary' : 'btn-secondary'} onClick={() => newGame(sz)}>{sz}×{sz}</button>)}
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New board</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" aria-live="polite">
        {paused ? 'Paused.' : won ? `🎉 Board covered in ${Math.round((Date.now() - started.current) / 1000)}s! Score ${score}.` : msg}
      </p>
      <div className="mx-auto grid w-full max-w-[460px] gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
        {puzzle.grid.map((v, i) => {
          const domId = placed.get(i);
          const hue = domId !== undefined ? (domId * 47) % 360 : 0;
          return (
            <button key={i} type="button" data-cell={i} aria-label={`Cell ${Math.floor(i / n) + 1},${(i % n) + 1} value ${v}${domId !== undefined ? ' covered' : ''}`} onClick={() => tapCell(i)}
              className={`grid aspect-square place-items-center rounded-lg shadow-sm transition ${selCell === i ? 'ring-4 ring-teal-400' : ''}`}
              style={{ background: domId !== undefined ? `hsl(${hue} 65% 82%)` : undefined, color: domId !== undefined ? `hsl(${hue} 70% 26%)` : undefined }}
              data-covered={domId !== undefined ? 1 : 0}>
              <span className={domId === undefined ? 'rounded-md bg-neutral-100 p-0.5 dark:bg-neutral-800' : ''}><Pips v={v} small={n > 6} /></span>
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Domino tray">
        {puzzle.dominoes.map((d) => {
          const used = usedIds.has(d.id);
          return (
            <button key={d.id} type="button" disabled={used} aria-label={`Domino ${d.a}-${d.b}`} aria-pressed={selDom === d.id}
              onClick={() => { setSelDom(d.id); setSelCell(null); sfx.click(); }}
              className={`flex items-center rounded-lg border-2 px-1 py-0.5 shadow-sm transition ${used ? 'opacity-25' : selDom === d.id ? '-translate-y-1 border-teal-500 bg-teal-50 dark:bg-teal-950' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'}`}>
              <Pips v={d.a} small /><span className="mx-0.5 h-7 w-px bg-neutral-400" /><Pips v={d.b} small />
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Tap a covered cell to lift its domino back. Every domino must be used exactly once.</p>
    </div>
  );
}
