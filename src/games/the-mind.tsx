import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// The Mind (streamlined): you and 3 CPU teammates must play all cards
// 1–100 onto one pile in ascending order — with NO talking. Timing is
// the only signal: teammates play after a delay that grows with how far
// their lowest card sits above the pile, so a long silence means "my
// cards are high". Playing out of order costs a life and discards every
// lower card. A throwing star makes everyone discard their lowest card.
// Level N deals N cards to each player; clear level 12 to win.
const NAMES = ['You', 'Mina 🤖', 'Rafi 🤖', 'Sana 🤖'];
const REWARD: Record<number, 'life' | 'star'> = { 2: 'star', 3: 'life', 5: 'star', 6: 'life', 8: 'star', 9: 'life' };
interface S {
  phase: 'ready' | 'play' | 'paused' | 'clear' | 'over' | 'win'; prev: string;
  level: number; lives: number; stars: number; score: number;
  hands: number[][]; pile: number[]; timers: number[]; mistakes: number;
  lastBy: string; msg: string;
}
function deal(level: number): number[][] {
  const deck = Array.from({ length: 100 }, (_, i) => i + 1);
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  return [0, 1, 2, 3].map((p) => deck.slice(p * level, (p + 1) * level).sort((a, b) => a - b));
}
// A teammate's hesitation: near cards come quickly, far cards wait —
// exactly the silent timing language of the real game.
const hesitate = (lowest: number, top: number) =>
  Math.min(9, 0.9 + Math.max(0, lowest - top) * 0.16 + Math.random() * 1.4);
const fresh = (): S => ({
  phase: 'ready', prev: '', level: 1, lives: 3, stars: 1, score: 0,
  hands: deal(1), pile: [], timers: [0, 3, 4, 5], mistakes: 0, lastBy: '',
  msg: '🧠 One mind, four players, no talking! Play your cards in ascending order. Teammates play after a hesitation — the longer the silence, the higher their cards. Feel the timing!',
});

