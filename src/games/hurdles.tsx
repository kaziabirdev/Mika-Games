import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// 110m Hurdles: alternate ◀ ▶ to sprint, Space to hurdle. Ten hurdles at
// real spacing (first at 13.72m, then every 9.14m). Clip a hurdle and
// you stumble; take off too early or late and you land on it. Race
// three CPUs — finish top two to advance to a faster heat.
const W = 720, H = 440;
const HURDLES = Array.from({ length: 10 }, (_, i) => 13.72 + i * 9.14);
const FINISH = 110;
interface Runner { x: number; speed: number; base: number; lane: number; done: number }
interface S {
  phase: 'ready' | 'run' | 'paused' | 'over'; x: number; y: number; vy: number; grounded: boolean;
  speed: number; tapSide: number; t: number; heat: number; cpus: Runner[]; clipped: Set<number>;
  cleared: number; msg: string; place: number; score: number; finishTime: number;
}
function makeCpus(heat: number): Runner[] {
  return [0, 1, 3].map((lane, i) => ({
    x: 0, speed: 0, lane, done: 0,
    base: 8.1 + heat * 0.42 + i * 0.22 + Math.random() * 0.35,
  }));
}
const fresh = (): S => ({
  phase: 'run', x: 0, y: 0, vy: 0, grounded: true, speed: 0, tapSide: 0, t: 0, heat: 1,
  cpus: makeCpus(1), clipped: new Set(), cleared: 0,
  msg: '🏃 110m Hurdles — alternate ◀ ▶ fast, Space to clear each hurdle!', place: 0, score: 0, finishTime: 0,
});

