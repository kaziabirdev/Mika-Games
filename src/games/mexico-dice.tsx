import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Mexico: the bar dice game. Two dice read high-low: 21 is "Mexico"
// (the best), then doubles 66 down to 11, then 65, 64 … 32.
// Everyone rolls up to 3 times keeping their best; lowest roll loses
// a life — two lives if someone rolled Mexico! Last player standing.
const NAMES = ['You', 'Rosa', 'Diego', 'Lupe'];
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
function rank(d: [number, number]): number {
  const hi = Math.max(...d), lo = Math.min(...d);
  if (hi === 2 && lo === 1) return 100; // Mexico!
  if (hi === lo) return 50 + hi;
  return hi * 10 + lo;
}
const nameOf = (d: [number, number]) => (rank(d) === 100 ? '🇲🇽 MEXICO!' : `${Math.max(...d)}${Math.min(...d)}`);
interface S {
  phase: 'roll' | 'reveal' | 'paused' | 'over'; prevPhase: string;
  lives: number[]; rolls: ([number, number] | null)[]; best: ([number, number] | null)[];
  actor: number; attempts: number; round: number; wins: number; msg: string; lastLoser: number;
}
const fresh = (round = 1, wins = 0, lives = [5, 5, 5, 5]): S => ({
  phase: 'roll', prevPhase: '', lives, rolls: [null, null, null, null], best: [null, null, null, null],
  actor: 0, attempts: 0, round, wins, lastLoser: -1,
  msg: `Round ${round} — roll up to 3 times, keep your best. Lowest loses a life!`,
});
export default function MexicoDice() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('mexico-dice');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const alive = (cur: S) => [0, 1, 2, 3].filter((p) => cur.lives[p] > 0);

  const finishRound = (cur: S) => {
    const players = alive(cur);
    const ranks = players.map((p) => ({ p, r: rank(cur.best[p]!) }));
    const low = Math.min(...ranks.map((x) => x.r));
    const losers = ranks.filter((x) => x.r === low).map((x) => x.p);
    const mexico = ranks.some((x) => x.r === 100);
    const dmg = mexico ? 2 : 1;
    for (const p of losers) cur.lives[p] = Math.max(0, cur.lives[p] - dmg);
    cur.lastLoser = losers[0];
    cur.phase = 'reveal';
    const left = alive(cur);
    if (left.length <= 1) {
      cur.phase = 'over';
      if (left[0] === 0) { cur.wins++; submit(cur.wins * 100 + cur.round * 10); sfx.win(); cur.msg = `🏆 Last one standing — you win the Mexico crown! Wins: ${cur.wins}.`; }
      else { sfx.over(); cur.msg = `💀 ${NAMES[left[0]]} takes the crown. Roll again, amigo!`; }
    } else {
      cur.msg = `${mexico ? '🇲🇽 MEXICO was rolled — double damage! ' : ''}${losers.map((p) => NAMES[p]).join(' & ')} rolled lowest (${nameOf(cur.best[losers[0]]!)}) and lose${losers.length > 1 ? '' : 's'} ${dmg} ${dmg > 1 ? 'lives' : 'life'}.`;
      sfx.hit();
    }
    sync();
  };
  const nextActor = (cur: S) => {
    const players = alive(cur);
    const idx = players.indexOf(cur.actor);
    if (idx >= players.length - 1) { finishRound(cur); return; }
    cur.actor = players[idx + 1]; cur.attempts = 0;
    cur.msg = `${NAMES[cur.actor]} to roll…`;
    sync();
  };
  const roll = () => {
    const cur = sRef.current;
    if (cur.phase !== 'roll' || cur.attempts >= 3) return;
    const d: [number, number] = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    cur.rolls[cur.actor] = d;
    if (!cur.best[cur.actor] || rank(d) > rank(cur.best[cur.actor]!)) cur.best[cur.actor] = d;
    cur.attempts++;
    sfx.click();
    cur.msg = `${NAMES[cur.actor]} rolled ${nameOf(d)} (best ${nameOf(cur.best[cur.actor]!)}) — attempt ${cur.attempts}/3.`;
    if (rank(d) === 100) sfx.win();
    if (cur.actor !== 0) {
      // CPU: stop on doubles/Mexico/high rolls
      const stop = rank(cur.best[cur.actor]!) >= 54 || cur.attempts >= 3 || (rank(cur.best[cur.actor]!) >= 43 && Math.random() < 0.7);
      if (stop) { sync(); setTimeout(() => nextActor(sRef.current), 650); return; }
    } else if (cur.attempts >= 3) {
      sync(); setTimeout(() => nextActor(sRef.current), 650); return;
    }
    sync();
  };
  const stand = () => {
    const cur = sRef.current;
    if (cur.phase !== 'roll' || cur.actor !== 0 || cur.attempts === 0) return;
    nextActor(cur);
  };
  const nextRound = () => {
    const cur = sRef.current;
    sRef.current = fresh(cur.round + 1, cur.wins, cur.lives);
    sync();
  };
  useEffect(() => {
    if (s.phase !== 'roll' || s.actor === 0) return;
    const t = setTimeout(roll, 780);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ') { e.preventDefault(); if (sRef.current.actor === 0) roll(); }
    if (e.key === 'Enter') { if (sRef.current.phase === 'reveal') nextRound(); else stand(); }
  }, []);
  return (
    <div data-testid="mexico-dice-board" data-phase={s.phase} data-round={s.round} data-lives={s.lives[0]} data-actor={s.actor} data-attempts={s.attempts}>
      <Hud items={[['Round', s.round], ['Your lives', '❤️'.repeat(s.lives[0]) || '0'], ['Wins', s.wins], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = (sRef.current.prevPhase || 'roll') as S['phase']; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase !== 'over') { sRef.current.prevPhase = sRef.current.phase; sRef.current.phase = 'paused'; } sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { sRef.current = fresh(1, s.wins); sync(); }}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((p) => (
          <div key={p} className={`rounded-2xl border-2 p-3 text-center ${s.actor === p && s.phase === 'roll' ? 'border-green-500 bg-green-50 dark:bg-green-950/40' : 'border-neutral-200 dark:border-neutral-800'} ${s.lives[p] <= 0 ? 'opacity-40' : ''}`}>
            <div className="font-black">{NAMES[p]} {s.lives[p] <= 0 ? '💀' : ''}</div>
            <div className="text-sm">{'❤️'.repeat(s.lives[p]) || 'out'}</div>
            <div className="my-1 text-5xl leading-none">{s.rolls[p] ? `${FACES[s.rolls[p]![0] - 1]}${FACES[s.rolls[p]![1] - 1]}` : '🎲🎲'}</div>
            <div className="min-h-6 text-sm font-bold">{s.best[p] ? `Best: ${nameOf(s.best[p]!)}` : '—'}</div>
            {s.lastLoser === p && s.phase !== 'roll' && <div className="text-xs font-bold text-red-600">lowest!</div>}
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'roll' && s.actor === 0 && (
          <>
            <button type="button" className="btn-primary !px-7 !py-3" onClick={roll} disabled={s.attempts >= 3}>🎲 Roll ({3 - s.attempts} left)</button>
            <button type="button" className="btn-secondary !px-7 !py-3" onClick={stand} disabled={s.attempts === 0}>✋ Stand on {s.best[0] ? nameOf(s.best[0]) : '—'}</button>
          </>
        )}
        {s.phase === 'reveal' && <button type="button" className="btn-primary !px-7 !py-3" onClick={nextRound}>Next round ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-7 !py-3" onClick={() => { sRef.current = fresh(1, s.wins); sync(); }}>New match ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Ranking: 🇲🇽 21 Mexico &gt; doubles 66→11 &gt; 65, 64 … 32. Space rolls, Enter stands. Streamlined house rules.</p>
    </div>
  );
}
