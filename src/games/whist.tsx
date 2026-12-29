import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Whist: you + CPU partner vs two CPUs. Full 52-card deck, 13 cards each,
// dealer's last card turned up for trump, eldest hand leads, follow suit,
// highest trump (or led suit) wins. One point per trick over six; first
// partnership to 5 points wins the rubber game.
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
interface Card { suit: number; rank: number }
const label = (c: Card) => `${RANKS[c.rank]}${SUITS[c.suit]}`;
const NAMES = ['You', 'West', 'Partner', 'East'];
type Phase = 'play' | 'trickEnd' | 'handOver' | 'matchOver';
interface G {
  hands: Card[][]; dealer: number; trump: number; turn: number; leader: number;
  trick: { p: number; c: Card }[]; tricks: [number, number]; scores: [number, number];
  phase: Phase; msg: string; played: number;
}
function deal(dealer: number, scores: [number, number]): G {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 0; r < 13; r++) deck.push({ suit: s, rank: r });
  deck.sort(() => Math.random() - 0.5);
  const hands = [0, 1, 2, 3].map((i) => deck.slice(i * 13, i * 13 + 13)
    .sort((a, b) => a.suit - b.suit || b.rank - a.rank));
  // dealer's last card is turned up: it fixes trump, then joins the hand
  const trump = hands[dealer][hands[dealer].length - 1].suit;
  const leader = (dealer + 1) % 4;
  return { hands, dealer, trump, turn: leader, leader, trick: [], tricks: [0, 0], scores,
    phase: 'play', played: 0,
    msg: `${NAMES[dealer]} dealt — trump is ${SUITS[trump]}. ${NAMES[leader]} leads.` };
}
function strength(c: Card, trump: number, led: number): number {
  if (c.suit === trump) return 100 + c.rank;
  if (c.suit === led) return 50 + c.rank;
  return c.rank;
}
function legalCards(g: G, p: number): Card[] {
  const hand = g.hands[p];
  if (!g.trick.length) return hand;
  const follow = hand.filter((c) => c.suit === g.trick[0].c.suit);
  return follow.length ? follow : hand;
}
function cpuCard(g: G, p: number): Card {
  const legal = legalCards(g, p);
  const led = g.trick.length ? g.trick[0].c.suit : -1;
  const sorted = [...legal].sort((a, b) => strength(a, g.trump, led) - strength(b, g.trump, led));
  if (!g.trick.length) {
    // lead a high non-trump if we have one, else low trump
    const plain = sorted.filter((c) => c.suit !== g.trump);
    if (plain.length && plain[plain.length - 1].rank >= 10) return plain[plain.length - 1];
    return sorted[0];
  }
  const best = Math.max(...g.trick.map((t) => strength(t.c, g.trump, led)));
  const winner = g.trick.find((t) => strength(t.c, g.trump, led) === best)!;
  const last = g.trick.length === 3;
  if (winner.p % 2 === p % 2) return sorted[0]; // partner winning: shed low
  const winning = sorted.filter((c) => strength(c, g.trump, led) > best);
  if (winning.length && (last || winning[0].suit !== g.trump || g.trick.length >= 2)) return winning[0];
  return sorted[0];
}

