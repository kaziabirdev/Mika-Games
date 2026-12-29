import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Duathlon: 5km run, 20km bike, 2.5km run vs three rivals, with two
// lightning transitions. Alternate ◀ ▶ in a steady rhythm — mashing
// drains stamina. Press Space in the green at transitions for bonuses.
const W = 720, H = 420;
const NAMES = ['You', 'Mia', 'Leo', 'Zoe'];
interface S {
  phase: 'ready' | 'play' | 'paused' | 'legDone' | 'over'; meet: number; leg: number; // 0 run 1 bike 2 run
  progress: number; cpu: number[]; stamina: number; lastSide: number; lastTap: number; speed: number;
  time: number; legTimes: number[]; cpuTimes: number[][]; msg: string; transNeedle: number; transDir: number; inTransition: boolean;
}
const fresh = (meet = 1): S => ({
  phase: 'play', meet, leg: 0, progress: 0, cpu: [0, 0, 0], stamina: 100, lastSide: 0, lastTap: 0, speed: 0,
  time: 0, legTimes: [], cpuTimes: [[], [], []], transNeedle: 0, transDir: 1, inTransition: false,
  msg: `Meet ${meet} — 5km run! Alternate ◀ ▶ in a steady rhythm.`,
});
export default function Duathlon() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('duathlon');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  const LEG_PARS = [70, 110, 55];
  const LEG_NAMES = ['5km run', '20km bike', '2.5km run'];
  const finishLeg = (cur: S) => {
    const par = LEG_PARS[cur.leg];
    cur.legTimes.push(cur.time);
    cur.cpu.forEach((p, i) => cur.cpuTimes[i].push(par * (0.92 + Math.random() * 0.2) / Math.max(0.4, p)));
    if (cur.leg < 2) {
      cur.phase = 'legDone'; cur.inTransition = true; cur.transNeedle = 0;
      cur.msg = `${cur.leg === 0 ? '🏃' : '🚴'} ${LEG_NAMES[cur.leg]} done in ${cur.time.toFixed(1)}s! Transition — press Space in the GREEN!`;
      sfx.score();
    } else {
      const totals = [cur.legTimes.reduce((a, b) => a + b, 0), ...cur.cpuTimes.map((tt) => tt.reduce((a, b) => a + b, 0))];
      const place = totals.filter((x) => x < totals[0]).length + 1;
      cur.phase = 'over';
      const score = Math.max(50, Math.round(2200 - totals[0] * 3) + (place === 1 ? 500 : place === 2 ? 250 : 0));
      submit(score);
      cur.msg = `🏁 Finish ${place}${['st', 'nd', 'rd', 'th'][place - 1]}! Total ${totals[0].toFixed(1)}s (run ${cur.legTimes[0].toFixed(1)} + bike ${cur.legTimes[1].toFixed(1)} + run ${cur.legTimes[2].toFixed(1)}). Score ${score}.${place <= 2 ? ' Top two — next meet is longer!' : ''}`;
      if (place <= 2) sfx.win(); else sfx.over();
    }
    sync();
  };
  const tap = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    const now = performance.now();
    const gap = now - cur.lastTap;
    if (side !== cur.lastSide && gap > 90) {
      const rhythm = gap < 190 ? 0.55 : gap < 340 ? 1 : 0.7; // steady beats mashing
      cur.speed = Math.min(1.25, cur.speed + 0.16 * rhythm);
      cur.stamina = Math.max(0, cur.stamina - (gap < 190 ? 1.6 : 0.55));
      cur.lastSide = side; cur.lastTap = now;
      sfx.click();
    }
    sync();
  };
  const action = () => {
    const cur = sRef.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'legDone' && cur.inTransition) {
      const q = 1 - Math.abs(cur.transNeedle - 0.5) * 2;
      const bonus = q > 0.75 ? 4 : q > 0.45 ? 2 : 0;
      cur.leg = cur.leg + 1; cur.progress = 0; cur.cpu = [0, 0, 0]; cur.stamina = 100; cur.speed = 0;
      cur.time = -bonus; cur.phase = 'play'; cur.inTransition = false;
      cur.msg = bonus ? `⚡ Lightning transition! −${bonus}s bonus. ${LEG_NAMES[cur.leg]} — steady rhythm!` : `👟 Transition done. ${LEG_NAMES[cur.leg]} — steady rhythm!`;
      sfx.score(); sync();
    }
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (e.repeat) return;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') tap(-1);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') tap(1);
      if (e.key === ' ') action();
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play' || s.phase === 'legDone', (dt) => {
    const cur = sRef.current;
    if (cur.phase === 'legDone') {
      cur.transNeedle += cur.transDir * dt * 1.5;
      if (cur.transNeedle > 1) { cur.transNeedle = 1; cur.transDir = -1; }
      if (cur.transNeedle < 0) { cur.transNeedle = 0; cur.transDir = 1; }
      draw(); sync(); return;
    }
    cur.time += dt;
    cur.speed = Math.max(0, cur.speed - dt * 0.55);
    cur.stamina = Math.min(100, cur.stamina + dt * 2.2);
    const staminaFactor = cur.stamina < 25 ? 0.55 : 1;
    const legLen = [70, 110, 55][cur.leg]; // par seconds at speed 1
    cur.progress += (cur.speed * staminaFactor * dt) / legLen * (1 + cur.meet * 0.04);
    cur.cpu = cur.cpu.map((p, i) => p + dt / legLen * (0.86 + i * 0.045 + cur.meet * 0.012) * (0.94 + Math.sin(cur.time * 0.7 + i * 2) * 0.05));
    if (cur.progress >= 1) { finishLeg(cur); }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const swim = cur.leg === 1; // bike leg gets the blue course
    g.fillStyle = swim ? '#0369a1' : '#fef3c7'; g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    const lanes = [90, 170, 250, 330];
    const progresses = [cur.progress, ...cur.cpu];
    lanes.forEach((y, i) => {
      g.fillStyle = swim ? 'rgba(255,255,255,0.18)' : (i % 2 ? '#fde68a' : '#fcd34d');
      g.fillRect(30, y - 34, W - 60, 68);
      if (swim) { g.font = '26px serif'; for (let x = 60; x < W - 40; x += 90) g.fillText('🛣️', x + Math.sin(cur.time * 3 + x) * 6, y + 34); }
      g.fillStyle = swim ? '#fff' : '#92400e'; g.font = 'bold 14px sans-serif'; g.textAlign = 'left';
      g.fillText(NAMES[i], 38, y - 42);
      const x = 70 + Math.min(1, progresses[i]) * (W - 150);
      g.font = '52px serif'; g.textAlign = 'center';
      g.fillText(swim ? '🚴' : '🏃', x, y + 18);
      g.font = 'bold 13px sans-serif'; g.fillStyle = swim ? '#e0f2fe' : '#78350f';
      g.fillText(`${Math.floor(Math.min(1, progresses[i]) * 100)}%`, x, y + 44);
    });
    g.font = '40px serif'; g.fillText(swim ? '🏁' : '🏁', W - 48, 70);
    // stamina + speed
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(30, H - 34, 300, 16);
    g.fillStyle = cur.stamina < 25 ? '#ef4444' : '#22c55e'; g.fillRect(32, H - 32, 296 * cur.stamina / 100, 12);
    g.fillStyle = swim ? '#fff' : '#451a03'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left';
    g.fillText(`STAMINA ${Math.floor(cur.stamina)}`, 36, H - 40);
    g.textAlign = 'right';
    g.fillText(`${['🏃 5km RUN', '🚴 20km BIKE', '🏃 2.5km RUN'][cur.leg]} · ${Math.max(0, cur.time).toFixed(1)}s`, W - 30, H - 40);
    if (cur.phase === 'legDone') {
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center';
      g.fillText('⚡ TRANSITION ⚡', W / 2, 150);
      const bx = 160, bw = 400;
      g.fillStyle = '#ef4444'; g.fillRect(bx, 190, bw, 30);
      g.fillStyle = '#facc15'; g.fillRect(bx + bw * 0.3, 190, bw * 0.4, 30);
      g.fillStyle = '#22c55e'; g.fillRect(bx + bw * 0.42, 190, bw * 0.16, 30);
      g.fillStyle = '#fff'; g.fillRect(bx + bw * cur.transNeedle - 3, 182, 6, 46);
      g.font = 'bold 17px sans-serif';
      g.fillText('Press SPACE in the green!', W / 2, 262);
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  return (
    <div data-testid="duathlon-board" data-phase={s.phase} data-leg={s.leg} data-progress={Math.floor(s.progress * 100)} data-meet={s.meet} data-time={Math.floor(s.time)}>
      <Hud items={[['Meet', s.meet], ['Leg', ['🏃 Run', '🚴 Bike', '🏃 Run'][s.leg]], ['Progress', `${Math.floor(s.progress * 100)}%`], ['Stamina', Math.floor(s.stamina)], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Duathlon game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Start meet</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={() => { sRef.current = fresh(s.meet + 1); sync(); }}>Next meet ▶</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <button type="button" className="btn-primary !px-10 !py-4 text-lg" onPointerDown={() => tap(-1)}>◀ Left</button>
        <button type="button" className="btn-secondary !px-7 !py-4" onClick={action}>⚡ Transition (Space)</button>
        <button type="button" className="btn-primary !px-10 !py-4 text-lg" onPointerDown={() => tap(1)}>Right ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ steadily — frantic mashing drains stamina and slows you. Green transition = −4s!</p>
    </div>
  );
}
