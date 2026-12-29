import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Poker Dice: five dice with card faces 9, 10, J, Q, K, A.
// Three rolls per round, hold the dice you like, then bank the hand
// in one of seven poker categories. Seven rounds vs the CPU —
// highest total points wins.
const FACES = ['9', '10', 'J', 'Q', 'K', 'A']; // index 0..5 = rank
const SUITS = ['♠', '♥', '♦', '♣', '♠'];
const counts = (d: number[]) => { const c = [0, 0, 0, 0, 0, 0]; d.forEach((x) => { if (x >= 0) c[x]++; }); return c; };
const sortedCounts = (d: number[]) => counts(d).filter(Boolean).sort((a, b) => b - a);
const isStraight = (d: number[]) => {
  const u = [...new Set(d)].sort((a, b) => a - b).join(',');
  return u === '0,1,2,3,4' || u === '1,2,3,4,5'; // 9-10-J-Q-K or 10-J-Q-K-A
};
interface Cat { key: string; name: string; points: number; test: (d: number[]) => boolean }
const CATS: Cat[] = [
  { key: 'pair', name: 'One Pair', points: 15, test: (d) => sortedCounts(d)[0] >= 2 },
  { key: 'twopair', name: 'Two Pair', points: 25, test: (d) => { const c = sortedCounts(d); return c[0] >= 2 && c[1] >= 2; } },
  { key: 'three', name: 'Three of a Kind', points: 35, test: (d) => sortedCounts(d)[0] >= 3 },
  { key: 'straight', name: 'Straight (9→K or 10→A)', points: 45, test: isStraight },
  { key: 'full', name: 'Full House', points: 55, test: (d) => { const c = sortedCounts(d); return (c[0] === 3 && c[1] === 2) || c[0] === 5; } },
  { key: 'four', name: 'Four of a Kind', points: 75, test: (d) => sortedCounts(d)[0] >= 4 },
  { key: 'five', name: 'Five of a Kind', points: 100, test: (d) => sortedCounts(d)[0] === 5 },
];
const handName = (d: number[]): string => {
  if (d.some((x) => x < 0)) return '—';
  const c = sortedCounts(d);
  if (c[0] === 5) return 'Five of a Kind!';
  if (c[0] === 4) return 'Four of a Kind';
  if (c[0] === 3 && c[1] === 2) return 'Full House';
  if (isStraight(d)) return 'Straight';
  if (c[0] === 3) return 'Three of a Kind';
  if (c[0] === 2 && c[1] === 2) return 'Two Pair';
  if (c[0] === 2) return 'One Pair';
  return 'High card ' + FACES[Math.max(...d)];
};
const rollDie = () => Math.floor(Math.random() * 6);
interface S {
  phase: 'roll' | 'cpu' | 'paused' | 'over'; prev: string;
  dice: number[]; held: boolean[]; rollsLeft: number; round: number;
  mine: Record<string, number>; cpu: Record<string, number>;
  cpuDice: number[]; rolls: number; msg: string;
}
const fresh = (): S => ({
  phase: 'roll', prev: '', dice: [-1, -1, -1, -1, -1], held: [false, false, false, false, false],
  rollsLeft: 3, round: 1, mine: {}, cpu: {}, cpuDice: [-1, -1, -1, -1, -1], rolls: 0,
  msg: '🎲 Roll! Faces run 9, 10, J, Q, K, A. Hold dice between rolls, then bank a poker hand — Pair 15 up to Five of a Kind 100.',
});
const total = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);

