import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Kick Start-style bike trials: throttle over hills, ramps, seesaws and
// log piles to the finish flag. Lean back/forward in the air to land
// clean; land on your head or loop out and you fault back to the last
// checkpoint. Three courses, par times, faults add penalty seconds.
const W = 720, H = 460;
interface Course { name: string; length: number; par: number; hills: [number, number, number][]; logs: number[]; seesaws: number[] }
const COURSES: Course[] = [
  { name: 'Meadow Trial', length: 2600, par: 34, hills: [[500, 260, 46], [1100, 320, 60], [1750, 280, 52]], logs: [850, 1500], seesaws: [2050] },
  { name: 'Quarry Climb', length: 3200, par: 42, hills: [[450, 240, 70], [1050, 300, 84], [1700, 260, 66], [2350, 340, 92]], logs: [800, 1450, 2100], seesaws: [2750] },
  { name: 'Champion Ridge', length: 3800, par: 50, hills: [[420, 220, 88], [980, 280, 104], [1560, 240, 80], [2150, 320, 112], [2900, 280, 96]], logs: [720, 1300, 1900, 2600], seesaws: [3250] },
];
const groundY = (course: Course, x: number) => {
  let y = H - 90;
  for (const [hx, hw, hh] of course.hills) {
    const d = (x - hx) / hw;
    if (Math.abs(d) < 1) y -= hh * (Math.cos(d * Math.PI) * 0.5 + 0.5);
  }
  for (const lx of course.logs) if (Math.abs(x - lx) < 34) y -= 26 * (1 - Math.abs(x - lx) / 34);
  return y;
};
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; course: number;
  x: number; y: number; vx: number; vy: number; angle: number; va: number;
  grounded: boolean; time: number; faults: number; checkpoint: number;
  seesawTilt: Record<number, number>; score: number; msg: string; finished: number;
}
const fresh = (course = 0, score = 0): S => ({
  phase: 'play', course, x: 60, y: groundY(COURSES[course], 60) - 16, vx: 0, vy: 0,
  angle: 0, va: 0, grounded: true, time: 0, faults: 0, checkpoint: 60,
  seesawTilt: {}, score, msg: `🏍️ ${COURSES[course].name} — hold ▶/D throttle, ◀ brake, ▲▼ lean. Reach the flag!`, finished: 0,
});

