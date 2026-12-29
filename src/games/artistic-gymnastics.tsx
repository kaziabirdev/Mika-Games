import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Artistic Gymnastics: four apparatus routines — floor, vault,
// uneven bars and beam. A timing needle sweeps the execution bar;
// press Space (or tap) as it crosses the gold centre for a perfect
// element. Each routine has 8 elements; difficulty rises with the
// apparatus. Three rivals set the medal standard.
const APPARATUS = [
  { name: 'Floor', emoji: '🤸', speed: 0.85, elements: ['Tumble', 'Leap', 'Spin', 'Handspring', 'Salto', 'Dance', 'Twist', 'Dismount'] },
  { name: 'Vault', emoji: '🐴', speed: 1.0, elements: ['Run', 'Hurdle', 'Block', 'Twist', 'Salto', 'Layout', 'Stick', 'Salute'] },
  { name: 'Bars', emoji: '🏋️', speed: 1.18, elements: ['Mount', 'Giant', 'Release', 'Catch', 'Turn', 'Transition', 'Swing', 'Dismount'] },
  { name: 'Beam', emoji: '🪵', speed: 1.36, elements: ['Mount', 'Leap', 'Turn', 'Flip', 'Balance', 'Dance', 'Series', 'Dismount'] },
];
interface S {
  phase: 'idle' | 'routine' | 'between' | 'paused' | 'over';
  apparatus: number; element: number; needle: number; dir: number;
  score: number; clean: number; perfect: number; drops: number;
  routineScores: number[]; msg: string; flash: string;
}
const fresh = (): S => ({
  phase: 'idle', apparatus: 0, element: 0, needle: 0, dir: 1,
  score: 0, clean: 0, perfect: 0, drops: 0, routineScores: [], flash: '',
  msg: '🎀 Artistic Gymnastics! Four apparatus — floor, vault, bars, beam. Press Space as the needle crosses the gold centre. Eight elements per routine!',
});
const RIVALS = [
  { name: '🥇 Sofia', total: 118 },
  { name: '🥈 Amina', total: 112 },
  { name: '🥉 Yuki', total: 104 },
];

