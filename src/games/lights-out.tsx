import { useCallback, useEffect, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

const LEVELS = [
  { n: 3, presses: 4, name: 'Warm-up 3×3' },
  { n: 4, presses: 7, name: 'Tricky 4×4' },
  { n: 5, presses: 10, name: 'Classic 5×5' },
  { n: 5, presses: 14, name: 'Expert 5×5' },
  { n: 6, presses: 18, name: 'Master 6×6' },
];
function press(grid: boolean[], n: number, i: number): boolean[] {
  const g = [...grid];
  const r = Math.floor(i / n), c = i % n;
  for (const [rr, cc] of [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]])
    if (rr >= 0 && rr < n && cc >= 0 && cc < n) g[rr * n + cc] = !g[rr * n + cc];
  return g;
}
function scramble(n: number, presses: number): boolean[] {
  for (;;) {
    let g = Array(n * n).fill(false);
    const chosen = new Set<number>();
    while (chosen.size < presses) chosen.add(Math.floor(Math.random() * n * n));
    for (const i of chosen) g = press(g, n, i);
    if (g.some(Boolean)) return g;
  }
}
/** Solve via Gaussian elimination over GF(2); returns press set or null. */
function solve(grid: boolean[], n: number): number[] | null {
  const N = n * n;
  const rows: number[][] = [];
  for (let i = 0; i < N; i++) {
    const row = Array(N + 1).fill(0);
    const r = Math.floor(i / n), c = i % n;
    for (const [rr, cc] of [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]])
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) row[rr * n + cc] = 1;
    row[N] = grid[i] ? 1 : 0;
    rows.push(row);
  }
  const where = Array(N).fill(-1);
  let row = 0;
  for (let col = 0; col < N && row < N; col++) {
    const sel = rows.findIndex((r2, i) => i >= row && r2[col]);
    if (sel === -1) continue;
    [rows[sel], rows[row]] = [rows[row], rows[sel]];
    where[col] = row;
    for (let i = 0; i < N; i++) {
      if (i !== row && rows[i][col]) {
        for (let j = col; j <= N; j++) rows[i][j] ^= rows[row][j];
      }
    }
    row++;
  }
  const ans = Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    if (where[i] !== -1) ans[i] = rows[where[i]][N];
    else if (rows.some((r2) => r2[i] === 0 && r2[N] === 1 && r2.slice(0, N).every((v) => v === 0))) return null;
  }
  // verify
  let check = [...grid];
  ans.forEach((v, i) => { if (v) check = press(check, n, i); });
  if (check.some(Boolean)) return null;
  return ans.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
}

