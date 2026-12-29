import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Faro Dice (streamlined hazard-bank dice): pick a number 1-6 and a
// stake, then the bank rolls three dice. One match pays your stake
// back plus the same again, two matches pay double profit, three
// matches (a faro triple) pay five times. No match and the bank
// keeps your stake. The CPU banks its own bets each round; first
// to 200 chips, or richest after 12 rounds, wins.
const roll3 = () => Array.from({ length: 3 }, () => 1 + Math.floor(Math.random() * 6));
const STAKES = [5, 10, 20, 40];
interface S {
  phase: 'bet' | 'cpu' | 'paused' | 'over';
  dice: number[]; pick: number; stake: number;
  bank: number; cpuBank: number; round: number; throws: number; wins: number;
  msg: string;
}
const fresh = (): S => ({
  phase: 'bet', dice: [6, 6, 6], pick: 6, stake: 10,
  bank: 100, cpuBank: 100, round: 1, throws: 0, wins: 0,
  msg: '🎲 Faro Dice! Pick a number and a stake — the bank rolls three dice. Matches pay 1×, 2× or 5× your stake. First to 200 chips wins!',
});

export default function FaroDice() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('faro-dice'); const s = ref.current;

  const settle = (bank: number, pick: number, stake: number, dice: number[]) => {
    const matches = dice.filter((d) => d === pick).length;
    const profit = matches === 0 ? -stake : stake * [0, 1, 2, 5][matches];
    return { matches, profit, bank: bank + profit };
  };
  const checkOver = (cur: S): boolean => {
    if (cur.bank >= 200 || cur.cpuBank <= 0) {
      cur.phase = 'over'; submit(cur.bank * 10); sfx.win();
      cur.msg = `🏆 You break the bank! ${cur.bank} chips vs CPU ${Math.max(0, cur.cpuBank)} in round ${cur.round}.`;
      return true;
    }
    if (cur.cpuBank >= 200 || cur.bank <= 0) {
      cur.phase = 'over'; sfx.over();
      cur.msg = `💥 The bank wins — CPU ${cur.cpuBank} chips vs your ${Math.max(0, cur.bank)}.`;
      return true;
    }
    if (cur.round > 12) {
      cur.phase = 'over';
      const won = cur.bank > cur.cpuBank;
      if (won) { submit(cur.bank * 10); sfx.win(); } else sfx.over();
      cur.msg = `${won ? '🏆 Richest after 12 rounds!' : cur.bank === cur.cpuBank ? '🤝 Dead heat after 12 rounds.' : '💥 CPU ends richer.'} You ${cur.bank} · CPU ${cur.cpuBank}.`;
      return true;
    }
    return false;
  };
  const cpuBet = (cur: S) => {
    const pick = 1 + Math.floor(Math.random() * 6);
    const stake = STAKES[Math.min(3, Math.floor(Math.random() * 3) + (cur.cpuBank < 60 ? 0 : 1))];
    const dice = roll3();
    const r = settle(cur.cpuBank, pick, Math.min(stake, cur.cpuBank), dice);
    cur.cpuBank = r.bank;
    cur.msg += ` CPU bet ${stake} on ${pick}, rolled ${dice.join('-')} (${r.matches} match${r.matches === 1 ? '' : 'es'}, ${r.profit >= 0 ? '+' : ''}${r.profit}).`;
    cur.round++;
    if (!checkOver(cur)) {
      cur.phase = 'bet';
      cur.stake = Math.min(cur.stake, Math.max(5, cur.bank));
      cur.msg += ` Round ${cur.round} — you ${cur.bank} · CPU ${cur.cpuBank}. Place your bet!`;
    }
    sync();
  };
  const roll = () => {
    const cur = ref.current;
    if (cur.phase !== 'bet') return;
    const stake = Math.min(cur.stake, cur.bank);
    cur.dice = roll3(); cur.throws++;
    const r = settle(cur.bank, cur.pick, stake, cur.dice);
    cur.bank = r.bank;
    if (r.matches > 0) cur.wins++;
    cur.msg = r.matches === 3
      ? `🌟 FARO TRIPLE! Three ${cur.pick}s — profit +${r.profit}!`
      : r.matches > 0
        ? `🎯 ${r.matches} match${r.matches > 1 ? 'es' : ''} on ${cur.pick} — profit +${r.profit}.`
        : `No ${cur.pick} rolled — bank keeps your ${stake}.`;
    if (r.matches > 0) sfx.score(); else sfx.hit();
    if (checkOver(cur)) { sync(); return; }
    cur.phase = 'cpu';
    cur.msg += ' CPU is betting…';
    sync();
    setTimeout(() => { const c = ref.current; if (c.phase === 'cpu') cpuBet(c); }, 1100);
  };

  useKeys((e) => {
    const cur = ref.current;
    if (e.key === ' ') { e.preventDefault(); roll(); }
    else if (/^[1-6]$/.test(e.key) && cur.phase === 'bet') { cur.pick = Number(e.key); sync(); }
    else if (e.key.toLowerCase() === 'p') { if (cur.phase === 'bet' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'bet' : 'paused'; sync(); } }
  }, [s.phase]);

  return (
    <div data-testid="faro-board" data-phase={s.phase} data-bank={s.bank} data-cpu-bank={s.cpuBank}
      data-round={s.round} data-throws={s.throws} data-wins={s.wins} data-pick={s.pick}>
      <Hud items={[['Your chips', s.bank], ['CPU chips', s.cpuBank], ['Round', `${Math.min(12, s.round)}/12`], ['Bet', `${s.stake} on ${s.pick}`], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'bet' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'bet' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {s.dice.map((d, i) => (
          <div key={i} aria-label={`Die ${d}`}
            className={`grid h-16 w-16 place-items-center rounded-2xl border-4 text-3xl font-black shadow ${d === s.pick && s.throws > 0 ? 'border-emerald-500 bg-emerald-100 text-emerald-800 dark:bg-emerald-900' : 'border-neutral-300 bg-white text-neutral-900 dark:bg-neutral-100'}`}>
            {['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][d - 1]}<span className="text-xs">{d}</span>
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-bold">Number:</span>
        {[1, 2, 3, 4, 5, 6].map((v) => (
          <button key={v} type="button" disabled={s.phase !== 'bet'} onClick={() => { ref.current.pick = v; sfx.click(); sync(); }}
            className={s.pick === v ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>{v}</button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-bold">Stake:</span>
        {STAKES.map((v) => (
          <button key={v} type="button" disabled={s.phase !== 'bet' || v > s.bank} onClick={() => { ref.current.stake = v; sfx.click(); sync(); }}
            className={s.stake === v ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>{v}</button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {s.phase === 'bet' && <button type="button" className="btn-primary !px-8 !py-3" onClick={roll}>🎲 Roll three dice</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Play again ▶</button>}
      </div>
      <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 text-center text-sm">
        <div className="rounded-xl bg-emerald-100 px-3 py-2 font-bold dark:bg-emerald-950/60">You<span className="block text-2xl font-black">{Math.max(0, s.bank)}</span></div>
        <div className="rounded-xl bg-neutral-100 px-3 py-2 font-bold dark:bg-neutral-800">CPU<span className="block text-2xl font-black">{Math.max(0, s.cpuBank)}</span></div>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">1 match = +1× stake · 2 matches = +2× · faro triple = +5× · no match loses the stake · first to 200 or richest after 12 rounds</p>
    </div>
  );
}
