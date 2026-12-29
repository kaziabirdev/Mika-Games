import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Crazy Eights vs CPU. Match suit or rank; 8s are wild (choose the suit),
// 2s make the rival draw two and skip, Queens skip. First to empty their
// hand scores the value of the rival's remaining cards; match to 200.
type Suit = 0 | 1 | 2 | 3;
interface Card { suit: Suit; rank: number; id: number } // rank 1..13
const SUITS = ['♠', '♥', '♦', '♣'];
const SUIT_NAMES = ['Spades', 'Hearts', 'Diamonds', 'Clubs'];
const rankLabel = (r: number) => (r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r));
const cardPoints = (c: Card) => (c.rank === 8 ? 50 : c.rank >= 11 ? 10 : c.rank);
const shuffle = <T,>(a: T[]): T[] => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

interface Round { you: Card[]; cpu: Card[]; deck: Card[]; discard: Card[]; suit: Suit; turn: 0 | 1; drew: boolean }
function deal(): Round {
  const deck = shuffle(Array.from({ length: 52 }, (_, i) => ({ suit: (i % 4) as Suit, rank: Math.floor(i / 4) + 1, id: i })));
  const you = deck.splice(0, 7), cpu = deck.splice(0, 7);
  let top = deck.pop()!;
  while (top.rank === 8) { deck.unshift(top); top = deck.pop()!; } // never start on a wild
  return { you, cpu, deck, discard: [top], suit: top.suit, turn: 0, drew: false };
}
const topOf = (r: Round) => r.discard[r.discard.length - 1];
const playable = (c: Card, r: Round) => c.rank === 8 || c.suit === r.suit || c.rank === topOf(r).rank;

