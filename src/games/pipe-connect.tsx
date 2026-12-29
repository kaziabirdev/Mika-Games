import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

const COLORS = [
  { name: 'Red', hex: '#ef4444' }, { name: 'Blue', hex: '#3b82f6' }, { name: 'Green', hex: '#22c55e' },
  { name: 'Yellow', hex: '#eab308' }, { name: 'Purple', hex: '#a855f7' }, { name: 'Orange', hex: '#f97316' },
  { name: 'Cyan', hex: '#06b6d4' }, { name: 'Pink', hex: '#ec4899' },
];
interface Level { n: number; pairs: number; solution: number[][]; endpoints: [number, number][] }

function hamiltonian(n: number): number[] {
  // Randomized DFS with Warnsdorff heuristic; snake fallback guarantees success.
  const total = n * n;
  for (let attempt = 0; attempt < 40; attempt++) {
    const visited = new Array(total).fill(false);
    const path: number[] = [Math.floor(Math.random() * total)];
    visited[path[0]] = true;
    let steps = 0;
    while (path.length < total && steps++ < total * 60) {
      const cur = path[path.length - 1];
      const r = Math.floor(cur / n), c = cur % n;
      const nexts = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
        .filter(([rr, cc]) => rr >= 0 && rr < n && cc >= 0 && cc < n && !visited[rr * n + cc])
        .map(([rr, cc]) => {
          const idx = rr * n + cc;
          const deg = [[rr - 1, cc], [rr + 1, cc], [rr, cc - 1], [rr, cc + 1]]
            .filter(([r2, c2]) => r2 >= 0 && r2 < n && c2 >= 0 && c2 < n && !visited[r2 * n + c2]).length;
          return { idx, deg: deg + Math.random() * 0.9 };
        })
        .sort((a, b) => a.deg - b.deg);
      if (!nexts.length) break;
      const nxt = nexts[0].idx;
      visited[nxt] = true; path.push(nxt);
    }
    if (path.length === total) return path;
  }
  const snake: number[] = [];
  for (let r = 0; r < n; r++) {
    const cols = Array.from({ length: n }, (_, c) => c);
    if (r % 2) cols.reverse();
    for (const c of cols) snake.push(r * n + c);
  }
  return snake;
}
function makeLevel(levelNum: number): Level {
  const n = levelNum <= 2 ? 5 : levelNum <= 4 ? 6 : 7;
  const pairs = levelNum <= 2 ? 4 : levelNum <= 4 ? 5 : 6;
  const path = hamiltonian(n);
  // split covering path into `pairs` segments of length >= 3
  const cuts = new Set<number>();
  while (cuts.size < pairs - 1) {
    const cut = 3 + Math.floor(Math.random() * (path.length - 6));
    if ([...cuts].every((x) => Math.abs(x - cut) >= 3)) cuts.add(cut);
  }
  const bounds = [0, ...[...cuts].sort((a, b) => a - b), path.length];
  const solution: number[][] = [];
  for (let i = 0; i < pairs; i++) solution.push(path.slice(bounds[i], bounds[i + 1]));
  return { n, pairs, solution, endpoints: solution.map((seg) => [seg[0], seg[seg.length - 1]] as [number, number]) };
}

