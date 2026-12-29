import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Svoi Koziri ("own trumps"): Russian beating game, 36 cards, four
// players each with a DIFFERENT personal trump suit. All sixes are
// passed to their suit owner before play. Beat the pile top with a
// higher same-suit card or your own trump, then play another card.
// Refuse/cannot: pick up top 3 (5 if top is your trump, whole pile
// if it is your trump ace). Last holding cards is the fool.
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const NAMES = ['You', 'Masha', 'Ivan', 'Olga'];
interface Card { suit: number; rank: number } // rank 0..8
interface S {
  phase: 'play' | 'paused' | 'over'; prevPhase: string;
  hands: Card[][]; pile: Card[]; actor: number; mustBeat: boolean;
  plays: number; wins: number; msg: string; out: boolean[];
}
const sortHand = (h: Card[]) => h.sort((a, b) => a.suit - b.suit || a.rank - b.rank);
function fresh(wins = 0): S {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 0; r < 9; r++) deck.push({ suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((c, i) => hands[i % 4].push(c));
  // pass every six to the owner of its suit (player p owns trump suit p)
  for (let p = 0; p < 4; p++) {
    const sixes = hands[p].filter((c) => c.rank === 0 && c.suit !== p);
    hands[p] = hands[p].filter((c) => !(c.rank === 0 && c.suit !== p));
    sixes.forEach((c) => hands[c.suit].push(c));
  }
  hands.forEach(sortHand);
  return {
    phase: 'play', prevPhase: '', hands, pile: [], actor: 1, mustBeat: false,
    plays: 0, wins, out: [false, false, false, false],
    msg: `Your trump is ${SUITS[0]} — only your spades trump other suits! Masha (${SUITS[1]}) leads.`,
  };
}
const beats = (card: Card, top: Card, player: number) =>
  (card.suit === top.suit && card.rank > top.rank) || (card.suit === player && top.suit !== player);
export default function SvoiKoziri() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('svoi-koziri');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const advance = (cur: S) => {
    const alive = [0, 1, 2, 3].filter((p) => cur.hands[p].length > 0);
    if (alive.length <= 1) {
      cur.phase = 'over';
      if (alive.length === 0 || alive[0] !== 0) { cur.wins++; submit(cur.wins * 100); sfx.win(); cur.msg = `🏆 You shed every card — ${alive.length ? NAMES[alive[0]] + ' is the fool!' : 'a draw, nobody is the fool!'} Wins: ${cur.wins}.`; }
      else { sfx.over(); cur.msg = '💀 You are the fool, still holding cards. New deal!'; }
      sync(); return;
    }
    let next = cur.actor;
    do { next = (next + 1) % 4; } while (cur.hands[next].length === 0);
    cur.actor = next;
    cur.mustBeat = cur.pile.length > 0;
    sync();
  };
  const playCard = (p: number, idx: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.actor !== p) return;
    const card = cur.hands[p][idx];
    if (cur.mustBeat) {
      const top = cur.pile[cur.pile.length - 1];
      if (!beats(card, top, p)) { if (p === 0) { cur.msg = `${RANKS[card.rank]}${SUITS[card.suit]} does not beat ${RANKS[top.rank]}${SUITS[top.suit]} — higher same suit, or your trump ${SUITS[p]}.`; sync(); } return; }
    }
    cur.hands[p].splice(idx, 1);
    cur.pile.push(card); cur.plays++;
    sfx.click();
    if (cur.mustBeat) {
      // must now play a second card (any) unless hand is empty
      cur.mustBeat = false;
      cur.msg = `${NAMES[p]} beats it with ${RANKS[card.rank]}${SUITS[card.suit]}${cur.hands[p].length ? ' and must play another card.' : ' — and is out!'}`;
      if (cur.hands[p].length === 0) { advance(cur); return; }
      sync(); return;
    }
    cur.msg = `${NAMES[p]} plays ${RANKS[card.rank]}${SUITS[card.suit]}.`;
    advance(cur);
  };
  const pickup = (p: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.actor !== p || !cur.mustBeat || !cur.pile.length) return;
    const top = cur.pile[cur.pile.length - 1];
    const n = top.suit === p ? (top.rank === 8 ? cur.pile.length : 5) : 3;
    const taken = cur.pile.splice(Math.max(0, cur.pile.length - n));
    cur.hands[p].push(...taken); sortHand(cur.hands[p]);
    cur.msg = `${NAMES[p]} picks up ${taken.length} card${taken.length > 1 ? 's' : ''} from the pile.`;
    sfx.hit();
    advance(cur);
  };
  const cpuTurn = () => {
    const cur = sRef.current;
    const p = cur.actor;
    if (cur.phase !== 'play' || p === 0) return;
    const hand = cur.hands[p];
    if (!hand.length) { advance(cur); return; }
    if (cur.mustBeat) {
      const top = cur.pile[cur.pile.length - 1];
      const options = hand.map((c, i) => ({ c, i })).filter(({ c }) => beats(c, top, p))
        .sort((a, b) => (a.c.suit === p ? 10 : 0) + a.c.rank - ((b.c.suit === p ? 10 : 0) + b.c.rank));
      // refuse sometimes when pickup is small and beating costs a big trump
      if (!options.length || (options[0].c.suit === p && options[0].c.rank >= 7 && cur.pile.length <= 3 && Math.random() < 0.5)) { pickup(p); return; }
      playCard(p, options[0].i); return;
    }
    // free play: shed lowest non-trump, prefer next player's trump suit (hard to beat)
    const nextAlive = [1, 2, 3, 0].map((d) => (p + d) % 4).find((q) => cur.hands[q].length > 0) ?? 0;
    const scored = hand.map((c, i) => ({ c, i, score: c.rank + (c.suit === p ? 20 : 0) - (c.suit === nextAlive ? 6 : 0) })).sort((a, b) => a.score - b.score);
    playCard(p, scored[0].i);
  };
  useEffect(() => {
    if (s.phase !== 'play' || s.actor === 0) return;
    const t = setTimeout(cpuTurn, 720);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  const top = s.pile[s.pile.length - 1];
  const legal = (c: Card) => s.actor === 0 && s.phase === 'play' && (!s.mustBeat || (top && beats(c, top, 0)));
  return (
    <div data-testid="svoi-koziri-board" data-phase={s.phase} data-actor={s.actor} data-plays={s.plays} data-hand={s.hands[0].length} data-pile={s.pile.length}>
      <Hud items={[['Your trump', SUITS[0]], ['Pile', s.pile.length], ['Wins', s.wins], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase !== 'over') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { sRef.current = fresh(s.wins); sync(); }}><RotateCcw size={15} /> New deal</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium dark:bg-red-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-xl border-2 p-2 ${s.actor === p && s.phase === 'play' ? 'border-red-500 bg-red-50 dark:bg-red-950/40' : 'border-neutral-200 dark:border-neutral-800'} ${!s.hands[p].length ? 'opacity-40' : ''}`}>
            <div className="text-sm font-black">{NAMES[p]} · trump {SUITS[p]}</div>
            <div className="text-2xl">{s.hands[p].length ? '🂠'.repeat(Math.min(5, s.hands[p].length)) : '🏁 out'}</div>
            <div className="text-xs font-bold">{s.hands[p].length} cards</div>
          </div>
        ))}
      </div>
      <div className="my-3 flex items-center justify-center gap-3">
        <div className="grid h-24 w-16 place-items-center rounded-xl border-2 border-dashed border-neutral-300 text-xs opacity-60 dark:border-neutral-700">pile<br />{s.pile.length}</div>
        {top
          ? <div className={`grid h-24 w-16 place-items-center rounded-xl border-2 bg-white text-2xl font-black shadow dark:bg-neutral-900 ${top.suit === 1 || top.suit === 2 ? 'text-red-600' : ''}`}>{RANKS[top.rank]}{SUITS[top.suit]}</div>
          : <div className="grid h-24 w-16 place-items-center rounded-xl bg-neutral-100 text-xs dark:bg-neutral-800">empty</div>}
        {s.actor === 0 && s.mustBeat && s.phase === 'play' && (
          <button type="button" className="btn-secondary !px-5 !py-3" onClick={() => pickup(0)}>✋ Pick up {top && top.suit === 0 ? (top.rank === 8 ? 'all' : Math.min(5, s.pile.length)) : Math.min(3, s.pile.length)}</button>
        )}
      </div>
      <div aria-label="Your hand" className="flex flex-wrap justify-center gap-1.5">
        {s.hands[0].map((c, i) => (
          <button key={`${c.suit}-${c.rank}`} type="button" disabled={!legal(c)} onClick={() => playCard(0, i)}
            aria-label={`Play ${RANKS[c.rank]} of ${SUITS[c.suit]}`}
            className={`h-20 w-14 rounded-xl border-2 bg-white text-xl font-black shadow-sm transition dark:bg-neutral-900 ${c.suit === 1 || c.suit === 2 ? 'text-red-600' : ''} ${c.suit === 0 ? 'border-amber-400' : 'border-neutral-300 dark:border-neutral-700'} ${legal(c) ? 'hover:-translate-y-1.5' : 'opacity-45'}`}>
            {RANKS[c.rank]}{SUITS[c.suit]}
          </button>
        ))}
        {!s.hands[0].length && <p className="py-6 font-bold">🏁 You are out — watching the rest…</p>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Gold edge = your trump ♠. Beat the top, then play another card. Pickup: 3 cards (5 if top is your trump, whole pile for your trump ace). Sixes were passed to suit owners.</p>
    </div>
  );
}
