import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Breakdancing: four battle rounds — toprock, footwork,
// power moves and the battle final. A timing needle sweeps the execution bar;
// press Space (or tap) as it crosses the gold centre for a perfect
// move. Each round has 8 moves; difficulty rises with the
// round. Three rivals set the medal standard.
const APPARATUS = [
  { name: 'Toprock', emoji: '🕺', speed: 0.85, moves: ['Step', 'Kick', 'Cross', 'Bounce', 'Shuffle', 'Turn', 'Pose', 'Drop'] },
  { name: 'Footwork', emoji: '👟', speed: 1.0, moves: ['Six-Step', 'CC', 'Hook', 'Sweep', 'Kick-Out', 'Spin', 'Freeze', 'Pose'] },
  { name: 'Power Moves', emoji: '🌀', speed: 1.18, moves: ['Windmill', 'Flare', 'Swipe', 'Turtle', 'Headspin', 'Airflare', 'Halo', 'Freeze'] },
  { name: 'Battle Final', emoji: '🏆', speed: 1.36, moves: ['Toprock', 'Drop', 'Windmill', 'Flare', 'Headspin', 'Freeze', 'Suicide', 'Pose'] },
];
interface S {
  phase: 'idle' | 'round' | 'between' | 'paused' | 'over';
  round: number; move: number; needle: number; dir: number;
  score: number; clean: number; perfect: number; drops: number;
  roundScores: number[]; msg: string; flash: string;
}
const fresh = (): S => ({
  phase: 'idle', round: 0, move: 0, needle: 0, dir: 1,
  score: 0, clean: 0, perfect: 0, drops: 0, roundScores: [], flash: '',
  msg: '🕺 Breakdancing! Four battle rounds — toprock, footwork, power moves, final. Press Space as the needle crosses the gold centre. Eight moves per round!',
});
const RIVALS = [
  { name: '🥇 B-Boy Ren', total: 118 },
  { name: '🥈 B-Girl Mia', total: 112 },
  { name: '🥉 B-Boy Kai', total: 104 },
];

