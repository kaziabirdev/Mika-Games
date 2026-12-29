import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Capsa Banting (Indonesian Big Two / Chor Dai Di), house rules labelled
// in-game and web-checked: 13 cards each, 3♦ leads, rank 3 low … 2 high,
// suits ♦ < ♣ < ♥ < ♠. Indonesian straights: 3-4-5-6-7 up to 10-J-Q-K-A,
// then A-2-3-4-5 and 2-3-4-5-6 beat every ordinary straight (suit of the
// 2 decides). Flushes compare suit first. BANTING: a four of a kind or
// straight flush bomb may be slammed onto a single 2. Passing LOCKS you
// out of the pile until it clears. Leftover cards score penalties, each
// leftover 2 counts 5, doubled with 11-12 cards left, tripled with 13.
interface Card { id: number; rank: number; suit: number } // rank 3..15 (15=2); suit 0♦ 1♣ 2♥ 3♠
const SUITS = ['♦', '♣', '♥', '♠'];
const rankLabel = (r: number) => r === 15 ? '2' : r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r);
const NAMES = ['You', 'CPU Ana', 'CPU Ben', 'CPU Cora'];
const cardVal = (c: Card) => c.rank * 4 + c.suit;

type Kind = 'single' | 'pair' | 'triple' | 'straight' | 'flush' | 'fullhouse' | 'four' | 'straightflush';
interface Play { kind: Kind; count: number; tier: number; top: number; cards: Card[]; label: string }
function classify(cards: Card[]): Play | null {
  if (!cards.length) return null;
  const sorted = [...cards].sort((a, b) => cardVal(a) - cardVal(b));
  const ranks = sorted.map((c) => c.rank);
  const byRank = new Map<number, Card[]>();
  for (const c of sorted) byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), c]);
  if (cards.length <= 3) {
    if (!ranks.every((r) => r === ranks[0])) return null;
    const kind = (['single', 'pair', 'triple'] as Kind[])[cards.length - 1];
    return { kind, count: cards.length, tier: 0, top: cardVal(sorted[sorted.length - 1]), cards: sorted, label: `${kind} ${rankLabel(ranks[0])}` };
  }
  if (cards.length !== 5) return null;
  const flush = sorted.every((c) => c.suit === sorted[0].suit);
  const rankSet = [...new Set(ranks)].sort((a, b) => a - b).join(',');
  const normalStraight = new Set(ranks).size === 5 && ranks[4] <= 14 && ranks.every((r, i) => i === 0 || r === ranks[i - 1] + 1);
  const indoA = rankSet === '3,4,5,14,15'; // A-2-3-4-5
  const indoB = rankSet === '3,4,5,6,15'; // 2-3-4-5-6, highest straight
  const straight = normalStraight || indoA || indoB;
  const twoSuit = sorted.find((c) => c.rank === 15)?.suit ?? 0;
  const straightTop = indoB ? 900 + twoSuit : indoA ? 800 + twoSuit : cardVal(sorted[4]);
  const straightLabel = indoB ? '2-3-4-5-6 (top straight)' : indoA ? 'A-2-3-4-5 straight' : `straight to ${rankLabel(ranks[4])}`;
  const groups = [...byRank.entries()].sort((a, b) => b[1].length - a[1].length);
  if (straight && flush) return { kind: 'straightflush', count: 5, tier: 5, top: straightTop, cards: sorted, label: `${straightLabel} flush ${SUITS[sorted[0].suit]}` };
  if (groups[0][1].length === 4) return { kind: 'four', count: 5, tier: 4, top: groups[0][0] * 4 + 3, cards: sorted, label: `four ${rankLabel(groups[0][0])}s` };
  if (groups[0][1].length === 3 && groups[1]?.[1].length === 2) return { kind: 'fullhouse', count: 5, tier: 3, top: groups[0][0] * 4 + Math.max(...groups[0][1].map((c) => c.suit)), cards: sorted, label: `full house, ${rankLabel(groups[0][0])}s over ${rankLabel(groups[1][0])}s` };
  if (flush) return { kind: 'flush', count: 5, tier: 2, top: sorted[0].suit * 100 + ranks[4], cards: sorted, label: `${SUITS[sorted[0].suit]} flush (suit first)` };
  if (straight) return { kind: 'straight', count: 5, tier: 1, top: straightTop, cards: sorted, label: straightLabel };
  return null;
}
function beats(play: Play, prev: Play | null): boolean {
  if (!prev) return true;
  // BANTING bomb: four of a kind / straight flush slammed onto a single 2
  if (play.count === 5 && play.tier >= 4 && prev.count === 1 && prev.cards[0].rank === 15) return true;
  if (play.count !== prev.count) return false;
  if (play.count === 5) return play.tier > prev.tier || (play.tier === prev.tier && play.top > prev.top);
  return play.top > prev.top;
}
function candidates(hand: Card[], prev: Play | null, mustInclude3d: boolean): Play[] {
  const out: Play[] = [];
  const byRank = new Map<number, Card[]>();
  for (const c of hand) byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), c]);
  const add = (cards: Card[]) => {
    const p = classify(cards);
    if (p && beats(p, prev) && (!mustInclude3d || cards.some((c) => c.rank === 3 && c.suit === 0))) out.push(p);
  };
  if (!prev || prev.count === 1) for (const c of hand) add([c]);
  if (!prev || prev.count === 2) for (const cs of byRank.values()) if (cs.length >= 2) { add(cs.slice(0, 2)); if (cs.length > 2) add(cs.slice(-2)); }
  if (!prev || prev.count === 3) for (const cs of byRank.values()) if (cs.length >= 3) add(cs.slice(0, 3));
  if (prev && prev.count === 1 && prev.cards[0].rank === 15) {
    for (const cs of byRank.values()) if (cs.length === 4) {
      const kicker = hand.find((c) => c.rank !== cs[0].rank);
      if (kicker) add([...cs, kicker]);
    }
    for (let suit = 0; suit < 4; suit++) for (let bottom = 3; bottom + 4 <= 14; bottom++) {
      const sc: Card[] = [];
      for (let r = bottom; r < bottom + 5; r++) { const c = hand.find((x) => x.rank === r && x.suit === suit); if (!c) { sc.length = 0; break; } sc.push(c); }
      if (sc.length === 5) add(sc);
    }
  }
  if (!prev || prev.count === 5) {
    // straights (lowest-suit choice per rank, plus suited if possible)
    for (let bottom = 3; bottom + 4 <= 14; bottom++) {
      const cards: Card[] = [];
      for (let r = bottom; r < bottom + 5; r++) { const cs = byRank.get(r); if (!cs) { cards.length = 0; break; } cards.push(cs[0]); }
      if (cards.length === 5) add(cards);
      for (let suit = 0; suit < 4; suit++) {
        const sc: Card[] = [];
        for (let r = bottom; r < bottom + 5; r++) { const c = hand.find((x) => x.rank === r && x.suit === suit); if (!c) { sc.length = 0; break; } sc.push(c); }
        if (sc.length === 5) add(sc);
      }
    }
    // Indonesian straights A-2-3-4-5 and 2-3-4-5-6
    for (const seq of [[14, 15, 3, 4, 5], [15, 3, 4, 5, 6]]) {
      const cards: Card[] = [];
      for (const r of seq) { const cs = byRank.get(r); if (!cs) { cards.length = 0; break; } cards.push(r === 15 ? cs[cs.length - 1] : cs[0]); }
      if (cards.length === 5) add(cards);
    }
    // flushes: five lowest of each suit
    for (let suit = 0; suit < 4; suit++) {
      const cs = hand.filter((c) => c.suit === suit).sort((a, b) => cardVal(a) - cardVal(b));
      if (cs.length >= 5) add(cs.slice(0, 5));
    }
    // full houses + four+kicker
    const triples = [...byRank.values()].filter((cs) => cs.length >= 3);
    const pairs = [...byRank.values()].filter((cs) => cs.length >= 2);
    for (const t of triples) for (const p of pairs) if (p[0].rank !== t[0].rank) add([...t.slice(0, 3), ...p.slice(0, 2)]);
    for (const cs of byRank.values()) if (cs.length === 4) {
      const kicker = hand.find((c) => c.rank !== cs[0].rank);
      if (kicker) add([...cs, kicker]);
    }
  }
  const seen = new Set<string>();
  return out.filter((p) => { const k = p.cards.map((c) => c.id).sort((a, b) => a - b).join(); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (a.count - b.count) || (a.tier - b.tier) || (a.top - b.top));
}
function deal(): Card[][] {
  const deck: Card[] = [];
  let id = 0;
  for (let suit = 0; suit < 4; suit++) for (let rank = 3; rank <= 15; rank++) deck.push({ id: id++, rank, suit });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((c, i) => hands[i % 4].push(c));
  hands.forEach((h) => h.sort((a, b) => cardVal(a) - cardVal(b)));
  return hands;
}

