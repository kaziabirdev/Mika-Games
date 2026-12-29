import { useEffect, useRef, useState } from 'react';
import { Coins, Hand, Plus, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

interface Card { rank: string; suit: string; value: number }
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS: [string, number][] = [['A', 11], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7], ['8', 8], ['9', 9], ['10', 10], ['J', 10], ['Q', 10], ['K', 10]];
function shoe(): Card[] {
  const deck: Card[] = [];
  for (let d = 0; d < 4; d++) for (const suit of SUITS) for (const [rank, value] of RANKS) deck.push({ rank, suit, value });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return deck;
}
export function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = cards.reduce((s, c) => s + c.value, 0);
  let aces = cards.filter((c) => c.rank === 'A').length;
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { total, soft: aces > 0 };
}
const isBlackjack = (cards: Card[]) => cards.length === 2 && handValue(cards).total === 21;

type Phase = 'betting' | 'playing' | 'dealer' | 'done';
const CHIPS = [10, 25, 50, 100];

function PlayingCard({ card, hidden = false, delay = 0 }: { card?: Card; hidden?: boolean; delay?: number }) {
  const red = card && (card.suit === '♥' || card.suit === '♦');
  return (
    <div className="relative h-28 w-20 shrink-0 [perspective:600px] sm:h-32 sm:w-[5.5rem]" style={{ animation: `bj-deal .35s ${delay}ms both` }}>
      <style>{'@keyframes bj-deal{from{opacity:0;transform:translateY(-18px) rotate(-4deg)}to{opacity:1;transform:none}}'}</style>
      {hidden || !card ? (
        <div className="grid h-full w-full place-items-center rounded-xl border-2 border-white/70 bg-gradient-to-br from-violet-600 to-pink-600 shadow-lg">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-white/20 text-xl font-black text-white">M</span>
        </div>
      ) : (
        <div className={`relative h-full w-full rounded-xl border border-neutral-300 bg-white shadow-lg ${red ? 'text-red-600' : 'text-neutral-900'}`}>
          <span className="absolute left-1.5 top-1 text-sm font-black leading-none">{card.rank}<br /><span className="text-base">{card.suit}</span></span>
          <span className="absolute inset-0 grid place-items-center text-4xl">{card.suit}</span>
          <span className="absolute bottom-1 right-1.5 rotate-180 text-sm font-black leading-none">{card.rank}<br /><span className="text-base">{card.suit}</span></span>
        </div>
      )}
    </div>
  );
}

