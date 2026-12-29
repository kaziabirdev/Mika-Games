import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Decathlon: all ten events over two days — 100m, long jump, shot put,
// high jump, 400m, hurdles, discus, pole vault, javelin, 1500m.
// Running events: alternate ◀ ▶ in rhythm (Space to hurdle). Field
// events: stop the needle in the green for each phase (run-up, plant,
// release…). Every event scores decathlon points vs three CPU rivals;
// most points after the 1500m wins the meet.
const W = 720, H = 420;
interface Ev { name: string; emoji: string; type: 'tap' | 'timing'; stops?: string[]; unit?: string; lo?: number; hi?: number; par?: number }
const EVENTS: Ev[] = [
  { name: '100m Sprint', emoji: '🏃', type: 'tap', par: 11 },
  { name: 'Long Jump', emoji: '🦘', type: 'timing', stops: ['Run-up rhythm', 'Take-off board', 'Landing stretch'], unit: 'm', lo: 5.6, hi: 8.4 },
  { name: 'Shot Put', emoji: '⚫', type: 'timing', stops: ['Glide', 'Release angle', 'Power'], unit: 'm', lo: 11, hi: 17.5 },
  { name: 'High Jump', emoji: '🤸', type: 'timing', stops: ['Curve run', 'Take-off', 'Fosbury arch'], unit: 'm', lo: 1.7, hi: 2.2 },
  { name: '400m', emoji: '🏃‍♂️', type: 'tap', par: 52 },
  { name: '110m Hurdles', emoji: '🚧', type: 'tap', par: 15 },
  { name: 'Discus', emoji: '🥏', type: 'timing', stops: ['Spin balance', 'Release angle', 'Power'], unit: 'm', lo: 32, hi: 52 },
  { name: 'Pole Vault', emoji: '🎋', type: 'timing', stops: ['Run-up', 'Plant', 'Swing & clear'], unit: 'm', lo: 3.8, hi: 5.4 },
  { name: 'Javelin', emoji: '🏹', type: 'timing', stops: ['Run-up', 'Release angle', 'Power'], unit: 'm', lo: 48, hi: 76 },
  { name: '1500m', emoji: '🏃‍♀️', type: 'tap', par: 265 },
];
interface S {
  phase: 'ready' | 'play' | 'paused' | 'eventDone' | 'over'; meet: number;
  event: number; points: number[]; cpu: number[][]; // cpu[3][events]
  progress: number; cpuProgress: number; stamina: number; lastSide: number; lastTap: number; tapRate: number;
  time: number; needle: number; needleDir: number; stopIdx: number; qualities: number[];
  hurdleNext: number; msg: string; lastResult: string;
}
const fresh = (meet = 1): S => ({
  phase: 'play', meet, event: 0, points: [], cpu: [[], [], []],
  progress: 0, cpuProgress: 0, stamina: 100, lastSide: 0, lastTap: 0, tapRate: 0,
  time: 0, needle: 0, needleDir: 1, stopIdx: 0, qualities: [], hurdleNext: 18,
  msg: `Meet ${meet}, Day 1 — Event 1: 100m Sprint. Alternate ◀ ▶ fast!`,
  lastResult: '',
});
const cpuPointsFor = (meet: number) => Math.round(600 + Math.random() * 300 + meet * 18);