export default function Hurdles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('hurdles');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const tapSide = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'run') return;
    if (side !== cur.tapSide) { cur.tapSide = side; cur.speed = Math.min(10.4, cur.speed + 0.62); }
    else cur.speed = Math.max(0, cur.speed - 0.25);
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      if (e.key === ' ') jumpQ.current = true;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') tapSide(-1);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') tapSide(1);
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  const finishRace = (cur: S) => {
    const cpuDone = cur.cpus.filter((c) => c.done > 0).length;
    cur.place = cpuDone + 1;
    cur.finishTime = cur.t;
    const placePts = [500, 350, 200, 100][cur.place - 1] ?? 50;
    const timePts = Math.max(0, Math.round((16 - cur.t) * 40));
    cur.score += placePts + timePts - cur.clipped.size * 25;
    const advance = cur.place <= 2;
    cur.msg = `🏁 ${cur.t.toFixed(2)}s — ${['1st', '2nd', '3rd', '4th'][cur.place - 1]} place! ${cur.clipped.size ? `Clipped ${cur.clipped.size} hurdle${cur.clipped.size > 1 ? 's' : ''}. ` : 'Clean race! '}${advance ? `Heat ${cur.heat + 1} unlocked — faster rivals!` : 'Top two advances — try again!'}`;
    submit(cur.score);
    (cur.place === 1 ? sfx.win : sfx.score)();
    cur.phase = 'over';
    sync();
  };
  const nextHeat = () => {
    const cur = sRef.current;
    const heat = cur.place <= 2 ? cur.heat + 1 : cur.heat;
    const score = cur.score;
    sRef.current = { ...fresh(), heat, cpus: makeCpus(heat), score, msg: `🏃 Heat ${heat} — on your marks… GO! Alternate ◀ ▶, Space at each hurdle.` };
    sync();
  };
  useRaf(s.phase === 'run', (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    // player sprint
    cur.speed = Math.max(0, cur.speed - dt * 1.55);
    const prevX = cur.x;
    cur.x += cur.speed * dt;
    if (jumpQ.current) {
      jumpQ.current = false;
      if (cur.grounded) { cur.vy = -4.6; cur.grounded = false; sfx.click(); }
    }
    if (!cur.grounded) {
      cur.vy += 11.5 * dt;
      cur.y += cur.vy * dt;
      if (cur.y >= 0) { cur.y = 0; cur.vy = 0; cur.grounded = true; }
    }
    // hurdle crossings: need height (y negative = airborne) at the barrier
    HURDLES.forEach((hx, i) => {
      if (prevX < hx && cur.x >= hx) {
        if (cur.y < -0.72) {
          cur.cleared++;
          cur.score += 20;
          sfx.eat();
        } else {
          cur.clipped.add(i);
          cur.speed *= 0.52;
          cur.msg = `💥 Clipped hurdle ${i + 1}! Take off about 2m before it.`;
          sfx.hit();
        }
      }
    });
    // CPUs: accelerate, hurdle rhythm with occasional clips
    for (const c of cur.cpus) {
      if (c.done) continue;
      const target = c.base * (cur.t < 1.2 ? cur.t / 1.2 : 1);
      c.speed += (target - c.speed) * Math.min(1, dt * 2.2);
      const cPrev = c.x;
      c.x += c.speed * dt;
      for (const hx of HURDLES) {
        if (cPrev < hx && c.x >= hx && Math.random() < 0.16) c.speed *= 0.72;
      }
      if (c.x >= FINISH) { c.x = FINISH; c.done = cur.t; }
    }
    if (cur.x >= FINISH) { cur.x = FINISH; finishRace(cur); draw(); return; }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#38bdf8'); grad.addColorStop(0.45, '#bae6fd'); grad.addColorStop(0.46, '#b45309'); grad.addColorStop(1, '#92400e');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.font = '30px serif';
    for (let i = 0; i < 9; i++) g.fillText('👥', 44 + i * 80, 52 + (i % 2) * 30);
    const cam = Math.max(0, Math.min(FINISH - 26, cur.x - 9));
    const sx = (m: number) => (m - cam) / 26 * W;
    const laneY = [218, 278, 338, 398];
    // lanes
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 3;
    for (let l = 0; l <= 4; l++) {
      const y = 188 + l * 60;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    // distance markers
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif';
    for (let m = 0; m <= 110; m += 10) {
      if (sx(m) < -20 || sx(m) > W + 20) continue;
      g.fillText(`${m}m`, sx(m), 182);
    }
    // finish
    if (sx(FINISH) < W + 40) {
      g.font = '44px serif'; g.fillText('🏁', sx(FINISH), 176);
      g.fillStyle = '#fff'; g.fillRect(sx(FINISH) - 2, 188, 4, 240);
    }
    // hurdles in every lane
    HURDLES.forEach((hx, i) => {
      if (sx(hx) < -30 || sx(hx) > W + 30) return;
      laneY.forEach((y) => {
        const clipped = cur.clipped.has(i) && y === laneY[2];
        g.save();
        g.translate(sx(hx), y);
        if (clipped) g.rotate(1.25);
        g.fillStyle = '#f8fafc'; g.fillRect(-13, -30, 26, 9);
        g.fillStyle = '#111827';
        g.fillRect(-13, -30, 6, 9); g.fillRect(7, -30, 6, 9);
        g.fillRect(-11, -21, 3, 21); g.fillRect(8, -21, 3, 21);
        g.restore();
      });
    });
    // CPUs
    for (const c of cur.cpus) {
      const nearHurdle = HURDLES.some((hx) => c.x > hx - 2.1 && c.x < hx + 1.4);
      const y = laneY[c.lane] - (nearHurdle ? 30 : 0);
      g.font = '40px serif';
      g.fillText('🏃', sx(c.x), y - 2);
    }
    // player (lane 3)
    g.font = '46px serif';
    g.fillText(cur.grounded ? '🏃' : '🤸', sx(cur.x), laneY[2] + cur.y * 42 - 2);
    g.fillStyle = '#fde68a'; g.font = 'bold 13px sans-serif';
    g.fillText('YOU', sx(cur.x), laneY[2] + cur.y * 42 - 52);
    // HUD bar
    g.textAlign = 'left'; g.fillStyle = '#111827'; g.font = 'bold 15px sans-serif';
    g.fillText(`Heat ${cur.heat} · ${cur.t.toFixed(2)}s · ${cur.x.toFixed(0)}m · hurdles cleared ${cur.cleared}/10`, 14, 26);
    g.fillStyle = '#00000055'; g.fillRect(14, H - 26, 220, 13);
    g.fillStyle = cur.speed > 8 ? '#4ade80' : '#facc15';
    g.fillRect(16, H - 24, 216 * cur.speed / 10.4, 9);
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif';
    g.fillText('Speed', 244, H - 15);
  };
  useEffect(draw);
  return (
    <div data-testid="hurdles-board" data-phase={s.phase} data-score={s.score} data-heat={s.heat} data-progress={Math.round(s.x / FINISH * 100)} data-cleared={s.cleared} data-place={s.place} data-time={s.finishTime ? s.finishTime.toFixed(2) : ''}>
      <Hud items={[['Score', s.score], ['Best', best], ['Heat', s.heat], ['⏱', `${s.t.toFixed(2)}s`], ['Cleared', `${s.cleared}/10`]]}>
        {s.phase === 'ready'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'over'
            ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); nextHeat(); }}><Play size={15} /> {s.place <= 2 ? `Heat ${s.heat + 1}` : 'Retry heat'}</button>
            : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; cur.phase = cur.phase === 'paused' ? 'run' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" onPointerDown={() => { jumpQ.current = true; }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6" onPointerDown={() => tapSide(-1)}>◀ Run</button>
        <button type="button" className="btn-primary !px-6" onPointerDown={() => { jumpQ.current = true; }}>🚧 Hurdle</button>
        <button type="button" className="btn-secondary !px-6" onPointerDown={() => tapSide(1)}>Run ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ to sprint · Space to hurdle — take off ~2m before each barrier · clip one and you stumble · top two advances a heat.</p>
    </div>
  );
}
