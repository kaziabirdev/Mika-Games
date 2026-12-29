import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Mäxchen (Mäxchen, streamlined): two-dice bluffing. Roll in secret and
// claim a result higher than the last claim — or bluff! Ranking:
// 31 < 32 < ... < 65 < doubles 11..66 < Mäxchen (21) highest. The next
// player believes and rolls higher, or challenges: caught liars and
// wrong challengers lose a life (two lives if Mäxchen is involved).
const ORDER: number[] = [];
for (let hi = 3; hi <= 6; hi++) for (let lo = 1; lo < hi; lo++) if (!(hi === 2)) ORDER.push(hi * 10 + lo);
ORDER.push(11, 22, 33, 44, 55, 66, 21);
const rankOf = (claim: number) => ORDER.indexOf(claim);
const valueOf = (a: number, b: number) => (a === 2 && b === 1) || (a === 1 && b === 2) ? 21 : Math.max(a, b) * 10 + Math.min(a, b);
const nameOf = (claim: number) => claim === 21 ? 'MIA! (21)' : claim % 11 === 0 ? `double ${claim / 11}` : `${claim}`;
interface S {
  phase: 'roll' | 'claim' | 'cpu' | 'decide' | 'paused' | 'over';
  dice: number[]; cpuDice: number[]; claim: number; prevClaim: number;
  lives: number; cpuLives: number; rolls: number; claims: number; round: number;
  msg: string; reveal: string;
}
const fresh = (): S => ({ phase: 'roll', dice: [0, 0], cpuDice: [0, 0], claim: 0, prevClaim: 0,
  lives: 6, cpuLives: 6, rolls: 0, claims: 0, round: 1, reveal: '',
  msg: '🎲 Mäxchen! Roll two dice in secret, then claim a result — truth or bluff. CPU believes and must claim higher, or challenges you. Mäxchen (21) beats everything!' });
const PIPS: Record<number, string> = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };
const rollDice = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];

