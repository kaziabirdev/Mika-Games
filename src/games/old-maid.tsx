import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Old Maid: 52 cards + the Old Maid. Pairs are discarded; on your turn
// draw a hidden card from the player on your left. Whoever is left
// holding the Old Maid at the end loses. Three CPU rivals.
type Card = { id: number; rank: number; suit: number; maid?: boolean };
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const NAMES = ['You', 'Mika', 'Rafi', 'Tania'];
interface S { hands: Card[][]; turn: number; phase: 'play' | 'over' | 'paused'; msg: string; draws: number; discarded: number; winner: string; }
function discardPairs(hand: Card[]): { hand: Card[]; pairs: number } {
  const counts = new Map<number, Card[]>();
  hand.forEach((c) => { if (!c.maid) counts.set(c.rank, [...(counts.get(c.rank) || []), c]); });
  const keep: Card[] = hand.filter((c) => c.maid);
  let pairs = 0;
  counts.forEach((cs) => { pairs += Math.floor(cs.length / 2); if (cs.length % 2) keep.push(cs[0]); });
  return { hand: keep.sort((a, b) => (a.maid ? 99 : a.rank) - (b.maid ? 99 : b.rank)), pairs };
}
function fresh(): S {
  const deck: Card[] = [];
  let id = 0;
  for (let r = 1; r <= 13; r++) for (let s = 0; s < 4; s++) deck.push({ id: id++, rank: r, suit: s });
  deck.push({ id: id++, rank: 0, suit: 0, maid: true });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands: Card[][] = [[], [], [], []];
  deck.forEach((c, i) => hands[i % 4].push(c));
  let discarded = 0;
  const cleaned = hands.map((h) => { const d = discardPairs(h); discarded += d.pairs * 2; return d.hand; });
  return { hands: cleaned, turn: 0, phase: 'play', draws: 0, discarded, winner: '',
    msg: 'Pairs discarded! Click a card from Mika (on your left) to draw.' };
}
export default function OldMaid() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('old-maid');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const nextActive = (from: number, hands: Card[][]) => {
    let n = from;
    do { n = (n + 1) % 4; } while (hands[n].length === 0 && hands.some((h) => h.length > 0));
    return n;
  };
  const checkEnd = (cur: S): boolean => {
    const total = cur.hands.reduce((a, h) => a + h.length, 0);
    if (total <= 1) {
      const loser = cur.hands.findIndex((h) => h.length === 1);
      cur.phase = 'over';
      cur.winner = loser === 0 ? 'CPU' : 'You';
      cur.msg = loser === 0 ? '😱 You are left holding the Old Maid!' : `🎉 ${NAMES[loser]} holds the Old Maid — you escape!`;
      submit(loser === 0 ? 50 : 500 + Math.max(0, 200 - cur.draws * 5));
      (loser === 0 ? sfx.over : sfx.win)();
      return true;
    }
    return false;
  };
  const doDraw = (drawer: number, from: number, idx: number) => {
    const cur = sRef.current;
    if (cur.hands[from].length === 0) return;
    const [card] = cur.hands[from].splice(Math.min(idx, cur.hands[from].length - 1), 1);
    cur.hands[drawer].push(card);
    const d = discardPairs(cur.hands[drawer]);
    cur.hands[drawer] = d.hand; cur.discarded += d.pairs * 2; cur.draws++;
    cur.msg = drawer === 0
      ? (card.maid ? '😬 You drew the OLD MAID! Hope someone takes her…' : d.pairs ? `You drew ${RANKS[card.rank]}${SUITS[card.suit]} — pair discarded!` : `You drew ${RANKS[card.rank]}${SUITS[card.suit]}.`)
      : `${NAMES[drawer]} drew from ${NAMES[from]}${d.pairs ? ' and discarded a pair' : ''}.`;
    if (checkEnd(cur)) { sync(); return; }
    cur.turn = nextActive(drawer, cur.hands);
    if (cur.turn === 0) cur.msg += ' Your turn — draw from the next player with cards.';
    sfx.click(); sync();
  };
  // CPU turns
  useEffect(() => {
    if (s.phase !== 'play' || s.turn === 0) return;
    const t = setTimeout(() => {
      const cur = sRef.current;
      if (cur.phase !== 'play' || cur.turn === 0) return;
      const from = nextActive(cur.turn, cur.hands.map((h, i) => (i === cur.turn ? [] : h)));
      // draw from next player who has cards (left-hand convention simplified)
      let target = (cur.turn + 1) % 4;
      while (cur.hands[target].length === 0) target = (target + 1) % 4;
      void from;
      doDraw(cur.turn, target, Math.floor(Math.random() * cur.hands[target].length));
    }, 750);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });
  const drawFrom = (() => { let t = 1; while (s.hands[t].length === 0 && t < 4) t++; return t % 4; })();
  const start = () => { sRef.current = fresh(); sync(); };
  return (
    <div data-testid="old-maid-board" data-phase={s.phase} data-turn={s.turn} data-draws={s.draws} data-your-cards={s.hands[0].length} data-total={s.hands.reduce((a, h) => a + h.length, 0)}>
      <Hud items={[['Your cards', s.hands[0].length], ['Draws', s.draws], ['Discarded', s.discarded], ['Best', best]]}>
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-pink-50 px-4 py-2 text-sm font-medium dark:bg-pink-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {[1, 2, 3].map((p) => (
          <div key={p} className={`rounded-2xl border p-3 ${s.turn === p ? 'border-pink-500 bg-pink-50 dark:bg-pink-950/30' : 'border-neutral-200 dark:border-neutral-800'}`}>
            <p className="mb-2 text-sm font-bold">{['🤖', '🦊', '🐰'][p - 1]} {NAMES[p]} · {s.hands[p].length} cards {s.hands[p].length === 0 && '✅ out'}</p>
            <div className="flex flex-wrap gap-1">
              {s.hands[p].map((c, i) => (
                <button key={c.id} type="button" aria-label={`Draw card ${i + 1} from ${NAMES[p]}`}
                  disabled={s.phase !== 'play' || s.turn !== 0 || p !== drawFrom}
                  onClick={() => doDraw(0, p, i)}
                  className="grid h-14 w-10 place-items-center rounded-lg bg-gradient-to-br from-pink-600 to-violet-700 text-lg text-white shadow disabled:opacity-60 enabled:hover:-translate-y-1 enabled:cursor-pointer">
                  🂠
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={`mt-3 rounded-2xl border p-3 ${s.turn === 0 && s.phase === 'play' ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30' : 'border-neutral-200 dark:border-neutral-800'}`}>
        <p className="mb-2 text-sm font-bold">🧑 Your hand · {s.hands[0].length} cards {s.turn === 0 && s.phase === 'play' && `— draw from ${NAMES[drawFrom]} above!`}</p>
        <div className="flex flex-wrap gap-1.5">
          {s.hands[0].map((c) => (
            <span key={c.id} className={`grid h-16 w-11 place-items-center rounded-lg border text-center shadow-sm ${c.maid ? 'border-pink-500 bg-pink-100 dark:bg-pink-900' : 'bg-white dark:bg-neutral-800'} ${!c.maid && (c.suit === 1 || c.suit === 2) ? 'text-red-600' : ''}`}>
              {c.maid ? <span className="text-2xl" aria-label="Old Maid">👵</span> : <span className="font-bold leading-tight">{RANKS[c.rank]}<br />{SUITS[c.suit]}</span>}
            </span>
          ))}
          {s.hands[0].length === 0 && <span className="text-sm opacity-70">✅ You are out — safe!</span>}
        </div>
      </div>
      {s.phase === 'over' && <button type="button" className="btn-primary mt-3" onClick={start}><Play size={15} /> Play again</button>}
    </div>
  );
}
