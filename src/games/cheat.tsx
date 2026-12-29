import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Cheat (I Doubt It): claim the next rank in sequence — truthfully or
// not. Anyone caught lying picks up the whole pile; a wrong challenge
// means the challenger picks it up. First to shed every card (and
// survive the challenge window) wins.
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const NAMES = ['You', 'CPU Ana', 'CPU Ben', 'CPU Cleo'];
interface Card { rank: number; suit: number }
const shuffle = <T,>(a: T[]) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
function deal(): Card[][] {
  const deck = shuffle(RANKS.flatMap((_, rank) => SUITS.map((_, suit) => ({ rank, suit }))));
  return [0, 1, 2, 3].map((p) => deck.filter((_, i) => i % 4 === p).sort((a, b) => a.rank - b.rank || a.suit - b.suit));
}
type Phase = 'ready' | 'play' | 'cpu-challenge' | 'challenge' | 'over';
interface LastPlay { player: number; cards: Card[]; rank: number }

export default function Cheat() {
  const [hands, setHands] = useState<Card[][]>(deal);
  const [pile, setPile] = useState<Card[]>([]);
  const [last, setLast] = useState<LastPlay | null>(null);
  const [turn, setTurn] = useState(0);
  const [claim, setClaim] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [plays, setPlays] = useState(0);
  const [challenges, setChallenges] = useState(0);
  const [caught, setCaught] = useState(0);
  const [msg, setMsg] = useState('Shed all your cards by claiming A, 2, 3… in turn. Bluff if you dare — but don’t get caught!');
  const { best, submit } = useHighScore('cheat');
  const score = Math.max(0, (13 - hands[0].length) * 40 + caught * 75 + (phase === 'over' && hands[0].length === 0 ? 500 : 0));
  const truthInHand = useMemo(() => hands[0].filter((c) => c.rank === claim).length, [hands, claim]);

  const start = () => {
    setHands(deal()); setPile([]); setLast(null); setTurn(0); setClaim(0);
    setSelected([]); setPlays(0); setChallenges(0); setCaught(0); setPaused(false);
    setPhase('play'); setMsg('Your turn — claim Aces. Select 1–4 cards and play them face down.');
  };

  const advance = (fromPlayer: number, currentHands: Card[][]) => {
    if (currentHands[fromPlayer].length === 0) {
      setPhase('over');
      setMsg(fromPlayer === 0 ? '🏆 You shed every card — champion bluffer!' : `${NAMES[fromPlayer]} shed every card and wins.`);
      if (fromPlayer === 0) { submit(score + 500); sfx.win(); } else sfx.over();
      return;
    }
    const next = (fromPlayer + 1) % 4;
    setTurn(next); setClaim((c) => (c + 1) % 13); setPhase('play');
    setMsg(next === 0 ? `Your turn — claim ${RANKS[(claim + 1) % 13]}s.` : `${NAMES[next]} is thinking…`);
  };

  const resolveChallenge = (challenger: number) => {
    if (!last) return;
    setChallenges((n) => n + 1);
    const lied = last.cards.some((c) => c.rank !== last.rank);
    const picker = lied ? last.player : challenger;
    const nh = hands.map((h, i) => (i === picker ? [...h, ...pile].sort((a, b) => a.rank - b.rank || a.suit - b.suit) : h));
    setHands(nh); setPile([]);
    if (lied && challenger === 0) setCaught((n) => n + 1);
    setMsg(lied
      ? `🚨 Caught! ${NAMES[last.player]} played ${last.cards.map((c) => RANKS[c.rank] + SUITS[c.suit]).join(' ')} as ${RANKS[last.rank]}s and picks up ${pile.length} cards.`
      : `✅ Honest! ${NAMES[last.player]} really played ${RANKS[last.rank]}s — ${NAMES[challenger]} picks up ${pile.length} cards.`);
    (lied === (challenger === 0) ? sfx.score : sfx.hit)();
    const playedBy = last.player;
    setLast(null);
    // Next claim continues the sequence; player after the one who played.
    setTimeout(() => { if (!paused) advance(playedBy, nh); }, 900);
    setPhase('play'); setTurn(-1);
  };

  const playCards = (player: number, cards: Card[], currentHands: Card[][]) => {
    const nh = currentHands.map((h, i) => (i === player ? h.filter((c) => !cards.includes(c)) : h));
    setHands(nh); setPile((p) => [...p, ...cards]);
    setLast({ player, cards, rank: claim }); setPlays((n) => n + 1); setSelected([]);
    setMsg(`${NAMES[player]} played ${cards.length} card${cards.length > 1 ? 's' : ''} claiming ${RANKS[claim]}${cards.length > 1 ? 's' : ''}.`);
    sfx.click();
    setPhase(player === 0 ? 'cpu-challenge' : 'challenge');
  };

  const humanPlay = () => {
    if (phase !== 'play' || turn !== 0 || paused || selected.length === 0) return;
    playCards(0, selected.map((i) => hands[0][i]), hands);
  };

  // CPU decides whether to challenge you
  useEffect(() => {
    if (phase !== 'cpu-challenge' || paused || !last) return;
    const t = setTimeout(() => {
      const lied = last.cards.some((c) => c.rank !== last.rank);
      const p = lied ? 0.34 + last.cards.length * 0.1 : 0.1 + last.cards.length * 0.04;
      if (Math.random() < p) resolveChallenge(1 + Math.floor(Math.random() * 3));
      else { setMsg('No one challenges you. Phew!'); advance(0, hands); }
    }, 950);
    return () => clearTimeout(t);
  }, [phase, paused, last]); // eslint-disable-line

  // CPU plays, then you get a challenge window
  useEffect(() => {
    if (phase !== 'play' || turn <= 0 || paused) return;
    const t = setTimeout(() => {
      const hand = hands[turn];
      const truth = hand.filter((c) => c.rank === claim);
      let cards: Card[];
      if (truth.length && Math.random() < 0.82) cards = truth.slice(0, 1 + Math.floor(Math.random() * truth.length));
      else cards = shuffle(hand).slice(0, Math.min(hand.length, 1 + Math.floor(Math.random() * 3)));
      playCards(turn, cards, hands);
    }, 900);
    return () => clearTimeout(t);
  }, [phase, turn, paused, hands, claim]); // eslint-disable-line

  useEffect(() => {
    if (phase !== 'challenge' || paused || !last) return;
    const t = setTimeout(() => { setMsg('You let it pass.'); advance(last.player, hands); }, 3200);
    return () => clearTimeout(t);
  }, [phase, paused, last]); // eslint-disable-line

  useKeys((e) => {
    if (e.key === 'Enter') humanPlay();
    if (e.key.toLowerCase() === 'c' && phase === 'challenge' && !paused) resolveChallenge(0);
  }, [phase, turn, paused, selected, hands, last, pile]);

  return (
    <div data-testid="cheat-board" data-phase={phase} data-turn={turn} data-plays={plays} data-challenges={challenges} data-you={hands[0].length} data-pile={pile.length} data-claim={RANKS[claim]}>
      <Hud items={[['Score', score], ['Best', best], ['Your cards', hands[0].length], ['Pile', pile.length], ['Claim', RANKS[claim]]]}>
        {phase === 'ready' || phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-xl px-2 py-2 ${turn === p ? 'bg-amber-200 font-bold dark:bg-amber-900' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
            🤖 {NAMES[p]}<br /><span className="text-lg">{'🂠'.repeat(Math.min(6, hands[p].length))}</span> {hands[p].length}
          </div>
        ))}
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-xl bg-neutral-800 px-4 py-3 text-white">🂠 Pile: {pile.length}</span>
        {phase === 'challenge' && last && (
          <button type="button" className="btn-primary !bg-red-600" disabled={paused} onClick={() => resolveChallenge(0)}>🚨 Cheat! Challenge {NAMES[last.player]}</button>
        )}
        {phase === 'play' && turn === 0 && (
          <button type="button" className="btn-primary" disabled={paused || selected.length === 0} onClick={humanPlay}>
            Play {selected.length || ''} as {RANKS[claim]}{selected.length > 1 ? 's' : ''}
          </button>
        )}
      </div>
      <p className="mb-2 text-center text-sm opacity-70">
        {phase === 'play' && turn === 0 ? `Select 1–4 cards (you hold ${truthInHand} real ${RANKS[claim]}${truthInHand === 1 ? '' : 's'} — bluffing is allowed!).` : 'Your hand:'}
      </p>
      <div className="flex flex-wrap justify-center gap-1.5">
        {hands[0].map((c, i) => (
          <button key={`${c.rank}-${c.suit}`} type="button" data-card={i} disabled={!(phase === 'play' && turn === 0) || paused}
            aria-label={`Card ${RANKS[c.rank]} of ${SUITS[c.suit]}`}
            onClick={() => setSelected((s) => (s.includes(i) ? s.filter((x) => x !== i) : s.length < 4 ? [...s, i] : s))}
            className={`h-16 w-11 rounded-lg border-2 bg-white text-base font-bold shadow transition ${c.suit % 2 ? 'text-red-600' : 'text-neutral-900'} ${selected.includes(i) ? '-translate-y-2 border-amber-500 ring-2 ring-amber-400' : 'border-neutral-300'} ${c.rank === claim && phase === 'play' && turn === 0 ? 'outline outline-2 outline-emerald-400' : ''}`}>
            {RANKS[c.rank]}<br />{SUITS[c.suit]}
          </button>
        ))}
        {hands[0].length === 0 && <span className="py-4 text-lg">🎉 No cards left!</span>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Claims run A → K in turn · Enter plays · C challenges · caught liars pick up the pile.</p>
    </div>
  );
}
