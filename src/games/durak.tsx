import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Durak (Russian card game), 2 players, 36-card deck (6–Ace). The attacker
// plays attack cards; the defender must beat each with a higher card of the
// same suit or any trump. Extra attacks may be thrown in matching ranks on
// the table (max = defender's hand at bout start, ≤6). Defender who cannot
// or will not beat takes every table card and the attacker attacks again.
// Beaten bouts are discarded and roles swap. Hands refill to 6 (attacker
// first); the trump card is drawn last. When the deck is gone, whoever
// empties their hand wins — the other is the Durak (fool).
interface Card { r: number; s: number; id: string }
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', '', '', '', '', '', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const label = (c: Card) => `${RANKS[c.r]}${SUITS[c.s]}`;
const red = (c: Card) => c.s === 1 || c.s === 2;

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
const cardCost = (c: Card, trump: number) => c.r + (c.s === trump ? 30 : 0);

interface Pair { atk: Card; def: Card | null }
interface GState {
  deck: Card[]; trump: number; trumpCard: Card;
  hands: [Card[], Card[]]; table: Pair[]; attacker: 0 | 1; boutLimit: number;
  winner: -1 | 0 | 1 | 2; // -1 playing, 0 you, 1 cpu, 2 draw
  message: string; discard: number;
}

function newGame(): GState {
  const deck = shuffledDeck();
  const trumpCard = deck[deck.length - 1];
  const trump = trumpCard.s;
  const hands: [Card[], Card[]] = [sortHand(deck.splice(0, 6), trump), sortHand(deck.splice(0, 6), trump)];
  // Player holding the lowest trump attacks first (standard); else you start.
  const lowTrump = (h: Card[]) => Math.min(...h.filter((c) => c.s === trump).map((c) => c.r), 99);
  const attacker: 0 | 1 = lowTrump(hands[1]) < lowTrump(hands[0]) ? 1 : 0;
  return {
    deck, trump, trumpCard, hands, table: [], attacker,
    boutLimit: 6, winner: -1, discard: 0,
    message: attacker === 0 ? 'You attack first (lowest trump). Tap a card to attack!' : 'CPU attacks first (lowest trump). Beat its cards or take them.',
  };
}

function drawUp(g: GState) {
  const order: (0 | 1)[] = [g.attacker, (1 - g.attacker) as 0 | 1];
  for (const p of order) while (g.hands[p].length < 6 && g.deck.length) g.hands[p].push(g.deck.shift()!);
  g.hands = [sortHand(g.hands[0], g.trump), sortHand(g.hands[1], g.trump)];
}
function checkEnd(g: GState): boolean {
  if (g.deck.length) return false;
  const [a, b] = [g.hands[0].length, g.hands[1].length];
  if (a === 0 && b === 0) { g.winner = 2; g.message = '🤝 Both hands empty — a draw! Nobody is the Durak.'; return true; }
  if (a === 0) { g.winner = 0; g.message = '🏆 You emptied your hand — the CPU is the Durak!'; return true; }
  if (b === 0) { g.winner = 1; g.message = '🃏 The CPU emptied its hand — you are the Durak. Rematch?'; return true; }
  return false;
}
function resolveBout(g: GState, defenderTook: boolean) {
  const defender = (1 - g.attacker) as 0 | 1;
  const tableCards = g.table.flatMap((p) => (p.def ? [p.atk, p.def] : [p.atk]));
  if (defenderTook) {
    g.hands[defender] = sortHand([...g.hands[defender], ...tableCards], g.trump);
    g.message = defender === 0 ? `You took ${tableCards.length} cards. CPU attacks again.` : `CPU took ${tableCards.length} cards. Attack again!`;
  } else {
    g.discard += tableCards.length;
    g.attacker = defender;
    g.message = defender === 0 ? 'You beat every attack! Now you attack.' : 'CPU beat every attack. It attacks now — defend!';
  }
  g.table = [];
  drawUp(g);
  g.boutLimit = Math.min(6, g.hands[(1 - g.attacker) as 0 | 1].length);
  checkEnd(g);
}
const undefended = (g: GState) => g.table.filter((p) => !p.def);
const tableRanks = (g: GState) => new Set(g.table.flatMap((p) => (p.def ? [p.atk.r, p.def.r] : [p.atk.r])));
function legalAttacks(g: GState, who: 0 | 1): Card[] {
  if (g.table.length >= g.boutLimit) return [];
  if (!g.table.length) return g.hands[who];
  const ranks = tableRanks(g);
  return g.hands[who].filter((c) => ranks.has(c.r));
}

