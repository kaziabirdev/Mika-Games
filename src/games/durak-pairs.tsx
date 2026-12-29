import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Durak Pairs (partnership Durak): you + Olga vs Boris + Ivan, partners
// opposite. Partners never attack or throw in on each other — only the
// attacker's pair may throw in, defender defends alone. First pair to
// empty both hands wins; the pair still holding cards are the fools.
// Streamlined house rules, labelled.
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
interface Card { s: number; r: number }
const label = (c: Card) => `${RANKS[c.r]}${SUITS[c.s]}`;
const NAMES = ['You', 'Boris', 'Olga (partner)', 'Ivan'];
const team = (p: number) => p % 2; // 0: You+Olga, 1: Boris+Ivan
interface S {
  phase: 'attack' | 'defend' | 'throw' | 'takeThrow' | 'paused' | 'over';
  prevPhase: string; hands: Card[][]; deck: Card[]; trump: number; trumpCard: Card;
  attacker: number; defender: number; atkSeat: number; defSeat: number; actor: number;
  table: { atk: Card; def: Card | null }[]; passes: number[]; limit: number;
  plays: number; msg: string; round: number; wins: number;
}
function fresh(round = 1, wins = 0): S {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 0; r < 9; r++) deck.push({ s, r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands: Card[][] = [[], [], [], []];
  for (let k = 0; k < 6; k++) for (let p = 0; p < 4; p++) hands[p].push(deck.pop()!);
  const trumpCard = deck[0]; const trump = trumpCard.s;
  let atkSeat = 0, low = 99;
  hands.forEach((h, p) => h.forEach((c) => { if (c.s === trump && c.r < low) { low = c.r; atkSeat = p; } }));
  const sort = (h: Card[]) => h.sort((a, b) => (a.s === trump ? 1 : 0) - (b.s === trump ? 1 : 0) || a.r - b.r);
  hands.forEach(sort);
  return {
    phase: 'attack', prevPhase: '', hands, deck, trump, trumpCard,
    attacker: atkSeat, defender: (atkSeat + 1) % 4, atkSeat, defSeat: (atkSeat + 1) % 4, actor: atkSeat,
    table: [], passes: [], limit: 6, plays: 0, round, wins,
    msg: `Round ${round}. Trump ${SUITS[trump]}. You + Olga 🤝 vs Boris + Ivan. ${NAMES[atkSeat]} attacks first.`,
  };
}
const beats = (def: Card, atk: Card, trump: number) =>
  (def.s === atk.s && def.r > atk.r) || (def.s === trump && atk.s !== trump);
const cost = (c: Card, trump: number) => c.r + (c.s === trump ? 20 : 0);

export default function DurakPairs() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('durak-pairs');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const out = (cur: S, p: number) => cur.deck.length === 0 && cur.hands[p].length === 0;
  // seat's turn is taken by partner if that player is out
  const resolveSeat = (cur: S, seat: number) => {
    const p = ((seat % 4) + 4) % 4;
    return out(cur, p) ? (p + 2) % 4 : p;
  };

  const checkEnd = (cur: S) => {
    if (cur.deck.length) return false;
    const teamOut = [0, 1].map((t) => [0, 1, 2, 3].filter((p) => team(p) === t).every((p) => cur.hands[p].length === 0));
    if (!teamOut[0] && !teamOut[1]) return false;
    cur.phase = 'over';
    if (teamOut[0] && teamOut[1]) { cur.msg = '🤝 Draw! Both pairs emptied their hands in the same bout.'; sfx.score(); }
    else if (teamOut[0]) { cur.wins++; submit(cur.wins * 200 + cur.plays); sfx.win(); cur.msg = `🎉 You + Olga are OUT — Boris + Ivan are the Durak pair! Pair wins: ${cur.wins}.`; }
    else { sfx.over(); cur.msg = '🤡 Boris + Ivan escaped first — you + Olga are the Durak pair this round!'; }
    return true;
  };
  const refill = (cur: S) => {
    const order = [cur.attacker, (cur.attacker + 2) % 4, cur.defender, (cur.defender + 2) % 4];
    for (const pl of order) while (cur.hands[pl].length < 6 && cur.deck.length) cur.hands[pl].push(cur.deck.pop()!);
    cur.hands.forEach((h) => h.sort((a, b) => cost(a, cur.trump) - cost(b, cur.trump)));
  };
  const endBout = (cur: S, took: boolean) => {
    const cards = cur.table.flatMap((t) => t.def ? [t.atk, t.def] : [t.atk]);
    if (took) { cur.hands[cur.defender].push(...cards); cur.msg = `${NAMES[cur.defender]} takes ${cards.length} cards. `; }
    else cur.msg = `Bito! ${cards.length} cards discarded. `;
    cur.table = []; cur.passes = [];
    refill(cur);
    if (checkEnd(cur)) { sync(); return; }
    cur.atkSeat = took ? (cur.defSeat + 1) % 4 : cur.defSeat;
    cur.attacker = resolveSeat(cur, cur.atkSeat);
    cur.defSeat = (cur.atkSeat + 1) % 4;
    cur.defender = resolveSeat(cur, cur.defSeat);
    cur.actor = cur.attacker; cur.phase = 'attack'; cur.limit = 6;
    cur.msg += `${NAMES[cur.attacker]} attacks ${NAMES[cur.defender]}.`;
    sync();
  };
  const tableRanks = (cur: S) => new Set(cur.table.flatMap((t) => t.def ? [t.atk.r, t.def.r] : [t.atk.r]));
  const canThrow = (cur: S, p: number) =>
    team(p) === team(cur.attacker) && !out(cur, p) && cur.table.length < cur.limit && cur.hands[p].some((c) => tableRanks(cur).has(c.r));
  const advanceThrow = (cur: S) => {
    for (const p of [cur.attacker, (cur.attacker + 2) % 4]) {
      if (!cur.passes.includes(p) && canThrow(cur, p)) { cur.actor = p; sync(); return; }
    }
    endBout(cur, cur.phase === 'takeThrow');
  };
  const playCard = (p: number, idx: number) => {
    const cur = sRef.current;
    const card = cur.hands[p][idx];
    if (!card) return;
    if (cur.phase === 'attack' && p === cur.attacker) {
      cur.hands[p].splice(idx, 1);
      cur.table.push({ atk: card, def: null });
      cur.limit = Math.min(6, cur.hands[cur.defender].length);
      cur.plays++; cur.phase = 'defend'; cur.actor = cur.defender;
      cur.msg = `${NAMES[p]} attacks with ${label(card)}. ${NAMES[cur.defender]} defends alone.`;
      sfx.click();
    } else if (cur.phase === 'defend' && p === cur.defender) {
      const open = cur.table.find((t) => !t.def);
      if (!open || !beats(card, open.atk, cur.trump)) return;
      cur.hands[p].splice(idx, 1);
      open.def = card; cur.plays++; sfx.eat();
      if (cur.table.every((t) => t.def)) {
        cur.phase = 'throw'; cur.passes = []; cur.actor = cur.defender;
        cur.msg = `All beaten! The attacking pair may throw in matching ranks (max ${cur.limit}).`;
        advanceThrow(cur); return;
      }
      cur.msg = `${NAMES[p]} beats ${label(open.atk)} with ${label(card)}.`;
    } else if ((cur.phase === 'throw' || cur.phase === 'takeThrow') && p === cur.actor) {
      if (!tableRanks(cur).has(card.r) || cur.table.length >= cur.limit) return;
      cur.hands[p].splice(idx, 1);
      cur.table.push({ atk: card, def: null });
      cur.plays++; cur.passes = [];
      cur.msg = `${NAMES[p]} throws in ${label(card)} for the pair!`;
      sfx.click();
      if (cur.phase === 'throw') { cur.phase = 'defend'; cur.actor = cur.defender; }
      else { advanceThrow(cur); return; }
    } else return;
    sync();
  };
  const take = () => {
    const cur = sRef.current;
    if (cur.phase !== 'defend') return;
    cur.phase = 'takeThrow'; cur.passes = []; cur.actor = cur.defender;
    cur.msg = `${NAMES[cur.defender]} will take — the attacking pair may throw in first!`;
    advanceThrow(cur);
  };
  const pass = () => {
    const cur = sRef.current;
    if (cur.phase !== 'throw' && cur.phase !== 'takeThrow') return;
    cur.passes.push(cur.actor);
    advanceThrow(cur);
  };

  useEffect(() => {
    if (s.phase === 'over' || s.phase === 'paused' || s.actor === 0) return;
    const t = setTimeout(() => {
      const cur = sRef.current;
      if (cur.phase === 'over' || cur.phase === 'paused' || cur.actor === 0) return;
      const p = cur.actor; const hand = cur.hands[p];
      if (!hand.length) { // partner covers: pass the bout on safely
        if (cur.phase === 'attack') { cur.atkSeat = (cur.atkSeat + 2) % 4; cur.attacker = resolveSeat(cur, cur.atkSeat); cur.actor = cur.attacker; sync(); }
        return;
      }
      if (cur.phase === 'attack') {
        const idx = hand.reduce((bi, c, i) => (cost(c, cur.trump) < cost(hand[bi], cur.trump) ? i : bi), 0);
        playCard(p, idx);
      } else if (cur.phase === 'defend') {
        const open = cur.table.find((t) => !t.def)!;
        const opts = hand.map((c, i) => ({ c, i })).filter(({ c }) => beats(c, open.atk, cur.trump))
          .sort((a, b) => cost(a.c, cur.trump) - cost(b.c, cur.trump));
        if (!opts.length || (opts[0].c.s === cur.trump && open.atk.s !== cur.trump && opts[0].c.r >= 7 && cur.deck.length > 8 && Math.random() < 0.6)) take();
        else playCard(p, opts[0].i);
      } else {
        const ranks = tableRanks(cur);
        const opts = hand.map((c, i) => ({ c, i })).filter(({ c }) => ranks.has(c.r) && c.s !== cur.trump)
          .sort((a, b) => a.c.r - b.c.r);
        // partner throws in more eagerly when you attack, and vice versa
        if (opts.length && Math.random() < 0.9) playCard(p, opts[0].i);
        else pass();
      }
    }, 650);
    return () => clearTimeout(t);
  }); // eslint-disable-line

  const myTurn = s.actor === 0 && s.phase !== 'over' && s.phase !== 'paused';
  const playable = (c: Card) => {
    if (!myTurn) return false;
    if (s.phase === 'attack') return true;
    if (s.phase === 'defend') { const open = s.table.find((t) => !t.def); return !!open && beats(c, open.atk, s.trump); }
    return tableRanks(s).has(c.r) && s.table.length < s.limit;
  };
  return (
    <div data-testid="durak-pairs-board" data-phase={s.phase} data-actor={s.actor} data-plays={s.plays} data-hand={s.hands[0].length} data-partner={s.hands[2].length} data-deck={s.deck.length}>
      <Hud items={[['Trump', `${SUITS[s.trump]} ${label(s.trumpCard)}`], ['Deck', s.deck.length], ['Pair wins', s.wins], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = (sRef.current.prevPhase || 'attack') as S['phase']; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase !== 'over') { sRef.current.prevPhase = sRef.current.phase; sRef.current.phase = 'paused'; } sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { sRef.current = fresh(s.round + 1, s.wins); sync(); }}><RotateCcw size={15} /> New round</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-xl border p-2 ${s.actor === p ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40' : p === 2 ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <div className="font-bold">{p === 2 ? '🤝 ' : ''}{NAMES[p]}{out(s, p) ? ' ✅ out' : ''}</div>
            <div className="flex justify-center gap-0.5">{Array.from({ length: Math.min(8, s.hands[p].length) }).map((_, i) => <span key={i} className={`inline-block h-6 w-4 rounded-sm ring-1 ring-white/60 ${team(p) === 0 ? 'bg-gradient-to-br from-emerald-500 to-teal-800' : 'bg-gradient-to-br from-rose-500 to-red-800'}`} />)}</div>
            <div className="opacity-70">{s.hands[p].length} cards{s.defender === p ? ' · defending' : s.attacker === p ? ' · attacking' : ''}</div>
          </div>
        ))}
      </div>
      <div className="mb-3 flex min-h-28 flex-wrap items-center justify-center gap-3 rounded-2xl bg-emerald-800/90 p-4" aria-label="Table">
        {s.table.length === 0 && <span className="text-white/80">Table is empty — {NAMES[s.attacker]} to attack {NAMES[s.defender]}</span>}
        {s.table.map((t, i) => (
          <span key={i} className="relative inline-block h-24 w-16">
            <span className={`absolute left-0 top-0 grid h-24 w-16 place-items-center rounded-lg bg-white text-xl font-black shadow ${t.atk.s === 1 || t.atk.s === 2 ? 'text-red-600' : 'text-neutral-900'}`}>{label(t.atk)}{t.atk.s === s.trump ? '★' : ''}</span>
            {t.def && <span className={`absolute left-3 top-4 grid h-24 w-16 rotate-6 place-items-center rounded-lg bg-white text-xl font-black shadow ring-2 ring-emerald-400 ${t.def.s === 1 || t.def.s === 2 ? 'text-red-600' : 'text-neutral-900'}`}>{label(t.def)}{t.def.s === s.trump ? '★' : ''}</span>}
          </span>
        ))}
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-bold">Your hand ({s.hands[0].length}){out(s, 0) ? ' — you are out, Olga plays on! 🎉' : ''}</span>
        {myTurn && s.phase === 'defend' && <button type="button" className="btn-primary !px-4 !py-1.5" onClick={take}>Take all</button>}
        {myTurn && (s.phase === 'throw' || s.phase === 'takeThrow') && <button type="button" className="btn-primary !px-4 !py-1.5" onClick={pass}>Pass throw</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={() => { sRef.current = fresh(s.round + 1, s.wins); sync(); }}>Next round ▶</button>}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="Your hand">
        {s.hands[0].map((c, i) => (
          <button key={i} type="button" disabled={!playable(c)} onClick={() => playCard(0, i)}
            aria-label={`Play ${label(c)}`}
            className={`h-20 w-14 rounded-lg bg-white text-lg font-black shadow transition ${c.s === 1 || c.s === 2 ? 'text-red-600' : 'text-neutral-900'} ${playable(c) ? 'ring-2 ring-rose-500 hover:-translate-y-1' : 'opacity-70'}`}>
            {label(c)}{c.s === s.trump ? <span className="block text-xs">★ trump</span> : ''}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Partnership rules: partners sit opposite and never attack or throw in on each other. Only the attacking pair throws in; the defender defends alone. First pair out wins!</p>
    </div>
  );
}
