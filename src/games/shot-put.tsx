import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Shot Put: spin in the circle (alternate taps to build rotation),
// stop the angle near 42°, release inside the sector before the toe
// board. Six throws vs a CPU rival; best throw wins.
type Phase = 'ready' | 'spin' | 'angle' | 'release' | 'flight' | 'judged' | 'paused' | 'over';
interface S {
  phase: Phase; prev: Phase; throwNo: number; spin: number; lastTap: string; spinT: number;
  angle: number; angleDir: number; rel: number; relDir: number;
  dist: number; bestThrow: number; cpuBest: number; foul: boolean; flightT: number;
  msg: string; results: string[];
}
function fresh(): S {
  return { phase: 'ready', prev: 'ready', throwNo: 1, spin: 0, lastTap: '', spinT: 0,
    angle: 10, angleDir: 1, rel: 0, relDir: 1, dist: 0, bestThrow: 0, cpuBest: 0,
    foul: false, flightT: 0, results: [],
    msg: 'Six throws. Alternate ◀ ▶ to spin fast, stop the angle near 42°, release in the green!' };
}
export default function ShotPut() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('shot-put');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const beginThrow = () => {
    const cur = sRef.current;
    cur.phase = 'spin'; cur.spin = 0; cur.lastTap = ''; cur.spinT = 3;
    cur.foul = false; cur.dist = 0;
    cur.msg = `Throw ${cur.throwNo}/6 — alternate ◀ ▶ to spin up speed!`;
    sync();
  };
  const start = () => { sRef.current = fresh(); beginThrow(); };
  const stopNeedle = () => {
    const cur = sRef.current;
    if (cur.phase === 'angle') {
      cur.phase = 'release'; cur.rel = 0; cur.relDir = 1;
      cur.msg = `Angle ${Math.round(cur.angle)}°. Release in the green — the red end fouls the toe board!`;
      sfx.click(); sync();
    } else if (cur.phase === 'release') {
      const relQuality = cur.rel > 90 ? -1 : 1 - Math.abs(cur.rel - 70) / 70;
      cur.foul = relQuality < 0;
      const angleQuality = Math.max(0.3, 1 - Math.abs(cur.angle - 42) / 60);
      const spinQuality = 0.5 + Math.min(1, cur.spin / 100) * 0.5;
      cur.dist = cur.foul ? 0 : Math.round((9 + 14.5 * angleQuality * spinQuality * Math.max(0.45, relQuality)) * 100) / 100;
      cur.phase = 'flight'; cur.flightT = 0;
      cur.msg = cur.foul ? '🚩 FOUL! Toe over the board!' : 'Shot away…';
      sfx.click(); sync();
    }
  };
  useKeys((e) => {
    const cur = sRef.current;
    if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (e.key === ' ' && cur.phase === 'ready') { start(); return; }
    if (cur.phase === 'spin' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (cur.lastTap !== e.key) { cur.spin = Math.min(100, cur.spin + 7); cur.lastTap = e.key; }
      sync();
    }
    if (e.key === ' ' && (cur.phase === 'angle' || cur.phase === 'release')) stopNeedle();
  });
  useRaf(s.phase !== 'ready' && s.phase !== 'paused' && s.phase !== 'over' && s.phase !== 'judged', (dt) => {
    const cur = sRef.current;
    if (cur.phase === 'spin') {
      cur.spinT -= dt;
      cur.spin = Math.max(0, cur.spin - dt * 6);
      if (cur.spinT <= 0) {
        cur.phase = 'angle'; cur.angle = 8; cur.angleDir = 1;
        cur.msg = `Spin ${Math.round(cur.spin)}%! Stop the angle near 42°.`;
      }
    } else if (cur.phase === 'angle') {
      cur.angle += cur.angleDir * dt * 66;
      if (cur.angle > 72) { cur.angle = 72; cur.angleDir = -1; }
      if (cur.angle < 5) { cur.angle = 5; cur.angleDir = 1; }
    } else if (cur.phase === 'release') {
      cur.rel += cur.relDir * dt * 122;
      if (cur.rel >= 100) { cur.rel = 100; stopNeedle(); }
    } else if (cur.phase === 'flight') {
      cur.flightT += dt;
      if (cur.flightT > 1.4) {
        const cpu = Math.round((15.5 + Math.random() * 6.5) * 100) / 100;
        cur.cpuBest = Math.max(cur.cpuBest, cpu);
        cur.bestThrow = Math.max(cur.bestThrow, cur.dist);
        cur.results.push(cur.foul ? 'FOUL' : `${cur.dist.toFixed(2)}m`);
        cur.phase = cur.throwNo >= 6 ? 'over' : 'judged';
        cur.msg = cur.foul
          ? `Foul. CPU put ${cpu.toFixed(2)}m. Best: you ${cur.bestThrow.toFixed(2)}m vs CPU ${cur.cpuBest.toFixed(2)}m.`
          : `📏 ${cur.dist.toFixed(2)}m! CPU put ${cpu.toFixed(2)}m. Best: you ${cur.bestThrow.toFixed(2)}m vs CPU ${cur.cpuBest.toFixed(2)}m.`;
        if (cur.phase === 'over') {
          submit(Math.round(cur.bestThrow * 40) + (cur.bestThrow > cur.cpuBest ? 300 : 0));
          (cur.bestThrow > cur.cpuBest ? sfx.win : sfx.over)();
        } else sfx.score();
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const W = 720, H = 360;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#bae6fd'); grad.addColorStop(0.62, '#e0f2fe'); grad.addColorStop(0.63, '#84cc16'); grad.addColorStop(1, '#4d7c0f');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    // sector lines
    g.strokeStyle = '#ffffff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(150, 268); g.lineTo(W - 16, 196); g.moveTo(150, 268); g.lineTo(W - 16, 340); g.stroke();
    g.fillStyle = '#ffffff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center';
    for (let m = 10; m <= 24; m += 2) {
      const x = 170 + (m - 8) * 31;
      if (x < W - 10) { g.fillRect(x, 232, 2, 72); g.fillText(`${m}m`, x, 322); }
    }
    // circle + toe board
    g.strokeStyle = '#f8fafc'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(120, 272, 62, 20, 0, 0, 7); g.stroke();
    g.fillStyle = '#dc2626'; g.fillRect(178, 252, 8, 40);
    g.fillStyle = '#7f1d1d'; g.fillText('TOE BOARD', 182, 244);
    const spinAngle = cur.phase === 'spin' ? performance.now() / (320 - cur.spin * 2.4) : 0;
    g.save();
    g.translate(120, 252);
    if (cur.phase === 'spin') g.rotate(Math.sin(spinAngle) * 0.35);
    g.font = '42px serif'; g.fillText('🏋️', 0, 0);
    g.restore();
    if (cur.phase === 'flight' || cur.phase === 'judged' || cur.phase === 'over') {
      const t = Math.min(1, cur.flightT / 1.4);
      const landX = 170 + Math.max(0, cur.dist - 8) * 31;
      const sx = 150 + (landX - 150) * t;
      const sy = 222 - Math.sin(t * Math.PI) * (46 + cur.angle * 1.5) + t * 46;
      g.font = '26px serif'; g.fillText('⚫', sx, sy);
      if (t >= 1 && !cur.foul) { g.font = '20px serif'; g.fillText('🚩', landX, 262); }
    } else if (cur.phase === 'angle' || cur.phase === 'release') {
      const a = cur.angle * Math.PI / 180;
      g.strokeStyle = '#78350f'; g.lineWidth = 3; g.setLineDash([6, 5]);
      g.beginPath(); g.moveTo(140, 226); g.lineTo(140 + Math.cos(a) * 120, 226 - Math.sin(a) * 120); g.stroke(); g.setLineDash([]);
      g.font = '24px serif'; g.fillText('⚫', 140, 226);
    }
    const gauge = (y: number, label: string, val: number, max: number, green: [number, number]) => {
      g.fillStyle = '#1c1917'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left';
      g.fillText(label, 24, y - 6);
      g.fillStyle = '#e7e5e4'; g.fillRect(24, y, 320, 16);
      g.fillStyle = '#22c55e'; g.fillRect(24 + 320 * green[0] / max, y, 320 * (green[1] - green[0]) / max, 16);
      g.fillStyle = '#dc2626'; g.fillRect(24 + 320 * Math.min(1, val / max) - 3, y - 3, 6, 22);
    };
    if (cur.phase === 'spin') gauge(52, `SPIN ${Math.round(cur.spin)}%`, cur.spin, 100, [75, 100]);
    if (cur.phase === 'angle') gauge(52, `ANGLE ${Math.round(cur.angle)}° (ideal 42°)`, cur.angle, 76, [37, 47]);
    if (cur.phase === 'release') gauge(52, 'RELEASE — green is perfect, red end fouls!', cur.rel, 100, [58, 84]);
  };
  const tapSide = (side: string) => {
    const cur = sRef.current;
    if (cur.phase === 'spin' && cur.lastTap !== side) { cur.spin = Math.min(100, cur.spin + 7); cur.lastTap = side; sync(); }
  };
  return (
    <div data-testid="shot-put-board" data-phase={s.phase} data-throw={s.throwNo} data-best-throw={s.bestThrow} data-cpu-best={s.cpuBest} data-dist={s.dist}>
      <Hud items={[['Throw', `${Math.min(6, s.throwNo)}/6`], ['Your best', s.bestThrow ? `${s.bestThrow.toFixed(2)}m` : '—'], ['CPU best', s.cpuBest ? `${s.cpuBest.toFixed(2)}m` : '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'judged' && <button type="button" className="btn-primary" onClick={() => { s.throwNo++; beginThrow(); }}>Next throw</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Throw again</button>}
        {(s.phase === 'spin' || s.phase === 'angle' || s.phase === 'release') && (
          <button type="button" className="btn-secondary" onClick={() => { s.prev = s.phase; s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>
        )}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = s.prev; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-lime-50 px-4 py-2 text-sm font-medium dark:bg-lime-950/40" aria-live="polite">
        {s.phase === 'over' ? `🏟️ Final: your best ${s.bestThrow.toFixed(2)}m vs CPU ${s.cpuBest.toFixed(2)}m — ${s.bestThrow > s.cpuBest ? '🏆 GOLD!' : s.bestThrow === s.cpuBest ? 'Dead heat!' : 'CPU takes gold.'} Throws: ${s.results.join(' · ')}` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={360} className="w-full rounded-2xl shadow" aria-label="Shot Put game canvas" />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4 text-lg" onPointerDown={() => tapSide('ArrowLeft')}>◀ Spin</button>
        <button type="button" className="btn-primary min-w-0 !py-4 text-lg" onPointerDown={stopNeedle}>🎯 STOP</button>
        <button type="button" className="btn-secondary min-w-0 !py-4 text-lg" onPointerDown={() => tapSide('ArrowRight')}>Spin ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ for spin speed · Space/tap STOP for angle (~42°) and release (green zone).</p>
    </div>
  );
}