export default function PipeConnect() {
  const [levelNum, setLevelNum] = useState(1);
  const [level, setLevel] = useState<Level>(() => makeLevel(1));
  const [paths, setPaths] = useState<number[][]>(() => level.endpoints.map(() => []));
  const [drawing, setDrawing] = useState<number | null>(null);
  const [status, setStatus] = useState<'playing' | 'paused' | 'won'>('playing');
  const [score, setScore] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [hintColor, setHintColor] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [message, setMessage] = useState('Drag from a dot to its matching dot. Fill every cell!');
  const { best, submit } = useHighScore('pipe-connect');
  const scoreRef = useRef(0);
  const n = level.n;

  const cellColor = useMemo(() => {
    const map = new Map<number, number>();
    paths.forEach((p, ci) => p.forEach((cell) => map.set(cell, ci)));
    return map;
  }, [paths]);
  const connected = level.endpoints.filter(([a, b], ci) => paths[ci].includes(a) && paths[ci].includes(b)).length;
  const filled = cellColor.size;

  useEffect(() => {
    if (status !== 'playing') return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  const loadLevel = useCallback((ln: number) => {
    const lv = makeLevel(ln);
    setLevel(lv); setPaths(lv.endpoints.map(() => []));
    setDrawing(null); setHintColor(null); setSeconds(0); setHints(0); setCursor(0);
    setStatus('playing');
    setMessage(`Level ${ln}: connect ${lv.pairs} pairs and fill the ${lv.n}×${lv.n} board!`);
  }, []);
  const reset = () => { scoreRef.current = 0; setScore(0); setLevelNum(1); loadLevel(1); };

  const checkWin = useCallback((nextPaths: number[][], lv: Level) => {
    const allFilled = new Set(nextPaths.flat()).size === lv.n * lv.n;
    const allConnected = lv.endpoints.every(([a, b], ci) => nextPaths[ci].includes(a) && nextPaths[ci].includes(b));
    if (allFilled && allConnected) {
      const gained = Math.max(200, 1000 - seconds * 5 - hints * 100) + levelNum * 100;
      scoreRef.current += gained; setScore(scoreRef.current); submit(scoreRef.current);
      setStatus('won'); sfx.win();
      setMessage(`🎉 Level ${levelNum} complete in ${seconds}s! +${gained} points.`);
    }
  }, [seconds, hints, levelNum, submit]);

  const endpointColor = (cell: number) => level.endpoints.findIndex(([a, b]) => a === cell || b === cell);
  const adjacent = (a: number, b: number) =>
    Math.abs(Math.floor(a / n) - Math.floor(b / n)) + Math.abs((a % n) - (b % n)) === 1;

  const startDraw = (cell: number) => {
    if (status !== 'playing') return;
    setCursor(cell);
    const ep = endpointColor(cell);
    const owner = cellColor.get(cell);
    if (ep >= 0) {
      setPaths((ps) => ps.map((p, ci) => (ci === ep ? [cell] : p)));
      setDrawing(ep); beep(520, 0.04);
    } else if (owner !== undefined) {
      // resume/truncate existing path at this cell
      setPaths((ps) => ps.map((p, ci) => (ci === owner ? p.slice(0, p.indexOf(cell) + 1) : p)));
      setDrawing(owner); beep(520, 0.04);
    }
  };
  const extendDraw = (cell: number) => {
    if (drawing === null || status !== 'playing') return;
    setCursor(cell);
    setPaths((ps) => {
      const mine = ps[drawing];
      if (!mine.length || mine[mine.length - 1] === cell) return ps;
      if (!adjacent(mine[mine.length - 1], cell)) return ps;
      const ep = endpointColor(cell);
      if (ep >= 0 && ep !== drawing) return ps; // cannot cross other endpoints
      let next = ps.map((p) => [...p]);
      // loop back over own path truncates it
      const ownIdx = mine.indexOf(cell);
      if (ownIdx >= 0) { next[drawing] = mine.slice(0, ownIdx + 1); return next; }
      // crossing another pipe cuts it
      next = next.map((p, ci) => {
        if (ci === drawing) return p;
        const idx = p.indexOf(cell);
        return idx >= 0 ? p.slice(0, idx) : p;
      });
      next[drawing] = [...mine, cell];
      if (ep === drawing && mine.length > 1) {
        beep(880, 0.09); setDrawing(null);
        setMessage('✅ Pair connected!');
      }
      checkWin(next, level);
      return next;
    });
  };
  const endDraw = () => setDrawing(null);
  const clearPaths = () => { setPaths(level.endpoints.map(() => [])); setDrawing(null); sfx.click(); };
  const hint = () => {
    const ci = level.endpoints.findIndex(([a, b], i) => !(paths[i].includes(a) && paths[i].includes(b)));
    if (ci < 0) return;
    setHintColor(ci); setHints((h) => h + 1);
    setMessage(`💡 Follow the glowing ${COLORS[ci].name} solution path.`);
    beep(880, 0.08);
    window.setTimeout(() => setHintColor(null), 2600);
  };
  useKeys((e) => {
    if (e.key === 'p' || e.key === 'Escape') { setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s)); return; }
    if (status !== 'playing') return;
    const r = Math.floor(cursor / n), c = cursor % n;
    let next = cursor;
    if (e.key === 'ArrowLeft' && c > 0) next = cursor - 1;
    if (e.key === 'ArrowRight' && c < n - 1) next = cursor + 1;
    if (e.key === 'ArrowUp' && r > 0) next = cursor - n;
    if (e.key === 'ArrowDown' && r < n - 1) next = cursor + n;
    if (next !== cursor) {
      e.preventDefault();
      if (drawing !== null) extendDraw(next); else setCursor(next);
    }
    if (e.key === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      if (drawing === null) startDraw(cursor); else endDraw();
    }
    if (e.key === 'h') hint();
  }, [status, cursor, drawing, paths, level]);

  const cellCenter = (i: number) => ({ x: (i % n) + 0.5, y: Math.floor(i / n) + 0.5 });

  return (
    <div>
      <Hud items={[['Level', levelNum], ['Connected', `${connected}/${level.pairs}`], ['Filled', `${filled}/${n * n}`], ['Time', `${seconds}s`], ['Score', score], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : () => { const ln = levelNum + 1; setLevelNum(ln); loadLevel(ln); }}>
              <Play size={15} /> {status === 'paused' ? 'Resume' : 'Next level'}
            </button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={clearPaths}><Eraser size={15} /> Clear</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="pipe-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="relative mx-auto max-w-[520px]">
        <div className="relative rounded-2xl bg-neutral-900 p-2 shadow-xl" data-testid="pipe-board"
          onPointerUp={endDraw} onPointerLeave={endDraw}>
          <svg viewBox={`0 0 ${n} ${n}`} className="pointer-events-none absolute inset-2 h-[calc(100%-16px)] w-[calc(100%-16px)]" aria-hidden>
            {hintColor !== null && (
              <polyline points={level.solution[hintColor].map((i) => `${cellCenter(i).x},${cellCenter(i).y}`).join(' ')}
                fill="none" stroke={COLORS[hintColor].hex} strokeWidth={0.34} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />
            )}
            {paths.map((p, ci) => p.length > 1 && (
              <polyline key={ci} points={p.map((i) => `${cellCenter(i).x},${cellCenter(i).y}`).join(' ')}
                fill="none" stroke={COLORS[ci].hex} strokeWidth={0.42} strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </svg>
          <div className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
            {Array.from({ length: n * n }, (_, i) => {
              const ep = endpointColor(i);
              return (
                <button key={i} type="button" data-cell={i}
                  onPointerDown={(e) => { e.preventDefault(); startDraw(i); }}
                  onPointerEnter={(e) => { if (e.buttons) extendDraw(i); }}
                  aria-label={`Cell ${i + 1}${ep >= 0 ? ` ${COLORS[ep].name} endpoint` : ''}`}
                  className={`grid aspect-square touch-none place-items-center border border-white/10 ${cursor === i ? 'bg-white/10' : ''}`}>
                  {ep >= 0 && (
                    <span className="block h-[62%] w-[62%] rounded-full shadow-lg ring-4 ring-black/25"
                      style={{ background: `radial-gradient(circle at 35% 30%, #ffffff88, transparent 45%), ${COLORS[ep].hex}` }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
        {(status === 'paused' || status === 'won') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'paused' ? '⏸ Paused' : '🎉 Level complete!'}</p>
              {status === 'won' && <p className="mt-1 font-semibold">Score {score} · {seconds}s</p>}
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Drag pipes between matching dots. Crossing another pipe cuts it. Keyboard: arrows move, Enter starts/stops a pipe, H hints.</p>
    </div>
  );
}
