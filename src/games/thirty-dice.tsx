import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Thirty (streamlined): six dice, everyone starts on 30 points.
// Roll, set at least one die aside each roll, reroll the rest
// until all six are kept. Under 30 you lose the difference;
// exactly 30 is safe; over 30 you hunt the excess number — every
// match knocks that many points off your opponent. Last standing
// wins. You vs the CPU.
const roll6 = () => Array.from({ length: 6 }, () => 1 + Math.floor(Math.random() * 6));
interface S {
  phase: 'idle' | 'rolling' | 'hunt' | 'cpu' | 'paused' | 'over';
  dice: number[]; kept: boolean[]; keptThisRoll: number;
  lives: number; cpuLives: number; round: number; throws: number;
  total: number; excess: number; huntHits: number; msg: string; lastCpu: string;
}
const fresh = (): S => ({
  phase: 'idle', dice: [6, 5, 4, 3, 2, 1], kept: Array(6).fill(false), keptThisRoll: 0,
  lives: 30, cpuLives: 30, round: 1, throws: 0, total: 0, excess: 0, huntHits: 0,
  msg: '🎲 Thirty! Roll six dice, keep at least one each roll. Under 30 costs you, over 30 lets you hunt the excess and knock points off the CPU!',
  lastCpu: '',
});

