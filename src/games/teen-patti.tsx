import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coins, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Teen Patti (seen-hand table) vs 3 CPUs. Everyone antes the boot, then up
// to three betting rounds of call / raise (double) / fold. Hand ranks are
// the real ones: Trail > Pure Sequence > Sequence > Colour > Pair > High,
// with A-2-3 the second-best sequence. Simplified all-ins (no side pots)
// are labelled in the UI. Chips persist across hands; best = peak chips.
interface Card { r: number; s: number; id: string }
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const NAMES = ['You', 'Aisha', 'Rohan', 'Meera'];
const label = (c: Card) => `${RANKS[c.r]}${SUITS[c.s]}`;

export function handValue(cards: Card[]): { score: number; name: string } {
  const ranks = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  const uniq = [...new Set(ranks)];
  let seqVal = 0;
  if (uniq.length === 3) {
    if (ranks[0] === 14 && ranks[1] === 13 && ranks[2] === 12) seqVal = 14;
    else if (ranks[0] === 14 && ranks[1] === 3 && ranks[2] === 2) seqVal = 13;
    else if (ranks[0] - ranks[1] === 1 && ranks[1] - ranks[2] === 1) seqVal = ranks[0] - 1;
  }
  const tie = ranks[0] * 225 + ranks[1] * 15 + ranks[2];
  if (uniq.length === 1) return { score: 500000 + ranks[0] * 100, name: `Trail of ${RANKS[ranks[0]]}s` };
  if (seqVal && flush) return { score: 400000 + seqVal * 100, name: 'Pure Sequence' };
  if (seqVal) return { score: 300000 + seqVal * 100, name: 'Sequence' };
  if (flush) return { score: 200000 + tie, name: 'Colour' };
  if (uniq.length === 2) {
    const pair = ranks[0] === ranks[1] ? ranks[0] : ranks[1];
    const kicker = ranks.find((r) => r !== pair) ?? 0;
    return { score: 100000 + pair * 100 + kicker, name: `Pair of ${RANKS[pair]}s` };
  }
  return { score: tie, name: `${RANKS[ranks[0]]} high` };
}

interface G {
  chips: number[]; hands: Card[][]; folded: boolean[]; pot: number;
  round: number; target: number; contrib: number[]; turn: number;
  acted: boolean[]; phase: 'betting' | 'showdown' | 'over';
  message: string; winner: number; handNo: number; lastAction: string[];
}
function deal(chips: number[], boot: number, handNo: number): G {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) deck.push({ r, s, id: `${r}-${s}` });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const nextChips = chips.map((c, i) => (i > 0 && c < boot ? 1000 : c));
  const hands = [0, 1, 2, 3].map(() => deck.splice(0, 3).sort((a, b) => b.r - a.r));
  let pot = 0;
  for (let i = 0; i < 4; i++) { const ante = Math.min(boot, nextChips[i]); nextChips[i] -= ante; pot += ante; }
  return {
    chips: nextChips, hands, folded: [false, false, false, false], pot,
    round: 1, target: boot, contrib: [0, 0, 0, 0], turn: 0,
    acted: [false, false, false, false], phase: 'betting', winner: -1, handNo,
    message: `Hand ${handNo}: everyone antes ${boot}. Your move — call ${boot}, raise, or fold.`,
    lastAction: ['Ante', 'Ante', 'Ante', 'Ante'],
  };
}
const active = (g: G) => [0, 1, 2, 3].filter((i) => !g.folded[i]);
function clone(g: G): G {
  return { ...g, chips: [...g.chips], folded: [...g.folded], contrib: [...g.contrib], acted: [...g.acted], lastAction: [...g.lastAction] };
}
function finish(g: G, boot: number) {
  const alive = active(g);
  let winner = alive[0];
  if (alive.length > 1) {
    winner = alive.reduce((best, i) => (handValue(g.hands[i]).score > handValue(g.hands[best]).score ? i : best), alive[0]);
  }
  g.winner = winner;
  g.chips[winner] += g.pot;
  const hv = handValue(g.hands[winner]);
  g.phase = g.chips[0] <= 0 ? 'over' : 'showdown';
  g.message = alive.length === 1
    ? `${NAMES[winner]} win${winner === 0 ? '' : 's'} ${g.pot} chips — everyone else folded.`
    : `${NAMES[winner]} win${winner === 0 ? '' : 's'} ${g.pot} chips with ${hv.name} (${g.hands[winner].map(label).join(' ')}).`;
  if (g.phase === 'over') g.message += ' You are out of chips — restart the table.';
  g.pot = 0;
  void boot;
}
function advance(g: G, boot: number) {
  const alive = active(g);
  if (alive.length <= 1) { finish(g, boot); return; }
  // Next player who still owes a decision this round.
  for (let step = 1; step <= 4; step++) {
    const i = (g.turn + step) % 4;
    if (!g.folded[i] && (!g.acted[i] || g.contrib[i] < g.target) && g.chips[i] > 0) { g.turn = i; return; }
  }
  // Round complete.
  if (g.round >= 3) { finish(g, boot); return; }
  g.round += 1;
  g.target = boot;
  g.contrib = [0, 0, 0, 0];
  g.acted = [false, false, false, false];
  g.turn = alive.find((i) => g.chips[i] > 0) ?? alive[0];
  g.message = `Round ${g.round} of 3 — bet is ${boot} again. ${g.turn === 0 ? 'Your move.' : `${NAMES[g.turn]} to act.`}`;
  if (alive.every((i) => g.chips[i] <= 0)) finish(g, boot);
}
function act(g0: G, boot: number, action: 'call' | 'raise' | 'fold'): G {
  const g = clone(g0);
  const i = g.turn;
  if (action === 'fold') {
    g.folded[i] = true; g.acted[i] = true; g.lastAction[i] = 'Folded';
    g.message = `${NAMES[i]} fold${i === 0 ? '' : 's'}.`;
  } else {
    if (action === 'raise') g.target = Math.min(g.target * 2, boot * 16);
    const owe = Math.max(0, g.target - g.contrib[i]);
    const pay = Math.min(owe, g.chips[i]);
    g.chips[i] -= pay; g.contrib[i] += pay; g.pot += pay; g.acted[i] = true;
    g.lastAction[i] = action === 'raise' ? `Raised to ${g.target}` : pay < owe ? `All-in ${pay}` : `Called ${pay}`;
    g.message = `${NAMES[i]} ${action === 'raise' ? `raise${i === 0 ? '' : 's'} the bet to ${g.target}` : `call${i === 0 ? '' : 's'} ${pay}`}. Pot ${g.pot}.`;
    if (action === 'raise') g.acted = g.acted.map((a, j) => (j === i ? true : g.folded[j] ? a : false));
  }
  advance(g, boot);
  return g;
}
function cpuAction(g: G, boot: number): 'call' | 'raise' | 'fold' {
  const i = g.turn;
  const strength = handValue(g.hands[i]).score / 500000; // 0..~1
  const owe = Math.max(0, g.target - g.contrib[i]);
  const pressure = owe / Math.max(1, g.pot + owe);
  const noise = (Math.random() - 0.5) * 0.16;
  const appetite = strength + noise - pressure * 0.55 - (g.round - 1) * 0.03;
  if (strength > 0.62 && Math.random() < 0.65 && g.target < boot * 16) return 'raise';
  if (appetite < 0.015 && owe > boot) return 'fold';
  if (appetite < -0.08) return 'fold';
  return 'call';
}

