import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Durak Duo: 2 vs 2 partner Podkidnoy Durak (streamlined house rules,
// labelled in-game). You + CPU partner vs two CPU rivals, 36-card deck,
// 6 cards each. The attacker attacks the player on their left; the
// defender beats each card with a higher card of the same suit or a
// trump. Once everything is beaten, everyone except the defender and
// the defender's partner may throw in matching ranks, one at a time.
// Defender who takes picks up the table and is skipped as next attacker.
// Hands refill to 6, defender last. When the deck is gone, empty hands
// go out — first team with both players out wins; last player holding
// cards loses for their team.
interface Card { r: number; s: number; id: string }
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', '', '', '', '', '', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const NAMES = ['You', 'Rival A', 'Partner', 'Rival B'];
const label = (c: Card) => `${RANKS[c.r]}${SUITS[c.s]}`;
const red = (c: Card) => c.s === 1 || c.s === 2;
const team = (seat: number) => seat % 2;

function shuffledDeck(): Card[] {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 6; r <= 14; r++) deck.push({ r, s, id: `${r}-${s}` });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return deck;
}
const sortHand = (h: Card[], trump: number) =>
  [...h].sort((a, b) => (a.s === trump ? 1 : 0) - (b.s === trump ? 1 : 0) || a.s - b.s || a.r - b.r);
const canBeat = (def: Card, atk: Card, trump: number) =>
  (def.s === atk.s && def.r > atk.r) || (def.s === trump && atk.s !== trump);
const cost = (c: Card, trump: number) => c.r + (c.s === trump ? 30 : 0);

interface Pair { atk: Card; def: Card | null }
interface G {
  deck: Card[]; trump: number; trumpCard: Card; hands: Card[][]; table: Pair[];
  attacker: number; phase: 'attack' | 'defend' | 'throw' | 'over';
  throwQueue: number[]; throwPasses: number; boutLimit: number;
  winner: -1 | 0 | 1; plays: number; discard: number; message: string;
}
const defenderOf = (g: G) => {
  for (let k = 1; k <= 4; k++) { const s = (g.attacker + k) % 4; if (g.hands[s].length || g.deck.length) return s; }
  return (g.attacker + 1) % 4;
};
const openPairs = (g: G) => g.table.filter((p) => !p.def);
const tableRanks = (g: G) => new Set(g.table.flatMap((p) => (p.def ? [p.atk.r, p.def.r] : [p.atk.r])));

