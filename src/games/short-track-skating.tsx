import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Short Track Skating: pack racing on the tight 111 m oval. Alternate ◀ ▶ strides in rhythm —
// a steady ~0.38 s beat builds speed and combo — lean into the two
// banked turns with ▲ (crossover strides there are extra fast), and
// don't let centrifugal force shove you into the outer pads.
// Two 500 m finals vs three rivals in a pack — draft, dodge contact, fastest total takes gold.
const W = 720, H = 460, DIST = 500;
interface Rival { name: string; emoji: string; dist: number; speed: number; pace: number; total: number; finish: number }
interface S {
  phase: 'ready' | 'race' | 'paused' | 'heatDone' | 'over';
  heat: number; dist: number; speed: number; time: number; lane: number; lean: number;
  lastSide: number; lastStride: number; combo: number; bestCombo: number; strides: number; perfects: number;
  times: number[]; total: number; rivals: Rival[]; keys: Set<string>; touchLean: number; msg: string; place: number;
}
const freshRivals = (): Rival[] => [
  { name: 'Mia', emoji: '⛸️', dist: 0, speed: 0, pace: 13.4, total: 0, finish: 0 },
  { name: 'Leo', emoji: '🛼', dist: 0, speed: 0, pace: 13.0, total: 0, finish: 0 },
  { name: 'Zoe', emoji: '⛸️', dist: 0, speed: 0, pace: 12.6, total: 0, finish: 0 },
];
const fresh = (): S => ({
  phase: 'ready', heat: 1, dist: 0, speed: 0, time: 0, lane: 0, lean: 0,
  lastSide: 0, lastStride: 0, combo: 0, bestCombo: 0, strides: 0, perfects: 0,
  times: [], total: 0, rivals: freshRivals(), keys: new Set(), touchLean: 0, place: 0,
  msg: '⛸️ Short track final! Pack racing — Alternate ◀ ▶ strides on a steady beat, hold ▲ to lean into the turns.',
});
// Two turns per 500 m lap: 90–190 m and 340–440 m. Returns curve strength 0..1.
const curveAt = (d: number) => {
  const inTurn = (a: number, b: number) => (d > a && d < b ? Math.sin(((d - a) / (b - a)) * Math.PI) : 0);
  return Math.max(inTurn(90, 190), inTurn(340, 440));
};
export default function ShortTrackSkating() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('short-track-skating'); const s = ref.current;

  const startHeat = (cur: S) => {
    cur.phase = 'race'; cur.dist = 0; cur.speed = 2; cur.time = 0; cur.lane = 0; cur.lean = 0;
    cur.lastSide = 0; cur.lastStride = 0; cur.combo = 0; cur.strides = 0; cur.perfects = 0;
    cur.rivals.forEach((r) => { r.dist = 0; r.speed = 2; r.finish = 0; });
    cur.msg = `🔫 Final ${cur.heat}/2 — GO! Alternate ◀ ▶, find the rhythm!`;
  };
  const start = () => { const cur = fresh(); startHeat(cur); ref.current = cur; sync(); };
  const stride = (side: number) => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'heatDone') { cur.heat++; startHeat(cur); sync(); return; }
    if (cur.phase !== 'race') return;
    const now = performance.now();
    if (side === cur.lastSide) { cur.combo = 0; cur.msg = '⚠️ Same foot twice — alternate ◀ ▶!'; sync(); return; }
    const gap = cur.lastStride ? (now - cur.lastStride) / 1000 : 0.38;
    if (gap < 0.16) return; // too frantic to count as a stride
    cur.lastSide = side; cur.lastStride = now; cur.strides++;
    const curve = curveAt(cur.dist);
    const crossover = curve > 0.35 && cur.lean > 0.4;
    // Rhythm: ideal beat 0.38 s; perfect within ±0.07 s.
    const err = Math.abs(gap - 0.38);
    let gain: number;
    if (err <= 0.07) {
      cur.combo++; cur.perfects++;
      gain = 1.05 + Math.min(0.5, cur.combo * 0.05);
      cur.msg = crossover ? `🔀 Crossover! Perfect rhythm ×${cur.combo} — flying through the turn!` : `🎵 Perfect stride ×${cur.combo}!`;
      sfx.score();
    } else if (err <= 0.16) {
      gain = 0.72; cur.msg = crossover ? '🔀 Crossover stride — lean harder for more!' : 'Good stride — settle into the beat…';
      sfx.click();
    } else {
      cur.combo = 0; gain = 0.42;
      cur.msg = gap < 0.38 ? '🐇 Too rushed — glide a touch longer between strides.' : '🐢 Too slow — quicken the beat!';
      sfx.hit();
    }
    if (crossover) gain *= 1.35;
    cur.speed = Math.min(16.5, cur.speed + gain);
    cur.bestCombo = Math.max(cur.bestCombo, cur.combo);
    sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') stride(-1);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') stride(1);
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'race', (dt) => {
    const cur = ref.current;
    cur.time += dt;
    const k = cur.keys;
    const leanIn = (k.has('arrowup') || k.has('w') || k.has(' ')) ? 1 : 0;
    const driftOut = (k.has('arrowdown') || k.has('s')) ? 1 : 0;
    cur.lean += ((leanIn + cur.touchLean - driftOut) - cur.lean) * Math.min(1, dt * 6);
    cur.lean = Math.max(-1, Math.min(1, cur.lean));
    const curve = curveAt(cur.dist);
    // Centrifugal force pushes you wide in turns; leaning holds the line.
    cur.lane += (curve * cur.speed * 0.028 - cur.lean * 0.85) * dt;
    if (cur.lane > 1) {
      cur.lane = 1;
      if (curve > 0.3 && cur.speed > 9) { cur.speed *= 0.9; cur.combo = 0; cur.msg = '🧊 Wide into the pads! Hold ▲ to lean through the turn!'; sfx.hit(); }
    }
    if (cur.lane < -1) { cur.lane = -1; cur.speed *= 0.985; }
    // Glide drag + turn scrub when not leaning
    cur.speed -= cur.speed * 0.11 * dt + curve * Math.max(0, 0.5 - cur.lean) * 1.6 * dt;
    cur.speed = Math.max(2.2, cur.speed);
    cur.dist += cur.speed * dt;
    for (const r of cur.rivals) {
      if (r.finish) continue;
      const target = r.pace * (0.94 + 0.1 * Math.sin(cur.time * 0.7 + r.pace)) + cur.heat * 0.15;
      r.speed += (target - r.speed) * dt * 0.5;
      r.dist += r.speed * dt;
      if (r.dist >= DIST) { r.finish = cur.time; r.total += cur.time; }
    }
    if (cur.dist >= DIST) {
      const t = cur.time;
      cur.times.push(t); cur.total += t;
      for (const r of cur.rivals) if (!r.finish) { r.finish = t + (DIST - r.dist) / Math.max(6, r.speed); r.total += r.finish; }
      if (cur.heat >= 2) {
        cur.phase = 'over';
        cur.place = cur.rivals.filter((r) => r.total < cur.total).length + 1;
        const score = Math.max(50, Math.round(2600 - cur.total * 22) + (cur.place === 1 ? 600 : cur.place === 2 ? 300 : cur.place === 3 ? 150 : 0) + cur.bestCombo * 10);
        submit(score);
        cur.msg = `🏁 ${cur.place}${['st', 'nd', 'rd', 'th'][cur.place - 1]}! Total ${cur.total.toFixed(2)}s over 2 heats (best combo ×${cur.bestCombo}). Score ${score}.`;
        if (cur.place <= 2) sfx.win(); else sfx.over();
      } else {
        cur.phase = 'heatDone';
        const heatPlace = cur.rivals.filter((r) => r.finish < t).length + 1;
        cur.msg = `Heat 1: ${t.toFixed(2)}s (${heatPlace}${['st', 'nd', 'rd', 'th'][heatPlace - 1]}), ${cur.perfects} perfect strides. Tap ◀/▶ for heat 2 — total time decides!`;
        sfx.score();
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    g.fillStyle = '#082f49'; g.fillRect(0, 0, W, H);
    g.font = '26px serif'; g.textAlign = 'center';
    for (let i = 0; i < 8; i++) g.fillText('🏟️', 40 + (i % 2) * (W - 80), 60 + i * 52);
    const curve = curveAt(cur.dist);
    const horizon = 118;
    for (let i = 26; i >= 0; i--) {
      const d = cur.dist + i * 9;
      const c = curveAt(d);
      const scale = 1 - i / 30;
      const y = horizon + (H - horizon) * Math.pow(1 - i / 27, 1.6);
      const halfW = 70 + scale * 240;
      const cx = W / 2 - c * 150 * (i / 27); // track bends left in turns
      g.fillStyle = i % 2 ? '#f0f9ff' : '#e0f2fe';
      g.fillRect(cx - halfW, y, halfW * 2, (H - horizon) / 15);
      // lane lines + crossover zone tint in turns
      g.fillStyle = c > 0.35 ? 'rgba(59,130,246,0.35)' : 'rgba(125,211,252,0.5)';
      g.fillRect(cx - halfW / 3, y, 4, (H - horizon) / 15);
      g.fillRect(cx + halfW / 3, y, 4, (H - horizon) / 15);
      g.fillStyle = '#dc2626'; g.fillRect(cx - halfW - 10, y, 10, (H - horizon) / 15); // inner blocks
      g.fillStyle = '#f59e0b'; g.fillRect(cx + halfW, y, 12, (H - horizon) / 15); // outer pads
      if (Math.floor(d / 100) !== Math.floor((d - 9) / 100) && d <= DIST + 9) {
        g.fillStyle = '#0369a1'; g.font = 'bold 15px sans-serif';
        g.fillText(`${Math.min(DIST, Math.ceil(d / 100) * 100)}m`, cx, y + 4);
      }
    }
    // rivals positioned by distance gap
    cur.rivals.forEach((r, i) => {
      const gap = r.dist - cur.dist;
      if (gap < -30 || gap > 90) return;
      const y = H - 96 - gap * 2.6;
      const x = W / 2 + (i - 1) * 120 - curve * 40 + Math.sin(cur.time * 6 + i * 2) * 8;
      g.font = '40px serif'; g.fillText(r.emoji, x, y);
      g.fillStyle = '#0c4a6e'; g.font = 'bold 13px sans-serif'; g.fillText(r.name, x, y + 20);
    });
    // you
    const sx = W / 2 + cur.lane * 225, sy = H - 92;
    g.save();
    g.translate(sx, sy);
    g.rotate(-cur.lean * 0.38 - curve * 0.12);
    g.font = '54px serif'; g.fillText('⛸️', 0, 18);
    g.restore();
    g.fillStyle = '#7c2d12'; g.font = 'bold 14px sans-serif';
    g.fillText('YOU', sx, sy + 42);
    if (cur.combo >= 3) { g.fillStyle = '#b45309'; g.font = 'bold 20px sans-serif'; g.fillText(`🎵 combo ×${cur.combo}`, sx, sy - 52); }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Final ${cur.heat}/2 · ${Math.min(DIST, Math.floor(cur.dist))}m / ${DIST}m · ${Math.round(cur.speed * 3.6)} km/h`, 18, 30);
    g.textAlign = 'right';
    g.fillText(`⏱️ ${cur.time.toFixed(2)}s · total ${cur.total.toFixed(2)}s`, W - 18, 30);
    g.textAlign = 'center'; g.font = 'bold 15px sans-serif';
    g.fillStyle = curve > 0.35 ? '#fbbf24' : 'rgba(255,255,255,0.75)';
    g.fillText(curve > 0.35 ? '🔀 TURN — hold ▲ lean + crossover strides!' : '— straight — rhythm strides ◀ ▶', W / 2, 56);
    if (cur.phase === 'heatDone' || cur.phase === 'over') {
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = 'bold 25px sans-serif';
      g.fillText(cur.phase === 'over' ? '🏁 Final standings (total time)' : 'Heat 1 complete', W / 2, 164);
      g.font = '18px sans-serif';
      const rows: [string, number][] = [['You', cur.total], ...cur.rivals.map((r) => [r.name, r.total] as [string, number])];
      rows.sort((a, b) => a[1] - b[1]).forEach((r, i) => g.fillText(`${i + 1}. ${r[0]} — ${r[1].toFixed(2)}s`, W / 2, 208 + i * 34));
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const stridePad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); stride(side); },
  });
  const leanPad = {
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touchLean = 1; },
    onPointerUp: () => { ref.current.touchLean = 0; },
    onPointerLeave: () => { ref.current.touchLean = 0; },
  };
  return (
    <div data-testid="short-track-skating-board" data-phase={s.phase} data-heat={s.heat} data-dist={Math.floor(s.dist)} data-total={s.total.toFixed(2)} data-speed={Math.round(s.speed * 3.6)} data-combo={s.combo} data-perfects={s.perfects} data-place={s.place}>
      <Hud items={[['Heat', `${s.heat}/2`], ['Distance', `${Math.min(DIST, Math.floor(s.dist))}m`], ['Speed', `${Math.round(s.speed * 3.6)} km/h`], ['Combo', `×${s.combo}`], ['Total', `${s.total.toFixed(2)}s`], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'race'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'race') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Speed skating oval game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>⛸️ Start final 1</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Race again ▶</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <button type="button" aria-label="Left stride" className="btn-primary !px-8 !py-4 text-lg" {...stridePad(-1)}>◀ Stride</button>
        <button type="button" aria-label="Lean into turn" className="btn-secondary !px-8 !py-4 text-lg" {...leanPad}>▲ Lean</button>
        <button type="button" aria-label="Right stride" className="btn-primary !px-8 !py-4 text-lg" {...stridePad(1)}>Stride ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ on a steady ~0.38s beat for perfect strides &amp; combo · hold ▲/Space to lean into turns, crossover strides there are 35% stronger · 2 heats of 500m, total time vs Mia, Leo &amp; Zoe</p>
    </div>
  );
}
