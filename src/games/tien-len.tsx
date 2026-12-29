import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Tien Len (Vietnamese climbing game), streamlined house rules labelled
// in-game: 13 cards each, 3♠ leads and must be in the first play, rank
// 3 low … 2 high, suit order ♠ < ♣ < ♦ < ♥ decides ties. Singles, pairs,
// triples, fours and sequences (no 2s). Bombs chop 2s: four of a kind or
// a 3-pair double sequence chops a single 2, a 4-pair double sequence
// chops a pair of 2s, and a bigger bomb chops a smaller one. Passing
// locks you out until the pile clears.
interface Card { id: number; rank: number; suit: number } // rank 3..15 (11=J,12=Q,13=K,14=A,15=2); suit 0♠ 1♣ 2♦ 3♥
const SUITS = ['♠', '♣', '♦', '♥'];
const rankLabel = (r: number) => r === 15 ? '2' : r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r);
const NAMES = ['You', 'CPU Linh', 'CPU Duc', 'CPU Mai'];
const cardVal = (c: Card) => c.rank * 4 + c.suit;

type Kind = 'single' | 'pair' | 'triple' | 'four' | 'seq' | 'bomb';
interface Play { kind: Kind; count: number; top: number; cards: Card[]; bombLevel: number }
function classify(cards: Card[]): Play | null {
  if (!cards.length) return null;
  const sorted = [...cards].sort((a, b) => cardVal(a) - cardVal(b));
  const ranks = sorted.map((c) => c.rank);
  const sameRank = ranks.every((r) => r === ranks[0]);
  if (sameRank) {
    if (cards.length === 1) return { kind: 'single', count: 1, top: cardVal(sorted[0]), cards: sorted, bombLevel: 0 };
    if (cards.length === 2) return { kind: 'pair', count: 2, top: cardVal(sorted[1]), cards: sorted, bombLevel: 0 };
    if (cards.length === 3) return { kind: 'triple', count: 3, top: cardVal(sorted[2]), cards: sorted, bombLevel: 0 };
    if (cards.length === 4) return { kind: 'four', count: 4, top: cardVal(sorted[3]), cards: sorted, bombLevel: 2 };
    return null;
  }
  // sequence: 3+ distinct consecutive ranks, no 2s
  if (cards.length >= 3 && new Set(ranks).size === ranks.length && ranks[ranks.length - 1] <= 14
    && ranks.every((r, i) => i === 0 || r === ranks[i - 1] + 1)) {
    return { kind: 'seq', count: cards.length, top: cardVal(sorted[sorted.length - 1]), cards: sorted, bombLevel: 0 };
  }
  // double sequence: 3+ consecutive pairs, no 2s
  if (cards.length >= 6 && cards.length % 2 === 0) {
    const byRank = new Map<number, number>();
    for (const c of cards) byRank.set(c.rank, (byRank.get(c.rank) ?? 0) + 1);
    const rs = [...byRank.keys()].sort((a, b) => a - b);
    if (rs.length === cards.length / 2 && rs.every((r) => byRank.get(r) === 2 && r <= 14)
      && rs.every((r, i) => i === 0 || r === rs[i - 1] + 1)) {
      const pairs = rs.length;
      return { kind: 'bomb', count: cards.length, top: cardVal(sorted[sorted.length - 1]), cards: sorted, bombLevel: pairs === 3 ? 1 : pairs === 4 ? 3 : 3 + (pairs - 4) };
    }
  }
  return null;
}
const isBomb = (p: Play) => p.bombLevel > 0;
function beats(play: Play, prev: Play | null): boolean {
  if (!prev) return true;
  if (isBomb(play)) {
    if (prev.kind === 'single' && prev.cards[0].rank === 15) return true;
    if (prev.kind === 'pair' && prev.cards[0].rank === 15) return play.bombLevel >= 3;
    if (isBomb(prev)) return play.bombLevel > prev.bombLevel || (play.bombLevel === prev.bombLevel && play.top > prev.top);
    return false;
  }
  if (play.kind !== prev.kind || play.count !== prev.count) return false;
  return play.top > prev.top;
}
// Candidate plays for CPU / hint, lowest first.
function candidates(hand: Card[], prev: Play | null, mustInclude3s: boolean): Play[] {
  const out: Play[] = [];
  const byRank = new Map<number, Card[]>();
  for (const c of hand) byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), c]);
  const add = (cards: Card[]) => {
    const p = classify(cards);
    if (p && beats(p, prev) && (!mustInclude3s || cards.some((c) => c.rank === 3 && c.suit === 0))) out.push(p);
  };
  if (!prev || prev.kind === 'single') for (const c of hand) add([c]);
  if (!prev || prev.kind === 'pair') for (const cs of byRank.values()) if (cs.length >= 2) { add(cs.slice(0, 2)); if (cs.length > 2) add(cs.slice(-2)); }
  if (!prev || prev.kind === 'triple') for (const cs of byRank.values()) if (cs.length >= 3) add(cs.slice(0, 3));
  // sequences
  const seqLens = prev?.kind === 'seq' ? [prev.count] : [3, 4, 5];
  if (!prev || prev.kind === 'seq') {
    for (const len of seqLens) {
      for (let bottom = 3; bottom + len - 1 <= 14; bottom++) {
        const cards: Card[] = [];
        for (let r = bottom; r < bottom + len; r++) {
          const cs = byRank.get(r);
          if (!cs) { cards.length = 0; break; }
          cards.push(cs[0]);
        }
        if (cards.length === len) add(cards);
      }
    }
  }
  // bombs (four of a kind + double sequences) — lead or chop
  for (const cs of byRank.values()) if (cs.length === 4) add(cs);
  for (let pairs = 3; pairs <= 5; pairs++) {
    for (let bottom = 3; bottom + pairs - 1 <= 14; bottom++) {
      const cards: Card[] = [];
      for (let r = bottom; r < bottom + pairs; r++) {
        const cs = byRank.get(r);
        if (!cs || cs.length < 2) { cards.length = 0; break; }
        cards.push(cs[0], cs[1]);
      }
      if (cards.length === pairs * 2) add(cards);
    }
  }
  const seen = new Set<string>();
  return out.filter((p) => { const k = p.cards.map((c) => c.id).sort((a, b) => a - b).join(); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (a.bombLevel * 100 + a.top) - (b.bombLevel * 100 + b.top));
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
  locked: Set<number>; finished: number[]; plays: number; firstPlay: boolean; msg: string;
}
const fresh = (): S => {
  const hands = deal();
  const leader = hands.findIndex((h) => h.some((c) => c.rank === 3 && c.suit === 0));
  return { phase: 'play', hands, turn: leader, pile: null, pileBy: -1, locked: new Set(), finished: [], plays: 0, firstPlay: true, msg: `🇻🇳 Tien Len — ${NAMES[leader]} holds 3♠ and must lead with it.` };
};

