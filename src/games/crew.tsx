import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// The Crew (streamlined cooperative trick-taking): you + 3 CPU astronauts.
// Rockets are trump. Three TASK cards are marked ⭐ — the crew wins the
// mission only if the assigned astronaut wins the trick containing each
// task card. Follow suit if you can; highest trump (else highest led suit)
// wins the trick and leads next. 10 tricks per mission, missions get harder.
const SUITS = ['🚀', '🪐', '☄️', '🌙'];
const NAMES = ['You', 'Mia', 'Leo', 'Zoe'];
interface Card { suit: number; rank: number } // rank 1..9, suit 0 = trump rockets
interface Task { card: Card; owner: number; done: boolean; failed: boolean }
interface S {
  phase: 'play' | 'paused' | 'over' | 'won'; hands: Card[][]; trick: (Card | null)[];
  leader: number; turn: number; tasks: Task[]; tricks: number; mission: number;
  score: number; msg: string; busy: boolean;
}
const same = (a: Card, b: Card) => a.suit === b.suit && a.rank === b.rank;
const label = (c: Card) => `${SUITS[c.suit]}${c.rank}`;
function deal(mission: number): S {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 9; r++) deck.push({ suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands = [0, 1, 2, 3].map((p) => deck.slice(p * 9, p * 9 + 9).sort((a, b) => a.suit - b.suit || a.rank - b.rank));
  // task cards: pick non-trump cards held by different players where possible
  const tasks: Task[] = [];
  const want = Math.min(2 + mission, 5);
  const pool = deck.filter((c) => c.suit !== 0 && c.rank >= 6).sort(() => Math.random() - 0.5);
  for (const c of pool) {
    if (tasks.length >= want) break;
    const owner = hands.findIndex((h) => h.some((x) => same(x, c)));
    if (tasks.some((t) => t.owner === owner) && Math.random() < 0.7) continue;
    tasks.push({ card: c, owner, done: false, failed: false });
  }
  const leader = hands.findIndex((h) => h.some((c) => c.suit === 0 && c.rank === 9));
  return { phase: 'play', hands, trick: [null, null, null, null], leader: Math.max(0, leader),
    turn: Math.max(0, leader), tasks, tricks: 0, mission, score: 0, busy: false,
    msg: `🚀 Mission ${mission}: ${tasks.map((t) => `${NAMES[t.owner]} must win ${label(t.card)}`).join(' · ')}. Rockets 🚀 are trump!` };
}
function trickWinner(trick: (Card | null)[], leader: number): number {
  let best = leader;
  for (let k = 1; k < 4; k++) {
    const p = (leader + k) % 4; const c = trick[p]; const b = trick[best];
    if (!c || !b) continue;
    if (c.suit === 0 && b.suit !== 0) best = p;
    else if (c.suit === b.suit && c.rank > b.rank) best = p;
  }
  return best;
}
function legal(hand: Card[], trick: (Card | null)[], leader: number): Card[] {
  const led = trick[leader];
  if (!led) return hand;
  const follow = hand.filter((c) => c.suit === led.suit);
  return follow.length ? follow : hand;
}
function cpuPick(s: S, p: number): Card {
  const options = legal(s.hands[p], s.trick, s.leader);
  const myTask = s.tasks.find((t) => t.owner === p && !t.done && !t.failed);
  const taskInTrick = s.tasks.some((t) => !t.done && s.trick.some((c) => c && same(c, t.card)));
  const sorted = [...options].sort((a, b) => (a.suit === 0 ? 20 : 0) + a.rank - ((b.suit === 0 ? 20 : 0) + b.rank));
  // If my task card is in my hand and I can win with it now, play it.
  if (myTask && options.some((c) => same(c, myTask.card))) {
    const trial = [...s.trick]; trial[p] = myTask.card;
    const played = trial.filter(Boolean).length;
    if (played === 4 || myTask.card.rank >= 7) return myTask.card;
  }
  // Help: if a task card is in the trick, its owner should win — duck under.
  if (taskInTrick) {
    const duck = sorted.filter((c) => { const trial = [...s.trick]; trial[p] = c; return trickWinner(trial, s.leader) !== p; });
    return (duck.length ? duck : sorted)[0];
  }
  // Lead a suit where a teammate holds a task so they can take it.
  if (!s.trick[s.leader]) {
    const help = sorted.find((c) => s.tasks.some((t) => !t.done && t.owner !== p && t.card.suit === c.suit && c.rank < t.card.rank));
    if (help) return help;
  }
  // Avoid winning tricks containing someone else's task card.
  const safe = sorted.filter((c) => !s.tasks.some((t) => !t.done && same(c, t.card) && t.owner !== p));
  return (safe.length ? safe : sorted)[0];
}

export default function Crew() {
  const ref = useRef<S>(deal(1));
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('crew'); const s = ref.current;

  const playCard = (p: number, card: Card) => {
    const cur = ref.current;
    cur.hands[p] = cur.hands[p].filter((c) => !same(c, card));
    cur.trick[p] = card; sfx.click();
    if (cur.trick.every(Boolean)) {
      cur.busy = true; sync();
      setTimeout(() => resolveTrick(), 900);
    } else {
      cur.turn = (p + 1) % 4; sync();
    }
  };
  const resolveTrick = () => {
    const cur = ref.current;
    const winner = trickWinner(cur.trick, cur.leader);
    cur.tricks++;
    let note = `${NAMES[winner]} wins trick ${cur.tricks}.`;
    for (const t of cur.tasks) {
      if (!t.done && !t.failed && cur.trick.some((c) => c && same(c, t.card))) {
        if (winner === t.owner) { t.done = true; cur.score += 200; note += ` ⭐ Task complete: ${NAMES[t.owner]} took ${label(t.card)}!`; sfx.score(); }
        else { t.failed = true; note += ` 💥 Task failed: ${label(t.card)} went to ${NAMES[winner]}, not ${NAMES[t.owner]}!`; sfx.hit(); }
      }
    }
    cur.trick = [null, null, null, null]; cur.leader = winner; cur.turn = winner; cur.busy = false;
    if (cur.tasks.some((t) => t.failed)) {
      cur.phase = 'over'; sfx.over();
      cur.msg = `${note} Mission ${cur.mission} failed — the crew drifts home. Score ${cur.score}.`;
      submit(cur.score);
    } else if (cur.tasks.every((t) => t.done)) {
      cur.score += 500 + cur.mission * 100;
      cur.phase = 'won'; sfx.win(); submit(cur.score);
      cur.msg = `${note} 🎉 Mission ${cur.mission} complete! All tasks done. Score ${cur.score}.`;
    } else if (cur.tricks >= 9) {
      cur.phase = 'over'; sfx.over(); submit(cur.score);
      cur.msg = `${note} Out of tricks with tasks unfinished. Mission failed. Score ${cur.score}.`;
    } else cur.msg = note;
    sync();
  };
  useEffect(() => {
    if (s.phase !== 'play' || s.busy || s.turn === 0) return;
    const t = setTimeout(() => { const cur = ref.current; if (cur.phase === 'play' && !cur.busy && cur.turn !== 0) playCard(cur.turn, cpuPick(cur, cur.turn)); }, 650);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  const myLegal = s.turn === 0 && s.phase === 'play' && !s.busy ? legal(s.hands[0], s.trick, s.leader) : [];
  useKeys((e) => {
    if (/^[1-9]$/.test(e.key)) { const c = myLegal[Number(e.key) - 1]; if (c) playCard(0, c); }
  }, [s.turn, s.phase, s.busy]); // eslint-disable-line

  return (
    <div data-testid="crew-board" data-phase={s.phase} data-turn={s.turn} data-tricks={s.tricks}
      data-tasks-done={s.tasks.filter((t) => t.done).length} data-tasks={s.tasks.length}
      data-score={s.score} data-mission={s.mission} data-hand={s.hands[0].length}>
      <Hud items={[['Mission', s.mission], ['Trick', `${s.tricks + 1}/9`], ['Tasks', `${s.tasks.filter((t) => t.done).length}/${s.tasks.length}`], ['Score', s.score], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = deal(1); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 flex flex-wrap gap-2">
        {s.tasks.map((t, i) => (
          <span key={i} className={`rounded-full px-3 py-1 text-sm font-bold ${t.done ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950' : t.failed ? 'bg-red-100 text-red-800 dark:bg-red-950' : 'bg-amber-100 text-amber-900 dark:bg-amber-950'}`}>
            ⭐ {NAMES[t.owner]} wins {label(t.card)} {t.done ? '✓' : t.failed ? '✗' : ''}
          </span>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-4 gap-2">
        {NAMES.map((name, p) => (
          <div key={name} className={`rounded-2xl border-2 p-3 text-center ${s.turn === p && s.phase === 'play' ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40' : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'}`}>
            <div className="text-sm font-black">{p === 0 ? '🧑‍🚀' : '👩‍🚀'} {name}</div>
            <div className="text-xs opacity-60">{s.hands[p].length} cards{s.leader === p ? ' · leads' : ''}</div>
            <div className="mt-1 text-3xl font-black">{s.trick[p] ? label(s.trick[p]!) : '·'}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2" aria-label="Your hand">
        {s.hands[0].map((c) => {
          const playable = myLegal.some((x) => same(x, c));
          const isTask = s.tasks.some((t) => !t.done && same(t.card, c));
          return (
            <button key={label(c)} type="button" aria-label={`Card ${label(c)}`} disabled={!playable}
              onClick={() => playCard(0, c)}
              className={`h-24 w-16 rounded-xl border-2 text-2xl font-black shadow ${playable ? 'border-indigo-400 bg-white hover:-translate-y-1 dark:bg-neutral-900' : 'border-neutral-200 bg-neutral-100 opacity-50 dark:border-neutral-800 dark:bg-neutral-800'}`}>
              {label(c)}{isTask && <span className="block text-sm">⭐</span>}
            </button>
          );
        })}
      </div>
      {(s.phase === 'won' || s.phase === 'over') && (
        <div className="mt-4 flex justify-center">
          <button type="button" className="btn-primary !px-8 !py-3"
            onClick={() => { const m = s.phase === 'won' ? s.mission + 1 : 1; const sc = s.phase === 'won' ? s.score : 0; ref.current = deal(m); ref.current.score = sc; sync(); }}>
            {s.phase === 'won' ? `Mission ${s.mission + 1} ▶` : 'Retry mission 1 ▶'}
          </button>
        </div>
      )}
      <p className="mt-3 text-center text-xs opacity-60">Follow suit if you can · 🚀 rockets are trump · highest trump or led suit wins · keys 1–9 play · (streamlined cooperative rules)</p>
    </div>
  );
}
