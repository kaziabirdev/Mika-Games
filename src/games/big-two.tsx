import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Big Two (Pusoy Dos), streamlined house rules labelled in-game: 13 cards
// each, 3♦ leads and must be in the first play, rank 3 low … 2 high,
// suit order ♦ < ♣ < ♥ < ♠. Singles, pairs, triples and 5-card hands
// (straight < flush < full house < four of a kind + kicker < straight
// flush; straights run 3-4-5-6-7 up to 10-J-Q-K-A, no 2s). You may pass
// and re-enter later; when everyone else passes the pile clears and the
// last player to play leads again. First to shed every card wins.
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
  const straight = new Set(ranks).size === 5 && ranks[4] <= 14 && ranks.every((r, i) => i === 0 || r === ranks[i - 1] + 1);
  const groups = [...byRank.entries()].sort((a, b) => b[1].length - a[1].length);
  if (straight && flush) return { kind: 'straightflush', count: 5, tier: 5, top: cardVal(sorted[4]), cards: sorted, label: `straight flush to ${rankLabel(ranks[4])}${SUITS[sorted[0].suit]}` };
  if (groups[0][1].length === 4) return { kind: 'four', count: 5, tier: 4, top: groups[0][0] * 4 + 3, cards: sorted, label: `four ${rankLabel(groups[0][0])}s` };
  if (groups[0][1].length === 3 && groups[1]?.[1].length === 2) return { kind: 'fullhouse', count: 5, tier: 3, top: groups[0][0] * 4 + Math.max(...groups[0][1].map((c) => c.suit)), cards: sorted, label: `full house, ${rankLabel(groups[0][0])}s over ${rankLabel(groups[1][0])}s` };
  if (flush) return { kind: 'flush', count: 5, tier: 2, top: cardVal(sorted[4]), cards: sorted, label: `${SUITS[sorted[0].suit]} flush` };
  if (straight) return { kind: 'straight', count: 5, tier: 1, top: cardVal(sorted[4]), cards: sorted, label: `straight to ${rankLabel(ranks[4])}` };
  return null;
}
function beats(play: Play, prev: Play | null): boolean {
  if (!prev) return true;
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
  passes: number; finished: number[]; plays: number; firstPlay: boolean; msg: string;
}
const fresh = (): S => {
  const hands = deal();
  const leader = hands.findIndex((h) => h.some((c) => c.rank === 3 && c.suit === 0));
  return { phase: 'play', hands, turn: leader, pile: null, pileBy: -1, passes: 0, finished: [], plays: 0, firstPlay: true, msg: `🃏 Big Two — ${NAMES[leader]} holds 3♦ and must lead with it.` };
};

export default function BigTwo() {
  const [s, setS] = useState<S>(() => ({ ...fresh(), phase: 'ready' }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('big-two');
  const stateRef = useRef(s); stateRef.current = s;
  const myPlace = s.finished.indexOf(0);
  const score = s.phase === 'over' ? [600, 350, 180, 60][Math.max(0, myPlace)] ?? 0 : Math.max(0, (13 - s.hands[0].length) * 25);
  const selCards = s.hands[0].filter((c) => selected.has(c.id));
  const selPlay = classify(selCards);
  const canPlay = s.phase === 'play' && s.turn === 0 && !!selPlay && beats(selPlay, s.pile)
    && (!s.firstPlay || selCards.some((c) => c.rank === 3 && c.suit === 0));
  const canPass = s.phase === 'play' && s.turn === 0 && !!s.pile && s.pileBy !== 0;

  const nextTurn = (cur: S, from: number): number => {
    let t = from;
    do { t = (t + 1) % 4; } while (cur.hands[t].length === 0 && t !== from);
    return t;
  };
  const apply = (who: number, play: Play | null) => {
    const cur = stateRef.current;
    if (cur.phase !== 'play' || cur.turn !== who) return;
    const hands = cur.hands.map((h) => [...h]);
    let { pile, pileBy, passes, firstPlay } = cur;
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
      msg = `${NAMES[who]} passes.`;
      sfx.click();
    }
    const active = hands.filter((h) => h.length > 0).length;
    if (finished.length >= 3 || active <= 1) {
      const last = hands.findIndex((h) => h.length > 0);
      if (last >= 0 && !finished.includes(last)) finished.push(last);
      const place = finished.indexOf(0);
      const final = [600, 350, 180, 60][Math.max(0, place)] ?? 0;
      submit(final);
      (place === 0 ? sfx.win : sfx.over)();
      setS({ ...cur, phase: 'over', hands, pile, pileBy, passes, finished, plays: cur.plays + (play ? 1 : 0), firstPlay, msg: `🏁 ${NAMES[finished[0]]} wins! You placed ${place + 1}${['st', 'nd', 'rd', 'th'][place]}. Order: ${finished.map((i) => NAMES[i]).join(' → ')}.` });
      setSelected(new Set());
      return;
    }
    // pile clears when play comes back to the pile owner
    let turn = nextTurn({ ...cur, hands }, who);
    if (pile && turn === pileBy) {
      msg += ` Everyone passed — ${NAMES[pileBy]} leads a fresh pile.`;
      pile = null; passes = 0;
    }
    setS({ ...cur, hands, turn, pile, pileBy, passes, finished, plays: cur.plays + (play ? 1 : 0), firstPlay, msg });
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
      let pick = finishing ?? opts[0];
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
    <div data-testid="big-two-board" data-phase={s.phase} data-plays={s.plays} data-turn={s.turn} data-you={s.hands[0].length} data-finished={s.finished.length} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['Your cards', s.hands[0].length], ['Plays', s.plays]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {paused ? 'Paused.' : s.phase === 'ready' ? '🃏 Big Two (Pusoy Dos) — shed all 13 cards first. 3♦ leads, 2 is highest, ♦ < ♣ < ♥ < ♠.' : s.msg}
      </p>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[1, 2, 3].map((i) => (
          <div key={i} className={`rounded-xl p-2 ${s.turn === i && s.phase === 'play' ? 'bg-violet-200 dark:bg-violet-800' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            <div className="text-sm font-bold">{NAMES[i]}{s.finished.includes(i) ? ' 🏁' : ''}</div>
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
      <p className="mt-2 text-center text-xs opacity-60">Enter/P = play · X = pass · H = hint · 5-card hands: straight &lt; flush &lt; full house &lt; four+kicker &lt; straight flush · streamlined house rules.</p>
    </div>
  );
}
