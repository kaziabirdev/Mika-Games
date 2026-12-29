import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// President (Scum): 4 players, 13 cards each. Lead any set of equal rank;
// the next player must play the same number of cards of a higher rank
// (2s are highest) or pass. Playing four of a kind triggers a Revolution —
// rank order flips until the next four of a kind. Finish order scores
// 3/2/1/0; first to 10 points wins the match.
interface Card { id: number; rank: number; suit: number } // rank 3..15 (15 = 2)
const SUITS = ['♠', '♥', '♦', '♣'];
const rankLabel = (r: number) => (r === 15 ? '2' : r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : String(r));
const NAMES = ['You', 'CPU Ana', 'CPU Ben', 'CPU Cy'];
const ROLES = ['👑 President', 'Vice-President', 'Vice-Scum', 'Scum'];

function deal(): Card[][] {
  const deck: Card[] = [];
  let id = 0;
  for (let suit = 0; suit < 4; suit++) for (let rank = 3; rank <= 15; rank++) deck.push({ id: id++, rank, suit });
  deck.sort(() => Math.random() - 0.5);
  return [0, 1, 2, 3].map((p) => deck.slice(p * 13, p * 13 + 13).sort((a, b) => a.rank - b.rank || a.suit - b.suit));
}

interface Trick { cards: Card[]; by: number }

