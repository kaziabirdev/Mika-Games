import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Spades vs CPU with a CPU partner (You+North vs West+East). Simplified scoring,
// labelled in-game: no Nil bids and no bag penalty. Make your team bid for
// 10 points per bid trick +1 per overtrick; get set and lose 10 per bid trick.
// First team to 300 wins. Spades are trump and must be broken before leading.
type Suit = 0 | 1 | 2 | 3; // ♣ ♦ ♠ ♥
interface Card { suit: Suit; rank: number }
const SUITS = ['♣', '♦', '♠', '♥'];
const NAMES = ['You', 'West', 'North (partner)', 'East'];
const id = (c: Card) => c.suit * 13 + (c.rank - 2);
const label = (c: Card) => `${c.rank === 14 ? 'A' : c.rank === 13 ? 'K' : c.rank === 12 ? 'Q' : c.rank === 11 ? 'J' : c.rank}${SUITS[c.suit]}`;
const sortHand = (h: Card[]) => [...h].sort((a, b) => a.suit - b.suit || a.rank - b.rank);
const teamOf = (p: number) => p % 2; // 0 = You+North, 1 = West+East

interface TrickPlay { player: number; card: Card }
interface State {
  hands: Card[][]; phase: 'bid' | 'play' | 'handEnd' | 'matchEnd';
  bids: (number | null)[]; bidTurn: number; dealer: number;
  trick: TrickPlay[]; leader: number; turn: number; spadesBroken: boolean;
  tricksWon: number[]; scores: number[]; handNo: number;
  message: string; lastTrick: TrickPlay[] | null;
}

function estimateBid(hand: Card[]): number {
  let est = 0;
  for (const c of hand) {
    if (c.suit === 2) est += c.rank === 14 ? 1 : c.rank === 13 ? 0.85 : c.rank === 12 ? 0.55 : c.rank >= 10 ? 0.3 : 0.12;
    else est += c.rank === 14 ? 0.95 : c.rank === 13 ? 0.6 : c.rank === 12 ? 0.3 : 0;
  }
  for (let s = 0; s < 3; s++) {
    const n = hand.filter((c) => c.suit === s).length;
    if (n === 0) est += Math.min(1.2, hand.filter((c) => c.suit === 2).length * 0.35);
    else if (n === 1) est += 0.35;
  }
  return Math.max(1, Math.min(9, Math.round(est)));
}

