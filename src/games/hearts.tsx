import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Hearts vs 3 CPU: pass 3 cards (left/right/across/hold rotating), follow suit,
// no points on the first trick, hearts must be broken before leading them,
// Q♠ = 13, shoot the moon = −26. Match ends when someone reaches 100; low score wins.
type Suit = 0 | 1 | 2 | 3; // ♣ ♦ ♠ ♥
interface Card { suit: Suit; rank: number } // rank 2..14
const SUITS = ['♣', '♦', '♠', '♥'];
const NAMES = ['You', 'West', 'North', 'East'];
const id = (c: Card) => c.suit * 13 + (c.rank - 2);
const label = (c: Card) => `${c.rank === 14 ? 'A' : c.rank === 13 ? 'K' : c.rank === 12 ? 'Q' : c.rank === 11 ? 'J' : c.rank}${SUITS[c.suit]}`;
const points = (c: Card) => (c.suit === 3 ? 1 : c.suit === 2 && c.rank === 12 ? 13 : 0);
const sortHand = (h: Card[]) => [...h].sort((a, b) => a.suit - b.suit || a.rank - b.rank);

interface TrickPlay { player: number; card: Card }
interface State {
  hands: Card[][]; phase: 'pass' | 'play' | 'handEnd' | 'matchEnd';
  passDir: number; // 0 left,1 right,2 across,3 hold
  selected: number[]; trick: TrickPlay[]; leader: number; turn: number;
  heartsBroken: boolean; taken: Card[][]; scores: number[]; handNo: number;
  message: string; lastTrick: TrickPlay[] | null;
}

