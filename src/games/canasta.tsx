import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { sfx, useHighScore } from '../lib/game';
import { Hud } from '../components/GameShell';

// Simplified Canasta (labelled): one 54-card deck with jokers, you vs CPU.
// Draw from stock or take the discard pile, meld sets of 3+ of a rank
// (2s and jokers are wild), a canasta is 7 cards of one rank. Go out by
// melding/discarding your last card; first to 500 match points.
interface Card { id: number; rank: number; suit: number; } // rank 2..14, 15=joker
const RANKS = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '🃏'];
const SUITS = ['♠', '♥', '♦', '♣'];
const isWild = (c: Card) => c.rank === 2 || c.rank === 15;
const value = (c: Card) => (c.rank === 15 ? 50 : c.rank === 2 || c.rank === 14 ? 20 : c.rank >= 8 ? 10 : 5);
function deck(): Card[] {
  const d: Card[] = []; let id = 0;
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ id: id++, rank: r, suit: s });
  d.push({ id: id++, rank: 15, suit: 0 }, { id: id++, rank: 15, suit: 1 });
  return d.sort(() => Math.random() - 0.5);
}
type Melds = Record<number, Card[]>;
const meldScore = (m: Melds) => Object.entries(m).reduce((s, [, cs]) => s + cs.reduce((a, c) => a + value(c), 0) + (cs.length >= 7 ? (cs.some(isWild) ? 300 : 500) : 0), 0);
const handPenalty = (h: Card[]) => h.reduce((s, c) => s + value(c), 0);
const sortHand = (h: Card[]) => [...h].sort((a, b) => a.rank - b.rank || a.suit - b.suit);

interface State {
  stock: Card[]; pile: Card[]; you: Card[]; cpu: Card[]; yourMelds: Melds; cpuMelds: Melds;
  phase: 'draw' | 'play' | 'cpu' | 'roundOver' | 'matchOver'; msg: string; yourTotal: number; cpuTotal: number; round: number;
}
function deal(yourTotal: number, cpuTotal: number, round: number): State {
  const d = deck();
  return { you: sortHand(d.slice(0, 11)), cpu: d.slice(11, 22), pile: [d[22]], stock: d.slice(23),
    yourMelds: {}, cpuMelds: {}, phase: 'draw', yourTotal, cpuTotal, round,
    msg: `Round ${round}. Draw from the stock or take the discard pile, meld sets of 3+, then discard.` };
}
function canMeld(sel: Card[], melds: Melds): number | null {
  if (!sel.length) return null;
  const naturals = sel.filter((c) => !isWild(c));
  if (!naturals.length) return null;
  const rank = naturals[0].rank;
  if (naturals.some((c) => c.rank !== rank)) return null;
  const existing = melds[rank]?.length ?? 0;
  if (existing + sel.length < 3) return null;
  const wilds = sel.filter(isWild).length + (melds[rank]?.filter(isWild).length ?? 0);
  const nats = existing + sel.length - wilds;
  if (wilds >= nats) return null; // wilds must stay fewer than naturals
  return rank;
}

