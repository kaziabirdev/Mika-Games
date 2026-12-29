import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Ulti (streamlined): Hungary's national card game. You are the
// soloist against two CPU defenders with a 32-card pack. Choose a
// contract — Parti (most card points), Ulti (win the last trick
// with the trump 7) or Betli (lose every trick, no trumps).
// Aces and Tens are 10 points, last trick 10, marriages 20/40.
// Follow suit, trump if you cannot, and head the trick if you can.
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['7', '8', '9', 'J', 'Q', 'K', '10', 'A']; // trump order low->high
const NT_RANKS = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A']; // betli order
interface Card { s: number; r: string }
const label = (c: Card) => `${c.r}${SUITS[c.s]}`;
const strength = (c: Card, betli: boolean) => (betli ? NT_RANKS : RANKS).indexOf(c.r);
const points = (c: Card) => (c.r === 'A' || c.r === '10' ? 10 : 0);
type Contract = 'parti' | 'ulti' | 'betli';
interface S {
  phase: 'bid' | 'play' | 'paused' | 'over';
  contract: Contract; trump: number;
  hands: Card[][]; trick: { p: number; c: Card }[];
  turn: number; leader: number; tricks: number;
  myPts: number; cpuPts: number; myTricks: number;
  marriagePts: number; lastWinner: number; lastCard: string;
  score: number; rounds: number; msg: string; busy: boolean;
}
function deal(): Card[][] {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (const r of RANKS) deck.push({ s, r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  // soloist takes the 2-card talon and discards 2 low non-point cards
  const mine = deck.slice(0, 12), a = deck.slice(12, 22), b = deck.slice(22, 32);
  const sorted = [...mine].sort((x, y) => points(x) - points(y) || strength(x, false) - strength(y, false));
  const discard = sorted.slice(0, 2);
  const hand = mine.filter((c) => !discard.includes(c));
  const sortHand = (h: Card[]) => h.sort((x, y) => x.s - y.s || strength(y, false) - strength(x, false));
  return [sortHand(hand), sortHand(a), sortHand(b)];
}
const fresh = (score = 0, rounds = 0): S => ({
  phase: 'bid', contract: 'parti', trump: 0, hands: deal(), trick: [],
  turn: 0, leader: 0, tricks: 0, myPts: 0, cpuPts: 0, myTricks: 0,
  marriagePts: 0, lastWinner: -1, lastCard: '', score, rounds, busy: false,
  msg: '🇭🇺 Ulti! You are the soloist vs two defenders. Pick a contract and trump suit — Parti needs most points, Ulti needs the last trick with the trump 7, Betli must lose every trick!',
});
function legalMoves(cur: S, p: number): Card[] {
  const hand = cur.hands[p];
  if (!cur.trick.length) {
    // an Ulti soloist may not lead the trump 7 before the last trick
    if (p === 0 && cur.contract === 'ulti' && cur.tricks < 9) {
      const rest = hand.filter((c) => !(c.s === cur.trump && c.r === '7'));
      if (rest.length) return rest;
    }
    return hand;
  }
  const betli = cur.contract === 'betli';
  const led = cur.trick[0].c.s;
  const follow = hand.filter((c) => c.s === led);
  const pool = follow.length ? follow : (!betli && hand.some((c) => c.s === cur.trump) ? hand.filter((c) => c.s === cur.trump) : hand);
  // must head the trick if possible
  const winVal = (c: Card) => (c.s === cur.trump && !betli ? 100 : c.s === led ? 50 : 0) + strength(c, betli);
  const best = Math.max(...cur.trick.map((t) => winVal(t.c)));
  const heading = pool.filter((c) => winVal(c) > best);
  let out = heading.length ? heading : pool;
  if (p === 0 && cur.contract === 'ulti' && cur.tricks < 9) {
    const rest = out.filter((c) => !(c.s === cur.trump && c.r === '7'));
    if (rest.length) out = rest;
  }
  return out;
}
function trickWinner(cur: S): number {
  const betli = cur.contract === 'betli';
  const led = cur.trick[0].c.s;
  const val = (c: Card) => (c.s === cur.trump && !betli ? 100 : c.s === led ? 50 : 0) + strength(c, betli);
  return cur.trick.reduce((w, t) => (val(t.c) > val(cur.trick.find((x) => x.p === w)!.c) ? t.p : w), cur.trick[0].p);
}

export default function Ulti() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('ulti'); const s = ref.current;
  const legal = s.phase === 'play' && s.turn === 0 && !s.busy ? legalMoves(s, 0) : [];

  const start = (contract: Contract, trump: number) => {
    const cur = ref.current;
    cur.contract = contract; cur.trump = trump; cur.phase = 'play';
    // marriages declared on the first trick
    let m = 0;
    if (contract !== 'betli') {
      for (let suit = 0; suit < 4; suit++) {
        if (cur.hands[0].some((c) => c.s === suit && c.r === 'K') && cur.hands[0].some((c) => c.s === suit && c.r === 'Q')) {
          m += suit === trump ? 40 : 20;
        }
      }
    }
    cur.marriagePts = m;
    cur.msg = contract === 'betli'
      ? '🃏 Betli! No trumps — lose every single trick. You lead.'
      : `${contract === 'ulti' ? '🎯 Ulti' : '🃏 Parti'} with ${SUITS[trump]} trumps!${m ? ` Marriage declared: +${m} points.` : ''} You lead — Aces and Tens are worth 10.`;
    sfx.click(); sync();
  };

  const playCard = (p: number, card: Card) => {
    const cur = ref.current;
    cur.hands[p] = cur.hands[p].filter((c) => c !== card);
    cur.trick.push({ p, c: card });
    sfx.click();
    if (cur.trick.length < 3) { cur.turn = (p + 1) % 3; sync(); return; }
    cur.busy = true; sync();
    setTimeout(() => {
      const c2 = ref.current;
      const winner = trickWinner(c2);
      const pts = c2.trick.reduce((sum, t) => sum + points(t.c), 0) + (c2.tricks === 9 ? 10 : 0);
      if (winner === 0) { c2.myPts += pts; c2.myTricks++; } else c2.cpuPts += pts;
      c2.lastWinner = winner;
      c2.lastCard = c2.trick.find((t) => t.p === winner)!.c.r + SUITS[c2.trick.find((t) => t.p === winner)!.c.s];
      c2.tricks++;
      c2.msg = winner === 0 ? `✅ You win trick ${c2.tricks} (+${pts} pts).` : `🤖 Defender ${winner} wins trick ${c2.tricks} (+${pts} pts).`;
      c2.trick = []; c2.leader = winner; c2.turn = winner; c2.busy = false;
      if (c2.tricks >= 10) {
        c2.phase = 'over'; c2.rounds++;
        const total = c2.myPts + c2.marriagePts;
        let won = false; let value = 0; let why = '';
        if (c2.contract === 'parti') { won = total > c2.cpuPts; value = won ? 2 : -2; why = `Parti ${total}–${c2.cpuPts} (incl. ${c2.marriagePts} marriage)`; }
        if (c2.contract === 'ulti') {
          const ultiWon = c2.lastWinner === 0 && c2.lastCard === `7${SUITS[c2.trump]}`;
          won = ultiWon && total > c2.cpuPts;
          value = (total > c2.cpuPts ? 2 : -2) + (ultiWon ? 8 : -16);
          why = `Ulti ${ultiWon ? 'MADE — last trick with the trump 7! 🎯' : 'failed'} · points ${total}–${c2.cpuPts}`;
        }
        if (c2.contract === 'betli') { won = c2.myTricks === 0; value = won ? 10 : -10; why = `Betli ${won ? 'MADE — no tricks taken!' : `failed, you took ${c2.myTricks} trick(s)`}`; }
        c2.score += value; submit(Math.max(0, c2.score));
        c2.msg = `${won ? '🏆 Contract made!' : '💥 Contract down.'} ${why}. ${value >= 0 ? '+' : ''}${value} score.`;
        if (won) sfx.win(); else sfx.over();
      }
      sync();
    }, 750);
  };

  useEffect(() => {
    if (s.phase !== 'play' || s.turn === 0 || s.busy) return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'play' || cur.turn === 0 || cur.busy) return;
      const moves = legalMoves(cur, cur.turn);
      const betli = cur.contract === 'betli';
      // defenders: win cheaply with points on the table, else shed low;
      // in betli they try to force the soloist to win a trick
      const ptsOnTable = cur.trick.reduce((sum, t) => sum + points(t.c), 0);
      const sorted = [...moves].sort((a, b) => strength(a, betli) - strength(b, betli));
      let pick = sorted[0];
      if (betli && cur.trick.length) pick = sorted[0];
      else if (ptsOnTable >= 10) pick = sorted[sorted.length - 1];
      else if (!cur.trick.length) pick = [...moves].sort((a, b) => points(b) - points(a) || strength(b, betli) - strength(a, betli))[0];
      playCard(cur.turn, pick);
    }, 650);
    return () => clearTimeout(t);
  }); // eslint-disable-line

  useKeys((e) => {
    if (s.phase === 'play' && s.turn === 0 && /^[1-9]$/.test(e.key)) {
      const card = legal[Number(e.key) - 1];
      if (card) playCard(0, card);
    }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'play' : 'paused'; sync(); }
  }, [s.phase, s.turn, legal.length]); // eslint-disable-line

  const cardBtn = (c: Card, i: number) => {
    const ok = legal.includes(c);
    return (
      <button key={i} type="button" disabled={!ok} onClick={() => playCard(0, c)}
        aria-label={`Card ${label(c)}`}
        className={`min-w-12 rounded-xl border-2 px-2 py-3 text-lg font-black shadow ${c.s === 1 || c.s === 2 ? 'text-red-600' : 'text-neutral-900'} ${ok ? 'border-violet-500 bg-white hover:-translate-y-1 dark:bg-neutral-100' : 'border-neutral-300 bg-neutral-100 opacity-50 dark:bg-neutral-800 dark:text-neutral-300'}`}>
        {label(c)}{s.contract !== 'betli' && c.s === s.trump ? <span className="block text-[10px]">TRUMP</span> : null}
      </button>
    );
  };

  return (
    <div data-testid="ulti-board" data-phase={s.phase} data-contract={s.contract} data-trump={s.trump}
      data-tricks={s.tricks} data-turn={s.turn} data-my-pts={s.myPts} data-cpu-pts={s.cpuPts}
      data-my-tricks={s.myTricks} data-score={s.score} data-hand={s.hands[0].length}>
      <Hud items={[['Contract', s.phase === 'bid' ? '—' : s.contract], ['Trump', s.contract === 'betli' ? 'none' : SUITS[s.trump]], ['Your pts', s.myPts + s.marriagePts], ['Defenders', s.cpuPts], ['Trick', `${Math.min(10, s.tricks + 1)}/10`], ['Score', s.score], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(ref.current.score, ref.current.rounds); sync(); }}><RotateCcw size={15} /> New deal</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium dark:bg-red-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>

      {s.phase === 'bid' && (
        <div className="mb-4 rounded-2xl bg-neutral-100 p-4 dark:bg-neutral-800/60">
          <p className="mb-2 text-sm font-bold">Your hand (talon taken, 2 discarded). Choose trump + contract:</p>
          <div className="mb-3 flex flex-wrap gap-1.5">{s.hands[0].map((c, i) => (
            <span key={i} className={`rounded-lg border bg-white px-2 py-2 font-black dark:bg-neutral-100 ${c.s === 1 || c.s === 2 ? 'text-red-600' : 'text-neutral-900'}`}>{label(c)}</span>
          ))}</div>
          <div className="flex flex-wrap gap-2">
            {SUITS.map((suit, i) => (
              <span key={suit} className="flex gap-1">
                <button type="button" className="btn-primary !px-3 !py-2" onClick={() => start('parti', i)}>Parti {suit}</button>
                <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => start('ulti', i)}>🎯 Ulti {suit}</button>
              </span>
            ))}
            <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => start('betli', 0)}>🃏 Betli (no trump)</button>
          </div>
          <p className="mt-2 text-xs opacity-70">Streamlined Ulti: no auction — you always solo. Ulti pays +8, a failed Ulti costs −16. Betli pays ±10.</p>
        </div>
      )}

      {s.phase !== 'bid' && (
        <>
          <div className="mb-3 flex items-center justify-center gap-6 text-center">
            <div><div className="text-4xl">🤖</div><div className="text-xs font-bold">Defender 1 · {s.hands[1].length} cards</div></div>
            <div className="min-h-24 min-w-56 rounded-2xl bg-emerald-800 px-4 py-3 text-white shadow-inner">
              <div className="text-xs font-bold uppercase opacity-80">Trick {Math.min(10, s.tricks + 1)}</div>
              <div className="mt-1 flex justify-center gap-2">
                {s.trick.length ? s.trick.map((t, i) => (
                  <span key={i} className="rounded-lg bg-white px-2 py-2 font-black text-neutral-900">{label(t.c)}<span className="block text-[10px]">{t.p === 0 ? 'YOU' : `DEF ${t.p}`}</span></span>
                )) : <span className="py-3 text-sm opacity-80">{s.phase === 'over' ? 'Deal over' : s.turn === 0 ? 'Your lead!' : 'Waiting…'}</span>}
              </div>
            </div>
            <div><div className="text-4xl">🤖</div><div className="text-xs font-bold">Defender 2 · {s.hands[2].length} cards</div></div>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">{s.hands[0].map(cardBtn)}</div>
          {s.phase === 'over' && (
            <div className="mt-4 text-center">
              <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(ref.current.score, ref.current.rounds); sync(); }}>Next deal ▶</button>
            </div>
          )}
        </>
      )}
      <p className="mt-3 text-center text-xs opacity-60">Follow suit · trump if you cannot · head the trick if you can · A/10 = 10 pts · last trick 10 · marriages 20/40</p>
    </div>
  );
}
