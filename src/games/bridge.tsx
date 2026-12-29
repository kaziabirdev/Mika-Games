import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Simplified Bridge (labelled in-game): one-round contract choice instead of a
// full auction. You are South, North is dummy and you play both hands against
// West+East CPU defenders. Follow suit, trump wins, duplicate-style scoring.
type Suit = 0 | 1 | 2 | 3; // ♣ ♦ ♥ ♠
interface Card { suit: Suit; rank: number }
const SUITS = ['♣', '♦', '♥', '♠'];
const STRAINS = ['♣', '♦', '♥', '♠', 'NT'];
const NAMES = ['You (South)', 'West', 'North (dummy)', 'East'];
const label = (c: Card) => `${c.rank === 14 ? 'A' : c.rank === 13 ? 'K' : c.rank === 12 ? 'Q' : c.rank === 11 ? 'J' : c.rank}${SUITS[c.suit]}`;
const sortHand = (h: Card[]) => [...h].sort((a, b) => b.suit - a.suit || b.rank - a.rank);
const hcp = (h: Card[]) => h.reduce((s, c) => s + Math.max(0, c.rank - 10), 0);

interface Play { player: number; card: Card }
interface State {
  hands: Card[][]; phase: 'contract' | 'play' | 'handEnd' | 'matchEnd';
  level: number; strain: number; // strain 4 = NT
  trick: Play[]; leader: number; turn: number;
  tricksNS: number; tricksEW: number; scores: number[]; handNo: number;
  message: string; lastTrick: Play[] | null; result: string;
}

