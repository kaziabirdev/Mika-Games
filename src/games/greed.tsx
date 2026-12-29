import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Greed (Ten Thousand), house table labelled in-game: race to 10,000 vs
// the CPU. Entry rule: your first banked turn must total at least 500.
// Three pairs pay 750 here (not Farkle's 1,500); straight 1,500; two
// triplets 2,500; 1=100, 5=50, three of a kind = 100×face (three 1s =
// 1,000), extra matching dice double. Bust loses the turn. Hot dice roll
// all six again. Reaching 10,000 triggers one final turn for the rival —
// highest total wins, ties go to the player who reached it first.
const TARGET = 10000;
const ENTRY = 500;
function scoreSelection(dice: number[]): number | null {
  if (!dice.length) return null;
  const counts = Array(7).fill(0);
  for (const d of dice) counts[d]++;
  const sorted = [...dice].sort((a, b) => a - b);
  if (dice.length === 6) {
    if (sorted.join() === '1,2,3,4,5,6') return 1500;
    if (counts.filter((c) => c === 2).length === 3) return 750; // Greed table
    if (counts.filter((c) => c === 3).length === 2) return 2500;
  }
  let total = 0;
  for (let face = 1; face <= 6; face++) {
    let c = counts[face];
    if (c >= 3) {
      const base = face === 1 ? 1000 : face * 100;
      total += base * Math.pow(2, c - 3);
      c = 0;
    }
    if (c > 0) {
      if (face === 1) total += c * 100;
      else if (face === 5) total += c * 50;
      else return null; // non-scoring dice in selection
    }
  }
  return total > 0 ? total : null;
}
function bestSelection(dice: number[]): number[] {
  // indices of the highest-scoring valid subset
  let best: number[] = [];
  let bestScore = 0;
  const n = dice.length;
  for (let mask = 1; mask < (1 << n); mask++) {
    const idx = [...Array(n).keys()].filter((i) => mask & (1 << i));
    const sc = scoreSelection(idx.map((i) => dice[i]));
    if (sc !== null && sc > bestScore) { bestScore = sc; best = idx; }
  }
  return best;
}
const rollDice = (n: number) => Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 6));
const FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

interface S {
  phase: 'ready' | 'you' | 'cpu' | 'over'; dice: number[]; kept: number; turnScore: number;
  you: number; cpu: number; rolls: number; farkles: number; msg: string; cpuDice: number[]; cpuTurn: number; finalFor: number;
}
const fresh = (): S => ({
  phase: 'you', dice: [], kept: 0, turnScore: 0, you: 0, cpu: 0, rolls: 0, farkles: 0,
  msg: '🎲 Greed — race to 10,000. First bank must be 500+ to get on the board!',
  cpuDice: [], cpuTurn: 0, finalFor: 0,
});

