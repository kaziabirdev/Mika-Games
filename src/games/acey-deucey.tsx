import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Acey-Deucey (U.S. Navy backgammon), American rules: all 15 checkers start
// OFF the board and enter in the opponent's home board; entered men may move
// while others wait; doubles = four moves + roll again; a 1-2 ("acey-deucey")
// = play 1 and 2, then any double you name, then roll again; a man that
// reaches your home board waits until all have arrived; bearing off needs
// the exact number. Streamlined: hit men return to the reserve to re-enter.
interface Pos { points: number[]; reserve: [number, number]; borne: [number, number] } // points 1..24, + = you, - = CPU
interface Move { from: number; to: number; die: number } // from 0 = reserve, to 25 = bear off (you) / 0 = bear off (cpu uses to=-1)
const HOME: [number[], number[]] = [[1, 2, 3, 4, 5, 6], [19, 20, 21, 22, 23, 24]];
function allHome(pos: Pos, player: 0 | 1): boolean {
  if (pos.reserve[player] > 0) return false;
  for (let p = 1; p <= 24; p++) {
    const v = pos.points[p];
    const mine = player === 0 ? v > 0 : v < 0;
    if (mine && !HOME[player].includes(p)) return false;
  }
  return true;
}
function movesForDie(pos: Pos, player: 0 | 1, die: number): Move[] {
  const out: Move[] = [];
  const sign = player === 0 ? 1 : -1;
  const blocked = (p: number) => (player === 0 ? pos.points[p] <= -2 : pos.points[p] >= 2);
  // enter from reserve
  if (pos.reserve[player] > 0) {
    const entry = player === 0 ? 25 - die : die;
    if (!blocked(entry)) out.push({ from: 0, to: entry, die });
  }
  const home = allHome(pos, player);
  for (let p = 1; p <= 24; p++) {
    const v = pos.points[p];
    if (player === 0 ? v <= 0 : v >= 0) continue;
    const inHome = HOME[player].includes(p);
    if (inHome && !home) continue; // home men wait until all arrive
    const dest = player === 0 ? p - die : p + die;
    if (player === 0 ? dest < 1 : dest > 24) {
      // bear off: exact number only, and only once all are home
      const need = player === 0 ? p : 25 - p;
      if (home && die === need) out.push({ from: p, to: player === 0 ? 0 : 25, die });
      continue;
    }
    if (!blocked(dest)) out.push({ from: p, to: dest, die });
    void sign;
  }
  return out;
}
function applyMove(pos: Pos, player: 0 | 1, m: Move): { pos: Pos; hit: boolean } {
  const points = [...pos.points];
  const reserve: [number, number] = [...pos.reserve];
  const borne: [number, number] = [...pos.borne];
  let hit = false;
  if (m.from === 0) reserve[player]--;
  else points[m.from] += player === 0 ? -1 : 1;
  if (m.to === 0 || m.to === 25) borne[player]++;
  else {
    if (player === 0 && points[m.to] === -1) { points[m.to] = 0; reserve[1]++; hit = true; }
    if (player === 1 && points[m.to] === 1) { points[m.to] = 0; reserve[0]++; hit = true; }
    points[m.to] += player === 0 ? 1 : -1;
  }
  return { pos: { points, reserve, borne }, hit };
}
// All maximal sequences for the remaining dice (must use as many as possible).
function sequences(pos: Pos, player: 0 | 1, dice: number[]): Move[][] {
  if (!dice.length) return [[]];
  const results: Move[][] = [];
  const tried = new Set<number>();
  dice.forEach((die, di) => {
    if (tried.has(die)) return;
    tried.add(die);
    for (const m of movesForDie(pos, player, die)) {
      const rest = [...dice]; rest.splice(di, 1);
      for (const tail of sequences(applyMove(pos, player, m).pos, player, rest)) results.push([m, ...tail]);
    }
  });
  if (!results.length) return [[]];
  const max = Math.max(...results.map((r) => r.length));
  return results.filter((r) => r.length === max);
}
function evaluate(pos: Pos, player: 0 | 1): number {
  // higher = better for `player`
  let s = pos.borne[player] * 130 - pos.reserve[player] * 26;
  const opp = (1 - player) as 0 | 1;
  s -= pos.borne[opp] * 130 - pos.reserve[opp] * 26;
  for (let p = 1; p <= 24; p++) {
    const v = pos.points[p];
    const mine = player === 0 ? v : -v;
    const theirs = player === 0 ? -v : v;
    const dist = player === 0 ? p : 25 - p; // pips to bear off
    if (mine > 0) {
      s -= mine * dist * 1.6;
      if (mine >= 2) s += 14; // made point
      if (mine === 1) s -= 7; // blot
    }
    if (theirs > 0) {
      s += theirs * dist * 1.6;
      if (theirs >= 2) s -= 14;
      if (theirs === 1) s += 7;
    }
  }
  return s;
}
const DIE_FACE = ['', '[1]', '[2]', '[3]', '[4]', '[5]', '[6]'];
interface S {
  phase: 'ready' | 'roll' | 'move' | 'choose-double' | 'over'; pos: Pos; turn: 0 | 1;
  dice: number[]; bonusRoll: boolean; aceyPending: boolean; rolls: number; msg: string; winner: number;
}
const freshPos = (): Pos => ({ points: Array(25).fill(0), reserve: [15, 15], borne: [0, 0] });
const fresh = (): S => ({ phase: 'roll', pos: freshPos(), turn: 0, dice: [], bonusRoll: false, aceyPending: false, rolls: 0, msg: '⚓ Acey-Deucey! All 15 checkers start ashore — roll to enter them. 1-2 is the jackpot roll!', winner: -1 });