export default function Whist() {
  const [g, setG] = useState<G>(() => deal(3, [0, 0]));
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('whist');
  const gRef = useRef(g); gRef.current = g;
  const pausedRef = useRef(paused); pausedRef.current = paused;

  const playCard = (ng: G, p: number, card: Card) => {
    ng.hands[p] = ng.hands[p].filter((c) => c !== card);
    ng.trick = [...ng.trick, { p, c: card }];
    ng.played++;
    if (ng.trick.length === 4) {
      const led = ng.trick[0].c.suit;
      const win = ng.trick.reduce((a, b) => (strength(b.c, ng.trump, led) > strength(a.c, ng.trump, led) ? b : a));
      ng.tricks[win.p % 2]++;
      ng.leader = win.p; ng.phase = 'trickEnd';
      ng.msg = `${NAMES[win.p]} wins the trick with ${label(win.c)}. Tricks ${ng.tricks[0]}–${ng.tricks[1]}.`;
      sfx.score();
    } else {
      ng.turn = (p + 1) % 4;
      ng.msg = `${NAMES[p]} played ${label(card)}. ${NAMES[ng.turn]} to play.`;
      sfx.click();
    }
    setG({ ...ng });
  };
  const finishHand = (ng: G) => {
    const pts: [number, number] = [Math.max(0, ng.tricks[0] - 6), Math.max(0, ng.tricks[1] - 6)];
    ng.scores = [ng.scores[0] + pts[0], ng.scores[1] + pts[1]];
    const over = ng.scores[0] >= 5 || ng.scores[1] >= 5;
    ng.phase = over ? 'matchOver' : 'handOver';
    ng.msg = `Hand over: tricks ${ng.tricks[0]}–${ng.tricks[1]}. ${pts[0] ? `Your team +${pts[0]}.` : pts[1] ? `CPU team +${pts[1]}.` : 'Six-six, no score.'} Game ${ng.scores[0]}–${ng.scores[1]} (first to 5).`;
    if (over) { if (ng.scores[0] > ng.scores[1]) { submit(600 + ng.scores[0] * 100); sfx.win(); } else sfx.over(); }
    setG({ ...ng });
  };

  useEffect(() => {
    const t = setInterval(() => {
      const cur = gRef.current;
      if (pausedRef.current) return;
      if (cur.phase === 'trickEnd') {
        const ng: G = { ...cur, hands: cur.hands.map((h) => [...h]), trick: [...cur.trick], tricks: [...cur.tricks] as [number, number] };
        ng.trick = [];
        if (ng.hands.every((h) => h.length === 0)) finishHand(ng);
        else { ng.phase = 'play'; ng.turn = ng.leader; ng.msg = `${NAMES[ng.leader]} leads. Tricks ${ng.tricks[0]}–${ng.tricks[1]}.`; setG(ng); }
        return;
      }
      if (cur.phase === 'play' && cur.turn !== 0) {
        const ng: G = { ...cur, hands: cur.hands.map((h) => [...h]), trick: [...cur.trick], tricks: [...cur.tricks] as [number, number] };
        playCard(ng, cur.turn, cpuCard(ng, cur.turn));
      }
    }, 620);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const legal = g.phase === 'play' && g.turn === 0 ? legalCards(g, 0) : [];
  const red = (s: number) => s === 1 || s === 2;
  const clone = (): G => ({ ...g, hands: g.hands.map((h) => [...h]), trick: [...g.trick], tricks: [...g.tricks] as [number, number], scores: [...g.scores] as [number, number] });
  return (
    <div data-testid="whist-board" data-phase={g.phase} data-turn={g.turn} data-tricks={g.tricks[0] + g.tricks[1]} data-played={g.played} data-score={g.scores[0]}>
      <Hud items={[['You + Partner', g.scores[0]], ['West + East', g.scores[1]], ['Trump', SUITS[g.trump]], ['Tricks', `${g.tricks[0]}–${g.tricks[1]}`], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { setG(deal(3, [0, 0])); setPaused(false); }}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{paused ? 'Paused.' : g.msg}</p>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-xl border p-2 ${g.turn === p && g.phase === 'play' ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <div className="font-bold">{NAMES[p]}{g.dealer === p ? ' 🎩' : ''}</div>
            <div className="text-xs opacity-70">{g.hands[p].length} cards</div>
            <div className="min-h-7 text-xl font-black">{g.trick.find((t) => t.p === p) ? <span className={red(g.trick.find((t) => t.p === p)!.c.suit) ? 'text-red-600' : ''}>{label(g.trick.find((t) => t.p === p)!.c)}</span> : ''}</div>
          </div>
        ))}
      </div>
      {g.phase === 'handOver' && <button type="button" className="btn-primary mb-3" onClick={() => setG(deal((g.dealer + 1) % 4, g.scores))}>Next hand</button>}
      {g.phase === 'matchOver' && <button type="button" className="btn-primary mb-3" onClick={() => setG(deal(3, [0, 0]))}>Play again</button>}
      <div className="flex flex-wrap gap-1.5" aria-label="Your hand">
        {g.hands[0].map((c, i) => {
          const can = legal.includes(c);
          return (
            <button key={i} type="button" aria-label={`Card ${label(c)}`} disabled={!can || paused}
              onClick={() => playCard(clone(), 0, c)}
              className={`h-20 w-12 rounded-lg border-2 bg-white text-base font-black shadow transition dark:bg-neutral-100 sm:h-24 sm:w-14 sm:text-lg ${red(c.suit) ? 'text-red-600' : 'text-neutral-900'} ${can ? 'border-emerald-400 hover:-translate-y-1' : 'border-neutral-300 opacity-80'}`}>
              {label(c)}
              {c.suit === g.trump && <span className="block text-[9px] font-bold text-violet-600">TRUMP</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs opacity-60">Follow suit if you can; otherwise trump in or discard. Tricks over six score one point each — first partnership to 5 wins.</p>
    </div>
  );
}
