import { useEffect, useRef, useState } from 'react';
import { Dices, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Snakes & Ladders: classic 10x10 race vs the CPU (or 2 players).
// Standard snake/ladder squares; exact roll to land on 100, overshoot
// bounces back. Rolling a 6 earns another turn.
const LADDERS: Record<number, number> = { 2: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
const SNAKES: Record<number, number> = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
interface S { pos: [number, number]; turn: 0 | 1; dice: number; rolls: number; phase: 'play' | 'paused' | 'over';
  winner: number; msg: string; lastMove: string; }
const fresh = (): S => ({ pos: [0, 0], turn: 0, dice: 0, rolls: 0, phase: 'play', winner: -1,
  msg: '🎲 Roll the dice — climb ladders, dodge snakes, exact roll to reach 100!', lastMove: '' });
export default function SnakesAndLadders() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const [twoP, setTwoP] = useState(false);
  const { best, submit } = useHighScore('snakes-and-ladders');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const roll = (who: 0 | 1) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.turn !== who) return;
    const dice = 1 + Math.floor(Math.random() * 6);
    cur.dice = dice;
    cur.rolls++;
    let next = cur.pos[who] + dice;
    let note = '';
    if (next > 100) { next = 100 - (next - 100); note = ` Overshoot — bounced back to ${next}!`; }
    cur.pos[who] = next;
    if (LADDERS[next]) { cur.pos[who] = LADDERS[next]; note += ` 🪜 Ladder! ${next} → ${LADDERS[next]}!`; sfx.win(); }
    else if (SNAKES[next]) { cur.pos[who] = SNAKES[next]; note += ` 🐍 Snake! ${next} → ${SNAKES[next]}!`; sfx.hit(); }
    else sfx.click();
    const name = who === 0 ? 'You' : twoP ? 'Player 2' : 'CPU';
    cur.lastMove = `${name} rolled ${dice} → square ${cur.pos[who]}.${note}`;
    if (cur.pos[who] === 100) {
      cur.phase = 'over';
      cur.winner = who;
      cur.msg = who === 0 ? `🏆 You win in ${cur.rolls} rolls!` : twoP ? '🏆 Player 2 wins!' : '🐍 CPU wins the race. Rematch?';
      if (who === 0 && !twoP) submit(Math.max(100, 1500 - cur.rolls * 15));
      (who === 0 ? sfx.win : sfx.over)();
    } else if (dice === 6) {
      cur.msg = `${cur.lastMove} 🎲 Six — roll again!`;
    } else {
      cur.turn = who === 0 ? 1 : 0;
      cur.msg = cur.lastMove;
    }
    sync();
  };
  useEffect(() => {
    if (twoP || s.phase !== 'play' || s.turn !== 1) return;
    const t = setTimeout(() => roll(1), 850);
    return () => clearTimeout(t);
  });
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); roll(sRef.current.turn); } };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, [twoP]);
  const restart = () => { sRef.current = fresh(); sync(); };
  const diceFace = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][s.dice] || '🎲';
  return (
    <div data-testid="snakes-board" data-phase={s.phase} data-you={s.pos[0]} data-cpu={s.pos[1]} data-rolls={s.rolls} data-turn={s.turn} data-winner={s.winner}>
      <Hud items={[['🔵 You', s.pos[0] || 'start'], [twoP ? '🔴 Player 2' : '🔴 CPU', s.pos[1] || 'start'], ['🎲 Rolls', s.rolls], ['Best score', best]]}>
        <button type="button" className={!twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setTwoP(false); restart(); }}>Vs CPU</button>
        <button type="button" className={twoP ? 'btn-primary' : 'btn-secondary'} onClick={() => { setTwoP(true); restart(); }}>2P</button>
        <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>
          {s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <div className="flex flex-wrap items-start justify-center gap-4">
        <div className="relative grid grid-cols-10 overflow-hidden rounded-2xl shadow" style={{ width: 'min(94vw, 520px)' }}>
          {Array.from({ length: 100 }, (_, i) => {
            const row = Math.floor(i / 10), col = i % 10;
            const rowFromBottom = 9 - row;
            const n = rowFromBottom * 10 + (rowFromBottom % 2 === 0 ? col : 9 - col) + 1;
            const isLadder = LADDERS[n] !== undefined;
            const isSnake = SNAKES[n] !== undefined;
            return (
              <div key={n} className={`relative aspect-square text-[10px] font-bold sm:text-xs ${
                n === 100 ? 'bg-yellow-300 text-yellow-900'
                : isSnake ? 'bg-red-200 text-red-900 dark:bg-red-900 dark:text-red-100'
                : isLadder ? 'bg-green-200 text-green-900 dark:bg-green-900 dark:text-green-100'
                : (row + col) % 2 ? 'bg-amber-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300' : 'bg-white text-neutral-600 dark:bg-neutral-700 dark:text-neutral-200'}`}>
                <span className="absolute left-0.5 top-0.5">{n}</span>
                {isSnake && <span className="absolute inset-0 grid place-items-center text-base sm:text-xl">🐍</span>}
                {isLadder && <span className="absolute inset-0 grid place-items-center text-base sm:text-xl">🪜</span>}
                {n === 100 && <span className="absolute inset-0 grid place-items-center text-base sm:text-xl">🏆</span>}
                <span className="absolute bottom-0 right-0 flex">
                  {s.pos[0] === n && <span className="text-sm sm:text-lg" title="You">🔵</span>}
                  {s.pos[1] === n && <span className="text-sm sm:text-lg" title="CPU">🔴</span>}
                </span>
              </div>
            );
          })}
        </div>
        <div className="flex flex-col items-center gap-3">
          <div className="grid h-24 w-24 place-items-center rounded-2xl bg-white text-6xl shadow dark:bg-neutral-800" aria-label={`dice ${s.dice || 'not rolled'}`}>{diceFace}</div>
          {s.phase === 'over'
            ? <button type="button" className="btn-primary text-base" onClick={restart}><Play size={17} /> Play again</button>
            : <button type="button" className="btn-primary text-base" disabled={s.phase !== 'play' || (!twoP && s.turn !== 0)} onClick={() => roll(s.turn)}>
                <Dices size={17} /> {twoP ? `Player ${s.turn + 1} roll` : s.turn === 0 ? 'Roll dice' : 'CPU rolling…'}
              </button>}
          <p className="max-w-44 text-center text-xs opacity-70">
            🔵 you · 🔴 {twoP ? 'player 2' : 'CPU'}<br />Six = extra turn.<br />Exact roll for 100 — overshoot bounces back!
          </p>
        </div>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Space rolls too · classic snake &amp; ladder squares · first to exactly 100 wins.</p>
    </div>
  );
}
