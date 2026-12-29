import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Bobsleigh: four-man bob, 630 kg of crew and sled at 150 km/h.
// Sprint-push the sled (alternate ◀ ▶), load in, then the pilot
// steers the D-rings through banked curves. Four heats, total time
// vs three rival crews; fastest total takes the medal.
const W = 720, H = 460;
interface S {
  phase: 'ready' | 'sprint' | 'run' | 'paused' | 'runDone' | 'over';
  run: number; x: number; vx: number; dist: number; speed: number; time: number;
  times: number[]; cpuTotals: number[]; sprint: number; lastSide: number; lastTap: number;
  scrapes: number; keys: Set<string>; touch: number; msg: string; total: number;
}
const TRACK = 1600; // metres (scaled)
const fresh = (): S => ({
  phase: 'ready', run: 1, x: 0, vx: 0, dist: 0, speed: 0, time: 0, times: [],
  cpuTotals: [0, 0, 0], sprint: 0, lastSide: 0, lastTap: 0, scrapes: 0,
  keys: new Set(), touch: 0, msg: 'Alternate ◀ ▶ to sprint-push the four-man bob, then load in!', total: 0,
});
const curveAt = (d: number, run: number) => Math.sin(d * 0.011 + run * 1.7) * 0.85 + Math.sin(d * 0.004 + run) * 0.5;
export default function Bobsleigh() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('bobsleigh');
  const s = ref.current;
  const startRun = (cur: S) => {
    cur.phase = 'sprint'; cur.x = 0; cur.vx = 0; cur.dist = 0; cur.speed = 0; cur.time = 0;
    cur.sprint = 0; cur.scrapes = 0; cur.lastSide = 0;
    cur.msg = `Heat ${cur.run}/4 — PUSH! Alternate ◀ ▶ fast, crew!`;
  };
  const start = () => { const cur = fresh(); startRun(cur); ref.current = cur; sync(); };
  const tap = (side: number) => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'runDone') { cur.run++; startRun(cur); sync(); return; }
    if (cur.phase !== 'sprint') return;
    const now = performance.now();
    if (side !== cur.lastSide && now - cur.lastTap > 70) {
      cur.sprint = Math.min(1, cur.sprint + 0.09);
      cur.lastSide = side; cur.lastTap = now; sfx.click();
      if (cur.sprint >= 1) {
        cur.phase = 'run'; cur.speed = 16 + cur.sprint * 8;
        cur.msg = '🛷 Loaded in at 150 km/h! Pilot steers ◀ ▶ — hug the racing line!';
        sfx.score();
      }
    }
    sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') tap(-1);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') tap(1);
      if (e.key === ' ') tap(ref.current.lastSide === 1 ? -1 : 1);
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'run' || s.phase === 'sprint', (dt) => {
    const cur = ref.current;
    if (cur.phase === 'sprint') {
      cur.time += dt;
      if (cur.time > 4) { // auto-dive with whatever sprint built
        cur.phase = 'run'; cur.speed = 14 + cur.sprint * 10; cur.time = 0;
        cur.msg = '🛷 Away! Four men, one sled — steer the curves!';
      }
      draw(); sync(); return;
    }
    cur.time += dt;
    const k = cur.keys;
    const steer = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    const curve = curveAt(cur.dist, cur.run);
    // centrifugal push + steering
    cur.vx += (steer * 2.0 + curve * cur.speed * 0.06) * dt;
    cur.vx *= Math.pow(0.25, dt);
    cur.x += cur.vx * dt;
    // racing line: inside of curve is faster
    const line = -curve * 0.55;
    const lineBonus = Math.max(0, 1 - Math.abs(cur.x - line)) * 3.2;
    cur.speed += ((31 + cur.run * 0.5 + lineBonus) - cur.speed) * dt * 0.32;
    if (Math.abs(cur.x) > 1) {
      cur.x = Math.sign(cur.x);
      if (Math.abs(cur.vx) > 0.55) { cur.scrapes++; cur.speed *= 0.82; sfx.hit(); cur.msg = '🧊 Wall scrape! Time bleeding!'; }
      cur.vx *= -0.25;
    }
    cur.dist += cur.speed * dt;
    if (cur.dist >= TRACK) {
      const t = cur.time;
      cur.times.push(t); cur.total += t;
      cur.cpuTotals = cur.cpuTotals.map((c, i) => c + 45 + i * 1.1 + Math.random() * 3.0 - cur.run * 0.3);
      if (cur.run >= 4) {
        cur.phase = 'over';
        const place = cur.cpuTotals.filter((c) => c < cur.total).length + 1;
        const score = Math.max(50, Math.round(4200 - cur.total * 10) + (place === 1 ? 600 : place === 2 ? 300 : place === 3 ? 150 : 0));
        submit(score);
        cur.msg = `🏁 ${place}${['st', 'nd', 'rd', 'th'][place - 1]}! Total ${cur.total.toFixed(2)}s over 4 heats. Score ${score}.`;
        if (place <= 2) sfx.win(); else sfx.over();
      } else {
        cur.phase = 'runDone';
        cur.msg = `Heat ${cur.run} done in ${t.toFixed(2)}s (${cur.scrapes} scrapes). Total ${cur.total.toFixed(2)}s — tap ◀/▶ for heat ${cur.run + 1}!`;
        sfx.score();
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    g.fillStyle = '#0c2d48'; g.fillRect(0, 0, W, H);
    g.font = '26px serif'; g.textAlign = 'center';
    for (let i = 0; i < 10; i++) { g.fillText('🌲', 30 + (i % 2) * (W - 60), 50 + i * 44); }
    // track: perspective bands following the curve
    const horizon = 120;
    for (let i = 26; i >= 0; i--) {
      const d = cur.dist + i * 14;
      const curve = curveAt(d, cur.run);
      const scale = 1 - i / 30;
      const y = horizon + (H - horizon) * Math.pow(1 - i / 27, 1.6);
      const halfW = 60 + scale * 230;
      const cx = W / 2 + curve * 130 * (i / 27);
      g.fillStyle = i % 2 ? '#e0f2fe' : '#bae6fd';
      g.fillRect(cx - halfW, y, halfW * 2, (H - horizon) / 16);
      g.fillStyle = '#0369a1';
      g.fillRect(cx - halfW - 8, y, 8, (H - horizon) / 16);
      g.fillRect(cx + halfW, y, 8, (H - horizon) / 16);
      // racing line
      g.fillStyle = 'rgba(34,197,94,0.65)';
      g.fillRect(cx - curve * 0.55 * halfW - 3, y, 6, (H - horizon) / 16);
    }
    // four-man bob: long cowled sled, four helmets in a row
    const sx = W / 2 + cur.x * 215, sy = H - 84;
    g.fillStyle = '#dc2626';
    g.beginPath(); g.ellipse(sx, sy - 8, 92, 30, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#991b1b'; g.fillRect(sx - 92, sy + 8, 184, 8);
    g.font = '30px serif';
    for (let i = 0; i < 4; i++) g.fillText('🪖', sx - 54 + i * 36, sy - 30);
    g.font = 'bold 15px sans-serif'; g.fillStyle = '#fff';
    g.fillText('MIKA-1', sx, sy + 2);
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Heat ${cur.run}/4 · ${Math.floor(cur.dist)}m · ${Math.round(cur.speed * 3.6)} km/h`, 18, 30);
    g.textAlign = 'right';
    g.fillText(`⏱️ ${cur.time.toFixed(2)}s · scrapes ${cur.scrapes}`, W - 18, 30);
    if (cur.phase === 'sprint') {
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(W / 2 - 210, 150, 420, 86);
      g.fillStyle = '#fff'; g.font = 'bold 24px sans-serif'; g.textAlign = 'center';
      g.fillText('💪 PUSH! Alternate ◀ ▶', W / 2, 188);
      g.fillStyle = '#334155'; g.fillRect(W / 2 - 170, 202, 340, 18);
      g.fillStyle = '#4ade80'; g.fillRect(W / 2 - 170, 202, 340 * cur.sprint, 18);
    }
    if (cur.phase === 'runDone' || cur.phase === 'over') {
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = 'bold 25px sans-serif'; g.textAlign = 'center';
      g.fillText(cur.phase === 'over' ? '🏁 Final standings' : `Heat ${cur.run} complete`, W / 2, 170);
      g.font = '18px sans-serif';
      const rows = [['You', cur.total], ['Team Mia', cur.cpuTotals[0]], ['Team Leo', cur.cpuTotals[1]], ['Team Zoe', cur.cpuTotals[2]]]
        .sort((a, b) => Number(a[1]) - Number(b[1]));
      rows.forEach((r, i) => g.fillText(`${i + 1}. ${r[0]} — ${Number(r[1]).toFixed(2)}s`, W / 2, 212 + i * 34));
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; tap(side); },
    onPointerUp: () => { ref.current.touch = 0; },
    onPointerLeave: () => { ref.current.touch = 0; },
  });
  return (
    <div data-testid="bobsleigh-board" data-phase={s.phase} data-run={s.run} data-dist={Math.floor(s.dist)} data-total={s.total.toFixed(2)} data-scrapes={s.scrapes} data-speed={Math.round(s.speed)}>
      <Hud items={[['Heat', `${s.run}/4`], ['Total', `${s.total.toFixed(2)}s`], ['Speed', `${Math.round(s.speed * 3.6)} km/h`], ['Scrapes', s.scrapes], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'run'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'run') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Bobsleigh track game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🛷 Start heat 1</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Race again ▶</button>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-3">
        <button type="button" aria-label="Steer left" className="btn-primary !px-10 !py-4 text-lg" {...pad(-1)}>◀ Left</button>
        <button type="button" aria-label="Steer right" className="btn-primary !px-10 !py-4 text-lg" {...pad(1)}>Right ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Start: alternate ◀ ▶ to sprint-push · pilot steers into curves, follow the green racing line · wall scrapes cost speed · 4 heats, total time wins</p>
    </div>
  );
}
