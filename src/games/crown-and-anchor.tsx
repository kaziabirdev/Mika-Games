import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Crown and Anchor: the classic sailors' dice game. Bet chips on the
// six symbols (Crown, Anchor, Heart, Diamond, Club, Spade), roll three
// symbol dice — every die matching your symbol pays your stake again.
const SYMBOLS = [
  { name: 'Crown', emoji: '👑' }, { name: 'Anchor', emoji: '⚓' }, { name: 'Heart', emoji: '♥️' },
  { name: 'Diamond', emoji: '♦️' }, { name: 'Club', emoji: '♣️' }, { name: 'Spade', emoji: '♠️' },
];
interface S {
  phase: 'bet' | 'rolling' | 'paused' | 'over'; bank: number; bets: number[]; dice: number[];
  round: number; rolls: number; lastWin: number; msg: string; chip: number;
}
const fresh = (): S => ({ phase: 'bet', bank: 100, bets: [0, 0, 0, 0, 0, 0], dice: [-1, -1, -1],
  round: 1, rolls: 0, lastWin: 0, chip: 5,
  msg: '👑 Place your bets! Click a symbol to add chips, then roll the three dice. Each matching die pays your stake.' });

export default function CrownAndAnchor() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('crown-and-anchor'); const s = ref.current;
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
    if (cur.bets.every((b) => b === 0)) { cur.msg = 'Place at least one bet before rolling, sailor!'; sync(); return; }
    cur.phase = 'rolling'; cur.rolls++; sfx.click(); sync();
  };
  useEffect(() => {
    if (s.phase !== 'rolling') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      cur.dice = [0, 0, 0].map(() => Math.floor(Math.random() * 6));
      let payout = 0; const parts: string[] = [];
      cur.bets.forEach((stake, i) => {
        if (!stake) return;
        const matches = cur.dice.filter((d) => d === i).length;
        if (matches) { payout += stake + stake * matches; parts.push(`${SYMBOLS[i].emoji}×${matches} pays ${stake + stake * matches}`); }
      });
      cur.bank += payout; cur.lastWin = payout;
      submit(cur.bank);
      const diceStr = cur.dice.map((d) => SYMBOLS[d].emoji).join(' ');
      if (cur.bank <= 0) {
        cur.phase = 'over'; sfx.over();
        cur.msg = `🎲 ${diceStr} — the bank is empty after ${cur.round} rounds. The house thanks you, sailor!`;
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
    <div data-testid="crown-anchor-board" data-phase={s.phase} data-bank={s.bank} data-round={s.round}
      data-rolls={s.rolls} data-staked={staked} data-last-win={s.lastWin}>
      <Hud items={[['Bank', `🪙 ${s.bank}`], ['Staked', staked], ['Round', s.round], ['Last payout', s.lastWin], ['Best bank', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'bet'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'bet') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.phase === 'rolling' ? '🎲 Dice rolling…' : s.msg}</p>
      <div className="mb-4 flex justify-center gap-3" aria-label="Symbol dice">
        {s.dice.map((d, i) => (
          <div key={i} aria-label={`Die ${d >= 0 ? SYMBOLS[d].name : 'not rolled'}`}
            className={`grid h-24 w-24 place-items-center rounded-2xl border-2 bg-white shadow dark:bg-neutral-900 ${s.phase === 'rolling' ? 'animate-bounce border-amber-400' : 'border-neutral-300 dark:border-neutral-700'}`}>
            <span className="text-center leading-none">
              <span className="block text-5xl">{d >= 0 ? SYMBOLS[d].emoji : '🎲'}</span>
              {d >= 0 && <span className="mt-1 block text-xs font-black">{SYMBOLS[d].name}</span>}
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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {SYMBOLS.map((sym, i) => (
          <div key={sym.name} className={`rounded-2xl border-2 p-3 text-center shadow-sm ${s.bets[i] ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40' : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'}`}>
            <button type="button" aria-label={`Bet ${s.chip} on ${sym.name}`} disabled={s.phase !== 'bet'}
              onClick={() => bet(i, s.chip)} className="w-full">
              <span className="block text-5xl">{sym.emoji}</span>
              <span className="block font-black">{sym.name}</span>
              <span className="block text-sm font-bold text-amber-600">{s.bets[i] ? `🪙 ${s.bets[i]} staked` : 'tap to bet'}</span>
            </button>
            {s.bets[i] > 0 && s.phase === 'bet' && (
              <button type="button" aria-label={`Remove bet from ${sym.name}`} className="btn-secondary mt-1 !px-3 !py-1 text-xs"
                onClick={() => bet(i, -Math.min(s.chip, s.bets[i]))}>− remove</button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-center">
        {s.phase === 'over'
          ? <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>New bank of 100 ▶</button>
          : <button type="button" className="btn-primary !px-10 !py-3 text-lg" disabled={s.phase !== 'bet'} onClick={roll}>🎲 Roll the dice</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Keys 1–6 bet · Space rolls · 1 match pays stake + stake · 2 matches triple · 3 matches quadruple · spread bets or go bold on the Crown!</p>
    </div>
  );
}