function deal(scores: number[], handNo: number): State {
  const deck: Card[] = [];
  for (let s = 0 as Suit; s < 4; s = (s + 1) as Suit) for (let r = 2; r <= 14; r++) deck.push({ suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands = [0, 1, 2, 3].map((p) => sortHand(deck.slice(p * 13, p * 13 + 13)));
  return { hands, phase: 'contract', level: 1, strain: 4, trick: [], leader: 1, turn: 1, tricksNS: 0, tricksEW: 0, scores, handNo, message: 'Choose your contract. West will make the opening lead.', lastTrick: null, result: '' };
}

function legal(hand: Card[], trick: Play[]): Card[] {
  if (!trick.length) return hand;
  const led = trick[0].card.suit;
  const follow = hand.filter((c) => c.suit === led);
  return follow.length ? follow : hand;
}
function trickWinner(trick: Play[], strain: number): number {
  const led = trick[0].card.suit;
  let best = trick[0];
  for (const p of trick.slice(1)) {
    const c = p.card, b = best.card;
    const cTrump = strain < 4 && c.suit === strain, bTrump = strain < 4 && b.suit === strain;
    if (cTrump && !bTrump) best = p;
    else if (cTrump === bTrump && c.suit === b.suit && c.rank > b.rank) best = p;
    else if (!cTrump && !bTrump && c.suit === led && b.suit !== led) best = p;
  }
  return best.player;
}
// CPU defender heuristic: lead from longest/strongest suit; third hand high,
// second hand low, win cheaply when partner is losing, discard low otherwise.
function cpuCard(st: State, player: number, level: number): Card {
  const hand = st.hands[player];
  const opts = legal(hand, st.trick);
  const byRank = [...opts].sort((a, b) => a.rank - b.rank);
  if (!st.trick.length) {
    // opening / subsequent lead: fourth-best of longest suit, or ace from AK
    const counts = [0, 1, 2, 3].map((s) => hand.filter((c) => c.suit === s));
    const suit = counts.reduce((bi, cs, i) => (cs.length > counts[bi].length ? i : bi), 0);
    const suitCards = counts[suit].sort((a, b) => b.rank - a.rank);
    if (suitCards[0]?.rank === 14 && suitCards[1]?.rank === 13) return suitCards[0];
    if (level === 0 && Math.random() < 0.4) return byRank[Math.floor(Math.random() * byRank.length)];
    return suitCards[Math.min(3, suitCards.length - 1)] ?? byRank[0];
  }
  const winner = trickWinner(st.trick, st.strain);
  const partnerWinning = winner === (player + 2) % 4;
  const winningCards = opts.filter((c) => trickWinner([...st.trick, { player, card: c }], st.strain) === player)
    .sort((a, b) => a.rank - b.rank);
  const nonTrumpWin = winningCards.filter((c) => !(st.strain < 4 && c.suit === st.strain && c.suit !== st.trick[0].card.suit));
  if (partnerWinning) return byRank[0];
  if (st.trick.length === 3 && winningCards.length) return winningCards[0]; // last to play: win cheap
  if (st.trick.length === 2 && winningCards.length && level > 0) return (nonTrumpWin[0] ?? winningCards[0]); // third hand high-ish
  if (winningCards.length && level === 2 && st.trick.length === 1 && byRank[0].suit !== st.trick[0].card.suit) return winningCards[0];
  return byRank[0];
}
function scoreHand(level: number, strain: number, tricks: number): number {
  const need = 6 + level;
  const per = strain < 2 ? 20 : strain < 4 ? 30 : 30;
  if (tricks < need) return -50 * (need - tricks); // undoubled undertricks (simplified, labelled)
  let pts = (strain === 4 ? 40 + 30 * (level - 1) : per * level);
  pts += (tricks - need) * per; // overtricks
  pts += pts >= 100 ? 300 : 50; // game / part-score bonus (non-vulnerable, simplified)
  if (level === 6) pts += 500;
  if (level === 7) pts += 1000;
  return pts;
}

export default function Bridge() {
  const [st, setSt] = useState<State>(() => deal([0, 0], 1));
  const [paused, setPaused] = useState(false);
  const [diff, setDiff] = useState(1);
  const [selLevel, setSelLevel] = useState(3);
  const [selStrain, setSelStrain] = useState(4);
  const { best, submit } = useHighScore('bridge');
  const timer = useRef<number | null>(null);

  const points = useMemo(() => hcp(st.hands[0]) + hcp(st.hands[2]), [st.hands]);
  const suggested = useMemo(() => {
    const fit = [0, 1, 2, 3].map((s) => st.hands[0].filter((c) => c.suit === s).length + st.hands[2].filter((c) => c.suit === s).length);
    const bestSuit = fit.indexOf(Math.max(...fit));
    const tricks = Math.max(7, Math.min(13, Math.round(6 + (points - 20) / 3 + (fit[bestSuit] >= 8 ? 1 : 0))));
    return { level: Math.max(1, tricks - 6), strain: fit[bestSuit] >= 8 ? bestSuit : 4 };
  }, [st.hands, points]);

  const playCard = (player: number, card: Card) => {
    setSt((prev) => {
      if (prev.phase !== 'play' || prev.turn !== player) return prev;
      const hands = prev.hands.map((h, i) => (i === player ? h.filter((c) => !(c.suit === card.suit && c.rank === card.rank)) : h));
      const trick = [...prev.trick, { player, card }];
      sfx.click();
      if (trick.length < 4) return { ...prev, hands, trick, turn: (player + 1) % 4, message: `${NAMES[player]} played ${label(card)}.` };
      const winner = trickWinner(trick, prev.strain);
      const ns = prev.tricksNS + (winner % 2 === 0 ? 1 : 0);
      const ew = prev.tricksEW + (winner % 2 === 1 ? 1 : 0);
      const done = ns + ew === 13;
      if (!done) return { ...prev, hands, trick: [], lastTrick: trick, leader: winner, turn: winner, tricksNS: ns, tricksEW: ew, message: `${NAMES[winner]} wins the trick.` };
      const pts = scoreHand(prev.level, prev.strain, ns);
      const scores = [prev.scores[0] + Math.max(0, pts), prev.scores[1] + Math.max(0, -pts)];
      const matchEnd = scores[0] >= 500 || scores[1] >= 500;
      if (matchEnd) { submit(scores[0]); if (scores[0] > scores[1]) sfx.win(); else sfx.over(); }
      return {
        ...prev, hands, trick: [], lastTrick: trick, tricksNS: ns, tricksEW: ew, scores,
        phase: matchEnd ? 'matchEnd' : 'handEnd',
        result: pts >= 0 ? `Contract made! ${prev.level}${STRAINS[prev.strain]} ${ns - (6 + prev.level) > 0 ? `+${ns - (6 + prev.level)}` : '='} — you score ${pts}.` : `Down ${6 + prev.level - ns} — defenders score ${-pts}.`,
        message: matchEnd ? (scores[0] > scores[1] ? '🏆 You win the match!' : 'Defenders win the match.') : 'Hand over.',
      };
    });
  };

  useEffect(() => {
    if (paused || st.phase !== 'play') return;
    if (st.turn === 1 || st.turn === 3) {
      timer.current = window.setTimeout(() => playCard(st.turn, cpuCard(st, st.turn, diff)), 750);
      return () => { if (timer.current) clearTimeout(timer.current); };
    }
  }, [st, paused, diff]);

  const startContract = () => {
    sfx.score();
    setSt((p) => ({ ...p, level: selLevel, strain: selStrain, phase: 'play', leader: 1, turn: 1, message: `Contract ${selLevel}${STRAINS[selStrain]}. West to lead…` }));
  };
  const restart = () => { setSt(deal([0, 0], 1)); setPaused(false); };
  const nextHand = () => setSt((p) => deal(p.scores, p.handNo + 1));

  const renderHand = (player: number, faceUp: boolean) => {
    const playable = st.phase === 'play' && st.turn === player && (player === 0 || player === 2) && !paused;
    const legalSet = playable ? legal(st.hands[player], st.trick) : [];
    return (
      <div>
        <p className="mb-1 text-sm font-bold">{NAMES[player]} {st.turn === player && st.phase === 'play' ? '●' : ''} <span className="font-normal opacity-60">({st.hands[player].length} cards{faceUp ? ` · ${hcp(st.hands[player])} HCP` : ''})</span></p>
        <div className="flex flex-wrap gap-1">
          {st.hands[player].map((c) => {
            const can = legalSet.some((x) => x.suit === c.suit && x.rank === c.rank);
            return faceUp ? (
              <button key={label(c)} type="button" disabled={!can} onClick={() => playCard(player, c)}
                aria-label={`Play ${label(c)} from ${NAMES[player]}`}
                className={`min-w-9 rounded-lg border px-1.5 py-2 text-sm font-bold shadow-sm transition ${c.suit === 1 || c.suit === 2 ? 'text-red-600' : 'text-neutral-900'} ${can ? 'border-violet-400 bg-white hover:-translate-y-1 dark:bg-neutral-100' : 'border-neutral-200 bg-neutral-100 opacity-70 dark:border-neutral-700'}`}>
                {label(c)}
              </button>
            ) : (
              <span key={label(c)} className="grid h-9 w-6 place-items-center rounded-md bg-gradient-to-br from-violet-600 to-pink-600 text-[10px] text-white">🂠</span>
            );
          })}
          {!st.hands[player].length && <span className="text-sm opacity-50">—</span>}
        </div>
      </div>
    );
  };

  return (
    <div data-testid="bridge-board" data-phase={st.phase} data-tricks={st.tricksNS} data-score={st.scores[0]} data-hand={st.handNo}>
      <Hud items={[['Score', st.scores[0]], ['Defenders', st.scores[1]], ['Best', best], ['Hand', st.handNo], ['Tricks', `${st.tricksNS}–${st.tricksEW}`]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {['Easy', 'Medium', 'Hard'].map((n, i) => (
          <button key={n} type="button" onClick={() => setDiff(i)} className={diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}</button>
        ))}
        <span className="text-xs opacity-60">Simplified Bridge: one-round contract choice, non-vulnerable scoring, first to 500.</span>
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-semibold dark:bg-violet-900/30" role="status">{paused ? 'Paused.' : st.message}{st.result && st.phase !== 'play' ? ` ${st.result}` : ''}</p>

      {st.phase === 'contract' && (
        <div className="panel mb-4">
          <p className="font-bold">Your hand: {hcp(st.hands[0])} HCP · Dummy: {hcp(st.hands[2])} HCP · Combined {points} HCP</p>
          <p className="mt-1 text-sm opacity-70">Suggested contract: <b>{suggested.level}{STRAINS[suggested.strain]}</b> (about {points >= 33 ? 'slam values!' : points >= 25 ? 'game values' : 'part-score values'}). Pick a level and strain — you need 6 + level tricks.</p>
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Contract level">
            {[1, 2, 3, 4, 5, 6, 7].map((l) => (
              <button key={l} type="button" onClick={() => setSelLevel(l)} className={selLevel === l ? 'btn-primary !px-3.5 !py-1.5' : 'btn-secondary !px-3.5 !py-1.5'}>{l}</button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Contract strain">
            {STRAINS.map((s, i) => (
              <button key={s} type="button" onClick={() => setSelStrain(i)} className={selStrain === i ? 'btn-primary !px-3.5 !py-1.5' : 'btn-secondary !px-3.5 !py-1.5'}>{s}</button>
            ))}
            <button type="button" className="btn-primary" onClick={startContract}>Bid {selLevel}{STRAINS[selStrain]}</button>
            <button type="button" className="btn-secondary" onClick={() => { setSelLevel(suggested.level); setSelStrain(suggested.strain); }}>Use suggested</button>
          </div>
        </div>
      )}

      <div className="grid gap-4">
        {renderHand(2, true)}
        <div className="grid gap-4 sm:grid-cols-2">{renderHand(1, false)}{renderHand(3, false)}</div>
        <div className="rounded-2xl bg-emerald-700/90 p-4 text-white">
          <p className="mb-2 text-sm font-bold">Current trick {st.phase === 'play' ? `· Contract ${st.level}${STRAINS[st.strain]} · need ${6 + st.level} tricks` : ''}</p>
          <div className="flex min-h-14 flex-wrap gap-2">
            {(st.trick.length ? st.trick : st.lastTrick ?? []).map((p) => (
              <span key={p.player} className="rounded-lg bg-white px-2.5 py-2 text-sm font-bold text-neutral-900">{NAMES[p.player].split(' ')[0]}: <span className={p.card.suit === 1 || p.card.suit === 2 ? 'text-red-600' : ''}>{label(p.card)}</span></span>
            ))}
            {!st.trick.length && !st.lastTrick && <span className="opacity-70">No cards played yet.</span>}
          </div>
        </div>
        {renderHand(0, true)}
      </div>

      {(st.phase === 'handEnd' || st.phase === 'matchEnd') && (
        <button type="button" className="btn-primary mt-4" onClick={st.phase === 'matchEnd' ? restart : nextHand}>
          {st.phase === 'matchEnd' ? 'New match' : 'Next hand'}
        </button>
      )}
    </div>
  );
}