export default function Decathlon() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('decathlon');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const ev = EVENTS[Math.min(9, s.event)];
  const total = s.points.reduce((a, b) => a + b, 0);
  const cpuTotals = s.cpu.map((c) => c.reduce((a, b) => a + b, 0));

  const finishEvent = (cur: S, quality: number, detail: string) => {
    const pts = Math.round(380 + quality * 640);
    cur.points.push(pts);
    for (let i = 0; i < 3; i++) cur.cpu[i].push(cpuPointsFor(cur.meet));
    cur.lastResult = `${EVENTS[cur.event].emoji} ${EVENTS[cur.event].name}: ${detail} = ${pts} pts`;
    if (cur.event >= 9) {
      cur.phase = 'over';
      const myTotal = cur.points.reduce((a, b) => a + b, 0);
      const rivals = cur.cpu.map((c) => c.reduce((a, b) => a + b, 0));
      const place = 1 + rivals.filter((t) => t > myTotal).length;
      cur.msg = place === 1
        ? `🏆 DECATHLON CHAMPION! ${myTotal} points — gold medal!`
        : `🏁 Finished ${place}${place === 2 ? 'nd' : place === 3 ? 'rd' : 'th'} with ${myTotal} points (best rival ${Math.max(...rivals)}).`;
      submit(myTotal);
      if (place === 1) sfx.win(); else sfx.over();
    } else {
      cur.phase = 'eventDone';
      cur.msg = `${cur.lastResult}. Next: ${EVENTS[cur.event + 1].emoji} ${EVENTS[cur.event + 1].name}.`;
      sfx.score();
    }
    draw(); sync();
  };
  const nextEvent = () => {
    const cur = sRef.current;
    cur.event++;
    cur.progress = 0; cur.cpuProgress = 0; cur.stamina = 100; cur.tapRate = 0;
    cur.time = 0; cur.needle = 0; cur.needleDir = 1; cur.stopIdx = 0; cur.qualities = [];
    cur.hurdleNext = 18; cur.phase = 'play';
    const e = EVENTS[cur.event];
    cur.msg = `${cur.event === 5 ? 'Day 2 — ' : ''}Event ${cur.event + 1}: ${e.emoji} ${e.name}. ${e.type === 'tap' ? 'Alternate ◀ ▶ in rhythm!' + (e.name.includes('Hurdles') ? ' Space at each hurdle!' : '') : `Stop the needle in the green: ${e.stops!.join(' → ')}.`}`;
    sync();
  };

  const tap = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || EVENTS[cur.event].type !== 'tap') return;
    const now = performance.now();
    const gap = now - cur.lastTap;
    if (side !== cur.lastSide && gap > 70) {
      cur.lastSide = side; cur.lastTap = now;
      const quality = gap < 130 ? 0.45 : gap < 460 ? 1 : 0.65;
      cur.tapRate = Math.min(1, cur.tapRate + 0.3 * quality);
      if (gap < 130) cur.stamina = Math.max(0, cur.stamina - 1.4);
      sfx.click();
    }
    sync();
  };
  const action = () => {
    const cur = sRef.current;
    if (cur.phase === 'eventDone') { nextEvent(); return; }
    if (cur.phase !== 'play') return;
    const e = EVENTS[cur.event];
    if (e.type === 'timing') {
      const quality = Math.max(0, 1 - Math.abs(cur.needle - 0.5) * 2);
      cur.qualities.push(quality);
      cur.stopIdx++;
      cur.needle = 0; cur.needleDir = 1;
      sfx[quality > 0.8 ? 'score' : 'click']();
      if (cur.stopIdx >= e.stops!.length) {
        const avg = cur.qualities.reduce((a, b) => a + b, 0) / cur.qualities.length;
        const value = e.lo! + avg * (e.hi! - e.lo!);
        finishEvent(cur, avg, `${value.toFixed(2)}${e.unit}`);
        return;
      }
      cur.msg = `${e.stops![cur.stopIdx - 1]} ${quality > 0.85 ? 'perfect! ✨' : quality > 0.6 ? 'good.' : 'shaky…'} Now: ${e.stops![cur.stopIdx]} — Space in the green!`;
    } else if (e.name.includes('Hurdles')) {
      if (Math.abs(cur.progress - cur.hurdleNext) < 7) {
        cur.tapRate = Math.min(1, cur.tapRate + 0.25);
        cur.msg = '🚧 Clean hurdle clearance!';
        sfx.score();
      } else {
        cur.tapRate = Math.max(0, cur.tapRate - 0.3);
        cur.msg = '💥 Clipped a hurdle — rhythm broken!';
        sfx.hit();
      }
      cur.hurdleNext += 16;
    }
    sync();
  };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      if (e.key === 'ArrowLeft' || e.key === 'a') tap(-1);
      else if (e.key === 'ArrowRight' || e.key === 'd') tap(1);
      else if (e.key === ' ') action();
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const e = EVENTS[cur.event];
    cur.time += dt;
    if (e.type === 'timing') {
      cur.needle += cur.needleDir * dt * (1.25 + cur.stopIdx * 0.35 + cur.meet * 0.06);
      if (cur.needle > 1) { cur.needle = 1; cur.needleDir = -1; }
      if (cur.needle < 0) { cur.needle = 0; cur.needleDir = 1; }
    } else {
      cur.tapRate = Math.max(0, cur.tapRate - dt * 0.5);
      const stam = cur.stamina > 22 ? 1 : 0.5;
      const pace = (100 / (e.par! * 0.62)) * cur.tapRate * stam; // %/s at full rhythm
      cur.progress += pace * dt;
      cur.stamina = Math.max(0, Math.min(100, cur.stamina + (cur.tapRate > 0.78 ? -dt * 3.4 : dt * 2.6)));
      cur.cpuProgress += (100 / (e.par! * 0.66)) * (0.9 + cur.meet * 0.02) * dt;
      if (e.name.includes('Hurdles') && cur.progress > cur.hurdleNext + 9) {
        cur.tapRate = Math.max(0, cur.tapRate - 0.35);
        cur.msg = '💥 Smashed through a hurdle!';
        cur.hurdleNext += 16;
        sfx.hit();
      }
      if (cur.progress >= 100) {
        const quality = Math.max(0.15, Math.min(1, (e.par! * 0.62) / Math.max(1, cur.time)));
        finishEvent(cur, quality, `${(e.par! * (0.62 / quality)).toFixed(1)}s`);
        return;
      }
      if (cur.time > e.par! * 1.5) { finishEvent(cur, 0.18, 'well off the pace'); return; }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const e = EVENTS[Math.min(9, cur.event)];
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#38bdf8'); sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.font = '34px serif'; ctx.fillText('🏟️', 60, 52);
    ctx.fillStyle = '#b45309'; ctx.fillRect(0, H - 130, W, 130);
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, H - 104 + i * 30); ctx.lineTo(W, H - 104 + i * 30); ctx.stroke(); }
    ctx.font = 'bold 17px system-ui'; ctx.fillStyle = '#0c2d48'; ctx.textAlign = 'left';
    ctx.fillText(`Event ${Math.min(10, cur.event + 1)}/10 · ${e.emoji} ${e.name} · Total ${cur.points.reduce((a, b) => a + b, 0)} pts`, 16, 30);
    // event chips
    EVENTS.forEach((ev2, i) => {
      ctx.font = '19px serif';
      ctx.globalAlpha = i < cur.points.length ? 1 : i === cur.event ? 1 : 0.35;
      ctx.fillText(ev2.emoji, 30 + i * 38, 62);
      ctx.globalAlpha = 1;
      if (i < cur.points.length) { ctx.font = 'bold 10px system-ui'; ctx.fillStyle = '#166534'; ctx.fillText(String(cur.points[i]), 30 + i * 38, 78); ctx.fillStyle = '#0c2d48'; }
    });
    if (e.type === 'tap') {
      const x = 60 + (Math.min(100, cur.progress) / 100) * (W - 140);
      const cx = 60 + (Math.min(100, cur.cpuProgress) / 100) * (W - 140);
      ctx.font = '52px serif'; ctx.textAlign = 'center';
      ctx.fillText(e.emoji, x, H - 118);
      ctx.font = '38px serif'; ctx.fillText('🏃', cx, H - 62);
      ctx.fillText('🏁', W - 52, H - 104);
      if (e.name.includes('Hurdles')) {
        ctx.font = '34px serif';
        for (let hPct = 18; hPct < 100; hPct += 16) ctx.fillText('🚧', 60 + (hPct / 100) * (W - 140), H - 104);
      }
      ctx.textAlign = 'left'; ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#fff';
      ctx.fillText('Stamina', 16, H - 142);
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(86, H - 154, 180, 13);
      ctx.fillStyle = cur.stamina > 22 ? '#22c55e' : '#ef4444';
      ctx.fillRect(86, H - 154, 180 * cur.stamina / 100, 13);
    } else {
      ctx.font = '84px serif'; ctx.textAlign = 'center';
      ctx.fillText(e.emoji, W / 2, 215);
      ctx.font = 'bold 16px system-ui'; ctx.fillStyle = '#0c2d48';
      ctx.fillText(cur.phase === 'play' ? `Phase ${Math.min(cur.stopIdx + 1, e.stops!.length)}/${e.stops!.length}: ${e.stops![Math.min(cur.stopIdx, e.stops!.length - 1)]}` : '', W / 2, 258);
      // needle bar
      ctx.fillStyle = '#475569'; ctx.fillRect(150, 286, W - 300, 26);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(150 + (W - 300) * 0.42, 286, (W - 300) * 0.16, 26);
      ctx.fillStyle = '#facc15'; ctx.fillRect(150 + (W - 300) * cur.needle - 3, 278, 6, 42);
      ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#0c2d48';
      ctx.fillText(cur.qualities.map((q2) => `${Math.round(q2 * 100)}%`).join(' · '), W / 2, 344);
    }
    if (cur.phase === 'over') {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(90, 120, W - 180, 150);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 22px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(cur.msg, W / 2, 185);
      ctx.font = '16px system-ui';
      ctx.fillText(`You ${cur.points.reduce((a, b) => a + b, 0)} · Rivals ${cur.cpu.map((c) => c.reduce((a, b) => a + b, 0)).join(' / ')}`, W / 2, 222);
    }
  };
  useEffect(() => { draw(); });
  return (
    <div data-testid="decathlon-board" data-phase={s.phase} data-event={s.event} data-points={total} data-progress={Math.round(s.progress)}>
      <Hud items={[['Points', total], ['Best', best], ['Event', `${Math.min(10, s.event + 1)}/10 ${ev.emoji}`], ['Rivals', cpuTotals.join(' / ') || '—']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start meet</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Decathlon stadium" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-7 !py-3 text-lg" aria-label="Left stride" onPointerDown={() => tap(-1)}>◀</button>
        <button type="button" className="btn-primary !px-7 !py-3" aria-label="Action" onPointerDown={action}>
          {s.phase === 'eventDone' ? 'Next event ▶' : ev.type === 'timing' ? '🎯 Stop needle' : '🚧 Hurdle'}
        </button>
        <button type="button" className="btn-secondary !px-7 !py-3 text-lg" aria-label="Right stride" onPointerDown={() => tap(1)}>▶</button>
      </div>
      {s.points.length > 0 && (
        <p className="mt-3 text-center text-xs opacity-75">
          {EVENTS.slice(0, s.points.length).map((e2, i) => `${e2.emoji} ${s.points[i]}`).join(' · ')} — Total <b>{total}</b>
        </p>
      )}
      <p className="mt-2 text-center text-xs opacity-60">Running: alternate ◀ ▶ steady (mashing drains stamina) · Field: Space stops the needle in the green, phase by phase.</p>
    </div>
  );
}