export default function MaxchenDice() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('maxchen-dice'); const s = ref.current;
  const loseLife = (cur: S, who: number, maxchenInvolved: boolean, why: string) => {
    const dmg = maxchenInvolved ? 2 : 1;
    if (who === 0) cur.lives -= dmg; else cur.cpuLives -= dmg;
    cur.reveal = why;
    submit(Math.max(0, cur.cpuLives <= 0 ? 600 : (6 - cur.cpuLives) * 100 + cur.claims * 10));
    if (cur.lives <= 0 || cur.cpuLives <= 0) {
      cur.phase = 'over';
      cur.msg = `${why} Lives ${Math.max(0, cur.lives)}-${Math.max(0, cur.cpuLives)} — ${cur.cpuLives <= 0 ? '🏆 You are the Mäxchen master!' : '🤖 CPU out-bluffs you!'}`;
      if (cur.cpuLives <= 0) sfx.win(); else sfx.over();
    } else {
      cur.round++; cur.prevClaim = 0; cur.claim = 0; cur.dice = [0, 0]; cur.cpuDice = [0, 0];
      cur.phase = who === 0 ? 'cpu' : 'roll';
      cur.msg = `${why} Lives ${cur.lives}-${cur.cpuLives}. Round ${cur.round} — ${who === 0 ? 'CPU starts.' : 'you start: roll!'}`;
      sfx.score();
    }
  };
  const playerRoll = () => {
    const cur = ref.current;
    if (cur.phase !== 'roll') return;
    cur.dice = rollDice(); cur.rolls++; cur.phase = 'claim'; sfx.click();
    cur.msg = `🤫 You rolled ${cur.dice.join(' + ')} = ${nameOf(valueOf(cur.dice[0], cur.dice[1]))}. Claim ${cur.prevClaim ? `higher than ${nameOf(cur.prevClaim)}` : 'anything'} — truth or bluff?`;
    sync();
  };
  const playerClaim = (claim: number) => {
    const cur = ref.current;
    if (cur.phase !== 'claim' || rankOf(claim) <= rankOf(cur.prevClaim)) return;
    cur.claim = claim; cur.claims++; cur.phase = 'cpu'; sfx.click();
    cur.msg = `🗣️ You claim ${nameOf(claim)}. CPU decides whether to believe you…`;
    sync();
  };
  // CPU turn: either challenge player's claim, or roll and claim higher.
  useEffect(() => {
    if (s.phase !== 'cpu') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'cpu') return;
      if (cur.claim > 0) {
        // challenge probability rises with claim rank
        const p = 0.18 + rankOf(cur.claim) / ORDER.length * 0.55;
        if (Math.random() < p || cur.claim === 21 && Math.random() < 0.75) {
          const actual = valueOf(cur.dice[0], cur.dice[1]);
          const lied = rankOf(actual) < rankOf(cur.claim);
          loseLife(cur, lied ? 0 : 1, cur.claim === 21 || actual === 21,
            `🔍 CPU challenges! You rolled ${cur.dice.join('+')} = ${nameOf(actual)} but claimed ${nameOf(cur.claim)} — ${lied ? 'caught bluffing!' : 'you told the truth, CPU pays!'}`);
          sync(); return;
        }
        cur.msg = `🤖 CPU believes your ${nameOf(cur.claim)} and rolls to beat it…`;
        cur.prevClaim = cur.claim; cur.claim = 0;
      }
      cur.cpuDice = rollDice(); cur.rolls++;
      const actual = valueOf(cur.cpuDice[0], cur.cpuDice[1]);
      const options = ORDER.filter((c) => rankOf(c) > rankOf(cur.prevClaim));
      if (!options.length) {
        loseLife(cur, 1, true, '🎲 Nothing beats Mäxchen — CPU cannot claim higher and loses!');
        sync(); return;
      }
      // claim truth if it beats prev, else bluff a little higher
      let claim: number;
      if (rankOf(actual) > rankOf(cur.prevClaim) && Math.random() < 0.8) claim = actual;
      else claim = options[Math.min(options.length - 1, Math.floor(Math.random() * Math.min(4, options.length)))];
      cur.claim = claim; cur.claims++; cur.phase = 'decide';
      cur.msg = `🤖 CPU claims ${nameOf(claim)}${cur.prevClaim ? ` (beating ${nameOf(cur.prevClaim)})` : ''}. Believe it and roll higher, or challenge?`;
      sync();
    }, 1100);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  const decide = (challenge: boolean) => {
    const cur = ref.current;
    if (cur.phase !== 'decide') return;
    if (challenge) {
      const actual = valueOf(cur.cpuDice[0], cur.cpuDice[1]);
      const lied = rankOf(actual) < rankOf(cur.claim);
      loseLife(cur, lied ? 1 : 0, cur.claim === 21 || actual === 21,
        `🔍 You challenge! CPU rolled ${cur.cpuDice.join('+')} = ${nameOf(actual)} but claimed ${nameOf(cur.claim)} — ${lied ? 'caught bluffing!' : 'CPU told the truth, you pay!'}`);
    } else {
      cur.prevClaim = cur.claim; cur.claim = 0; cur.phase = 'roll'; cur.dice = [0, 0];
      cur.msg = `✅ You believe ${nameOf(cur.prevClaim)}. Roll and claim higher!`;
      sfx.click();
    }
    sync();
  };
  useKeys((e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); playerRoll(); }
    else if (e.key.toLowerCase() === 'c') decide(true);
    else if (e.key.toLowerCase() === 'b') decide(false);
  }, []); // eslint-disable-line
  const options = ORDER.filter((c) => rankOf(c) > rankOf(s.prevClaim));
  return (
    <div data-testid="maxchen-board" data-phase={s.phase} data-lives={s.lives} data-cpu-lives={s.cpuLives}
      data-claim={s.claim} data-prev-claim={s.prevClaim} data-rolls={s.rolls} data-claims={s.claims} data-round={s.round}>
      <Hud items={[['Round', s.round], ['Your lives', '❤️'.repeat(Math.max(0, s.lives))], ['CPU lives', '🖤'.repeat(Math.max(0, s.cpuLives))], ['Claim to beat', s.prevClaim ? nameOf(s.prevClaim) : '—'], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'roll'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'roll') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-4 flex items-center justify-center gap-8 text-center">
        <div>
          <div className="text-5xl">🤖</div>
          <div className="mt-1 flex justify-center gap-2">
            {[0, 1].map((i) => <span key={i} aria-label="CPU die hidden" className="grid h-16 w-16 place-items-center rounded-xl border-2 border-neutral-300 bg-neutral-800 text-3xl text-white dark:border-neutral-600">{s.phase === 'over' && s.cpuDice[i] ? PIPS[s.cpuDice[i]] : '?'}</span>)}
          </div>
          <div className="text-sm font-bold">CPU {s.claim && s.phase === 'decide' ? `claims ${nameOf(s.claim)}` : ''}</div>
        </div>
        <div className="text-4xl">🎲</div>
        <div>
          <div className="text-5xl">🧑</div>
          <div className="mt-1 flex justify-center gap-2">
            {s.dice.map((d, i) => <span key={i} aria-label={`Your die ${d || 'not rolled'}`} className="grid h-16 w-16 place-items-center rounded-xl border-2 border-amber-400 bg-white text-5xl shadow dark:bg-neutral-900">{d ? PIPS[d] : '🎲'}</span>)}
          </div>
          <div className="text-sm font-bold">You {s.dice[0] ? `rolled ${nameOf(valueOf(s.dice[0], s.dice[1]))}` : ''}</div>
        </div>
      </div>
      {s.phase === 'claim' && (
        <div className="mb-3">
          <p className="mb-2 text-center text-sm font-bold">Claim a result{s.prevClaim ? ` higher than ${nameOf(s.prevClaim)}` : ''}:</p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {options.map((c) => (
              <button key={c} type="button" aria-label={`Claim ${nameOf(c)}`} onClick={() => playerClaim(c)}
                className={`rounded-lg px-3 py-2 text-sm font-black ${c === valueOf(s.dice[0], s.dice[1]) ? 'btn-primary' : 'btn-secondary'}`}>
                {nameOf(c)}{c === valueOf(s.dice[0], s.dice[1]) ? ' ✓truth' : ''}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {s.phase === 'roll' && <button type="button" className="btn-primary !px-10 !py-3 text-lg" onClick={playerRoll}>🎲 Roll in secret</button>}
        {s.phase === 'decide' && <>
          <button type="button" className="btn-primary !px-8 !py-3" onClick={() => decide(false)}>✅ Believe — roll higher</button>
          <button type="button" className="btn-secondary !px-8 !py-3" onClick={() => decide(true)}>🔍 Challenge!</button>
        </>}
        {s.phase === 'cpu' && <span className="px-4 py-3 font-bold opacity-70">🤖 CPU is thinking…</span>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Play again ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Streamlined Mäxchen · 31 lowest … 65, then doubles 11–66, Mäxchen 21 highest · caught bluff or wrong challenge loses a life (2 for Mäxchen) · Space roll · B believe · C challenge</p>
    </div>
  );
}
