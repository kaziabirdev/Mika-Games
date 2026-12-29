import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Boston Dice (Going to Boston): roll three dice and set the
// highest aside, roll the other two and set the higher aside, roll
// the last one. The three kept dice total your round score —
// highest total wins the round vs the CPU. First to 5 rounds.
interface S {
  phase: 'ready' | 'your-throw' | 'cpu-throw' | 'paused' | 'over';
  round: number; wins: number; cpuWins: number; throws: number;
  dice: number[]; kept: number[]; cpuKept: number[] | null;
  lastTotal: number; cpuTotal: number; msg: string;
}
const fresh = (): S => ({
  phase: 'ready', round: 1, wins: 0, cpuWins: 0, throws: 0,
  dice: [6, 4, 2], kept: [], cpuKept: null, lastTotal: 0, cpuTotal: 0,
  msg: '🎲 Going to Boston! Roll 3 dice, keep the highest; roll 2, keep the higher; roll the last. Highest total wins the round — first to 5 rounds!',
});
const die = () => 1 + Math.floor(Math.random() * 6);
const cpuTurn = (): number[] => {
  const kept: number[] = [];
  let pool = [die(), die(), die()];
  kept.push(Math.max(...pool));
  pool = [die(), die()];
  kept.push(Math.max(...pool));
  kept.push(die());
  return kept;
};
const pips = (v: number) => '⚀⚁⚂⚃⚄⚅'[v - 1];

export default function BostonDice() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('boston-dice'); const s = ref.current;

  const roll = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') {
      Object.assign(cur, fresh());
      cur.phase = 'your-throw';
      cur.msg = '🎲 Round 1 — throw all three dice!';
      sfx.click(); sync(); return;
    }
    if (cur.phase !== 'your-throw') return;
    const remaining = 3 - cur.kept.length;
    cur.dice = Array.from({ length: remaining }, die);
    cur.throws++;
    const keep = Math.max(...cur.dice);
    cur.kept = [...cur.kept, keep];
    sfx.click();
    if (cur.kept.length < 3) {
      cur.msg = `🎲 Threw ${cur.dice.join(', ')} — keep the ${keep}. ${3 - cur.kept.length} dice left, throw again!`;
      sync(); return;
    }
    cur.lastTotal = cur.kept.reduce((a, b) => a + b, 0);
    cur.msg = `🧑 Your Boston total: ${cur.kept.join(' + ')} = ${cur.lastTotal}. CPU throws…`;
    cur.phase = 'cpu-throw';
    sync();
  };

  useEffect(() => {
    if (s.phase !== 'cpu-throw') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'cpu-throw') return;
      cur.cpuKept = cpuTurn();
      cur.cpuTotal = cur.cpuKept.reduce((a, b) => a + b, 0);
      let verdict: string;
      if (cur.lastTotal > cur.cpuTotal) { cur.wins++; verdict = `✅ You win round ${cur.round}!`; sfx.score(); }
      else if (cur.cpuTotal > cur.lastTotal) { cur.cpuWins++; verdict = `🤖 CPU wins round ${cur.round}.`; sfx.hit(); }
      else verdict = `🤝 Round ${cur.round} tied — no score.`;
      cur.msg += ` 🤖 CPU: ${cur.cpuKept.join(' + ')} = ${cur.cpuTotal}. ${verdict} Rounds ${cur.wins}–${cur.cpuWins}.`;
      if (cur.wins >= 5 || cur.cpuWins >= 5) {
        cur.phase = 'over';
        submit(cur.wins * 1000 + cur.lastTotal * 10);
        cur.msg += cur.wins >= 5 ? ' 🏆 You reached Boston first — champion!' : ' 🤖 CPU reaches Boston first. Rematch?';
        if (cur.wins >= 5) sfx.win(); else sfx.over();
      } else {
        cur.round++; cur.kept = []; cur.phase = 'your-throw';
        cur.msg += ` Round ${cur.round} — throw three dice!`;
      }
      sync();
    }, 1000);
    return () => clearTimeout(t);
  }); // eslint-disable-line

  useKeys((e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); roll(); }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'your-throw' : 'paused'; sync(); }
  }, []); // eslint-disable-line

  return (
    <div data-testid="boston-board" data-phase={s.phase} data-round={s.round} data-wins={s.wins}
      data-cpu-wins={s.cpuWins} data-throws={s.throws} data-kept={s.kept.length} data-total={s.lastTotal}>
      <Hud items={[['Round', s.round], ['You', `${s.wins} 🏆`], ['CPU', `${s.cpuWins} 🏆`], ['Kept', s.kept.join(' + ') || '—'], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'your-throw' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="flex items-center justify-center gap-3 py-4 text-center sm:gap-8">
        <div>
          <div className="text-5xl leading-none sm:text-7xl">{s.dice.map(pips).join('')}</div>
          <div className="mt-2 text-sm font-bold">🧑 {s.kept.length ? `kept ${s.kept.join(', ')}` : 'your throw'}</div>
        </div>
        <div className="rounded-2xl bg-sky-600 px-5 py-3 text-white shadow-lg">
          <div className="text-xs font-bold uppercase">Rounds</div>
          <div className="text-4xl font-black">{s.wins}–{s.cpuWins}</div>
          <div className="text-xs">first to 5</div>
        </div>
        <div>
          <div className="text-5xl leading-none sm:text-7xl">{s.cpuKept ? s.cpuKept.map(pips).join('') : '🎲🎲🎲'}</div>
          <div className="mt-2 text-sm font-bold">🤖 CPU {s.cpuKept ? `total ${s.cpuTotal}` : 'waiting…'}</div>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`rounded-full px-4 py-1.5 text-sm font-black ${s.kept[i] ? 'bg-sky-600 text-white' : 'bg-sky-100 dark:bg-sky-900/50'}`}>
            {['Throw 3, keep highest', 'Throw 2, keep higher', 'Throw last'][i]}{s.kept[i] ? ` · ${s.kept[i]}` : ''}
          </span>
        ))}
      </div>
      <div className="mt-4 flex justify-center">
        <button type="button" className="btn-primary !px-10 !py-3 text-lg" onClick={roll} disabled={s.phase === 'cpu-throw' || s.phase === 'paused'}>
          {s.phase === 'ready' ? '🎲 Start Boston!' : s.phase === 'over' ? 'Play again ▶' : `🎲 Throw ${3 - s.kept.length} dice!`}
        </button>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Space throws · always keep the highest die (only one, even on ties) · totals run 3–18, average ≈13</p>
    </div>
  );
}