export default function Greed() {
  const [s, setS] = useState<S>(() => ({ ...fresh(), phase: 'ready' }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('greed');
  const stateRef = useRef(s); stateRef.current = s;
  const selDice = [...selected].map((i) => s.dice[i]);
  const selScore = scoreSelection(selDice);
  const remaining = s.dice.length - selected.size;
  const score = s.you + (s.phase === 'over' && s.you >= s.cpu && s.you >= TARGET ? 1000 : 0);

  const endTurn = (cur: S, banked: number, msg: string) => {
    const you = cur.you + banked;
    if (cur.finalFor === 2) {
      const won = you > cur.cpu;
      submit(you + (won ? 1000 : 0));
      (won ? sfx.win : sfx.over)();
      setS({ ...cur, phase: 'over', you, dice: [], kept: 0, turnScore: 0, msg: `${msg} 🏁 Final: You ${you} — CPU ${cur.cpu}. ${won ? 'You steal it on the last turn! 🏆' : 'CPU holds on and wins.'}` });
      setSelected(new Set());
      return;
    }
    if (you >= TARGET) {
      setS({ ...cur, phase: 'cpu', you, dice: [], kept: 0, turnScore: 0, cpuDice: [], cpuTurn: 0, finalFor: 1, msg: `${msg} 🎯 ${you}! CPU gets ONE final turn to beat it…` });
      setSelected(new Set());
      return;
    }
    setS({ ...cur, phase: 'cpu', you, dice: [], kept: 0, turnScore: 0, cpuDice: [], cpuTurn: 0, msg: `${msg} CPU's turn…` });
    setSelected(new Set());
  };
  const doRoll = () => {
    const cur = stateRef.current;
    if (cur.phase !== 'you' || paused) return;
    // must set aside a valid selection before re-rolling (except first roll)
    let turnScore = cur.turnScore;
    let kept = cur.kept;
    if (cur.dice.length) {
      if (selScore === null) { setS({ ...cur, msg: '⚠️ Select scoring dice first (every selected die must score), or bank.' }); return; }
      turnScore += selScore;
      kept += selected.size;
      if (kept >= 6) kept = 0; // hot dice
    }
    const n = 6 - kept;
    const dice = rollDice(n);
    const canScore = bestSelection(dice).length > 0;
    sfx.click();
    if (!canScore) {
      sfx.over();
      endTurn({ ...cur, rolls: cur.rolls + 1, farkles: cur.farkles + 1 }, 0,
        `💀 BUST! Rolled ${dice.join(' ')} — no scoring dice. ${turnScore} turn points lost.`);
      return;
    }
    setS({
      ...cur, dice, kept, turnScore, rolls: cur.rolls + 1,
      msg: kept === 0 && cur.dice.length ? `🔥 HOT DICE! All six again — ${turnScore} riding on this turn.` : `Rolled ${dice.join(' ')}. Select scoring dice, then roll the rest or bank ${turnScore + (selScore ?? 0)}.`,
    });
    setSelected(new Set(bestSelection(dice)));
  };
  const bank = () => {
    const cur = stateRef.current;
    if (cur.phase !== 'you' || paused || !cur.dice.length) return;
    if (selScore === null) { setS({ ...cur, msg: '⚠️ Select scoring dice before banking.' }); return; }
    const total = cur.turnScore + selScore;
    if (cur.you === 0 && total < ENTRY) { setS({ ...cur, msg: `⚠️ Entry rule: first bank must be ${ENTRY}+ (you have ${total}). Keep rolling!` }); return; }
    sfx.score();
    endTurn(cur, total, `🏦 Banked ${total} points.`);
  };
  // CPU turn: rolls with a simple risk threshold
  useEffect(() => {
    if (s.phase !== 'cpu' || paused) return;
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.phase !== 'cpu') return;
      const keptCount = cur.cpuDice.length ? -1 : 0;
      void keptCount;
      // state machine via cpuTurn (points) + cpuDice (last roll, [] = need roll)
      if (!cur.cpuDice.length) {
        const dice = rollDice(6 - (cur.kept % 6));
        if (!bestSelection(dice).length) {
          if (cur.finalFor === 1) {
            submit(cur.you + 1000); sfx.win();
            setS({ ...cur, phase: 'over', cpuDice: dice, kept: 0, cpuTurn: 0, msg: `💀 CPU busts with ${dice.join(' ')} on its final turn — You ${cur.you} beat CPU ${cur.cpu}! 🏆` });
          } else {
            setS({ ...cur, phase: 'you', cpuDice: dice, kept: 0, cpuTurn: 0, msg: `💀 CPU busts with ${dice.join(' ')}! Your turn — roll!` });
            sfx.score();
          }
          return;
        }
        const pick = bestSelection(dice);
        const gained = scoreSelection(pick.map((i) => dice[i])) ?? 0;
        const keptTotal = cur.kept + pick.length;
        setS({ ...cur, cpuDice: dice, cpuTurn: cur.cpuTurn + gained, kept: keptTotal >= 6 ? 0 : keptTotal, msg: `CPU rolled ${dice.join(' ')}, keeps ${pick.map((i) => dice[i]).join(' ')} (+${gained}). Turn total ${cur.cpuTurn + gained}.` });
        sfx.click();
        return;
      }
      const remainingDice = 6 - cur.kept;
      const shouldBank = (cur.cpu > 0 || cur.cpuTurn >= ENTRY) && (cur.cpuTurn >= 650 || (cur.cpuTurn >= 400 && remainingDice <= 2) || cur.cpu + cur.cpuTurn >= TARGET || (cur.finalFor === 1 && cur.cpu + cur.cpuTurn > cur.you));
      if (shouldBank) {
        const cpu = cur.cpu + cur.cpuTurn;
        if (cur.finalFor === 1) {
          const won = cur.you >= cpu;
          submit(cur.you + (won ? 1000 : 0));
          (won ? sfx.win : sfx.over)();
          setS({ ...cur, phase: 'over', cpu, cpuDice: [], cpuTurn: 0, kept: 0, msg: `🏁 CPU banks ${cur.cpuTurn}. Final: You ${cur.you} — CPU ${cpu}. ${won ? 'You win! 🏆' : 'CPU steals it on the last turn!'}` });
        } else if (cpu >= TARGET) {
          setS({ ...cur, phase: 'you', cpu, cpuDice: [], cpuTurn: 0, kept: 0, finalFor: 2, msg: `🎯 CPU banks ${cur.cpuTurn} and reaches ${cpu}! YOU get one final turn to beat it — roll!` });
        } else {
          setS({ ...cur, phase: 'you', cpu, cpuDice: [], cpuTurn: 0, kept: 0, msg: `🏦 CPU banks ${cur.cpuTurn} (total ${cpu}). Your turn — roll!` });
        }
        return;
      }
      setS({ ...cur, cpuDice: [], msg: `CPU pushes its luck with ${remainingDice} dice…` });
    }, 950);
    return () => clearTimeout(t);
  }, [s, paused]); // eslint-disable-line
  const start = () => { setS(fresh()); setSelected(new Set()); setPaused(false); };
  useKeys((e) => {
    if (paused) return;
    if ((e.key === 'r' || e.key === 'R' || e.key === ' ') && s.phase === 'you') { e.preventDefault(); doRoll(); }
    if ((e.key === 'b' || e.key === 'B' || e.key === 'Enter') && s.phase === 'you') bank();
    const num = Number(e.key);
    if (num >= 1 && num <= s.dice.length && s.phase === 'you') {
      const n = new Set(selected);
      if (n.has(num - 1)) n.delete(num - 1); else n.add(num - 1);
      setSelected(n);
    }
  }, [s, selected, selScore, paused]); // eslint-disable-line
  const dieBtn = (d: number, i: number) => {
    const sel = selected.has(i);
    return (
      <button key={i} type="button" aria-pressed={sel} aria-label={`Die ${d}${sel ? ' selected' : ''}`}
        onClick={() => { const n = new Set(selected); if (n.has(i)) n.delete(i); else n.add(i); setSelected(n); sfx.click(); }}
        className={`grid h-16 w-16 place-items-center rounded-2xl border-2 text-5xl shadow transition ${sel ? '-translate-y-2 border-violet-500 bg-violet-100 dark:bg-violet-800' : 'border-neutral-300 bg-white dark:bg-neutral-800'}`}>
        <span className={d === 1 ? 'text-red-600' : ''}>{FACES[d]}</span>
      </button>
    );
  };
  return (
    <div data-testid="greed-board" data-phase={s.phase} data-you={s.you} data-cpu={s.cpu} data-rolls={s.rolls} data-farkles={s.farkles} data-turn-score={s.turnScore} data-final={s.finalFor} data-score={score}>
      <Hud items={[['You', s.you], ['Best', best], ['CPU', s.cpu], ['Target', TARGET], ['Turn', s.turnScore + (selScore ?? 0)]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 h-3 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-hidden>
        <div className="h-full bg-violet-500 transition-all" style={{ width: `${Math.min(100, s.you / TARGET * 100)}%` }} />
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {paused ? 'Paused.' : s.phase === 'ready' ? '🎲 Greed (Ten Thousand) — race to 10,000, first bank 500+, three pairs 750, rival gets a final turn!' : s.msg}
      </p>
      <div className="rounded-2xl bg-gradient-to-br from-amber-600 to-yellow-900 p-5 shadow">
        {s.phase === 'cpu' || (s.phase === 'you' && !s.dice.length && s.cpuDice.length > 0) ? (
          <>
            <div className="mb-2 text-center text-sm font-bold text-white/85">CPU dice — turn total {s.cpuTurn}</div>
            <div className="flex flex-wrap justify-center gap-2">
              {s.cpuDice.length ? s.cpuDice.map((d, i) => (
                <span key={i} className="grid h-16 w-16 place-items-center rounded-2xl border-2 border-neutral-300 bg-white text-5xl shadow">
                  <span className={d === 1 ? 'text-red-600' : ''}>{FACES[d]}</span>
                </span>
              )) : <span className="py-4 text-4xl">🎲</span>}
            </div>
          </>
        ) : (
          <>
            <div className="mb-2 text-center text-sm font-bold text-white/85">
              {s.dice.length ? `Your dice — selected ${selScore !== null ? `+${selScore}` : '(not scoring)'} · ${remaining} to re-roll` : 'Your turn — roll the dice!'}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {s.dice.length ? s.dice.map(dieBtn) : <span className="py-4 text-5xl">🎲🎲🎲</span>}
            </div>
          </>
        )}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'you' && (
          <>
            <button type="button" className="btn-primary" disabled={paused} onClick={doRoll}>
              🎲 {s.dice.length ? `Roll ${remaining === 0 ? 6 : remaining} dice${remaining === 0 ? ' (hot!)' : ''}` : 'Roll'}
            </button>
            <button type="button" className="btn-secondary" disabled={paused || !s.dice.length || selScore === null} onClick={bank}>
              🏦 Bank {s.turnScore + (selScore ?? 0)}
            </button>
          </>
        )}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">R/Space = roll · B = bank · 1-6 toggle dice · 1=100, 5=50, three 1s=1000, straight=1500, three pairs=750, two triplets=2500 · entry 500 · final turn at 10,000.</p>
    </div>
  );
}
