import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Stack-Up: R.O.B. the robot stacks coloured blocks. A target tower pattern
// is shown; move the crane, pick the next block colour from the conveyor
// and drop it on the right column to rebuild the pattern before time runs
// out. Wrong drops cost time. Levels grow taller and wider.
const COLORS = [
  { name: 'red', emoji: '🟥', cls: 'bg-red-500' },
  { name: 'blue', emoji: '🟦', cls: 'bg-blue-500' },
  { name: 'green', emoji: '🟩', cls: 'bg-green-500' },
  { name: 'yellow', emoji: '🟨', cls: 'bg-yellow-400' },
  { name: 'purple', emoji: '🟪', cls: 'bg-purple-500' },
];
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'clear'; level: number;
  cols: number; rows: number; target: number[][]; built: number[][];
  queue: number[]; crane: number; score: number; placed: number; mistakes: number;
  timeLeft: number; msg: string;
}
function build(level: number): Partial<S> {
  const cols = Math.min(3 + Math.floor(level / 2), 6);
  const rows = Math.min(3 + Math.floor(level / 2), 6);
  const nColors = Math.min(3 + Math.floor(level / 3), 5);
  const target: number[][] = Array.from({ length: cols }, () =>
    Array.from({ length: rows }, () => Math.floor(Math.random() * nColors)));
  // queue = blocks needed column by column bottom-up, shuffled lightly:
  // give exactly the needed multiset in a playable order (bottom rows first)
  const queue: number[] = [];
  for (let r = 0; r < rows; r++) {
    const rowBlocks = target.map((col) => col[r]);
    for (let i = rowBlocks.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rowBlocks[i], rowBlocks[j]] = [rowBlocks[j], rowBlocks[i]]; }
    queue.push(...rowBlocks);
  }
  return { cols, rows, target, built: Array.from({ length: cols }, () => []), queue,
    crane: 0, placed: 0, mistakes: 0, timeLeft: 60 + level * 20 };
}
const fresh = (): S => ({ phase: 'ready', level: 1, score: 0, msg: '🤖 R.O.B. reporting! Rebuild the target tower: move the crane ◀ ▶, drop the conveyor block with Space on the matching column!',
  cols: 3, rows: 3, target: [], built: [], queue: [], crane: 0, placed: 0, mistakes: 0, timeLeft: 80, ...build(1) });

