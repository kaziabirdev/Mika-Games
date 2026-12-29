import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Dreiertarock (streamlined): Austrian three-player tarock, 54-card
// deck, 16 cards each and a 6-card talon in two packets. As declarer
// take one packet and discard three (Einser) or leave the talon and
// play Solo, alone against both defenders. Tarocks are permanent
// trumps; the Sküs is an excuse that never wins a trick. Streamlined
// nominal points (Kings/honours 5, Queens 4, Cavaliers 3, Jacks 2,
// everything else 1): 54 of 106 wins the deal.
const SUITS = ['♠', '♥', '♦', '♣'];
const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];
interface Card { kind: 'suit' | 'tarock' | 'skus'; s: number; r: string; v: number }
const label = (c: Card) => c.kind === 'skus' ? '🃏 Sküs' : c.kind === 'tarock' ? `T${ROMAN[c.v - 1]}` : `${c.r}${SUITS[c.s]}`;
const points = (c: Card) => c.kind === 'skus' ? 5 : c.kind === 'tarock' ? (c.v === 21 || c.v === 1 ? 5 : 1) : c.r === 'K' ? 5 : c.r === 'Q' ? 4 : c.r === 'C' ? 3 : c.r === 'J' ? 2 : 1;
const strength = (c: Card) => c.kind === 'tarock' ? 100 + c.v : c.kind === 'skus' ? -1 : ['7','8','9','10','J','C','Q','K'].indexOf(c.r);
type Contract = 'einser' | 'solo';
interface S {
  phase: 'bid' | 'discard' | 'play' | 'paused' | 'over';
  talon: Card[][]; discards: number;
  contract: Contract; calledSuit: number; partner: number; partnerKnown: boolean;
  hands: Card[][]; trick: { p: number; c: Card }[];
  turn: number; tricks: number; myPts: number; cpuPts: number; myTricks: number;
  score: number; rounds: number; msg: string; busy: boolean;
}
function deal(): { hands: Card[][]; talon: Card[][] } {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (const r of ['K','Q','C','J','10','9','8','7']) deck.push({ kind: 'suit', s, r, v: 0 });
  for (let v = 1; v <= 21; v++) deck.push({ kind: 'tarock', s: -1, r: '', v });
  deck.push({ kind: 'skus', s: -1, r: '', v: 0 });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const sortHand = (h: Card[]) => h.sort((a, b) => (a.kind === 'suit' ? a.s : 4) - (b.kind === 'suit' ? b.s : 4) || strength(b) - strength(a));
  // 16 each, talon of 6 in two packets of three
  return { hands: [sortHand(deck.slice(0, 16)), sortHand(deck.slice(16, 32)), sortHand(deck.slice(32, 48))],
    talon: [deck.slice(48, 51), deck.slice(51, 54)] };
}
const fresh = (score = 0, rounds = 0): S => {
  const d = deal();
  return {
  phase: 'bid', contract: 'einser', calledSuit: 0, partner: -2, partnerKnown: false,
  hands: d.hands, talon: d.talon, discards: 0, trick: [], turn: 0, tricks: 0, myPts: 0, cpuPts: 0, myTricks: 0,
  score, rounds, busy: false,
  msg: '🃏 Dreiertarock! You are declarer against both defenders. Take a talon packet and discard three (Einser), or leave it and play Solo. 54 card points wins.',
  };
};
function legalMoves(cur: S, p: number): Card[] {
  const hand = cur.hands[p];
  if (!cur.trick.length) return hand;
  const led = cur.trick[0].c;
  if (led.kind === 'skus') return hand; // excuse led: anything goes (streamlined)
  const follow = led.kind === 'tarock' ? hand.filter((c) => c.kind === 'tarock') : hand.filter((c) => c.kind === 'suit' && c.s === led.s);
  if (follow.length) return [...follow, ...hand.filter((c) => c.kind === 'skus')];
  const tarocks = hand.filter((c) => c.kind === 'tarock');
  if (tarocks.length) return [...tarocks, ...hand.filter((c) => c.kind === 'skus')];
  return hand;
}
function trickWinner(cur: S): number {
  const real = cur.trick.filter((t) => t.c.kind !== 'skus');
  if (!real.length) return cur.trick[0].p;
  const led = real[0].c;
  const val = (c: Card) => c.kind === 'tarock' ? 100 + c.v : (led.kind === 'suit' && c.kind === 'suit' && c.s === led.s ? 50 + strength(c) : strength(c));
  return real.reduce((w, t) => (val(t.c) > val(real.find((x) => x.p === w)!.c) ? t.p : w), real[0].p);
}

