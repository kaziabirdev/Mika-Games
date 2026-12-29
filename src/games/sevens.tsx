import { useEffect, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Sevens (Fan Tan / Parliament / card dominoes): 52 cards dealt to you +
// 3 CPUs. The 7♦ holder leads it; each suit row then builds outwards
// from its 7, down to Ace and up to King. If you can play you MUST play;
// pass only when nothing fits, and each pass costs a chip into the pool.
// First to shed every card wins the pool plus a chip per card left in
// each rival hand. Rounds accumulate chips.
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
interface Card { suit: number; rank: number } // rank 0=A .. 12=K, 6=7
const NAMES = ['You', 'CPU Ana', 'CPU Ben', 'CPU Cleo'];
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over';
  hands: Card[][]; low: number[]; high: number[]; // per suit, -1 = unopened
  turn: number; pool: number; chips: number[]; plays: number; passes: number;
  round: number; winner: number; msg: string; lastPlay: string;
}
const shuffle = <T,>(a: T[]) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function deal(chips: number[], round: number): S {
  const deck = shuffle(Array.from({ length: 52 }, (_, i) => ({ suit: Math.floor(i / 13), rank: i % 13 })));
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((c, i) => hands[i % 4].push(c));
  hands.forEach((h) => h.sort((a, b) => a.suit - b.suit || a.rank - b.rank));
  const leader = hands.findIndex((h) => h.some((c) => c.suit === 2 && c.rank === 6));
  return {
    phase: 'play', hands, low: [-1, -1, -1, -1], high: [-1, -1, -1, -1],
    turn: leader, pool: 4, chips: chips.map((c) => c - 1), plays: 0, passes: 0,
    round, winner: -1, lastPlay: '',
    msg: leader === 0 ? '🃏 You hold the 7♦ — lead it to open the layout!' : `🃏 ${NAMES[leader]} holds the 7♦ and leads. Build each suit out from its 7!`,
  };
}
const playable = (s: S, c: Card) => {
  if (s.low.every((v) => v === -1)) return c.suit === 2 && c.rank === 6; // 7♦ must lead
  return c.rank === 6 ? s.low[c.suit] === -1
    : s.low[c.suit] !== -1 && (c.rank === s.low[c.suit] - 1 || c.rank === s.high[c.suit] + 1);
};
const legalOf = (s: S, p: number) => s.hands[p].filter((c) => playable(s, c));

