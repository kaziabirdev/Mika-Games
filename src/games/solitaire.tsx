import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, RotateCcw, Undo2, Wand2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Klondike solitaire: draw-1, click-to-move stacks, double-click / Auto to foundation, undo, timer.
interface Card { id: number; rank: number; suit: number; up: boolean } // rank 1..13, suit 0..3
interface Game { stock: Card[]; waste: Card[]; found: Card[][]; tab: Card[][] }
type Sel = { src: 'waste' | 'found' | 'tab'; col: number; idx: number } | null;
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const red = (c: Card) => c.suit === 1 || c.suit === 2;

function deal(): Game {
  const deck: Card[] = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ id: s * 13 + r, rank: r, suit: s, up: false });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const tab: Card[][] = Array.from({ length: 7 }, () => []);
  for (let c = 0; c < 7; c++) for (let k = 0; k <= c; k++) { const card = deck.pop()!; card.up = k === c; tab[c].push(card); }
  return { stock: deck, waste: [], found: [[], [], [], []], tab };
}
const clone = (g: Game): Game => JSON.parse(JSON.stringify(g)) as Game;
const canFound = (g: Game, c: Card) => { const f = g.found[c.suit]; return c.rank === (f.length ? f[f.length - 1].rank + 1 : 1); };
const canTab = (g: Game, col: number, c: Card) => {
  const t = g.tab[col]; if (!t.length) return c.rank === 13;
  const top = t[t.length - 1]; return top.up && red(top) !== red(c) && top.rank === c.rank + 1;
};

