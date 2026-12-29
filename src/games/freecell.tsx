import { useCallback, useEffect, useRef, useState } from 'react';
import { Lightbulb, RotateCcw, Undo2, Wand2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// FreeCell: 8 cascades, 4 free cells, 4 foundations (Ace→King by suit).
// Build down in alternating colours; supermove capacity follows the classic rule.
interface Card { id: number; suit: number; rank: number }
interface Game { free: (Card | null)[]; found: Card[][]; cols: Card[][] }
type Sel = { from: 'free' | 'col'; col: number; idx: number };
const SUITS = [
  { sym: '♠', name: 'spades', red: false }, { sym: '♥', name: 'hearts', red: true },
  { sym: '♦', name: 'diamonds', red: true }, { sym: '♣', name: 'clubs', red: false },
];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function deal(): Game {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ id: s * 13 + r, suit: s, rank: r });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const cols: Card[][] = Array.from({ length: 8 }, () => []);
  for (let c = 0; c < 8; c++) { const n = c < 4 ? 7 : 6; for (let k = 0; k < n; k++) cols[c].push(deck.pop()!); }
  return { free: [null, null, null, null], found: [[], [], [], []], cols };
}
const clone = (g: Game): Game => JSON.parse(JSON.stringify(g)) as Game;
const isRed = (c: Card) => SUITS[c.suit].red;
// A movable stack: descending by 1, alternating colours.
const movable = (col: Card[], idx: number) => {
  for (let i = idx; i < col.length - 1; i++)
    if (col[i].rank !== col[i + 1].rank + 1 || isRed(col[i]) === isRed(col[i + 1])) return false;
  return idx < col.length;
};
const canPlaceCol = (col: Card[], card: Card) =>
  !col.length || (col[col.length - 1].rank === card.rank + 1 && isRed(col[col.length - 1]) !== isRed(card));
const canFound = (g: Game, card: Card) => g.found[card.suit].length === card.rank - 1;
const capacity = (g: Game, destEmpty: boolean) => {
  const emptyFree = g.free.filter((f) => !f).length;
  const emptyCols = g.cols.filter((c) => !c.length).length - (destEmpty ? 1 : 0);
  return (1 + emptyFree) * 2 ** Math.max(0, emptyCols);
};
const label = (c: Card) => `${RANKS[c.rank]}${SUITS[c.suit].sym}`;