export default function TheMind() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('the-mind'); const s = ref.current;
  const top = s.pile.length ? s.pile[s.pile.length - 1] : 0;

  const resetTimers = (cur: S) => {
    const t = cur.pile.length ? cur.pile[cur.pile.length - 1] : 0;
    cur.timers = cur.hands.map((h, i) => (i === 0 || !h.length ? 0 : hesitate(h[0], t)));
  };
  const startLevel = (cur: S) => {
    cur.hands = deal(cur.level); cur.pile = []; cur.phase = 'play'; resetTimers(cur);
  };
  const start = () => { const cur = fresh(); startLevel(cur); cur.msg = 'Level 1 — one card each. Who holds the lowest? Trust the silence… then play!'; ref.current = cur; sync(); };

  const checkEnd = (cur: S): boolean => {
    if (cur.hands.some((h) => h.length)) return false;
    cur.score += 100 * cur.level;
    if (cur.level >= 12) {
      cur.phase = 'win'; submit(cur.score); sfx.win();
      cur.msg = `🏆 LEVEL 12 CLEARED — you are truly one mind! Final score ${cur.score}.`;
      return true;
    }
    const reward = REWARD[cur.level];
    if (reward === 'life') { cur.lives++; } else if (reward === 'star') { cur.stars++; }
    cur.phase = 'clear'; submit(cur.score); sfx.win();
    cur.msg = `✨ Level ${cur.level} cleared in perfect sync! +${100 * cur.level} pts${reward === 'life' ? ' and +1 life ❤️' : reward === 'star' ? ' and +1 throwing star ⭐' : ''}. Next: ${cur.level + 1} cards each.`;
    return true;
  };

  const playCard = (cur: S, who: number, card: number) => {
    if (cur.phase !== 'play') return;
    cur.hands[who] = cur.hands[who].filter((c) => c !== card);
    const lower: { who: number; card: number }[] = [];
    cur.hands.forEach((h, i) => h.forEach((c) => { if (c < card) lower.push({ who: i, card: c }); }));
    cur.pile.push(card); cur.lastBy = NAMES[who];
    if (lower.length) {
      // Mistake: lose a life, every lower card is discarded.
      cur.lives--; cur.mistakes++;
      lower.forEach(({ who: w, card: c }) => { cur.hands[w] = cur.hands[w].filter((x) => x !== c); });
      sfx.hit();
      const detail = lower.map(({ who: w, card: c }) => `${NAMES[w]} had ${c}`).join(', ');
      if (cur.lives <= 0) {
        cur.phase = 'over'; submit(cur.score); sfx.over();
        cur.msg = `💔 ${NAMES[who]} played ${card} too soon — ${detail}. No lives left at level ${cur.level}. Score ${cur.score}.`;
        sync(); return;
      }
      cur.msg = `💥 Too soon! ${NAMES[who]} played ${card}, but ${detail}. Lower cards discarded, −1 life (${cur.lives} left). Resync…`;
    } else {
      cur.score += 10 + cur.level;
      sfx.score();
      cur.msg = `✅ ${NAMES[who]} played ${card} — correct! ${cur.hands.reduce((a, h) => a + h.length, 0)} cards remain.`;
    }
    if (!checkEnd(cur)) resetTimers(cur);
    sync();
  };

  const throwStar = () => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.stars <= 0) return;
    cur.stars--;
    const tossed: string[] = [];
    cur.hands = cur.hands.map((h, i) => {
      if (!h.length) return h;
      tossed.push(`${NAMES[i]} ${h[0]}`); return h.slice(1);
    });
    sfx.win();
    cur.msg = `⭐ Throwing star! Everyone discards their lowest: ${tossed.join(' · ')}.`;
    if (!checkEnd(cur)) resetTimers(cur);
    sync();
  };

  // CPU teammates tick down their hesitation, then play their lowest.
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    let acted = false;
    for (let i = 1; i < 4; i++) {
      if (!cur.hands[i].length) continue;
      cur.timers[i] -= dt;
      if (cur.timers[i] <= 0) { playCard(cur, i, cur.hands[i][0]); acted = true; break; }
    }
    if (!acted) sync(); // keep the "thinking" pulse alive
  });

  useKeys((e) => {
    const cur = ref.current;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (cur.phase === 'ready' || cur.phase === 'over' || cur.phase === 'win') start();
      else if (cur.phase === 'clear') { cur.level++; startLevel(cur); cur.msg = `Level ${cur.level} — ${cur.level} cards each. Breathe together…`; sync(); }
      else if (cur.phase === 'play' && cur.hands[0].length) playCard(cur, 0, cur.hands[0][0]);
    } else if (e.key.toLowerCase() === 's') throwStar();
    else if (e.key.toLowerCase() === 'p') togglePause();
  }, []); // eslint-disable-line
  const togglePause = () => {
    const cur = ref.current;
    if (cur.phase === 'play') { cur.prev = cur.phase; cur.phase = 'paused'; }
    else if (cur.phase === 'paused') cur.phase = 'play';
    sync();
  };
  const nextLevel = () => {
    const cur = ref.current; cur.level++; startLevel(cur);
    cur.msg = `Level ${cur.level} — ${cur.level} cards each. Breathe together…`; sync();
  };

  return (
    <div data-testid="the-mind-board" data-phase={s.phase} data-score={s.score} data-level={s.level}
      data-lives={s.lives} data-stars={s.stars} data-top={top}
      data-remaining={s.hands.reduce((a, h) => a + h.length, 0)} data-mistakes={s.mistakes}>
      <Hud items={[['Score', s.score], ['Level', `${s.level}/12`], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '0'], ['Stars', s.stars], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary !px-3 !py-1.5" onClick={togglePause}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={togglePause}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused — hold that thought.' : s.msg}
      </p>

      {/* Teammates: card backs only — their timing is the tell */}
      <div className="mb-3 grid grid-cols-3 gap-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl border border-indigo-200 bg-indigo-50/60 px-2 py-2 text-center dark:border-indigo-900 dark:bg-indigo-950/30">
            <div className="text-xs font-bold sm:text-sm">{NAMES[i]}</div>
            <div className="mt-1 flex flex-wrap justify-center gap-1" aria-label={`${NAMES[i]} holds ${s.hands[i].length} cards`}>
              {s.hands[i].length
                ? s.hands[i].map((c) => <span key={c} className="grid h-9 w-7 place-items-center rounded-md bg-gradient-to-br from-indigo-500 to-violet-700 text-xs shadow">🧠</span>)
                : <span className="text-xs opacity-60">all played ✓</span>}
            </div>
            {s.phase === 'play' && s.hands[i].length > 0 && (
              <div className="mx-auto mt-2 h-1.5 w-full max-w-24 overflow-hidden rounded-full bg-indigo-200 dark:bg-indigo-900">
                <div className="h-full bg-indigo-500 transition-[width] duration-100" style={{ width: `${Math.max(4, Math.min(100, (1 - s.timers[i] / 9) * 100))}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* The pile */}
      <div className="mb-3 flex items-center justify-center gap-3">
        <div className="grid h-28 w-20 place-items-center rounded-2xl border-4 border-indigo-400 bg-white shadow-lg dark:bg-neutral-900" aria-label={`Pile top card ${top || 'none'}`}>
          {top ? <span className="text-4xl font-black text-indigo-600 dark:text-indigo-300">{top}</span> : <span className="px-1 text-center text-xs opacity-60">pile<br />1 → 100</span>}
        </div>
        <div className="text-sm">
          <div>Played: <b>{s.pile.length}</b> / {s.level * 4}</div>
          <div>Remaining: <b>{s.hands.reduce((a, h) => a + h.length, 0)}</b></div>
          {s.lastBy && <div className="opacity-70">Last: {s.lastBy}</div>}
          {s.pile.length > 1 && <div className="max-w-40 truncate text-xs opacity-50">{s.pile.join(' → ')}</div>}
        </div>
      </div>

      {/* Your hand */}
      <div className="rounded-2xl border border-neutral-200 px-2 py-3 dark:border-neutral-800">
        <div className="mb-2 text-center text-sm font-bold">Your cards — tap to play (lowest first!)</div>
        <div className="flex flex-wrap justify-center gap-2">
          {s.hands[0].map((c) => (
            <button key={c} type="button" disabled={s.phase !== 'play'}
              onClick={() => playCard(ref.current, 0, c)}
              aria-label={`Play card ${c}`}
              className={`grid h-24 w-16 place-items-center rounded-2xl border-2 text-3xl font-black shadow transition hover:-translate-y-1 disabled:opacity-50 ${c === s.hands[0][0] ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'}`}>
              {c}
            </button>
          ))}
          {!s.hands[0].length && <span className="py-6 text-sm opacity-60">Your hand is empty — watch your teammates finish ✓</span>}
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {s.phase === 'ready' && <button type="button" className="btn-primary !px-6 !py-3" onClick={start}>🧠 Begin level 1</button>}
          {s.phase === 'clear' && <button type="button" className="btn-primary !px-6 !py-3" onClick={nextLevel}>Next level {s.level + 1} ▶</button>}
          {(s.phase === 'over' || s.phase === 'win') && <button type="button" className="btn-primary !px-6 !py-3" onClick={start}>Play again ▶</button>}
          <button type="button" className="btn-secondary !px-4 !py-3" disabled={s.phase !== 'play' || s.stars <= 0} onClick={throwStar}>
            ⭐ Throwing star ({s.stars}) — all discard lowest
          </button>
        </div>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">
        Streamlined The Mind: ascending 1–100, no talking · teammates hesitate longer with higher cards — read the silence ·
        mistake = −1 life + lower cards discarded · Space plays your lowest · S = star · P = pause
      </p>
    </div>
  );
}
