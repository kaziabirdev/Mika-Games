import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Tarock (streamlined Königrufen): 46-card pack — four suits
// (K Q J 10 9 8) plus tarocks I–XXI and the Sküs (Fool). Tarocks
// are permanent trumps. Call a King to find a secret partner
// (Rufer), or go Solo alone. Card points: Kings and the three
// honours (XXI, I, Sküs) 5, Queens 4, Jacks 2, others 0 — about
// 59 points in the pack; 30 wins the deal. The Sküs is an
// excuse: it never wins a trick and its owner keeps it, unless it
// is played to the last trick.
const SUITS = ['♠', '♥', '♦', '♣'];
const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];
interface Card { kind: 'suit' | 'tarock' | 'skus'; s: number; r: string; v: number }
const label = (c: Card) => c.kind === 'skus' ? '🃏 Sküs' : c.kind === 'tarock' ? `T${ROMAN[c.v - 1]}` : `${c.r}${SUITS[c.s]}`;
const points = (c: Card) => c.kind === 'skus' ? 5 : c.kind === 'tarock' ? (c.v === 21 || c.v === 1 ? 5 : 0) : c.r === 'K' ? 5 : c.r === 'Q' ? 4 : c.r === 'J' ? 2 : 0;
const strength = (c: Card) => c.kind === 'tarock' ? 100 + c.v : c.kind === 'skus' ? -1 : ['8','9','10','J','Q','K'].indexOf(c.r);
type Contract = 'rufer' | 'solo';
interface S {
  phase: 'bid' | 'play' | 'paused' | 'over';
  contract: Contract; calledSuit: number; partner: number; partnerKnown: boolean;
  hands: Card[][]; trick: { p: number; c: Card }[];
  turn: number; tricks: number; myPts: number; cpuPts: number; myTricks: number;
  score: number; rounds: number; msg: string; busy: boolean;
}
function deal(): Card[][] {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (const r of ['K','Q','J','10','9','8']) deck.push({ kind: 'suit', s, r, v: 0 });
  for (let v = 1; v <= 21; v++) deck.push({ kind: 'tarock', s: -1, r: '', v });
  deck.push({ kind: 'skus', s: -1, r: '', v: 0 });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const sortHand = (h: Card[]) => h.sort((a, b) => (a.kind === 'suit' ? a.s : 4) - (b.kind === 'suit' ? b.s : 4) || strength(b) - strength(a));
  // 14 each, 4 to the talon (talon points go to the defenders in a Rufer, to you in Solo — streamlined)
  return [sortHand(deck.slice(0, 14)), sortHand(deck.slice(14, 28)), sortHand(deck.slice(28, 42))];
}
const fresh = (score = 0, rounds = 0): S => ({
  phase: 'bid', contract: 'rufer', calledSuit: 0, partner: -1, partnerKnown: false,
  hands: deal(), trick: [], turn: 0, tricks: 0, myPts: 0, cpuPts: 0, myTricks: 0,
  score, rounds, busy: false,
  msg: '🃏 Tarock! Tarocks I–XXI are trumps, the Sküs is an excuse. Call a King (Rufer) to gain a secret partner, or play Solo. 30 card points wins the deal.',
});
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

