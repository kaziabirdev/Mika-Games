import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Wild Gunman: high-noon duels. Wait for "FIRE!!" then draw faster than the
// outlaw. Shoot early = foul. Best of rounds; outlaws get quicker each win.
// Later outlaws fake-draw ("..." twitch) to bait fouls.
interface S {
  phase: 'ready' | 'wait' | 'fire' | 'result' | 'paused' | 'over';
  round: number; wins: number; losses: number; score: number;
  fireAt: number; cpuTime: number; yourTime: number; msg: string; fouls: number;
  bestTime: number; fake: boolean;
}
const fresh = (): S => ({ phase: 'ready', round: 1, wins: 0, losses: 0, score: 0, fireAt: 0,
  cpuTime: 0, yourTime: 0, fouls: 0, bestTime: 0, fake: false,
  msg: '🤠 High noon. When you see FIRE!!, draw instantly (Space / click). Too early is a foul!' });
const OUTLAWS = ['🤠', '🦹', '🥷', '👺', '💀'];

export default function WildGunman() {
  const ref = useRef<S>(fresh());
  const timers = useRef<number[]>([]);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('wild-gunman'); const s = ref.current;
  const clearTimers = () => { timers.current.forEach((t) => clearTimeout(t)); timers.current = []; };

  const startDuel = () => {
    const cur = ref.current; clearTimers();
    cur.phase = 'wait'; cur.yourTime = 0; cur.fake = false;
    cur.cpuTime = Math.max(240, 620 - cur.round * 45) + Math.random() * 160;
    cur.msg = `🌵 Round ${cur.round}: ${OUTLAWS[(cur.round - 1) % OUTLAWS.length]} stares you down… wait for it…`;
    sync();
    const delay = 1400 + Math.random() * 2600;
    if (cur.round >= 3 && Math.random() < 0.55) {
      timers.current.push(window.setTimeout(() => {
        if (ref.current.phase === 'wait') { ref.current.fake = true; ref.current.msg = '😏 The outlaw twitches… (not yet!)'; sync(); }
      }, delay * 0.55));
    }
    timers.current.push(window.setTimeout(() => {
      const c = ref.current;
      if (c.phase !== 'wait') return;
      c.phase = 'fire'; c.fireAt = performance.now(); c.fake = false;
      c.msg = '🔥 FIRE!! DRAW!'; sfx.hit(); sync();
      timers.current.push(window.setTimeout(() => {
        const cc = ref.current;
        if (cc.phase !== 'fire') return;
        cc.phase = 'result'; cc.losses++; sfx.over();
        cc.msg = `💥 Too slow! The outlaw drew in ${(cc.cpuTime / 1000).toFixed(2)}s and got you.`;
        endCheck(); sync();
      }, c.cpuTime));
    }, delay));
  };
  const endCheck = () => {
    const cur = ref.current;
    submit(cur.score);
    if (cur.losses >= 3) { cur.phase = 'over'; cur.msg += ` ☠️ Boot Hill after ${cur.wins} wins. Final score ${cur.score}.`; }
  };
  const draw = () => {
    const cur = ref.current;
    if (cur.phase === 'ready') { startDuel(); return; }
    if (cur.phase === 'wait') {
      clearTimers(); cur.fouls++; cur.losses++; cur.phase = 'result'; sfx.over();
      cur.msg = '🚫 FOUL! You drew before FIRE!! The sheriff fines you a round.';
      endCheck(); sync(); return;
    }
    if (cur.phase !== 'fire') return;
    clearTimers();
    cur.yourTime = Math.round(performance.now() - cur.fireAt);
    cur.phase = 'result';
    if (cur.yourTime < cur.cpuTime) {
      cur.wins++;
      const pts = 500 + Math.max(0, Math.round((cur.cpuTime - cur.yourTime) * 2)) + cur.round * 100;
      cur.score += pts;
      if (!cur.bestTime || cur.yourTime < cur.bestTime) cur.bestTime = cur.yourTime;
      sfx.win();
      cur.msg = `🎯 You drew in ${(cur.yourTime / 1000).toFixed(2)}s vs ${(cur.cpuTime / 1000).toFixed(2)}s — outlaw down! +${pts}`;
    } else {
      cur.losses++; sfx.over();
      cur.msg = `💥 ${(cur.yourTime / 1000).toFixed(2)}s vs ${(cur.cpuTime / 1000).toFixed(2)}s — the outlaw was faster!`;
    }
    endCheck(); sync();
  };
  const next = () => { const cur = ref.current; cur.round++; startDuel(); };
  useEffect(() => () => clearTimers(), []);
  useKeys((e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const cur = ref.current;
      if (cur.phase === 'result') next();
      else if (cur.phase === 'over') { ref.current = fresh(); sync(); }
      else draw();
    }
  }, []); // eslint-disable-line

  const face = s.phase === 'fire' ? '😱' : s.phase === 'result' ? (s.yourTime && s.yourTime < s.cpuTime ? '💀' : '😎') : OUTLAWS[(s.round - 1) % OUTLAWS.length];
  return (
    <div data-testid="wild-gunman-board" data-phase={s.phase} data-round={s.round} data-wins={s.wins}
      data-losses={s.losses} data-score={s.score} data-your-time={s.yourTime} data-cpu-time={Math.round(s.cpuTime)} data-fouls={s.fouls}>
      <Hud items={[['Round', s.round], ['Wins', s.wins], ['Losses', `${s.losses}/3`], ['Score', s.score], ['Fastest draw', s.bestTime ? `${(s.bestTime / 1000).toFixed(2)}s` : '—'], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'ready'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { clearTimers(); ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { clearTimers(); ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <button type="button" aria-label="Draw" onPointerDown={draw}
        className={`relative block h-80 w-full overflow-hidden rounded-2xl shadow-lg transition-colors ${s.phase === 'fire' ? 'bg-red-500' : 'bg-gradient-to-b from-sky-300 via-amber-200 to-amber-600'}`}>
        <span className="absolute left-6 top-6 text-6xl">☀️</span>
        <span className="absolute bottom-16 left-10 text-5xl">🌵</span>
        <span className="absolute bottom-16 right-10 text-5xl">🌵</span>
        <span className="absolute inset-x-0 bottom-0 h-16 bg-amber-800/70" />
        <span className="absolute left-1/2 top-16 -translate-x-1/2 text-8xl">{face}</span>
        <span className="absolute bottom-20 left-1/2 -translate-x-1/2 text-6xl">{s.phase === 'fire' ? '🔫💥' : '🔫'}</span>
        <span className={`absolute inset-x-0 top-2 text-center text-4xl font-black tracking-widest ${s.phase === 'fire' ? 'text-white' : 'text-amber-900'}`}>
          {s.phase === 'fire' ? '🔥 FIRE!! 🔥' : s.phase === 'wait' ? (s.fake ? '…' : 'READY…') : s.phase === 'result' ? (s.yourTime ? `${(s.yourTime / 1000).toFixed(2)}s` : 'FOUL!') : 'HIGH NOON'}
        </span>
      </button>
      <div className="mt-3 flex justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={startDuel}>🤠 Face the outlaw</button>}
        {s.phase === 'result' && <button type="button" className="btn-primary !px-8 !py-3" onClick={next}>Next duel ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Ride again ▶</button>}
        {(s.phase === 'wait' || s.phase === 'fire') && <button type="button" className="btn-primary !px-10 !py-3 text-lg" onPointerDown={draw}>🔫 DRAW!</button>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Space / click to draw · wait for FIRE!! · early draw = foul · 3 losses ends the legend · outlaws speed up and fake-draw from round 3</p>
    </div>
  );
}
