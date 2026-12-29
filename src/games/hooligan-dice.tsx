import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Hooligan: five dice, three rolls, seven rows (Ones–Sixes plus
// Hooligan, a five-dice straight worth 20). After the first roll
// you CALL an empty row and stick to it: only dice fitting that row
// may be set aside. In a number row each matching die scores its
// face. Five of a kind before the last roll scores, then all five
// dice roll again to add more. Seven rounds vs the CPU.
const ROWS = ['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes', 'Hooligan'];
const roll5 = () => Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6));
const isStraight = (d: number[]) => {
  const s = [...d].sort((a, b) => a - b).join('');
  return s === '12345' || s === '23456';
};
interface S {
  phase: 'idle' | 'call' | 'rolling' | 'paused' | 'over';
  dice: number[]; kept: boolean[]; rollsLeft: number; called: number;
  banked: number; // points banked from a five-of-a-kind mid-turn
  mine: (number | null)[]; cpu: (number | null)[];
  round: number; throws: number; msg: string;
}
const fresh = (): S => ({
  phase: 'idle', dice: [1, 2, 3, 4, 5], kept: [false, false, false, false, false],
  rollsLeft: 3, called: -1, banked: 0,
  mine: Array(7).fill(null), cpu: Array(7).fill(null),
  round: 1, throws: 0,
  msg: '🎲 Hooligan! Roll five dice, then CALL a row — Ones to Sixes, or Hooligan (a straight, 20 pts). Only dice fitting your call may be kept. Seven rounds vs the CPU.',
});
const total = (rows: (number | null)[]) => rows.reduce<number>((a, b) => a + (b ?? 0), 0);