export default function Blackjack() {
  const [deck, setDeck] = useState<Card[]>(shoe);
  const [player, setPlayer] = useState<Card[]>([]);
  const [dealer, setDealer] = useState<Card[]>([]);
  const [chips, setChips] = useState(1000);
  const [bet, setBet] = useState(0);
  const [phase, setPhase] = useState<Phase>('betting');
  const [message, setMessage] = useState('Place your bet to start. Blackjack pays 3:2!');
  const [stats, setStats] = useState({ won: 0, lost: 0, push: 0 });
  const { best, submit } = useHighScore('blackjack-chips');
  const busy = useRef(false);

  useEffect(() => { submit(chips); }, [chips, submit]);

  const draw = (d: Card[], n: number): [Card[], Card[]] => {
    let cur = d;
    if (cur.length < 15) cur = shoe();
    return [cur.slice(0, n), cur.slice(n)];
  };

  const settle = (p: Card[], dl: Card[], wager: number) => {
    const pv = handValue(p).total, dv = handValue(dl).total;
    const pBj = isBlackjack(p), dBj = isBlackjack(dl);
    let payout = 0; let msg = '';
    if (pv > 21) { msg = `💥 Bust with ${pv}! Dealer wins.`; }
    else if (pBj && dBj) { payout = wager; msg = 'Both Blackjack — push. Bet returned.'; }
    else if (pBj) { payout = wager + Math.floor(wager * 1.5); msg = `🃏 BLACKJACK! You win ${Math.floor(wager * 1.5)} chips (3:2).`; }
    else if (dBj) { msg = 'Dealer has Blackjack. Dealer wins.'; }
    else if (dv > 21) { payout = wager * 2; msg = `🎉 Dealer busts with ${dv}! You win ${wager} chips.`; }
    else if (pv > dv) { payout = wager * 2; msg = `🎉 ${pv} beats ${dv} — you win ${wager} chips!`; }
    else if (pv < dv) { msg = `Dealer ${dv} beats your ${pv}.`; }
    else { payout = wager; msg = `Push at ${pv}. Bet returned.`; }
    setChips((c) => c + payout);
    setStats((s) => payout > wager ? { ...s, won: s.won + 1 } : payout === wager ? { ...s, push: s.push + 1 } : { ...s, lost: s.lost + 1 });
    setMessage(msg);
    setPhase('done');
    if (payout > wager) sfx.win(); else if (payout === 0) sfx.over(); else sfx.click();
    busy.current = false;
  };

  const dealerPlay = (p: Card[], dl: Card[], d: Card[], wager: number) => {
    setPhase('dealer');
    let cur = [...dl]; let rest = d;
    const step = () => {
      const v = handValue(cur);
      if (v.total < 17 || (v.total === 17 && v.soft)) {
        const [cards, next] = draw(rest, 1);
        cur = [...cur, ...cards]; rest = next;
        setDealer(cur); setDeck(rest); sfx.click();
        setTimeout(step, 650);
      } else settle(p, cur, wager);
    };
    setTimeout(step, 650);
  };

  const deal = () => {
    if (bet <= 0 || bet > chips || busy.current) return;
    busy.current = true;
    setChips((c) => c - bet);
    const [cards, rest] = draw(deck, 4);
    const p = [cards[0], cards[2]], dl = [cards[1], cards[3]];
    setPlayer(p); setDealer(dl); setDeck(rest);
    sfx.click();
    if (isBlackjack(p) || isBlackjack(dl)) {
      setPhase('dealer');
      setTimeout(() => settle(p, dl, bet), 900);
    } else {
      setPhase('playing');
      setMessage(`You have ${handValue(p).total}. Hit, stand, or double down?`);
      busy.current = false;
    }
  };
  const hit = () => {
    if (phase !== 'playing' || busy.current) return;
    const [cards, rest] = draw(deck, 1);
    const p = [...player, ...cards];
    setPlayer(p); setDeck(rest); sfx.click();
    const v = handValue(p).total;
    if (v > 21) { busy.current = true; setTimeout(() => settle(p, dealer, bet), 600); }
    else if (v === 21) { busy.current = true; dealerPlay(p, dealer, rest, bet); }
    else setMessage(`You have ${v}. Hit or stand?`);
  };
  const stand = () => { if (phase === 'playing' && !busy.current) { busy.current = true; dealerPlay(player, dealer, deck, bet); } };
  const doubleDown = () => {
    if (phase !== 'playing' || player.length !== 2 || chips < bet || busy.current) return;
    busy.current = true;
    const wager = bet * 2;
    setChips((c) => c - bet); setBet(wager);
    const [cards, rest] = draw(deck, 1);
    const p = [...player, ...cards];
    setPlayer(p); setDeck(rest); sfx.score();
    setMessage(`Doubled down! One card only — you have ${handValue(p).total}.`);
    setTimeout(() => { if (handValue(p).total > 21) settle(p, dealer, wager); else dealerPlay(p, dealer, rest, wager); }, 800);
  };
  const newRound = () => {
    setPlayer([]); setDealer([]); setPhase('betting');
    setBet((b) => Math.min(b, chips));
    setMessage(chips <= 0 ? 'Out of chips! Reset for a fresh 1,000.' : 'Place your bet to start. Blackjack pays 3:2!');
  };
  const resetAll = () => { setChips(1000); setBet(0); setStats({ won: 0, lost: 0, push: 0 }); setPlayer([]); setDealer([]); setDeck(shoe()); setPhase('betting'); setMessage('Fresh 1,000 chips. Place your bet!'); };

  const pv = handValue(player), dv = handValue(dealer);
  const showDealer = phase === 'dealer' || phase === 'done';
  return (
    <div>
      <Hud items={[['Chips', chips], ['Bet', bet], ['Best chips', Math.max(best, chips)], ['Won', stats.won], ['Lost', stats.lost]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={resetAll}><RotateCcw size={15} /> Reset 1,000</button>
      </Hud>
      <div className="rounded-3xl bg-gradient-to-b from-emerald-700 to-emerald-900 p-5 shadow-inner sm:p-7" data-testid="blackjack-table">
        <p className="text-center text-sm font-bold uppercase tracking-widest text-emerald-200">
          Dealer {dealer.length > 0 && (showDealer ? `· ${dv.total}${dv.soft && dv.total <= 21 ? ' (soft)' : ''}` : `· showing ${dealer[0].value}`)}
        </p>
        <div className="mt-3 flex min-h-32 flex-wrap justify-center gap-2.5" data-testid="dealer-hand">
          {dealer.length === 0 && <p className="self-center text-emerald-200/70">🂠 Dealer cards appear here</p>}
          {dealer.map((c, i) => <PlayingCard key={i} card={c} hidden={i === 1 && !showDealer} delay={i * 120} />)}
        </div>
        <p className="mx-auto mt-5 max-w-md rounded-full bg-black/25 px-4 py-2 text-center font-semibold text-white" data-testid="bj-message" aria-live="polite">{message}</p>
        <div className="mt-5 flex min-h-32 flex-wrap justify-center gap-2.5" data-testid="player-hand">
          {player.length === 0 && <p className="self-center text-emerald-200/70">Your cards appear here</p>}
          {player.map((c, i) => <PlayingCard key={i} card={c} delay={i * 120} />)}
        </div>
        <p className="mt-3 text-center text-sm font-bold uppercase tracking-widest text-emerald-200">
          You {player.length > 0 && `· ${pv.total}${pv.soft && pv.total <= 21 ? ' (soft)' : ''}${isBlackjack(player) ? ' · BLACKJACK' : ''}`}
        </p>
      </div>

      {phase === 'betting' && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {CHIPS.map((c) => (
            <button key={c} type="button" disabled={bet + c > chips} onClick={() => { setBet((b) => b + c); sfx.click(); }}
              className="grid h-16 w-16 place-items-center rounded-full border-4 border-dashed border-white bg-gradient-to-br from-rose-500 to-red-700 font-black text-white shadow-lg transition hover:scale-105 disabled:opacity-35" aria-label={`Add ${c} chips`}>
              {c}
            </button>
          ))}
          <button type="button" className="btn-secondary" onClick={() => setBet(0)} disabled={bet === 0}>Clear bet</button>
          <button type="button" className="btn-primary !px-7 !py-3 !text-base" onClick={deal} disabled={bet <= 0 || bet > chips}>
            <Coins size={17} /> Deal {bet > 0 ? `(${bet})` : ''}
          </button>
        </div>
      )}
      {phase === 'playing' && (
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <button type="button" className="btn-primary !px-7 !py-3 !text-base" onClick={hit}><Plus size={17} /> Hit</button>
          <button type="button" className="btn-secondary !px-7 !py-3 !text-base" onClick={stand}><Hand size={17} /> Stand</button>
          <button type="button" className="btn-secondary !px-7 !py-3 !text-base" onClick={doubleDown} disabled={player.length !== 2 || chips < bet}>Double Down ×2</button>
        </div>
      )}
      {phase === 'done' && (
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <button type="button" className="btn-primary !px-7 !py-3 !text-base" onClick={newRound} disabled={chips <= 0}>Next hand</button>
          {chips <= 0 && <button type="button" className="btn-primary !px-7 !py-3 !text-base" onClick={resetAll}>Get 1,000 free chips</button>}
        </div>
      )}
      <p className="mt-4 text-center text-sm opacity-70">Dealer stands on all 17s except soft 17. Play money only — no real gambling, ever.</p>
    </div>
  );
}
