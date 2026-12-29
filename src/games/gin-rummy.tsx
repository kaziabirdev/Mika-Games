import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Gin Rummy vs CPU. Simplified scoring (labelled in-game): knock at deadwood
// ≤ 10, Gin (0 deadwood) +25 bonus, undercut +10 to the defender, no layoffs,
// round points accumulate to a match target of 100.
interface Card { id: number; suit: number; rank: number }
type Phase = 'draw' | 'discard' | 'cpu' | 'roundOver' | 'matchOver';
interface State {
  player: Card[]; cpu: Card[]; stock: Card[]; pile: Card[]; phase: Phase;
  scoreP: number; scoreC: number; round: number; msg: string;
  selected: number | null; drawnDiscardId: number | null; summary: string;
}
const SUITS = [{ sym: '♠', red: false }, { sym: '♥', red: true }, { sym: '♦', red: true }, { sym: '♣', red: false }];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const val = (c: Card) => Math.min(c.rank, 10);
const label = (c: Card) => `${RANKS[c.rank]}${SUITS[c.suit].sym}`;
const sortHand = (h: Card[]) => [...h].sort((a, b) => a.suit - b.suit || a.rank - b.rank);

// --- Meld / deadwood solver -------------------------------------------------
function allMelds(hand: Card[]): Card[][] {
  const melds: Card[][] = [];
  for (let r = 1; r <= 13; r++) {
    const same = hand.filter((c) => c.rank === r);
    if (same.length >= 3) {
      melds.push(same.slice(0, 3));
      if (same.length === 4) { melds.push(same); for (let i = 0; i < 4; i++) melds.push(same.filter((_, j) => j !== i)); }
    }
  }
  for (let s = 0; s < 4; s++) {
    const suited = hand.filter((c) => c.suit === s).sort((a, b) => a.rank - b.rank);
    for (let i = 0; i < suited.length; i++) {
      const run = [suited[i]];
      for (let j = i + 1; j < suited.length && suited[j].rank === run[run.length - 1].rank + 1; j++) {
        run.push(suited[j]);
        if (run.length >= 3) melds.push([...run]);
      }
    }
  }
  return melds;
}
interface Analysis { dead: number; melds: Card[][]; deadCards: Card[] }
function analyse(hand: Card[]): Analysis {
  const melds = allMelds(hand);
  const memo = new Map<string, Analysis>();
  const rec = (cards: Card[]): Analysis => {
    if (!cards.length) return { dead: 0, melds: [], deadCards: [] };
    const key = cards.map((c) => c.id).sort((a, b) => a - b).join(',');
    const hit = memo.get(key); if (hit) return hit;
    const first = cards[0];
    const rest = rec(cards.slice(1));
    let best: Analysis = { dead: rest.dead + val(first), melds: rest.melds, deadCards: [first, ...rest.deadCards] };
    for (const m of melds) {
      if (!m.some((c) => c.id === first.id)) continue;
      if (!m.every((c) => cards.some((x) => x.id === c.id))) continue;
      const sub = rec(cards.filter((c) => !m.some((x) => x.id === c.id)));
      const cand: Analysis = { dead: sub.dead, melds: [m, ...sub.melds], deadCards: sub.deadCards };
      if (cand.dead < best.dead) best = cand;
    }
    memo.set(key, best);
    return best;
  };
  return rec(hand);
}
// Best deadwood reachable after discarding one card from an 11-card hand.
function bestAfterDiscard(hand: Card[], forbiddenId: number | null): { dead: number; discard: Card | null; analysis: Analysis } {
  let best: { dead: number; discard: Card | null; analysis: Analysis } | null = null;
  for (const c of hand) {
    if (c.id === forbiddenId) continue;
    const a = analyse(hand.filter((x) => x.id !== c.id));
    if (!best || a.dead < best.dead || (a.dead === best.dead && val(c) > val(best.discard!))) best = { dead: a.dead, discard: c, analysis: a };
  }
  return best ?? { dead: analyse(hand).dead, discard: null, analysis: analyse(hand) };
}