export default function Dreiertarock() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('dreiertarock'); const s = ref.current;
  const legal = s.phase === 'play' && s.turn === 0 && !s.busy ? legalMoves(s, 0) : [];

  const start = (contract: Contract, packet: number) => {
    const cur = ref.current;
    cur.contract = contract; cur.calledSuit = packet;
    if (contract === 'solo') {
      cur.cpuPts += cur.talon.flat().reduce((a, c) => a + points(c), 0);
      cur.phase = 'play';
      cur.msg = '🌟 Solo! Talon goes to the defenders. You alone against both — you lead, tarocks are trumps.';
    } else {
      const other = cur.talon[1 - packet];
      cur.cpuPts += other.reduce((a, c) => a + points(c), 0);
      cur.hands[0] = [...cur.hands[0], ...cur.talon[packet]].sort((a, b) => (a.kind === 'suit' ? a.s : 4) - (b.kind === 'suit' ? b.s : 4) || strength(b) - strength(a));
      cur.phase = 'discard';
      cur.msg = `🃏 Packet ${packet === 0 ? 'A' : 'B'} taken (other packet scores for the defenders). Discard 3 cards — they score for you. Kings and honours cannot be discarded.`;
    }
    sfx.click(); sync();
  };
  const discard = (card: Card) => {
    const cur = ref.current;
    if (cur.phase !== 'discard') return;
    if (points(card) >= 5) { cur.msg = '⚠️ Kings and honours (Sküs, XXI, I) cannot be discarded!'; sync(); return; }
    cur.hands[0] = cur.hands[0].filter((c) => c !== card);
    cur.myPts += points(card); cur.discards++;
    sfx.click();
    if (cur.discards >= 3) {
      cur.phase = 'play';
      cur.msg = `🃏 Discards banked (${cur.myPts} pts). You lead — tarocks are trumps, 54 wins.`;
    } else cur.msg = `Discarded ${label(card)}. ${3 - cur.discards} more to discard.`;
    sync();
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
      const last = c2.tricks === 15;
      // Sküs excuse: owner keeps it unless played to the last trick
      let pts = 0;
      for (const t of c2.trick) {
        if (t.c.kind === 'skus' && !last) { if (t.p === 0 || t.p === c2.partner) c2.myPts += 5; else c2.cpuPts += 5; }
        else pts += points(t.c);
      }
      const mine = winner === 0 || winner === c2.partner;
      if (mine) { c2.myPts += pts; if (winner === 0) c2.myTricks++; } else c2.cpuPts += pts;
      c2.tricks++;
      c2.msg = `${mine ? '✅' : '🤖'} ${winner === 0 ? 'You win' : `Defender ${winner} wins`} trick ${c2.tricks} (${pts} pts on the table).`;
      c2.trick = []; c2.turn = winner; c2.busy = false;
      if (c2.tricks >= 16) {
        c2.phase = 'over'; c2.rounds++;
        const won = c2.myPts >= 54;
        const value = (c2.contract === 'solo' ? 4 : 2) * (won ? 1 : -1) + (c2.myPts >= 75 ? 2 : c2.myPts <= 31 ? -2 : 0);
        c2.score += value; submit(Math.max(0, c2.score));
        c2.msg = `${won ? '🏆 Deal won!' : '💥 Deal lost.'} Card points ${c2.myPts}–${c2.cpuPts} (54 needed). ${value >= 0 ? '+' : ''}${value} score.`;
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
      const isPartner = cur.turn === cur.partner;
      const ptsOnTable = cur.trick.reduce((sum, t) => sum + points(t.c), 0);
      const sorted = [...moves].sort((a, b) => strength(a) - strength(b));
      let pick = sorted[0];
      if (!cur.trick.length) {
        // lead a king or a mid tarock
        pick = moves.find((c) => c.kind === 'suit' && c.r === 'K') || sorted[Math.floor(sorted.length / 2)];
      } else if (ptsOnTable >= 6) {
        const winners = moves.filter((c) => c.kind === 'tarock');
        if (winners.length && !isPartner) pick = winners[0];
        else if (isPartner) pick = [...moves].sort((a, b) => points(b) - points(a))[0]; // feed partner points
      } else if (isPartner) {
        pick = [...moves].sort((a, b) => points(b) - points(a) || strength(a) - strength(b))[0];
      }
      playCard(cur.turn, pick);
    }, 650);
    return () => clearTimeout(t);
  }); // eslint-disable-line

  useKeys((e) => {
    if (s.phase === 'play' && s.turn === 0 && /^[1-9]$/.test(e.key)) {
      const card = legal[Number(e.key) - 1];
      if (card) playCard(0, card);
    }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; if (cur.phase === 'play' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'play' : 'paused'; sync(); } }
  }, [s.phase, s.turn, legal.length]); // eslint-disable-line

  const cardBtn = (c: Card, i: number) => {
    const ok = legal.includes(c);
    return (
      <button key={i} type="button" disabled={!ok} onClick={() => playCard(0, c)}
        aria-label={`Card ${label(c)}`}
        className={`min-w-12 rounded-xl border-2 px-2 py-3 text-base font-black shadow ${c.kind !== 'suit' ? 'text-violet-700' : c.s === 1 || c.s === 2 ? 'text-red-600' : 'text-neutral-900'} ${ok ? 'border-violet-500 bg-white hover:-translate-y-1 dark:bg-neutral-100' : 'border-neutral-300 bg-neutral-100 opacity-50 dark:bg-neutral-800 dark:text-neutral-300'}`}>
        {label(c)}{c.kind === 'tarock' ? <span className="block text-[10px]">TRUMP</span> : null}
      </button>
    );
  };

  return (
    <div data-testid="dreiertarock-board" data-phase={s.phase} data-contract={s.contract}
      data-tricks={s.tricks} data-turn={s.turn} data-my-pts={s.myPts} data-cpu-pts={s.cpuPts}
      data-my-tricks={s.myTricks} data-score={s.score} data-hand={s.hands[0].length} data-partner-known={s.partnerKnown ? 1 : 0}>
      <Hud items={[['Contract', s.phase === 'bid' ? '—' : s.contract], ['Talon', s.phase === 'bid' ? '—' : s.contract === 'solo' ? 'defenders' : `packet ${s.calledSuit === 0 ? 'A' : 'B'}`], ['Your side', s.myPts], ['Defenders', s.cpuPts], ['Trick', `${Math.min(16, s.tricks + 1)}/16`], ['Score', s.score], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'play' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'play' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(ref.current.score, ref.current.rounds); sync(); }}><RotateCcw size={15} /> New deal</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>

      {(s.phase === 'bid' || s.phase === 'discard') && (
        <div className="mb-4 rounded-2xl bg-neutral-100 p-4 dark:bg-neutral-800/60">
          <p className="mb-2 text-sm font-bold">{s.phase === 'bid'
            ? 'Your hand (16). Take a talon packet and discard three (Einser, ±2), or play Solo (±4):'
            : `Discard ${3 - s.discards} more card${3 - s.discards > 1 ? 's' : ''} — click a card (Kings/honours protected):`}</p>
          <div className="mb-3 flex flex-wrap gap-1.5">{s.hands[0].map((c, i) => (
            <button key={i} type="button" disabled={s.phase !== 'discard'} onClick={() => discard(c)} aria-label={`Card ${label(c)}`}
              className={`rounded-lg border bg-white px-2 py-2 font-black dark:bg-neutral-100 ${c.kind !== 'suit' ? 'text-violet-700' : c.s === 1 || c.s === 2 ? 'text-red-600' : 'text-neutral-900'} ${s.phase === 'discard' && points(c) < 5 ? 'border-violet-500 hover:-translate-y-0.5' : 'opacity-80'}`}>{label(c)}</button>
          ))}</div>
          {s.phase === 'bid' && (
            <>
              <div className="mb-3 flex flex-wrap gap-4 text-sm">
                {s.talon.map((pkt, pi) => (
                  <span key={pi}><b>Packet {pi === 0 ? 'A' : 'B'}:</b> {pkt.map((c) => label(c)).join(' · ')}</span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary !px-4 !py-2" onClick={() => start('einser', 0)}>Take packet A</button>
                <button type="button" className="btn-primary !px-4 !py-2" onClick={() => start('einser', 1)}>Take packet B</button>
                <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => start('solo', 0)}>🌟 Solo</button>
              </div>
            </>
          )}
          <p className="mt-2 text-xs opacity-70">Streamlined Dreiertarock: no auction. Kings/honours 5, Queens 4, Cavaliers 3, Jacks 2, others 1 — 54 of 106 wins.</p>
        </div>
      )}

      {s.phase !== 'bid' && s.phase !== 'discard' && (
        <>
          <div className="mb-3 flex items-center justify-center gap-4 text-center sm:gap-6">
            <div><div className="text-4xl">🤖</div><div className="text-xs font-bold">Defender 1 · {s.hands[1].length}</div></div>
            <div className="min-h-24 min-w-52 rounded-2xl bg-emerald-800 px-4 py-3 text-white shadow-inner">
              <div className="text-xs font-bold uppercase opacity-80">Trick {Math.min(16, s.tricks + 1)}</div>
              <div className="mt-1 flex justify-center gap-2">
                {s.trick.length ? s.trick.map((t, i) => (
                  <span key={i} className="rounded-lg bg-white px-2 py-2 font-black text-neutral-900">{label(t.c)}<span className="block text-[10px]">{t.p === 0 ? 'YOU' : `DEF ${t.p}`}</span></span>
                )) : <span className="py-3 text-sm opacity-80">{s.phase === 'over' ? 'Deal over' : s.turn === 0 ? 'Your lead!' : 'Waiting…'}</span>}
              </div>
            </div>
            <div><div className="text-4xl">🤖</div><div className="text-xs font-bold">Defender 2 · {s.hands[2].length}</div></div>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">{s.hands[0].map(cardBtn)}</div>
          {s.phase === 'over' && (
            <div className="mt-4 text-center">
              <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(ref.current.score, ref.current.rounds); sync(); }}>Next deal ▶</button>
            </div>
          )}
        </>
      )}
      <p className="mt-3 text-center text-xs opacity-60">Follow suit · tarock if you cannot · Sküs is an excuse (never wins, owner keeps it) · XXI/I/Sküs are the honours</p>
    </div>
  );
}
