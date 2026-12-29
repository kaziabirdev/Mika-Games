import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Color Cards — an Uno-style shedding game vs the CPU. Match colour or
// symbol; Skip/Reverse skip the rival, +2/+4 stack the pain, Wilds pick a
// new colour. First to empty their hand scores the rival's remaining points;
// first to 300 wins the match. Shout "ONE!" at one card or draw two.
type Colour = 0 | 1 | 2 | 3;
type Kind = 'num' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';
interface Card { colour: Colour | -1; kind: Kind; num: number; id: number }
const NAMES = ['Red', 'Yellow', 'Green', 'Blue'];
const BG = ['bg-red-500', 'bg-amber-400', 'bg-green-500', 'bg-blue-500'];
const TEXT = ['text-red-600', 'text-amber-600', 'text-green-600', 'text-blue-600'];
const label = (c: Card) => (c.kind === 'num' ? String(c.num) : c.kind === 'skip' ? '⊘' : c.kind === 'reverse' ? '⇄' : c.kind === 'draw2' ? '+2' : c.kind === 'wild' ? '🌈' : '+4');
const points = (c: Card) => (c.kind === 'num' ? c.num : c.kind === 'wild' || c.kind === 'wild4' ? 50 : 20);
const shuffle = <T,>(a: T[]): T[] => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

function buildDeck(): Card[] {
  const deck: Card[] = []; let id = 0;
  for (let colour = 0 as Colour; colour < 4; colour++) {
    deck.push({ colour, kind: 'num', num: 0, id: id++ });
    for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) deck.push({ colour, kind: 'num', num: n, id: id++ });
    for (const kind of ['skip', 'reverse', 'draw2'] as Kind[]) for (let k = 0; k < 2; k++) deck.push({ colour, kind, num: -1, id: id++ });
  }
  for (let k = 0; k < 4; k++) deck.push({ colour: -1, kind: 'wild', num: -1, id: id++ });
  for (let k = 0; k < 4; k++) deck.push({ colour: -1, kind: 'wild4', num: -1, id: id++ });
  return shuffle(deck);
}

interface Round { you: Card[]; cpu: Card[]; deck: Card[]; discard: Card[]; colour: Colour; turn: 0 | 1; drew: boolean; saidOne: boolean }
function deal(): Round {
  const deck = buildDeck();
  const you = deck.splice(0, 7), cpu = deck.splice(0, 7);
  let top = deck.pop()!;
  while (top.kind !== 'num') { deck.unshift(top); top = deck.pop()!; } // start on a plain number
  return { you, cpu, deck, discard: [top], colour: top.colour as Colour, turn: 0, drew: false, saidOne: false };
}
const topOf = (r: Round) => r.discard[r.discard.length - 1];
const playable = (c: Card, r: Round) => c.colour === -1 || c.colour === r.colour || (c.kind === topOf(r).kind && (c.kind !== 'num' || c.num === topOf(r).num));

