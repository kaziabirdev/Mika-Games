import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Hammer Throw: four spins in the cage (alternate taps), stop the
// angle near 44°, release inside the sector — too wide and the hammer
// smashes the cage netting. Six throws vs a CPU rival.
type Phase = 'ready' | 'spin' | 'angle' | 'release' | 'flight' | 'judged' | 'paused' | 'over';
interface S {
  phase: Phase; prev: Phase; throwNo: number; spin: number; lastTap: string; spinT: number; turns: number;
  angle: number; angleDir: number; rel: number; relDir: number;
  dist: number; bestThrow: number; cpuBest: number; foul: boolean; flightT: number;
  msg: string; results: string[];
}
const fresh = (): S => ({ phase: 'ready', prev: 'ready', throwNo: 1, spin: 0, lastTap: '', spinT: 0, turns: 0,
  angle: 10, angleDir: 1, rel: 0, relDir: 1, dist: 0, bestThrow: 0, cpuBest: 0, foul: false, flightT: 0,
  results: [], msg: 'Six throws. Alternate ◀ ▶ through four spins, stop near 44°, release in the sector!' });
export default function HammerThrow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('hammer-throw');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const beginThrow = () => {
    const cur = sRef.current;
    cur.phase = 'spin'; cur.spin = 0; cur.lastTap = ''; cur.spinT = 3.4; cur.turns = 0;
    cur.foul = false; cur.dist = 0;
    cur.msg = `Throw ${cur.throwNo}/6 — alternate ◀ ▶ to spin the hammer up!`;
    sync();
  };
  const start = () => { sRef.current = fresh(); beginThrow(); };
  const stopNeedle = () => {
    const cur = sRef.current;
    if (cur.phase === 'angle') {
      cur.phase = 'release'; cur.rel = 0; cur.relDir = 1;
      cur.msg = `Angle ${Math.round(cur.angle)}°. Release in the green sector — outside smashes the cage!`;
      sfx.click(); sync();
    } else if (cur.phase === 'release') {
      const inSector = cur.rel >= 42 && cur.rel <= 82;
      cur.foul = !inSector;
      const relQuality = 1 - Math.abs(cur.rel - 62) / 62;
      const angleQuality = Math.max(0.3, 1 - Math.abs(cur.angle - 44) / 62);
      const spinQuality = 0.45 + Math.min(1, cur.spin / 100) * 0.55;
      cur.dist = cur.foul ? 0 : Math.round((38 + 42 * angleQuality * spinQuality * Math.max(0.5, relQuality)) * 100) / 100;
      cur.phase = 'flight'; cur.flightT = 0;
      cur.msg = cur.foul ? '🚩 FOUL! Hammer into the cage netting!' : 'Hammer away…';
      sfx.click(); sync();
    }
  };
  useKeys((e) => {
    const cur = sRef.current;
    if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (e.key === ' ' && cur.phase === 'ready') { start(); return; }
    if (cur.phase === 'spin' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if (cur.lastTap !== e.key) { cur.spin = Math.min(100, cur.spin + 6); cur.lastTap = e.key; cur.turns += 0.25; }
      sync();
    }
    if (e.key === ' ' && (cur.phase === 'angle' || cur.phase === 'release')) stopNeedle();
  });
  useRaf(s.phase !== 'ready' && s.phase !== 'paused' && s.phase !== 'over' && s.phase !== 'judged', (dt) => {
    const cur = sRef.current;
    if (cur.phase === 'spin') {
      cur.spinT -= dt;
      cur.spin = Math.max(0, cur.spin - dt * 5);
      if (cur.spinT <= 0) {
        cur.phase = 'angle'; cur.angle = 8; cur.angleDir = 1;
        cur.msg = `${cur.turns.toFixed(0)} turns, spin ${Math.round(cur.spin)}%! Stop the angle near 44°.`;
      }
    } else if (cur.phase === 'angle') {
      cur.angle += cur.angleDir * dt * 70;
      if (cur.angle > 74) { cur.angle = 74; cur.angleDir = -1; }
      if (cur.angle < 5) { cur.angle = 5; cur.angleDir = 1; }
    } else if (cur.phase === 'release') {
      cur.rel += cur.relDir * dt * 118;
      if (cur.rel >= 100) { cur.rel = 100; stopNeedle(); }
    } else if (cur.phase === 'flight') {
      cur.flightT += dt;
      if (cur.flightT > 1.7) {
        const cpu = Math.round((58 + Math.random() * 20) * 100) / 100;
        cur.cpuBest = Math.max(cur.cpuBest, cpu);
        cur.bestThrow = Math.max(cur.bestThrow, cur.dist);
        cur.results.push(cur.foul ? 'FOUL' : `${cur.dist.toFixed(2)}m`);
        cur.phase = cur.throwNo >= 6 ? 'over' : 'judged';
        cur.msg = cur.foul
          ? `Foul. CPU threw ${cpu.toFixed(2)}m. Best: you ${cur.bestThrow.toFixed(2)}m vs CPU ${cur.cpuBest.toFixed(2)}m.`
          : `📏 ${cur.dist.toFixed(2)}m! CPU threw ${cpu.toFixed(2)}m. Best: you ${cur.bestThrow.toFixed(2)}m vs CPU ${cur.cpuBest.toFixed(2)}m.`;
        if (cur.phase === 'over') {
          submit(Math.round(cur.bestThrow * 14) + (cur.bestThrow > cur.cpuBest ? 300 : 0));
          (cur.bestThrow > cur.cpuBest ? sfx.win : sfx.over)();
        } else sfx.score();
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current; const W = 720, H = 360;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#fda4af'); grad.addColorStop(0.58, '#fed7aa'); grad.addColorStop(0.59, '#65a30d'); grad.addColorStop(1, '#3f6212');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(150, 268); g.lineTo(W - 14, 178); g.moveTo(150, 268); g.lineTo(W - 14, 344); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center';
    for (let m = 50; m <= 82; m += 8) {
      const x = 165 + (m - 36) * 11.4;
      if (x < W - 8) { g.fillRect(x, 222, 2, 84); g.fillText(`${m}m`, x, 324); }
    }
    // cage
    g.strokeStyle = 'rgba(30,41,59,.8)'; g.lineWidth = 3;
    g.strokeRect(48, 118, 128, 164);
    g.lineWidth = 1; g.strokeStyle = 'rgba(30,41,59,.35)';
    for (let x = 60; x < 176; x += 14) { g.beginPath(); g.moveTo(x, 118); g.lineTo(x, 282); g.stroke(); }
    for (let y = 132; y < 282; y += 14) { g.beginPath(); g.moveTo(48, y); g.lineTo(176, y); g.stroke(); }
    g.fillStyle = '#1e293b'; g.font = 'bold 11px sans-serif'; g.fillText('CAGE', 112, 110);
    g.strokeStyle = '#f8fafc'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(112, 274, 54, 17, 0, 0, 7); g.stroke();
    // athlete + orbiting hammer
    const spinA = cur.phase === 'spin' ? performance.now() / (330 - cur.spin * 2.5) : 0.8;
    const hx = 112 + Math.cos(spinA) * 52, hy = 228 + Math.sin(spinA) * 26;
    g.strokeStyle = '#334155'; g.lineWidth = 2;
    if (cur.phase === 'spin' || cur.phase === 'angle' || cur.phase === 'release') {
      g.beginPath(); g.moveTo(112, 232); g.lineTo(hx, hy); g.stroke();
      g.font = '24px serif'; g.fillText('🔨', hx, hy + 8);
    }
    g.font = '44px serif'; g.fillText('🏋️', 112, 262);
    if (cur.phase === 'flight' || cur.phase === 'judged' || cur.phase === 'over') {
      const t = Math.min(1, cur.flightT / 1.7);
      const landX = cur.foul ? 178 : 165 + Math.max(0, cur.dist - 36) * 11.4;
      const sx = 150 + (landX - 150) * t;
      const sy = cur.foul ? 210 + t * 40 : 208 - Math.sin(t * Math.PI) * (60 + cur.angle * 1.7) + t * 58;
      g.font = '26px serif'; g.fillText('🔨', sx, sy);
      if (t >= 1 && !cur.foul) { g.font = '20px serif'; g.fillText('🚩', landX, 266); }
      if (t >= 1 && cur.foul) { g.font = '24px serif'; g.fillText('💥', 178, 240); }
    }
    const gauge = (y: number, label: string, val: number, max: number, green: [number, number]) => {
      g.fillStyle = '#1c1917'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left';
      g.fillText(label, 220, y - 6);
      g.fillStyle = '#e7e5e4'; g.fillRect(220, y, 330, 16);
      g.fillStyle = '#22c55e'; g.fillRect(220 + 330 * green[0] / max, y, 330 * (green[1] - green[0]) / max, 16);
      g.fillStyle = '#dc2626'; g.fillRect(220 + 330 * Math.min(1, val / max) - 3, y - 3, 6, 22);
    };
    if (cur.phase === 'spin') gauge(52, `SPIN ${Math.round(cur.spin)}% · turns ${cur.turns.toFixed(1)}`, cur.spin, 100, [75, 100]);
    if (cur.phase === 'angle') gauge(52, `ANGLE ${Math.round(cur.angle)}° (ideal 44°)`, cur.angle, 78, [39, 49]);
    if (cur.phase === 'release') gauge(52, 'RELEASE — stay inside the green sector!', cur.rel, 100, [42, 82]);
  };
  const tapSide = (side: string) => {
    const cur = sRef.current;
    if (cur.phase === 'spin' && cur.lastTap !== side) { cur.spin = Math.min(100, cur.spin + 6); cur.lastTap = side; cur.turns += 0.25; sync(); }
  };
  return (
    <div data-testid="hammer-board" data-phase={s.phase} data-throw={s.throwNo} data-best-throw={s.bestThrow} data-cpu-best={s.cpuBest} data-dist={s.dist}>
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
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">
        {s.phase === 'over' ? `🏟️ Final: your best ${s.bestThrow.toFixed(2)}m vs CPU ${s.cpuBest.toFixed(2)}m — ${s.bestThrow > s.cpuBest ? '🏆 GOLD!' : 'CPU takes gold.'} Throws: ${s.results.join(' · ')}` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={360} className="w-full rounded-2xl shadow" aria-label="Hammer Throw game canvas" />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4 text-lg" onPointerDown={() => tapSide('ArrowLeft')}>◀ Spin</button>
        <button type="button" className="btn-primary min-w-0 !py-4 text-lg" onPointerDown={stopNeedle}>🎯 STOP</button>
        <button type="button" className="btn-secondary min-w-0 !py-4 text-lg" onPointerDown={() => tapSide('ArrowRight')}>Spin ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ for spin · Space/tap STOP for angle (~44°) and sector release.</p>
    </div>
  );
}
