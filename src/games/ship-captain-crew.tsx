import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Ship, Captain, Crew: five dice, three rolls. You must bank a 6
// (ship), then a 5 (captain), then a 4 (crew) — in that order —
// before the last two dice count as cargo. Highest cargo wins the
// round; no ship-captain-crew means cargo 0. First to 5 rounds.
const NAMES = ['You', 'Sailor Sam', 'Captain Kate', 'Pirate Pete'];
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const LABELS = ['🚢 Ship 6', '🧭 Captain 5', '⚓ Crew 4'];
interface S {
  phase: 'roll' | 'reveal' | 'paused' | 'over';
  dice: number[]; banked: boolean[]; rollsLeft: number; actor: number; round: number;
  cargo: (number | null)[]; roundWins: number[]; wins: number; msg: string; need: number;
}
const freshRound = (round: number, roundWins: number[], wins: number): S => ({
  phase: 'roll', dice: [0, 0, 0, 0, 0], banked: [false, false, false, false, false],
  rollsLeft: 3, actor: 0, round, cargo: [null, null, null, null], roundWins, wins, need: 6,
  msg: `Round ${round} — roll! Bank 6 🚢, then 5 🧭, then 4 ⚓. Cargo is the last two dice.`,
});
const needOf = (bankedVals: number[]) => (!bankedVals.includes(6) ? 6 : !bankedVals.includes(5) ? 5 : !bankedVals.includes(4) ? 4 : 0);
export default function ShipCaptainCrew() {
  const sRef = useRef<S>(freshRound(1, [0, 0, 0, 0], 0));
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('ship-captain-crew');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const finishTurn = (cur: S) => {
    const bankedVals = cur.dice.filter((_, i) => cur.banked[i]);
    const qualified = needOf(bankedVals) === 0;
    const cargoDice = cur.dice.filter((_, i) => !cur.banked[i]);
    cur.cargo[cur.actor] = qualified ? cargoDice.reduce((a, b) => a + b, 0) : 0;
    cur.msg = qualified
      ? `${NAMES[cur.actor]}: ship, captain, crew secured — cargo ${cargoDice.join('+')} = ${cur.cargo[cur.actor]}!`
      : `${NAMES[cur.actor]} never found ${needOf(bankedVals) === 6 ? 'the ship 🚢' : needOf(bankedVals) === 5 ? 'the captain 🧭' : 'the crew ⚓'} — cargo 0.`;
    if (cur.actor < 3) {
      cur.actor++; cur.dice = [0, 0, 0, 0, 0]; cur.banked = [false, false, false, false, false]; cur.rollsLeft = 3; cur.need = 6;
    } else {
      const bestCargo = Math.max(...cur.cargo.map((c) => c ?? 0));
      const winners = [0, 1, 2, 3].filter((p) => cur.cargo[p] === bestCargo);
      winners.forEach((p) => cur.roundWins[p]++);
      cur.phase = 'reveal';
      cur.msg += ` ${winners.map((p) => NAMES[p]).join(' & ')} win${winners.length > 1 ? '' : 's'} the round with cargo ${bestCargo}!`;
      if (cur.roundWins.some((w) => w >= 5)) {
        cur.phase = 'over';
        if (cur.roundWins[0] >= 5) { cur.wins++; submit(cur.wins * 100 + cur.round * 5); sfx.win(); cur.msg += ' 🏆 You rule the seven seas!'; }
        else { sfx.over(); cur.msg += ` 💀 ${NAMES[cur.roundWins.indexOf(Math.max(...cur.roundWins))]} takes the match.`; }
      } else sfx.score();
    }
    sync();
  };
  const roll = () => {
    const cur = sRef.current;
    if (cur.phase !== 'roll' || cur.rollsLeft <= 0) return;
    cur.dice = cur.dice.map((d, i) => (cur.banked[i] ? d : 1 + Math.floor(Math.random() * 6)));
    cur.rollsLeft--; sfx.click();
    // auto-bank in order for CPU; player banks by tapping (auto-bank the needed one too, for flow)
    let changed = true;
    while (changed) {
      changed = false;
      const need = needOf(cur.dice.filter((_, i) => cur.banked[i]));
      if (need) {
        const idx = cur.dice.findIndex((d, i) => !cur.banked[i] && d === need);
        if (idx >= 0) { cur.banked[idx] = true; changed = true; sfx.score(); }
      }
    }
    cur.need = needOf(cur.dice.filter((_, i) => cur.banked[i]));
    const cargoDice = cur.dice.filter((_, i) => !cur.banked[i]);
    cur.msg = `${NAMES[cur.actor]} rolled ${cur.dice.join(' ')}.${cur.need ? ` Still need ${cur.need === 6 ? '🚢 6' : cur.need === 5 ? '🧭 5' : '⚓ 4'}.` : ` Cargo so far ${cargoDice.join('+')}.`} ${cur.rollsLeft} rolls left.`;
    if (cur.rollsLeft <= 0) { sync(); setTimeout(() => finishTurn(sRef.current), 800); return; }
    if (cur.actor !== 0) {
      // CPU stands on cargo 9+ with no rolls benefit
      const qualified = cur.need === 0;
      const cargo = cargoDice.reduce((a, b) => a + b, 0);
      if (qualified && cargo >= 9) { sync(); setTimeout(() => finishTurn(sRef.current), 700); return; }
    }
    sync();
  };
  const stand = () => {
    const cur = sRef.current;
    if (cur.phase !== 'roll' || cur.actor !== 0 || cur.rollsLeft >= 3) return;
    finishTurn(cur);
  };
  useEffect(() => {
    if (s.phase !== 'roll' || s.actor === 0) return;
    const t = setTimeout(roll, 850);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ') { e.preventDefault(); if (sRef.current.actor === 0) roll(); }
    if (e.key === 'Enter') {
      if (sRef.current.phase === 'reveal') { const c = sRef.current; sRef.current = freshRound(c.round + 1, c.roundWins, c.wins); sync(); }
      else stand();
    }
  }, []);
  const bankedVals = s.dice.filter((_, i) => s.banked[i]);
  return (
    <div data-testid="ship-captain-crew-board" data-phase={s.phase} data-round={s.round} data-actor={s.actor} data-cargo={s.cargo[0] ?? -1} data-wins={s.roundWins[0]}>
      <Hud items={[['Round', s.round], ['Round wins', s.roundWins.map((w, i) => `${NAMES[i].split(' ').pop()} ${w}`).join(' · ')], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'roll'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'roll') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { sRef.current = freshRound(1, [0, 0, 0, 0], s.wins); sync(); }}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 flex justify-center gap-2">
        {[6, 5, 4].map((v, i) => (
          <span key={v} className={`rounded-full px-4 py-1.5 text-sm font-black ${bankedVals.includes(v) ? 'bg-emerald-500 text-white' : s.need === v ? 'bg-amber-300 text-amber-950' : 'bg-neutral-200 opacity-60 dark:bg-neutral-800'}`}>
            {bankedVals.includes(v) ? '✓ ' : ''}{LABELS[i]}
          </span>
        ))}
      </div>
      <div className="flex justify-center gap-2" aria-label="Dice">
        {s.dice.map((d, i) => (
          <div key={i} className={`grid h-20 w-16 place-items-center rounded-2xl border-2 text-5xl ${s.banked[i] ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'}`}>
            {d ? FACES[d - 1] : '🎲'}
            <span className="text-[10px] font-bold">{s.banked[i] ? (d === 6 ? 'SHIP' : d === 5 ? 'CAPTAIN' : 'CREW') : d ? 'cargo?' : ''}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center text-sm">
        {NAMES.map((name, p) => (
          <div key={name} className={`rounded-xl border-2 p-2 ${s.actor === p && s.phase === 'roll' ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <div className="font-black">{name}</div>
            <div>Cargo: <b>{s.cargo[p] ?? '—'}</b> · 🏆 {s.roundWins[p]}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'roll' && s.actor === 0 && (
          <>
            <button type="button" className="btn-primary !px-7 !py-3" onClick={roll} disabled={s.rollsLeft <= 0}>🎲 Roll ({s.rollsLeft} left)</button>
            <button type="button" className="btn-secondary !px-7 !py-3" onClick={stand} disabled={s.rollsLeft >= 3}>✋ Stand</button>
          </>
        )}
        {s.phase === 'reveal' && <button type="button" className="btn-primary !px-7 !py-3" onClick={() => { const c = sRef.current; sRef.current = freshRound(c.round + 1, c.roundWins, c.wins); sync(); }}>Next round ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-7 !py-3" onClick={() => { sRef.current = freshRound(1, [0, 0, 0, 0], s.wins); sync(); }}>New match ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Banking is automatic in order 6 → 5 → 4. Space rolls, Enter stands. First to 5 round wins takes the match.</p>
    </div>
  );
}