export default function Durak() {
  const [g, setG] = useState<GState>(newGame);
  const [selected, setSelected] = useState<string | null>(null);
  const [level, setLevel] = useState(2);
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('durak-wins');
  const winsRef = useRef(best);
  const gRef = useRef(g); gRef.current = g;
  const countedRef = useRef(false);

  const reset = useCallback((lv = level) => {
    setLevel(lv); setG(newGame()); setSelected(null); setPaused(false); countedRef.current = false;
  }, [level]);

  const apply = useCallback((fn: (draft: GState) => void) => {
    setG((prev) => {
      const draft: GState = {
        ...prev, deck: [...prev.deck], hands: [[...prev.hands[0]], [...prev.hands[1]]],
        table: prev.table.map((p) => ({ ...p })),
      };
      fn(draft);
      if (draft.winner === 0 && !countedRef.current) {
        countedRef.current = true; winsRef.current += 1; submit(winsRef.current); sfx.win();
      } else if (draft.winner === 1) sfx.over();
      return draft;
    });
  }, [submit]);

  const playerAttack = (card: Card) => {
    apply((d) => {
      d.hands[0] = d.hands[0].filter((c) => c.id !== card.id);
      d.table.push({ atk: card, def: null });
      d.message = `You attacked with ${label(card)}. CPU must beat it…`;
    });
    setSelected(null); sfx.click();
  };
  const playerBeat = (card: Card, pairIdx: number) => {
    apply((d) => {
      d.hands[0] = d.hands[0].filter((c) => c.id !== card.id);
      d.table[pairIdx].def = card;
      d.message = undefended(d).length ? 'Beat the next attack too!' : 'All beaten — CPU may throw in more…';
    });
    setSelected(null); sfx.score();
  };
  const playerTake = () => { apply((d) => resolveBout(d, true)); setSelected(null); sfx.hit(); };
  const playerDone = () => { apply((d) => resolveBout(d, false)); setSelected(null); sfx.click(); };

  const tapHand = (card: Card) => {
    if (paused || g.winner !== -1) return;
    if (g.attacker === 1 && !undefended(g).length) return; // CPU still to throw in / finish
    if (g.attacker === 0) {
      if (legalAttacks(g, 0).some((c) => c.id === card.id)) playerAttack(card);
      else setG((p) => ({ ...p, message: g.table.length >= g.boutLimit ? 'Attack limit reached — press Done.' : 'Throw-ins must match a rank already on the table.' }));
      return;
    }
    // defender: select card, then tap an undefended attack (or auto if unique)
    const targets = g.table.map((p, i) => ({ p, i })).filter(({ p }) => !p.def && canBeat(card, p.atk, g.trump));
    if (!targets.length) { setG((p) => ({ ...p, message: `${label(card)} cannot beat any attack. Trump is ${SUITS[g.trump]}.` })); return; }
    if (targets.length === 1) playerBeat(card, targets[0].i);
    else setSelected(card.id);
  };
  const tapTable = (i: number) => {
    if (!selected || g.attacker !== 1) return;
    const card = g.hands[0].find((c) => c.id === selected);
    if (card && !g.table[i].def && canBeat(card, g.table[i].atk, g.trump)) playerBeat(card, i);
  };

  // CPU driver
  useEffect(() => {
    if (paused || g.winner !== -1) return;
    const cpuAttacker = g.attacker === 1;
    const open = undefended(g);
    const cpuMustAct = cpuAttacker ? open.length === 0 : open.length > 0;
    if (!cpuMustAct) return;
    const t = window.setTimeout(() => {
      const cur = gRef.current;
      if (cur.winner !== -1) return;
      apply((d) => {
        if (d.attacker === 1) {
          // CPU attacks / throws in
          const options = legalAttacks(d, 1).sort((a, b) => cardCost(a, d.trump) - cardCost(b, d.trump));
          const throwIn = d.table.length > 0;
          const eager = level === 3 || (level === 2 && Math.random() < 0.75) || Math.random() < 0.4;
          if (options.length && (!throwIn || (eager && cardCost(options[0], d.trump) < 24))) {
            const card = options[0];
            d.hands[1] = d.hands[1].filter((c) => c.id !== card.id);
            d.table.push({ atk: card, def: null });
            d.message = throwIn ? `CPU threw in ${label(card)}! Beat it or take all.` : `CPU attacks with ${label(card)}. Beat it!`;
            sfx.click();
          } else resolveBout(d, false);
        } else {
          // CPU defends the first open attack
          const pair = d.table.find((p) => !p.def)!;
          const options = d.hands[1].filter((c) => canBeat(c, pair.atk, d.trump))
            .sort((a, b) => cardCost(a, d.trump) - cardCost(b, d.trump));
          const takeInstead = !options.length
            || (level === 1 && Math.random() < 0.18)
            || (options[0].s === d.trump && options[0].r >= 13 && d.table.length <= 1 && d.deck.length > 12 && level !== 3);
          if (takeInstead) { resolveBout(d, true); sfx.score(); }
          else {
            const card = options[0];
            d.hands[1] = d.hands[1].filter((c) => c.id !== card.id);
            pair.def = card;
            d.message = undefended(d).length ? 'CPU is defending…' : 'CPU beat it. Throw in a matching rank or press Done.';
            sfx.click();
          }
        }
      });
    }, 780);
    return () => window.clearTimeout(t);
  }, [g, paused, level, apply]);

  useKeys((e) => {
    if (e.key === 't' || e.key === 'T') { if (g.attacker === 1 && undefended(g).length) playerTake(); }
    if (e.key === 'd' || e.key === 'D' || e.key === 'Enter') {
      if (g.attacker === 0 && g.table.length && !undefended(g).length) playerDone();
    }
    const n = Number(e.key);
    if (n >= 1 && n <= g.hands[0].length) tapHand(g.hands[0][n - 1]);
  }, [g, paused]);

  const open = undefended(g);
  const myLegal = g.attacker === 0 ? new Set(legalAttacks(g, 0).map((c) => c.id)) : new Set<string>();
  const canTake = g.attacker === 1 && open.length > 0 && g.winner === -1;
  const canDone = g.attacker === 0 && g.table.length > 0 && open.length === 0 && g.winner === -1;

  const renderCard = (c: Card, opts: { back?: boolean; small?: boolean; highlight?: boolean; dim?: boolean; onClick?: () => void; testId?: string }) => (
    <button key={c.id} type="button" data-card={opts.testId ?? c.id} onClick={opts.onClick}
      aria-label={opts.back ? 'Face-down card' : label(c)}
      className={`${opts.small ? 'h-14 w-10 text-sm' : 'h-[4.5rem] w-12 text-base'} shrink-0 rounded-lg border font-black shadow transition ${opts.back ? 'border-indigo-300 bg-[repeating-linear-gradient(45deg,#4338ca,#4338ca_6px,#3730a3_6px,#3730a3_12px)] text-transparent' : 'border-neutral-300 bg-white'} ${red(c) && !opts.back ? 'text-red-600' : 'text-neutral-900'} ${opts.highlight ? 'ring-4 ring-emerald-400 -translate-y-1.5' : ''} ${selected === c.id ? 'ring-4 ring-violet-500 -translate-y-2' : ''} ${opts.dim ? 'opacity-55' : ''} ${opts.onClick ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'}`}>
      {opts.back ? '🂠' : <>{RANKS[c.r]}<br />{SUITS[c.s]}{c.s === g.trump && <span className="block text-[9px] text-amber-500">★</span>}</>}
    </button>
  );

  return (
    <div data-testid="durak-board" data-hand={g.hands[0].length} data-cpu={g.hands[1].length}
      data-deck={g.deck.length} data-table={g.table.length} data-attacker={g.attacker} data-discard={g.discard} data-winner={g.winner}>
      <Hud items={[['Trump', `${SUITS[g.trump]} ${label(g.trumpCard)}`], ['Deck', g.deck.length], ['CPU cards', g.hands[1].length], ['Discard', g.discard], ['Wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => reset()}><RotateCcw size={16} /> New game</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Difficulty">
        {['Easy', 'Medium', 'Hard'].map((name, i) => (
          <button key={name} type="button" aria-pressed={level === i + 1} onClick={() => reset(i + 1)} className={`chip ${level === i + 1 ? 'chip-active' : ''}`}>{name}</button>
        ))}
      </div>
      <p className="mb-3 text-center text-sm font-medium" role="status">{paused ? '⏸ Paused' : g.message}</p>

      <div className="mb-2 flex items-center justify-center gap-1 overflow-x-auto px-1 py-2" aria-label="CPU hand">
        {g.hands[1].map((c) => renderCard(c, { back: true, small: true }))}
        {g.hands[1].length === 0 && <span className="text-sm opacity-60">CPU hand empty</span>}
      </div>

      <div className="mx-auto flex min-h-36 max-w-2xl flex-wrap items-center justify-center gap-3 rounded-2xl bg-emerald-800/90 p-4 dark:bg-emerald-950" aria-label="Table">
        {g.table.length === 0 && <span className="text-sm font-semibold text-emerald-100/80">{g.winner !== -1 ? 'Game over' : g.attacker === 0 ? 'Your attack — tap a card below' : 'CPU to attack…'}</span>}
        {g.table.map((p, i) => (
          <span key={p.atk.id} className="relative inline-flex" data-pair={i}>
            {renderCard(p.atk, { highlight: !p.def && g.attacker === 1, onClick: () => tapTable(i) })}
            {p.def && <span className="absolute -right-4 top-3 rotate-12">{renderCard(p.def, {})}</span>}
            {p.def && <span className="w-4" aria-hidden />}
          </span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {canTake && <button type="button" className="btn-primary" onClick={playerTake}>Take all cards (T)</button>}
        {canDone && <button type="button" className="btn-primary" onClick={playerDone}>Done attacking (D)</button>}
        {g.winner !== -1 && <button type="button" className="btn-primary" onClick={() => reset()}>Play again</button>}
      </div>

      <div className="mt-2 flex items-end justify-center gap-1 overflow-x-auto px-1 pb-2 pt-3" aria-label="Your hand">
        {g.hands[0].map((c) => renderCard(c, {
          onClick: () => tapHand(c),
          highlight: g.attacker === 0 && myLegal.has(c.id),
          dim: g.attacker === 0 && g.table.length > 0 && !myLegal.has(c.id),
        }))}
        {g.hands[0].length === 0 && <span className="text-sm opacity-60">Your hand is empty</span>}
      </div>
      <p className="text-center text-xs opacity-65">★ = trump suit. Beat attacks with a higher card of the same suit, or any trump. Throw-ins must match a rank on the table. Keys 1–9 play cards.</p>
    </div>
  );
}
