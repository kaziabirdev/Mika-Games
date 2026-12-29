import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Chuck-a-Luck: carnival dice cage. Bet on a number 1-6, roll three dice —
// one match pays even money, two pays 2-to-1, three (a chuck!) pays 10-to-1.
interface S {
  phase: 'bet' | 'rolling' | 'paused' | 'over'; bank: number; bets: number[]; dice: number[];
  round: number; rolls: number; lastWin: number; msg: string; chip: number; chucks: number;
}
const fresh = (): S => ({ phase: 'bet', bank: 100, bets: [0, 0, 0, 0, 0, 0], dice: [0, 0, 0],
  round: 1, rolls: 0, lastWin: 0, chip: 5, chucks: 0,
  msg: '🎪 Step right up! Bet on a number, roll three dice. One match even money, two pays 2-to-1, three is a CHUCK — 10-to-1!' });
const PIPS: Record<number, string> = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };

export default function ChuckALuck() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('chuck-a-luck'); const s = ref.current;
  const staked = s.bets.reduce((a, b) => a + b, 0);

  const bet = (i: number, delta: number) => {
    const cur = ref.current;
    if (cur.phase !== 'bet') return;
    if (delta > 0 && cur.bank < delta) { cur.msg = 'Not enough chips in the bank for that bet.'; sync(); return; }
    if (delta < 0 && cur.bets[i] < -delta) return;
    cur.bets[i] += delta; cur.bank -= delta; sfx.click(); sync();
  };
  const roll = () => {
    const cur = ref.current;
    if (cur.phase !== 'bet') return;
    if (cur.bets.every((b) => b === 0)) { cur.msg = 'Place at least one bet before rolling!'; sync(); return; }
    cur.phase = 'rolling'; cur.rolls++; sfx.click(); sync();
  };
  useEffect(() => {
    if (s.phase !== 'rolling') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      cur.dice = [0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6));
      let payout = 0; const parts: string[] = [];
      cur.bets.forEach((stake, i) => {
        if (!stake) return;
        const matches = cur.dice.filter((d) => d === i + 1).length;
        if (matches === 1) { payout += stake * 2; parts.push(`${i + 1}×1 pays ${stake * 2}`); }
        else if (matches === 2) { payout += stake * 3; parts.push(`${i + 1}×2 pays ${stake * 3}`); }
        else if (matches === 3) { payout += stake * 11; cur.chucks++; parts.push(`🎉 CHUCK! ${i + 1}×3 pays ${stake * 11}`); }
      });
      cur.bank += payout; cur.lastWin = payout;
      submit(cur.bank);
      const diceStr = cur.dice.join('-');
      if (cur.bank <= 0) {
        cur.phase = 'over'; sfx.over();
        cur.msg = `🎲 ${diceStr} — the bank is empty after ${cur.round} rounds. The carnival thanks you!`;
      } else {
        cur.msg = payout ? `🎲 ${diceStr} — ${parts.join(', ')}! Bank ${cur.bank}. Bet again!`
          : `🎲 ${diceStr} — no matches, stakes lost. Bank ${cur.bank}. Bet again!`;
        if (payout) sfx.score(); else sfx.hit();
        cur.bets = [0, 0, 0, 0, 0, 0]; cur.round++; cur.phase = 'bet';
      }
      sync();
    }, 850);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key >= '1' && e.key <= '6') bet(Number(e.key) - 1, ref.current.chip);
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); roll(); }
  }, []); // eslint-disable-line

  return (
    <div data-testid="chuck-board" data-phase={s.phase} data-bank={s.bank} data-round={s.round}
      data-rolls={s.rolls} data-staked={staked} data-last-win={s.lastWin} data-chucks={s.chucks}>
      <Hud items={[['Bank', `🪙 ${s.bank}`], ['Staked', staked], ['Round', s.round], ['Chucks', s.chucks], ['Best bank', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'bet'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'bet') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.phase === 'rolling' ? '🎲 Cage spinning…' : s.msg}</p>
      <div className="mb-4 flex justify-center gap-3" aria-label="Dice">
        {s.dice.map((d, i) => (
          <div key={i} aria-label={`Die ${d || 'not rolled'}`}
            className={`grid h-24 w-24 place-items-center rounded-2xl border-2 bg-white shadow dark:bg-neutral-900 ${s.phase === 'rolling' ? 'animate-bounce border-rose-400' : 'border-neutral-300 dark:border-neutral-700'}`}>
            <span className="text-center leading-none">
              <span className="block text-6xl">{d ? PIPS[d] : '🎲'}</span>
              {d > 0 && <span className="mt-1 block text-sm font-black">{d}</span>}
            </span>
          </div>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-bold">Chip:</span>
        {[5, 10, 25].map((c) => (
          <button key={c} type="button" aria-label={`Chip ${c}`} onClick={() => { ref.current.chip = c; sync(); }}
            className={s.chip === c ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>🪙 {c}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" disabled={s.phase !== 'bet' || staked === 0}
          onClick={() => { const cur = ref.current; cur.bank += cur.bets.reduce((a, b) => a + b, 0); cur.bets = [0, 0, 0, 0, 0, 0]; sync(); }}>Clear bets</button>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {[1, 2, 3, 4, 5, 6].map((num, i) => (
          <div key={num} className={`rounded-2xl border-2 p-3 text-center shadow-sm ${s.bets[i] ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/40' : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'}`}>
            <button type="button" aria-label={`Bet ${s.chip} on ${num}`} disabled={s.phase !== 'bet'}
              onClick={() => bet(i, s.chip)} className="w-full">
              <span className="block text-5xl">{PIPS[num]}</span>
              <span className="block font-black">Number {num}</span>
              <span className="block text-sm font-bold text-rose-600">{s.bets[i] ? `🪙 ${s.bets[i]} staked` : 'tap to bet'}</span>
            </button>
            {s.bets[i] > 0 && s.phase === 'bet' && (
              <button type="button" aria-label={`Remove bet from ${num}`} className="btn-secondary mt-1 !px-3 !py-1 text-xs"
                onClick={() => bet(i, -Math.min(s.chip, s.bets[i]))}>− remove</button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-center">
        {s.phase === 'over'
          ? <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>New bank of 100 ▶</button>
          : <button type="button" className="btn-primary !px-10 !py-3 text-lg" disabled={s.phase !== 'bet'} onClick={roll}>🎲 Spin the cage</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Keys 1–6 bet · Space rolls · 1 match even money · 2 matches 2-to-1 · 3 matches CHUCK 10-to-1!</p>
    </div>
  );
}
