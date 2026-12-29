import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Chicago: two-dice rounds. Round target runs 2, 3, ... 12 — roll
// exactly the target to score that many points. CPU rolls after you.
interface S {
  phase: 'ready' | 'your-roll' | 'cpu-roll' | 'paused' | 'over';
  round: number; score: number; cpuScore: number; rolls: number;
  dice: [number, number]; cpuDice: [number, number] | null; msg: string;
}
const fresh = (): S => ({ phase: 'ready', round: 2, score: 0, cpuScore: 0, rolls: 0,
  dice: [3, 4], cpuDice: null,
  msg: '🎲 Chicago! Each round has a target total — 2, then 3, all the way to 12. Roll exactly the target to score that many points!' });
const pips = (v: number) => '⚀⚁⚂⚃⚄⚅'[v - 1];

export default function ChicagoDice() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('chicago-dice'); const s = ref.current;

  const roll = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') {
      Object.assign(cur, fresh()); cur.phase = 'your-roll';
      cur.msg = '🎯 Round target 2 — roll snake eyes to score 2!'; sfx.click(); sync(); return;
    }
    if (cur.phase !== 'your-roll') return;
    cur.dice = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    cur.rolls++;
    const total = cur.dice[0] + cur.dice[1];
    if (total === cur.round) { cur.score += cur.round; cur.msg = `🎯 ${cur.dice[0]}+${cur.dice[1]}=${total} — Chicago! You score ${cur.round}. CPU rolls for ${cur.round}…`; sfx.score(); }
    else { cur.msg = `🎲 ${cur.dice[0]}+${cur.dice[1]}=${total} — needed ${cur.round}. CPU rolls…`; sfx.click(); }
    cur.cpuDice = null; cur.phase = 'cpu-roll'; sync();
  };
  useEffect(() => {
    if (s.phase !== 'cpu-roll') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'cpu-roll') return;
      cur.cpuDice = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
      const total = cur.cpuDice[0] + cur.cpuDice[1];
      if (total === cur.round) { cur.cpuScore += cur.round; cur.msg += ` 🤖 CPU rolls ${total} and scores ${cur.round}!`; sfx.hit(); }
      else cur.msg += ` 🤖 CPU rolls ${cur.cpuDice[0]}+${cur.cpuDice[1]}=${total} — no score.`;
      if (cur.round >= 12) {
        cur.phase = 'over'; submit(cur.score * 10);
        const verdict = cur.score > cur.cpuScore ? '🏆 You win Chicago!' : cur.score === cur.cpuScore ? '🤝 Dead heat!' : '🤖 CPU wins Chicago.';
        cur.msg += ` Final: You ${cur.score} – ${cur.cpuScore} CPU. ${verdict}`;
        if (cur.score > cur.cpuScore) sfx.win(); else sfx.over();
      } else {
        cur.round++; cur.phase = 'your-roll';
        cur.msg += ` Next target: ${cur.round}. Your roll!`;
      }
      sync();
    }, 850);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); roll(); }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'your-roll' : 'paused'; sync(); }
  }, []); // eslint-disable-line

  return (
    <div data-testid="chicago-board" data-phase={s.phase} data-round={s.round} data-score={s.score} data-cpu-score={s.cpuScore} data-rolls={s.rolls}>
      <Hud items={[['Target', s.round], ['You', s.score], ['CPU', s.cpuScore], ['Round', `${Math.min(11, s.round - 1)}/11`], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'your-roll' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="flex items-center justify-center gap-8 py-4 text-center">
        <div>
          <div className="text-7xl leading-none">{pips(s.dice[0])}{pips(s.dice[1])}</div>
          <div className="mt-2 text-sm font-bold">🧑 You rolled {s.dice[0] + s.dice[1]}</div>
        </div>
        <div className="rounded-2xl bg-violet-600 px-5 py-3 text-white shadow-lg">
          <div className="text-xs font-bold uppercase">Target</div>
          <div className="text-4xl font-black">{s.round}</div>
        </div>
        <div>
          <div className="text-7xl leading-none">{s.cpuDice ? `${pips(s.cpuDice[0])}${pips(s.cpuDice[1])}` : '🎲🎲'}</div>
          <div className="mt-2 text-sm font-bold">🤖 CPU {s.cpuDice ? `rolled ${s.cpuDice[0] + s.cpuDice[1]}` : 'waiting…'}</div>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
          <span key={n} className={`rounded-full px-3 py-1 text-sm font-black ${n < s.round ? 'bg-neutral-200 opacity-50 dark:bg-neutral-800' : n === s.round ? 'bg-violet-600 text-white' : 'bg-violet-100 dark:bg-violet-900/50'}`}>{n}</span>
        ))}
      </div>
      <div className="mt-4 flex justify-center">
        <button type="button" className="btn-primary !px-10 !py-3 text-lg" onClick={roll} disabled={s.phase === 'cpu-roll' || s.phase === 'paused'}>
          {s.phase === 'ready' ? '🎲 Start Chicago!' : s.phase === 'over' ? 'Play again ▶' : `🎲 Roll for ${s.round}!`}
        </button>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Space rolls · targets climb 2 → 12 · exact total scores the target · 7 is the easiest, 2 and 12 the hardest!</p>
    </div>
  );
}