function deal(scores: number[], handNo: number, dealer: number): State {
  const deck: Card[] = [];
  for (let s = 0 as Suit; s < 4; s = (s + 1) as Suit) for (let r = 2; r <= 14; r++) deck.push({ suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands = [0, 1, 2, 3].map((p) => sortHand(deck.slice(p * 13, p * 13 + 13)));
  const first = (dealer + 1) % 4;
  return {
    hands, phase: 'bid', bids: [null, null, null, null], bidTurn: first, dealer,
    trick: [], leader: first, turn: first, spadesBroken: false,
    tricksWon: [0, 0, 0, 0], scores, handNo,
    message: `Hand ${handNo}: bidding — how many tricks will you take?`, lastTrick: null,
  };
}

function legalMoves(s: State, p: number): Card[] {
  const hand = s.hands[p];
  if (s.trick.length === 0) {
    if (!s.spadesBroken && hand.some((c) => c.suit !== 2)) return hand.filter((c) => c.suit !== 2);
    return hand;
  }
  const led = s.trick[0].card.suit;
  const follow = hand.filter((c) => c.suit === led);
  return follow.length ? follow : hand;
}

function trickWinner(trick: TrickPlay[]): number {
  const led = trick[0].card.suit;
  const spades = trick.filter((t) => t.card.suit === 2);
  const pool = spades.length ? spades : trick.filter((t) => t.card.suit === led);
  return pool.sort((a, b) => b.card.rank - a.card.rank)[0].player;
}

/** CPU play: win cheaply when partner is losing, duck when partner is winning, trump in when void. */
function cpuPick(s: State, p: number): Card {
  const legal = legalMoves(s, p);
  const byRank = [...legal].sort((a, b) => a.rank - b.rank);
  const teamBid = (s.bids[p] ?? 0) + (s.bids[(p + 2) % 4] ?? 0);
  const teamTricks = s.tricksWon[p] + s.tricksWon[(p + 2) % 4];
  const stillNeed = teamTricks < teamBid;
  if (s.trick.length === 0) {
    // Lead an ace if we have one, else low from a long suit.
    const ace = legal.find((c) => c.rank === 14 && c.suit !== 2);
    if (ace && stillNeed) return ace;
    const nonSpade = byRank.filter((c) => c.suit !== 2);
    return nonSpade[0] ?? byRank[0];
  }
  const partner = (p + 2) % 4;
  const currentWinner = trickWinner(s.trick);
  const partnerWinning = currentWinner === partner;
  const led = s.trick[0].card.suit;
  const follow = legal.filter((c) => c.suit === led);
  if (follow.length) {
    if (partnerWinning) return [...follow].sort((a, b) => a.rank - b.rank)[0]; // duck, save winners
    // Try to win as cheaply as possible.
    const winCard = s.trick.find((t) => t.player === currentWinner)!.card;
    if (winCard.suit === led) {
      const over = follow.filter((c) => c.rank > winCard.rank).sort((a, b) => a.rank - b.rank)[0];
      if (over && (stillNeed || s.trick.length === 3)) return over;
    }
    return [...follow].sort((a, b) => a.rank - b.rank)[0];
  }
  // Void in led suit.
  if (partnerWinning) {
    const dump = byRank.filter((c) => c.suit !== 2);
    return dump[0] ?? byRank[0]; // shed lowest non-trump
  }
  const spades = legal.filter((c) => c.suit === 2).sort((a, b) => a.rank - b.rank);
  const winCard = s.trick.find((t) => t.player === currentWinner)!.card;
  if (spades.length && stillNeed) {
    if (winCard.suit === 2) {
      const over = spades.find((c) => c.rank > winCard.rank);
      if (over) return over;
    } else return spades[0]; // trump in cheaply
  }
  const dump = byRank.filter((c) => c.suit !== 2);
  return dump[0] ?? byRank[0];
}

export default function Spades() {
  const [s, setS] = useState<State>(() => deal([0, 0], 1, 3));
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('spades-wins');
  const winsRef = useRef(best);
  const legal = useMemo(() => (s.phase === 'play' && s.turn === 0 ? new Set(legalMoves(s, 0).map(id)) : new Set<number>()), [s]);
  const suggested = useMemo(() => estimateBid(s.hands[0]), [s.hands]);

  const placeBid = useCallback((p: number, bid: number) => {
    setS((prev) => {
      if (prev.phase !== 'bid' || prev.bidTurn !== p) return prev;
      const bids = prev.bids.map((b, i) => (i === p ? bid : b));
      if (bids.every((b) => b !== null)) {
        const leader = (prev.dealer + 1) % 4;
        return { ...prev, bids, phase: 'play', leader, turn: leader, message: `Bids in — Your team ${(bids[0] ?? 0) + (bids[2] ?? 0)}, Rivals ${(bids[1] ?? 0) + (bids[3] ?? 0)}. ${leader === 0 ? 'You lead' : `${NAMES[leader]} leads`}.` };
      }
      const next = (p + 1) % 4;
      return { ...prev, bids, bidTurn: next, message: `${NAMES[p]} bids ${bid}. ${next === 0 ? 'Your bid?' : `${NAMES[next]} is thinking…`}` };
    });
  }, []);

  const playCard = useCallback((p: number, card: Card) => {
    setS((prev) => {
      if (prev.phase !== 'play' || prev.turn !== p) return prev;
      const hands = prev.hands.map((h, i) => (i === p ? h.filter((c) => id(c) !== id(card)) : h));
      const trick = [...prev.trick, { player: p, card }];
      const spadesBroken = prev.spadesBroken || card.suit === 2;
      if (trick.length < 4) return { ...prev, hands, trick, spadesBroken, turn: (p + 1) % 4, message: `${NAMES[p]} played ${label(card)}.` };
      const winner = trickWinner(trick);
      const tricksWon = prev.tricksWon.map((t, i) => (i === winner ? t + 1 : t));
      const handOver = hands.every((h) => h.length === 0);
      if (!handOver) return { ...prev, hands, trick: [], tricksWon, spadesBroken, leader: winner, turn: winner, lastTrick: trick, message: `${NAMES[winner]} takes the trick.` };
      // Score the hand (simplified: 10/bid + 1/overtrick, set = −10/bid).
      const delta = [0, 1].map((team) => {
        const bid = (prev.bids[team] ?? 0) + (prev.bids[team + 2] ?? 0);
        const took = tricksWon[team] + tricksWon[team + 2];
        return took >= bid ? bid * 10 + (took - bid) : -bid * 10;
      });
      const scores = prev.scores.map((x, i) => x + delta[i]);
      const matchOver = scores.some((x) => x >= 300) && scores[0] !== scores[1];
      if (matchOver && scores[0] > scores[1]) { winsRef.current += 1; submit(winsRef.current); sfx.win(); }
      else if (matchOver) sfx.over(); else sfx.score();
      const tookUs = tricksWon[0] + tricksWon[2], tookThem = tricksWon[1] + tricksWon[3];
      return {
        ...prev, hands, trick: [], tricksWon, spadesBroken, leader: winner, turn: winner, lastTrick: trick, scores,
        phase: matchOver ? 'matchEnd' : 'handEnd',
        message: `Hand over: your team took ${tookUs} (bid ${(prev.bids[0] ?? 0) + (prev.bids[2] ?? 0)}) ${delta[0] >= 0 ? '+' : ''}${delta[0]} · rivals took ${tookThem} ${delta[1] >= 0 ? '+' : ''}${delta[1]}.`,
      };
    });
  }, [submit]);

  useEffect(() => {
    if (paused) return;
    if (s.phase === 'bid' && s.bidTurn !== 0) {
      const t = setTimeout(() => placeBid(s.bidTurn, estimateBid(s.hands[s.bidTurn])), 600);
      return () => clearTimeout(t);
    }
    if (s.phase === 'play' && s.turn !== 0) {
      const t = setTimeout(() => playCard(s.turn, cpuPick(s, s.turn)), 650);
      return () => clearTimeout(t);
    }
  }, [s, paused, placeBid, playCard]);

  const cardBtn = (c: Card) => {
    const playable = s.phase === 'play' && legal.has(id(c));
    return (
      <button key={id(c)} type="button" data-card={label(c)} disabled={!playable || paused}
        aria-label={`Card ${label(c)}`}
        onClick={() => { if (playable) { sfx.click(); playCard(0, c); } }}
        className={`h-16 w-11 shrink-0 rounded-lg border-2 bg-white text-sm font-black shadow transition sm:h-[4.5rem] sm:w-12 ${playable && !paused ? 'border-violet-400 hover:-translate-y-1.5' : 'border-neutral-300 opacity-55'} ${c.suit === 1 || c.suit === 3 ? 'text-red-600' : 'text-neutral-900'}`}>
        {label(c)}
      </button>
    );
  };

  return (
    <div data-testid="spades-board">
      <Hud items={[['Hand', s.handNo], ['Your team', s.scores[0]], ['Rivals', s.scores[1]], ['Match wins', Math.max(best, winsRef.current)]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => { setS(deal([0, 0], 1, 3)); setPaused(false); }}><RotateCcw size={15} /> New match</button>
      </Hud>
      <div className="grid grid-cols-2 gap-2 text-center text-sm font-bold sm:grid-cols-4">
        {NAMES.map((n, i) => (
          <div key={n} className={`rounded-xl px-2 py-2 ${((s.phase === 'play' && s.turn === i) || (s.phase === 'bid' && s.bidTurn === i)) ? 'bg-violet-600 text-white' : teamOf(i) === 0 ? 'bg-violet-100 dark:bg-violet-900/40' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            {n}<div className="text-xs opacity-80">bid {s.bids[i] ?? '—'} · tricks {s.tricksWon[i]} · {s.hands[i].length} cards</div>
          </div>
        ))}
      </div>
      <div className="my-4 grid min-h-32 place-items-center rounded-2xl bg-indigo-900 p-4 dark:bg-indigo-950">
        <div className="flex flex-wrap items-end justify-center gap-3">
          {(s.trick.length ? s.trick : s.lastTrick ?? []).map((t) => (
            <div key={t.player} className="text-center">
              <div className={`grid h-16 w-11 place-items-center rounded-lg bg-white text-sm font-black shadow ${t.card.suit === 1 || t.card.suit === 3 ? 'text-red-600' : 'text-neutral-900'} ${s.trick.length === 0 ? 'opacity-60' : ''}`}>{label(t.card)}</div>
              <div className="mt-1 text-xs font-bold text-white">{NAMES[t.player]}</div>
            </div>
          ))}
          {s.trick.length === 0 && !s.lastTrick && <p className="font-semibold text-indigo-100">♠ Spades are trump {s.spadesBroken ? '(broken)' : '(not broken yet)'}</p>}
        </div>
      </div>
      <p data-testid="spades-message" className="mb-3 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : s.message}</p>
      {s.phase === 'bid' && s.bidTurn === 0 && (
        <div className="mb-3 text-center">
          <p className="mb-2 text-sm opacity-75">Suggested bid from your hand: <strong>{suggested}</strong></p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((b) => (
              <button key={b} type="button" data-bid={b} className={b === suggested ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'} onClick={() => { sfx.click(); placeBid(0, b); }}>Bid {b}</button>
            ))}
          </div>
        </div>
      )}
      {s.phase === 'handEnd' && <div className="mb-3 text-center"><button type="button" className="btn-primary" onClick={() => setS(deal(s.scores, s.handNo + 1, (s.dealer + 1) % 4))}>Next hand</button></div>}
      {s.phase === 'matchEnd' && (
        <div className="mb-3 text-center">
          <p className="mb-2 text-xl font-black">{s.scores[0] > s.scores[1] ? '🏆 Your team wins the match!' : 'Rivals win the match.'} ({s.scores[0]} – {s.scores[1]})</p>
          <button type="button" className="btn-primary" onClick={() => setS(deal([0, 0], 1, 3))}>Play again</button>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-1.5 pt-3">{s.hands[0].map(cardBtn)}</div>
      <p className="mt-3 text-center text-sm opacity-70">You + North vs West + East. Follow suit if you can; spades trump everything. Simplified scoring (labelled): make your team bid for 10 pts per bid trick +1 per overtrick, get set and lose 10 per bid trick. No Nil bids, no bag penalty. First to 300.</p>
    </div>
  );
}