export default function President() {
  const [hands, setHands] = useState<Card[][]>(deal);
  const [turn, setTurn] = useState(() => Math.floor(Math.random() * 4));
  const [trick, setTrick] = useState<Trick | null>(null);
  const [passes, setPasses] = useState(0);
  const [finished, setFinished] = useState<number[]>([]);
  const [scores, setScores] = useState([0, 0, 0, 0]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [revolution, setRevolution] = useState(false);
  const [paused, setPaused] = useState(false);
  const [roundOver, setRoundOver] = useState(false);
  const [message, setMessage] = useState('Lead any set of equal-rank cards, or beat the pile with the same count of a higher rank.');
  const { best, submit } = useHighScore('president-match-wins');
  const winsRef = useRef(best);
  const stateRef = useRef({ hands, turn, trick, passes, finished, revolution, roundOver, paused });
  stateRef.current = { hands, turn, trick, passes, finished, revolution, roundOver, paused };

  const strength = useCallback((rank: number, rev: boolean) => (rev ? 18 - rank : rank), []);

  const legalSets = useCallback((hand: Card[], pile: Trick | null, rev: boolean): Card[][] => {
    const byRank = new Map<number, Card[]>();
    hand.forEach((c) => byRank.set(c.rank, [...(byRank.get(c.rank) || []), c]));
    const sets: Card[][] = [];
    for (const cards of byRank.values()) {
      if (!pile) { for (let n = 1; n <= cards.length; n++) sets.push(cards.slice(0, n)); }
      else if (cards.length >= pile.cards.length && strength(cards[0].rank, rev) > strength(pile.cards[0].rank, rev)) {
        sets.push(cards.slice(0, pile.cards.length));
      }
    }
    return sets.sort((a, b) => strength(a[0].rank, rev) - strength(b[0].rank, rev) || a.length - b.length);
  }, [strength]);

  const applyPlay = useCallback((player: number, cards: Card[] | null) => {
    const s = stateRef.current;
    if (s.roundOver) return;
    let newHands = s.hands.map((h) => [...h]);
    let newFinished = [...s.finished];
    let newRev = s.revolution;
    let newTrick = s.trick;
    let newPasses = s.passes;
    if (cards) {
      const ids = new Set(cards.map((c) => c.id));
      newHands[player] = newHands[player].filter((c) => !ids.has(c.id));
      newTrick = { cards, by: player };
      newPasses = 0;
      if (cards.length === 4) { newRev = !newRev; setMessage(`💥 Revolution! ${NAMES[player]} played four ${rankLabel(cards[0].rank)}s — rank order is now ${newRev ? 'reversed (3 is highest)' : 'normal again'}.`); sfx.win(); }
      else setMessage(`${NAMES[player]} played ${cards.length}× ${rankLabel(cards[0].rank)}.`);
      if (newHands[player].length === 0 && !newFinished.includes(player)) {
        newFinished.push(player);
        setMessage(`${ROLES[newFinished.length - 1]}: ${NAMES[player]} is out!`);
        sfx.score();
      }
      sfx.click();
    } else {
      newPasses++;
      setMessage(`${NAMES[player]} passes.`);
    }
    const active = [0, 1, 2, 3].filter((p) => !newFinished.includes(p));
    if (active.length <= 1) {
      const order = [...newFinished, ...active];
      const gained = [0, 0, 0, 0];
      order.forEach((p, i) => { gained[p] = [3, 2, 1, 0][i]; });
      setScores((prev) => {
        const next = prev.map((v, i) => v + gained[i]);
        if (next[0] >= 10 && next[0] === Math.max(...next)) { winsRef.current += 1; submit(winsRef.current); }
        return next;
      });
      setHands(newHands); setFinished(order); setTrick(newTrick); setRevolution(newRev);
      setRoundOver(true);
      setMessage(`Round over — ${order.map((p, i) => `${ROLES[i]} ${NAMES[p]} (+${gained[p]})`).join(' · ')}. First to 10 wins the match.`);
      return;
    }
    // Trick ends when everyone else active has passed since the last play.
    let next = player;
    const othersActive = active.filter((p) => p !== (newTrick?.by ?? -1)).length;
    if (newTrick && newPasses >= othersActive) {
      next = newFinished.includes(newTrick.by) ? active[0] : newTrick.by;
      setMessage(`${NAMES[next]} won the pile and leads a new set.`);
      newTrick = null; newPasses = 0;
    } else {
      do { next = (next + 1) % 4; } while (newFinished.includes(next));
    }
    setHands(newHands); setFinished(newFinished); setTrick(newTrick);
    setPasses(newPasses); setRevolution(newRev); setTurn(next); setSelected(new Set());
  }, [submit]);

  // CPU turns
  useEffect(() => {
    if (paused || roundOver || turn === 0) return;
    const t = window.setTimeout(() => {
      const s = stateRef.current;
      if (s.paused || s.roundOver || s.turn === 0) return;
      const hand = s.hands[s.turn];
      const sets = legalSets(hand, s.trick, s.revolution);
      if (!sets.length) { applyPlay(s.turn, null); return; }
      // Prefer shedding: if a set empties the hand take it; leading, play
      // the largest low set; following, cheapest winner (sometimes save 2s).
      const finishing = sets.find((x) => x.length === hand.length);
      let choice = finishing || sets[0];
      if (!s.trick && !finishing) {
        const low = sets.filter((x) => strength(x[0].rank, s.revolution) <= 10);
        choice = (low.length ? low : sets).sort((a, b) => b.length - a.length || strength(a[0].rank, s.revolution) - strength(b[0].rank, s.revolution))[0];
      } else if (s.trick && !finishing && strength(choice[0].rank, s.revolution) >= 15 && hand.length > 4 && Math.random() < 0.45) {
        applyPlay(s.turn, null); return;
      }
      applyPlay(s.turn, choice);
    }, 750);
    return () => window.clearTimeout(t);
  }, [turn, hands, paused, roundOver, legalSets, applyPlay, strength]);

  const newRound = useCallback((keepScores: boolean) => {
    setHands(deal()); setTrick(null); setPasses(0); setFinished([]);
    setSelected(new Set()); setRevolution(false); setRoundOver(false); setPaused(false);
    setTurn(Math.floor(Math.random() * 4));
    if (!keepScores) setScores([0, 0, 0, 0]);
    setMessage('New round dealt — 13 cards each. 2s are highest; four of a kind flips the order!');
  }, []);

  const myTurn = turn === 0 && !roundOver && !paused && !finished.includes(0);
  const selCards = useMemo(() => hands[0].filter((c) => selected.has(c.id)), [hands, selected]);
  const canPlay = myTurn && selCards.length > 0 && selCards.every((c) => c.rank === selCards[0].rank)
    && (!trick || (selCards.length === trick.cards.length && strength(selCards[0].rank, revolution) > strength(trick.cards[0].rank, revolution)));

  const toggleCard = (c: Card) => {
    if (!myTurn) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(c.id)) next.delete(c.id);
      else { // keep selection to one rank
        hands[0].forEach((x) => { if (x.rank !== c.rank) next.delete(x.id); });
        next.add(c.id);
      }
      return next;
    });
    sfx.click();
  };

  useKeys((e) => {
    if (e.key.toLowerCase() === 'p' && canPlay) applyPlay(0, selCards);
    if (e.key === ' ' && myTurn && trick) { e.preventDefault(); applyPlay(0, null); }
  }, [canPlay, selCards, myTurn, trick, applyPlay]);

  const matchWinner = scores.some((s) => s >= 10) ? scores.indexOf(Math.max(...scores)) : -1;

  return (
    <div data-testid="president-board" data-turn={turn} data-my-cards={hands[0].length} data-finished={finished.length} data-scores={scores.join('-')}>
      <Hud items={[['Your points', `${scores[0]}/10`], ['Cards', hands[0].length], ['Order', revolution ? 'Reversed 🔄' : 'Normal'], ['Match wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newRound(false)}><RotateCcw size={16} /> New match</button>
      </Hud>

      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-xl border p-2 ${turn === p && !roundOver ? 'border-violet-500 bg-violet-50 dark:bg-violet-900/30' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <div className="font-bold">{NAMES[p]} {finished.includes(p) ? ROLES[finished.indexOf(p)] : ''}</div>
            <div aria-label={`${hands[p].length} cards`} className="flex min-h-6 flex-wrap justify-center gap-0.5">
              {hands[p].length === 0 ? '— out —' : hands[p].map((c) => (
                <span key={c.id} aria-hidden className="inline-block h-6 w-4 rounded-sm border border-white bg-gradient-to-br from-violet-500 to-indigo-700 shadow-sm" />
              ))}
            </div>
            <div className="opacity-70">{hands[p].length} cards · {scores[p]} pts</div>
          </div>
        ))}
      </div>

      <div className="mb-3 grid min-h-24 place-items-center rounded-2xl bg-emerald-800 p-4 text-center text-white">
        {trick ? (
          <div>
            <div className="mb-1 text-xs font-bold uppercase tracking-wide opacity-80">{NAMES[trick.by]} played — beat {trick.cards.length}× {rankLabel(trick.cards[0].rank)} or pass</div>
            <div className="flex justify-center gap-1.5">
              {trick.cards.map((c) => (
                <span key={c.id} className={`grid h-16 w-11 place-items-center rounded-lg bg-white text-lg font-black ${c.suit === 1 || c.suit === 2 ? 'text-red-600' : 'text-neutral-900'}`}>{rankLabel(c.rank)}{SUITS[c.suit]}</span>
              ))}
            </div>
          </div>
        ) : <div className="font-bold">{roundOver ? '🏁 Round over' : `${NAMES[turn]} to lead — any set of equal rank`}</div>}
      </div>

      <p className="mb-3 text-center text-sm font-medium" role="status">{paused ? '⏸ Paused' : message}</p>

      <div className="flex flex-wrap justify-center gap-1.5" aria-label="Your hand">
        {hands[0].map((c) => (
          <button key={c.id} type="button" data-card={c.rank} aria-pressed={selected.has(c.id)}
            aria-label={`${rankLabel(c.rank)} of ${['spades', 'hearts', 'diamonds', 'clubs'][c.suit]}`}
            onClick={() => toggleCard(c)}
            className={`h-20 w-12 rounded-lg border-2 bg-white text-lg font-black shadow transition sm:w-14 ${c.suit === 1 || c.suit === 2 ? 'text-red-600' : 'text-neutral-900'} ${selected.has(c.id) ? '-translate-y-3 border-violet-500 ring-2 ring-violet-300' : 'border-neutral-300'}`}>
            {rankLabel(c.rank)}<br />{SUITS[c.suit]}
          </button>
        ))}
        {hands[0].length === 0 && <p className="py-6 font-bold">🎉 You are out{finished.includes(0) ? ` — ${ROLES[finished.indexOf(0)]}` : ''}!</p>}
      </div>

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary" disabled={!canPlay} onClick={() => applyPlay(0, selCards)}>
          Play selected{selCards.length ? ` (${selCards.length}× ${rankLabel(selCards[0].rank)})` : ''} (P)
        </button>
        <button type="button" className="btn-secondary" disabled={!myTurn || !trick} onClick={() => applyPlay(0, null)}>Pass (Space)</button>
        {roundOver && matchWinner === -1 && <button type="button" className="btn-primary" onClick={() => newRound(true)}>Next round →</button>}
        {roundOver && matchWinner >= 0 && <button type="button" className="btn-primary" onClick={() => newRound(false)}>🏆 {NAMES[matchWinner]} wins the match — play again</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-65">Tap cards of one rank to select. 2s are highest{revolution ? ' — but Revolution is on: 3s are highest now!' : ''}. Four of a kind flips the order.</p>
    </div>
  );
}
