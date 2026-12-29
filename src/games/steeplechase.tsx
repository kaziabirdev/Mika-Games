import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Steeplechase (scaled-down 3000m): alternate taps to run, Space to jump
// the solid barriers — unlike hurdles they do not fall if you clip them,
// you do. Three water jumps hide a pit behind the barrier: land short
// and you splash through, losing speed. Race three CPUs; top two
// advances to a faster heat.
const W = 720, H = 440;
const FINISH = 600;
const BARRIERS = [70, 125, 180, 235, 290, 345, 400, 455, 510, 560];
const WATER = [180, 345, 510]; // barrier positions with a pit behind them
const PIT = 7; // metres of water after the barrier
interface Runner { x: number; speed: number; base: number; lane: number; done: number }
interface S {
  phase: 'ready' | 'run' | 'paused' | 'over'; x: number; y: number; vy: number; grounded: boolean;
  speed: number; tapSide: number; t: number; heat: number; cpus: Runner[]; clipped: Set<number>;
  cleared: number; splashes: number; msg: string; place: number; score: number; finishTime: number;
}
function makeCpus(heat: number): Runner[] {
  return [0, 1, 3].map((lane, i) => ({
    x: 0, speed: 0, lane, done: 0,
    base: 8.6 + heat * 0.45 + i * 0.24 + Math.random() * 0.35,
  }));
}
const fresh = (): S => ({
  phase: 'run', x: 0, y: 0, vy: 0, grounded: true, speed: 0, tapSide: 0, t: 0, heat: 1,
  cpus: makeCpus(1), clipped: new Set(), cleared: 0, splashes: 0,
  msg: '🏃 Steeplechase — alternate ◀ ▶ fast, Space over barriers and water jumps!',
  place: 0, score: 0, finishTime: 0,
});