export default function KickStart() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('kick-start');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(0, 0); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const fault = (cur: S, why: string) => {
    cur.faults++; sfx.hit();
    cur.x = cur.checkpoint; cur.y = groundY(COURSES[cur.course], cur.x) - 16;
    cur.vx = 0; cur.vy = 0; cur.angle = 0; cur.va = 0; cur.grounded = true;
    cur.msg = `💥 ${why} Fault ${cur.faults} (+5s) — back to checkpoint.`;
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const course = COURSES[cur.course];
    cur.time += dt;
    const throttle = keys.current.has('arrowright') || keys.current.has('d') || keys.current.has(' ');
    const brake = keys.current.has('arrowleft') || keys.current.has('a');
    const leanBack = keys.current.has('arrowup') || keys.current.has('w');
    const leanFwd = keys.current.has('arrowdown') || keys.current.has('s');
    if (cur.grounded) {
      if (throttle) cur.vx += 300 * dt;
      if (brake) cur.vx -= 380 * dt;
      cur.vx -= cur.vx * 0.55 * dt; // rolling resistance
      // slope gravity
      const slope = (groundY(course, cur.x + 8) - groundY(course, cur.x - 8)) / 16;
      cur.vx -= slope * 260 * dt;
      cur.vx = Math.max(-60, Math.min(430, cur.vx));
      cur.x += cur.vx * dt;
      const gy = groundY(course, cur.x) - 16;
      // launch off crests at speed
      if (gy > cur.y + 14 && cur.vx > 150) {
        cur.grounded = false;
        cur.vy = -Math.min(320, cur.vx * 0.75);
        cur.va = leanBack ? -1.6 : 0;
      } else {
        cur.y = gy;
        cur.angle = Math.atan2(groundY(course, cur.x + 14) - groundY(course, cur.x - 14), 28);
        if (leanBack && throttle && cur.vx > 200) cur.angle -= 0.35; // wheelie
      }
      // seesaw: riding over tips it and boosts you
      for (const sx of course.seesaws) {
        const tilt = cur.seesawTilt[sx] ?? -0.32;
        if (Math.abs(cur.x - sx) < 70 && cur.grounded) {
          const target = cur.x > sx ? 0.32 : -0.32;
          cur.seesawTilt[sx] = tilt + (target - tilt) * Math.min(1, dt * 5);
          if (cur.x > sx + 40 && cur.vx > 120) { cur.vy = -240; cur.grounded = false; cur.msg = '🪵 Seesaw launch! Lean to land clean!'; sfx.score(); }
        }
      }
    } else {
      cur.vy += 900 * dt;
      if (leanBack) cur.va -= 3.4 * dt;
      if (leanFwd) cur.va += 3.4 * dt;
      cur.angle += cur.va * dt;
      cur.x += cur.vx * dt;
      cur.y += cur.vy * dt;
      const gy = groundY(course, cur.x) - 16;
      if (cur.y >= gy && cur.vy > 0) {
        const slopeAngle = Math.atan2(groundY(course, cur.x + 14) - groundY(course, cur.x - 14), 28);
        let diff = cur.angle - slopeAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 1.15) { fault(cur, 'Bad landing!'); return; }
        cur.y = gy; cur.grounded = true; cur.va = 0;
        cur.vx = Math.max(60, cur.vx * (Math.abs(diff) < 0.35 ? 1.02 : 0.72));
        cur.msg = Math.abs(diff) < 0.35 ? '✨ Clean landing!' : '😬 Rough landing — speed lost.';
        sfx.click();
      }
      if (cur.y > H + 60) { fault(cur, 'Off the course!'); return; }
    }
    cur.x = Math.max(30, cur.x);
    // checkpoints every 650px
    const cp = 60 + Math.floor(Math.max(0, cur.x - 60) / 650) * 650;
    if (cp > cur.checkpoint) { cur.checkpoint = cp; cur.msg = '🚩 Checkpoint!'; sfx.score(); }
    if (cur.x >= course.length) {
      const total = cur.time + cur.faults * 5;
      const pts = Math.max(200, Math.round(3000 - total * 28) + (total <= course.par ? 800 : 0));
      cur.score += pts; cur.finished++;
      if (cur.course >= COURSES.length - 1) {
        cur.phase = 'over';
        cur.msg = `🏆 Champion! All 3 courses done. Final score ${cur.score}.`;
        submit(cur.score); sfx.win();
      } else {
        const next = fresh(cur.course + 1, cur.score);
        next.msg = `🏁 ${course.name} finished in ${total.toFixed(1)}s (${cur.faults} faults) +${pts}. Next: ${COURSES[cur.course + 1].name}!`;
        sRef.current = next;
        sfx.win();
      }
      sync();
      return;
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const course = COURSES[cur.course];
    const cam = Math.max(0, Math.min(course.length - W + 160, cur.x - 240));
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '34px serif'; ctx.textAlign = 'center';
    ctx.fillText('☀️', W - 70, 52);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 260 - cam * 0.25) % (W + 160) + W + 160) % (W + 160) - 80;
      ctx.beginPath(); ctx.ellipse(cx, 56 + (i % 3) * 26, 46, 15, 0, 0, Math.PI * 2); ctx.fill();
    }
    // distant hills
    ctx.fillStyle = '#86efac';
    ctx.beginPath(); ctx.moveTo(0, H - 90);
    for (let sx = 0; sx <= W; sx += 16) ctx.lineTo(sx, H - 130 - Math.sin((sx + cam * 0.4) / 180) * 42);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
    // track
    ctx.beginPath();
    for (let sx = 0; sx <= W; sx += 8) {
      const y = groundY(course, sx + cam);
      if (sx === 0) ctx.moveTo(sx, y); else ctx.lineTo(sx, y);
    }
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fillStyle = '#b45309'; ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 5;
    ctx.beginPath();
    for (let sx = 0; sx <= W; sx += 8) {
      const y = groundY(course, sx + cam);
      if (sx === 0) ctx.moveTo(sx, y); else ctx.lineTo(sx, y);
    }
    ctx.stroke();
    ctx.textAlign = 'center';
    for (const lx of course.logs) {
      const sx = lx - cam;
      if (sx > -60 && sx < W + 60) { ctx.font = '30px serif'; ctx.fillText('🪵', sx, groundY(course, lx) - 8); }
    }
    for (const sxPos of course.seesaws) {
      const sx = sxPos - cam;
      if (sx < -120 || sx > W + 120) continue;
      const tilt = cur.seesawTilt[sxPos] ?? -0.32;
      const baseY = groundY(course, sxPos);
      ctx.save(); ctx.translate(sx, baseY - 14); ctx.rotate(tilt);
      ctx.fillStyle = '#a16207'; ctx.fillRect(-78, -6, 156, 10);
      ctx.restore();
      ctx.font = '26px serif'; ctx.fillText('🔺', sx, baseY + 4);
    }
    for (let cp = 60; cp < course.length; cp += 650) {
      const sx = cp - cam;
      if (sx > -30 && sx < W + 30) { ctx.font = '24px serif'; ctx.fillText('🚩', sx, groundY(course, cp) - 26); }
    }
    const fx = course.length - cam;
    if (fx < W + 80) { ctx.font = '44px serif'; ctx.fillText('🏁', fx, groundY(course, course.length) - 34); }
    // bike + rider
    ctx.save();
    ctx.translate(cur.x - cam, cur.y);
    ctx.rotate(cur.angle);
    ctx.font = '40px serif';
    ctx.fillText('🏍️', 0, 14);
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    const pct = Math.min(100, Math.round((cur.x / course.length) * 100));
    ctx.fillText(`${course.name} · ${pct}% · ⏱ ${(cur.time + cur.faults * 5).toFixed(1)}s (par ${course.par}s)`, 12, 22);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(12, 30, 220, 8);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(12, 30, 220 * pct / 100, 8);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-4" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  const pct = Math.min(100, Math.round((s.x / COURSES[s.course].length) * 100));
  return (
    <div data-testid="kick-start-board" data-phase={s.phase} data-progress={pct} data-faults={s.faults} data-course={s.course} data-score={s.score}>
      <Hud items={[['Score', s.score], ['Best', best], ['Course', `${s.course + 1}/3`], ['⏱', `${(s.time + s.faults * 5).toFixed(1)}s`], ['Faults', s.faults]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Kick Start playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('🛑 Brake', 'arrowleft')}
        {touchBtn('↩ Lean back', 'arrowup')}
        <button type="button" className="btn-primary !px-5" aria-label="Throttle"
          onPointerDown={() => keys.current.add('arrowright')} onPointerUp={() => keys.current.delete('arrowright')} onPointerLeave={() => keys.current.delete('arrowright')}>🏍️ Throttle</button>
        {touchBtn('↪ Lean fwd', 'arrowdown')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Hold ▶ throttle · ◀ brake · ▲ lean back / ▼ lean forward in the air · fault = +5s and back to checkpoint · beat par for +800.</p>
    </div>
  );
}
