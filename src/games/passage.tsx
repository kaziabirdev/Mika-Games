import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Passage (streamlined historic dice game): bet OVER or UNDER, roll
// three dice. Under wins on a total of 10 or less, Over on 11 or more —
// but a total of exactly 10 (under) or 11 (over) is the passage: the
// house takes half your stake. Even-money payouts otherwise.
interface S {
  phase: 'bet' | 'rolling' | 'paused' | 'over';
  bank: number; side: 'under' | 'over'; stake: number; chip: number;
  dice: number[]; rolls: number; wins: number; msg: string;
}
const fresh = (): S => ({ phase: 'bet', bank: 100, side: 'under', stake: 0, chip: 5, dice: [0, 0, 0],
  rolls: 0, wins: 0, msg: '🎲 Passage! Bet UNDER (total ≤10) or OVER (total ≥11), stake chips, roll three dice. Exactly 10/11 on your side is the passage — house takes half!' });
const PIPS: Record<number, string> = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };

export default function Passage() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('passage'); const s = ref.current;
  const roll = () => {
    const cur = ref.current;
    if (cur.phase !== 'bet') return;
    if (cur.stake <= 0) { cur.msg = 'Stake some chips first!'; sync(); return; }
    cur.phase = 'rolling'; cur.rolls++; sfx.click(); sync();
  };
  useEffect(() => {
    if (s.phase !== 'rolling') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      cur.dice = [0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6));
      const sum = cur.dice.reduce((a, b) => a + b, 0);
      const ds = `${cur.dice.join('+')}=${sum}`;
      const passageTotal = cur.side === 'under' ? 10 : 11;
      const won = cur.side === 'under' ? sum < 10 : sum > 11;
      if (sum === passageTotal) {
        const back = Math.floor(cur.stake / 2);
        cur.bank += back; sfx.hit();
        cur.msg = `🎲 ${ds} — the PASSAGE! House takes half, ${back} chips returned. Bank ${cur.bank}.`;
      } else if (won) {
        cur.bank += cur.stake * 2; cur.wins++; sfx.score();
        cur.msg = `🎲 ${ds} — ${cur.side.toUpperCase()} wins! Even money paid. Bank ${cur.bank}.`;
      } else {
        sfx.hit();
        cur.msg = `🎲 ${ds} — ${cur.side} loses. Stake gone. Bank ${cur.bank}.`;
      }
      cur.stake = 0; submit(cur.bank);
      if (cur.bank <= 0) { cur.phase = 'over'; sfx.over(); cur.msg += ' The bank is empty — the passage house thanks you!'; }
      else cur.phase = 'bet';
      sync();
    }, 800);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    const cur = ref.current;
    if (e.key.toLowerCase() === 'u' && cur.phase === 'bet') { cur.side = 'under'; sync(); }
    else if (e.key.toLowerCase() === 'o' && cur.phase === 'bet') { cur.side = 'over'; sync(); }
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); roll(); }
  }, []); // eslint-disable-line
  const total = s.dice.reduce((a, b) => a + b, 0);
  return (
    <div data-testid="passage-board" data-phase={s.phase} data-bank={s.bank} data-side={s.side}
      data-stake={s.stake} data-rolls={s.rolls} data-wins={s.wins}>
      <Hud items={[['Bank', `🪙 ${s.bank}`], ['Bet', s.side.toUpperCase()], ['Stake', s.stake], ['Wins', s.wins], ['Best bank', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'bet'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'bet') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.phase === 'rolling' ? '🎲 Dice rolling…' : s.msg}</p>
      <div className="mb-4 flex justify-center gap-3" aria-label="Dice">
        {s.dice.map((d, i) => (
          <div key={i} aria-label={`Die ${d || 'not rolled'}`}
            className={`grid h-24 w-24 place-items-center rounded-2xl border-2 bg-white shadow dark:bg-neutral-900 ${s.phase === 'rolling' ? 'animate-bounce border-teal-400' : 'border-neutral-300 dark:border-neutral-700'}`}>
            <span className="text-center leading-none">
              <span className="block text-6xl">{d ? PIPS[d] : '🎲'}</span>
              {d > 0 && <span className="mt-1 block text-sm font-black">{d}</span>}
            </span>
          </div>
        ))}
        <div className="grid h-24 w-24 place-items-center rounded-2xl border-2 border-amber-400 bg-amber-50 text-center shadow dark:bg-amber-950/40">
          <span><span className="block text-3xl font-black">{total || '—'}</span>
          <span className="text-xs font-bold">total</span></span>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap justify-center gap-2">
        <button type="button" aria-label="Bet under" disabled={s.phase !== 'bet'}
          onClick={() => { ref.current.side = 'under'; sfx.click(); sync(); }}
          className={s.side === 'under' ? 'btn-primary !px-6 !py-2.5 text-lg' : 'btn-secondary !px-6 !py-2.5 text-lg'}>⬇ UNDER ≤10</button>
        <button type="button" aria-label="Bet over" disabled={s.phase !== 'bet'}
          onClick={() => { ref.current.side = 'over'; sfx.click(); sync(); }}
          className={s.side === 'over' ? 'btn-primary !px-6 !py-2.5 text-lg' : 'btn-secondary !px-6 !py-2.5 text-lg'}>⬆ OVER ≥11</button>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm font-bold">Chip:</span>
        {[5, 10, 25].map((c) => (
          <button key={c} type="button" aria-label={`Chip ${c}`} onClick={() => { ref.current.chip = c; sync(); }}
            className={s.chip === c ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>🪙 {c}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" disabled={s.phase !== 'bet'}
          onClick={() => { const cur = ref.current; if (cur.bank >= cur.chip) { cur.bank -= cur.chip; cur.stake += cur.chip; sfx.click(); } else cur.msg = 'Not enough chips in the bank.'; sync(); }}>
          Stake 🪙 {s.chip}
        </button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" disabled={s.phase !== 'bet' || s.stake === 0}
          onClick={() => { const cur = ref.current; cur.bank += cur.stake; cur.stake = 0; sync(); }}>Clear stake</button>
      </div>
      <div className="flex justify-center">
        {s.phase === 'over'
          ? <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>New bank of 100 ▶</button>
          : <button type="button" className="btn-primary !px-10 !py-3 text-lg" disabled={s.phase !== 'bet'} onClick={roll}>🎲 Roll three dice</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Streamlined Passage · U under · O over · Space rolls · exact 10/11 on your side = passage, house takes half</p>
    </div>
  );
}