export default function ArtisticGymnastics() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('artistic-gymnastics'); const s = ref.current;
  const app = APPARATUS[Math.min(3, s.apparatus)];

  useRaf(s.phase === 'routine', (dt) => {
    const cur = ref.current;
    cur.needle += cur.dir * dt * APPARATUS[cur.apparatus].speed * (1 + cur.element * 0.04);
    if (cur.needle >= 1) { cur.needle = 1; cur.dir = -1; }
    if (cur.needle <= 0) { cur.needle = 0; cur.dir = 1; }
    sync();
  });

  const startRoutine = () => {
    const cur = ref.current;
    cur.phase = 'routine'; cur.element = 0; cur.needle = 0; cur.dir = 1; cur.flash = '';
    cur.msg = `${APPARATUS[cur.apparatus].emoji} ${APPARATUS[cur.apparatus].name} routine — element 1: ${APPARATUS[cur.apparatus].elements[0]}. Hit the gold centre!`;
    sfx.click(); sync();
  };
  const perform = () => {
    const cur = ref.current;
    if (cur.phase !== 'routine') return;
    const dist = Math.abs(cur.needle - 0.5);
    const name = APPARATUS[cur.apparatus].elements[cur.element];
    let pts = 0;
    if (dist <= 0.045) { pts = 5; cur.perfect++; cur.clean++; cur.flash = '🌟 PERFECT'; sfx.score(); }
    else if (dist <= 0.13) { pts = 4; cur.clean++; cur.flash = '✨ Clean'; sfx.click(); }
    else if (dist <= 0.26) { pts = 2; cur.flash = '〰️ Wobbly'; sfx.click(); }
    else { pts = 0; cur.drops++; cur.flash = '💥 Drop!'; sfx.hit(); }
    cur.score += pts;
    cur.element++;
    cur.needle = Math.random() * 0.4; cur.dir = 1;
    if (cur.element >= 8) {
      const routineTotal = cur.score - cur.routineScores.reduce((a, b) => a + b, 0);
      cur.routineScores.push(routineTotal);
      if (cur.apparatus >= 3) {
        cur.phase = 'over'; submit(cur.score);
        const medal = cur.score > RIVALS[0].total ? '🥇 GOLD!' : cur.score > RIVALS[1].total ? '🥈 SILVER!' : cur.score > RIVALS[2].total ? '🥉 BRONZE!' : 'No medal this time.';
        cur.msg = `🏁 All-around complete: ${cur.score} pts (${cur.routineScores.join(' + ')}). ${medal} Sofia ${RIVALS[0].total} · Amina ${RIVALS[1].total} · Yuki ${RIVALS[2].total}.`;
        if (cur.score > RIVALS[2].total) sfx.win(); else sfx.over();
      } else {
        cur.phase = 'between';
        cur.msg = `${APPARATUS[cur.apparatus].emoji} ${APPARATUS[cur.apparatus].name} routine scored ${routineTotal}/40. Next: ${APPARATUS[cur.apparatus + 1].emoji} ${APPARATUS[cur.apparatus + 1].name} — the needle moves faster!`;
        cur.apparatus++;
      }
    } else {
      cur.msg = `${cur.flash} ${name} +${pts}. Next element: ${APPARATUS[cur.apparatus].elements[cur.element]} (${cur.element + 1}/8).`;
    }
    sync();
  };

  useKeys((e) => {
    if (e.key === ' ') {
      e.preventDefault();
      const cur = ref.current;
      if (cur.phase === 'routine') perform();
      else if (cur.phase === 'idle' || cur.phase === 'between') startRoutine();
    }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; if (cur.phase === 'routine' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'routine' : 'paused'; sync(); } }
  }, [s.phase]);

  return (
    <div data-testid="artistic-board" data-phase={s.phase} data-apparatus={s.apparatus} data-element={s.element}
      data-score={s.score} data-clean={s.clean} data-perfect={s.perfect} data-drops={s.drops}
      data-program={s.apparatus + 1}>
      <Hud items={[['Apparatus', `${app.emoji} ${app.name}`], ['Element', `${Math.min(8, s.element + 1)}/8`], ['Score', s.score], ['Perfect', s.perfect], ['Drops', s.drops], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'routine' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'routine' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-pink-50 px-4 py-2 text-sm font-medium dark:bg-pink-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>

      <div className="relative mx-auto mb-4 flex h-56 max-w-lg items-end justify-center overflow-hidden rounded-3xl bg-gradient-to-b from-pink-200 via-rose-100 to-amber-100 dark:from-pink-950 dark:via-rose-950 dark:to-amber-950">
        <div className="absolute bottom-8 text-7xl" aria-hidden>🤸‍♀️</div>
        <div className="absolute bottom-32 text-5xl" aria-hidden>{app.emoji}</div>
        {s.flash && <div className="absolute top-3 rounded-full bg-white/85 px-3 py-1 font-black text-pink-700">{s.flash}</div>}
        <div className="absolute bottom-3 flex gap-1">
          {app.elements.map((el, i) => (
            <span key={el} title={el} className={`h-2.5 w-6 rounded-full ${i < s.element ? 'bg-pink-500' : i === s.element && s.phase === 'routine' ? 'bg-amber-400' : 'bg-white/60'}`} />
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
        {s.phase === 'idle' && <button type="button" className="btn-primary !px-8 !py-3" onClick={startRoutine}>🤸 Start floor routine</button>}
        {s.phase === 'between' && <button type="button" className="btn-primary !px-8 !py-3" onClick={startRoutine}>{app.emoji} Start {app.name.toLowerCase()} routine</button>}
        {s.phase === 'routine' && <button type="button" className="btn-primary !px-10 !py-3" onClick={perform}>✨ Perform element</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>New all-around ▶</button>}
      </div>

      <div className="mx-auto mt-4 grid max-w-lg grid-cols-4 gap-2 text-center text-sm">
        {APPARATUS.map((a, i) => (
          <div key={a.name} className={`rounded-xl px-2 py-2 ${i === s.apparatus && s.phase !== 'over' ? 'bg-pink-100 font-black dark:bg-pink-950/60' : 'bg-neutral-100 dark:bg-neutral-800/60'}`}>
            {a.emoji} {a.name}<span className="block font-black">{s.routineScores[i] ?? '—'}{s.routineScores[i] !== undefined ? '/40' : ''}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Space / tap on the gold centre = perfect 5 · clean 4 · wobbly 2 · drop 0 · beat Sofia's 118 for gold</p>
    </div>
  );
}
