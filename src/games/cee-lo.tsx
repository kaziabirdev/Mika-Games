import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Cee-lo (See-Low): three dice street game. 4-5-6 wins instantly,
// trips beat everything else, a pair sets your point (the odd die),
// 1-2-3 loses instantly, anything else re-rolls. Beat the banker!
const NAMES = ['You', 'Banker Bruno', 'Dicey Dana', 'Lucky Lou'];
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
interface Result { dice: number[]; rank: number; label: string }
function evaluate(dice: number[]): Result | null {
  const d = [...dice].sort((a, b) => a - b);
  if (d.join('') === '456') return { dice, rank: 100, label: '4-5-6 — instant win! 🎉' };
  if (d.join('') === '123') return { dice, rank: -100, label: '1-2-3 — instant loss! 💀' };
  if (d[0] === d[1] && d[1] === d[2]) return { dice, rank: 50 + d[0], label: `Trip ${d[0]}s!` };
  if (d[0] === d[1]) return { dice, rank: d[2], label: `Point ${d[2]}` };
  if (d[1] === d[2]) return { dice, rank: d[0], label: `Point ${d[0]}` };
  return null; // no score — roll again
}
interface S {
  phase: 'roll' | 'reveal' | 'paused' | 'over'; dice: number[]; actor: number; round: number;
  results: (Result | null)[]; chips: number[]; wins: number; msg: string; rolls: number;
}
const fresh = (round = 1, chips = [100, 100, 100, 100], wins = 0): S => ({
  phase: 'roll', dice: [0, 0, 0], actor: 0, round, results: [null, null, null, null], chips, wins, rolls: 0,
  msg: `Round ${round} — 10 chips ante. Roll for 4-5-6, trips, or a high point!`,
});
export default function CeeLo() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('cee-lo');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const finishRound = (cur: S) => {
    const ranks = cur.results.map((r) => r!.rank);
    const top = Math.max(...ranks);
    const winners = [0, 1, 2, 3].filter((p) => ranks[p] === top);
    const pot = 40;
    const share = Math.floor(pot / winners.length);
    winners.forEach((p) => { cur.chips[p] += share; });
    cur.phase = 'reveal';
    cur.msg = `${winners.map((p) => NAMES[p]).join(' & ')} take${winners.length > 1 ? '' : 's'} the ${pot}-chip pot with ${cur.results[winners[0]]!.label}!`;
    if (cur.chips[0] <= 0 || cur.chips.every((c, p) => p === 0 || c <= 0)) {
      cur.phase = 'over';
      if (cur.chips[0] > 0) { cur.wins++; submit(cur.chips[0] + cur.wins * 100); sfx.win(); cur.msg += ' 🏆 You cleaned out the street!'; }
      else { sfx.over(); cur.msg += ' 💀 Broke! The banker keeps your chips.'; }
    } else if (winners.includes(0)) sfx.win(); else sfx.score();
    sync();
  };
  const roll = () => {
    const cur = sRef.current;
    if (cur.phase !== 'roll') return;
    cur.dice = [0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6));
    cur.rolls++; sfx.click();
    const res = evaluate(cur.dice);
    if (!res) {
      cur.msg = `${NAMES[cur.actor]} rolled ${cur.dice.join('-')} — no score, roll again!`;
      sync(); return;
    }
    cur.results[cur.actor] = res;
    cur.msg = `${NAMES[cur.actor]}: ${cur.dice.join('-')} — ${res.label}`;
    if (res.rank === 100) { // instant win ends round, others score 0
      for (let p = 0; p < 4; p++) if (!cur.results[p]) cur.results[p] = { dice: [], rank: 0, label: 'no roll' };
      sync(); setTimeout(() => finishRound(sRef.current), 700); return;
    }
    if (cur.actor < 3) cur.actor++;
    else { sync(); setTimeout(() => finishRound(sRef.current), 700); return; }
    sync();
  };
  const nextRound = () => {
    const cur = sRef.current;
    const chips = cur.chips.map((c) => Math.max(0, c - 10));
    // CPUs who cannot ante get a 50-chip loan to keep the game flowing (labelled)
    for (let p = 1; p < 4; p++) if (chips[p] < 10) chips[p] += 50;
    sRef.current = fresh(cur.round + 1, chips, cur.wins);
    if (chips[0] < 10) { sRef.current.phase = 'over'; sRef.current.msg = '💀 Not enough chips for the ante. Game over!'; }
    sync();
  };
  useEffect(() => {
    if (s.phase !== 'roll' || s.actor === 0) return;
    const t = setTimeout(roll, 800);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ') { e.preventDefault(); if (sRef.current.actor === 0 && sRef.current.phase === 'roll') roll(); }
    if (e.key === 'Enter' && sRef.current.phase === 'reveal') nextRound();
  }, []);
  return (
    <div data-testid="cee-lo-board" data-phase={s.phase} data-round={s.round} data-actor={s.actor} data-chips={s.chips[0]} data-rolls={s.rolls}>
      <Hud items={[['Round', s.round], ['Your chips', s.chips[0]], ['Match wins', s.wins], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'roll'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'roll') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { sRef.current = fresh(1, [100, 100, 100, 100], s.wins); sync(); }}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="flex justify-center gap-2" aria-label="Dice">
        {s.dice.map((d, i) => (
          <div key={i} className="grid h-24 w-20 place-items-center rounded-2xl border-2 border-neutral-300 bg-white text-6xl dark:border-neutral-700 dark:bg-neutral-900">
            {d ? FACES[d - 1] : '🎲'}
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
        {NAMES.map((name, p) => (
          <div key={name} className={`rounded-xl border-2 p-2 ${s.actor === p && s.phase === 'roll' ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <div className="font-black">{name}</div>
            <div>🪙 {s.chips[p]} chips</div>
            <div className="font-bold">{s.results[p] ? `${s.results[p]!.dice.join('-')} · ${s.results[p]!.label}` : '—'}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'roll' && s.actor === 0 && <button type="button" className="btn-primary !px-8 !py-3" onClick={roll}>🎲 Roll the bones</button>}
        {s.phase === 'reveal' && <button type="button" className="btn-primary !px-8 !py-3" onClick={nextRound}>Next round (ante 10) ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { sRef.current = fresh(1, [100, 100, 100, 100], s.wins); sync(); }}>New match ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">4-5-6 instant win · trips (6s highest) · pair sets the point · 1-2-3 instant loss · no pair = re-roll. Space rolls.</p>
    </div>
  );
}