interface S {
  phase: 'ready' | 'play' | 'over'; hands: Card[][]; turn: number; pile: Play | null; pileBy: number;
  passes: number; finished: number[]; plays: number; firstPlay: boolean; msg: string; locked: boolean[]; penalty: number;
}
const fresh = (): S => {
  const hands = deal();
  const leader = hands.findIndex((h) => h.some((c) => c.rank === 3 && c.suit === 0));
  return { phase: 'play', hands, turn: leader, pile: null, pileBy: -1, passes: 0, finished: [], plays: 0, firstPlay: true, locked: [false, false, false, false], penalty: 0, msg: `🃏 Capsa Banting — ${NAMES[leader]} holds 3♦ and must lead with it. Passing locks you out!` };
};

export default function Capsa() {
  const [s, setS] = useState<S>(() => ({ ...fresh(), phase: 'ready' }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('capsa');
  const stateRef = useRef(s); stateRef.current = s;
  const myPlace = s.finished.indexOf(0);
  const score = s.phase === 'over' ? (myPlace === 0 ? 400 + s.penalty * 10 : Math.max(0, 300 - s.penalty * 10)) : Math.max(0, (13 - s.hands[0].length) * 25);
  const selCards = s.hands[0].filter((c) => selected.has(c.id));
  const selPlay = classify(selCards);
  const canPlay = s.phase === 'play' && s.turn === 0 && !!selPlay && beats(selPlay, s.pile)
    && (!s.firstPlay || selCards.some((c) => c.rank === 3 && c.suit === 0));
  const canPass = s.phase === 'play' && s.turn === 0 && !!s.pile && s.pileBy !== 0;

  const nextTurn = (cur: S, from: number): number => {
    let t = from;
    do { t = (t + 1) % 4; } while ((cur.hands[t].length === 0 || cur.locked[t]) && t !== from);
    return t;
  };
  const apply = (who: number, play: Play | null) => {
    const cur = stateRef.current;
    if (cur.phase !== 'play' || cur.turn !== who) return;
    const hands = cur.hands.map((h) => [...h]);
    let { pile, pileBy, passes, firstPlay } = cur;
    const locked = [...cur.locked];
    const finished = [...cur.finished];
    let msg: string;
    if (play) {
      const ids = new Set(play.cards.map((c) => c.id));
      hands[who] = hands[who].filter((c) => !ids.has(c.id));
      pile = play; pileBy = who; passes = 0; firstPlay = false;
      msg = `${NAMES[who]} played ${play.cards.map((c) => rankLabel(c.rank) + SUITS[c.suit]).join(' ')} (${play.label}).`;
      if (hands[who].length === 0 && !finished.includes(who)) { finished.push(who); msg += ` ${NAMES[who]} is out — place ${finished.length}! 🏁`; }
      sfx.eat();
    } else {
      passes++;
      locked[who] = true; // Capsa lock-out: no re-entering this pile
      msg = `${NAMES[who]} passes and is LOCKED out of this pile. 🔒`;
      sfx.click();
    }
    const active = hands.filter((h) => h.length > 0).length;
    if (finished.length >= 3 || active <= 1) {
      const last = hands.findIndex((h) => h.length > 0);
      if (last >= 0 && !finished.includes(last)) finished.push(last);
      const place = finished.indexOf(0);
      const penalties = hands.map((h) => {
        const base = h.reduce((a, c) => a + (c.rank === 15 ? 5 : 1), 0);
        return base * (h.length >= 13 ? 3 : h.length >= 11 ? 2 : 1);
      });
      const myPenalty = penalties[0];
      const final = place === 0 ? 400 + penalties.reduce((a, b) => a + b, 0) * 10 : Math.max(0, 300 - myPenalty * 10);
      submit(final);
      (place === 0 ? sfx.win : sfx.over)();
      setS({ ...cur, phase: 'over', hands, pile, pileBy, passes, finished, locked, penalty: myPenalty, plays: cur.plays + (play ? 1 : 0), firstPlay, msg: `🏁 ${NAMES[finished[0]]} wins! You placed ${place + 1}${['st', 'nd', 'rd', 'th'][place]}. Penalties (leftover 2 = 5): ${NAMES.map((n, i) => `${n} ${penalties[i]}`).join(' · ')}.` });
      setSelected(new Set());
      return;
    }
    // pile clears when everyone else is locked out (or out of cards)
    let turn = nextTurn({ ...cur, hands, locked }, who);
    if (pile && (turn === pileBy || hands.every((h, i) => i === pileBy || h.length === 0 || locked[i]))) {
      const leader = hands[pileBy].length > 0 ? pileBy : nextTurn({ ...cur, hands, locked: [false, false, false, false] }, pileBy);
      msg += ` Pile cleared — ${NAMES[leader]} leads fresh. Locks reset.`;
      pile = null; passes = 0; turn = leader;
      locked.fill(false);
    }
    setS({ ...cur, hands, turn, pile, pileBy, passes, finished, locked, plays: cur.plays + (play ? 1 : 0), firstPlay, msg });
    setSelected(new Set());
  };
  // CPU turns
  useEffect(() => {
    if (s.phase !== 'play' || s.turn === 0 || paused) return;
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.phase !== 'play' || cur.turn === 0) return;
      const who = cur.turn;
      const opts = candidates(cur.hands[who], cur.pile, cur.firstPlay);
      if (!opts.length) { apply(who, null); return; }
      // shed the whole hand if possible; otherwise play low, keep 2s back a little
      const finishing = opts.find((p) => p.cards.length === cur.hands[who].length);
      const bomb = cur.pile?.count === 1 && cur.pile.cards[0].rank === 15 ? opts.find((p) => p.count === 5) : undefined;
      let pick = finishing ?? (bomb && cur.hands[who].length <= 8 ? bomb : opts[0]);
      if (!finishing && cur.pile && pick.cards.some((c) => c.rank === 15) && cur.hands[who].length > 4 && Math.random() < 0.5) {
        apply(who, null); return;
      }
      if (!cur.pile && !finishing) {
        const multi = opts.filter((p) => p.count >= 2);
        if (multi.length && Math.random() < 0.75) pick = multi[0];
      }
      apply(who, pick);
    }, 750);
    return () => clearTimeout(t);
  }, [s, paused]); // eslint-disable-line
  const hint = () => {
    const cur = stateRef.current;
    if (cur.turn !== 0 || cur.phase !== 'play') return;
    const opts = candidates(cur.hands[0], cur.pile, cur.firstPlay);
    if (!opts.length) return;
    const finishing = opts.find((p) => p.cards.length === cur.hands[0].length);
    const pick = finishing ?? (!cur.pile ? (opts.find((p) => p.count >= 2) ?? opts[0]) : opts[0]);
    setSelected(new Set(pick.cards.map((c) => c.id)));
    sfx.click();
  };
  const start = () => { setS(fresh()); setSelected(new Set()); setPaused(false); };
  useKeys((e) => {
    if (paused) return;
    if ((e.key === 'Enter' || e.key === 'p' || e.key === 'P') && canPlay && selPlay) apply(0, selPlay);
    if ((e.key === 'h' || e.key === 'H')) hint();
    if ((e.key === 'x' || e.key === 'X') && canPass) apply(0, null);
  }, [s, selected, paused]); // eslint-disable-line
  const cardBtn = (c: Card) => {
    const sel = selected.has(c.id);
    const red = c.suit === 0 || c.suit === 2;
    return (
      <button key={c.id} type="button" aria-pressed={sel} aria-label={`Card ${rankLabel(c.rank)} of ${SUITS[c.suit]}`}
        onClick={() => { const n = new Set(selected); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); setSelected(n); sfx.click(); }}
        className={`h-16 w-11 shrink-0 rounded-lg border-2 bg-white text-base font-black shadow transition sm:w-12 sm:text-lg ${red ? 'text-red-600' : 'text-neutral-900'} ${sel ? '-translate-y-3 border-violet-500 ring-2 ring-violet-300' : 'border-neutral-300'}`}>
        {rankLabel(c.rank)}<span className="block text-sm leading-none">{SUITS[c.suit]}</span>
      </button>
    );
  };
  return (
    <div data-testid="capsa-board" data-phase={s.phase} data-plays={s.plays} data-turn={s.turn} data-you={s.hands[0].length} data-finished={s.finished.length} data-locked={s.locked[0] ? 1 : 0} data-penalty={s.penalty} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['Your cards', s.hands[0].length], ['Plays', s.plays]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {paused ? 'Paused.' : s.phase === 'ready' ? '🃏 Capsa Banting — Indonesian Big Two. Passing locks you out, bombs slam single 2s, A-2-3-4-5 and 2-3-4-5-6 are top straights!' : s.msg}
      </p>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[1, 2, 3].map((i) => (
          <div key={i} className={`rounded-xl p-2 ${s.turn === i && s.phase === 'play' ? 'bg-violet-200 dark:bg-violet-800' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            <div className="text-sm font-bold">{NAMES[i]}{s.finished.includes(i) ? ' 🏁' : s.locked[i] ? ' 🔒' : ''}</div>
            <div className="flex justify-center gap-0.5" aria-label={`${s.hands[i].length} cards`}>{Array.from({ length: Math.min(5, s.hands[i].length) }).map((_, k) => <span key={k} className="inline-block h-7 w-5 rounded border border-violet-300 bg-gradient-to-br from-violet-500 to-purple-700" />)}</div>
            <div className="text-xs opacity-70">{s.hands[i].length} cards</div>
          </div>
        ))}
      </div>
      <div className="mt-3 min-h-24 rounded-2xl bg-gradient-to-br from-emerald-700 to-teal-900 p-4 text-center shadow">
        <div className="text-sm font-bold text-white/85">{s.pile ? `Pile — ${NAMES[s.pileBy]} played a ${s.pile.label}` : 'Pile is clear — lead anything'}</div>
        <div className="mt-2 flex flex-wrap justify-center gap-1.5">
          {s.pile ? s.pile.cards.map((c) => (
            <span key={c.id} className={`grid h-16 w-11 place-items-center rounded-lg border-2 border-neutral-300 bg-white text-base font-black shadow sm:w-12 ${c.suit === 0 || c.suit === 2 ? 'text-red-600' : 'text-neutral-900'}`}>
              <span>{rankLabel(c.rank)}<span className="block text-sm leading-none">{SUITS[c.suit]}</span></span>
            </span>
          )) : <span className="py-4 text-white/70">—</span>}
        </div>
      </div>
      <div className="mt-3 text-sm font-bold">Your hand {s.turn === 0 && s.phase === 'play' ? '— your turn!' : ''}</div>
      <div className="mt-1 flex flex-wrap gap-1.5 pt-3">{s.hands[0].map(cardBtn)}</div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary" disabled={!canPlay || paused} onClick={() => selPlay && apply(0, selPlay)}>
          Play{selPlay ? ` ${selPlay.label}` : selected.size ? ' (not a valid combo)' : ''}
        </button>
        <button type="button" className="btn-secondary" disabled={!canPass || paused} onClick={() => apply(0, null)}>Pass</button>
        <button type="button" className="btn-secondary" disabled={s.turn !== 0 || s.phase !== 'play' || paused} onClick={hint}>💡 Hint</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Enter/P = play · X = pass · H = hint · Capsa Banting house rules: pass = locked out · bomb (four/SF) beats a single 2 · flush suit-first · leftover 2 = 5 penalty.</p>
    </div>
  );
}
