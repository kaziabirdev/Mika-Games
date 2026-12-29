import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Euchre: you + CPU partner vs two CPUs. 24-card deck (9–A), bowers are the
// top trumps, order-up bidding then a second suit-choice round, makers need
// 3+ tricks (march = 2, euchred = 2 to defenders), first team to 10.
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['9', '10', 'J', 'Q', 'K', 'A'];
interface Card { suit: number; rank: number } // rank index into RANKS
const sameColour = (a: number, b: number) => (a % 2) === (b % 2);
const effSuit = (c: Card, trump: number) => (c.rank === 2 && sameColour(c.suit, trump) ? trump : c.suit);
function strength(c: Card, trump: number, led: number): number {
  if (c.rank === 2 && c.suit === trump) return 100; // right bower
  if (c.rank === 2 && sameColour(c.suit, trump)) return 99; // left bower
  const order = [0, 1, 3, 4, 5]; // 9 10 Q K A
  const base = order.indexOf(c.rank);
  if (c.suit === trump) return 80 + base;
  if (c.suit === led) return 40 + base;
  return base;
}
const label = (c: Card) => `${RANKS[c.rank]}${SUITS[c.suit]}`;
const NAMES = ['You', 'West', 'Partner', 'East'];
type Phase = 'bid1' | 'bid2' | 'play' | 'trickEnd' | 'handOver' | 'matchOver';
interface G {
  hands: Card[][]; up: Card; dealer: number; turn: number; phase: Phase;
  trump: number; maker: number; leader: number; trick: { p: number; c: Card }[];
  tricks: [number, number]; scores: [number, number]; msg: string; played: number;
  bidTurns: number;
}
function deal(dealer: number, scores: [number, number]): G {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 0; r < 6; r++) deck.push({ suit: s, rank: r });
  deck.sort(() => Math.random() - 0.5);
  const hands = [0, 1, 2, 3].map((i) => deck.slice(i * 5, i * 5 + 5));
  const up = deck[20];
  return {
    hands, up, dealer, turn: (dealer + 1) % 4, phase: 'bid1', trump: -1, maker: -1,
    leader: (dealer + 1) % 4, trick: [], tricks: [0, 0], scores, played: 0, bidTurns: 0,
    msg: `Up-card ${label(up)}. ${NAMES[(dealer + 1) % 4]} to bid — order it up to make ${SUITS[up.suit]} trump.`,
  };
}
const handPower = (hand: Card[], trump: number) => hand.reduce((s, c) => s + Math.max(0, strength(c, trump, trump) - 78), 0);
function legalCards(g: G, p: number): Card[] {
  const hand = g.hands[p];
  if (!g.trick.length) return hand;
  const led = effSuit(g.trick[0].c, g.trump);
  const follow = hand.filter((c) => effSuit(c, g.trump) === led);
  return follow.length ? follow : hand;
}
function cpuCard(g: G, p: number): Card {
  const legal = legalCards(g, p);
  const led = g.trick.length ? effSuit(g.trick[0].c, g.trump) : -1;
  const sorted = [...legal].sort((a, b) => strength(a, g.trump, led) - strength(b, g.trump, led));
  if (!g.trick.length) {
    const aces = sorted.filter((c) => c.rank === 5 && effSuit(c, g.trump) !== g.trump);
    return aces[aces.length - 1] ?? sorted[sorted.length - 1];
  }
  const best = Math.max(...g.trick.map((t) => strength(t.c, g.trump, led)));
  const winner = g.trick.find((t) => strength(t.c, g.trump, led) === best)!;
  if (winner.p % 2 === p % 2) return sorted[0]; // partner winning: play low
  const winning = sorted.filter((c) => strength(c, g.trump, led) > best);
  return winning[0] ?? sorted[0];
}

