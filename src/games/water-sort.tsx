import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

const COLORS = [
  { name: 'red', css: 'linear-gradient(180deg,#f87171,#dc2626)' },
  { name: 'blue', css: 'linear-gradient(180deg,#60a5fa,#2563eb)' },
  { name: 'green', css: 'linear-gradient(180deg,#4ade80,#16a34a)' },
  { name: 'yellow', css: 'linear-gradient(180deg,#fde047,#eab308)' },
  { name: 'purple', css: 'linear-gradient(180deg,#c084fc,#9333ea)' },
  { name: 'orange', css: 'linear-gradient(180deg,#fb923c,#ea580c)' },
  { name: 'pink', css: 'linear-gradient(180deg,#f9a8d4,#db2777)' },
  { name: 'teal', css: 'linear-gradient(180deg,#2dd4bf,#0d9488)' },
  { name: 'brown', css: 'linear-gradient(180deg,#b45309,#78350f)' },
];
const CAP = 4;
type Tube = number[]; // bottom..top colour indices

/** Scramble from solved state with random pours so the level stays solvable. */
function deal(level: number): Tube[] {
  const nColors = Math.min(4 + level, 9);
  const tubes: Tube[] = Array.from({ length: nColors }, (_, i) => [i, i, i, i]);
  tubes.push([], []);
  // Reverse-style scrambling: move single units around many times.
  for (let step = 0; step < 260; step++) {
    const from = Math.floor(Math.random() * tubes.length);
    const to = Math.floor(Math.random() * tubes.length);
    if (from === to || !tubes[from].length || tubes[to].length >= CAP) continue;
    // avoid instantly re-solving a finished tube too often
    tubes[to].push(tubes[from].pop()!);
  }
  // Ensure not already solved / trivial
  const solved = tubes.every((t) => t.length === 0 || (t.length === CAP && t.every((c) => c === t[0])));
  if (solved) return deal(level);
  return tubes;
}
const isSolved = (tubes: Tube[]) => tubes.every((t) => t.length === 0 || (t.length === CAP && t.every((c) => c === t[0])));

export default function WaterSort() {
  const [level, setLevel] = useState(1);
  const [tubes, setTubes] = useState<Tube[]>(() => deal(1));
  const [selected, setSelected] = useState(-1);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [extraUsed, setExtraUsed] = useState(false);
  const [pouring, setPouring] = useState(-1);
  const [message, setMessage] = useState('Tap a tube, then tap where to pour.');
  const history = useRef<Tube[][]>([]);
  const { best, submit } = useHighScore('water-sort');
  const won = isSolved(tubes);
  const score = Math.max(0, level * 500 - moves * 5 - seconds);
  useEffect(() => { if (won) { submit(score); sfx.win(); } }, [won, score, submit]);
  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const completed = useMemo(() => tubes.filter((t) => t.length === CAP && t.every((c) => c === t[0])).length, [tubes]);

  const startLevel = useCallback((lv: number) => {
    setLevel(lv); setTubes(deal(lv)); setSelected(-1); setMoves(0); setSeconds(0);
    setPaused(false); setExtraUsed(false); history.current = [];
    setMessage('Tap a tube, then tap where to pour.');
  }, []);

  const clickTube = (idx: number) => {
    if (paused || won || pouring >= 0) return;
    if (selected === -1) {
      if (tubes[idx].length === 0) return;
      setSelected(idx); sfx.click(); return;
    }
    if (selected === idx) { setSelected(-1); return; }
    const src = tubes[selected]; const dst = tubes[idx];
    const color = src[src.length - 1];
    if (dst.length >= CAP) { setMessage('That tube is full!'); setSelected(idx); return; }
    if (dst.length > 0 && dst[dst.length - 1] !== color) {
      setMessage('You can only pour onto the same colour (or an empty tube).');
      setSelected(idx); return;
    }
    history.current.push(tubes.map((t) => [...t]));
    const next = tubes.map((t) => [...t]);
    let run = 0;
    for (let i = src.length - 1; i >= 0 && src[i] === color; i--) run++;
    const amount = Math.min(run, CAP - dst.length);
    for (let i = 0; i < amount; i++) next[idx].push(next[selected].pop()!);
    setPouring(idx);
    sfx.score();
    setTimeout(() => {
      setTubes(next); setSelected(-1); setPouring(-1); setMoves((m) => m + 1);
      const done = next[idx].length === CAP && next[idx].every((c) => c === next[idx][0]);
      setMessage(isSolved(next) ? '🎉 Level complete!' : done ? 'Tube completed! ✨' : 'Nice pour!');
    }, 260);
  };

  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    setTubes(prev); setSelected(-1); setMoves((m) => Math.max(0, m - 1));
  };
  const addTube = () => {
    if (extraUsed) return;
    history.current.push(tubes.map((t) => [...t]));
    setTubes([...tubes, []]); setExtraUsed(true);
    setMessage('Extra empty tube added. Use it wisely!');
  };
  useKeys((e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= tubes.length) clickTube(n - 1);
    if (e.key === 'u') undo();
  }, [tubes, selected, paused, won]);

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div>
      <Hud items={[['Level', level], ['Moves', moves], ['Time', `${mm}:${ss}`], ['Done', `${completed}/${Math.min(4 + level, 9)}`], ['Best', Math.max(best, score)]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={undo} disabled={history.current.length === 0}>↩ Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={addTube} disabled={extraUsed}>➕ Tube</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => startLevel(level)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-4 text-center font-semibold" data-testid="water-message" aria-live="polite">
        {paused ? '⏸ Paused' : won ? `🎉 Level ${level} complete in ${moves} moves!` : message}
      </p>
      <div className="relative mx-auto max-w-[640px] rounded-2xl bg-gradient-to-b from-sky-100 to-cyan-50 p-5 dark:from-slate-800 dark:to-slate-900">
        {paused && <div className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-black/55 text-2xl font-black text-white">⏸ Paused</div>}
        <div className="flex flex-wrap items-end justify-center gap-3 sm:gap-4" data-testid="water-board">
          {tubes.map((tube, i) => {
            const isSel = selected === i;
            const done = tube.length === CAP && tube.every((c) => c === tube[0]);
            return (
              <button key={i} type="button" data-tube={i} data-top={tube.length ? tube[tube.length - 1] : -1} data-count={tube.length}
                aria-label={`Tube ${i + 1}${tube.length ? `, top colour ${COLORS[tube[tube.length - 1]].name}` : ', empty'}${done ? ', completed' : ''}`}
                onClick={() => clickTube(i)}
                className={`relative flex h-40 w-14 flex-col-reverse overflow-hidden rounded-b-[26px] rounded-t-lg border-[3px] bg-white/50 shadow-inner transition sm:h-44 sm:w-16
                  ${isSel ? '-translate-y-3 border-amber-400 ring-4 ring-amber-300' : 'border-sky-300/80 hover:-translate-y-1'} ${pouring === i ? 'animate-pulse' : ''}`}>
                {tube.map((c, k) => (
                  <span key={k} className="block w-full transition-all" style={{ height: '25%', background: COLORS[c].css }} />
                ))}
                {done && <span className="absolute inset-x-0 top-1 text-center text-base">✅</span>}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Sort every colour into its own tube. Keys 1–{tubes.length} select tubes, U = undo.</p>
      {won && (
        <p className="mt-2 text-center">
          <button type="button" className="btn-primary" onClick={() => startLevel(level + 1)}>Next level {level + 1} ▶</button>
        </p>
      )}
    </div>
  );
}