export default function LightsOut() {
  const [levelIdx, setLevelIdx] = useState(0);
  const [grid, setGrid] = useState<boolean[]>(() => scramble(LEVELS[0].n, LEVELS[0].presses));
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [score, setScore] = useState(0);
  const [hints, setHints] = useState(0);
  const [hintCell, setHintCell] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [status, setStatus] = useState<'playing' | 'paused' | 'won'>('playing');
  const [message, setMessage] = useState('Turn off every light! Pressing toggles a plus shape.');
  const { best, submit } = useHighScore('lights-out');
  const scoreRef = useRef(0);
  const level = LEVELS[levelIdx];
  const n = level.n;
  const lit = grid.filter(Boolean).length;

  useEffect(() => {
    if (status !== 'playing') return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  const load = useCallback((idx: number) => {
    setLevelIdx(idx);
    setGrid(scramble(LEVELS[idx].n, LEVELS[idx].presses));
    setMoves(0); setSeconds(0); setHints(0); setHintCell(null); setCursor(0);
    setStatus('playing');
    setMessage(`${LEVELS[idx].name}: turn off every light!`);
  }, []);
  const reset = () => { scoreRef.current = 0; setScore(0); load(0); };

  const click = (i: number) => {
    if (status !== 'playing') return;
    setCursor(i); setHintCell(null);
    const g = press(grid, n, i);
    const m = moves + 1;
    setGrid(g); setMoves(m);
    beep(g[i] ? 740 : 420, 0.06, 'sine', 0.04);
    if (!g.some(Boolean)) {
      const gained = Math.max(150, 800 + levelIdx * 250 - m * 15 - seconds * 3 - hints * 75);
      scoreRef.current += gained; setScore(scoreRef.current); submit(scoreRef.current);
      setStatus('won'); sfx.win();
      setMessage(levelIdx >= LEVELS.length - 1
        ? `🏆 Master level cleared in ${m} moves! +${gained}. You beat Lights Out!`
        : `🎉 Lights out in ${m} moves! +${gained} points.`);
    }
  };
  const hint = () => {
    const sol = solve(grid, n);
    if (!sol || !sol.length) { setMessage('No hint needed — board is dark!'); return; }
    setHintCell(sol[0]); setHints((h) => h + 1);
    setMessage(`💡 Press the glowing cell. (${sol.length} presses in a shortest solution)`);
    beep(880, 0.08);
  };
  useKeys((e) => {
    if (e.key === 'p' || e.key === 'Escape') { setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s)); return; }
    if (status !== 'playing') return;
    const r = Math.floor(cursor / n), c = cursor % n;
    if (e.key === 'ArrowLeft' && c > 0) { e.preventDefault(); setCursor(cursor - 1); }
    if (e.key === 'ArrowRight' && c < n - 1) { e.preventDefault(); setCursor(cursor + 1); }
    if (e.key === 'ArrowUp' && r > 0) { e.preventDefault(); setCursor(cursor - n); }
    if (e.key === 'ArrowDown' && r < n - 1) { e.preventDefault(); setCursor(cursor + n); }
    if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); click(cursor); }
    if (e.key === 'h') hint();
  }, [status, cursor, grid, moves, seconds, hints, levelIdx]);

  return (
    <div>
      <Hud items={[['Level', `${levelIdx + 1}/${LEVELS.length}`], ['Lit', lit], ['Moves', moves], ['Time', `${seconds}s`], ['Score', score], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : () => load(Math.min(levelIdx + 1, LEVELS.length - 1))}>
              <Play size={15} /> {status === 'paused' ? 'Resume' : levelIdx >= LEVELS.length - 1 ? 'Play master again' : 'Next level'}
            </button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => load(levelIdx)}><RotateCcw size={15} /> New puzzle</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}>Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2">
        {LEVELS.map((l, i) => (
          <button key={l.name} type="button" onClick={() => load(i)}
            className={i === levelIdx ? 'btn-primary !px-3.5 !py-1.5 !text-xs' : 'btn-secondary !px-3.5 !py-1.5 !text-xs'}>
            {i + 1}. {l.name}
          </button>
        ))}
      </div>
      <p className="mb-3 text-center font-semibold" data-testid="lights-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="relative mx-auto max-w-[480px]">
        <div className="grid gap-2 rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-950 p-3 shadow-xl"
          style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} data-testid="lights-board">
          {grid.map((on, i) => (
            <button key={i} type="button" data-cell={i} data-on={on ? 1 : 0} onClick={() => click(i)}
              aria-label={`Light row ${Math.floor(i / n) + 1} column ${(i % n) + 1}, ${on ? 'on' : 'off'}`}
              className={`grid aspect-square place-items-center rounded-xl text-3xl transition sm:text-4xl
                ${on ? 'bg-gradient-to-br from-yellow-200 to-amber-400 shadow-[0_0_22px_rgba(250,204,21,.65)]' : 'bg-slate-800 shadow-inner'}
                ${cursor === i ? 'ring-2 ring-white/70' : ''} ${hintCell === i ? 'animate-pulse ring-4 ring-emerald-400' : ''} hover:scale-[1.04]`}>
              {on ? '💡' : '🌑'}
            </button>
          ))}
        </div>
        {(status === 'paused' || status === 'won') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'paused' ? '⏸ Paused' : '🌑 Lights out!'}</p>
              {status === 'won' && <p className="mt-1 font-semibold">{moves} moves · {seconds}s · Score {score}</p>}
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Every press toggles the cell and its neighbours. Fewer moves and hints mean more points. Arrow keys + Enter work too.</p>
    </div>
  );
}