export default function FreeCell() {
  const [g, setG] = useState<Game>(deal);
  const [sel, setSel] = useState<Sel | null>(null);
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [started, setStarted] = useState(false);
  const [msg, setMsg] = useState('Build down in alternating colours. Send every card home Ace→King by suit!');
  const history = useRef<{ g: Game; moves: number }[]>([]);
  const { best, submit } = useHighScore('freecell-wins');
  const foundCount = g.found.reduce((a, f) => a + f.length, 0);
  const won = foundCount === 52;
  const counted = useRef(false);

  useEffect(() => {
    if (!started || won) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [started, won]);
  useEffect(() => { if (won && !counted.current) { counted.current = true; submit(best + 1); sfx.win(); } }, [won, best, submit]);

  const commit = useCallback((next: Game, note?: string, moveInc = 1) => {
    history.current.push({ g: clone(g), moves });
    if (history.current.length > 500) history.current.shift();
    setG(next); setMoves((m) => m + moveInc); setStarted(true); setSel(null);
    const fc = next.found.reduce((a, f) => a + f.length, 0);
    if (fc === 52) setMsg('🎉 All 52 cards home — FreeCell champion!');
    else if (note) setMsg(note);
  }, [g, moves]);

  const reset = useCallback(() => {
    setG(deal()); setSel(null); setMoves(0); setSecs(0); setStarted(false);
    history.current = []; counted.current = false;
    setMsg('New deal. Build down in alternating colours, Ace→King home by suit.'); sfx.click();
  }, []);
  const undo = useCallback(() => {
    const prev = history.current.pop(); if (!prev) return;
    setG(prev.g); setMoves(prev.moves); setSel(null); setMsg('Undone.'); sfx.click();
  }, []);

  const selCards = (): Card[] => {
    if (!sel) return [];
    if (sel.from === 'free') { const c = g.free[sel.col]; return c ? [c] : []; }
    return g.cols[sel.col].slice(sel.idx);
  };
  const takeSel = (next: Game): Card[] => {
    if (!sel) return [];
    if (sel.from === 'free') { const c = next.free[sel.col]!; next.free[sel.col] = null; return [c]; }
    return next.cols[sel.col].splice(sel.idx);
  };

  const tryCol = (dest: number): boolean => {
    if (!sel || (sel.from === 'col' && sel.col === dest)) return false;
    const cards = selCards(); if (!cards.length) return false;
    if (!canPlaceCol(g.cols[dest], cards[0])) {
      setMsg(`Build down in alternating colours — ${label(cards[0])} cannot go there.`); sfx.hit(); return true;
    }
    const cap = capacity(g, g.cols[dest].length === 0);
    if (cards.length > cap) {
      setMsg(`You can move at most ${cap} card${cap === 1 ? '' : 's'} right now — free up cells or columns first.`); sfx.hit(); return true;
    }
    const next = clone(g); const moved = takeSel(next); next.cols[dest].push(...moved);
    commit(next, `Moved ${moved.map(label).join(' ')} to column ${dest + 1}.`); sfx.click(); return true;
  };
  const tryFree = (dest: number) => {
    if (!sel) return;
    if (sel.from === 'free' && sel.col === dest) { setSel(null); return; }
    const cards = selCards();
    if (g.free[dest]) { // clicking an occupied cell selects it instead
      setSel({ from: 'free', col: dest, idx: 0 }); sfx.click(); return;
    }
    if (cards.length !== 1) { setMsg('Only a single card fits in a free cell.'); sfx.hit(); return; }
    const next = clone(g); next.free[dest] = takeSel(next)[0];
    commit(next, `${label(next.free[dest]!)} parked in a free cell.`); sfx.click();
  };
  const tryFound = (suit: number) => {
    if (!sel) { setMsg(`Foundation ${SUITS[suit].sym}: ${g.found[suit].length ? `up to ${label(g.found[suit][g.found[suit].length - 1])}` : 'start with the Ace'}.`); return; }
    const cards = selCards();
    if (cards.length !== 1 || cards[0].suit !== suit || !canFound(g, cards[0])) {
      setMsg(`Foundations build Ace→King by suit — ${label(cards[0])} is not next for ${SUITS[suit].sym}.`); sfx.hit(); return;
    }
    const next = clone(g); next.found[suit].push(takeSel(next)[0]);
    commit(next, `${label(cards[0])} sent home. ${next.found.reduce((a, f) => a + f.length, 0)}/52 home.`); sfx.score();
  };

  const clickColCard = (col: number, idx: number) => {
    if (won) return;
    if (sel && !(sel.from === 'col' && sel.col === col)) { tryCol(col); return; }
    if (sel?.from === 'col' && sel.col === col && sel.idx === idx) { setSel(null); return; }
    if (movable(g.cols[col], idx)) { setSel({ from: 'col', col, idx }); sfx.click(); }
    else { setMsg('Only a descending alternating-colour run can move together.'); sfx.hit(); }
  };
  const clickFree = (i: number) => {
    if (won) return;
    if (sel) { tryFree(i); return; }
    if (g.free[i]) { setSel({ from: 'free', col: i, idx: 0 }); sfx.click(); }
    else setMsg('Free cell — park any single card here.');
  };

  // Safe auto-move: a card is safe home when both opposite-colour foundations
  // have reached rank-1 (it can never be needed as a landing spot), or rank ≤ 2.
  const autoMove = useCallback(() => {
    if (won) return;
    const next = clone(g); let moved = 0; let again = true;
    const safe = (c: Card) => c.rank <= 2 || SUITS.every((s, si) => s.red === isRed(c) || next.found[si].length >= c.rank - 1);
    while (again) {
      again = false;
      for (let i = 0; i < 4; i++) { const c = next.free[i]; if (c && canFound(next, c) && safe(c)) { next.found[c.suit].push(c); next.free[i] = null; moved++; again = true; } }
      for (const col of next.cols) { const c = col[col.length - 1]; if (c && canFound(next, c) && safe(c)) { next.found[c.suit].push(col.pop()!); moved++; again = true; } }
    }
    if (!moved) { setMsg('No safe foundation moves right now.'); sfx.hit(); return; }
    commit(next, `Auto-moved ${moved} card${moved === 1 ? '' : 's'} home.`, moved); sfx.score();
  }, [g, won, commit]);

  const hint = useCallback(() => {
    if (won) return;
    // 1) foundation, 2) onto a card, 3) free→column, 4) to empty column, 5) to free cell
    const tops: { c: Card; where: string }[] = [];
    g.free.forEach((c, i) => { if (c) tops.push({ c, where: `free cell ${i + 1}` }); });
    g.cols.forEach((col, i) => { if (col.length) tops.push({ c: col[col.length - 1], where: `column ${i + 1}` }); });
    for (const { c, where } of tops) if (canFound(g, c)) { setMsg(`Hint: send ${label(c)} from ${where} home to ${SUITS[c.suit].sym}.`); sfx.click(); return; }
    for (let c = 0; c < 8; c++) for (let i = 0; i < g.cols[c].length; i++) {
      if (!movable(g.cols[c], i)) continue;
      const cards = g.cols[c].slice(i);
      for (let d = 0; d < 8; d++) {
        if (d === c || !g.cols[d].length || !canPlaceCol(g.cols[d], cards[0])) continue;
        if (cards.length > capacity(g, false)) continue;
        setMsg(`Hint: move ${cards.map(label).join(' ')} from column ${c + 1} onto ${label(g.cols[d][g.cols[d].length - 1])} in column ${d + 1}.`); sfx.click(); return;
      }
    }
    for (let i = 0; i < 4; i++) { const c = g.free[i]; if (!c) continue;
      for (let d = 0; d < 8; d++) if (g.cols[d].length && canPlaceCol(g.cols[d], c)) { setMsg(`Hint: move ${label(c)} from free cell ${i + 1} onto column ${d + 1}.`); sfx.click(); return; } }
    const emptyCol = g.cols.findIndex((c) => !c.length);
    if (emptyCol >= 0) for (let c = 0; c < 8; c++) for (let i = 1; i < g.cols[c].length; i++) {
      if (!movable(g.cols[c], i)) continue;
      if (g.cols[c].length - i > capacity(g, true)) continue;
      setMsg(`Hint: move ${g.cols[c].slice(i).map(label).join(' ')} from column ${c + 1} to empty column ${emptyCol + 1}.`); sfx.click(); return;
    }
    if (g.free.some((f) => !f)) { setMsg('Hint: park a blocking top card in a free cell to unlock the card beneath.'); sfx.click(); return; }
    setMsg('Hint: no moves found — try Undo or a New game.'); sfx.hit();
  }, [g, won]);

  useKeys((e) => {
    if (e.key === 'u' || e.key === 'U') undo();
    else if (e.key === 'h' || e.key === 'H') hint();
    else if (e.key === 'a' || e.key === 'A') autoMove();
    else if (e.key === 'n' || e.key === 'N') reset();
  }, [undo, hint, autoMove, reset]);

  const mm = String(Math.floor(secs / 60)).padStart(2, '0'), ss = String(secs % 60).padStart(2, '0');
  const maxLen = Math.max(1, ...g.cols.map((c) => c.length));
  const cardCls = (c: Card, isSel: boolean) =>
    `flex h-24 w-full flex-col rounded-lg border p-1 text-left shadow-sm transition ${isRed(c) ? 'text-red-600' : 'text-neutral-900'} border-neutral-300 bg-white dark:border-neutral-600 ${isSel ? 'ring-2 ring-pink-500 -translate-y-1' : ''}`;
  const face = (c: Card) => (<>
    <span className="text-sm font-black leading-none">{RANKS[c.rank]}{SUITS[c.suit].sym}</span>
    <span className="grid flex-1 place-items-center text-2xl" aria-hidden>{SUITS[c.suit].sym}</span>
  </>);

  return (
    <div>
      <Hud items={[['Home', `${foundCount}/52`], ['Moves', moves], ['Time', `${mm}:${ss}`], ['Wins', best]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={autoMove} aria-label="Auto-move safe cards to foundations (A)"><Wand2 size={15} /> Auto-home</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint} aria-label="Hint (H)"><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={undo} disabled={!history.current.length} aria-label="Undo (U)"><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset} aria-label="New game (N)"><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="freecell-message" aria-live="polite">{msg}</p>
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[640px]" data-testid="freecell-board">
          <div className="mb-3 grid grid-cols-8 gap-1.5">
            {g.free.map((c, i) => (
              <button key={`free-${i}`} type="button" onClick={() => clickFree(i)} data-free={i}
                aria-label={c ? `${RANKS[c.rank]} of ${SUITS[c.suit].name} in free cell ${i + 1}` : `Empty free cell ${i + 1}`}
                className={c ? cardCls(c, sel?.from === 'free' && sel.col === i)
                  : 'grid h-24 w-full place-items-center rounded-lg border-2 border-dashed border-violet-300 text-xs text-violet-500 dark:border-violet-800'}>
                {c ? face(c) : 'free'}
              </button>
            ))}
            {g.found.map((pile, s) => {
              const top = pile[pile.length - 1];
              return (
                <button key={`found-${s}`} type="button" onClick={() => tryFound(s)} data-foundation={s} data-count={pile.length}
                  aria-label={top ? `${SUITS[s].name} foundation, up to ${RANKS[top.rank]}` : `${SUITS[s].name} foundation, empty`}
                  className={top ? cardCls(top, false)
                    : `grid h-24 w-full place-items-center rounded-lg border-2 border-dashed border-neutral-300 text-2xl dark:border-neutral-700 ${SUITS[s].red ? 'text-red-300 dark:text-red-900' : 'text-neutral-300 dark:text-neutral-700'}`}>
                  {top ? face(top) : SUITS[s].sym}
                </button>
              );
            })}
          </div>
          <div className="flex gap-1.5">
            {g.cols.map((col, c) => (
              <div key={c} className="relative flex-1" style={{ minHeight: 96 + (maxLen - 1) * 28 }}>
                {col.length === 0 && (
                  <button type="button" aria-label={`Empty column ${c + 1}`} onClick={() => { if (sel) tryCol(c); }}
                    className="grid h-24 w-full place-items-center rounded-lg border-2 border-dashed border-neutral-300 text-xs opacity-50 dark:border-neutral-700">empty</button>
                )}
                {col.map((card, i) => (
                  <button key={card.id} type="button" data-card={`${c}-${i}`} data-rank={card.rank} data-suit={card.suit}
                    aria-label={`${RANKS[card.rank]} of ${SUITS[card.suit].name}, column ${c + 1}`}
                    onClick={() => clickColCard(c, i)}
                    className={`absolute left-0 ${cardCls(card, sel?.from === 'col' && sel.col === c && i >= sel.idx)}`}
                    style={{ top: i * 28, zIndex: i }}>
                    {face(card)}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-1 text-sm opacity-70">Tap a card or run, then tap its destination. Supermove limit now: {capacity(g, false)} cards. Keys: A auto-home · H hint · U undo · N new.</p>
    </div>
  );
}
