import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Zap } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Snap: you and the CPU flip cards onto one pile in turns. When the top
// two cards match in rank, shout SNAP first to win the pile — but a
// false snap costs you 3 cards. Win every card to take the match.
type Card = { rank: number; suit: number };
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const shuffle = (a: Card[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
interface S { you: Card[]; cpu: Card[]; pile: Card[]; turn: 0 | 1; phase: 'play' | 'paused' | 'over';
  flips: number; snaps: number; cpuSnaps: number; falseSnaps: number; level: number; msg: string; snapAt: number; }
function fresh(level: number): S {
  const deck: Card[] = [];
  for (let r = 2; r <= 14; r++) for (let su = 0; su < 4; su++) deck.push({ rank: r, suit: su });
  shuffle(deck);
  return { you: deck.slice(0, 26), cpu: deck.slice(26), pile: [], turn: 0, phase: 'play',
    flips: 0, snaps: 0, cpuSnaps: 0, falseSnaps: 0, level, snapAt: 0,
    msg: '👏 Flip cards onto the pile. Top two match? Hit SNAP before the CPU!' };
}
const isMatch = (s: S) => s.pile.length >= 2 && s.pile[s.pile.length - 1].rank === s.pile[s.pile.length - 2].rank;
export default function Snap() {
  const sRef = useRef<S>(fresh(2));
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('snap');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const endCheck = (cur: S): boolean => {
    if (cur.you.length > 0 && cur.cpu.length > 0) return false;
    if (isMatch(cur)) return false; // snap can still save the empty player
    cur.phase = 'over';
    const won = cur.cpu.length === 0;
    // remaining pile goes to the winner for the final count
    if (won) cur.you.push(...cur.pile); else cur.cpu.push(...cur.pile);
    cur.pile = [];
    cur.msg = won ? `🏆 SNAP champion! All 52 cards after ${cur.flips} flips (${cur.snaps} snaps).`
      : `💀 Out of cards after ${cur.flips} flips. CPU snapped ${cur.cpuSnaps} piles. Rematch?`;
    submit(cur.snaps * 100 + cur.you.length * 10 + (won ? 1000 : 0) - cur.falseSnaps * 50);
    (won ? sfx.win : sfx.over)();
    return true;
  };
  const flip = (who: 0 | 1) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.turn !== who) return;
    const deck = who === 0 ? cur.you : cur.cpu;
    if (!deck.length) { endCheck(cur); sync(); return; }
    cur.pile.push(deck.shift()!);
    cur.flips++;
    cur.turn = who === 0 ? 1 : 0;
    if (isMatch(cur)) {
      cur.snapAt = performance.now();
      cur.msg = `🔥 SNAP! Two ${RANKS[cur.pile[cur.pile.length - 1].rank]}s on top — pile of ${cur.pile.length}!`;
      sfx.hit();
    } else {
      cur.msg = who === 0 ? 'CPU flips next…' : 'Your flip — watch for a match!';
      sfx.click();
    }
    endCheck(cur);
    sync();
  };
  const takePile = (who: 0 | 1) => {
    const cur = sRef.current;
    const won = shuffle([...cur.pile]);
    (who === 0 ? cur.you : cur.cpu).push(...won);
    cur.pile = [];
    cur.turn = who;
    cur.snapAt = 0;
  };
  const snap = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    if (isMatch(cur)) {
      const n = cur.pile.length;
      const ms = Math.round(performance.now() - cur.snapAt);
      cur.snaps++;
      takePile(0);
      cur.msg = `👏 SNAP! You grabbed ${n} cards in ${ms}ms. Your flip!`;
      sfx.score();
    } else {
      cur.falseSnaps++;
      const fine = cur.you.splice(0, Math.min(3, cur.you.length));
      cur.cpu.push(...fine);
      cur.msg = `😬 False snap! No match — ${fine.length} cards fined to the CPU.`;
      sfx.hit();
    }
    endCheck(cur);
    sync();
  };
  // CPU flips on its turn; CPU snaps after a reaction delay on a match.
  useEffect(() => {
    if (s.phase !== 'play') return;
    let t: ReturnType<typeof setTimeout> | undefined;
    if (isMatch(s)) {
      const delay = s.level === 1 ? 1500 : s.level === 2 ? 1050 : 720;
      t = setTimeout(() => {
        const cur = sRef.current;
        if (cur.phase !== 'play' || !isMatch(cur)) return;
        const n = cur.pile.length;
        cur.cpuSnaps++;
        takePile(1);
        cur.msg = `🤖 CPU snapped the pile of ${n}! Be faster. CPU flips.`;
        sfx.hit();
        endCheck(cur);
        sync();
      }, delay);
    } else if (s.turn === 1) {
      t = setTimeout(() => flip(1), 650);
    }
    return () => { if (t) clearTimeout(t); };
  });
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === ' ') { e.preventDefault(); snap(); }
      if (e.key === 'Enter' || e.key === 'f' || e.key === 'F') flip(0);
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  const restart = (level = s.level) => { sRef.current = fresh(level); sync(); };
  const top = s.pile[s.pile.length - 1];
  const under = s.pile[s.pile.length - 2];
  const match = isMatch(s);
  const CardView = ({ card, label, glow }: { card?: Card; label: string; glow?: boolean }) => (
    <div className="flex flex-col items-center gap-1">
      <div className={`grid h-28 w-20 place-items-center rounded-xl text-3xl font-black shadow-lg transition-transform ${glow ? 'scale-110 ring-4 ring-yellow-400' : ''} ${card ? `bg-white ${card.suit % 2 ? 'text-red-600' : 'text-neutral-900'}` : 'bg-gradient-to-br from-violet-700 to-purple-950 text-white/60'}`}>
        {card ? <span>{RANKS[card.rank]}<br /><span className="text-2xl">{SUITS[card.suit]}</span></span> : '🂠'}
      </div>
      <span className="text-xs font-semibold text-white/90">{label}</span>
    </div>
  );
  return (
    <div data-testid="snap-board" data-phase={s.phase} data-flips={s.flips} data-snaps={s.snaps} data-cpu-snaps={s.cpuSnaps}
      data-you={s.you.length} data-cpu={s.cpu.length} data-pile={s.pile.length} data-match={match ? 1 : 0} data-turn={s.turn}>
      <Hud items={[['🃏 Your cards', s.you.length], ['🤖 CPU cards', s.cpu.length], ['👏 Snaps', `${s.snaps}–${s.cpuSnaps}`], ['Flips', s.flips], ['Best', best]]}>
        {(['Easy', 'Medium', 'Hard'] as const).map((n, i) => (
          <button key={n} type="button" className={s.level === i + 1 ? 'btn-primary' : 'btn-secondary'} onClick={() => restart(i + 1)}>{n}</button>
        ))}
        <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>
          {s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="btn-secondary" onClick={() => restart()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className={`mb-3 min-h-10 rounded-xl px-4 py-2 text-sm font-medium ${match ? 'bg-yellow-100 dark:bg-yellow-950/60' : 'bg-violet-50 dark:bg-violet-950/40'}`} aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <div className="rounded-2xl bg-gradient-to-br from-violet-800 to-purple-950 p-4">
        <div className="mb-3 flex h-3 overflow-hidden rounded-full bg-white/20">
          <div className="bg-sky-400 transition-all" style={{ width: `${(s.you.length / 52) * 100}%` }} />
          <div className="bg-yellow-400 transition-all" style={{ width: `${(s.pile.length / 52) * 100}%` }} />
          <div className="bg-red-400 transition-all" style={{ width: `${(s.cpu.length / 52) * 100}%` }} />
        </div>
        <div className="flex items-start justify-center gap-5 sm:gap-10">
          <CardView card={under} label={under ? 'Underneath' : 'Pile'} glow={match} />
          <div className="pt-10 text-3xl">{match ? '🔥' : '👏'}</div>
          <CardView card={top} label={`Top · pile ${s.pile.length}`} glow={match} />
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          {s.phase === 'over'
            ? <button type="button" className="btn-primary text-base" onClick={() => restart()}><Play size={17} /> Play again</button>
            : <>
              <button type="button" className="btn-secondary text-base" disabled={s.phase !== 'play' || s.turn !== 0 || match} onClick={() => flip(0)}>🂠 Flip card</button>
              <button type="button" className={`text-base ${match ? 'btn-primary animate-pulse' : 'btn-secondary'}`} disabled={s.phase !== 'play'} onClick={snap}><Zap size={17} /> SNAP!</button>
            </>}
        </div>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Flip in turns (Enter/F) · top two ranks match → SNAP (Space) first to win the pile · false snap = 3-card fine · win all 52!</p>
    </div>
  );
}