export default function AceyDeucey() {
  const [s, setS] = useState<S>(() => ({ ...fresh(), phase: 'ready' }));
  const [selected, setSelected] = useState<number | null>(null); // point or 0=reserve
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('acey-deucey');
  const ref = useRef(s); ref.current = s;
  const score = Math.max(0, s.pos.borne[0] * 60 + (15 - s.pos.reserve[0]) * 8 + (s.winner === 0 ? 500 : 0));
  const legalSeqs = useMemo(() => (s.phase === 'move' ? sequences(s.pos, s.turn, s.dice) : []), [s]);
  const legalFirst = useMemo(() => {
    const seen = new Map<string, Move>();
    for (const seq of legalSeqs) if (seq.length) seen.set(`${seq[0].from}-${seq[0].to}-${seq[0].die}`, seq[0]);
    return [...seen.values()];
  }, [legalSeqs]);

  const endTurn = (cur: S, pos: Pos, msg: string) => {
    if (pos.borne[cur.turn] >= 15) {
      const won = cur.turn === 0;
      setS({ ...cur, pos, phase: 'over', winner: cur.turn, dice: [], msg: won ? '🏆 All fifteen home — you win the acey-deucey!' : '🤖 CPU bears off its last checker and wins.' });
      if (won) { submit(500 + 15 * 60); sfx.win(); } else sfx.over();
      return;
    }
    if (cur.aceyPending) {
      setS({ ...cur, pos, phase: 'choose-double', dice: [], msg: `${msg} 🎲 Acey-deucey! ${cur.turn === 0 ? 'Name any double:' : 'CPU names a double…'}` });
      return;
    }
    if (cur.bonusRoll) {
      setS({ ...cur, pos, phase: 'roll', dice: [], bonusRoll: false, msg: `${msg} Bonus roll for ${cur.turn === 0 ? 'you' : 'the CPU'}!` });
      return;
    }
    const next = (1 - cur.turn) as 0 | 1;
    setS({ ...cur, pos, phase: 'roll', turn: next, dice: [], msg: `${msg} ${next === 0 ? 'Your roll.' : 'CPU to roll.'}` });
  };
  const doRoll = (who: 0 | 1) => {
    const cur = ref.current;
    if (cur.phase !== 'roll' || cur.turn !== who) return;
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const isAcey = (d1 === 1 && d2 === 2) || (d1 === 2 && d2 === 1);
    const isDouble = d1 === d2;
    const dice = isDouble ? [d1, d1, d1, d1] : [d1, d2];
    const seqs = sequences(cur.pos, who, dice);
    const usable = seqs[0]?.length ?? 0;
    const label = `${DIE_FACE[d1]} ${DIE_FACE[d2]}`;
    if (usable === 0) {
      sfx.hit();
      endTurn({ ...cur, rolls: cur.rolls + 1, bonusRoll: false, aceyPending: false }, cur.pos,
        `${who === 0 ? 'You' : 'CPU'} rolled ${label} — no legal move${isAcey ? ', acey-deucey wasted' : ''}!`);
      return;
    }
    // acey bonus only if BOTH the 1 and 2 can be played
    const aceyPending = isAcey && usable >= 2;
    setS({
      ...cur, phase: 'move', dice, rolls: cur.rolls + 1,
      bonusRoll: isDouble || aceyPending, aceyPending,
      msg: `${who === 0 ? 'You' : 'CPU'} rolled ${label}${isAcey ? ' — ACEY-DEUCEY! Play 1 and 2, then name a double!' : isDouble ? ' — doubles! Four moves, then roll again.' : '.'}`,
    });
    sfx.click();
  };
  const doMove = (m: Move) => {
    const cur = ref.current;
    if (cur.phase !== 'move') return;
    const { pos, hit } = applyMove(cur.pos, cur.turn, m);
    const dice = [...cur.dice];
    dice.splice(dice.indexOf(m.die), 1);
    setSelected(null);
    if (hit) sfx.eat(); else sfx.click();
    const what = m.from === 0 ? `entered on ${m.to}` : (m.to === 0 || m.to === 25) ? `bore off from ${m.from}` : `moved ${m.from} → ${m.to}`;
    const msg = `${cur.turn === 0 ? 'You' : 'CPU'} ${what}${hit ? ' and kicked a checker back ashore! 💥' : '.'}`;
    if (pos.borne[cur.turn] >= 15 || dice.length === 0 || sequences(pos, cur.turn, dice)[0].length === 0) {
      endTurn({ ...cur, dice }, pos, msg);
    } else {
      setS({ ...cur, pos, dice, msg });
    }
  };
  const chooseDouble = (n: number) => {
    const cur = ref.current;
    if (cur.phase !== 'choose-double') return;
    const dice = [n, n, n, n];
    if (sequences(cur.pos, cur.turn, dice)[0].length === 0) {
      endTurn({ ...cur, aceyPending: false, bonusRoll: true }, cur.pos, `${cur.turn === 0 ? 'You' : 'CPU'} named ${DIE_FACE[n]}${DIE_FACE[n]} — no legal move!`);
      return;
    }
    setS({ ...cur, phase: 'move', dice, aceyPending: false, bonusRoll: true, msg: `${cur.turn === 0 ? 'You' : 'CPU'} named ${DIE_FACE[n]}${DIE_FACE[n]} — four moves of ${n}, then roll again!` });
    sfx.score();
  };
  // CPU driver
  useEffect(() => {
    if (paused || s.turn !== 1 || s.phase === 'ready' || s.phase === 'over') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.turn !== 1) return;
      if (cur.phase === 'roll') doRoll(1);
      else if (cur.phase === 'choose-double') {
        let bestN = 6; let bestV = -Infinity;
        for (let n = 1; n <= 6; n++) {
          for (const seq of sequences(cur.pos, 1, [n, n, n, n])) {
            let pos = cur.pos;
            for (const m of seq) pos = applyMove(pos, 1, m).pos;
            const v = evaluate(pos, 1) + seq.length * 4;
            if (v > bestV) { bestV = v; bestN = n; }
          }
        }
        chooseDouble(bestN);
      } else if (cur.phase === 'move') {
        const seqs = sequences(cur.pos, 1, cur.dice).filter((x) => x.length);
        if (!seqs.length) return;
        let bestSeq = seqs[0]; let bestV = -Infinity;
        for (const seq of seqs) {
          let pos = cur.pos;
          for (const m of seq) pos = applyMove(pos, 1, m).pos;
          const v = evaluate(pos, 1) + Math.random() * 3;
          if (v > bestV) { bestV = v; bestSeq = seq; }
        }
        doMove(bestSeq[0]);
      }
    }, 620);
    return () => clearTimeout(t);
  }, [s, paused]); // eslint-disable-line
  const hintMove = () => {
    if (s.phase !== 'move' || s.turn !== 0) return;
    const seqs = legalSeqs.filter((x) => x.length);
    if (!seqs.length) return;
    let bestSeq = seqs[0]; let bestV = -Infinity;
    for (const seq of seqs) {
      let pos = s.pos;
      for (const m of seq) pos = applyMove(pos, 0, m).pos;
      const v = evaluate(pos, 0);
      if (v > bestV) { bestV = v; bestSeq = seq; }
    }
    doMove(bestSeq[0]);
  };
  useKeys((e) => {
    if (e.key === ' ' && s.phase === 'roll' && s.turn === 0) { e.preventDefault(); doRoll(0); }
    if ((e.key === 'h' || e.key === 'H')) hintMove();
  }, [s]);
  const start = () => { setS(fresh()); setSelected(null); setPaused(false); };
  const myTurn = s.turn === 0 && !paused;
  const targets = selected === null ? [] : legalFirst.filter((m) => m.from === selected);
  const clickPoint = (p: number) => {
    if (!myTurn || s.phase !== 'move') return;
    const dest = targets.find((m) => m.to === p);
    if (dest) { doMove(dest); return; }
    if (legalFirst.some((m) => m.from === p)) { setSelected(p); sfx.click(); }
  };
  const pointBtn = (p: number, top: boolean) => {
    const v = s.pos.points[p];
    const mine = v > 0, theirs = v < 0;
    const count = Math.abs(v);
    const isTarget = targets.some((m) => m.to === p);
    const canFrom = myTurn && s.phase === 'move' && legalFirst.some((m) => m.from === p);
    return (
      <button key={p} type="button" data-point={p} onClick={() => clickPoint(p)}
        aria-label={`Point ${p}${count ? ` ${mine ? 'your' : 'CPU'} ${count}` : ' empty'}`}
        className={`relative flex min-h-[104px] flex-1 flex-col items-center gap-0.5 rounded-md px-0 py-1 ${top ? 'justify-start' : 'justify-end flex-col-reverse'} ${p % 2 ? 'bg-amber-200/70 dark:bg-amber-900/50' : 'bg-amber-700/40 dark:bg-amber-800/40'} ${selected === p ? 'ring-4 ring-inset ring-emerald-400' : ''} ${isTarget ? 'ring-4 ring-inset ring-violet-500' : ''}`}>
        <span className="text-[10px] font-bold opacity-60">{p}</span>
        {Array.from({ length: Math.min(count, 5) }).map((_, i) => (
          <span key={i} className={`grid h-5 w-5 place-items-center rounded-full border text-[10px] font-black shadow sm:h-6 sm:w-6 ${mine ? 'border-red-200 bg-gradient-to-br from-red-400 to-red-700 text-white' : 'border-neutral-500 bg-gradient-to-br from-neutral-600 to-neutral-900 text-white'} ${canFrom && i === 0 ? 'ring-2 ring-yellow-300' : ''}`}>
            {i === 0 && count > 5 ? count : ''}
          </span>
        ))}
        {theirs && count === 0 ? null : null}
      </button>
    );
  };
  const topRow = [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
  const bottomRow = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  return (
    <div data-testid="acey-board" data-phase={s.phase} data-turn={s.turn} data-rolls={s.rolls}
      data-reserve={s.pos.reserve[0]} data-borne={s.pos.borne[0]} data-cpu-borne={s.pos.borne[1]} data-winner={s.winner}>
      <Hud items={[['Score', score], ['Best', best], ['Ashore (you)', s.pos.reserve[0]], ['Borne off', `${s.pos.borne[0]}/15`], ['CPU borne', `${s.pos.borne[1]}/15`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{paused ? 'Paused.' : s.msg}</p>
      <div className="rounded-2xl border-4 border-amber-900 bg-amber-100 p-2 shadow-lg dark:bg-amber-950/60">
        <div className="flex gap-1">{topRow.map((p) => pointBtn(p, true))}</div>
        <div className="my-1.5 flex items-center justify-between gap-2 px-1 text-xs font-bold">
          <span>🤖 CPU ashore: {s.pos.reserve[1]} · borne {s.pos.borne[1]}</span>
          <span className="text-base">{s.dice.length ? s.dice.map((d) => DIE_FACE[d]).join(' ') : '🎲'}</span>
          <span>⚓ You ashore: {s.pos.reserve[0]} · borne {s.pos.borne[0]}</span>
        </div>
        <div className="flex gap-1">{bottomRow.map((p) => pointBtn(p, false))}</div>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'roll' && s.turn === 0 && (
          <button type="button" className="btn-primary" disabled={paused} onClick={() => doRoll(0)}>🎲 Roll dice</button>
        )}
        {s.phase === 'move' && s.turn === 0 && (
          <>
            <button type="button" className={`btn-secondary ${selected === 0 ? '!border-emerald-500' : ''}`}
              disabled={!legalFirst.some((m) => m.from === 0) || paused}
              onClick={() => { setSelected(0); sfx.click(); }}>⚓ Enter from ashore ({s.pos.reserve[0]})</button>
            {targets.some((m) => m.to === 0) && (
              <button type="button" className="btn-primary" onClick={() => { const m = targets.find((x) => x.to === 0); if (m) doMove(m); }}>🏁 Bear off</button>
            )}
            <button type="button" className="btn-secondary" disabled={paused} onClick={hintMove}>💡 Hint move</button>
          </>
        )}
        {s.phase === 'choose-double' && s.turn === 0 && [1, 2, 3, 4, 5, 6].map((n) => (
          <button key={n} type="button" className="btn-primary !px-4" disabled={paused} onClick={() => chooseDouble(n)}>{n}+{n}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">You travel 24 → 1 (enter top-right, bear off bottom-right). Click a checker, then a highlighted point. Doubles roll again; 1-2 lets you name any double. Home checkers wait until all arrive; bear off needs the exact number.</p>
    </div>
  );
}