export default function Canasta() {
  const [st, setSt] = useState<State>(() => deal(0, 0, 1));
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('canasta');
  const stRef = useRef(st); stRef.current = st;

  const endRound = (s: State, youOut: boolean): State => {
    const yScore = meldScore(s.yourMelds) + (youOut ? 100 : 0) - handPenalty(s.you);
    const cScore = meldScore(s.cpuMelds) + (!youOut ? 100 : 0) - handPenalty(s.cpu);
    const yourTotal = s.yourTotal + yScore, cpuTotal = s.cpuTotal + cScore;
    const over = yourTotal >= 500 || cpuTotal >= 500;
    if (over && yourTotal > cpuTotal) submit(yourTotal);
    if (over) (yourTotal > cpuTotal ? sfx.win : sfx.over)();
    return { ...s, yourTotal, cpuTotal, phase: over ? 'matchOver' : 'roundOver',
      msg: `${youOut ? 'You went out!' : 'CPU went out.'} Round: you ${yScore >= 0 ? '+' : ''}${yScore}, CPU ${cScore >= 0 ? '+' : ''}${cScore}. ${over ? (yourTotal > cpuTotal ? '🏆 You win the match!' : 'CPU wins the match.') : 'Next round when ready.'}` };
  };

  // CPU turn: draw, meld greedily, discard highest useless card.
  useEffect(() => {
    if (st.phase !== 'cpu' || paused) return;
    const t = setTimeout(() => {
      const s = { ...stRef.current };
      let stock = [...s.stock]; let cpu = [...s.cpu]; const melds: Melds = { ...s.cpuMelds };
      if (stock.length) cpu.push(stock.pop()!);
      let melded = true;
      while (melded) {
        melded = false;
        const byRank = new Map<number, Card[]>();
        cpu.filter((c) => !isWild(c)).forEach((c) => byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), c]));
        for (const [rank, cs] of byRank) {
          const need = Math.max(0, 3 - (melds[rank]?.length ?? 0));
          if (cs.length >= Math.max(need, 1) && (melds[rank] || cs.length >= 3)) {
            const use = melds[rank] ? cs : cs.slice(0, Math.min(cs.length, 7));
            melds[rank] = [...(melds[rank] ?? []), ...use];
            cpu = cpu.filter((c) => !use.includes(c)); melded = true;
          }
        }
        // add a wild to the biggest meld
        const wild = cpu.find(isWild);
        const big = Object.entries(melds).sort((a, b) => b[1].length - a[1].length)[0];
        if (wild && big && big[1].length >= 3 && big[1].length < 7 && cpu.length > 1) {
          melds[Number(big[0])] = [...big[1], wild]; cpu = cpu.filter((c) => c !== wild); melded = true;
        }
      }
      if (!cpu.length) { setSt(endRound({ ...s, stock, cpu, cpuMelds: melds }, false)); return; }
      const counts = new Map<number, number>();
      cpu.forEach((c) => counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1));
      const discard = [...cpu].sort((a, b) => (counts.get(a.rank)! - counts.get(b.rank)!) || value(b) - value(a))[0];
      cpu = cpu.filter((c) => c !== discard);
      const next: State = { ...s, stock, cpu, cpuMelds: melds, pile: [...s.pile, discard], phase: 'draw',
        msg: `CPU melded ${Object.values(melds).flat().length} cards total and discarded ${RANKS[discard.rank]}${discard.rank < 15 ? SUITS[discard.suit] : ''}. Your draw.` };
      setSt(cpu.length === 0 ? endRound(next, false) : next);
      sfx.click();
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.phase, paused]);

  const drawStock = () => {
    if (st.phase !== 'draw' || paused) return;
    if (!st.stock.length) { setSt(endRound(st, meldScore(st.yourMelds) >= meldScore(st.cpuMelds))); return; }
    const stock = [...st.stock]; const card = stock.pop()!;
    setSt({ ...st, stock, you: sortHand([...st.you, card]), phase: 'play', msg: `Drew ${RANKS[card.rank]}${card.rank < 15 ? SUITS[card.suit] : ''}. Select cards to meld, then discard one.` });
    sfx.click();
  };
  const takePile = () => {
    if (st.phase !== 'draw' || paused || !st.pile.length) return;
    setSt({ ...st, you: sortHand([...st.you, ...st.pile]), pile: [], phase: 'play', msg: `Took the whole pile (${st.pile.length} cards). Meld what you can, then discard.` });
    sfx.score();
  };
  const meld = () => {
    const cards = st.you.filter((c) => sel.has(c.id));
    const rank = canMeld(cards, st.yourMelds);
    if (rank === null) { setSt({ ...st, msg: 'That meld is not legal — need 3+ of one rank, wilds fewer than naturals.' }); sfx.hit(); return; }
    const yourMelds = { ...st.yourMelds, [rank]: [...(st.yourMelds[rank] ?? []), ...cards] };
    const you = st.you.filter((c) => !sel.has(c.id));
    setSel(new Set());
    const canasta = yourMelds[rank].length >= 7;
    const next = { ...st, you, yourMelds, msg: canasta ? `🎉 CANASTA of ${RANKS[rank]}s! ${yourMelds[rank].some(isWild) ? '+300 mixed' : '+500 natural'}.` : `Melded ${cards.length} × ${RANKS[rank]}. Meld more or discard.` };
    if (!you.length) setSt(endRound(next, true)); else setSt(next);
    sfx.score();
  };
  const discard = () => {
    const cards = st.you.filter((c) => sel.has(c.id));
    if (cards.length !== 1) { setSt({ ...st, msg: 'Select exactly one card to discard.' }); return; }
    const you = st.you.filter((c) => c.id !== cards[0].id);
    setSel(new Set());
    const next = { ...st, you, pile: [...st.pile, cards[0]], phase: 'cpu' as const, msg: 'CPU is thinking…' };
    if (!you.length) setSt(endRound(next, true)); else setSt(next);
    sfx.click();
  };
  const top = st.pile[st.pile.length - 1];
  const meldRow = (m: Melds, label: string) => (
    <div className="min-h-9 rounded-xl bg-emerald-900/10 px-3 py-1.5 text-sm dark:bg-emerald-100/10">
      <b>{label}</b> {Object.entries(m).length === 0 ? <span className="opacity-50">no melds yet</span> :
        Object.entries(m).map(([r, cs]) => <span key={r} className={`mr-2 rounded-md px-2 py-0.5 font-bold ${cs.length >= 7 ? 'bg-amber-300 text-amber-900' : 'bg-white/70 dark:bg-white/10'}`}>{RANKS[Number(r)]} ×{cs.length}{cs.length >= 7 ? ' ★' : ''}</span>)}
    </div>
  );
  return (
    <div data-testid="canasta-board" data-phase={st.phase} data-hand={st.you.length} data-score={st.yourTotal} data-cpu={st.cpuTotal} data-melds={Object.values(st.yourMelds).flat().length}>
      <Hud items={[['Round', st.round], ['You', st.yourTotal], ['CPU', st.cpuTotal], ['Stock', st.stock.length], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { setSt(deal(0, 0, 1)); setSel(new Set()); }}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{paused ? 'Paused.' : st.msg}</p>
      <p className="mb-1 text-xs opacity-60">Simplified Canasta: one deck + jokers, no initial-meld minimum or frozen pile. First to 500.</p>
      {meldRow(st.cpuMelds, `🤖 CPU melds (${st.cpu.length} in hand)`)}
      <div className="my-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={st.phase !== 'draw' || paused} onClick={drawStock}>🂠 Draw stock ({st.stock.length})</button>
        <button type="button" className="btn-secondary" disabled={st.phase !== 'draw' || paused || !top} onClick={takePile}>
          Take pile ({st.pile.length}){top ? ` — top ${RANKS[top.rank]}${top.rank < 15 ? SUITS[top.suit] : ''}` : ''}
        </button>
        <button type="button" className="btn-primary" disabled={st.phase !== 'play' || paused} onClick={meld}>Meld selected ({sel.size})</button>
        <button type="button" className="btn-secondary" disabled={st.phase !== 'play' || paused} onClick={discard}>Discard selected</button>
        {st.phase === 'roundOver' && <button type="button" className="btn-primary" onClick={() => { setSt(deal(st.yourTotal, st.cpuTotal, st.round + 1)); setSel(new Set()); }}>Next round ▶</button>}
      </div>
      {meldRow(st.yourMelds, '🧑 Your melds')}
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Your hand">
        {st.you.map((c) => (
          <button key={c.id} type="button" aria-label={`Card ${RANKS[c.rank]}${c.rank < 15 ? SUITS[c.suit] : ' joker'}`} aria-pressed={sel.has(c.id)}
            onClick={() => { if (st.phase !== 'play') return; const n = new Set(sel); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); setSel(n); }}
            className={`h-16 w-11 rounded-lg border text-base font-black shadow-sm transition ${sel.has(c.id) ? '-translate-y-2 border-violet-500 bg-violet-100 dark:bg-violet-900' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'} ${c.suit === 1 || c.suit === 2 ? 'text-red-600' : ''} ${isWild(c) ? 'ring-2 ring-amber-400' : ''}`}>
            {RANKS[c.rank]}<span className="block text-xs">{c.rank < 15 ? SUITS[c.suit] : 'wild'}</span>
          </button>
        ))}
        {st.you.length === 0 && <span className="opacity-60">Hand empty — you went out!</span>}
      </div>
      <p className="mt-2 text-xs opacity-60">Gold ring = wild (2s & jokers). Meld 7 of a rank for a canasta ★. Cards left in hand count against you.</p>
    </div>
  );
}
