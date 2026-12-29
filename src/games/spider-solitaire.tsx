import { useCallback, useEffect, useRef, useState } from 'react';
import { Lightbulb, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Spider Solitaire (1 suit): 104 spades, 10 columns, 5 stock deals of 10.
// Build descending runs K→A to remove them; clear all 8 runs to win.
interface Card { id: number; rank: number; up: boolean }
interface Game { cols: Card[][]; stock: Card[][]; done: number }
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function deal(): Game {
  const deck: Card[] = [];
  for (let d = 0; d < 8; d++) for (let r = 1; r <= 13; r++) deck.push({ id: d * 13 + r, rank: r, up: false });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const cols: Card[][] = Array.from({ length: 10 }, () => []);
  for (let c = 0; c < 10; c++) {
    const n = c < 4 ? 6 : 5;
    for (let k = 0; k < n; k++) { const card = deck.pop()!; card.up = k === n - 1; cols[c].push(card); }
  }
  const stock: Card[][] = [];
  while (deck.length) stock.push(deck.splice(0, 10).map((c) => ({ ...c, up: true })));
  return { cols, stock, done: 0 };
}
const clone = (g: Game): Game => JSON.parse(JSON.stringify(g)) as Game;
// A movable stack: face-up, strictly descending by 1.
const movable = (col: Card[], idx: number) => {
  if (!col[idx]?.up) return false;
  for (let i = idx; i < col.length - 1; i++) if (col[i].rank !== col[i + 1].rank + 1) return false;
  return true;
};
const canPlace = (col: Card[], card: Card) => !col.length || col[col.length - 1].rank === card.rank + 1;
// Remove completed K..A runs at column tops; flip exposed cards. Returns runs removed.
function sweep(g: Game): number {
  let removed = 0;
  for (const col of g.cols) {
    let again = true;
    while (again && col.length >= 13) {
      again = false;
      const tail = col.slice(-13);
      if (tail.every((c, i) => c.up && c.rank === 13 - i)) {
        col.splice(-13); g.done++; removed++; again = true;
      }
    }
    if (col.length && !col[col.length - 1].up) col[col.length - 1].up = true;
  }
  return removed;
}

export default function SpiderSolitaire() {
  const [g, setG] = useState<Game>(deal);
  const [sel, setSel] = useState<{ col: number; idx: number } | null>(null);
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [started, setStarted] = useState(false);
  const [msg, setMsg] = useState('Build descending runs from King to Ace to clear them. Eight runs wins!');
  const history = useRef<{ g: Game; moves: number }[]>([]);
  const { best, submit } = useHighScore('spider-solitaire-wins');
  const won = g.done === 8;
  const counted = useRef(false);

  useEffect(() => {
    if (!started || won) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [started, won]);
  useEffect(() => { if (won && !counted.current) { counted.current = true; submit(best + 1); sfx.win(); } }, [won, best, submit]);

  const commit = useCallback((next: Game, note?: string) => {
    history.current.push({ g: clone(g), moves });
    if (history.current.length > 300) history.current.shift();
    const removed = sweep(next);
    setG(next); setMoves((m) => m + 1); setStarted(true); setSel(null);
    if (next.done === 8) setMsg('🎉 You cleared all 8 runs — Spider champion!');
    else if (removed) { setMsg(`Run cleared! ${next.done}/8 complete.`); sfx.score(); }
    else if (note) setMsg(note);
  }, [g, moves]);

  const reset = () => { setG(deal()); setSel(null); setMoves(0); setSecs(0); setStarted(false); history.current = []; counted.current = false; setMsg('New deal. Build descending runs from King to Ace.'); sfx.click(); };
  const undo = () => { const prev = history.current.pop(); if (!prev) return; setG(prev.g); setMoves(prev.moves); setSel(null); sfx.click(); };

  const dealStock = () => {
    if (won || !g.stock.length) return;
    if (g.cols.some((c) => !c.length)) { setMsg('Fill every empty column before dealing a new row.'); sfx.hit(); return; }
    const next = clone(g);
    const row = next.stock.pop()!;
    row.forEach((card, i) => next.cols[i].push(card));
    commit(next, `Dealt a new row — ${next.stock.length} deal${next.stock.length === 1 ? '' : 's'} left.`);
    sfx.click();
  };

  const clickCard = (col: number, idx: number) => {
    if (won) return;
    if (sel && sel.col !== col) {
      const cards = g.cols[sel.col].slice(sel.idx);
      if (canPlace(g.cols[col], cards[0])) {
        const next = clone(g);
        next.cols[sel.col].splice(sel.idx);
        next.cols[col].push(...cards);
        commit(next); sfx.click(); return;
      }
      setMsg('Cards must land on a card one rank higher.'); sfx.hit(); setSel(null); return;
    }
    if (movable(g.cols[col], idx)) { setSel(sel?.col === col && sel.idx === idx ? null : { col, idx }); sfx.click(); }
    else if (g.cols[col][idx]?.up) { setMsg('Only a descending run (e.g. 9-8-7) can move together.'); }
  };
  const clickEmpty = (col: number) => {
    if (!sel || sel.col === col) return;
    const next = clone(g);
    const cards = next.cols[sel.col].splice(sel.idx);
    next.cols[col].push(...cards);
    commit(next); sfx.click();
  };
  const hint = () => {
    // Prefer a move that lands on a same-run continuation, else any legal move.
    let fallback = '';
    for (let c = 0; c < 10; c++) for (let i = 0; i < g.cols[c].length; i++) {
      if (!movable(g.cols[c], i)) continue;
      for (let d = 0; d < 10; d++) {
        if (d === c || !canPlace(g.cols[d], g.cols[c][i])) continue;
        const desc = `Move ${RANKS[g.cols[c][i].rank]}♠ from column ${c + 1} to column ${d + 1}.`;
        if (g.cols[d].length) { setMsg(`Hint: ${desc}`); sfx.click(); return; }
        fallback ||= desc;
      }
    }
    setMsg(fallback ? `Hint: ${fallback}` : g.stock.length ? 'Hint: no moves — deal a new row from the stock.' : 'Hint: no moves left. Undo or start a new game.');
    sfx.click();
  };

  const mm = String(Math.floor(secs / 60)).padStart(2, '0'), ss = String(secs % 60).padStart(2, '0');
  return (
    <div>
      <Hud items={[['Runs', `${g.done}/8`], ['Moves', moves], ['Time', `${mm}:${ss}`], ['Wins', best]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={undo} disabled={!history.current.length}><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="spider-message" aria-live="polite">{msg}</p>
      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-[640px] gap-1.5" data-testid="spider-board">
          {g.cols.map((col, c) => (
            <div key={c} className="relative flex-1" style={{ minHeight: 320 }}>
              {col.length === 0 && (
                <button type="button" aria-label={`Empty column ${c + 1}`} onClick={() => clickEmpty(c)}
                  className="grid h-24 w-full place-items-center rounded-lg border-2 border-dashed border-neutral-300 text-xs opacity-50 dark:border-neutral-700">empty</button>
              )}
              {col.map((card, i) => {
                const isSel = sel?.col === c && i >= sel.idx;
                return (
                  <button key={card.id} type="button" data-card={`${c}-${i}`} data-rank={card.up ? card.rank : 0}
                    aria-label={card.up ? `${RANKS[card.rank]} of spades, column ${c + 1}` : `Face-down card, column ${c + 1}`}
                    onClick={() => clickCard(c, i)}
                    className={`absolute left-0 flex h-24 w-full flex-col rounded-lg border p-1 text-left shadow-sm transition ${card.up
                      ? 'border-neutral-300 bg-white text-neutral-900 dark:border-neutral-600'
                      : 'border-violet-800 bg-gradient-to-br from-violet-600 to-indigo-800'} ${isSel ? 'ring-2 ring-pink-500 -translate-y-1' : ''}`}
                    style={{ top: i * 26, zIndex: i }}>
                    {card.up && <>
                      <span className="text-sm font-black leading-none">{RANKS[card.rank]}♠</span>
                      <span className="grid flex-1 place-items-center text-2xl">♠</span>
                    </>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <button type="button" onClick={dealStock} disabled={!g.stock.length || won} aria-label="Deal a new row from stock"
          className="relative h-20 w-14 rounded-lg border border-violet-800 bg-gradient-to-br from-violet-600 to-indigo-800 text-white shadow disabled:opacity-40">
          <span className="absolute inset-0 grid place-items-center text-xl">🕷️</span>
          <span className="absolute -right-2 -top-2 rounded-full bg-pink-600 px-2 py-0.5 text-xs font-bold" data-testid="spider-stock">{g.stock.length}</span>
        </button>
        <p className="text-sm opacity-70">Stock: tap the spider deck to deal one card to every column ({g.stock.length} deals left). Completed runs: {'♠'.repeat(g.done) || 'none yet'}</p>
      </div>
    </div>
  );
}