function cpuTurn(rows: (number | null)[]): { row: number; score: number } {
  const empty = rows.map((r, i) => (r === null ? i : -1)).filter((i) => i >= 0);
  let dice = roll5();
  // call the empty row with the best expected value from this roll
  let bestRow = empty[0]; let bestVal = -1;
  for (const r of empty) {
    const val = r === 6
      ? (new Set(dice).size >= 4 ? 9 : 3)
      : dice.filter((d) => d === r + 1).length * (r + 1) + (r + 1) * 0.8;
    if (val > bestVal) { bestVal = val; bestRow = r; }
  }
  let banked = 0;
  for (let roll = 1; roll < 3; roll++) {
    if (bestRow < 6) {
      const keep = dice.filter((d) => d === bestRow + 1);
      if (keep.length === 5) { banked += 5 * (bestRow + 1); dice = roll5(); continue; }
      dice = [...keep, ...Array.from({ length: 5 - keep.length }, () => 1 + Math.floor(Math.random() * 6))];
    } else {
      const target = dice.includes(6) && !dice.includes(1) ? [2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
      const keep: number[] = [];
      for (const d of dice) if (target.includes(d) && !keep.includes(d)) keep.push(d);
      dice = [...keep, ...Array.from({ length: 5 - keep.length }, () => 1 + Math.floor(Math.random() * 6))];
    }
  }
  const score = bestRow === 6 ? (isStraight(dice) ? 20 : 0) : banked + dice.filter((d) => d === bestRow + 1).length * (bestRow + 1);
  return { row: bestRow, score };
}

export default function HooliganDice() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('hooligan-dice'); const s = ref.current;

  const startTurn = () => {
    const cur = ref.current;
    cur.dice = roll5(); cur.kept = [false, false, false, false, false];
    cur.rollsLeft = 2; cur.called = -1; cur.banked = 0; cur.phase = 'call'; cur.throws++;
    cur.msg = `🎲 Round ${cur.round}: you rolled ${cur.dice.join(' ')}. Call an empty row — or reroll all five without calling.`;
    sfx.click(); sync();
  };
  const call = (row: number) => {
    const cur = ref.current;
    if (cur.phase !== 'call' || cur.mine[row] !== null) return;
    cur.called = row; cur.phase = 'rolling';
    autoKeep(cur);
    cur.msg = row === 6
      ? '📣 Hooligan called! Tap dice to keep one of each value for the straight, then reroll the rest.'
      : `📣 ${ROWS[row]} called! Matching dice are kept automatically. Reroll the rest (${cur.rollsLeft} rolls left) or score now.`;
    sfx.click(); sync();
  };
  const autoKeep = (cur: S) => {
    if (cur.called < 6) cur.kept = cur.dice.map((d) => d === cur.called + 1);
    else {
      const target = cur.dice.includes(6) && !cur.dice.includes(1) ? [2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
      const seen = new Set<number>();
      cur.kept = cur.dice.map((d) => {
        if (target.includes(d) && !seen.has(d)) { seen.add(d); return true; }
        return false;
      });
    }
  };
  const reroll = () => {
    const cur = ref.current;
    if (cur.phase === 'call') { // reroll all five, still uncalled
      cur.dice = roll5(); cur.throws++;
      cur.rollsLeft--;
      if (cur.rollsLeft <= 0) { cur.msg = 'Last roll used without a call — you must call a row now and take what fits!'; }
      else cur.msg = `🎲 Rerolled: ${cur.dice.join(' ')}. Call a row (${cur.rollsLeft} rerolls left if you call now).`;
      sfx.click(); sync(); return;
    }
    if (cur.phase !== 'rolling' || cur.rollsLeft <= 0) return;
    // five of a kind before the last roll: bank and roll all five again
    if (cur.called < 6 && cur.dice.every((d) => d === cur.called + 1)) {
      cur.banked += 5 * (cur.called + 1);
      cur.dice = roll5(); cur.kept = cur.dice.map((d) => d === cur.called + 1);
      cur.rollsLeft--; cur.throws++;
      cur.msg = `🌟 Five of a kind! Banked ${cur.banked} pts and rolled all five again.`;
      sfx.score(); sync();
      if (cur.rollsLeft <= 0) scoreNow();
      return;
    }
    cur.dice = cur.dice.map((d, i) => (cur.kept[i] ? d : 1 + Math.floor(Math.random() * 6)));
    cur.throws++; cur.rollsLeft--;
    autoKeep(cur);
    sfx.click(); sync();
    if (cur.rollsLeft <= 0) scoreNow();
    else { cur.msg = `🎲 ${cur.dice.join(' ')} — ${cur.rollsLeft} roll left, or score now.`; sync(); }
  };
  const scoreNow = () => {
    const cur = ref.current;
    if (cur.called < 0) return;
    const score = cur.called === 6
      ? (isStraight(cur.dice) ? 20 : 0)
      : cur.banked + cur.dice.filter((d) => d === cur.called + 1).length * (cur.called + 1);
    cur.mine[cur.called] = score;
    const cpu = cpuTurn(cur.cpu);
    cur.cpu[cpu.row] = cpu.score;
    const done = cur.mine.every((r) => r !== null);
    cur.msg = `${score >= 15 ? '🌟' : '🎲'} You score ${score} in ${ROWS[cur.called]}. CPU calls ${ROWS[cpu.row]} and scores ${cpu.score}. Totals ${total(cur.mine)}–${total(cur.cpu)}.`;
    if (score >= 15) sfx.score();
    if (done) {
      cur.phase = 'over';
      const won = total(cur.mine) > total(cur.cpu);
      submit(total(cur.mine));
      cur.msg += won ? ' 🏆 You win the Hooligan sheet!' : total(cur.mine) === total(cur.cpu) ? ' 🤝 Dead heat!' : ' 💥 CPU takes it.';
      if (won) sfx.win(); else sfx.over();
    } else {
      cur.round++; cur.phase = 'idle'; cur.called = -1;
    }
    sync();
  };
  const toggleKeep = (i: number) => {
    const cur = ref.current;
    if (cur.phase !== 'rolling' || cur.called !== 6) return; // manual keep only for Hooligan
    cur.kept[i] = !cur.kept[i]; sfx.click(); sync();
  };

  useKeys((e) => {
    if (e.key === ' ') { e.preventDefault(); const cur = ref.current; if (cur.phase === 'idle') startTurn(); else if (cur.phase === 'call' || cur.phase === 'rolling') reroll(); }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; if (cur.phase === 'rolling' || cur.phase === 'call' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'rolling' : 'paused'; sync(); } }
  }, [s.phase]);

  const pips = (n: number) => '⚀⚁⚂⚃⚄⚅'[n - 1];
  return (
    <div data-testid="hooligan-board" data-phase={s.phase} data-round={s.round} data-throws={s.throws}
      data-score={total(s.mine)} data-cpu-score={total(s.cpu)} data-called={s.called}
      data-filled={s.mine.filter((r) => r !== null).length}>
      <Hud items={[['Round', `${Math.min(7, s.round)}/7`], ['You', total(s.mine)], ['CPU', total(s.cpu)], ['Called', s.called >= 0 ? ROWS[s.called] : '—'], ['Rolls left', s.phase === 'call' || s.phase === 'rolling' ? s.rollsLeft : '—'], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'rolling' || cur.phase === 'call' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'rolling' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> New sheet</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>

      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {s.dice.map((d, i) => (
          <button key={i} type="button" onClick={() => toggleKeep(i)} aria-label={`Die ${d}${s.kept[i] ? ' kept' : ''}`}
            className={`h-16 w-16 rounded-2xl border-2 text-4xl shadow ${s.kept[i] ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50' : 'border-neutral-300 bg-white dark:bg-neutral-100'} text-neutral-900`}>
            {pips(d)}<span className="block text-[10px] font-black">{s.kept[i] ? 'KEPT' : d}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'idle' && <button type="button" className="btn-primary !px-8 !py-3" onClick={startTurn}>🎲 Roll five dice</button>}
        {s.phase === 'call' && s.rollsLeft > 0 && <button type="button" className="btn-secondary !px-6 !py-3" onClick={reroll}>Reroll all five (no call)</button>}
        {s.phase === 'rolling' && s.rollsLeft > 0 && <button type="button" className="btn-primary !px-8 !py-3" onClick={reroll}>🎲 Reroll ({s.rollsLeft} left)</button>}
        {s.phase === 'rolling' && <button type="button" className="btn-secondary !px-6 !py-3" onClick={scoreNow}>Score now</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>New sheet ▶</button>}
      </div>

      <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-700">
        <table className="w-full text-sm">
          <thead><tr className="bg-neutral-100 dark:bg-neutral-800"><th className="px-3 py-2 text-left">Row</th><th className="px-3 py-2">You</th><th className="px-3 py-2">CPU</th><th className="px-3 py-2">Call</th></tr></thead>
          <tbody>
            {ROWS.map((row, i) => (
              <tr key={row} className={s.called === i ? 'bg-emerald-50 dark:bg-emerald-950/40' : ''}>
                <td className="px-3 py-1.5 font-bold">{i === 6 ? '🌟 Hooligan (straight = 20)' : `${row} (×${i + 1})`}</td>
                <td className="px-3 py-1.5 text-center font-black">{s.mine[i] ?? '—'}</td>
                <td className="px-3 py-1.5 text-center">{s.cpu[i] ?? '—'}</td>
                <td className="px-3 py-1.5 text-center">
                  {s.phase === 'call' && s.mine[i] === null
                    ? <button type="button" className="btn-primary !px-3 !py-1 text-xs" onClick={() => call(i)}>Call {row}</button>
                    : s.called === i ? '📣' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Call after rolling · only fitting dice keep · five of a kind banks and rolls again · Hooligan straight = 20</p>
    </div>
  );
}