export default function CrazyEights() {
  const [round, setRound] = useState<Round>(deal);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [message, setMessage] = useState('Your turn — match the suit or rank, or play an 8.');
  const [choosingSuit, setChoosingSuit] = useState<Card | null>(null);
  const [paused, setPaused] = useState(false);
  const [matchOver, setMatchOver] = useState(false);
  const [roundNo, setRoundNo] = useState(1);
  const { best, submit } = useHighScore('crazy-eights-wins');
  const winsRef = useRef(best);
  const stateRef = useRef({ round, scores, paused, matchOver, choosingSuit });
  stateRef.current = { round, scores, paused, matchOver, choosingSuit };

  const drawCards = (r: Round, who: 0 | 1, n: number): Round => {
    const next = { ...r, you: [...r.you], cpu: [...r.cpu], deck: [...r.deck], discard: [...r.discard] };
    for (let i = 0; i < n; i++) {
      if (next.deck.length === 0) {
        if (next.discard.length <= 1) break;
        const top = next.discard[next.discard.length - 1];
        next.deck = shuffle(next.discard.slice(0, -1));
        next.discard = [top];
      }
      (who === 0 ? next.you : next.cpu).push(next.deck.pop()!);
    }
    return next;
  };

  const endRound = useCallback((r: Round, winner: 0 | 1, why: string) => {
    const loserHand = winner === 0 ? r.cpu : r.you;
    const pts = loserHand.reduce((a, c) => a + cardPoints(c), 0);
    const nextScores: [number, number] = [...stateRef.current.scores] as [number, number];
    nextScores[winner] += pts;
    setScores(nextScores);
    setRound(r);
    if (nextScores[winner] >= 200) {
      setMatchOver(true);
      if (winner === 0) { winsRef.current += 1; submit(winsRef.current); sfx.win(); } else sfx.over();
      setMessage(winner === 0 ? `🏆 You win the match ${nextScores[0]}–${nextScores[1]}!` : `CPU wins the match ${nextScores[1]}–${nextScores[0]}.`);
    } else {
      if (winner === 0) sfx.score(); else sfx.hit();
      setMessage(`${why} ${winner === 0 ? 'You score' : 'CPU scores'} ${pts} points. Next round…`);
      setTimeout(() => {
        if (stateRef.current.paused) return;
        setRound(deal()); setRoundNo((n) => n + 1); setChoosingSuit(null);
        setMessage('New round — your turn. Match the suit or rank, or play an 8.');
      }, 2600);
    }
  }, [submit]);

  const applyPlay = useCallback((r: Round, who: 0 | 1, card: Card, chosenSuit?: Suit) => {
    const next: Round = {
      ...r,
      you: r.you.filter((c) => c.id !== card.id),
      cpu: r.cpu.filter((c) => c.id !== card.id),
      discard: [...r.discard, card],
      suit: card.rank === 8 ? (chosenSuit ?? card.suit) : card.suit,
      drew: false,
    };
    const hand = who === 0 ? next.you : next.cpu;
    const name = who === 0 ? 'You' : 'CPU';
    if (hand.length === 0) { endRound(next, who, `${name} played the last card!`); return; }
    if (card.rank === 2) {
      const after = drawCards(next, (1 - who) as 0 | 1, 2);
      after.turn = who;
      setRound(after); sfx.hit();
      setMessage(`${name} played a 2 — ${who === 0 ? 'CPU draws 2 and is skipped. Go again!' : 'you draw 2 and are skipped. CPU goes again.'}`);
      return;
    }
    if (card.rank === 12) {
      next.turn = who;
      setRound(next); sfx.click();
      setMessage(`${name} played a Queen — skip! ${who === 0 ? 'Go again.' : 'CPU goes again.'}`);
      return;
    }
    next.turn = (1 - who) as 0 | 1;
    setRound(next); sfx.click();
    setMessage(card.rank === 8
      ? `${name} played an 8 — suit is now ${SUIT_NAMES[next.suit]} ${SUITS[next.suit]}. ${who === 0 ? 'CPU to play.' : 'Your turn.'}`
      : who === 0 ? 'CPU to play.' : 'Your turn — match the suit or rank, or play an 8.');
  }, [endRound]);

  const humanPlay = (card: Card) => {
    const s = stateRef.current;
    if (s.paused || s.matchOver || s.round.turn !== 0 || s.choosingSuit) return;
    if (!playable(card, s.round)) { setMessage(`That card does not match ${SUIT_NAMES[s.round.suit]} or ${rankLabel(topOf(s.round).rank)}.`); return; }
    if (card.rank === 8 && s.round.you.length > 1) { setChoosingSuit(card); setMessage('Wild 8! Choose the new suit.'); return; }
    applyPlay(s.round, 0, card);
  };

  const humanDraw = () => {
    const s = stateRef.current;
    if (s.paused || s.matchOver || s.round.turn !== 0 || s.round.drew || s.choosingSuit) return;
    if (s.round.deck.length === 0 && s.round.discard.length <= 1) {
      // Stalemate: lower hand value wins the difference.
      const y = s.round.you.reduce((a, c) => a + cardPoints(c), 0);
      const c = s.round.cpu.reduce((a, x) => a + cardPoints(x), 0);
      if (y === c) { setMessage('No cards left and hands are tied — round replayed.'); setRound(deal()); return; }
      endRound(s.round, y < c ? 0 : 1, 'No cards left to draw.');
      return;
    }
    const next = drawCards(s.round, 0, 1);
    next.drew = true;
    setRound(next); sfx.click();
    setMessage(next.you.some((c) => playable(c, next)) ? 'You drew a card — play one, or end your turn.' : 'Still nothing playable — end your turn.');
  };

  const humanPass = () => {
    const s = stateRef.current;
    if (s.paused || s.matchOver || s.round.turn !== 0 || !s.round.drew) return;
    setRound({ ...s.round, turn: 1, drew: false });
    setMessage('You pass. CPU to play.');
  };

  // CPU turn
  useEffect(() => {
    if (paused || matchOver || round.turn !== 1) return;
    const t = setTimeout(() => {
      const r = stateRef.current.round;
      if (r.turn !== 1) return;
      const options = r.cpu.filter((c) => playable(c, r));
      if (options.length === 0) {
        if (!r.drew) {
          const next = drawCards(r, 1, 1); next.drew = true;
          setRound(next); setMessage('CPU draws a card…'); sfx.click();
        } else {
          setRound({ ...r, turn: 0, drew: false });
          setMessage('CPU cannot play and passes. Your turn.');
        }
        return;
      }
      // Prefer shedding high cards, keep 8s for emergencies, use 2/Q to keep momentum.
      const sorted = [...options].sort((a, b) => {
        const val = (c: Card) => (c.rank === 8 ? -5 : cardPoints(c) + (c.rank === 2 || c.rank === 12 ? 6 : 0));
        return val(b) - val(a);
      });
      const card = sorted[0];
      let suit: Suit | undefined;
      if (card.rank === 8) {
        const counts = [0, 0, 0, 0];
        r.cpu.forEach((c) => { if (c.id !== card.id) counts[c.suit]++; });
        suit = counts.indexOf(Math.max(...counts)) as Suit;
      }
      applyPlay(r, 1, card, suit);
    }, 850);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, paused, matchOver]);

  useKeys((e) => {
    const n = e.key === '0' ? 10 : Number(e.key);
    if (n >= 1 && n <= 10) {
      const card = stateRef.current.round.you[n - 1];
      if (card) humanPlay(card);
    }
    if (e.key.toLowerCase() === 'd') humanDraw();
    if (e.key === 'Enter') humanPass();
  }, []);

  const restart = () => {
    setRound(deal()); setScores([0, 0]); setRoundNo(1); setMatchOver(false); setPaused(false); setChoosingSuit(null);
    setMessage('New match — first to 200. Your turn.');
  };

  const top = topOf(round);
  const cardFace = (c: Card, opts: { playableCard?: boolean; onClick?: () => void; small?: boolean }) => {
    const red = c.suit === 1 || c.suit === 2;
    return (
      <button key={c.id} type="button" data-card={c.id} data-playable={opts.playableCard ? '1' : '0'}
        disabled={!opts.onClick} onClick={opts.onClick}
        aria-label={`${rankLabel(c.rank)} of ${SUIT_NAMES[c.suit]}`}
        className={`${opts.small ? 'h-16 w-11 text-base' : 'h-20 w-14 text-lg sm:h-28 sm:w-20 sm:text-2xl'} relative shrink-0 rounded-xl border-2 bg-white font-black shadow transition dark:bg-neutral-100 ${red ? 'text-red-600' : 'text-neutral-900'} ${opts.playableCard ? 'cursor-pointer border-pink-500 hover:-translate-y-2 hover:shadow-lg' : 'border-neutral-300'} ${opts.onClick && !opts.playableCard ? 'cursor-pointer opacity-70 hover:-translate-y-1' : ''}`}>
        <span className="absolute left-1.5 top-1 leading-none">{rankLabel(c.rank)}<span className="block text-sm">{SUITS[c.suit]}</span></span>
        <span className="absolute inset-0 grid place-items-center text-3xl">{SUITS[c.suit]}</span>
        {c.rank === 8 && <span className="absolute bottom-1 right-1 rounded bg-violet-600 px-1 text-[9px] font-bold text-white">WILD</span>}
      </button>
    );
  };

  return (
    <div data-testid="crazy-eights-board" data-turn={round.turn} data-you={round.you.length} data-cpu={round.cpu.length} data-score={scores[0]}>
      <Hud items={[['You', scores[0]], ['CPU', scores[1]], ['Round', roundNo], ['Wins', Math.max(best, winsRef.current)], ['Suit', `${SUITS[round.suit]} ${SUIT_NAMES[round.suit]}`]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>

      <div className="rounded-3xl bg-gradient-to-br from-emerald-800 to-teal-900 p-4 shadow-inner sm:p-6">
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2" aria-label={`CPU has ${round.cpu.length} cards`}>
          {round.cpu.map((c) => (
            <div key={c.id} className="h-14 w-9 shrink-0 rounded-lg sm:h-20 sm:w-14 border-2 border-white/40 bg-gradient-to-br from-violet-600 to-pink-600 shadow sm:h-20 sm:w-14" />
          ))}
          <span className="ml-2 rounded-full bg-black/40 px-3 py-1 text-sm font-bold text-white">🤖 CPU · {round.cpu.length}</span>
        </div>

        <div className="my-6 flex items-center justify-center gap-6">
          <button type="button" onClick={humanDraw} disabled={round.turn !== 0 || round.drew || paused || matchOver}
            aria-label={`Draw a card, ${round.deck.length} left`}
            className="grid h-20 w-14 place-items-center rounded-xl border-2 border-white/50 bg-gradient-to-br from-indigo-600 to-violet-700 font-black text-white shadow transition enabled:cursor-pointer enabled:hover:-translate-y-1 disabled:opacity-60 sm:h-28 sm:w-20">
            <span className="text-center text-sm leading-tight">DRAW<span className="block text-lg">{round.deck.length}</span></span>
          </button>
          <div className="text-center">
            {cardFace(top, {})}
            <div className="mt-1 text-xs font-bold text-white/80">match {SUITS[round.suit]} or {rankLabel(top.rank)}</div>
          </div>
        </div>

        {choosingSuit ? (
          <div className="flex flex-wrap items-center justify-center gap-2 pb-2">
            <span className="font-bold text-white">Choose suit:</span>
            {SUITS.map((s, i) => (
              <button key={s} type="button" data-suit={i} aria-label={`Choose ${SUIT_NAMES[i]}`}
                onClick={() => { const c = choosingSuit; setChoosingSuit(null); applyPlay(stateRef.current.round, 0, c, i as Suit); }}
                className={`rounded-xl bg-white px-5 py-3 text-2xl font-black shadow transition hover:-translate-y-1 ${i === 1 || i === 2 ? 'text-red-600' : 'text-neutral-900'}`}>{s}</button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-end justify-center gap-1.5 sm:gap-2" aria-label="Your hand">
            {round.you.map((c) => cardFace(c, { playableCard: round.turn === 0 && playable(c, round), onClick: () => humanPlay(c) }))}
          </div>
        )}
      </div>

      <p data-testid="crazy-eights-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {round.turn === 0 && !round.drew && !matchOver && <button type="button" className="btn-secondary" onClick={humanDraw}>Draw a card (D)</button>}
        {round.turn === 0 && round.drew && !matchOver && <button type="button" className="btn-primary" onClick={humanPass}>End turn (Enter)</button>}
        {matchOver && <button type="button" className="btn-primary" onClick={restart}>Play again</button>}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Match the suit or rank. 8s are wild — you choose the suit. A 2 makes your rival draw two and skip; a Queen skips. Empty your hand to score the value of the CPU&apos;s cards (8 = 50, face cards = 10). First to 200 wins the match. Keys 1–0 play a card.</p>
    </div>
  );
}