export default function Tarock() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('tarock'); const s = ref.current;
  const legal = s.phase === 'play' && s.turn === 0 && !s.busy ? legalMoves(s, 0) : [];

  const start = (contract: Contract, calledSuit: number) => {
    const cur = ref.current;
    cur.contract = contract; cur.calledSuit = calledSuit; cur.phase = 'play';
    cur.partner = contract === 'rufer'
      ? [1, 2].find((p) => cur.hands[p].some((c) => c.kind === 'suit' && c.s === calledSuit && c.r === 'K')) ?? -1
      : -1;
    if (contract === 'rufer' && cur.partner === -1) { // you hold the called king yourself: solo in effect
      cur.msg = `👑 You called the ${SUITS[calledSuit]} King — but it is in your own hand! You play alone. You lead.`;
    } else {
      cur.msg = contract === 'solo'
        ? '🌟 Solo! You alone against both defenders. You lead — tarocks are trumps.'
        : `👑 Rufer: you called the ${SUITS[calledSuit]} King. Whoever holds it is your secret partner. You lead.`;
    }
    sfx.click(); sync();
  };

  const playCard = (p: number, card: Card) => {
    const cur = ref.current;
    cur.hands[p] = cur.hands[p].filter((c) => c !== card);
    cur.trick.push({ p, c: card });
    if (cur.contract === 'rufer' && card.kind === 'suit' && card.s === cur.calledSuit && card.r === 'K' && p !== 0) {
      cur.partnerKnown = true;
      cur.msg = `👑 The ${SUITS[cur.calledSuit]} King appears — Defender ${p} is your partner!`;
    }
    sfx.click();
    if (cur.trick.length < 3) { cur.turn = (p + 1) % 3; sync(); return; }
    cur.busy = true; sync();
    setTimeout(() => {
      const c2 = ref.current;
      const winner = trickWinner(c2);
      const last = c2.tricks === 13;
      // Sküs excuse: owner keeps it unless played to the last trick
      let pts = 0;
      for (const t of c2.trick) {
        if (t.c.kind === 'skus' && !last) { if (t.p === 0 || t.p === c2.partner) c2.myPts += 5; else c2.cpuPts += 5; }
        else pts += points(t.c);
      }
      const mine = winner === 0 || winner === c2.partner;
      if (mine) { c2.myPts += pts; if (winner === 0) c2.myTricks++; } else c2.cpuPts += pts;
      c2.tricks++;
      c2.msg = `${mine ? '✅' : '🤖'} ${winner === 0 ? 'You win' : winner === c2.partner && c2.partnerKnown ? 'Partner wins' : `Defender ${winner} wins`} trick ${c2.tricks} (${pts} pts on the table).`;
      c2.trick = []; c2.turn = winner; c2.busy = false;
      if (c2.tricks >= 14) {
        c2.phase = 'over'; c2.rounds++;
        const won = c2.myPts >= 30;
        const value = (c2.contract === 'solo' ? 4 : 2) * (won ? 1 : -1) + (c2.myPts >= 42 ? 2 : c2.myPts <= 17 ? -2 : 0);
        c2.score += value; submit(Math.max(0, c2.score));
        c2.msg = `${won ? '🏆 Deal won!' : '💥 Deal lost.'} Card points ${c2.myPts}–${c2.cpuPts} (30 needed)${c2.partner > 0 ? ` · your partner was Defender ${c2.partner}` : ''}. ${value >= 0 ? '+' : ''}${value} score.`;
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
    <div data-testid="tarock-board" data-phase={s.phase} data-contract={s.contract}
      data-tricks={s.tricks} data-turn={s.turn} data-my-pts={s.myPts} data-cpu-pts={s.cpuPts}
      data-my-tricks={s.myTricks} data-score={s.score} data-hand={s.hands[0].length} data-partner-known={s.partnerKnown ? 1 : 0}>
      <Hud items={[['Contract', s.phase === 'bid' ? '—' : s.contract], ['Called', s.contract === 'rufer' && s.phase !== 'bid' ? `K${SUITS[s.calledSuit]}` : '—'], ['Your side', s.myPts], ['Defenders', s.cpuPts], ['Trick', `${Math.min(14, s.tricks + 1)}/14`], ['Score', s.score], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'play' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'play' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(ref.current.score, ref.current.rounds); sync(); }}><RotateCcw size={15} /> New deal</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>

      {s.phase === 'bid' && (
        <div className="mb-4 rounded-2xl bg-neutral-100 p-4 dark:bg-neutral-800/60">
          <p className="mb-2 text-sm font-bold">Your hand. Call a King for a secret partner (Rufer, ±2) or go Solo (±4):</p>
          <div className="mb-3 flex flex-wrap gap-1.5">{s.hands[0].map((c, i) => (
            <span key={i} className={`rounded-lg border bg-white px-2 py-2 font-black dark:bg-neutral-100 ${c.kind !== 'suit' ? 'text-violet-700' : c.s === 1 || c.s === 2 ? 'text-red-600' : 'text-neutral-900'}`}>{label(c)}</span>
          ))}</div>
          <div className="flex flex-wrap gap-2">
            {SUITS.map((suit, i) => (
              <button key={suit} type="button" className="btn-primary !px-3 !py-2" onClick={() => start('rufer', i)}>Rufer K{suit}</button>
            ))}
            <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => start('solo', 0)}>🌟 Solo</button>
          </div>
          <p className="mt-2 text-xs opacity-70">Streamlined Königrufen: no auction or talon exchange. Kings/honours 5, Queens 4, Jacks 2, others 0 — 30 points wins.</p>
        </div>
      )}

      {s.phase !== 'bid' && (
        <>
          <div className="mb-3 flex items-center justify-center gap-4 text-center sm:gap-6">
            <div><div className="text-4xl">🤖</div><div className="text-xs font-bold">Defender 1{s.partnerKnown && s.partner === 1 ? ' · PARTNER' : ''} · {s.hands[1].length}</div></div>
            <div className="min-h-24 min-w-52 rounded-2xl bg-emerald-800 px-4 py-3 text-white shadow-inner">
              <div className="text-xs font-bold uppercase opacity-80">Trick {Math.min(14, s.tricks + 1)}</div>
              <div className="mt-1 flex justify-center gap-2">
                {s.trick.length ? s.trick.map((t, i) => (
                  <span key={i} className="rounded-lg bg-white px-2 py-2 font-black text-neutral-900">{label(t.c)}<span className="block text-[10px]">{t.p === 0 ? 'YOU' : `DEF ${t.p}`}</span></span>
                )) : <span className="py-3 text-sm opacity-80">{s.phase === 'over' ? 'Deal over' : s.turn === 0 ? 'Your lead!' : 'Waiting…'}</span>}
              </div>
            </div>
            <div><div className="text-4xl">🤖</div><div className="text-xs font-bold">Defender 2{s.partnerKnown && s.partner === 2 ? ' · PARTNER' : ''} · {s.hands[2].length}</div></div>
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