export default function Sevens() {
  const sRef = useRef<S>({ ...deal([100, 100, 100, 100], 1), phase: 'ready' });
  const [, setTick] = useState(0);
  const [hintOn, setHintOn] = useState(false);
  const { best, submit } = useHighScore('sevens');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = deal([100, 100, 100, 100], 1); setHintOn(false); sync(); };
  const nextRound = () => { sRef.current = deal(s.chips, s.round + 1); setHintOn(false); sync(); };

  const applyPlay = (cur: S, p: number, card: Card) => {
    cur.hands[p] = cur.hands[p].filter((c) => c !== card);
    if (card.rank === 6) { cur.low[card.suit] = 6; cur.high[card.suit] = 6; }
    else if (card.rank < cur.low[card.suit]) cur.low[card.suit] = card.rank;
    else cur.high[card.suit] = card.rank;
    cur.plays++;
    cur.lastPlay = `${NAMES[p]} played ${RANKS[card.rank]}${SUITS[card.suit]}`;
    if (cur.hands[p].length === 0) {
      cur.winner = p; cur.phase = 'over';
      let gain = cur.pool;
      cur.hands.forEach((h, i) => { if (i !== p) { gain += h.length; cur.chips[i] -= h.length; } });
      cur.chips[p] += gain; cur.pool = 0;
      cur.msg = p === 0
        ? `🏆 You shed every card and win ${gain} chips! Round ${cur.round} done — chips ${cur.chips[0]}.`
        : `${NAMES[p]} goes out and wins ${gain} chips. You had ${cur.hands[0].length} cards left.`;
      if (p === 0) { submit(cur.chips[0]); sfx.win(); } else sfx.over();
      return;
    }
    cur.turn = (p + 1) % 4;
    cur.msg = `${cur.lastPlay}. ${cur.turn === 0 ? 'Your turn — play a highlighted card.' : `${NAMES[cur.turn]} to play…`}`;
    sfx.click();
  };
  const applyPass = (cur: S, p: number) => {
    cur.chips[p]--; cur.pool++; cur.passes++;
    cur.lastPlay = `${NAMES[p]} passed (−1 chip)`;
    cur.turn = (p + 1) % 4;
    cur.msg = `${cur.lastPlay}. Pool ${cur.pool}. ${cur.turn === 0 ? 'Your turn.' : `${NAMES[cur.turn]} to play…`}`;
    sfx.hit();
  };
  // CPU: prefer extending a suit where it holds the next card too (keeps
  // its run flowing); hold a 7 a little if it also holds both neighbours.
  const cpuChoose = (cur: S, p: number): Card | null => {
    const legal = legalOf(cur, p);
    if (!legal.length) return null;
    const hand = cur.hands[p];
    const scored = legal.map((c) => {
      let v = Math.random() * 2;
      if (c.rank === 6) {
        v += 3;
        if (hand.some((h) => h.suit === c.suit && h.rank === 5)) v += 2;
        if (hand.some((h) => h.suit === c.suit && h.rank === 7)) v += 2;
      } else {
        const next = c.rank < 6 ? c.rank - 1 : c.rank + 1;
        if (hand.some((h) => h.suit === c.suit && h.rank === next)) v += 4;
        if (c.rank === 0 || c.rank === 12) v += 1;
      }
      // shed from the suit we hold most of
      v += hand.filter((h) => h.suit === c.suit).length * 0.3;
      return { c, v };
    }).sort((a, b) => b.v - a.v);
    return scored[0].c;
  };
  useEffect(() => {
    if (s.phase !== 'play' || s.turn === 0) return;
    const t = setTimeout(() => {
      const cur = sRef.current;
      if (cur.phase !== 'play' || cur.turn === 0) return;
      const card = cpuChoose(cur, cur.turn);
      if (card) applyPlay(cur, cur.turn, card); else applyPass(cur, cur.turn);
      sync();
    }, 620);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  const myLegal = s.phase === 'play' && s.turn === 0 ? legalOf(s, 0) : [];
  const clickCard = (c: Card) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.turn !== 0) return;
    if (!playable(cur, c)) { cur.msg = `🚫 ${RANKS[c.rank]}${SUITS[c.suit]} does not fit yet — rows build out from each 7.`; sync(); return; }
    setHintOn(false);
    applyPlay(cur, 0, c);
    sync();
  };
  const pass = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.turn !== 0) return;
    if (legalOf(cur, 0).length) { cur.msg = '🚫 You have a playable card — in Sevens you must play if you can!'; sync(); return; }
    applyPass(cur, 0);
    sync();
  };
  useKeys((e) => {
    if (e.key === 'p' || e.key === 'P') pass();
    else if (e.key === 'h' || e.key === 'H') setHintOn((v) => !v);
  }, [s.phase, s.turn, s.plays]);
  const red = (suit: number) => suit === 1 || suit === 2;
  return (
    <div data-testid="sevens-board" data-phase={s.phase} data-plays={s.plays} data-passes={s.passes}
      data-turn={s.turn} data-you={s.hands[0].length} data-chips={s.chips[0]} data-winner={s.winner}>
      <Hud items={[['Chips', s.chips[0]], ['Best', best], ['Round', s.round], ['Pool', s.pool], ['Your cards', s.hands[0].length]]}>
        {s.phase === 'ready'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'over'
            ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); nextRound(); }}><Play size={15} /> Next round</button>
            : s.phase === 'paused'
              ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
              : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.phase === 'ready' ? '🃏 Sevens (Fan Tan): build each suit out from its 7. Press Start!' : s.msg}
      </p>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-xl px-2 py-2 ${s.turn === p && s.phase === 'play' ? 'bg-violet-200 font-bold dark:bg-violet-800' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            {NAMES[p]} · {s.hands[p].length} cards · {s.chips[p]} chips
          </div>
        ))}
      </div>
      <div className="mb-4 space-y-1.5 rounded-2xl bg-emerald-800 p-3 shadow-inner" aria-label="Layout">
        {SUITS.map((sym, suit) => (
          <div key={sym} className="flex items-center gap-1">
            <span className={`w-6 text-center text-lg font-black ${red(suit) ? 'text-red-300' : 'text-white'}`}>{sym}</span>
            <div className="grid flex-1 grid-cols-[repeat(13,minmax(0,1fr))] gap-1">
              {RANKS.map((r, rank) => {
                const down = s.low[suit] !== -1 && rank >= s.low[suit] && rank <= s.high[suit];
                const next = s.low[suit] !== -1 && (rank === s.low[suit] - 1 || rank === s.high[suit] + 1);
                return (
                  <span key={r} className={`grid aspect-[3/4] place-items-center rounded text-[clamp(8px,2.4vw,14px)] font-bold ${down ? `bg-white shadow ${red(suit) ? 'text-red-600' : 'text-neutral-900'}` : next ? 'border-2 border-dashed border-amber-300 text-amber-200' : 'bg-emerald-900/60 text-emerald-200/40'}`}>
                    {down || next ? r : '·'}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">Your hand:</span>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setHintOn((v) => !v)}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={pass} disabled={s.phase !== 'play' || s.turn !== 0}>Pass (−1 chip)</button>
        {s.phase === 'play' && s.turn === 0 && <span className="text-sm opacity-70">{myLegal.length ? `${myLegal.length} playable` : 'Nothing fits — you must pass'}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Your hand">
        {s.hands[0].map((c) => {
          const can = s.phase === 'play' && s.turn === 0 && playable(s, c);
          return (
            <button key={`${c.suit}-${c.rank}`} type="button" onClick={() => clickCard(c)}
              aria-label={`${RANKS[c.rank]} of ${['spades', 'hearts', 'diamonds', 'clubs'][c.suit]}${can ? ' playable' : ''}`}
              className={`grid h-16 w-11 place-items-center rounded-lg border-2 bg-white text-base font-black shadow transition ${red(c.suit) ? 'text-red-600' : 'text-neutral-900'} ${can ? 'border-amber-400 ring-2 ring-amber-300 hover:-translate-y-1' : 'border-neutral-300 opacity-80'} ${hintOn && can ? 'bg-amber-100' : ''}`}>
              {RANKS[c.rank]}{SUITS[c.suit]}
            </button>
          );
        })}
        {s.hands[0].length === 0 && <span className="text-sm opacity-70">No cards — you are out!</span>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">7♦ leads · rows build 7→A and 7→K · must play if you can · pass costs 1 chip · winner takes pool + 1 per rival card · H hint, P pass.</p>
    </div>
  );
}