export default function Solitaire() {
  const [g, setG] = useState<Game>(deal);
  const [sel, setSel] = useState<Sel>(null);
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [started, setStarted] = useState(false);
  const history = useRef<{ g: Game; moves: number }[]>([]);
  const { best, submit } = useHighScore('solitaire-wins');
  const won = g.found.every((f) => f.length === 13);
  const counted = useRef(false);

  useEffect(() => {
    if (!started || won) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [started, won]);
  useEffect(() => { if (won && !counted.current) { counted.current = true; submit(best + 1); sfx.win(); } }, [won, best, submit]);

  const commit = useCallback((next: Game) => {
    history.current.push({ g: clone(g), moves });
    if (history.current.length > 200) history.current.shift();
    setG(next); setMoves((m) => m + 1); setStarted(true); setSel(null);
  }, [g, moves]);

  const reset = () => { setG(deal()); setSel(null); setMoves(0); setSecs(0); setStarted(false); history.current = []; counted.current = false; sfx.click(); };
  const undo = () => {
    const prev = history.current.pop(); if (!prev) return;
    setG(prev.g); setMoves(prev.moves); setSel(null); sfx.click();
  };

  const drawStock = () => {
    if (won) return;
    const next = clone(g);
    if (next.stock.length) { const c = next.stock.pop()!; c.up = true; next.waste.push(c); }
    else if (next.waste.length) { next.stock = next.waste.reverse().map((c) => ({ ...c, up: false })); next.waste = []; }
    else return;
    commit(next); sfx.click();
  };

  const movingCards = (game: Game, s: NonNullable<Sel>): Card[] =>
    s.src === 'waste' ? game.waste.slice(-1) : s.src === 'found' ? game.found[s.col].slice(-1) : game.tab[s.col].slice(s.idx);

  const tryMove = (dest: { kind: 'found' } | { kind: 'tab'; col: number }): boolean => {
    if (!sel) return false;
    const cards = movingCards(g, sel); if (!cards.length) return false;
    const next = clone(g);
    if (dest.kind === 'found') {
      if (cards.length !== 1 || !canFound(next, cards[0])) return false;
      next.found[cards[0].suit].push(cards[0]);
    } else {
      if (sel.src === 'tab' && sel.col === dest.col) return false;
      if (!canTab(next, dest.col, cards[0])) return false;
      next.tab[dest.col].push(...cards);
    }
    if (sel.src === 'waste') next.waste.pop();
    else if (sel.src === 'found') next.found[sel.col].pop();
    else { next.tab[sel.col].splice(sel.idx); const t = next.tab[sel.col]; if (t.length && !t[t.length - 1].up) t[t.length - 1].up = true; }
    commit(next); sfx.score();
    return true;
  };

  const sendToFoundation = (s: NonNullable<Sel>) => {
    const cards = movingCards(g, s);
    if (cards.length !== 1 || !canFound(g, cards[0])) { sfx.hit(); return; }
    const next = clone(g);
    next.found[cards[0].suit].push(cards[0]);
    if (s.src === 'waste') next.waste.pop();
    else if (s.src === 'tab') { next.tab[s.col].pop(); const t = next.tab[s.col]; if (t.length && !t[t.length - 1].up) t[t.length - 1].up = true; }
    commit(next); sfx.score();
  };

  const autoFoundation = () => {
    let next = clone(g); let moved = 0;
    for (;;) {
      let did = false;
      const sources: { get: () => Card | undefined; take: () => void }[] = [
        { get: () => next.waste[next.waste.length - 1], take: () => { next.waste.pop(); } },
        ...next.tab.map((col, ci) => ({
          get: () => col[col.length - 1],
          take: () => { col.pop(); if (col.length && !col[col.length - 1].up) col[col.length - 1].up = true; void ci; },
        })),
      ];
      for (const s of sources) {
        const c = s.get();
        if (c && c.up && canFound(next, c)) { s.take(); next.found[c.suit].push(c); moved++; did = true; }
      }
      if (!did) break;
    }
    if (moved) { commit(next); sfx.score(); } else sfx.hit();
  };

  const hint = useMemo(() => {
    if (won) return 'You won! 🎉';
    const tops: Card[] = [...g.waste.slice(-1), ...g.tab.map((c) => c[c.length - 1]).filter(Boolean)];
    if (tops.some((c) => c.up && canFound(g, c))) return 'A card can go to a foundation (double-click it, or Auto).';
    for (const col of g.tab) for (let i = 0; i < col.length; i++) {
      if (!col[i].up) continue;
      for (let d = 0; d < 7; d++) if (canTab(g, d, col[i]) && !(i === 0 && g.tab[d].length === 0)) return `Move ${RANKS[col[i].rank]}${SUITS[col[i].suit]} onto another column.`;
    }
    if (g.waste.length && g.tab.some((_, d) => canTab(g, d, g.waste[g.waste.length - 1]))) return 'The waste card can be played.';
    return g.stock.length || g.waste.length ? 'Draw from the stock.' : 'No moves left — undo or restart.';
  }, [g, won]);
  const [showHint, setShowHint] = useState(false);

  const cardEl = (c: Card, opts: { selected?: boolean; onClick?: () => void; onDouble?: () => void; style?: React.CSSProperties; testId?: string }) => (
    <button key={c.id} type="button" data-card={opts.testId} onClick={opts.onClick} onDoubleClick={opts.onDouble} style={opts.style}
      aria-label={c.up ? `${RANKS[c.rank]} of ${SUITS[c.suit]}` : 'Face-down card'}
      className={`relative block aspect-[5/7] w-full shrink-0 rounded-[8%] border text-left shadow-sm transition ${
        c.up ? `bg-white ${red(c) ? 'text-red-600' : 'text-neutral-900'}` : 'border-violet-800 bg-gradient-to-br from-violet-600 to-pink-600'
      } ${opts.selected ? 'ring-4 ring-amber-400 -translate-y-1' : 'border-neutral-300'}`}>
      {c.up ? (
        <>
          <span className="absolute left-[6%] top-[2%] text-[clamp(11px,2.6vw,17px)] font-black leading-none">{RANKS[c.rank]}<br />{SUITS[c.suit]}</span>
          <span className="absolute inset-0 grid place-items-center text-[clamp(20px,5vw,38px)]">{SUITS[c.suit]}</span>
          <span className="absolute bottom-[2%] right-[6%] rotate-180 text-[clamp(11px,2.6vw,17px)] font-black leading-none">{RANKS[c.rank]}<br />{SUITS[c.suit]}</span>
        </>
      ) : <span className="absolute inset-[8%] rounded-[6%] border-2 border-white/40" aria-hidden />}
    </button>
  );
  const emptySlot = (label: string, onClick?: () => void) => (
    <button type="button" onClick={onClick} aria-label={label}
      className="grid aspect-[5/7] w-full place-items-center rounded-[8%] border-2 border-dashed border-neutral-300 text-xl text-neutral-400 dark:border-neutral-700">{label}</button>
  );
  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <div>
      <Hud items={[['Moves', moves], ['Time', mm], ['Foundation', `${g.found.reduce((a, f) => a + f.length, 0)}/52`], ['Wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setShowHint((h) => !h)}><Lightbulb size={16} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={autoFoundation}><Wand2 size={16} /> Auto</button>
        <button type="button" className="btn-secondary" onClick={undo}><Undo2 size={16} /> Undo</button>
        <button type="button" className="btn-secondary" onClick={reset}><RotateCcw size={16} /> Restart</button>
      </Hud>
      {showHint && <p className="mb-3 rounded-xl bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200" data-testid="hint">{hint}</p>}
      {won && <p className="mb-3 rounded-2xl bg-gradient-to-r from-pink-600 to-violet-600 p-4 text-center font-black text-white">🎉 You won in {moves} moves · {mm}!</p>}
      <div className="mx-auto max-w-[720px]" data-testid="solitaire-board">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
          <div>
            {g.stock.length ? cardEl({ ...g.stock[g.stock.length - 1], up: false }, { onClick: drawStock, testId: 'stock' }) : emptySlot('↻', drawStock)}
            <p className="mt-1 text-center text-[11px] font-bold opacity-60">Stock {g.stock.length}</p>
          </div>
          <div>
            {g.waste.length ? cardEl(g.waste[g.waste.length - 1], {
              selected: sel?.src === 'waste', testId: 'waste',
              onClick: () => setSel(sel?.src === 'waste' ? null : { src: 'waste', col: 0, idx: g.waste.length - 1 }),
              onDouble: () => sendToFoundation({ src: 'waste', col: 0, idx: g.waste.length - 1 }),
            }) : emptySlot('')}
            <p className="mt-1 text-center text-[11px] font-bold opacity-60">Waste</p>
          </div>
          <div aria-hidden />
          {g.found.map((f, s) => (
            <div key={s}>
              {f.length ? cardEl(f[f.length - 1], {
                selected: sel?.src === 'found' && sel.col === s, testId: `found-${s}`,
                onClick: () => { if (!tryMove({ kind: 'found' })) setSel({ src: 'found', col: s, idx: f.length - 1 }); },
              }) : emptySlot(SUITS[s], () => tryMove({ kind: 'found' }))}
              <p className="mt-1 text-center text-[11px] font-bold opacity-60">{SUITS[s]}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5 sm:gap-2.5">
          {g.tab.map((col, ci) => (
            <div key={ci} className="relative" style={{ minHeight: 90 }}>
              {!col.length && emptySlot('K', () => tryMove({ kind: 'tab', col: ci }))}
              {col.map((c, i) => cardEl(c, {
                selected: sel?.src === 'tab' && sel.col === ci && i >= sel.idx,
                testId: `tab-${ci}-${i}`,
                style: i === 0 ? undefined : { marginTop: c.up || col[i - 1].up ? '-92%' : '-112%' },
                onClick: () => {
                  if (!c.up) return;
                  if (sel && !(sel.src === 'tab' && sel.col === ci)) { if (tryMove({ kind: 'tab', col: ci })) return; }
                  setSel(sel?.src === 'tab' && sel.col === ci && sel.idx === i ? null : { src: 'tab', col: ci, idx: i });
                },
                onDouble: () => { if (i === col.length - 1) sendToFoundation({ src: 'tab', col: ci, idx: i }); },
              }))}
            </div>
          ))}
        </div>
        <p className="mt-3 text-center text-xs opacity-60">Tap a card or stack, then tap where it should go. Auto sends every possible card to the foundations.</p>
      </div>
    </div>
  );
}