export default function Euchre() {
  const [g, setG] = useState<G>(() => deal(3, [0, 0]));
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('euchre');
  const gRef = useRef(g); gRef.current = g;
  const pausedRef = useRef(paused); pausedRef.current = paused;

  const startPlay = (ng: G, trump: number, maker: number) => {
    ng.trump = trump; ng.maker = maker; ng.phase = 'play';
    ng.leader = (ng.dealer + 1) % 4; ng.turn = ng.leader;
    ng.msg = `${NAMES[maker]} made ${SUITS[trump]} trump. ${NAMES[ng.leader]} leads.`;
    setG({ ...ng });
  };
  const bidPass = (ng: G) => {
    ng.bidTurns++;
    if (ng.phase === 'bid1' && ng.bidTurns >= 4) {
      ng.phase = 'bid2'; ng.bidTurns = 0; ng.turn = (ng.dealer + 1) % 4;
      ng.msg = `Everyone passed ${SUITS[ng.up.suit]}. Name another suit as trump, or pass.`;
    } else if (ng.phase === 'bid2' && ng.bidTurns >= 4) {
      const redeal = deal((ng.dealer + 1) % 4, ng.scores);
      redeal.msg = 'Everyone passed twice — redeal! ' + redeal.msg;
      setG(redeal); return;
    } else {
      ng.turn = (ng.turn + 1) % 4;
      ng.msg = `${NAMES[ng.turn]} to bid${ng.phase === 'bid1' ? ` on ${label(ng.up)}` : ''}.`;
    }
    setG({ ...ng });
  };
  const orderUp = (ng: G, p: number) => {
    // dealer picks up the up-card and discards their weakest
    const hand = [...ng.hands[ng.dealer], ng.up];
    hand.sort((a, b) => strength(a, ng.up.suit, ng.up.suit) - strength(b, ng.up.suit, ng.up.suit));
    hand.shift();
    ng.hands[ng.dealer] = hand;
    startPlay(ng, ng.up.suit, p);
  };
  const playCard = (ng: G, p: number, card: Card) => {
    ng.hands[p] = ng.hands[p].filter((c) => c !== card);
    ng.trick = [...ng.trick, { p, c: card }];
    ng.played++;
    if (ng.trick.length === 4) {
      const led = effSuit(ng.trick[0].c, ng.trump);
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
    const makerTeam = ng.maker % 2;
    const makerTricks = ng.tricks[makerTeam];
    let pts: [number, number] = [0, 0];
    if (makerTricks === 5) pts[makerTeam] = 2;
    else if (makerTricks >= 3) pts[makerTeam] = 1;
    else pts[1 - makerTeam] = 2;
    ng.scores = [ng.scores[0] + pts[0], ng.scores[1] + pts[1]];
    const over = ng.scores[0] >= 10 || ng.scores[1] >= 10;
    ng.phase = over ? 'matchOver' : 'handOver';
    ng.msg = makerTricks >= 3
      ? `${makerTricks === 5 ? 'March!' : 'Makers make it.'} ${makerTeam === 0 ? 'Your team' : 'CPU team'} +${pts[makerTeam]}. Score ${ng.scores[0]}–${ng.scores[1]}.`
      : `Euchred! Defenders +2. Score ${ng.scores[0]}–${ng.scores[1]}.`;
    if (over) { if (ng.scores[0] > ng.scores[1]) { submit(500 + ng.scores[0] * 50); sfx.win(); } else sfx.over(); }
    setG({ ...ng });
  };

  useEffect(() => {
    const t = setInterval(() => {
      const cur = gRef.current;
      if (pausedRef.current) return;
      if (cur.phase === 'trickEnd') {
        const ng = { ...cur, hands: cur.hands.map((h) => [...h]), trick: [...cur.trick], tricks: [...cur.tricks] as [number, number] };
        ng.trick = [];
        if (ng.hands.every((h) => h.length === 0)) finishHand(ng);
        else { ng.phase = 'play'; ng.turn = ng.leader; ng.msg = `${NAMES[ng.leader]} leads.`; setG(ng); }
        return;
      }
      if ((cur.phase === 'bid1' || cur.phase === 'bid2') && cur.turn !== 0) {
        const ng = { ...cur, hands: cur.hands.map((h) => [...h]) };
        if (cur.phase === 'bid1') {
          if (handPower(ng.hands[cur.turn], ng.up.suit) >= 14) orderUp(ng, cur.turn); else bidPass(ng);
        } else {
          const suits = [0, 1, 2, 3].filter((s) => s !== ng.up.suit);
          const bestSuit = suits.sort((a, b) => handPower(ng.hands[cur.turn], b) - handPower(ng.hands[cur.turn], a))[0];
          if (handPower(ng.hands[cur.turn], bestSuit) >= 16) startPlay(ng, bestSuit, cur.turn); else bidPass(ng);
        }
        return;
      }
      if (cur.phase === 'play' && cur.turn !== 0) {
        const ng = { ...cur, hands: cur.hands.map((h) => [...h]), trick: [...cur.trick], tricks: [...cur.tricks] as [number, number] };
        playCard(ng, cur.turn, cpuCard(ng, cur.turn));
      }
    }, 750);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clone = (): G => ({ ...g, hands: g.hands.map((h) => [...h]), trick: [...g.trick], tricks: [...g.tricks] as [number, number], scores: [...g.scores] as [number, number] });
  const legal = g.phase === 'play' && g.turn === 0 ? legalCards(g, 0) : [];
  const red = (s: number) => s === 1 || s === 2;
  return (
    <div data-testid="euchre-board" data-phase={g.phase} data-turn={g.turn} data-tricks={g.tricks[0] + g.tricks[1]} data-score={g.scores[0]} data-played={g.played}>
      <Hud items={[['You + Partner', g.scores[0]], ['West + East', g.scores[1]], ['Trump', g.trump >= 0 ? SUITS[g.trump] : '—'], ['Tricks', `${g.tricks[0]}–${g.tricks[1]}`], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { setG(deal(3, [0, 0])); setPaused(false); }}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{paused ? 'Paused.' : g.msg}</p>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-xl border p-2 ${g.turn === p && (g.phase === 'play' || g.phase.startsWith('bid')) ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <div className="font-bold">{NAMES[p]}{g.dealer === p ? ' 🎩' : ''}{g.maker === p ? ' ⭐' : ''}</div>
            <div aria-label={`${NAMES[p]} cards`}>{'🂠'.repeat(g.hands[p].length)}</div>
            <div className="min-h-6 text-lg font-black">{g.trick.find((t) => t.p === p) ? <span className={red(g.trick.find((t) => t.p === p)!.c.suit) ? 'text-red-600' : ''}>{label(g.trick.find((t) => t.p === p)!.c)}</span> : ''}</div>
          </div>
        ))}
      </div>
      {(g.phase === 'bid1' || g.phase === 'bid2') && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="font-bold">Up-card: <span className={red(g.up.suit) ? 'text-red-600' : ''}>{label(g.up)}</span></span>
          {g.turn === 0 && g.phase === 'bid1' && <>
            <button type="button" className="btn-primary" onClick={() => orderUp(clone(), 0)}>Order up {SUITS[g.up.suit]}</button>
            <button type="button" className="btn-secondary" onClick={() => bidPass(clone())}>Pass</button>
          </>}
          {g.turn === 0 && g.phase === 'bid2' && <>
            {[0, 1, 2, 3].filter((s) => s !== g.up.suit).map((s) => (
              <button key={s} type="button" className="btn-primary" onClick={() => startPlay(clone(), s, 0)}>Make {SUITS[s]} trump</button>
            ))}
            <button type="button" className="btn-secondary" onClick={() => bidPass(clone())}>Pass</button>
          </>}
        </div>
      )}
      {g.phase === 'handOver' && <button type="button" className="btn-primary mb-3" onClick={() => setG(deal((g.dealer + 1) % 4, g.scores))}>Next hand</button>}
      {g.phase === 'matchOver' && <button type="button" className="btn-primary mb-3" onClick={() => setG(deal(3, [0, 0]))}>Play again</button>}
      <div className="flex flex-wrap gap-2" aria-label="Your hand">
        {g.hands[0].map((c, i) => {
          const can = legal.includes(c);
          return (
            <button key={i} type="button" aria-label={`Card ${label(c)}`} disabled={!can || paused}
              onClick={() => playCard(clone(), 0, c)}
              className={`h-24 w-16 rounded-xl border-2 bg-white text-xl font-black shadow transition dark:bg-neutral-100 ${red(c.suit) ? 'text-red-600' : 'text-neutral-900'} ${can ? 'border-emerald-400 hover:-translate-y-1' : 'border-neutral-300 opacity-80'}`}>
              {label(c)}
              {g.trump >= 0 && effSuit(c, g.trump) === g.trump && <span className="block text-[10px] font-bold text-violet-600">TRUMP</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs opacity-60">Jack of trump (right bower) and Jack of the same colour (left bower) are the top two trumps. Follow suit if you can. First team to 10.</p>
    </div>
  );
}
