import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Daifugo (Japanese climbing card game), streamlined house rules labelled
// in-game: 53 cards (52 + 1 joker), 3 low … 2 high, joker wild/strongest,
// sets and same-suit runs, 8-cut clears the pile, four of a kind starts a
// revolution (strength reversed), lone joker falls only to the 3 of spades,
// foul finish (joker / 2 / 8-set / spade-3 return) ranks you last.
interface Card { id: number; rank: number; suit: number } // rank 3..15 (11=J,12=Q,13=K,14=A,15=2), 16=joker; suit 0..3, 4=joker
const SUITS = ['♠', '♥', '♦', '♣'];
const rankLabel = (r: number) => r === 16 ? '🃏' : r === 15 ? '2' : r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r);
const NAMES = ['You', 'CPU Aoi', 'CPU Ren', 'CPU Mei'];

interface Play { kind: 'set' | 'run'; count: number; rank: number; cards: Card[]; foul: boolean; eightCut: boolean; spadeThree: boolean; revolution: boolean }
const strength = (rank: number, rev: boolean) => rank === 16 ? 99 : rev ? 18 - rank : rank;

function classify(cards: Card[], rev: boolean, prev: Play | null): Play | null {
  if (!cards.length) return null;
  const jokers = cards.filter((c) => c.rank === 16);
  const real = cards.filter((c) => c.rank !== 16);
  const mk = (kind: 'set' | 'run', rank: number): Play => ({
    kind, count: cards.length, rank, cards,
    eightCut: kind === 'set' && rank === 8,
    spadeThree: cards.length === 1 && cards[0].rank === 3 && cards[0].suit === 0,
    revolution: kind === 'set' && cards.length >= 4,
    foul: jokers.length > 0 || (kind === 'set' && rank === 8) || (kind === 'set' && rank === (rev ? 3 : 15)) || (cards.length === 1 && cards[0].rank === 3 && cards[0].suit === 0 && !!prev && prev.count === 1 && prev.rank === 16),
  });
  // single joker
  if (cards.length === 1 && jokers.length === 1) return mk('set', 16);
  // set: all real cards same rank, jokers wild
  if (real.length && real.every((c) => c.rank === real[0].rank)) return mk('set', real[0].rank);
  // run: 3+ same suit consecutive, joker fills/extends, never wraps past 2 or below 3
  if (cards.length >= 3 && real.length >= 2 && real.every((c) => c.suit === real[0].suit)) {
    const ranks = real.map((c) => c.rank).sort((a, b) => a - b);
    if (new Set(ranks).size === ranks.length) {
      const tops: number[] = [];
      for (let top = ranks[ranks.length - 1]; top <= 15; top++) {
        const bottom = top - cards.length + 1;
        if (bottom < 3) continue;
        if (ranks.every((r) => r >= bottom && r <= top)) tops.push(top);
      }
      if (tops.length) {
        // prefer a top that beats the pile, else the strongest available
        const beating = prev && prev.kind === 'run' && prev.count === cards.length
          ? tops.filter((t) => strength(t, rev) > strength(prev.rank, rev)) : [];
        const pick = beating.length
          ? beating.sort((a, b) => strength(a, rev) - strength(b, rev))[0]
          : tops.sort((a, b) => strength(b, rev) - strength(a, rev))[0];
        return mk('run', pick);
      }
    }
  }
  return null;
}
function beats(play: Play, prev: Play | null, rev: boolean): boolean {
  if (!prev) return true;
  if (play.spadeThree && prev.count === 1 && prev.rank === 16) return true;
  if (play.kind !== prev.kind || play.count !== prev.count) return false;
  return strength(play.rank, rev) > strength(prev.rank, rev);
}
// Generate candidate plays for CPU / hint (lowest legal first).
function candidates(hand: Card[], prev: Play | null, rev: boolean): Play[] {
  const out: Play[] = [];
  const joker = hand.find((c) => c.rank === 16);
  const byRank = new Map<number, Card[]>();
  for (const c of hand) if (c.rank !== 16) byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), c]);
  const counts = prev ? [prev.count] : [1, 2, 3, 4];
  for (const count of counts) {
    if (!prev || prev.kind === 'set') {
      for (const cs of byRank.values()) {
        for (let useJ = 0; useJ <= Math.min(1, count - 1); useJ++) {
          if (cs.length >= count - useJ && (useJ === 0 || joker)) {
            const cards = [...cs.slice(0, count - useJ), ...(useJ && joker ? [joker] : [])];
            const p = classify(cards, rev, prev);
            if (p && beats(p, prev, rev)) out.push(p);
          }
        }
      }
      if (count === 1 && joker) { const p = classify([joker], rev, prev); if (p && beats(p, prev, rev)) out.push(p); }
      // spade three counter
      const s3 = hand.find((c) => c.rank === 3 && c.suit === 0);
      if (s3 && prev && prev.count === 1 && prev.rank === 16) { const p = classify([s3], rev, prev); if (p) out.push(p); }
    }
    if (count >= 3 && (!prev || prev.kind === 'run')) {
      for (let suit = 0; suit < 4; suit++) {
        const suited = hand.filter((c) => c.suit === suit).sort((a, b) => a.rank - b.rank);
        for (let bottom = 3; bottom + count - 1 <= 15; bottom++) {
          const need: Card[] = []; let missing = 0;
          for (let r = bottom; r < bottom + count; r++) {
            const c = suited.find((x) => x.rank === r);
            if (c) need.push(c); else missing++;
          }
          if (missing === 0 || (missing === 1 && joker && need.length >= 2)) {
            const cards = missing && joker ? [...need, joker] : need;
            const p = classify(cards, rev, prev);
            if (p && p.kind === 'run' && beats(p, prev, rev)) out.push(p);
          }
        }
      }
    }
  }
  // dedupe + sort: shed more cards / keep joker & 2s back when following
  const seen = new Set<string>();
  return out.filter((p) => { const k = p.cards.map((c) => c.id).sort().join(); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (strength(a.rank, rev) + (a.cards.some((c) => c.rank === 16) ? 40 : 0)) - (strength(b.rank, rev) + (b.cards.some((c) => c.rank === 16) ? 40 : 0)));
}
function deal(): Card[][] {
  const deck: Card[] = [];
  let id = 0;
  for (let suit = 0; suit < 4; suit++) for (let rank = 3; rank <= 15; rank++) deck.push({ id: id++, rank, suit });
  deck.push({ id: id++, rank: 16, suit: 4 });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((c, i) => hands[i % 4].push(c));
  const sortHand = (h: Card[]) => h.sort((a, b) => strength(a.rank, false) - strength(b.rank, false) || a.suit - b.suit);
  hands.forEach(sortHand);
  return hands;
}