function newGame(): G {
  const deck = shuffledDeck();
  const trumpCard = deck[deck.length - 1];
  const trump = trumpCard.s;
  const hands = [0, 1, 2, 3].map(() => sortHand(deck.splice(0, 6), trump));
  let attacker = 0; let low = 99;
  hands.forEach((h, i) => { const m = Math.min(...h.filter((c) => c.s === trump).map((c) => c.r), 99); if (m < low) { low = m; attacker = i; } });
  return {
    deck, trump, trumpCard, hands, table: [], attacker, phase: 'attack',
    throwQueue: [], throwPasses: 0, boutLimit: 6, winner: -1, plays: 0, discard: 0,
    message: `${NAMES[attacker]} attack${attacker === 0 ? '' : 's'} first (lowest trump). ${NAMES[(attacker + 1) % 4]} defend${(attacker + 1) % 4 === 0 ? '' : 's'}.`,
  };
}
function checkEnd(g: G): boolean {
  if (g.deck.length) return false;
  const out = g.hands.map((h) => h.length === 0);
  if (out[0] && out[2]) { g.winner = 0; g.phase = 'over'; g.message = '🏆 You and Partner are both out — your team wins! The rivals are the Duraks.'; return true; }
  if (out[1] && out[3]) { g.winner = 1; g.phase = 'over'; g.message = '🃏 Both rivals are out — your team loses. Rematch?'; return true; }
  const holders = [0, 1, 2, 3].filter((i) => !out[i]);
  if (holders.length === 1) {
    g.winner = (1 - team(holders[0])) as 0 | 1; g.phase = 'over';
    g.message = g.winner === 0 ? `🏆 ${NAMES[holders[0]]} is left holding cards — your team wins!` : `🃏 ${NAMES[holders[0]]} is left holding cards — your team loses.`;
    return true;
  }
  return false;
}
function resolveBout(g: G, took: boolean) {
  const def = defenderOf(g);
  const cards = g.table.flatMap((p) => (p.def ? [p.atk, p.def] : [p.atk]));
  if (took) {
    g.hands[def] = sortHand([...g.hands[def], ...cards], g.trump);
    g.message = `${NAMES[def]} took ${cards.length} cards and ${def === 0 ? 'are' : 'is'} skipped.`;
  } else {
    g.discard += cards.length;
    g.message = `${NAMES[def]} beat every attack!`;
  }
  g.table = []; g.throwQueue = []; g.throwPasses = 0;
  // refill: attacker first, then clockwise, defender last
  const order = [g.attacker, (g.attacker + 1) % 4, (g.attacker + 2) % 4, (g.attacker + 3) % 4]
    .sort((a, b) => (a === def ? 1 : 0) - (b === def ? 1 : 0));
  for (const p of order) while (g.hands[p].length < 6 && g.deck.length) g.hands[p].push(g.deck.shift()!);
  g.hands = g.hands.map((h) => sortHand(h, g.trump));
  if (checkEnd(g)) return;
  // next attacker: defender if beaten, player after defender if took
  let next = took ? (def + 1) % 4 : def;
  while (!g.hands[next].length) next = (next + 1) % 4;
  g.attacker = next;
  g.phase = 'attack';
  g.boutLimit = Math.min(6, g.hands[defenderOf(g)].length || 6);
  g.message += ` ${NAMES[next]} to attack ${NAMES[defenderOf(g)]}.`;
}
function startThrow(g: G) {
  const def = defenderOf(g);
  const partner = (def + 2) % 4;
  g.throwQueue = [0, 1, 2, 3].map((k) => (g.attacker + k) % 4)
    .filter((s) => s !== def && s !== partner && g.hands[s].length);
  g.throwPasses = 0;
  g.phase = 'throw';
  g.message = 'All beaten! Throw-ins: matching ranks only (defender’s partner sits out).';
  if (!g.throwQueue.length || g.table.length >= g.boutLimit) resolveBout(g, false);
}
function afterDefence(g: G) {
  if (openPairs(g).length) { g.phase = 'defend'; return; }
  startThrow(g);
}

