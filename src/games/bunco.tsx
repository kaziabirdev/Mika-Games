import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Bunco: three dice, partners across the table (you + Dana vs Bruno +
// Lou). Round N rolls for Ns: each match 1 point, three of a kind of
// another number is a mini Bunco (5), three of the round number is a
// BUNCO (21). Score and roll again; blank passes the dice. First pair
// to 21 wins the round. Six rounds (1s to 6s) make a set.
const NAMES = ['You', 'Bruno', 'Dana (partner)', 'Lou'];
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
interface S {
  phase: 'roll' | 'roundOver' | 'paused' | 'over'; prevPhase: string;
  dice: number[]; actor: number; round: number; set: number;
  teamScore: [number, number]; roundWins: [number, number]; buncos: number[];
  rolls: number; msg: string; lastPoints: number;
}
const freshSet = (set = 1, roundWins: [number, number] = [0, 0], buncos = [0, 0, 0, 0]): S => ({
  phase: 'roll', prevPhase: '', dice: [0, 0, 0], actor: 0, round: 1, set,
  teamScore: [0, 0], roundWins, buncos, rolls: 0, lastPoints: 0,
  msg: `Set ${set}, Round 1 — roll for 1s! You + Dana vs Bruno + Lou. First pair to 21.`,
});
export default function Bunco() {
  const sRef = useRef<S>(freshSet());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('bunco');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const endRound = (cur: S, winnerTeam: number, how: string) => {
    cur.roundWins[winnerTeam]++;
    cur.phase = 'roundOver';
    cur.msg = `${how} ${winnerTeam === 0 ? '🎉 You + Dana' : 'Bruno + Lou'} win Round ${cur.round} (${cur.teamScore[0]}–${cur.teamScore[1]})! Round wins ${cur.roundWins[0]}–${cur.roundWins[1]}.`;
    if (winnerTeam === 0) sfx.win(); else sfx.score();
    sync();
  };
  const roll = () => {
    const cur = sRef.current;
    if (cur.phase !== 'roll') return;
    cur.dice = [0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6));
    cur.rolls++;
    const target = cur.round;
    const matches = cur.dice.filter((d) => d === target).length;
    const triple = cur.dice[0] === cur.dice[1] && cur.dice[1] === cur.dice[2];
    let points = 0; let label = '';
    if (matches === 3) { points = 21; label = '🎲🎲🎲 BUNCO! 21 points!'; cur.buncos[cur.actor]++; }
    else if (triple) { points = 5; label = `Mini Bunco — three ${cur.dice[0]}s, 5 points!`; }
    else if (matches > 0) { points = matches; label = `${matches} × ${target} = ${matches} point${matches > 1 ? 's' : ''}. Roll again!`; }
    else label = `No ${target}s — dice pass.`;
    cur.lastPoints = points;
    const teamIdx = cur.actor % 2;
    cur.teamScore[teamIdx] += points;
    cur.msg = `${NAMES[cur.actor]} rolled ${cur.dice.join('-')}. ${label} (${cur.teamScore[0]}–${cur.teamScore[1]})`;
    if (points > 0) sfx.score(); else sfx.click();
    if (cur.teamScore[teamIdx] >= 21) { endRound(cur, teamIdx, matches === 3 ? '🔔 BUNCO bell!' : '🔔 21 reached!'); return; }
    if (points === 0) cur.actor = (cur.actor + 1) % 4;
    sync();
  };
  const nextRound = () => {
    const cur = sRef.current;
    if (cur.round >= 6) {
      const setWinner = cur.roundWins[0] === cur.roundWins[1] ? -1 : cur.roundWins[0] > cur.roundWins[1] ? 0 : 1;
      cur.phase = 'over';
      const score = cur.roundWins[0] * 300 + cur.buncos[0] * 250 + (setWinner === 0 ? 600 : 0);
      submit(score);
      cur.msg = setWinner === 0
        ? `🏆 SET WON ${cur.roundWins[0]}–${cur.roundWins[1]}! Your Buncos: ${cur.buncos[0]}. Score ${score}.`
        : setWinner === 1
          ? `Bruno + Lou take the set ${cur.roundWins[1]}–${cur.roundWins[0]}. Your Buncos: ${cur.buncos[0]}. Score ${score}.`
          : `🤝 Set drawn ${cur.roundWins[0]}–${cur.roundWins[1]}! Your Buncos: ${cur.buncos[0]}. Score ${score}.`;
      if (setWinner === 0) sfx.win(); else sfx.over();
      sync(); return;
    }
    cur.round++;
    cur.teamScore = [0, 0];
    cur.dice = [0, 0, 0];
    cur.actor = (cur.round - 1) % 4;
    cur.phase = 'roll';
    cur.msg = `Round ${cur.round} — roll for ${cur.round}s! ${NAMES[cur.actor]} starts.`;
    sync();
  };
  useEffect(() => {
    if (s.phase !== 'roll' || s.actor === 0) return;
    const t = setTimeout(roll, 780);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ') { e.preventDefault(); if (sRef.current.actor === 0 && sRef.current.phase === 'roll') roll(); }
    if (e.key === 'Enter' && sRef.current.phase === 'roundOver') nextRound();
  }, []);
  return (
    <div data-testid="bunco-board" data-phase={s.phase} data-round={s.round} data-actor={s.actor} data-score0={s.teamScore[0]} data-score1={s.teamScore[1]} data-wins={s.roundWins[0]} data-rolls={s.rolls} data-buncos={s.buncos[0]}>
      <Hud items={[['Round', `${s.round} (roll ${s.round}s)`], ['You+Dana', s.teamScore[0]], ['Bruno+Lou', s.teamScore[1]], ['Round wins', `${s.roundWins[0]}–${s.roundWins[1]}`], ['Your Buncos', s.buncos[0]], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = (sRef.current.prevPhase || 'roll') as S['phase']; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'roll') { sRef.current.prevPhase = sRef.current.phase; sRef.current.phase = 'paused'; } sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { sRef.current = freshSet(s.set + 1); sync(); }}><RotateCcw size={15} /> New set</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-fuchsia-50 px-4 py-2 text-sm font-medium dark:bg-fuchsia-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 flex items-center justify-center gap-3">
        <span className="rounded-full bg-fuchsia-600 px-4 py-1.5 font-black text-white">🎯 Roll for {s.round}s</span>
        <span className="text-sm font-bold opacity-70">first pair to 21 🔔</span>
      </div>
      <div className="flex justify-center gap-2" aria-label="Dice">
        {s.dice.map((d, i) => (
          <div key={i} className={`grid h-24 w-20 place-items-center rounded-2xl border-2 text-6xl ${d === s.round ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/50' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'}`}>
            {d ? FACES[d - 1] : '🎲'}
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-sm sm:grid-cols-4">
        {NAMES.map((name, p) => (
          <div key={name} className={`rounded-xl border-2 p-2 ${s.actor === p && s.phase === 'roll' ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/40' : p % 2 === 0 ? 'border-emerald-300 dark:border-emerald-800' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <div className="font-black">{p === 2 ? '🤝 ' : ''}{name}</div>
            <div className="opacity-70">{p % 2 === 0 ? 'Your pair' : 'Rival pair'}</div>
            <div className="font-bold">Buncos: {s.buncos[p]}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'roll' && s.actor === 0 && <button type="button" className="btn-primary !px-8 !py-3" onClick={roll}>🎲 Roll for {s.round}s</button>}
        {s.phase === 'roundOver' && <button type="button" className="btn-primary !px-8 !py-3" onClick={nextRound}>{s.round >= 6 ? 'Finish set 🏆' : `Round ${s.round + 1} — roll for ${s.round + 1}s ▶`}</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { sRef.current = freshSet(s.set + 1); sync(); }}>New set ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Each die showing the round number = 1 · other three of a kind = mini Bunco 5 · three of the round number = BUNCO 21 · score to roll again, blank passes. Space rolls.</p>
    </div>
  );
}