export default function ThirtyDice() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('thirty-dice'); const s = ref.current;

  const checkOver = (cur: S): boolean => {
    if (cur.cpuLives <= 0) {
      cur.phase = 'over'; submit(1000 + cur.lives * 10); sfx.win();
      cur.msg = `🏆 CPU is out! You win Thirty with ${cur.lives} points left in round ${cur.round}.`;
      return true;
    }
    if (cur.lives <= 0) {
      cur.phase = 'over'; sfx.over();
      cur.msg = `💥 You are out — CPU wins with ${cur.cpuLives} points left.`;
      return true;
    }
    return false;
  };
  const cpuTurn = (cur: S) => {
    // CPU keeps high dice greedily, then resolves by the same rules
    let kept: number[] = []; let dice = roll6();
    for (;;) {
      const sorted = [...dice].sort((a, b) => b - a);
      const keepNow = sorted.filter((d) => d >= 5);
      kept = [...kept, ...(keepNow.length ? keepNow : [sorted[0]])];
      if (kept.length >= 6) { kept = kept.slice(0, 6); break; }
      dice = Array.from({ length: 6 - kept.length }, () => 1 + Math.floor(Math.random() * 6));
    }
    const total = kept.reduce((a, b) => a + b, 0);
    let note = `CPU kept ${kept.join('+')} = ${total}. `;
    if (total < 30) { cur.cpuLives -= 30 - total; note += `Under 30 — CPU loses ${30 - total}.`; }
    else if (total === 30) note += 'Exactly 30 — safe.';
    else {
      const excess = total - 30; let hits = 0; let pool = 6;
      for (;;) {
        const hunt = Array.from({ length: pool }, () => 1 + Math.floor(Math.random() * 6));
        const found = hunt.filter((d) => d === excess).length;
        if (!found) break;
        hits += found; pool -= found;
        if (pool === 0) pool = 6;
      }
      cur.lives -= hits * excess;
      note += `Over by ${excess} — hunted ${hits}×${excess}, you lose ${hits * excess}!`;
    }
    cur.lastCpu = note;
    cur.round++;
    if (!checkOver(cur)) {
      cur.phase = 'idle'; cur.kept = Array(6).fill(false); cur.total = 0;
      cur.msg = `${note} Your roll — round ${cur.round}. You ${cur.lives} · CPU ${cur.cpuLives}.`;
    }
    sync();
  };
  const afterPlayer = (cur: S) => {
    if (checkOver(cur)) { sync(); return; }
    cur.phase = 'cpu';
    cur.msg += ' CPU is rolling…';
    sync();
    setTimeout(() => { const c = ref.current; if (c.phase === 'cpu') cpuTurn(c); }, 1100);
  };
  const resolve = (cur: S) => {
    cur.total = cur.dice.reduce((a, b) => a + b, 0);
    if (cur.total < 30) {
      cur.lives -= 30 - cur.total;
      cur.msg = `Total ${cur.total} — under 30, you lose ${30 - cur.total}.`;
      sfx.hit(); afterPlayer(cur);
    } else if (cur.total === 30) {
      cur.msg = 'Total exactly 30 — safe! Nobody loses points.';
      sfx.score(); afterPlayer(cur);
    } else {
      cur.excess = cur.total - 30; cur.phase = 'hunt'; cur.huntHits = 0;
      cur.msg = `Total ${cur.total} — over by ${cur.excess}! Press Hunt: every ${cur.excess} rolled knocks ${cur.excess} off the CPU.`;
      sfx.score(); sync();
    }
  };
  const roll = () => {
    const cur = ref.current;
    if (cur.phase === 'idle') {
      cur.dice = roll6(); cur.kept = Array(6).fill(false); cur.keptThisRoll = 0;
      cur.phase = 'rolling'; cur.throws++;
      cur.msg = 'Keep at least one die (click it), then reroll the rest. Aim for 30+!';
      sfx.click(); sync();
    } else if (cur.phase === 'rolling') {
      if (cur.kept.every(Boolean)) { resolve(cur); return; }
      if (cur.keptThisRoll === 0) { cur.msg = '⚠️ You must set at least one die aside before rerolling!'; sync(); return; }
      cur.dice = cur.dice.map((d, i) => (cur.kept[i] ? d : 1 + Math.floor(Math.random() * 6)));
      cur.keptThisRoll = 0; cur.throws++;
      cur.msg = cur.kept.filter(Boolean).length >= 5 ? 'One die left — keep it, then resolve.' : 'Keep at least one more die, then reroll.';
      sfx.click(); sync();
    }
  };
  const toggleKeep = (i: number) => {
    const cur = ref.current;
    if (cur.phase !== 'rolling') return;
    if (cur.kept[i]) { cur.kept[i] = false; cur.keptThisRoll = Math.max(0, cur.keptThisRoll - 1); }
    else { cur.kept[i] = true; cur.keptThisRoll++; }
    sfx.click(); sync();
  };
  const hunt = () => {
    const cur = ref.current;
    if (cur.phase !== 'hunt') return;
    let hits = 0; let pool = 6; const shown: number[] = [];
    for (;;) {
      const dice = Array.from({ length: pool }, () => 1 + Math.floor(Math.random() * 6));
      shown.push(...dice);
      const found = dice.filter((d) => d === cur.excess).length;
      if (!found) break;
      hits += found; pool -= found;
      if (pool === 0) pool = 6;
    }
    cur.huntHits = hits;
    cur.dice = shown.slice(0, 6); cur.kept = cur.dice.map((d) => d === cur.excess);
    const damage = hits * cur.excess;
    cur.cpuLives -= damage;
    cur.msg = hits ? `🎯 Hunted ${hits}×${cur.excess} — CPU loses ${damage}!` : `No ${cur.excess}s rolled — the hunt misses.`;
    if (hits) sfx.score(); else sfx.hit();
    afterPlayer(cur);
  };

  useKeys((e) => {
    const cur = ref.current;
    if (e.key === ' ') { e.preventDefault(); if (cur.phase === 'hunt') hunt(); else roll(); }
    else if (/^[1-6]$/.test(e.key)) toggleKeep(Number(e.key) - 1);
    else if (e.key.toLowerCase() === 'p') { if (cur.phase === 'rolling' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'rolling' : 'paused'; sync(); } }
  }, [s.phase]);

  const keptSum = s.dice.filter((_, i) => s.kept[i]).reduce((a, b) => a + b, 0);
  return (
    <div data-testid="thirty-board" data-phase={s.phase} data-lives={s.lives} data-cpu-lives={s.cpuLives}
      data-round={s.round} data-throws={s.throws} data-total={s.total} data-kept={s.kept.filter(Boolean).length}>
      <Hud items={[['Your points', s.lives], ['CPU points', s.cpuLives], ['Round', s.round], ['Kept sum', keptSum], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'rolling' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'rolling' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {s.dice.map((d, i) => (
          <button key={i} type="button" onClick={() => toggleKeep(i)} aria-label={`Die ${d}${s.kept[i] ? ' kept' : ''}`}
            className={`grid h-16 w-16 place-items-center rounded-2xl border-4 text-3xl font-black shadow ${s.kept[i] ? 'border-amber-500 bg-amber-100 text-amber-800 dark:bg-amber-900' : 'border-neutral-300 bg-white text-neutral-900 dark:bg-neutral-100'}`}>
            {['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][d - 1]}<span className="text-xs">{d}{s.kept[i] ? ' ✓' : ''}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {s.phase === 'idle' && <button type="button" className="btn-primary !px-8 !py-3" onClick={roll}>🎲 Roll six dice</button>}
        {s.phase === 'rolling' && !s.kept.every(Boolean) && <button type="button" className="btn-primary !px-8 !py-3" onClick={roll}>🎲 Reroll the rest</button>}
        {s.phase === 'rolling' && s.kept.every(Boolean) && <button type="button" className="btn-primary !px-8 !py-3" onClick={roll}>Resolve total {s.dice.reduce((a, b) => a + b, 0)} ▶</button>}
        {s.phase === 'hunt' && <button type="button" className="btn-primary !px-8 !py-3" onClick={hunt}>🎯 Hunt {s.excess}s!</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Play again ▶</button>}
      </div>
      <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2 text-center text-sm">
        <div className="rounded-xl bg-amber-100 px-3 py-2 font-bold dark:bg-amber-950/60">You<span className="block text-2xl font-black">{Math.max(0, s.lives)}</span></div>
        <div className="rounded-xl bg-neutral-100 px-3 py-2 font-bold dark:bg-neutral-800">CPU<span className="block text-2xl font-black">{Math.max(0, s.cpuLives)}</span></div>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Keep at least one die per roll · under 30 you pay the gap · over 30 hunt the excess · last one standing wins</p>
    </div>
  );
}
