import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Javelin: build run-up speed by alternating taps, stop the angle needle
// near 36°, release before the foul line. Six throws vs a CPU rival, wind
// helps or hurts. Best throw counts.
type Phase = 'ready' | 'runup' | 'angle' | 'release' | 'flight' | 'judged' | 'paused' | 'over';
interface S {
  phase: Phase; prev: Phase; throwNo: number; speed: number; lastTap: string; runT: number;
  angle: number; angleDir: number; rel: number; relDir: number; wind: number;
  dist: number; bestThrow: number; cpuBest: number; cpuThrows: number[]; foul: boolean;
  flightT: number; msg: string; results: string[];
}
function fresh(): S {
  return { phase: 'ready', prev: 'ready', throwNo: 1, speed: 0, lastTap: '', runT: 0, angle: 8, angleDir: 1,
    rel: 0, relDir: 1, wind: 0, dist: 0, bestThrow: 0, cpuBest: 0, cpuThrows: [], foul: false, flightT: 0,
    msg: 'Six throws. Alternate ◀ ▶ fast to build speed, stop the angle near 36°, release before the line!',
    results: [] };
}
export default function Javelin() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('javelin');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const beginThrow = () => {
    const cur = sRef.current;
    cur.phase = 'runup'; cur.speed = 0; cur.lastTap = ''; cur.runT = 3.2;
    cur.wind = Math.round((Math.random() * 6 - 3) * 10) / 10;
    cur.foul = false; cur.dist = 0;
    cur.msg = `Throw ${cur.throwNo}/6 — alternate ◀ ▶ as fast as you can! Wind ${cur.wind > 0 ? '+' : ''}${cur.wind} m/s.`;
    sync();
  };
  const start = () => { sRef.current = fresh(); beginThrow(); };
  const stopNeedle = () => {
    const cur = sRef.current;
    if (cur.phase === 'angle') {
      cur.phase = 'release'; cur.rel = 0; cur.relDir = 1;
      cur.msg = `Angle ${Math.round(cur.angle)}°. Stop the release in the green — past the red is a FOUL!`;
      sfx.click(); sync();
    } else if (cur.phase === 'release') {
      const relQuality = cur.rel > 92 ? -1 : 1 - Math.abs(cur.rel - 72) / 72;
      cur.foul = relQuality < 0;
      const angleQuality = Math.max(0.25, 1 - Math.abs(cur.angle - 36) / 55);
      const speedQuality = 0.55 + Math.min(1, cur.speed / 100) * 0.45;
      cur.dist = cur.foul ? 0 : Math.round((38 + 52 * angleQuality * speedQuality * Math.max(0.4, relQuality) + cur.wind * 1.6) * 100) / 100;
      cur.phase = 'flight'; cur.flightT = 0;
      cur.msg = cur.foul ? '🚩 FOUL! Over the line!' : 'Javelin away…';
      sfx.click(); sync();
    }
  };
  useKeys((e) => {
    const cur = sRef.current;
    if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (e.key === ' ' && cur.phase === 'ready') { start(); return; }
    if (cur.phase === 'runup' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (cur.lastTap !== e.key) { cur.speed = Math.min(100, cur.speed + 7); cur.lastTap = e.key; }
      sync();
    }
    if (e.key === ' ' && (cur.phase === 'angle' || cur.phase === 'release')) stopNeedle();
  });
  useRaf(s.phase !== 'ready' && s.phase !== 'paused' && s.phase !== 'over' && s.phase !== 'judged', (dt) => {
    const cur = sRef.current;
    if (cur.phase === 'runup') {
      cur.runT -= dt;
      cur.speed = Math.max(0, cur.speed - dt * 7);
      if (cur.runT <= 0) {
        cur.phase = 'angle'; cur.angle = 6; cur.angleDir = 1;
        cur.msg = `Speed ${Math.round(cur.speed)}%! Press Space/tap to stop the angle near 36°.`;
      }
    } else if (cur.phase === 'angle') {
      cur.angle += cur.angleDir * dt * 62;
      if (cur.angle > 68) { cur.angle = 68; cur.angleDir = -1; }
      if (cur.angle < 4) { cur.angle = 4; cur.angleDir = 1; }
    } else if (cur.phase === 'release') {
      cur.rel += cur.relDir * dt * 118;
      if (cur.rel >= 100) { cur.rel = 100; stopNeedle(); }
    } else if (cur.phase === 'flight') {
      cur.flightT += dt;
      if (cur.flightT > 1.5) {
        const cpu = Math.round((58 + Math.random() * 26) * 100) / 100;
        cur.cpuThrows.push(cpu);
        cur.cpuBest = Math.max(cur.cpuBest, cpu);
        cur.bestThrow = Math.max(cur.bestThrow, cur.dist);
        cur.results.push(cur.foul ? 'FOUL' : `${cur.dist.toFixed(2)}m`);
        cur.phase = cur.throwNo >= 6 ? 'over' : 'judged';
        cur.msg = cur.foul
          ? `Foul throw. CPU threw ${cpu.toFixed(2)}m. Best: you ${cur.bestThrow.toFixed(2)}m vs CPU ${cur.cpuBest.toFixed(2)}m.`
          : `📏 ${cur.dist.toFixed(2)}m! CPU threw ${cpu.toFixed(2)}m. Best: you ${cur.bestThrow.toFixed(2)}m vs CPU ${cur.cpuBest.toFixed(2)}m.`;
        if (cur.phase === 'over') {
          submit(Math.round(cur.bestThrow * 10) + (cur.bestThrow > cur.cpuBest ? 300 : 0));
          (cur.bestThrow > cur.cpuBest ? sfx.win : sfx.over)();
        } else sfx.score();
      }
    }
    draw();
    sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const W = 720, H = 360;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#7dd3fc'); grad.addColorStop(0.65, '#e0f2fe'); grad.addColorStop(0.66, '#65a30d'); grad.addColorStop(1, '#4d7c0f');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffffcc';
    for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(90 + i * 150, 46 + (i % 2) * 26, 44, 15, 0, 0, 7); g.fill(); }
    // runway + foul line + distance markers
    g.fillStyle = '#d6d3d1'; g.fillRect(30, 252, 300, 34);
    g.fillStyle = '#dc2626'; g.fillRect(326, 244, 6, 50);
    g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#7f1d1d';
    g.fillText('FOUL LINE', 329, 238);
    g.fillStyle = '#ffffff';
    for (let m = 40; m <= 90; m += 10) {
      const x = 332 + (m - 35) * 6.4;
      if (x < W - 8) { g.fillRect(x, 252, 2, 60); g.fillText(`${m}m`, x, 330); }
    }
    const runX = cur.phase === 'runup' ? 60 + (3.2 - cur.runT) / 3.2 * 240 : 300;
    g.font = '40px serif';
    g.fillText('🏃', runX, 252);
    // javelin
    if (cur.phase === 'flight' || cur.phase === 'judged' || cur.phase === 'over') {
      const t = Math.min(1, cur.flightT / 1.5);
      const landX = 332 + Math.max(0, cur.dist - 35) * 6.4;
      const jx = 318 + (landX - 318) * t;
      const jy = 216 - Math.sin(t * Math.PI) * (60 + cur.angle * 1.6) + t * 52;
      g.strokeStyle = '#78350f'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(jx - 26, jy + 10 * (1 - t)); g.lineTo(jx + 26, jy - 10 * (1 - t) + t * 8); g.stroke();
      if (t >= 1 && !cur.foul) { g.font = '22px serif'; g.fillText('🚩', landX, 258); }
    } else {
      g.strokeStyle = '#78350f'; g.lineWidth = 4;
      const a = (cur.phase === 'angle' || cur.phase === 'release' ? cur.angle : 30) * Math.PI / 180;
      g.beginPath(); g.moveTo(runX + 8, 222); g.lineTo(runX + 8 + Math.cos(a) * 62, 222 - Math.sin(a) * 62); g.stroke();
    }
    // gauges
    const gauge = (y: number, label: string, val: number, max: number, green: [number, number]) => {
      g.fillStyle = '#1c1917'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left';
      g.fillText(label, 24, y - 6);
      g.fillStyle = '#e7e5e4'; g.fillRect(24, y, 320, 16);
      g.fillStyle = '#22c55e'; g.fillRect(24 + 320 * green[0] / max, y, 320 * (green[1] - green[0]) / max, 16);
      g.fillStyle = '#dc2626'; g.fillRect(24 + 320 * Math.min(1, val / max) - 3, y - 3, 6, 22);
    };
    if (cur.phase === 'runup') gauge(52, `SPEED ${Math.round(cur.speed)}%`, cur.speed, 100, [75, 100]);
    if (cur.phase === 'angle') gauge(52, `ANGLE ${Math.round(cur.angle)}° (ideal 36°)`, cur.angle, 72, [31, 41]);
    if (cur.phase === 'release') gauge(52, 'RELEASE — green is perfect, red end is a foul!', cur.rel, 100, [60, 86]);
  };
  const tapSide = (side: string) => {
    const cur = sRef.current;
    if (cur.phase === 'runup' && cur.lastTap !== side) { cur.speed = Math.min(100, cur.speed + 7); cur.lastTap = side; sync(); }
  };
  return (
    <div data-testid="javelin-board" data-phase={s.phase} data-throw={s.throwNo} data-best-throw={s.bestThrow} data-cpu-best={s.cpuBest} data-dist={s.dist}>
      <Hud items={[['Throw', `${Math.min(6, s.throwNo)}/6`], ['Your best', s.bestThrow ? `${s.bestThrow.toFixed(2)}m` : '—'], ['CPU best', s.cpuBest ? `${s.cpuBest.toFixed(2)}m` : '—'], ['Wind', `${s.wind > 0 ? '+' : ''}${s.wind} m/s`], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'judged' && <button type="button" className="btn-primary" onClick={() => { s.throwNo++; beginThrow(); }}>Next throw</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Throw again</button>}
        {(s.phase === 'runup' || s.phase === 'angle' || s.phase === 'release') && (
          <button type="button" className="btn-secondary" onClick={() => { s.prev = s.phase; s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>
        )}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = s.prev; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {s.phase === 'over' ? `🏟️ Final: your best ${s.bestThrow.toFixed(2)}m vs CPU ${s.cpuBest.toFixed(2)}m — ${s.bestThrow > s.cpuBest ? '🏆 GOLD!' : s.bestThrow === s.cpuBest ? 'Dead heat!' : 'CPU takes gold.'} Throws: ${s.results.join(' · ')}` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={360} className="w-full rounded-2xl shadow" aria-label="Javelin game canvas" />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4 text-lg" onPointerDown={() => tapSide('ArrowLeft')}>◀ Run</button>
        <button type="button" className="btn-primary min-w-0 !py-4 text-lg" onPointerDown={stopNeedle}>🎯 STOP</button>
        <button type="button" className="btn-secondary min-w-0 !py-4 text-lg" onPointerDown={() => tapSide('ArrowRight')}>Run ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ for speed · Space/tap STOP for angle (~36°) and release (green zone). Tailwind (+) helps!</p>
    </div>
  );
}