function deal(scores: number[], handNo: number): State {
  const deck: Card[] = [];
  for (let s = 0 as Suit; s < 4; s = (s + 1) as Suit) for (let r = 2; r <= 14; r++) deck.push({ suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands = [0, 1, 2, 3].map((p) => sortHand(deck.slice(p * 13, p * 13 + 13)));
  const passDir = (handNo - 1) % 4;
  const leader = hands.findIndex((h) => h.some((c) => c.suit === 0 && c.rank === 2));
  return {
    hands, phase: passDir === 3 ? 'play' : 'pass', passDir, selected: [], trick: [],
    leader, turn: leader, heartsBroken: false, taken: [[], [], [], []], scores,
    handNo, message: passDir === 3 ? `Hand ${handNo}: hold hand — ${NAMES[leader]} leads 2♣.` : `Hand ${handNo}: choose 3 cards to pass ${['left', 'right', 'across'][passDir]}.`,
    lastTrick: null,
  };
}

function legalMoves(s: State, p: number): Card[] {
  const hand = s.hands[p];
  if (s.trick.length === 0) {
    if (s.taken.every((t) => t.length === 0)) return hand.filter((c) => c.suit === 0 && c.rank === 2);
    if (!s.heartsBroken && hand.some((c) => c.suit !== 3)) return hand.filter((c) => c.suit !== 3);
    return hand;
  }
  const led = s.trick[0].card.suit;
  const follow = hand.filter((c) => c.suit === led);
  if (follow.length) return follow;
  if (s.taken.every((t) => t.length === 0)) { // first trick: no points if avoidable
    const safe = hand.filter((c) => points(c) === 0);
    if (safe.length) return safe;
  }
  return hand;
}

/** CPU card choice: duck tricks, dump Q♠/high spades, avoid hearts. */
function cpuPick(s: State, p: number): Card {
  const legal = legalMoves(s, p);
  const byRank = [...legal].sort((a, b) => a.rank - b.rank);
  if (s.trick.length === 0) {
    // Lead low from longest non-heart suit; avoid leading spades if Q♠ still out and we hold A/K♠.
    const qOut = !s.taken.flat().some((c) => c.suit === 2 && c.rank === 12) && !s.hands[p].some((c) => c.suit === 2 && c.rank === 12);
    const safe = byRank.filter((c) => !(qOut && c.suit === 2 && s.hands[p].some((x) => x.suit === 2 && x.rank > 12)));
    return (safe[0] ?? byRank[0]);
  }
  const led = s.trick[0].card.suit;
  const follow = legal.filter((c) => c.suit === led);
  if (follow.length) {
    const winning = Math.max(...s.trick.filter((t) => t.card.suit === led).map((t) => t.card.rank));
    const trickPts = s.trick.reduce((a, t) => a + points(t.card), 0);
    const isLast = s.trick.length === 3;
    if (led === 2 && s.trick.some((t) => t.card.rank === 12)) {
      // Q♠ already in trick: play A/K♠ safely, else highest under Q
      const over = follow.filter((c) => c.rank > 12).sort((a, b) => b.rank - a.rank)[0];
      if (over) return over;
    }
    if (led === 2 && follow.some((c) => c.rank === 12) && winning > 12) return follow.find((c) => c.rank === 12)!; // dump Q on A/K
    const under = follow.filter((c) => c.rank < winning).sort((a, b) => b.rank - a.rank)[0];
    if (under && (trickPts > 0 || led === 3 || !isLast)) return under; // duck
    if (isLast && trickPts === 0) return [...follow].sort((a, b) => b.rank - a.rank)[0]; // shed high card safely
    return under ?? byRank[0];
  }
  // Void: dump Q♠ first, then A/K♠, then highest heart, then highest card.
  const q = legal.find((c) => c.suit === 2 && c.rank === 12); if (q) return q;
  const akSpade = legal.filter((c) => c.suit === 2 && c.rank > 12).sort((a, b) => b.rank - a.rank)[0]; if (akSpade) return akSpade;
  const hearts = legal.filter((c) => c.suit === 3).sort((a, b) => b.rank - a.rank)[0]; if (hearts) return hearts;
  return [...legal].sort((a, b) => b.rank - a.rank)[0];
}

function cpuPass(hand: Card[]): Card[] {
  const danger = (c: Card) => (c.suit === 2 && c.rank === 12 ? 100 : c.suit === 2 && c.rank > 12 ? 90 : c.suit === 3 ? 40 + c.rank : c.rank);
  // Prefer voiding a short suit too.
  const counts = [0, 1, 2, 3].map((s) => hand.filter((c) => c.suit === s).length);
  return [...hand].sort((a, b) => (danger(b) + (counts[b.suit] <= 2 && b.suit !== 3 ? 25 : 0)) - (danger(a) + (counts[a.suit] <= 2 && a.suit !== 3 ? 25 : 0))).slice(0, 3);
}

export default function Hearts() {
  const [s, setS] = useState<State>(() => deal([0, 0, 0, 0], 1));
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('hearts-wins');
  const winsRef = useRef(best);
  const legal = useMemo(() => (s.phase === 'play' && s.turn === 0 ? new Set(legalMoves(s, 0).map(id)) : new Set<number>()), [s]);

  const playCard = useCallback((p: number, card: Card) => {
    setS((prev) => {
      if (prev.phase !== 'play' || prev.turn !== p) return prev;
      const hands = prev.hands.map((h, i) => (i === p ? h.filter((c) => id(c) !== id(card)) : h));
      const trick = [...prev.trick, { player: p, card }];
      const heartsBroken = prev.heartsBroken || card.suit === 3;
      if (trick.length < 4) return { ...prev, hands, trick, heartsBroken, turn: (p + 1) % 4, message: `${NAMES[p]} played ${label(card)}.` };
      const led = trick[0].card.suit;
      const winner = trick.filter((t) => t.card.suit === led).sort((a, b) => b.card.rank - a.card.rank)[0].player;
      const taken = prev.taken.map((t, i) => (i === winner ? [...t, ...trick.map((x) => x.card)] : t));
      const pts = trick.reduce((a, t) => a + points(t.card), 0);
      const handOver = hands.every((h) => h.length === 0);
      if (!handOver) return { ...prev, hands, trick: [], taken, heartsBroken, leader: winner, turn: winner, lastTrick: trick, message: `${NAMES[winner]} takes the trick${pts ? ` (+${pts})` : ''}.` };
      // Score the hand
      const handPts = taken.map((t) => t.reduce((a, c) => a + points(c), 0));
      const shooter = handPts.findIndex((x) => x === 26);
      const delta = handPts.map((x, i) => (shooter >= 0 ? (i === shooter ? -26 : 0) : x));
      const scores = prev.scores.map((x, i) => x + delta[i]);
      const matchOver = scores.some((x) => x >= 100);
      if (matchOver && scores[0] === Math.min(...scores)) { winsRef.current += 1; submit(winsRef.current); sfx.win(); }
      else if (matchOver) sfx.over(); else sfx.score();
      return {
        ...prev, hands, trick: [], taken, heartsBroken, leader: winner, turn: winner, lastTrick: trick, scores,
        phase: matchOver ? 'matchEnd' : 'handEnd',
        message: shooter >= 0 ? `${NAMES[shooter]} shot the moon! −26.` : `Hand over: ${delta.map((d, i) => `${NAMES[i]} +${d}`).join(' · ')}`,
      };
    });
  }, [submit]);

  // CPU turns
  useEffect(() => {
    if (paused || s.phase !== 'play' || s.turn === 0) return;
    const t = setTimeout(() => playCard(s.turn, cpuPick(s, s.turn)), 650);
    return () => clearTimeout(t);
  }, [s, paused, playCard]);

  const doPass = () => {
    if (s.selected.length !== 3) return;
    const offsets = [1, 3, 2];
    const off = offsets[s.passDir];
    const passes = s.hands.map((h, p) => (p === 0 ? h.filter((c) => s.selected.includes(id(c))) : cpuPass(h)));
    const hands = s.hands.map((h, p) => sortHand([...h.filter((c) => !passes[p].some((x) => id(x) === id(c))), ...passes[(p - off + 4) % 4]]));
    const leader = hands.findIndex((h) => h.some((c) => c.suit === 0 && c.rank === 2));
    sfx.click();
    setS({ ...s, hands, phase: 'play', selected: [], leader, turn: leader, message: `Cards passed. ${NAMES[leader]} leads 2♣.` });
  };

  const handPts = s.taken.map((t) => t.reduce((a, c) => a + points(c), 0));
  const cardBtn = (c: Card) => {
    const sel = s.selected.includes(id(c));
    const playable = s.phase === 'pass' || legal.has(id(c));
    return (
      <button key={id(c)} type="button" data-card={label(c)} disabled={!playable || paused}
        aria-label={`Card ${label(c)}`}
        onClick={() => {
          if (s.phase === 'pass') setS({ ...s, selected: sel ? s.selected.filter((x) => x !== id(c)) : s.selected.length < 3 ? [...s.selected, id(c)] : s.selected });
          else if (legal.has(id(c))) { sfx.click(); playCard(0, c); }
        }}
        className={`h-16 w-11 shrink-0 rounded-lg border-2 bg-white text-sm font-black shadow transition sm:h-[4.5rem] sm:w-12 ${sel ? '-translate-y-3 border-violet-500' : 'border-neutral-300'} ${playable && !paused ? 'hover:-translate-y-1.5' : 'opacity-45'} ${c.suit === 1 || c.suit === 3 ? 'text-red-600' : 'text-neutral-900'}`}>
        {label(c)}
      </button>
    );
  };

  return (
    <div data-testid="hearts-board">
      <Hud items={[['Hand', s.handNo], ['Your score', s.scores[0]], ['This hand', handPts[0]], ['Match wins', Math.max(best, winsRef.current)]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => { setS(deal([0, 0, 0, 0], 1)); setPaused(false); }}><RotateCcw size={15} /> New match</button>
      </Hud>
      <div className="grid grid-cols-4 gap-2 text-center text-sm font-bold">
        {NAMES.map((n, i) => (
          <div key={n} className={`rounded-xl px-2 py-2 ${s.turn === i && s.phase === 'play' ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            {n}<div className="text-xs opacity-80">{s.scores[i]} pts · hand +{handPts[i]} · {s.hands[i].length} cards</div>
          </div>
        ))}
      </div>
      <div className="my-4 grid min-h-32 place-items-center rounded-2xl bg-emerald-800 p-4 dark:bg-emerald-900">
        <div className="flex flex-wrap items-end justify-center gap-3">
          {(s.trick.length ? s.trick : s.lastTrick ?? []).map((t) => (
            <div key={t.player} className="text-center">
              <div className={`grid h-16 w-11 place-items-center rounded-lg bg-white text-sm font-black shadow ${t.card.suit === 1 || t.card.suit === 3 ? 'text-red-600' : 'text-neutral-900'} ${s.trick.length === 0 ? 'opacity-60' : ''}`}>{label(t.card)}</div>
              <div className="mt-1 text-xs font-bold text-white">{NAMES[t.player]}</div>
            </div>
          ))}
          {s.trick.length === 0 && !s.lastTrick && <p className="font-semibold text-emerald-100">♥ Hearts {s.heartsBroken ? 'are broken' : 'not broken yet'}</p>}
        </div>
      </div>
      <p data-testid="hearts-message" className="mb-3 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : s.message}</p>
      {s.phase === 'pass' && (
        <div className="mb-3 text-center">
          <button type="button" className="btn-primary" disabled={s.selected.length !== 3} onClick={doPass}>Pass 3 cards {['left', 'right', 'across'][s.passDir]} ({s.selected.length}/3)</button>
        </div>
      )}
      {s.phase === 'handEnd' && <div className="mb-3 text-center"><button type="button" className="btn-primary" onClick={() => setS(deal(s.scores, s.handNo + 1))}>Next hand</button></div>}
      {s.phase === 'matchEnd' && (
        <div className="mb-3 text-center">
          <p className="mb-2 text-xl font-black">{s.scores[0] === Math.min(...s.scores) ? '🏆 You win the match!' : `${NAMES[s.scores.indexOf(Math.min(...s.scores))]} wins the match.`}</p>
          <button type="button" className="btn-primary" onClick={() => setS(deal([0, 0, 0, 0], 1))}>Play again</button>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-1.5 pt-3">{s.hands[0].map(cardBtn)}</div>
      <p className="mt-3 text-center text-sm opacity-70">Avoid hearts (1 pt each) and the Q♠ (13). Lowest score wins when someone reaches 100. Take all 26 points to shoot the moon (−26).</p>
    </div>
  );
}