// --- Dealing / scoring ------------------------------------------------------
function dealRound(round: number, scoreP: number, scoreC: number): State {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ id: s * 13 + r, suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const player = sortHand(deck.splice(0, 10));
  const cpu = deck.splice(0, 10);
  const pile = [deck.pop()!];
  const cpuStarts = round % 2 === 0;
  return {
    player, cpu, stock: deck, pile, phase: cpuStarts ? 'cpu' : 'draw',
    scoreP, scoreC, round, selected: null, drawnDiscardId: null, summary: '',
    msg: cpuStarts ? 'CPU deals and plays first this round…' : 'Your turn: draw from the stock (D) or take the discard (F).',
  };
}
const SCORING = 'Simplified scoring: knock ≤10 deadwood, Gin +25, undercut +10 to defender, no layoffs, first to 100.';

function resolveRound(st: State, knocker: 'player' | 'cpu'): State {
  const kHand = knocker === 'player' ? st.player : st.cpu;
  const dHand = knocker === 'player' ? st.cpu : st.player;
  const kDead = analyse(kHand).dead, dDead = analyse(dHand).dead;
  const gin = kDead === 0;
  let ptsP = 0, ptsC = 0, text: string;
  const kName = knocker === 'player' ? 'You' : 'CPU';
  const dName = knocker === 'player' ? 'CPU' : 'You';
  if (gin) {
    const pts = dDead + 25;
    if (knocker === 'player') ptsP = pts; else ptsC = pts;
    text = `${kName} ${knocker === 'player' ? 'go' : 'goes'} GIN! ${dName} deadwood ${dDead} + 25 bonus = ${pts} points.`;
  } else if (dDead > kDead) {
    const pts = dDead - kDead;
    if (knocker === 'player') ptsP = pts; else ptsC = pts;
    text = `${kName} knock${knocker === 'player' ? '' : 's'} with ${kDead} vs ${dDead} deadwood — ${pts} points.`;
  } else {
    const pts = kDead - dDead + 10;
    if (knocker === 'player') ptsC = pts; else ptsP = pts;
    text = `Undercut! ${dName} deadwood ${dDead} beats the knock at ${kDead} — ${dName} score${knocker === 'player' ? 's' : ''} ${pts} (difference + 10).`;
  }
  const scoreP = st.scoreP + ptsP, scoreC = st.scoreC + ptsC;
  const matchOver = scoreP >= 100 || scoreC >= 100;
  return {
    ...st, scoreP, scoreC, selected: null, drawnDiscardId: null,
    phase: matchOver ? 'matchOver' : 'roundOver', summary: text,
    msg: matchOver ? `${text} Match over — ${scoreP > scoreC ? 'you win' : 'CPU wins'} ${Math.max(scoreP, scoreC)}–${Math.min(scoreP, scoreC)}!` : text,
  };
}