interface S {
  phase: 'ready' | 'play' | 'over'; hands: Card[][]; turn: number; pile: Play | null; pileBy: number;
  passes: number; rev: boolean; finished: number[]; fouls: Set<number>; plays: number; msg: string; lastAction: string;
}
const fresh = (): S => {
  const hands = deal();
  const leader = hands.findIndex((h) => h.some((c) => c.rank === 3 && c.suit === 2)); // 3♦ leads
  return { phase: 'play', hands, turn: leader, pile: null, pileBy: -1, passes: 0, rev: false, finished: [], fouls: new Set(), plays: 0, msg: '👑 Daifugo — shed every card first! 3 is low, 2 is high, joker wild.', lastAction: `${NAMES[leader]} holds 3♦ and leads.` };
};

export default function Daifugo() {
  const [s, setS] = useState<S>(() => ({ ...fresh(), phase: 'ready' }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('daifugo');
  const stateRef = useRef(s); stateRef.current = s;
  const myPlace = s.finished.indexOf(0);
  const score = s.phase === 'over' ? [500, 300, 150, 50][Math.max(0, myPlace)] ?? 0 : Math.max(0, (13 - s.hands[0].length) * 20);

  const advance = (cur: S, from: number): number => {
    let n = from;
    do { n = (n + 1) % 4; } while (cur.finished.includes(n));
    return n;
  };
  const applyPlay = (who: number, play: Play | null) => {
    const cur = stateRef.current;
    if (cur.phase !== 'play' || cur.turn !== who) return;
    const hands = cur.hands.map((h) => [...h]);
    const finished = [...cur.finished]; const fouls = new Set(cur.fouls);
    let { pile, pileBy, passes, rev } = cur;
    let msg = ''; let next = who;
    if (play) {
      const ids = new Set(play.cards.map((c) => c.id));
      hands[who] = hands[who].filter((c) => !ids.has(c.id));
      pile = play; pileBy = who; passes = 0;
      const label = play.cards.map((c) => c.rank === 16 ? '🃏' : `${rankLabel(c.rank)}${SUITS[c.suit]}`).join(' ');
      msg = `${NAMES[who]} played ${label}${play.kind === 'run' ? ' (run)' : ''}.`;
      if (play.revolution) { rev = !rev; msg += rev ? ' 🔄 REVOLUTION! Strength reversed — 3 is now strongest!' : ' 🔄 Counter-revolution! Order restored.'; }
      const out = hands[who].length === 0;
      if (out) {
        if (play.foul) { fouls.add(who); msg += ` 🚩 ${NAMES[who]} finished foul and ranks last!`; }
        finished.push(who);
        msg += ` 🏁 ${NAMES[who]} is out (${finished.length}${finished.length === 1 ? 'st' : finished.length === 2 ? 'nd' : 'rd'})!`;
      }
      if (play.eightCut || (play.spadeThree && cur.pile?.rank === 16)) {
        msg += play.eightCut ? ' ✂️ 8-cut! Pile cleared.' : ' ♠3 beats the joker! Pile cleared.';
        pile = null; pileBy = -1;
        next = out ? advance({ ...cur, finished }, who) : who;
      } else if (finished.length >= 3) {
        next = who;
      } else {
        next = advance({ ...cur, finished }, who);
        // if everyone else already finished/passed logic handled on pass
        if (next === pileBy) { pile = null; pileBy = -1; }
      }
      sfx.click();
    } else {
      passes++;
      msg = `${NAMES[who]} passes.`;
      const active = [0, 1, 2, 3].filter((i) => !finished.includes(i));
      if (pile && passes >= active.length - 1) {
        msg += ` Pile cleared — ${NAMES[pileBy]} leads again.`;
        next = finished.includes(pileBy) ? advance({ ...cur, finished }, pileBy) : pileBy;
        pile = null; pileBy = -1; passes = 0;
      } else next = advance({ ...cur, finished }, who);
    }
    // game end: 3 out (or foul ranking pushes last)
    let phase: S['phase'] = 'play';
    if (finished.length >= 3) {
      const last = [0, 1, 2, 3].find((i) => !finished.includes(i));
      if (last !== undefined) finished.push(last);
      // foul finishers rank last, in finish order among themselves
      const clean = finished.filter((i) => !fouls.has(i));
      const fouled = finished.filter((i) => fouls.has(i));
      const order = [...clean, ...fouled];
      phase = 'over';
      const place = order.indexOf(0);
      msg = `🏁 Final order: ${order.map((i, k) => `${k + 1}. ${NAMES[i]}${fouls.has(i) ? ' (foul)' : ''}`).join(' · ')} — ${place === 0 ? '👑 You are the Daifugo!' : `you placed ${place + 1}.`}`;
      submit([500, 300, 150, 50][place] ?? 0);
      (place === 0 ? sfx.win : sfx.over)();
      setS({ ...cur, phase, hands, finished: order, fouls, pile, pileBy, passes, rev, turn: next, plays: cur.plays + (play ? 1 : 0), msg, lastAction: msg });
      setSelected(new Set());
      return;
    }
    setS({ ...cur, phase, hands, finished, fouls, pile, pileBy, passes, rev, turn: next, plays: cur.plays + (play ? 1 : 0), msg, lastAction: msg });
    if (who === 0) setSelected(new Set());
  };

  // CPU turns
  useEffect(() => {
    if (s.phase !== 'play' || paused || s.turn === 0) return;
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.phase !== 'play' || cur.turn === 0) return;
      const who = cur.turn;
      const cands = candidates(cur.hands[who], cur.pile, cur.rev);
      if (!cands.length) { applyPlay(who, null); return; }
      // lead: shed the biggest low set/run; follow: lowest, but save joker/2 unless near out
      let pick = cands[0];
      if (!cur.pile) {
        pick = [...cands].sort((a, b) => (b.count * 10 - strength(b.rank, cur.rev)) - (a.count * 10 - strength(a.rank, cur.rev)))[0];
        if (pick.foul && cur.hands[who].length === pick.count) {
          const alt = cands.find((c) => !c.foul && c.count === cur.hands[who].length) ?? cands.find((c) => c.count < cur.hands[who].length);
          if (alt) pick = alt;
        }
      } else if (pick.cards.some((c) => c.rank === 16) && cur.hands[who].length > 4 && Math.random() < 0.6) {
        applyPlay(who, null); return;
      }
      applyPlay(who, pick);
    }, 750);
    return () => clearTimeout(t);
  }, [s, paused]); // eslint-disable-line

  const myTurn = s.phase === 'play' && s.turn === 0 && !paused;
  const selectedCards = useMemo(() => s.hands[0].filter((c) => selected.has(c.id)), [s.hands, selected]);
  const myPlay = selectedCards.length ? classify(selectedCards, s.rev, s.pile) : null;
  const legal = !!myPlay && beats(myPlay, s.pile, s.rev);
  const hint = () => {
    const cands = candidates(s.hands[0], s.pile, s.rev);
    if (!cands.length) { setS({ ...s, msg: 'No legal play — you must pass.' }); return; }
    let pick = cands[0];
    if (!s.pile) pick = [...cands].sort((a, b) => (b.count * 10 - strength(b.rank, s.rev)) - (a.count * 10 - strength(a.rank, s.rev)))[0];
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
    <div data-testid="daifugo-board" data-phase={s.phase} data-turn={s.turn} data-plays={s.plays} data-you={s.hands[0].length} data-rev={s.rev ? 1 : 0} data-finished={s.finished.length}>
      <Hud items={[['Score', score], ['Best', best], ['Your cards', s.hands[0].length], ['State', s.rev ? '🔄 Revolution' : 'Normal']]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((i) => (
          <div key={i} className={`rounded-xl px-2 py-2 font-semibold ${s.turn === i && s.phase === 'play' ? 'bg-violet-200 dark:bg-violet-800' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            {NAMES[i]} · {s.finished.includes(i) ? `🏁 ${s.finished.indexOf(i) + 1}` : `${s.hands[i].length} cards`}
          </div>
        ))}
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {paused ? 'Paused.' : s.phase === 'ready' ? '👑 Daifugo — streamlined house rules: sets & runs, 8-cut, revolution, ♠3 beats joker, foul finish ranks last.' : s.msg}
      </p>
      <div className="mb-4 grid min-h-24 place-items-center rounded-2xl bg-gradient-to-br from-emerald-700 to-teal-900 p-4 text-center text-white shadow">
        {s.pile ? (
          <div>
            <div className="text-3xl font-black">{s.pile.cards.map((c) => c.rank === 16 ? '🃏' : `${rankLabel(c.rank)}${SUITS[c.suit]}`).join('  ')}</div>
            <div className="mt-1 text-sm opacity-85">{NAMES[s.pileBy]} · {s.pile.kind === 'run' ? 'run' : s.pile.count === 1 ? 'single' : `${s.pile.count} of a kind`} — play the same shape, higher{ s.rev ? ' (reversed!)' : ''}, or pass.</div>
          </div>
        ) : <div className="text-lg font-bold">{s.phase === 'play' ? `${NAMES[s.turn]} to lead — any single, set or run.` : 'Pile is clear.'}</div>}
      </div>
      <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Your hand">
        {s.hands[0].map((c) => {
          const sel = selected.has(c.id);
          const red = c.suit === 1 || c.suit === 2;
          return (
            <button key={c.id} type="button" data-card={c.id} aria-pressed={sel}
              aria-label={`${rankLabel(c.rank)}${c.rank === 16 ? ' joker' : SUITS[c.suit]}`}
              onClick={() => { if (!myTurn) return; const n = new Set(selected); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); setSelected(n); sfx.click(); }}
              className={`h-20 w-12 rounded-lg border-2 text-lg font-black shadow transition ${sel ? '-translate-y-3 border-violet-500 bg-violet-100 dark:bg-violet-900' : 'border-neutral-300 bg-white dark:border-neutral-600 dark:bg-neutral-800'} ${red ? 'text-red-600' : 'text-neutral-900 dark:text-neutral-100'}`}>
              {c.rank === 16 ? '🃏' : <>{rankLabel(c.rank)}<span className="block text-base leading-none">{SUITS[c.suit]}</span></>}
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
      <p className="mt-2 text-center text-xs opacity-60">3 low → 2 high → 🃏 wild & strongest · 8-cut clears · four of a kind = revolution · ♠3 alone beats a lone joker · finishing on joker/2/8 is foul. Enter = play, P = pass, H = hint.</p>
    </div>
  );
}