export default function Steeplechase() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('steeplechase');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const tapSide = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'run') return;
    if (side !== cur.tapSide) { cur.tapSide = side; cur.speed = Math.min(11, cur.speed + 0.66); }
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
    const placePts = [600, 400, 220, 110][cur.place - 1] ?? 50;
    cur.score += placePts - cur.clipped.size * 30 - cur.splashes * 20;
    const advance = cur.place <= 2;
    cur.msg = `🏁 ${cur.t.toFixed(1)}s — ${['1st', '2nd', '3rd', '4th'][cur.place - 1]} place! Barriers cleared ${cur.cleared}/10, splashes ${cur.splashes}. ${advance ? `Heat ${cur.heat + 1} unlocked — faster rivals!` : 'Top two advances — try again!'}`;
    submit(cur.score);
    (cur.place === 1 ? sfx.win : sfx.score)();
    cur.phase = 'over';
    sync();
  };
  const nextHeat = () => {
    const cur = sRef.current;
    const heat = cur.place <= 2 ? cur.heat + 1 : cur.heat;
    const score = cur.score;
    sRef.current = { ...fresh(), heat, cpus: makeCpus(heat), score, msg: `🏃 Heat ${heat} — GO! Alternate ◀ ▶, Space at barriers; jump LONG over water.` };
    sync();
  };
  useRaf(s.phase === 'run', (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    cur.speed = Math.max(0, cur.speed - dt * 1.5);
    const prevX = cur.x;
    cur.x += cur.speed * dt;
    if (jumpQ.current) {
      jumpQ.current = false;
      if (cur.grounded) { cur.vy = -5.25; cur.grounded = false; sfx.click(); }
    }
    if (!cur.grounded) {
      cur.vy += 11.5 * dt;
      cur.y += cur.vy * dt;
      if (cur.y >= 0) {
        cur.y = 0; cur.vy = 0; cur.grounded = true;
        // landed in a water pit?
        for (const wx of WATER) {
          if (cur.x > wx && cur.x < wx + PIT) {
            cur.splashes++;
            cur.speed *= 0.55;
            cur.msg = '💦 Splash! You landed in the water pit — jump longer next time.';
            sfx.hit();
          }
        }
      }
    }
    BARRIERS.forEach((bx, i) => {
      if (prevX < bx && cur.x >= bx) {
        if (cur.y < -0.6) {
          cur.cleared++;
          cur.score += 25;
          sfx.eat();
          if (WATER.includes(bx)) cur.msg = '💧 Over the water barrier — now clear the pit!';
        } else {
          cur.clipped.add(i);
          cur.speed *= 0.45;
          cur.msg = `💥 Hit barrier ${i + 1} — they are solid! Take off ~2.5m before it.`;
          sfx.hit();
        }
      }
    });
    for (const c of cur.cpus) {
      if (c.done) continue;
      const target = c.base * (cur.t < 1.4 ? cur.t / 1.4 : 1);
      c.speed += (target - c.speed) * Math.min(1, dt * 2);
      const cPrev = c.x;
      c.x += c.speed * dt;
      for (const bx of BARRIERS) {
        if (cPrev < bx && c.x >= bx && Math.random() < 0.14) c.speed *= 0.7;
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
    const cam = Math.max(0, Math.min(FINISH - 30, cur.x - 10));
    const sx = (m: number) => (m - cam) / 30 * W;
    const laneY = [218, 278, 338, 398];
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 3;
    for (let l = 0; l <= 4; l++) {
      const y = 188 + l * 60;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif';
    for (let m = 0; m <= FINISH; m += 50) {
      if (sx(m) < -20 || sx(m) > W + 20) continue;
      g.fillText(`${m}m`, sx(m), 182);
    }
    if (sx(FINISH) < W + 40) {
      g.font = '44px serif'; g.fillText('🏁', sx(FINISH), 176);
      g.fillStyle = '#fff'; g.fillRect(sx(FINISH) - 2, 188, 4, 240);
    }
    // water pits
    for (const wx of WATER) {
      if (sx(wx + PIT) < -30 || sx(wx) > W + 30) continue;
      laneY.forEach((y) => {
        g.fillStyle = '#0284c7';
        g.fillRect(sx(wx), y - 4, sx(wx + PIT) - sx(wx), 16);
        g.fillStyle = '#7dd3fc';
        g.fillRect(sx(wx), y - 4, sx(wx + PIT) - sx(wx), 4);
      });
    }
    // barriers (solid, striped)
    BARRIERS.forEach((bx, i) => {
      if (sx(bx) < -30 || sx(bx) > W + 30) return;
      laneY.forEach((y) => {
        const hit = cur.clipped.has(i) && y === laneY[2];
        g.fillStyle = hit ? '#fca5a5' : '#f8fafc';
        g.fillRect(sx(bx) - 16, y - 34, 32, 12);
        g.fillStyle = '#111827';
        g.fillRect(sx(bx) - 16, y - 34, 8, 12); g.fillRect(sx(bx) + 8, y - 34, 8, 12);
        g.fillStyle = '#78350f';
        g.fillRect(sx(bx) - 14, y - 22, 5, 22); g.fillRect(sx(bx) + 9, y - 22, 5, 22);
      });
    });
    for (const c of cur.cpus) {
      const near = BARRIERS.some((bx) => c.x > bx - 2.4 && c.x < bx + 2);
      g.font = '40px serif';
      g.fillText('🏃', sx(c.x), laneY[c.lane] - (near ? 32 : 0) - 2);
    }
    g.font = '46px serif';
    g.fillText(cur.grounded ? '🏃' : '🤸', sx(cur.x), laneY[2] + cur.y * 44 - 2);
    g.fillStyle = '#fde68a'; g.font = 'bold 13px sans-serif';
    g.fillText('YOU', sx(cur.x), laneY[2] + cur.y * 44 - 54);
    g.textAlign = 'left'; g.fillStyle = '#111827'; g.font = 'bold 15px sans-serif';
    g.fillText(`Heat ${cur.heat} · ${cur.t.toFixed(1)}s · ${cur.x.toFixed(0)}m · barriers ${cur.cleared}/10 · splashes ${cur.splashes}`, 14, 26);
    g.fillStyle = '#00000055'; g.fillRect(14, H - 26, 220, 13);
    g.fillStyle = cur.speed > 8.5 ? '#4ade80' : '#facc15';
    g.fillRect(16, H - 24, 216 * cur.speed / 11, 9);
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif';
    g.fillText('Speed', 244, H - 15);
  };
  useEffect(draw);
  return (
    <div data-testid="steeple-board" data-phase={s.phase} data-score={s.score} data-heat={s.heat} data-progress={Math.round(s.x / FINISH * 100)} data-cleared={s.cleared} data-splashes={s.splashes} data-place={s.place}>
      <Hud items={[['Score', s.score], ['Best', best], ['Heat', s.heat], ['⏱', `${s.t.toFixed(1)}s`], ['Barriers', `${s.cleared}/10`]]}>
        {s.phase === 'ready'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'over'
            ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); nextHeat(); }}><Play size={15} /> {s.place <= 2 ? `Heat ${s.heat + 1}` : 'Retry heat'}</button>
            : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; cur.phase = cur.phase === 'paused' ? 'run' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" onPointerDown={() => { jumpQ.current = true; }} aria-label="Steeplechase track" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6" aria-label="Run left" onPointerDown={() => tapSide(-1)}>◀ Run</button>
        <button type="button" className="btn-primary !px-6" aria-label="Jump" onPointerDown={() => { jumpQ.current = true; }}>🚧 Jump</button>
        <button type="button" className="btn-secondary !px-6" aria-label="Run right" onPointerDown={() => tapSide(1)}>Run ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ to run · Space to jump · barriers are solid · water pits at 180m/345m/510m — land beyond the blue or splash · top two advances.</p>
    </div>
  );
}