export default function GinRummy() {
  const [st, setSt] = useState<State>(() => dealRound(1, 0, 0));
  const [difficulty, setDifficulty] = useState<'easy' | 'normal' | 'hard'>('normal');
  const { best, submit } = useHighScore('gin-rummy-wins');
  const counted = useRef(false);
  const mistakeRate = difficulty === 'easy' ? 0.35 : difficulty === 'normal' ? 0.15 : 0.03;

  const analysis = st.player.length === 11
    ? bestAfterDiscard(st.player, st.drawnDiscardId).analysis
    : analyse(st.player);
  const selCard = st.player.find((c) => c.id === st.selected) ?? null;
  const selDead = selCard ? analyse(st.player.filter((c) => c.id !== selCard.id)).dead : null;
  const canKnock = st.phase === 'discard' && selDead !== null && selDead <= 10;
  const canGin = st.phase === 'discard' && selDead === 0;

  useEffect(() => {
    if (st.phase === 'matchOver' && st.scoreP > st.scoreC && !counted.current) {
      counted.current = true; submit(best + 1); sfx.win();
    } else if (st.phase === 'roundOver' || st.phase === 'matchOver') sfx.score();
  }, [st.phase, st.scoreP, st.scoreC, best, submit]);

  const newMatch = useCallback(() => {
    counted.current = false; setSt(dealRound(1, 0, 0)); sfx.click();
  }, []);
  const nextRound = () => { setSt((s) => dealRound(s.round + 1, s.scoreP, s.scoreC)); sfx.click(); };

  const draw = useCallback((from: 'stock' | 'pile') => {
    setSt((s) => {
      if (s.phase !== 'draw') return s;
      if (from === 'stock' && !s.stock.length)
        return { ...s, phase: 'roundOver', summary: 'Stock exhausted — round is a draw, no points.', msg: 'Stock exhausted — round is a draw, no points.' };
      const stock = [...s.stock], pile = [...s.pile];
      const card = from === 'stock' ? stock.pop()! : pile.pop()!;
      return {
        ...s, stock, pile, player: sortHand([...s.player, card]), phase: 'discard',
        selected: null, drawnDiscardId: from === 'pile' ? card.id : null,
        msg: `You drew ${label(card)}${from === 'pile' ? ' from the discard pile (it cannot be discarded this turn)' : ''}. Pick a card to discard${bestAfterDiscard([...s.player, card], from === 'pile' ? card.id : null).dead <= 10 ? ' — you can knock!' : '.'}`,
      };
    });
    sfx.click();
  }, []);

  const discard = useCallback((knock: boolean) => {
    setSt((s) => {
      if (s.phase !== 'discard' || s.selected === null) return s;
      const card = s.player.find((c) => c.id === s.selected);
      if (!card || card.id === s.drawnDiscardId) return s;
      const player = s.player.filter((c) => c.id !== card.id);
      const next: State = { ...s, player, pile: [...s.pile, card], selected: null, drawnDiscardId: null };
      if (knock && analyse(player).dead <= 10) return resolveRound(next, 'player');
      return { ...next, phase: 'cpu', msg: `You discarded ${label(card)}. CPU is thinking…` };
    });
    sfx.click();
  }, []);

  // CPU turn: draw (useful discard or stock), then best discard / knock / gin.
  useEffect(() => {
    if (st.phase !== 'cpu') return;
    const t = setTimeout(() => {
      setSt((s) => {
        if (s.phase !== 'cpu') return s;
        if (!s.stock.length)
          return { ...s, phase: 'roundOver', summary: 'Stock exhausted — round is a draw, no points.', msg: 'Stock exhausted — round is a draw, no points.' };
        const mistake = () => Math.random() < mistakeRate;
        const top = s.pile[s.pile.length - 1];
        const curDead = analyse(s.cpu).dead;
        const withTop = bestAfterDiscard([...s.cpu, top], top.id).dead;
        let takePile = withTop < curDead || withTop === 0;
        if (mistake()) takePile = Math.random() < 0.5;
        const stock = [...s.stock], pile = [...s.pile];
        const drawn = takePile ? pile.pop()! : stock.pop()!;
        const hand11 = [...s.cpu, drawn];
        const forbidden = takePile ? drawn.id : null;
        let choice = bestAfterDiscard(hand11, forbidden);
        if (mistake()) {
          const options = hand11.filter((c) => c.id !== forbidden);
          const random = options[Math.floor(Math.random() * options.length)];
          choice = { dead: analyse(hand11.filter((c) => c.id !== random.id)).dead, discard: random, analysis: analyse(hand11.filter((c) => c.id !== random.id)) };
        }
        const disc = choice.discard!;
        const cpu = hand11.filter((c) => c.id !== disc.id);
        const next: State = { ...s, cpu, stock, pile: [...pile, disc], selected: null, drawnDiscardId: null };
        const drewText = takePile ? `CPU took ${label(drawn)} from the discard pile` : 'CPU drew from the stock';
        if (choice.dead === 0) return resolveRound({ ...next, msg: '' }, 'cpu');
        if (choice.dead <= 7 || (choice.dead <= 10 && stock.length <= 8)) return resolveRound(next, 'cpu');
        return { ...next, phase: 'draw', msg: `${drewText} and discarded ${label(disc)}. Your turn: draw (D stock / F discard).` };
      });
      sfx.click();
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.phase, st.round, st.pile.length, mistakeRate]);

  useKeys((e) => {
    if (e.key === 'd' || e.key === 'D') draw('stock');
    else if (e.key === 'f' || e.key === 'F') draw('pile');
    else if (e.key === 'Enter' && st.phase === 'discard' && st.selected !== null) discard(false);
    else if ((e.key === 'k' || e.key === 'K') && canKnock) discard(true);
  }, [draw, discard, st.phase, st.selected, canKnock]);

  const reveal = st.phase === 'roundOver' || st.phase === 'matchOver';
  const cpuAnalysis = analyse(st.cpu);
  const topPile = st.pile[st.pile.length - 1];
  const cardBtn = (c: Card, extra = '') => (
    <button key={c.id} type="button" data-card={c.id} data-rank={c.rank} data-suit={c.suit}
      aria-label={`${label(c)}${c.id === st.drawnDiscardId ? ', just drawn from discard, cannot discard this turn' : ''}`}
      disabled={st.phase !== 'discard'}
      onClick={() => { if (c.id === st.drawnDiscardId) { setSt((s) => ({ ...s, msg: 'You cannot discard the card you just took from the pile this turn.' })); sfx.hit(); return; } setSt((s) => ({ ...s, selected: s.selected === c.id ? null : c.id })); sfx.click(); }}
      className={`flex h-24 w-14 shrink-0 flex-col rounded-lg border p-1 text-left shadow-sm transition ${SUITS[c.suit].red ? 'text-red-600' : 'text-neutral-900'} border-neutral-300 bg-white dark:border-neutral-600 ${st.selected === c.id ? 'ring-2 ring-pink-500 -translate-y-2' : ''} ${extra}`}>
      <span className="text-sm font-black leading-none">{RANKS[c.rank]}{SUITS[c.suit].sym}</span>
      <span className="grid flex-1 place-items-center text-2xl" aria-hidden>{SUITS[c.suit].sym}</span>
    </button>
  );

  return (
    <div>
      <Hud items={[['You', st.scoreP], ['CPU', st.scoreC], ['Round', st.round], ['Deadwood', analysis.dead], ['Match wins', best]]}>
        <label className="flex items-center gap-1.5 text-sm font-semibold">CPU
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
            aria-label="CPU difficulty" className="rounded-lg border border-neutral-300 bg-white px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800">
            <option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option>
          </select>
        </label>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={newMatch}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-1 text-sm font-medium opacity-80" data-testid="gin-message" aria-live="polite">{st.msg}</p>
      <p className="mb-3 text-xs opacity-60">{SCORING}</p>

      <div data-testid="gin-board" className="max-w-full">
        <p className="mb-1 text-sm font-bold">CPU hand {reveal ? `(deadwood ${cpuAnalysis.dead})` : `(${st.cpu.length} cards)`}</p>
        <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
          {reveal ? sortHand(st.cpu).map((c) => (
            <span key={c.id} className={`flex h-20 w-12 shrink-0 flex-col rounded-lg border p-1 shadow-sm ${SUITS[c.suit].red ? 'text-red-600' : 'text-neutral-900'} border-neutral-300 bg-white dark:border-neutral-600`}>
              <span className="text-xs font-black leading-none">{label(c)}</span>
              <span className="grid flex-1 place-items-center text-xl" aria-hidden>{SUITS[c.suit].sym}</span>
            </span>
          )) : st.cpu.map((c) => (
            <span key={c.id} aria-hidden className="h-20 w-12 shrink-0 rounded-lg border border-violet-800 bg-gradient-to-br from-violet-600 to-indigo-800 shadow-sm" />
          ))}
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-4">
          <button type="button" data-testid="gin-stock" onClick={() => draw('stock')} disabled={st.phase !== 'draw'}
            aria-label={`Draw from stock, ${st.stock.length} cards left (D)`}
            className="relative h-24 w-14 rounded-lg border border-violet-800 bg-gradient-to-br from-violet-600 to-indigo-800 text-white shadow transition enabled:hover:-translate-y-1 disabled:opacity-50">
            <span className="absolute inset-0 grid place-items-center text-xl" aria-hidden>🃏</span>
            <span className="absolute -right-2 -top-2 rounded-full bg-pink-600 px-2 py-0.5 text-xs font-bold">{st.stock.length}</span>
          </button>
          <button type="button" data-testid="gin-discard-pile" onClick={() => draw('pile')} disabled={st.phase !== 'draw' || !topPile}
            aria-label={topPile ? `Take ${label(topPile)} from discard pile (F)` : 'Discard pile empty'}
            className={`flex h-24 w-14 flex-col rounded-lg border p-1 text-left shadow transition enabled:hover:-translate-y-1 disabled:opacity-70 ${topPile && SUITS[topPile.suit].red ? 'text-red-600' : 'text-neutral-900'} border-neutral-300 bg-white dark:border-neutral-600`}>
            {topPile && <>
              <span className="text-sm font-black leading-none">{label(topPile)}</span>
              <span className="grid flex-1 place-items-center text-2xl" aria-hidden>{SUITS[topPile.suit].sym}</span>
            </>}
          </button>
          <div className="min-w-0 text-sm opacity-75">
            <p>Stock {st.stock.length} · Discard pile {st.pile.length}</p>
            <p>{st.phase === 'draw' ? 'Draw a card to start your turn.' : st.phase === 'discard' ? 'Select a card, then Discard — or Knock/Gin.' : st.phase === 'cpu' ? 'CPU is playing…' : st.summary}</p>
          </div>
          {reveal && (
            <button type="button" className="btn-primary" onClick={st.phase === 'matchOver' ? newMatch : nextRound}>
              {st.phase === 'matchOver' ? 'Play a new match' : `Start round ${st.round + 1}`}
            </button>
          )}
        </div>

        <p className="mb-1 text-sm font-bold">Your hand ({st.player.length}) — deadwood {analysis.dead}{st.player.length === 11 ? ' after best discard' : ''}</p>
        <div className="flex gap-1.5 overflow-x-auto pb-2 pt-2">{st.player.map((c) => cardBtn(c))}</div>

        <div className="mt-1 flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary !px-4 !py-2" disabled={st.phase !== 'discard' || !selCard} onClick={() => discard(false)} aria-label="Discard selected card (Enter)">
            Discard{selCard ? ` ${label(selCard)}` : ''}
          </button>
          <button type="button" className="btn-secondary !px-4 !py-2" disabled={!canKnock} onClick={() => discard(true)} aria-label="Knock with selected discard (K)">
            {canGin ? '🎉 Gin!' : `Knock${selDead !== null && selDead <= 10 ? ` (${selDead})` : ''}`}
          </button>
          <span className="text-sm opacity-70">Keys: D draw stock · F take discard · Enter discard · K knock</span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2 text-sm" data-testid="gin-melds">
          {analysis.melds.length ? analysis.melds.map((m, i) => (
            <span key={i} className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
              Meld: {m.map(label).join(' ')}
            </span>
          )) : <span className="opacity-60">No melds yet — collect sets (7♠7♥7♦) or runs (4♥5♥6♥).</span>}
          {analysis.deadCards.length > 0 && (
            <span className="rounded-full bg-neutral-100 px-3 py-1 font-semibold dark:bg-neutral-800">
              Deadwood: {analysis.deadCards.map(label).join(' ')} = {analysis.dead}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