export default function ColorCards() {
  const [round, setRound] = useState<Round>(deal);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [message, setMessage] = useState('Your turn — match the colour or symbol.');
  const [choosing, setChoosing] = useState<Card | null>(null);
  const [paused, setPaused] = useState(false);
  const [matchOver, setMatchOver] = useState(false);
  const [roundNo, setRoundNo] = useState(1);
  const { best, submit } = useHighScore('color-cards-wins');
  const winsRef = useRef(best);
  const st = useRef({ round, scores, paused, matchOver, choosing });
  st.current = { round, scores, paused, matchOver, choosing };

  const drawInto = (r: Round, who: 0 | 1, n: number): Round => {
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

  const endRound = useCallback((r: Round, winner: 0 | 1) => {
    const pts = (winner === 0 ? r.cpu : r.you).reduce((a, c) => a + points(c), 0);
    const next: [number, number] = [...st.current.scores] as [number, number];
    next[winner] += pts;
    setScores(next); setRound(r);
    if (next[winner] >= 300) {
      setMatchOver(true);
      if (winner === 0) { winsRef.current += 1; submit(winsRef.current); sfx.win(); } else sfx.over();
      setMessage(winner === 0 ? `🏆 You win the match ${next[0]}–${next[1]}!` : `CPU wins the match ${next[1]}–${next[0]}.`);
    } else {
      if (winner === 0) sfx.score(); else sfx.hit();
      setMessage(`${winner === 0 ? '🎉 You empty your hand' : 'CPU empties its hand'} and scores ${pts}. Next round…`);
      setTimeout(() => {
        if (st.current.paused || st.current.matchOver) return;
        setRound(deal()); setRoundNo((n) => n + 1);
        setMessage('New round — your turn.');
      }, 2200);
    }
  }, [submit]);

  // Apply a played card; returns via setRound and schedules CPU when needed.
  const applyPlay = useCallback((r0: Round, who: 0 | 1, card: Card, chosen: Colour) => {
    let r: Round = {
      ...r0,
      you: r0.you.filter((c) => c.id !== card.id),
      cpu: r0.cpu.filter((c) => c.id !== card.id),
      discard: [...r0.discard, card],
      colour: card.colour === -1 ? chosen : (card.colour as Colour),
      drew: false,
    };
    const hand = who === 0 ? r.you : r.cpu;
    const whoName = who === 0 ? 'You play' : 'CPU plays';
    const cardName = card.colour === -1 ? (card.kind === 'wild4' ? 'Wild +4' : 'Wild') : `${NAMES[card.colour]} ${label(card)}`;
    if (hand.length === 0) { endRound(r, who); return; }
    // "ONE!" rule for the human: must have pressed the button before playing down to 1.
    if (who === 0 && hand.length === 1 && !r.saidOne) {
      r = drawInto(r, 0, 2);
      setMessage('😱 You forgot to shout ONE! Draw 2 penalty.');
      sfx.hit();
    } else if (who === 1 && hand.length === 1) {
      setMessage('🤖 CPU shouts "ONE!" — one card left!');
      sfx.hit();
    } else {
      setMessage(`${whoName} ${cardName}${card.colour === -1 ? ` — colour is now ${NAMES[chosen]}` : ''}.`);
      sfx.click();
    }
    r = { ...r, saidOne: false };
    const foe = (1 - who) as 0 | 1;
    if (card.kind === 'draw2' || card.kind === 'wild4') {
      r = drawInto(r, foe, card.kind === 'draw2' ? 2 : 4);
      r = { ...r, turn: who }; // foe loses the turn
      setMessage((m) => `${m} ${foe === 0 ? 'You draw' : 'CPU draws'} ${card.kind === 'draw2' ? 2 : 4} and skip!`);
    } else if (card.kind === 'skip' || card.kind === 'reverse') {
      r = { ...r, turn: who };
      setMessage((m) => `${m} ${foe === 0 ? 'Your' : "CPU's"} turn is skipped!`);
    } else {
      r = { ...r, turn: foe };
    }
    setRound(r);
  }, [endRound]);

  // CPU turn driver.
  useEffect(() => {
    if (round.turn !== 1 || paused || matchOver) return;
    const t = setTimeout(() => {
      const r = st.current.round;
      if (r.turn !== 1 || st.current.paused || st.current.matchOver) return;
      const options = r.cpu.filter((c) => playable(c, r));
      if (options.length === 0) {
        let next = drawInto(r, 1, 1);
        const drawn = next.cpu[next.cpu.length - 1];
        if (drawn && playable(drawn, next)) {
          setMessage('CPU draws a card… and plays it!');
          const colour = drawn.colour === -1 ? bestColour(next.cpu) : (drawn.colour as Colour);
          applyPlay(next, 1, drawn, colour);
        } else {
          next = { ...next, turn: 0, drew: false };
          setRound(next);
          setMessage('CPU draws a card and passes. Your turn.');
        }
        return;
      }
      // Prefer action cards, keep wilds for later unless hand is small.
      const rank = (c: Card) => (c.kind === 'wild4' ? (r.cpu.length <= 3 ? 0 : 5) : c.kind === 'wild' ? 4 : c.kind === 'num' ? 3 : 1);
      const card = [...options].sort((a, b) => rank(a) - rank(b) || points(b) - points(a))[0];
      applyPlay(r, 1, card, card.colour === -1 ? bestColour(r.cpu) : (card.colour as Colour));
    }, 850);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, paused, matchOver]);

  const bestColour = (hand: Card[]): Colour => {
    const counts = [0, 0, 0, 0];
    hand.forEach((c) => { if (c.colour >= 0) counts[c.colour]++; });
    return counts.indexOf(Math.max(...counts)) as Colour;
  };

  const humanPlay = (card: Card) => {
    const r = st.current.round;
    if (r.turn !== 0 || paused || matchOver || choosing) return;
    if (!playable(card, r)) { setMessage(`That card does not match ${NAMES[r.colour]} or ${label(topOf(r))}.`); sfx.hit(); return; }
    if (card.colour === -1) { setChoosing(card); return; }
    applyPlay(r, 0, card, card.colour as Colour);
  };
  const humanDraw = () => {
    const r = st.current.round;
    if (r.turn !== 0 || r.drew || paused || matchOver) return;
    const next = { ...drawInto(r, 0, 1), drew: true };
    setRound(next);
    const drawn = next.you[next.you.length - 1];
    setMessage(drawn && playable(drawn, next) ? 'You drew a playable card — play it or end your turn.' : 'No match. End your turn.');
    sfx.click();
  };
  const humanPass = () => {
    const r = st.current.round;
    if (r.turn !== 0 || !r.drew || paused || matchOver) return;
    setRound({ ...r, turn: 1, drew: false });
    setMessage('CPU is thinking…');
  };

  useKeys((e) => {
    if (e.key >= '1' && e.key <= '9') { const c = st.current.round.you[Number(e.key) - 1]; if (c) humanPlay(c); }
    if (e.key === '0') { const c = st.current.round.you[9]; if (c) humanPlay(c); }
    if (e.key.toLowerCase() === 'd') humanDraw();
    if (e.key === 'Enter') humanPass();
    if (e.key.toLowerCase() === 'o') setRound((r) => ({ ...r, saidOne: true }));
  }, []);

  const restart = () => {
    setRound(deal()); setScores([0, 0]); setRoundNo(1); setMatchOver(false); setPaused(false); setChoosing(null);
    setMessage('New match — first to 300. Your turn.');
  };

  const top = topOf(round);
  const face = (c: Card, opts: { canPlay?: boolean; onClick?: () => void }) => (
    <button key={c.id} type="button" data-card={c.id} data-playable={opts.canPlay ? '1' : '0'}
      disabled={!opts.onClick} onClick={opts.onClick}
      aria-label={`${c.colour === -1 ? '' : NAMES[c.colour] + ' '}${label(c)}`}
      className={`relative h-20 w-14 shrink-0 rounded-xl border-4 border-white font-black text-white shadow transition sm:h-24 sm:w-[4.25rem] ${c.colour === -1 ? 'bg-gradient-to-br from-red-500 via-amber-400 to-blue-600' : BG[c.colour]} ${opts.canPlay ? 'cursor-pointer -translate-y-2 ring-2 ring-pink-500 hover:-translate-y-3' : ''} ${opts.onClick && !opts.canPlay ? 'cursor-pointer opacity-80 hover:-translate-y-1' : ''}`}>
      <span className="absolute left-1 top-0.5 text-xs drop-shadow">{label(c)}</span>
      <span className="absolute inset-0 grid place-items-center text-2xl drop-shadow sm:text-3xl">{label(c)}</span>
      <span className="absolute bottom-0.5 right-1 rotate-180 text-xs drop-shadow">{label(c)}</span>
    </button>
  );

  return (
    <div data-testid="color-cards-board" data-turn={round.turn} data-you={round.you.length} data-cpu={round.cpu.length} data-score={scores[0]}>
      <Hud items={[['You', scores[0]], ['CPU', scores[1]], ['Round', roundNo], ['Match wins', Math.max(best, winsRef.current)], ['Colour', NAMES[round.colour]]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>

      <div className="rounded-3xl bg-gradient-to-br from-indigo-900 to-violet-950 p-4 shadow-inner sm:p-6">
        <div className="flex flex-wrap items-center justify-center gap-1.5" aria-label={`CPU has ${round.cpu.length} cards`}>
          {round.cpu.map((c) => (
            <div key={c.id} className="grid h-14 w-9 shrink-0 place-items-center rounded-lg border-2 border-white/50 bg-gradient-to-br from-pink-600 to-violet-700 text-sm font-black text-white shadow sm:h-16 sm:w-11">M</div>
          ))}
          <span className="ml-2 rounded-full bg-black/40 px-3 py-1 text-sm font-bold text-white">🤖 CPU · {round.cpu.length}{round.cpu.length === 1 ? ' · ONE!' : ''}</span>
        </div>

        <div className="my-6 flex items-center justify-center gap-6">
          <button type="button" onClick={humanDraw} disabled={round.turn !== 0 || round.drew || paused || matchOver}
            aria-label={`Draw a card, ${round.deck.length} left`}
            className="grid h-20 w-14 place-items-center rounded-xl border-4 border-white/60 bg-gradient-to-br from-pink-600 to-violet-700 font-black text-white shadow transition enabled:cursor-pointer enabled:hover:-translate-y-1 disabled:opacity-60 sm:h-24 sm:w-[4.25rem]">
            <span className="text-center text-xs leading-tight">DRAW<span className="block text-lg">{round.deck.length}</span></span>
          </button>
          <div className="text-center">
            {face(top, {})}
            <div className={`mt-1 text-xs font-black ${TEXT[round.colour]} bg-white/90 rounded-full px-2 py-0.5`}>match {NAMES[round.colour]} or {label(top)}</div>
          </div>
        </div>

        {choosing ? (
          <div className="flex flex-wrap items-center justify-center gap-2 pb-2">
            <span className="font-bold text-white">Choose colour:</span>
            {NAMES.map((n, i) => (
              <button key={n} type="button" data-colour={i} aria-label={`Choose ${n}`}
                onClick={() => { const c = choosing; setChoosing(null); applyPlay(st.current.round, 0, c, i as Colour); }}
                className={`rounded-xl px-5 py-3 font-black text-white shadow transition hover:-translate-y-1 ${BG[i]}`}>{n}</button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-end justify-center gap-1.5 sm:gap-2" aria-label="Your hand">
            {round.you.map((c) => face(c, { canPlay: round.turn === 0 && playable(c, round), onClick: () => humanPlay(c) }))}
          </div>
        )}
      </div>

      <p data-testid="color-cards-message" className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {round.turn === 0 && round.you.length === 2 && !matchOver && (
          <button type="button" className={round.saidOne ? 'btn-secondary' : 'btn-primary'} onClick={() => { setRound((r) => ({ ...r, saidOne: true })); sfx.score(); }}>
            {round.saidOne ? 'ONE! ✓' : '📣 Shout ONE! (O)'}
          </button>
        )}
        {round.turn === 0 && !round.drew && !matchOver && <button type="button" className="btn-secondary" onClick={humanDraw}>Draw a card (D)</button>}
        {round.turn === 0 && round.drew && !matchOver && <button type="button" className="btn-primary" onClick={humanPass}>End turn (Enter)</button>}
        {matchOver && <button type="button" className="btn-primary" onClick={restart}>Play again</button>}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Match the colour or symbol. ⊘ Skip and ⇄ Reverse skip your rival; +2 and Wild +4 make them draw and skip; 🌈 Wild changes the colour. At 2 cards, shout ONE! before playing down to 1 — or draw 2. Empty your hand to score the CPU&apos;s remaining points (actions 20, wilds 50). First to 300 wins. Keys 1–0 play a card.</p>
    </div>
  );
}