export default function StackUp() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('stack-up'); const s = ref.current;
  const total = s.cols * s.rows;

  const drop = () => {
    const cur = ref.current;
    if (cur.phase === 'ready') { cur.phase = 'play'; sync(); return; }
    if (cur.phase !== 'play' || !cur.queue.length) return;
    const block = cur.queue[0];
    const col = cur.crane;
    const height = cur.built[col].length;
    if (height >= cur.rows) { cur.msg = 'That column is already full! Move the crane.'; sync(); return; }
    if (cur.target[col][height] === block) {
      cur.built[col].push(block); cur.queue.shift(); cur.placed++;
      cur.score += 100; sfx.eat();
      cur.msg = `✅ ${COLORS[block].emoji} placed! ${cur.placed}/${total} blocks stacked.`;
      if (cur.placed >= total) {
        const bonus = Math.round(cur.timeLeft) * 10;
        cur.score += bonus; cur.phase = 'clear'; submit(cur.score); sfx.win();
        cur.msg = `🏆 Tower complete! Time bonus +${bonus}. Score ${cur.score}. R.O.B. is pleased 🤖`;
      }
    } else {
      cur.mistakes++; cur.timeLeft = Math.max(0, cur.timeLeft - 5); sfx.hit();
      cur.msg = `❌ Wrong column for ${COLORS[block].emoji} ${COLORS[block].name}! −5 seconds. Find where it belongs in the target.`;
    }
    submit(cur.score); sync();
  };
  const move = (d: number) => {
    const cur = ref.current;
    if (cur.phase !== 'play') return;
    cur.crane = Math.max(0, Math.min(cur.cols - 1, cur.crane + d)); sfx.click(); sync();
  };
  useEffect(() => {
    if (s.phase !== 'play') return;
    const t = setInterval(() => {
      const cur = ref.current;
      if (cur.phase !== 'play') return;
      cur.timeLeft -= 0.25;
      if (cur.timeLeft <= 0) {
        cur.timeLeft = 0; cur.phase = 'over'; submit(cur.score); sfx.over();
        cur.msg = `⏰ Time up on level ${cur.level}! Stacked ${cur.placed}/${cur.cols * cur.rows}. Score ${cur.score}.`;
      }
      sync();
    }, 250);
    return () => clearInterval(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') { e.preventDefault(); move(-1); }
    else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') { e.preventDefault(); move(1); }
    else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); drop(); }
    else if (/^[1-6]$/.test(e.key)) { const cur = ref.current; if (cur.phase === 'play') { cur.crane = Math.min(cur.cols - 1, Number(e.key) - 1); sync(); } }
  }, []); // eslint-disable-line

  const renderTower = (grid: number[][], isTarget: boolean) => (
    <div className="flex items-end justify-center gap-2">
      {grid.map((col, c) => (
        <button key={c} type="button" disabled={isTarget}
          aria-label={isTarget ? `Target column ${c + 1}` : `Drop on column ${c + 1}`}
          onClick={() => { if (!isTarget) { ref.current.crane = c; sync(); drop(); } }}
          className={`flex flex-col-reverse gap-1 rounded-xl p-1.5 ${!isTarget && s.crane === c && s.phase === 'play' ? 'bg-amber-100 ring-2 ring-amber-400 dark:bg-amber-950/50' : ''}`}>
          {Array.from({ length: s.rows }, (_, r) => {
            const v = col[r];
            return <span key={r} className={`grid h-9 w-11 place-items-center rounded-md text-lg shadow-sm sm:h-10 sm:w-12 ${v === undefined ? 'border-2 border-dashed border-neutral-300 dark:border-neutral-700' : COLORS[v].cls}`}>
              {v === undefined ? '' : '🧱'}
            </span>;
          })}
          <span className="text-center text-xs font-bold">{c + 1}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div data-testid="stack-up-board" data-phase={s.phase} data-score={s.score} data-placed={s.placed}
      data-total={total} data-level={s.level} data-mistakes={s.mistakes} data-crane={s.crane}
      data-next={s.queue.length ? COLORS[s.queue[0]].name : ''}>
      <Hud items={[['Level', s.level], ['Score', s.score], ['Stacked', `${s.placed}/${total}`], ['Time', `${Math.ceil(s.timeLeft)}s`], ['Mistakes', s.mistakes], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-2 text-center text-4xl" aria-hidden>🤖🏗️</div>
      <div className="mb-3 flex items-center justify-center gap-2">
        <span className="text-sm font-bold">Conveyor:</span>
        {s.queue.slice(0, 5).map((b, i) => (
          <span key={i} className={`grid h-10 w-12 place-items-center rounded-md text-lg shadow ${COLORS[b].cls} ${i === 0 ? 'ring-4 ring-amber-400' : 'opacity-60'}`}>🧱</span>
        ))}
        {s.queue.length > 5 && <span className="text-sm opacity-60">+{s.queue.length - 5} more</span>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl bg-neutral-100 p-3 dark:bg-neutral-900">
          <h3 className="mb-2 text-center font-black">🎯 Target tower</h3>
          {renderTower(s.target, true)}
        </div>
        <div className="rounded-2xl bg-neutral-100 p-3 dark:bg-neutral-900">
          <h3 className="mb-2 text-center font-black">🏗️ Your tower (crane on {s.crane + 1})</h3>
          {renderTower(s.built, false)}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current.phase = 'play'; sync(); }}>▶ Start stacking</button>}
        {s.phase === 'clear' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; cur.level++; Object.assign(cur, build(cur.level)); cur.phase = 'play'; cur.msg = `Level ${cur.level}: bigger tower, more colours!`; sync(); }}>Level {s.level + 1} ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); ref.current.phase = 'play'; sync(); }}>Stack again ▶</button>}
        <button type="button" aria-label="Move crane left" className="btn-secondary !px-5 !py-3" onClick={() => move(-1)}>◀ Crane</button>
        <button type="button" className="btn-primary !px-8 !py-3" onClick={drop}>⬇ Drop block</button>
        <button type="button" aria-label="Move crane right" className="btn-secondary !px-5 !py-3" onClick={() => move(1)}>Crane ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ / 1-6 move crane · Space drop · match the target tower exactly · wrong drop −5s · beat the clock!</p>
    </div>
  );
}