export default function PokerDice() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('poker-dice'); const s = ref.current;

  const roll = () => {
    const cur = ref.current;
    if (cur.phase !== 'roll' || cur.rollsLeft <= 0) return;
    cur.dice = cur.dice.map((d, i) => (cur.held[i] && d >= 0 ? d : rollDie()));
    cur.rollsLeft--; cur.rolls++; sfx.click();
    cur.msg = `${handName(cur.dice)} — ${cur.rollsLeft ? `${cur.rollsLeft} roll${cur.rollsLeft > 1 ? 's' : ''} left: hold dice (click or keys 1–5), roll again, or bank a category.` : 'No rolls left — bank a category!'}`;
    sync();
  };
  const pick = (key: string) => {
    const cur = ref.current;
    if (cur.phase !== 'roll' || cur.rollsLeft === 3 || cur.mine[key] !== undefined) return;
    const cat = CATS.find((c) => c.key === key)!;
    const pts = cat.test(cur.dice) ? cat.points : 0;
    cur.mine[key] = pts;
    cur.msg = pts ? `🃏 ${handName(cur.dice)} banked for ${pts} in ${cat.name}. CPU is rolling…` : `😖 No ${cat.name} there — 0 points. CPU is rolling…`;
    if (pts) sfx.score(); else sfx.hit();
    cur.phase = 'cpu'; sync();
  };
  useEffect(() => {
    if (s.phase !== 'cpu') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      // CPU: three rolls, holding its most common rank (or chasing a straight)
      let dice = [0, 0, 0, 0, 0].map(rollDie);
      for (let r = 0; r < 2; r++) {
        const c = counts(dice);
        const mode = c.indexOf(Math.max(...c));
        const straightChase = new Set(dice).size >= 4 && c[mode] === 1;
        dice = dice.map((d) => (straightChase ? (d >= 1 ? d : rollDie()) : d === mode ? d : rollDie()));
      }
      cur.cpuDice = dice; cur.rolls++;
      const open = CATS.filter((c) => cur.cpu[c.key] === undefined);
      const bestCat = [...open].sort((a, b) => (b.test(dice) ? b.points : 0) - (a.test(dice) ? a.points : 0))[0];
      const cpuPts = bestCat.test(dice) ? bestCat.points : 0;
      cur.cpu[bestCat.key] = cpuPts;
      const cpuHand = dice.map((d) => FACES[d]).join(' ');
      if (cur.round >= CATS.length) {
        cur.phase = 'over';
        const mt = total(cur.mine), ct = total(cur.cpu);
        submit(mt);
        cur.msg = mt > ct ? `🏆 You win ${mt}–${ct}! Poker dice champion!` : mt < ct ? `CPU wins ${ct}–${mt} (last hand ${cpuHand}). So close!` : `🤝 Drawn ${mt}–${ct}!`;
        if (mt > ct) sfx.win(); else sfx.over();
      } else {
        cur.round++;
        cur.dice = [-1, -1, -1, -1, -1]; cur.held = [false, false, false, false, false];
        cur.rollsLeft = 3; cur.phase = 'roll';
        cur.msg = `CPU rolled ${cpuHand} (${handName(dice)}) for ${cpuPts} in ${bestCat.name}. Round ${cur.round}/${CATS.length} — your roll!`;
      }
      sync();
    }, 950);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ') { e.preventDefault(); roll(); }
    else if (/^[1-5]$/.test(e.key)) {
      const cur = ref.current; const i = Number(e.key) - 1;
      if (cur.phase === 'roll' && cur.dice[i] >= 0 && cur.rollsLeft > 0) { cur.held[i] = !cur.held[i]; sfx.click(); sync(); }
    }
  }, []); // eslint-disable-line

  const dieCls = (held: boolean) =>
    `grid h-20 w-14 shrink-0 place-items-center rounded-2xl border-2 bg-white shadow dark:bg-neutral-900 sm:h-24 sm:w-[4.5rem] ${held ? 'border-violet-500 ring-2 ring-violet-400 -translate-y-1' : 'border-neutral-300 dark:border-neutral-700'}`;
  return (
    <div data-testid="poker-dice-board" data-phase={s.phase} data-round={s.round} data-rolls={s.rolls} data-score={total(s.mine)} data-cpu={total(s.cpu)} data-filled={Object.keys(s.mine).length} data-hand={handName(s.dice)}>
      <Hud items={[['You', total(s.mine)], ['CPU', total(s.cpu)], ['Round', `${s.round}/${CATS.length}`], ['Hand', handName(s.dice)], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'roll'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'roll') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="flex flex-wrap justify-center gap-2" aria-label="Poker dice">
        {s.dice.map((d, i) => (
          <button key={i} type="button" aria-label={`Die ${d >= 0 ? FACES[d] : 'not rolled'}${s.held[i] ? ' held' : ''} (key ${i + 1})`}
            disabled={s.phase !== 'roll' || d < 0 || s.rollsLeft === 0}
            onClick={() => { ref.current.held[i] = !ref.current.held[i]; sfx.click(); sync(); }}
            className={dieCls(s.held[i])}>
            {d >= 0 ? (
              <span className={`leading-none ${SUITS[i] === '♥' || SUITS[i] === '♦' ? 'text-red-600' : 'text-neutral-900 dark:text-white'}`}>
                <span className="block text-3xl font-black sm:text-4xl">{FACES[d]}</span>
                <span className="block text-xl">{SUITS[i]}</span>
                {s.held[i] && <span className="mt-0.5 block text-[10px] font-black tracking-wide text-violet-600">HELD</span>}
              </span>
            ) : <span className="text-4xl" aria-hidden>🎲</span>}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'roll' && <button type="button" className="btn-primary !px-8 !py-3" disabled={s.rollsLeft <= 0} onClick={roll}>🎲 Roll ({s.rollsLeft} left)</button>}
        {s.phase === 'cpu' && <span className="text-sm font-bold opacity-70">CPU rolling…</span>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Play again ▶</button>}
        {s.cpuDice[0] >= 0 && (
          <span className="flex items-center gap-1 text-sm opacity-80" aria-label="CPU last hand">
            CPU last:
            {s.cpuDice.map((d, i) => (
              <span key={i} className={`grid h-8 w-7 place-items-center rounded-md border border-neutral-300 bg-white text-sm font-black dark:border-neutral-700 dark:bg-neutral-900 ${SUITS[i] === '♥' || SUITS[i] === '♦' ? 'text-red-600' : ''}`}>{FACES[d]}</span>
            ))}
          </span>
        )}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {CATS.map((cat) => {
          const used = s.mine[cat.key] !== undefined;
          const preview = s.rollsLeft < 3 && s.dice[0] >= 0 ? (cat.test(s.dice) ? cat.points : 0) : null;
          return (
            <button key={cat.key} type="button" disabled={used || s.phase !== 'roll' || s.rollsLeft === 3} onClick={() => pick(cat.key)}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-sm ${used ? 'border-neutral-200 opacity-60 dark:border-neutral-800' : preview ? 'border-emerald-400 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40' : 'border-violet-300 hover:bg-violet-50 dark:border-violet-800 dark:hover:bg-violet-950/40'}`}>
              <span className="font-bold">{cat.name} <span className="font-medium opacity-60">· {cat.points} pts</span></span>
              <span>{used ? <b>{s.mine[cat.key]}</b> : preview !== null ? <span className={`font-black ${preview ? 'text-emerald-600' : 'opacity-40'}`}>+{preview}</span> : ''}
                <span className="ml-2 text-xs opacity-50">CPU {s.cpu[cat.key] ?? '—'}</span></span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">7 rounds · 3 rolls each, hold dice between rolls · Pair 15 · Two Pair 25 · Three 35 · Straight 45 · Full House 55 · Four 75 · Five 100 · Space rolls, keys 1–5 hold</p>
    </div>
  );
}