export default function Breakdancing() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('breakdancing'); const s = ref.current;
  const app = APPARATUS[Math.min(3, s.round)];

  useRaf(s.phase === 'round', (dt) => {
    const cur = ref.current;
    cur.needle += cur.dir * dt * APPARATUS[cur.round].speed * (1 + cur.move * 0.04);
    if (cur.needle >= 1) { cur.needle = 1; cur.dir = -1; }
    if (cur.needle <= 0) { cur.needle = 0; cur.dir = 1; }
    sync();
  });

  const startRound = () => {
    const cur = ref.current;
    cur.phase = 'round'; cur.move = 0; cur.needle = 0; cur.dir = 1; cur.flash = '';
    cur.msg = `${APPARATUS[cur.round].emoji} ${APPARATUS[cur.round].name} round — move 1: ${APPARATUS[cur.round].moves[0]}. Hit the gold centre!`;
    sfx.click(); sync();
  };
  const perform = () => {
    const cur = ref.current;
    if (cur.phase !== 'round') return;
    const dist = Math.abs(cur.needle - 0.5);
    const name = APPARATUS[cur.round].moves[cur.move];
    let pts = 0;
    if (dist <= 0.045) { pts = 5; cur.perfect++; cur.clean++; cur.flash = '🌟 PERFECT'; sfx.score(); }
    else if (dist <= 0.13) { pts = 4; cur.clean++; cur.flash = '✨ Clean'; sfx.click(); }
    else if (dist <= 0.26) { pts = 2; cur.flash = '〰️ Wobbly'; sfx.click(); }
    else { pts = 0; cur.drops++; cur.flash = '💥 Drop!'; sfx.hit(); }
    cur.score += pts;
    cur.move++;
    cur.needle = Math.random() * 0.4; cur.dir = 1;
    if (cur.move >= 8) {
      const roundTotal = cur.score - cur.roundScores.reduce((a, b) => a + b, 0);
      cur.roundScores.push(roundTotal);
      if (cur.round >= 3) {
        cur.phase = 'over'; submit(cur.score);
        const medal = cur.score > RIVALS[0].total ? '🥇 GOLD!' : cur.score > RIVALS[1].total ? '🥈 SILVER!' : cur.score > RIVALS[2].total ? '🥉 BRONZE!' : 'No medal this time.';
        cur.msg = `🏁 Battle complete: ${cur.score} pts (${cur.roundScores.join(' + ')}). ${medal} B-Boy Ren ${RIVALS[0].total} · B-Girl Mia ${RIVALS[1].total} · B-Boy Kai ${RIVALS[2].total}.`;
        if (cur.score > RIVALS[2].total) sfx.win(); else sfx.over();
      } else {
        cur.phase = 'between';
        cur.msg = `${APPARATUS[cur.round].emoji} ${APPARATUS[cur.round].name} round scored ${roundTotal}/40. Next: ${APPARATUS[cur.round + 1].emoji} ${APPARATUS[cur.round + 1].name} — the needle moves faster!`;
        cur.round++;
      }
    } else {
      cur.msg = `${cur.flash} ${name} +${pts}. Next move: ${APPARATUS[cur.round].moves[cur.move]} (${cur.move + 1}/8).`;
    }
    sync();
  };

  useKeys((e) => {
    if (e.key === ' ') {
      e.preventDefault();
      const cur = ref.current;
      if (cur.phase === 'round') perform();
      else if (cur.phase === 'idle' || cur.phase === 'between') startRound();
    }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; if (cur.phase === 'round' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'round' : 'paused'; sync(); } }
  }, [s.phase]);

  return (
    <div data-testid="breakdancing-board" data-phase={s.phase} data-round={s.round} data-move={s.move}
      data-score={s.score} data-clean={s.clean} data-perfect={s.perfect} data-drops={s.drops}
      data-program={s.round + 1}>
      <Hud items={[['Round', `${app.emoji} ${app.name}`], ['Move', `${Math.min(8, s.move + 1)}/8`], ['Score', s.score], ['Perfect', s.perfect], ['Drops', s.drops], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'round' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'round' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-pink-50 px-4 py-2 text-sm font-medium dark:bg-pink-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>

      <div className="relative mx-auto mb-4 flex h-56 max-w-lg items-end justify-center overflow-hidden rounded-3xl bg-gradient-to-b from-pink-200 via-rose-100 to-amber-100 dark:from-pink-950 dark:via-rose-950 dark:to-amber-950">
        <div className="absolute bottom-8 text-7xl" aria-hidden>🕺</div>
        <div className="absolute bottom-32 text-5xl" aria-hidden>{app.emoji}</div>
        {s.flash && <div className="absolute top-3 rounded-full bg-white/85 px-3 py-1 font-black text-pink-700">{s.flash}</div>}
        <div className="absolute bottom-3 flex gap-1">
          {app.moves.map((el, i) => (
            <span key={el} title={el} className={`h-2.5 w-6 rounded-full ${i < s.move ? 'bg-pink-500' : i === s.move && s.phase === 'round' ? 'bg-amber-400' : 'bg-white/60'}`} />
          ))}
        </div>
      </div>

      <div className="relative mx-auto mb-4 h-8 max-w-lg overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700" aria-label="Timing bar">
        <div className="absolute inset-y-0 left-[24%] right-[24%] bg-amber-200 dark:bg-amber-800" />
        <div className="absolute inset-y-0 left-[37%] right-[37%] bg-amber-300 dark:bg-amber-600" />
        <div className="absolute inset-y-0 left-[45.5%] right-[45.5%] bg-yellow-400" />
        <div className="absolute inset-y-0 w-1.5 bg-pink-600 shadow" style={{ left: `calc(${(s.needle * 100).toFixed(1)}% - 3px)` }} />
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {s.phase === 'idle' && <button type="button" className="btn-primary !px-8 !py-3" onClick={startRound}>🕺 Start toprock round</button>}
        {s.phase === 'between' && <button type="button" className="btn-primary !px-8 !py-3" onClick={startRound}>{app.emoji} Start {app.name.toLowerCase()} round</button>}
        {s.phase === 'round' && <button type="button" className="btn-primary !px-10 !py-3" onClick={perform}>✨ Perform move</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>New battle ▶</button>}
      </div>

      <div className="mx-auto mt-4 grid max-w-lg grid-cols-4 gap-2 text-center text-sm">
        {APPARATUS.map((a, i) => (
          <div key={a.name} className={`rounded-xl px-2 py-2 ${i === s.round && s.phase !== 'over' ? 'bg-pink-100 font-black dark:bg-pink-950/60' : 'bg-neutral-100 dark:bg-neutral-800/60'}`}>
            {a.emoji} {a.name}<span className="block font-black">{s.roundScores[i] ?? '—'}{s.roundScores[i] !== undefined ? '/40' : ''}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Space / tap on the gold centre = perfect 5 · clean 4 · wobbly 2 · drop 0 · beat B-Boy Ren's 118 for gold</p>
    </div>
  );
}
