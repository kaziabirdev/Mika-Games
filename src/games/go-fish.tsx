import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Go Fish vs three CPUs: ask a rival for a rank you hold; a catch (or a
// lucky draw / completed book) earns another ask. Four of a rank = book.
type Card = { id: number; rank: number; suit: number };
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const NAMES = ['You', 'Mika', 'Rafi', 'Tania'];
interface S { hands: Card[][]; pond: Card[]; books: number[][]; turn: number; phase: 'play' | 'paused' | 'over'; msg: string; asks: number; }
function layBooks(s: S, p: number): number {
  let made = 0;
  for (let r = 1; r <= 13; r++) {
    const cs = s.hands[p].filter((c) => c.rank === r);
    if (cs.length === 4) { s.hands[p] = s.hands[p].filter((c) => c.rank !== r); s.books[p].push(r); made++; }
  }
  return made;
}
function fresh(): S {
  const deck: Card[] = []; let id = 0;
  for (let r = 1; r <= 13; r++) for (let su = 0; su < 4; su++) deck.push({ id: id++, rank: r, suit: su });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const s: S = { hands: [[], [], [], []], pond: [], books: [[], [], [], []], turn: 0, phase: 'play', asks: 0,
    msg: 'Tap one of your cards to choose a rank, then tap a rival to ask!' };
  for (let k = 0; k < 5; k++) for (let p = 0; p < 4; p++) s.hands[p].push(deck.pop()!);
  s.pond = deck;
  for (let p = 0; p < 4; p++) layBooks(s, p);
  s.hands[0].sort((a, b) => a.rank - b.rank);
  return s;
}
export default function GoFish() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const [selRank, setSelRank] = useState(0);
  const { best, submit } = useHighScore('go-fish');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const totalBooks = () => sRef.current.books.reduce((a, b) => a + b.length, 0);
  const refill = (cur: S, p: number) => { while (cur.hands[p].length === 0 && cur.pond.length) cur.hands[p].push(cur.pond.pop()!); };
  const checkEnd = (cur: S): boolean => {
    if (totalBooks() >= 13 || (cur.pond.length === 0 && cur.hands.every((h) => h.length === 0))) {
      cur.phase = 'over';
      const mine = cur.books[0].length;
      const top = Math.max(...cur.books.map((b) => b.length));
      cur.msg = mine === top ? `🏆 You win with ${mine} books!` : `Game over — you made ${mine} books, best rival ${top}.`;
      submit(mine * 200 + (mine === top ? 500 : 0));
      (mine === top ? sfx.win : sfx.over)();
      return true;
    }
    return false;
  };
  const ask = (asker: number, target: number, rank: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || !cur.hands[asker].some((c) => c.rank === rank) || target === asker) return;
    cur.asks++;
    const caught = cur.hands[target].filter((c) => c.rank === rank);
    let again = false;
    if (caught.length) {
      cur.hands[target] = cur.hands[target].filter((c) => c.rank !== rank);
      cur.hands[asker].push(...caught);
      cur.msg = `${NAMES[asker]} asked ${NAMES[target]} for ${RANKS[rank]}s — got ${caught.length}! Ask again.`;
      again = true; sfx.score();
    } else {
      cur.msg = `${NAMES[target]}: "Go Fish!" ${NAMES[asker]} draws from the pond.`;
      if (cur.pond.length) {
        const drawn = cur.pond.pop()!;
        cur.hands[asker].push(drawn);
        if (drawn.rank === rank) { cur.msg += ` Lucky — drew a ${RANKS[rank]}! Ask again.`; again = true; }
      }
      sfx.click();
    }
    const made = layBooks(cur, asker);
    if (made) { cur.msg += ` 📚 ${NAMES[asker]} completed a book of ${RANKS[cur.books[asker][cur.books[asker].length - 1]]}s!`; again = true; sfx.win(); }
    refill(cur, asker); refill(cur, target);
    cur.hands[0].sort((a, b) => a.rank - b.rank);
    if (checkEnd(cur)) { sync(); return; }
    if (!again || cur.hands[asker].length === 0) {
      let n = asker;
      do { n = (n + 1) % 4; refill(cur, n); } while (cur.hands[n].length === 0 && cur.pond.length > 0);
      cur.turn = n;
      if (n === 0) cur.msg += ' Your turn!';
    } else cur.turn = asker;
    if (cur.turn === 0 && !sRef.current.hands[0].some((c) => c.rank === selRank)) setSelRank(cur.hands[0][0]?.rank || 0);
    sync();
  };
  useEffect(() => {
    if (s.phase !== 'play' || s.turn === 0) return;
    const t = setTimeout(() => {
      const cur = sRef.current;
      if (cur.phase !== 'play' || cur.turn === 0) return;
      refill(cur, cur.turn);
      if (!cur.hands[cur.turn].length) { cur.turn = (cur.turn + 1) % 4; sync(); return; }
      // CPU: ask for its most-held rank from the richest rival
      const counts = new Map<number, number>();
      cur.hands[cur.turn].forEach((c) => counts.set(c.rank, (counts.get(c.rank) || 0) + 1));
      const rank = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const targets = [0, 1, 2, 3].filter((p) => p !== cur.turn && cur.hands[p].length > 0)
        .sort((a, b) => cur.hands[b].length - cur.hands[a].length);
      if (targets.length) ask(cur.turn, targets[Math.floor(Math.random() * Math.min(2, targets.length))], rank);
    }, 750);
    return () => clearTimeout(t);
  }, [s.turn, s.phase, s.asks]); // eslint-disable-line
  const restart = () => { sRef.current = fresh(); setSelRank(sRef.current.hands[0][0]?.rank || 0); sync(); };
  useEffect(() => { if (!selRank) setSelRank(s.hands[0][0]?.rank || 0); }, []); // eslint-disable-line
  const myTurn = s.phase === 'play' && s.turn === 0;
  return (
    <div data-testid="go-fish-board" data-phase={s.phase} data-turn={s.turn} data-asks={s.asks} data-books={s.books[0].length} data-pond={s.pond.length}>
      <Hud items={[['📚 Your books', s.books[0].length], ['Pond', s.pond.length], ['Asks', s.asks], ['Best', best]]}>
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={restart}><Play size={15} /> Fish again</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((p) => (
          <button key={p} type="button" disabled={!myTurn || s.hands[p].length === 0}
            onClick={() => selRank && ask(0, p, selRank)}
            className={`rounded-2xl border p-3 text-left shadow-sm transition ${s.turn === p ? 'border-sky-500 bg-sky-100 dark:bg-sky-900/50' : 'border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900'} ${myTurn ? 'hover:-translate-y-0.5' : 'opacity-80'}`}>
            <div className="font-bold">{NAMES[p]} {s.turn === p ? '🎣' : ''}</div>
            <div className="text-2xl tracking-tighter">{'🎴'.repeat(Math.min(10, s.hands[p].length)) || '—'}</div>
            <div className="text-xs opacity-70">{s.hands[p].length} cards · 📚 {s.books[p].length} {s.books[p].map((r) => RANKS[r]).join(' ')}</div>
            {myTurn && <div className="mt-1 text-xs font-semibold text-sky-700 dark:text-sky-300">Ask for {RANKS[selRank]}s →</div>}
          </button>
        ))}
      </div>
      <div className="mt-4 rounded-2xl bg-gradient-to-br from-sky-600 to-blue-900 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold text-white">
          <span>Your hand — tap a rank to ask for it</span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">📚 Books: {s.books[0].map((r) => RANKS[r]).join(' ') || 'none yet'}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {s.hands[0].map((c) => (
            <button key={c.id} type="button" onClick={() => setSelRank(c.rank)} aria-label={`Ask for ${RANKS[c.rank]}`}
              className={`h-16 w-11 rounded-lg bg-white text-base font-bold shadow transition ${c.suit % 2 ? 'text-red-600' : 'text-neutral-900'} ${selRank === c.rank ? '-translate-y-2 ring-4 ring-yellow-400' : ''}`}>
              {RANKS[c.rank]}<br />{SUITS[c.suit]}
            </button>
          ))}
          {s.hands[0].length === 0 && <span className="text-white">No cards — drawing from the pond…</span>}
        </div>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Catch cards or complete a book to ask again · "Go Fish" draws from the pond · most books wins.</p>
    </div>
  );
}
