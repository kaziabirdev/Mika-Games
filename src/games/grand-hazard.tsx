import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Grand Hazard (streamlined historic dice game): choose a "main" 5-9 and
// stake chips, roll two dice. Roll your main = win even money. Roll 2, 3,
// 11 or 12 = hazard, you lose. Anything else sets the "chance" — keep
// rolling: chance before main wins, main before chance loses.
interface S {
  phase: 'bet' | 'rolling' | 'chance' | 'paused' | 'over';
  bank: number; main: number; stake: number; chip: number;
  dice: number[]; chance: number; rolls: number; wins: number; msg: string;
}
const fresh = (): S => ({ phase: 'bet', bank: 100, main: 7, stake: 0, chip: 5, dice: [0, 0], chance: 0,
  rolls: 0, wins: 0, msg: '🎲 Grand Hazard! Choose your main (5–9), stake chips, roll two dice. Main wins, 2/3/11/12 loses, anything else sets the chance!' });
const PIPS: Record<number, string> = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };

export default function GrandHazard() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('grand-hazard'); const s = ref.current;

  const settle = (cur: S, won: boolean, why: string) => {
    if (won) { cur.bank += cur.stake * 2; cur.wins++; sfx.score(); }
    else sfx.hit();
    submit(cur.bank);
    if (cur.bank <= 0) {
      cur.phase = 'over'; sfx.over();
      cur.msg = `🎲 ${why} The bank is empty after ${cur.rolls} rolls. The hazard house thanks you!`;
    } else {
      cur.phase = 'bet';
      cur.msg = `🎲 ${why} Bank ${cur.bank}. Choose a main and stake again!`;
    }
    cur.stake = 0; cur.chance = 0;
  };
  const roll = () => {
    const cur = ref.current;
    if (cur.phase === 'bet') {
      if (cur.stake <= 0) { cur.msg = 'Stake some chips first!'; sync(); return; }
      cur.phase = 'rolling'; cur.rolls++; sfx.click(); sync();
    } else if (cur.phase === 'chance') {
      cur.phase = 'rolling'; cur.rolls++; sfx.click(); sync();
    }
  };
  useEffect(() => {
    if (s.phase !== 'rolling') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      cur.dice = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
      const sum = cur.dice[0] + cur.dice[1];
      const ds = `${cur.dice.join('+')}=${sum}`;
      if (cur.chance === 0) {
        if (sum === cur.main) settle(cur, true, `${ds} — your main ${cur.main}! Even money paid.`);
        else if ([2, 3, 11, 12].includes(sum)) settle(cur, false, `${ds} — hazard! Stake lost.`);
        else {
          cur.chance = sum; cur.phase = 'chance'; sfx.click();
          cur.msg = `🎲 ${ds} — chance is ${sum}. Roll again: ${sum} before main ${cur.main} wins, main first loses!`;
        }
      } else {
        if (sum === cur.chance) settle(cur, true, `${ds} — chance ${cur.chance} made! Even money paid.`);
        else if (sum === cur.main) settle(cur, false, `${ds} — main ${cur.main} came first. Stake lost.`);
        else { cur.phase = 'chance'; cur.msg = `🎲 ${ds} — neither chance ${cur.chance} nor main ${cur.main}. Roll again!`; }
      }
      sync();
    }, 800);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    const cur = ref.current;
    if (e.key >= '5' && e.key <= '9' && cur.phase === 'bet') { cur.main = Number(e.key); sync(); }
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); roll(); }
  }, []); // eslint-disable-line

  return (
    <div data-testid="grand-hazard-board" data-phase={s.phase} data-bank={s.bank} data-main={s.main}
      data-stake={s.stake} data-chance={s.chance} data-rolls={s.rolls} data-wins={s.wins}>
      <Hud items={[['Bank', `🪙 ${s.bank}`], ['Main', s.main], ['Stake', s.stake], ['Chance', s.chance || '—'], ['Wins', s.wins], ['Best bank', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'bet'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'bet') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.phase === 'rolling' ? '🎲 Dice rolling…' : s.msg}</p>
      <div className="mb-4 flex justify-center gap-3" aria-label="Dice">
        {s.dice.map((d, i) => (
          <div key={i} aria-label={`Die ${d || 'not rolled'}`}
            className={`grid h-24 w-24 place-items-center rounded-2xl border-2 bg-white shadow dark:bg-neutral-900 ${s.phase === 'rolling' ? 'animate-bounce border-indigo-400' : 'border-neutral-300 dark:border-neutral-700'}`}>
            <span className="text-center leading-none">
              <span className="block text-6xl">{d ? PIPS[d] : '🎲'}</span>
              {d > 0 && <span className="mt-1 block text-sm font-black">{d}</span>}
            </span>
          </div>
        ))}
        <div className="grid h-24 w-24 place-items-center rounded-2xl border-2 border-amber-400 bg-amber-50 text-center shadow dark:bg-amber-950/40">
          <span><span className="block text-3xl font-black">{s.dice[0] + s.dice[1] || '—'}</span>
          <span className="text-xs font-bold">total</span></span>
        </div>
      </div>
      <div className="mb-3 text-center">
        <div className="mb-1 text-sm font-bold">Choose your main:</div>
        <div className="flex flex-wrap justify-center gap-2">
          {[5, 6, 7, 8, 9].map((m) => (
            <button key={m} type="button" aria-label={`Main ${m}`} disabled={s.phase !== 'bet'}
              onClick={() => { ref.current.main = m; sfx.click(); sync(); }}
              className={s.main === m ? 'btn-primary !px-6 !py-2.5 text-lg' : 'btn-secondary !px-6 !py-2.5 text-lg'}>{m}</button>
          ))}
        </div>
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
          : <button type="button" className="btn-primary !px-10 !py-3 text-lg" disabled={s.phase !== 'bet' && s.phase !== 'chance'} onClick={roll}>
              {s.phase === 'chance' ? `🎲 Roll for chance ${s.chance}` : '🎲 Roll the dice'}
            </button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Streamlined Grand Hazard · keys 5–9 pick main · Space rolls · main wins even money · 2/3/11/12 hazard loses · chance before main wins</p>
    </div>
  );
}
