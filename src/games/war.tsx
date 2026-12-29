import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Swords } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// War: split deck, flip battles, ties declare WAR (3 face-down + flip).
// Winner captures the whole pot (shuffled in). Capture all 52 to win.
type Card = { rank: number; suit: number };
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
interface S { you: Card[]; cpu: Card[]; pot: Card[]; phase: 'play' | 'paused' | 'over'; msg: string; battles: number; wars: number; lastY: Card | null; lastC: Card | null; }
function fresh(): S {
  const deck: Card[] = [];
  for (let r = 2; r <= 14; r++) for (let su = 0; su < 4; su++) deck.push({ rank: r, suit: su });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return { you: deck.slice(0, 26), cpu: deck.slice(26), pot: [], phase: 'play', battles: 0, wars: 0, lastY: null, lastC: null,
    msg: '⚔️ Press Battle to flip your top card. Higher card captures both!' };
}
const shuffle = (a: Card[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export default function War() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('war');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const endCheck = (cur: S): boolean => {
    if (cur.you.length === 0 || cur.cpu.length === 0) {
      cur.phase = 'over';
      const won = cur.cpu.length === 0;
      cur.msg = won ? `🏆 Total victory in ${cur.battles} battles (${cur.wars} wars)! All 52 cards are yours.` : `💀 Defeat after ${cur.battles} battles. The CPU captured your whole deck.`;
      submit(cur.you.length * 20 + (won ? 1000 : 0) + cur.wars * 25);
      (won ? sfx.win : sfx.over)();
      return true;
    }
    return false;
  };
  const battle = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    if (endCheck(cur)) { sync(); return; }
    cur.battles++;
    const y = cur.you.shift()!, c = cur.cpu.shift()!;
    cur.lastY = y; cur.lastC = c;
    cur.pot.push(y, c);
    if (y.rank === c.rank) {
      cur.wars++;
      // WAR: up to 3 face-down each (keep 1 to flip if possible)
      const yd = Math.min(3, Math.max(0, cur.you.length - 1));
      const cd = Math.min(3, Math.max(0, cur.cpu.length - 1));
      for (let i = 0; i < yd; i++) cur.pot.push(cur.you.shift()!);
      for (let i = 0; i < cd; i++) cur.pot.push(cur.cpu.shift()!);
      cur.msg = `🔥 WAR! Both flipped ${RANKS[y.rank]}s — ${yd + cd} cards face-down, pot is ${cur.pot.length}! Battle again!`;
      sfx.hit();
      if (cur.you.length === 0 || cur.cpu.length === 0) {
        // someone cannot flip: they lose the pot and the game
        if (cur.you.length === 0 && cur.cpu.length > 0) { cur.cpu.push(...shuffle(cur.pot)); }
        else if (cur.cpu.length === 0 && cur.you.length > 0) { cur.you.push(...shuffle(cur.pot)); }
        cur.pot = [];
        endCheck(cur);
      }
      sync(); return;
    }
    const youWin = y.rank > c.rank;
    const potSize = cur.pot.length;
    if (youWin) cur.you.push(...shuffle(cur.pot)); else cur.cpu.push(...shuffle(cur.pot));
    cur.pot = [];
    cur.msg = youWin
      ? `✅ Your ${RANKS[y.rank]}${SUITS[y.suit]} beats ${RANKS[c.rank]}${SUITS[c.suit]} — you capture ${potSize} cards!`
      : `❌ CPU's ${RANKS[c.rank]}${SUITS[c.suit]} beats your ${RANKS[y.rank]}${SUITS[y.suit]} — CPU captures ${potSize}.`;
    (youWin ? sfx.score : sfx.click)();
    endCheck(cur);
    sync();
  };
  const restart = () => { sRef.current = fresh(); sync(); };
  const CardView = ({ card, label }: { card: Card | null; label: string }) => (
    <div className="flex flex-col items-center gap-1">
      <div className={`grid h-28 w-20 place-items-center rounded-xl text-3xl font-black shadow-lg ${card ? `bg-white ${card.suit % 2 ? 'text-red-600' : 'text-neutral-900'}` : 'bg-gradient-to-br from-red-700 to-rose-900 text-white/70'}`}>
        {card ? <span>{RANKS[card.rank]}<br /><span className="text-2xl">{SUITS[card.suit]}</span></span> : '🂠'}
      </div>
      <span className="text-xs font-semibold opacity-70">{label}</span>
    </div>
  );
  return (
    <div data-testid="war-board" data-phase={s.phase} data-battles={s.battles} data-wars={s.wars} data-you={s.you.length} data-cpu={s.cpu.length} data-pot={s.pot.length}>
      <Hud items={[['🃏 Your cards', s.you.length], ['🤖 CPU cards', s.cpu.length], ['⚔️ Battles', s.battles], ['🔥 Wars', s.wars], ['Best', best]]}>
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium dark:bg-red-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <div className="rounded-2xl bg-gradient-to-br from-emerald-800 to-green-950 p-4">
        <div className="mb-3">
          <div className="mb-1 flex justify-between text-xs font-bold text-white"><span>You {s.you.length}</span><span>Pot {s.pot.length}</span><span>CPU {s.cpu.length}</span></div>
          <div className="flex h-3 overflow-hidden rounded-full bg-white/20">
            <div className="bg-sky-400 transition-all" style={{ width: `${(s.you.length / 52) * 100}%` }} />
            <div className="bg-yellow-400 transition-all" style={{ width: `${(s.pot.length / 52) * 100}%` }} />
            <div className="bg-red-400 transition-all" style={{ width: `${(s.cpu.length / 52) * 100}%` }} />
          </div>
        </div>
        <div className="flex items-start justify-center gap-6 sm:gap-12">
          <CardView card={s.lastY} label={`You · ${s.you.length} left`} />
          <div className="pt-10 text-3xl">{s.pot.length ? '🔥' : '⚔️'}</div>
          <CardView card={s.lastC} label={`CPU · ${s.cpu.length} left`} />
        </div>
        <div className="mt-4 text-center">
          {s.phase !== 'over'
            ? <button type="button" className="btn-primary text-base" disabled={s.phase !== 'play'} onClick={battle}><Swords size={17} /> {s.pot.length ? 'Flip for the WAR pot!' : 'Battle!'}</button>
            : <button type="button" className="btn-primary text-base" onClick={restart}><Play size={17} /> Play again</button>}
        </div>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Aces high · ties declare WAR: 3 cards face-down, then flip for the whole pot · capture all 52 to win.</p>
    </div>
  );
}