export default function TeenPatti() {
  const [boot, setBoot] = useState(10);
  const [g, setG] = useState<G>(() => deal([1000, 1000, 1000, 1000], 10, 1));
  const [paused, setPaused] = useState(false);
  const [wins, setWins] = useState(0);
  const { best, submit } = useHighScore('teen-patti-chips');
  const counted = useRef(0);
  const myValue = useMemo(() => handValue(g.hands[0]), [g.hands]);
  const owe = Math.max(0, g.target - g.contrib[0]);
  const myTurn = g.phase === 'betting' && g.turn === 0 && !g.folded[0] && !paused;

  useEffect(() => { submit(Math.max(...g.chips.slice(0, 1), g.chips[0])); }, [g.chips, submit]);
  useEffect(() => {
    if ((g.phase === 'showdown' || g.phase === 'over') && g.winner === 0 && counted.current !== g.handNo) {
      counted.current = g.handNo; setWins((w) => w + 1); sfx.win();
    }
  }, [g.phase, g.winner, g.handNo]);

  const doAct = useCallback((a: 'call' | 'raise' | 'fold') => {
    if (!myTurn) return;
    sfx.click();
    setG((cur) => act(cur, boot, a));
  }, [myTurn, boot]);

  useEffect(() => {
    if (paused || g.phase !== 'betting' || g.turn === 0) return;
    const t = setTimeout(() => setG((cur) => (cur.phase === 'betting' && cur.turn !== 0 ? act(cur, boot, cpuAction(cur, boot)) : cur)), 780);
    return () => clearTimeout(t);
  }, [g, boot, paused]);

  const restart = useCallback((b: number) => {
    setBoot(b); setWins(0); counted.current = 0; setPaused(false);
    setG(deal([1000, 1000, 1000, 1000], b, 1));
  }, []);
  const nextHand = () => { sfx.click(); setG((cur) => deal(cur.chips, boot, cur.handNo + 1)); };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k === 'c') doAct('call');
    if (k === 'r') doAct('raise');
    if (k === 'f') doAct('fold');
    if (k === 'n' && g.phase === 'showdown') nextHand();
  }, [doAct, g.phase, boot]);

  const cardEl = (c: Card, faceUp: boolean, small = false) => (
    <span key={c.id} data-card={faceUp ? label(c) : 'back'}
      className={`inline-grid place-items-center rounded-lg border font-black shadow ${small ? 'h-14 w-10 text-sm' : 'h-[74px] w-[54px] text-lg'} ${faceUp ? 'border-neutral-300 bg-white' : 'border-violet-300 bg-[repeating-linear-gradient(45deg,#7c3aed,#7c3aed_6px,#5b21b6_6px,#5b21b6_12px)] text-transparent'} ${(c.s === 1 || c.s === 2) && faceUp ? 'text-red-600' : 'text-neutral-900'}`}>
      {faceUp ? label(c) : '◆'}
    </span>
  );
  const reveal = g.phase !== 'betting';

  return (
    <div data-testid="teen-patti-board" data-chips={g.chips[0]} data-pot={g.pot} data-phase={g.phase}
      data-turn={g.turn} data-active={active(g).length} data-winner={g.winner} data-hand={g.handNo}>
      <Hud items={[['Chips', g.chips[0]], ['Pot', g.pot], ['Round', `${g.round}/3`], ['Bet', g.target], ['Wins', wins], ['Best chips', Math.max(best, g.chips[0])]]}>
        {[10, 25, 50].map((b) => (
          <button key={b} type="button" aria-pressed={boot === b} onClick={() => restart(b)}
            className={`btn-secondary !px-3 !py-2 ${boot === b ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>Boot {b}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => restart(boot)}><RotateCcw size={15} /> Restart</button>
      </Hud>

      <div className="relative overflow-hidden rounded-[2rem] border-8 border-amber-900 bg-[radial-gradient(ellipse_at_center,#15803d,#14532d_70%)] px-3 py-5 text-white shadow-inner sm:px-6">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[1, 2, 3].map((i) => (
            <div key={i} className={`rounded-2xl p-2 ${g.turn === i && g.phase === 'betting' ? 'bg-white/20 ring-2 ring-amber-300' : 'bg-black/20'} ${g.folded[i] ? 'opacity-45' : ''}`}>
              <p className="text-sm font-black">{NAMES[i]} {g.winner === i && reveal ? '🏆' : ''}</p>
              <p className="text-xs font-bold text-amber-200">🪙 {g.chips[i]} · {g.lastAction[i]}</p>
              <div className="mt-1.5 flex justify-center gap-1">{g.hands[i].map((c) => cardEl(c, reveal && !g.folded[i], true))}</div>
              {reveal && !g.folded[i] && <p className="mt-1 text-[11px] font-bold">{handValue(g.hands[i]).name}</p>}
            </div>
          ))}
        </div>
        <p className="my-4 text-center text-xl font-black"><Coins className="mr-1 inline" size={20} /> Pot {g.pot}</p>
        <div className={`mx-auto max-w-md rounded-2xl p-3 text-center ${myTurn ? 'bg-white/20 ring-2 ring-amber-300' : 'bg-black/20'} ${g.folded[0] ? 'opacity-50' : ''}`}>
          <p className="font-black">You {g.winner === 0 && reveal ? '🏆' : ''} · 🪙 {g.chips[0]}</p>
          <div className="mt-2 flex justify-center gap-1.5" aria-label="Your hand">{g.hands[0].map((c) => cardEl(c, true))}</div>
          <p className="mt-1.5 text-sm font-bold text-amber-100">{myValue.name}</p>
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center bg-black/60 text-2xl font-black">⏸ Paused</div>}
      </div>

      <p className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{g.message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {g.phase === 'betting' ? (<>
          <button type="button" className="btn-primary" disabled={!myTurn} onClick={() => doAct('call')}>Call {owe} (C)</button>
          <button type="button" className="btn-secondary" disabled={!myTurn || g.target >= boot * 16} onClick={() => doAct('raise')}>Raise to {Math.min(g.target * 2, boot * 16)} (R)</button>
          <button type="button" className="btn-secondary" disabled={!myTurn} onClick={() => doAct('fold')}>Fold (F)</button>
        </>) : g.phase === 'showdown' ? (
          <button type="button" className="btn-primary" onClick={nextHand}>Next hand (N)</button>
        ) : (
          <button type="button" className="btn-primary" onClick={() => restart(boot)}>Restart table</button>
        )}
      </div>
      <p className="mx-auto mt-3 max-w-xl text-center text-sm opacity-70">
        Seen-hand Teen Patti vs 3 CPUs. Trail &gt; Pure Sequence &gt; Sequence &gt; Colour &gt; Pair &gt; High card;
        A-2-3 is the second-best sequence. Three betting rounds, raises double the bet.
        Simplified all-ins — no side pots. Play money only, of course.
      </p>
    </div>
  );
}
