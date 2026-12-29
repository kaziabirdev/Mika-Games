import { useCallback, useEffect, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

const N = 8;
const GEMS = [
  { emoji: '🔴', bg: 'from-red-400 to-red-600' },
  { emoji: '🔵', bg: 'from-blue-400 to-blue-600' },
  { emoji: '🟢', bg: 'from-green-400 to-green-600' },
  { emoji: '🟡', bg: 'from-yellow-300 to-amber-500' },
  { emoji: '🟣', bg: 'from-purple-400 to-violet-600' },
  { emoji: '🟠', bg: 'from-orange-400 to-orange-600' },
];
const rand = () => Math.floor(Math.random() * GEMS.length);
type Grid = (number | null)[];

function findMatches(g: Grid): Set<number> {
  const out = new Set<number>();
  for (let r = 0; r < N; r++) for (let c = 0; c < N - 2; c++) {
    const v = g[r * N + c];
    if (v !== null && v === g[r * N + c + 1] && v === g[r * N + c + 2]) {
      let k = c; while (k < N && g[r * N + k] === v) { out.add(r * N + k); k++; }
    }
  }
  for (let c = 0; c < N; c++) for (let r = 0; r < N - 2; r++) {
    const v = g[r * N + c];
    if (v !== null && v === g[(r + 1) * N + c] && v === g[(r + 2) * N + c]) {
      let k = r; while (k < N && g[k * N + c] === v) { out.add(k * N + c); k++; }
    }
  }
  return out;
}
function hasMove(g: Grid): [number, number] | null {
  for (let i = 0; i < N * N; i++) for (const d of [1, N]) {
    const j = i + d;
    if (j >= N * N || (d === 1 && i % N === N - 1)) continue;
    const copy = [...g]; [copy[i], copy[j]] = [copy[j], copy[i]];
    if (findMatches(copy).size) return [i, j];
  }
  return null;
}
function freshGrid(): Grid {
  for (;;) {
    const g: Grid = Array(N * N).fill(null);
    for (let i = 0; i < N * N; i++) {
      let v = rand();
      while ((i % N >= 2 && g[i - 1] === v && g[i - 2] === v) || (i >= 2 * N && g[i - N] === v && g[i - 2 * N] === v)) v = rand();
      g[i] = v;
    }
    if (hasMove(g)) return g;
  }
}

export default function JewelMatch() {
  const [grid, setGrid] = useState<Grid>(() => freshGrid());
  const [selected, setSelected] = useState<number | null>(null);
  const [cursor, setCursor] = useState(27);
  const [clearing, setClearing] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'playing' | 'paused' | 'over'>('playing');
  const [score, setScore] = useState(0);
  const [moves, setMoves] = useState(25);
  const [level, setLevel] = useState(1);
  const [hintPair, setHintPair] = useState<[number, number] | null>(null);
  const [message, setMessage] = useState('Swap neighbouring jewels to match 3 or more!');
  const timers = useRef<number[]>([]);
  const { best, submit } = useHighScore('jewel-match');
  const target = 1200 + (level - 1) * 700;
  const scoreRef = useRef(0); const movesRef = useRef(25); const levelRef = useRef(1);
  const dragFrom = useRef<number | null>(null);

  const later = (fn: () => void, ms: number) => { const t = window.setTimeout(fn, ms); timers.current.push(t); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const settle = useCallback((g0: Grid, chain: number) => {
    const matches = findMatches(g0);
    if (!matches.size) {
      setBusy(false); setClearing(new Set());
      if (!hasMove(g0)) {
        setMessage('🔀 No moves left — shuffling the board!');
        later(() => { setGrid(freshGrid()); setMessage('Fresh board! Swap to match 3.'); }, 700);
      }
      if (movesRef.current <= 0) {
        if (scoreRef.current >= 1200 + (levelRef.current - 1) * 700) {
          levelRef.current++; setLevel(levelRef.current);
          movesRef.current = 25; setMoves(25);
          setMessage(`🎉 Level complete! Level ${levelRef.current} — target ${1200 + (levelRef.current - 1) * 700}.`);
          sfx.win();
          later(() => setGrid(freshGrid()), 600);
        } else {
          setStatus('over'); submit(scoreRef.current); sfx.over();
          setMessage(`Out of moves! Score ${scoreRef.current} of ${1200 + (levelRef.current - 1) * 700}.`);
        }
      }
      return;
    }
    setClearing(matches);
    const gained = matches.size * 20 * chain + (matches.size >= 5 ? 150 : matches.size === 4 ? 60 : 0);
    scoreRef.current += gained; setScore(scoreRef.current);
    if (matches.size >= 4) { movesRef.current++; setMoves(movesRef.current); }
    beep(500 + chain * 140, 0.09, 'sine', 0.05);
    setMessage(chain > 1 ? `✨ Cascade x${chain}! +${gained}` : matches.size >= 5 ? `💎 Brilliant match of ${matches.size}! +${gained}, +1 move` : matches.size === 4 ? `⭐ Match of 4! +${gained}, +1 move` : `+${gained}`);
    later(() => {
      const g = [...g0];
      matches.forEach((i) => { g[i] = null; });
      for (let c = 0; c < N; c++) {
        const stack: number[] = [];
        for (let r = N - 1; r >= 0; r--) { const v = g[r * N + c]; if (v !== null) stack.push(v); }
        for (let r = N - 1; r >= 0; r--) g[r * N + c] = stack[N - 1 - r] ?? rand();
      }
      setGrid(g); setClearing(new Set());
      later(() => settle(g, chain + 1), 240);
    }, 300);
  }, [submit]);

  const trySwap = useCallback((a: number, b: number) => {
    if (busy || status !== 'playing') return;
    const adjacent = Math.abs(a - b) === N || (Math.abs(a - b) === 1 && Math.floor(a / N) === Math.floor(b / N));
    if (!adjacent) { setSelected(b); return; }
    const g = [...grid]; [g[a], g[b]] = [g[b], g[a]];
    setSelected(null); setHintPair(null);
    if (!findMatches(g).size) {
      setGrid(g); beep(200, 0.09, 'square', 0.03);
      setMessage('No match — jewels swap back.');
      setBusy(true);
      later(() => { setGrid(grid); setBusy(false); }, 260);
      return;
    }
    movesRef.current--; setMoves(movesRef.current);
    setGrid(g); setBusy(true);
    later(() => settle(g, 1), 220);
  }, [busy, status, grid, settle]);

  const clickCell = (i: number) => {
    if (busy || status !== 'playing') return;
    setCursor(i);
    if (selected === null) { setSelected(i); sfx.click(); return; }
    if (selected === i) { setSelected(null); return; }
    trySwap(selected, i);
  };
  const reset = () => {
    timers.current.forEach(clearTimeout); timers.current = [];
    scoreRef.current = 0; movesRef.current = 25; levelRef.current = 1;
    setScore(0); setMoves(25); setLevel(1);
    setGrid(freshGrid()); setSelected(null); setClearing(new Set()); setBusy(false); setHintPair(null);
    setStatus('playing'); setMessage('Swap neighbouring jewels to match 3 or more!');
  };
  const hint = () => {
    const mv = hasMove(grid);
    if (mv) { setHintPair(mv); setMessage('💡 Try swapping the glowing jewels.'); beep(880, 0.08); }
  };
  useKeys((e) => {
    if (e.key === 'p' || e.key === 'Escape') { setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s)); return; }
    if (status !== 'playing' || busy) return;
    const r = Math.floor(cursor / N), c = cursor % N;
    if (e.key === 'ArrowLeft') { e.preventDefault(); if (selected !== null && c > 0) trySwap(selected, selected - 1); else setCursor(Math.max(0, cursor - 1)); }
    if (e.key === 'ArrowRight') { e.preventDefault(); if (selected !== null && c < N - 1) trySwap(selected, selected + 1); else setCursor(Math.min(N * N - 1, cursor + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (selected !== null && r > 0) trySwap(selected, selected - N); else setCursor(Math.max(0, cursor - N)); }
    if (e.key === 'ArrowDown') { e.preventDefault(); if (selected !== null && r < N - 1) trySwap(selected, selected + N); else setCursor(Math.min(N * N - 1, cursor + N)); }
    if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); clickCell(cursor); }
    if (e.key === 'h') hint();
  }, [status, busy, cursor, selected, grid]);

  return (
    <div>
      <Hud items={[['Score', score], ['Target', target], ['Moves left', moves], ['Level', level], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : reset}><Play size={15} /> {status === 'paused' ? 'Resume' : 'Play again'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto mb-3 max-w-[520px]">
        <div className="h-3 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-label={`Progress to target ${target}`}>
          <div className="h-full rounded-full bg-gradient-to-r from-pink-500 to-violet-500 transition-all" style={{ width: `${Math.min(100, (score / target) * 100)}%` }} />
        </div>
      </div>
      <p className="mb-3 text-center font-semibold" data-testid="jewel-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="relative mx-auto max-w-[520px]">
        <div className="grid grid-cols-8 gap-1.5 rounded-2xl bg-gradient-to-br from-indigo-950 to-violet-950 p-2.5 shadow-xl" data-testid="jewel-board">
          {grid.map((v, i) => (
            <button key={i} type="button" data-cell={i} data-gem={v ?? ''}
              onClick={() => clickCell(i)}
              onPointerDown={() => { dragFrom.current = i; }}
              onPointerEnter={(e) => {
                if (e.buttons && dragFrom.current !== null && dragFrom.current !== i) {
                  const from = dragFrom.current; dragFrom.current = null; trySwap(from, i);
                }
              }}
              aria-label={`Jewel row ${Math.floor(i / N) + 1} column ${(i % N) + 1}`}
              className={`grid aspect-square place-items-center rounded-xl bg-gradient-to-br text-2xl transition sm:text-3xl ${v !== null ? GEMS[v].bg : 'bg-white/10'}
                ${selected === i ? 'scale-110 ring-4 ring-white' : ''} ${cursor === i && selected === null ? 'ring-2 ring-white/50' : ''}
                ${hintPair?.includes(i) ? 'animate-pulse ring-4 ring-amber-300' : ''}
                ${clearing.has(i) ? 'scale-50 opacity-0' : 'hover:scale-105'}`}>
              <span className="drop-shadow">{v !== null ? GEMS[v].emoji : ''}</span>
            </button>
          ))}
        </div>
        {(status === 'paused' || status === 'over') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'paused' ? '⏸ Paused' : '💎 Game over'}</p>
              {status === 'over' && <p className="mt-1 font-semibold">Score {score} · Level {level}</p>}
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Tap two neighbours, drag, or use arrow keys + Enter. Match 4+ for bonus points and an extra move. Cascades multiply!</p>
    </div>
  );
}