export default function DurakDuo() {
  const [g, setG] = useState<G>(newGame);
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('durak-duo-wins');
  const winsRef = useRef(best);
  const countedRef = useRef(false);
  const gRef = useRef(g); gRef.current = g;

  const reset = useCallback(() => { setG(newGame()); setPaused(false); countedRef.current = false; }, []);
  const apply = useCallback((fn: (d: G) => void) => {
    setG((prev) => {
      const d: G = { ...prev, deck: [...prev.deck], hands: prev.hands.map((h) => [...h]), table: prev.table.map((p) => ({ ...p })), throwQueue: [...prev.throwQueue] };
      fn(d);
      if (d.winner === 0 && !countedRef.current) { countedRef.current = true; winsRef.current += 1; submit(winsRef.current); sfx.win(); }
      else if (d.winner === 1) sfx.over();
      return d;
    });
  }, [submit]);

  const actor = g.phase === 'attack' ? g.attacker : g.phase === 'defend' ? defenderOf(g) : g.phase === 'throw' ? g.throwQueue[0] : -1;
  const myTurn = actor === 0 && !paused && g.winner === -1;

  const playCard = (seat: number, card: Card) => apply((d) => {
    d.hands[seat] = d.hands[seat].filter((c) => c.id !== card.id);
    d.plays++;
    if (d.phase === 'defend') {
      const pair = d.table.find((p) => !p.def && canBeat(card, p.atk, d.trump));
      if (pair) { pair.def = card; d.message = `${NAMES[seat]} beat ${label(pair.atk)} with ${label(card)}.`; }
      afterDefence(d);
    } else {
      d.table.push({ atk: card, def: null });
      d.message = d.phase === 'throw' ? `${NAMES[seat]} threw in ${label(card)}!` : `${NAMES[seat]} attack${seat === 0 ? '' : 's'} with ${label(card)}.`;
      if (d.phase === 'attack') d.phase = 'defend';
      else { d.throwPasses = 0; d.phase = 'defend'; }
    }
  });
  const take = (_seat: number) => apply((d) => { d.plays++; resolveBout(d, true); });
  const passThrow = (seat: number) => apply((d) => {
    d.throwQueue = [...d.throwQueue.slice(1), seat];
    d.throwPasses++;
    if (d.throwPasses >= d.throwQueue.length || d.table.length >= d.boutLimit) resolveBout(d, false);
    else d.message = `${NAMES[seat]} pass${seat === 0 ? '' : 'es'}. ${NAMES[d.throwQueue[0]]} may throw in.`;
  });

  const tapHand = (card: Card) => {
    if (!myTurn) return;
    if (g.phase === 'attack') { playCard(0, card); sfx.click(); return; }
    if (g.phase === 'defend') {
      if (openPairs(g).some((p) => canBeat(card, p.atk, g.trump))) { playCard(0, card); sfx.score(); }
      else setG((p) => ({ ...p, message: `${label(card)} cannot beat any attack. Trump is ${SUITS[g.trump]}.` }));
      return;
    }
    if (g.phase === 'throw') {
      if (tableRanks(g).has(card.r) && g.table.length < g.boutLimit) { playCard(0, card); sfx.click(); }
      else setG((p) => ({ ...p, message: 'Throw-ins must match a rank already on the table.' }));
    }
  };

  // CPU driver
  useEffect(() => {
    if (paused || g.winner !== -1 || actor === 0 || actor === -1) return;
    const t = window.setTimeout(() => {
      const cur = gRef.current;
      if (cur.winner !== -1) return;
      const seat = cur.phase === 'attack' ? cur.attacker : cur.phase === 'defend' ? defenderOf(cur) : cur.throwQueue[0];
      if (seat === 0 || seat === undefined) return;
      const hand = [...cur.hands[seat]].sort((a, b) => cost(a, cur.trump) - cost(b, cur.trump));
      if (cur.phase === 'attack') {
        if (hand.length) playCard(seat, hand[0]);
      } else if (cur.phase === 'defend') {
        const open = openPairs(cur);
        const options = hand.filter((c) => open.some((p) => canBeat(c, p.atk, cur.trump)));
        const pricey = options.length && options[0].s === cur.trump && options[0].r >= 13 && cur.table.length <= 1 && cur.deck.length > 10;
        if (!options.length || pricey) take(seat); else playCard(seat, options[0]);
      } else {
        const ranks = tableRanks(cur);
        const options = hand.filter((c) => ranks.has(c.r) && cost(c, cur.trump) < 24);
        if (options.length && cur.table.length < cur.boutLimit && Math.random() < 0.85) playCard(seat, options[0]);
        else passThrow(seat);
      }
      sfx.click();
    }, 760);
    return () => window.clearTimeout(t);
  }, [g, paused, actor]); // eslint-disable-line

  useKeys((e) => {
    if ((e.key === 't' || e.key === 'T') && myTurn && g.phase === 'defend') take(0);
    if ((e.key === 'p' || e.key === 'P') && myTurn && g.phase === 'throw') passThrow(0);
    const n = Number(e.key);
    if (n >= 1 && n <= g.hands[0].length) tapHand(g.hands[0][n - 1]);
  }, [g, paused, myTurn]); // eslint-disable-line

  const def = defenderOf(g);
  const renderCard = (c: Card, opts: { back?: boolean; small?: boolean; highlight?: boolean; onClick?: () => void } = {}) => (
    <button key={c.id} type="button" onClick={opts.onClick} aria-label={opts.back ? 'Face-down card' : label(c)}
      className={`${opts.small ? 'h-12 w-9 text-xs' : 'h-[4.5rem] w-12 text-base'} shrink-0 rounded-lg border font-black shadow transition ${opts.back ? 'border-indigo-300 bg-[repeating-linear-gradient(45deg,#4338ca,#4338ca_6px,#3730a3_6px,#3730a3_12px)] text-transparent' : 'border-neutral-300 bg-white'} ${red(c) && !opts.back ? 'text-red-600' : 'text-neutral-900'} ${opts.highlight ? 'ring-4 ring-emerald-400 -translate-y-1.5' : ''} ${opts.onClick ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'}`}>
      {opts.back ? '🂠' : <>{RANKS[c.r]}<br />{SUITS[c.s]}{c.s === g.trump && <span className="block text-[9px] text-amber-500">★</span>}</>}
    </button>
  );
  const seatBox = (seat: number) => (
    <div className={`rounded-xl border p-2 text-center ${actor === seat ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40' : 'border-neutral-200 dark:border-neutral-800'}`}>
      <p className="text-xs font-black">{seat === 2 ? '🤝 ' : seat === 0 ? '🧑 ' : '😈 '}{NAMES[seat]}{seat === g.attacker && g.phase !== 'over' ? ' ⚔️' : ''}{seat === def && g.phase !== 'over' ? ' 🛡️' : ''}</p>
      <div className="mt-1 flex justify-center gap-0.5 overflow-hidden">
        {g.hands[seat].slice(0, 10).map((c) => renderCard(c, { back: true, small: true }))}
        {!g.hands[seat].length && <span className="text-xs font-bold text-emerald-600">OUT ✓</span>}
      </div>
      <p className="mt-1 text-[11px] opacity-70">{g.hands[seat].length} cards</p>
    </div>
  );

  return (
    <div data-testid="durak-duo-board" data-phase={g.phase} data-plays={g.plays} data-hand={g.hands[0].length}
      data-deck={g.deck.length} data-table={g.table.length} data-winner={g.winner} data-actor={actor}>
      <Hud items={[['Trump', `${SUITS[g.trump]} ${label(g.trumpCard)}`], ['Deck', g.deck.length], ['Discard', g.discard], ['Team wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={reset}><RotateCcw size={16} /> New game</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{paused ? '⏸ Paused' : g.message}</p>
      <div className="mx-auto grid max-w-2xl grid-cols-3 gap-2">
        <div>{seatBox(1)}</div><div>{seatBox(2)}</div><div>{seatBox(3)}</div>
      </div>
      <div className="mx-auto mt-2 flex min-h-36 max-w-2xl flex-wrap items-center justify-center gap-3 rounded-2xl bg-emerald-800/90 p-4 dark:bg-emerald-950" aria-label="Table">
        {g.table.length === 0 && <span className="text-sm font-semibold text-emerald-100/80">{g.winner !== -1 ? 'Game over' : `${NAMES[g.attacker]} to attack ${NAMES[def]}`}</span>}
        {g.table.map((p) => (
          <span key={p.atk.id} className="relative inline-flex">
            {renderCard(p.atk, { highlight: !p.def })}
            {p.def && <span className="absolute -right-4 top-3 rotate-12">{renderCard(p.def)}</span>}
            {p.def && <span className="w-4" aria-hidden />}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {myTurn && g.phase === 'defend' && <button type="button" className="btn-primary" onClick={() => take(0)}>Take all cards (T)</button>}
        {myTurn && g.phase === 'throw' && <button type="button" className="btn-primary" onClick={() => passThrow(0)}>Pass throw-in (P)</button>}
        {g.winner !== -1 && <button type="button" className="btn-primary" onClick={reset}>Play again</button>}
      </div>
      <p className="mt-2 text-center text-xs font-bold opacity-70">🧑 You {g.attacker === 0 && g.phase !== 'over' ? '⚔️ attacking' : def === 0 && g.phase !== 'over' ? '🛡️ defending' : ''} · {g.hands[0].length} cards</p>
      <div className="mt-1 flex items-end justify-center gap-1 overflow-x-auto px-1 pb-2 pt-3" aria-label="Your hand">
        {g.hands[0].map((c) => renderCard(c, {
          onClick: () => tapHand(c),
          highlight: myTurn && (g.phase === 'attack' || (g.phase === 'throw' && tableRanks(g).has(c.r)) || (g.phase === 'defend' && openPairs(g).some((p) => canBeat(c, p.atk, g.trump)))),
        }))}
        {!g.hands[0].length && <span className="text-sm font-bold text-emerald-600">You are out — cheer for Partner! 🎉</span>}
      </div>
      <p className="text-center text-xs opacity-65">2v2 partner Podkidnoy (streamlined): beat attacks with a higher same-suit card or trump ★. Throw-ins match table ranks; defender’s partner sits out. First team both out wins.</p>
    </div>
  );
}
