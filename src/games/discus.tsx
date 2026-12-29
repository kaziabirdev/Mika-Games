import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Discus: alternate taps to spin in the circle, stop the angle near
// 36 degrees, then release inside the sector — six throws vs the CPU.
type Phase = 'spin' | 'angle' | 'release' | 'flight' | 'paused' | 'over';
interface S { phase: Phase; prev: Phase; power: number; taps: number; lastKey: string; spinT: number;
  angle: number; angleDir: number; rel: number; relDir: number; wind: number;
  throws: (number | null)[]; cpu: number[]; round: number; msg: string; flight: number; dist: number; }
const fresh = (): S => ({ phase: 'spin', prev: 'spin', power: 0, taps: 0, lastKey: '', spinT: 4,
  angle: 8, angleDir: 1, rel: 0, relDir: 1, wind: 0, throws: [], cpu: [], round: 1, flight: 0, dist: 0,
  msg: 'Alternate ◀ ▶ fast to spin up speed in the circle!' });
export default function Discus() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('discus');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const bestThrow = Math.max(0, ...s.throws.map((t) => t || 0));
  const cpuBest = Math.max(0, ...s.cpu);
  const nextThrow = (cur: S) => {
    if (cur.round >= 6) {
      cur.phase = 'over';
      const mine = Math.max(0, ...cur.throws.map((t) => t || 0));
      const theirs = Math.max(0, ...cur.cpu);
      cur.msg = mine > theirs ? `🏆 Gold! ${mine.toFixed(2)}m beats CPU ${theirs.toFixed(2)}m!`
        : mine === theirs ? `🤝 Dead heat at ${mine.toFixed(2)}m!` : `🥈 Silver — CPU ${theirs.toFixed(2)}m beats your ${mine.toFixed(2)}m.`;
      submit(Math.round(mine * 10) + (mine > theirs ? 500 : 0));
      (mine > theirs ? sfx.win : sfx.over)();
    } else {
      cur.round++;
      Object.assign(cur, { phase: 'spin' as Phase, power: 0, taps: 0, lastKey: '', spinT: 4, angle: 8, angleDir: 1, rel: 0, relDir: 1, flight: 0, dist: 0,
        wind: Math.round((Math.random() * 4 - 2) * 10) / 10, msg: `Throw ${cur.round} of 6 — alternate ◀ ▶ to spin!` });
    }
    sync();
  };
  const finishThrow = (cur: S, dist: number | null) => {
    cur.throws.push(dist);
    const cpuDist = 47 + Math.random() * 15 + cur.round * 0.7;
    cur.cpu.push(Math.random() < 0.12 ? 0 : cpuDist);
    cur.phase = 'flight'; cur.flight = 0; cur.dist = dist || 0;
    cur.msg = dist === null ? '🚫 Foul! Outside the sector lines.'
      : `🥏 ${dist.toFixed(2)}m! CPU throws ${cur.cpu[cur.cpu.length - 1] ? cur.cpu[cur.cpu.length - 1].toFixed(2) + 'm' : 'a foul'}.`;
    (dist === null ? sfx.hit : sfx.score)();
    sync();
  };
  const press = (key: string) => {
    const cur = sRef.current;
    if (cur.phase === 'spin') {
      if ((key === 'left' || key === 'right') && key !== cur.lastKey) {
        cur.lastKey = key; cur.taps++; cur.power = Math.min(100, cur.power + 5.6);
        sfx.click(); sync();
      }
    } else if (cur.phase === 'angle' && key === 'stop') {
      cur.phase = 'release'; cur.rel = 0; cur.relDir = 1;
      cur.msg = `Angle ${Math.round(cur.angle)}° locked — release in the green sector!`;
      sfx.click(); sync();
    } else if (cur.phase === 'release' && key === 'stop') {
      const inSector = cur.rel >= 38 && cur.rel <= 72;
      if (!inSector) { finishThrow(cur, null); return; }
      const angleFactor = 1 - Math.abs(cur.angle - 36) / 90;
      const relFactor = 1 - Math.abs(cur.rel - 55) / 160;
      const dist = (30 + cur.power * 0.42) * angleFactor * relFactor + cur.wind * 0.8;
      finishThrow(cur, Math.max(12, dist));
    }
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') press('left');
      else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') press('right');
      else if (e.key === ' ' || e.key === 'Enter') press('stop');
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  useRaf(s.phase !== 'paused' && s.phase !== 'over', (dt) => {
    const cur = sRef.current;
    if (cur.phase === 'spin') {
      cur.spinT -= dt;
      cur.power = Math.max(0, cur.power - dt * 3.2);
      if (cur.spinT <= 0) {
        cur.phase = 'angle';
        cur.msg = `Power ${Math.round(cur.power)} — stop the angle near 36°!`;
      }
    } else if (cur.phase === 'angle') {
      cur.angle += cur.angleDir * dt * 62;
      if (cur.angle > 68) { cur.angle = 68; cur.angleDir = -1; }
      if (cur.angle < 6) { cur.angle = 6; cur.angleDir = 1; }
    } else if (cur.phase === 'release') {
      cur.rel += cur.relDir * dt * 88;
      if (cur.rel > 100) { cur.rel = 100; cur.relDir = -1; }
      if (cur.rel < 0) { cur.rel = 0; cur.relDir = 1; }
    } else if (cur.phase === 'flight') {
      cur.flight += dt;
      if (cur.flight > 2.1) { nextThrow(cur); }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current; const W = 720, H = 400;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7dd3fc'); grad.addColorStop(0.62, '#dbeafe'); grad.addColorStop(1, '#65a30d');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#84cc16'; g.fillRect(0, H - 92, W, 92);
    // sector lines
    g.strokeStyle = '#fff'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(130, H - 60); g.lineTo(W - 20, H - 150); g.stroke();
    g.beginPath(); g.moveTo(130, H - 60); g.lineTo(W - 20, H - 26); g.stroke();
    // distance arcs
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center';
    [40, 50, 60, 70].forEach((m) => {
      const x = 130 + m * 7.4;
      g.beginPath(); g.moveTo(x, H - 150 + (70 - m)); g.lineTo(x, H - 26); g.stroke();
      g.fillText(`${m}m`, x, H - 8);
    });
    // circle + athlete spinning
    g.strokeStyle = '#fff'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(130, H - 60, 58, 20, 0, 0, 7); g.stroke();
    const spinA = performance.now() / (cur.phase === 'spin' ? Math.max(90, 420 - cur.power * 3.4) : 420);
    g.font = '52px serif';
    g.fillText(cur.phase === 'flight' || cur.phase === 'over' ? '🧍' : '🤸', 130 + Math.sin(spinA) * 8, H - 66);
    if (cur.phase === 'spin' || cur.phase === 'angle' || cur.phase === 'release') {
      g.font = '30px serif';
      g.fillText('🥏', 130 + Math.cos(spinA) * 44, H - 96 + Math.sin(spinA) * 12);
    }
    if (cur.phase === 'flight' && cur.dist > 0) {
      const t = Math.min(1, cur.flight / 1.5);
      const x = 130 + cur.dist * 7.4 * t;
      const y = H - 96 - Math.sin(t * Math.PI) * (90 + cur.angle * 1.6);
      g.font = '34px serif'; g.fillText('🥏', x, y);
      if (t >= 1) { g.font = 'bold 26px sans-serif'; g.fillStyle = '#14532d'; g.fillText(`${cur.dist.toFixed(2)}m`, x, y - 30); }
    }
    if (cur.phase === 'flight' && cur.dist === 0) { g.font = 'bold 34px sans-serif'; g.fillStyle = '#dc2626'; g.fillText('FOUL', W / 2, 90); }
    // meters
    const meter = (y: number, label: string, val: number, good: [number, number]) => {
      g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.roundRect(170, y, 400, 20, 9); g.fill();
      g.fillStyle = '#22c55e'; g.fillRect(170 + good[0] * 4, y, (good[1] - good[0]) * 4, 20);
      g.fillStyle = '#facc15'; g.fillRect(170 + Math.max(0, Math.min(100, val)) * 4 - 3, y - 4, 6, 28);
      g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'right';
      g.fillText(label, 160, y + 15); g.textAlign = 'center';
    };
    meter(26, 'Power', cur.power, [82, 100]);
    meter(56, 'Angle', cur.angle / 68 * 100, [44, 62]);
    meter(86, 'Release', cur.rel, [38, 72]);
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif';
    g.fillText(cur.wind === 0 ? 'Wind calm' : `Wind ${cur.wind > 0 ? '➡️ +' : '⬅️ '}${cur.wind} m/s`, W - 92, 42);
  };
  useEffect(draw, []);
  const restart = () => { sRef.current = fresh(); sync(); };
  return (
    <div data-testid="discus-board" data-phase={s.phase} data-round={s.round} data-best-throw={bestThrow.toFixed(2)} data-cpu-best={cpuBest.toFixed(2)} data-throws={s.throws.length}>
      <Hud items={[['Throw', `${Math.min(6, s.round)}/6`], ['🥏 Your best', bestThrow ? `${bestThrow.toFixed(2)}m` : '—'], ['CPU best', cpuBest ? `${cpuBest.toFixed(2)}m` : '—'], ['Best score', best]]}>
        {s.phase !== 'paused' && s.phase !== 'over' && <button type="button" className="btn-secondary" onClick={() => { s.prev = s.phase; s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = s.prev; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={restart}><Play size={15} /> Throw again</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={400} className="w-full rounded-2xl shadow" aria-label="Discus game canvas" />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" onPointerDown={(e) => { e.preventDefault(); press('left'); }}>◀ Spin</button>
        <button type="button" className="btn-primary min-w-0 !py-4" onPointerDown={(e) => { e.preventDefault(); press('stop'); }}>
          {s.phase === 'angle' ? '🎯 Lock angle' : s.phase === 'release' ? '🥏 Release!' : '⏺ Stop'}
        </button>
        <button type="button" className="btn-secondary min-w-0 !py-4" onPointerDown={(e) => { e.preventDefault(); press('right'); }}>Spin ▶</button>
      </div>
      <div className="mt-3 grid grid-cols-6 gap-1.5 text-center text-xs">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="rounded-lg bg-neutral-100 px-1 py-2 dark:bg-neutral-900">
            <div className="font-bold">#{i + 1}</div>
            <div>{s.throws[i] === undefined ? '—' : s.throws[i] === null ? 'FOUL' : `${s.throws[i]!.toFixed(1)}m`}</div>
            <div className="opacity-60">CPU {s.cpu[i] === undefined ? '—' : s.cpu[i] === 0 ? 'FOUL' : `${s.cpu[i].toFixed(1)}m`}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ to spin · Space locks angle near 36° · Space again releases inside the green sector.</p>
    </div>
  );
}