export default function TienLen() {
  const [s, setS] = useState<S>(() => ({ ...fresh(), phase: 'ready' }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('tien-len');
  const stateRef = useRef(s); stateRef.current = s;
  const myPlace = s.finished.indexOf(0);
  const score = s.phase === 'over' ? [500, 300, 150, 50][Math.max(0, myPlace)] ?? 0 : Math.max(0, (13 - s.hands[0].length) * 20);

  const applyPlay = (who: number, play: Play | null) => {
    const cur = stateRef.current;
    if (cur.phase !== 'play' || cur.turn !== who) return;
    const hands = cur.hands.map((h) => [...h]);
    const finished = [...cur.finished];
    let { pile, pileBy } = cur;
    const locked = new Set(cur.locked);
    let msg = ''; let next = who;
    const active = [0, 1, 2, 3].filter((i) => !finished.includes(i));
    const advance = (from: number) => {
      let n = from;
      do { n = (n + 1) % 4; } while (finished.includes(n) || locked.has(n));
      return n;
    };
    if (play) {
      const ids = new Set(play.cards.map((c) => c.id));
      hands[who] = hands[who].filter((c) => !ids.has(c.id));
      const label = play.cards.map((c) => `${rankLabel(c.rank)}${SUITS[c.suit]}`).join(' ');
      msg = `${NAMES[who]} played ${label}${isBomb(play) ? ' 💣 BOMB!' : play.kind === 'seq' ? ' (sequence)' : ''}.`;
      pile = play; pileBy = who;
      if (hands[who].length === 0) {
        finished.push(who);
        msg += ` 🏁 ${NAMES[who]} is out (${finished.length}${finished.length === 1 ? 'st' : finished.length === 2 ? 'nd' : 'rd'})!`;
      }
      if (finished.length >= 3) next = who;
      else {
        next = advance(who);
        if (next === pileBy) { // everyone else locked/finished: pile owner leads again
          msg += ` Pile cleared — ${NAMES[pileBy]} leads.`;
          pile = null; pileBy = -1; locked.clear();
          next = finished.includes(who) ? advance(who) : who;
        }
      }
      sfx.click();
    } else {
      locked.add(who);
      msg = `${NAMES[who]} passes — locked out until the pile clears.`;
      const stillIn = active.filter((i) => i !== pileBy && !locked.has(i));
      if (pile && stillIn.length === 0) {
        msg += ` Pile cleared — ${NAMES[pileBy]} leads again.`;
        next = finished.includes(pileBy) ? advance(pileBy) : pileBy;
        pile = null; pileBy = -1; locked.clear();
      } else next = advance(who);
    }
    let phase: S['phase'] = 'play';
    if (finished.length >= 3) {
      const last = [0, 1, 2, 3].find((i) => !finished.includes(i));
      if (last !== undefined) finished.push(last);
      phase = 'over';
      const place = finished.indexOf(0);
      msg = `🏁 Final order: ${finished.map((i, k) => `${k + 1}. ${NAMES[i]}`).join(' · ')} — ${place === 0 ? '🏆 You win!' : `you placed ${place + 1}.`}`;
      submit([500, 300, 150, 50][place] ?? 0);
      (place === 0 ? sfx.win : sfx.over)();
    }
    setS({ ...cur, phase, hands, finished, pile, pileBy, locked, turn: next, plays: cur.plays + (play ? 1 : 0), firstPlay: false, msg });
    if (who === 0) setSelected(new Set());
  };

  useEffect(() => {
    if (s.phase !== 'play' || paused || s.turn === 0) return;
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.phase !== 'play' || cur.turn === 0) return;
      const who = cur.turn;
      const cands = candidates(cur.hands[who], cur.pile, cur.firstPlay);
      if (!cands.length) { applyPlay(who, null); return; }
      let pick = cands[0];
      if (!cur.pile) {
        // lead: shed the longest low combo; keep bombs/2s back unless going out
        const plain = cands.filter((c) => !isBomb(c) && c.cards[0].rank !== 15);
        const pool = plain.length ? plain : cands;
        pick = [...pool].sort((a, b) => (b.count * 10 - a.top / 10) - (a.count * 10 - b.top / 10))[0];
        if (pick.count < cur.hands[who].length) {
          const out = cands.find((c) => c.count === cur.hands[who].length);
          if (out) pick = out;
        }
      } else {
        // follow: lowest plain play; save 2s/bombs unless near out or chopping a 2
        const plain = cands.filter((c) => !isBomb(c));
        if (plain.length) {
          pick = plain[0];
          if (pick.cards[0].rank === 15 && cur.hands[who].length > 5 && Math.random() < 0.55) { applyPlay(who, null); return; }
        } else if (cur.hands[who].length > 6 && Math.random() < 0.5) { applyPlay(who, null); return; }
      }
      applyPlay(who, pick);
    }, 720);
    return () => clearTimeout(t);
  }, [s, paused]); // eslint-disable-line

  const myTurn = s.phase === 'play' && s.turn === 0 && !paused;
  const selectedCards = useMemo(() => s.hands[0].filter((c) => selected.has(c.id)), [s.hands, selected]);
  const myPlay = selectedCards.length ? classify(selectedCards) : null;
  const legal = !!myPlay && beats(myPlay, s.pile) && (!s.firstPlay || selectedCards.some((c) => c.rank === 3 && c.suit === 0));
  const hint = () => {
    const cands = candidates(s.hands[0], s.pile, s.firstPlay);
    if (!cands.length) { setS({ ...s, msg: 'No legal play — you must pass (and sit out this pile).' }); return; }
    let pick = cands[0];
    if (!s.pile) {
      const plain = cands.filter((c) => !isBomb(c));
      const pool = plain.length ? plain : cands;
      pick = [...pool].sort((a, b) => (b.count * 10 - a.top / 10) - (a.count * 10 - b.top / 10))[0];
    }
    setSelected(new Set(pick.cards.map((c) => c.id)));
    sfx.click();
  };
  useKeys((e) => {
    if (!myTurn) return;
    if (e.key === 'Enter' && legal && myPlay) applyPlay(0, myPlay);
    if ((e.key === 'p' || e.key === 'P') && s.pile) applyPlay(0, null);
    if (e.key === 'h' || e.key === 'H') hint();
  }, [myTurn, legal, myPlay, s]);
  const start = () => { setS(fresh()); setSelected(new Set()); setPaused(false); };

  return (
    <div data-testid="tien-len-board" data-phase={s.phase} data-turn={s.turn} data-plays={s.plays} data-you={s.hands[0].length} data-finished={s.finished.length}>
      <Hud items={[['Score', score], ['Best', best], ['Your cards', s.hands[0].length], ['Locked out', [...s.locked].map((i) => NAMES[i]).join(', ') || '—']]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((i) => (
          <div key={i} className={`rounded-xl px-2 py-2 font-semibold ${s.turn === i && s.phase === 'play' ? 'bg-violet-200 dark:bg-violet-800' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            {NAMES[i]} · {s.finished.includes(i) ? `🏁 ${s.finished.indexOf(i) + 1}` : `${s.hands[i].length} cards${s.locked.has(i) ? ' · passed' : ''}`}
          </div>
        ))}
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {paused ? 'Paused.' : s.phase === 'ready' ? '🇻🇳 Tien Len — streamlined rules: 3♠ leads, suits ♠<♣<♦<♥, bombs chop 2s, passing locks you out of the pile.' : s.msg}
      </p>
      <div className="mb-4 grid min-h-24 place-items-center rounded-2xl bg-gradient-to-br from-red-700 to-rose-900 p-4 text-center text-white shadow">
        {s.pile ? (
          <div>
            <div className="text-3xl font-black">{s.pile.cards.map((c) => `${rankLabel(c.rank)}${SUITS[c.suit]}`).join('  ')}</div>
            <div className="mt-1 text-sm opacity-85">{NAMES[s.pileBy]} · {isBomb(s.pile) ? '💣 bomb — chop with a bigger bomb, or pass' : `${s.pile.kind}${s.pile.kind === 'seq' ? ` of ${s.pile.count}` : ''} — same shape, higher, or pass (locked out!)`}</div>
          </div>
        ) : <div className="text-lg font-bold">{s.phase === 'play' ? `${NAMES[s.turn]} to lead — any single, pair, triple, sequence or bomb.` : 'Pile is clear.'}</div>}
      </div>
      <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Your hand">
        {s.hands[0].map((c) => {
          const sel = selected.has(c.id);
          const red = c.suit >= 2;
          return (
            <button key={c.id} type="button" data-card={c.id} aria-pressed={sel}
              aria-label={`${rankLabel(c.rank)}${SUITS[c.suit]}`}
              onClick={() => { if (!myTurn) return; const n = new Set(selected); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); setSelected(n); sfx.click(); }}
              className={`h-20 w-12 rounded-lg border-2 text-lg font-black shadow transition ${sel ? '-translate-y-3 border-violet-500 bg-violet-100 dark:bg-violet-900' : 'border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-800'} ${red ? 'text-red-600' : 'text-neutral-900 dark:text-neutral-100'}`}>
              {rankLabel(c.rank)}<span className="block text-base leading-none">{SUITS[c.suit]}</span>
            </button>
          );
        })}
        {s.hands[0].length === 0 && <p className="py-6 font-bold">🏁 You are out!</p>}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary" disabled={!myTurn || !legal} onClick={() => myPlay && applyPlay(0, myPlay)}>Play{selectedCards.length ? ` ${selectedCards.length}` : ''}</button>
        <button type="button" className="btn-secondary" disabled={!myTurn || !s.pile} onClick={() => applyPlay(0, null)}>Pass</button>
        <button type="button" className="btn-secondary" disabled={!myTurn} onClick={hint}>💡 Hint</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">3 low → 2 high · suits ♠ &lt; ♣ &lt; ♦ &lt; ♥ · sequences take no 2s · 💣 four-of-a-kind / double sequences chop 2s · pass = locked out of the pile. Enter = play, P = pass, H = hint.</p>
    </div>
  );
}
