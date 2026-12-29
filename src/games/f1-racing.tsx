import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// F1 Racing — top-down grand prix vs 5 AI cars on a closed circuit.
// 3 laps, live positions, lap timing, off-track slowdown and kerb rumble.
// Steering sharpens with speed; brake for the hairpin or visit the grass.
const W = 720, H = 480;
const CONTROL: [number, number][] = [
  [300, 850], [700, 900], [1050, 860], [1300, 700], [1240, 470], [1420, 300],
  [1280, 130], [950, 170], [760, 320], [520, 240], [300, 320], [170, 540], [210, 730],
];
interface Pt { x: number; y: number; ang: number }
function buildTrack(): Pt[] {
  const pts: Pt[] = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i], p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < 26; j++) {
      const t = j / 26, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push({ x, y, ang: 0 });
    }
  }
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    p.ang = Math.atan2(q.y - p.y, q.x - p.x);
  });
  return pts;
}
const TRACK = buildTrack();
const TRACK_W = 92;
interface Car { x: number; y: number; ang: number; speed: number; idx: number; progress: number; color: string; name: string; ai: boolean; skill: number; offset: number; finished: boolean }
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`;

export default function F1Racing() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef<{ cars: Car[]; keys: Set<string>; raceT: number; lapStart: number; countdown: number }>({
    cars: [], keys: new Set(), raceT: 0, lapStart: 0, countdown: 3,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [lap, setLap] = useState(1);
  const [position, setPosition] = useState(6);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [bestLap, setBestLap] = useState<number | null>(null);
  const [result, setResult] = useState('');
  const { best, submit } = useHighScore('f1-racing-wins');
  const winsRef = useRef(best);

  const grid = useCallback((): Car[] => {
    const names = ['You', 'Vortex', 'Blaze', 'Comet', 'Falcon', 'Storm'];
    const colors = ['#dc2626', '#2563eb', '#f59e0b', '#16a34a', '#9333ea', '#0891b2'];
    return names.map((name, i) => {
      const idx = (TRACK.length - 14 - Math.floor(i / 2) * 9 + TRACK.length) % TRACK.length;
      const p = TRACK[idx];
      const side = i % 2 === 0 ? -22 : 22;
      const nx = Math.cos(p.ang + Math.PI / 2), ny = Math.sin(p.ang + Math.PI / 2);
      return {
        x: p.x + nx * side, y: p.y + ny * side, ang: p.ang, speed: 0, idx,
        progress: idx - TRACK.length, color: colors[i], name, ai: i > 0,
        skill: 0.9 + Math.random() * 0.09, offset: (Math.random() * 2 - 1) * 24, finished: false,
      };
    });
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const me = s.cars[0];
    if (!me) return;
    const camX = Math.max(0, Math.min(1600 - W, me.x - W / 2));
    const camY = Math.max(0, Math.min(1100 - H, me.y - H / 2));
    ctx.fillStyle = '#15803d'; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(-camX, -camY);
    // grass stripes
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    for (let x = 0; x < 1600; x += 160) ctx.fillRect(x, 0, 80, 1100);
    const path = () => {
      ctx.beginPath();
      TRACK.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
    };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    path(); ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = TRACK_W + 14; ctx.stroke();
    path(); ctx.strokeStyle = '#dc2626'; ctx.lineWidth = TRACK_W + 14; ctx.setLineDash([26, 26]); ctx.stroke(); ctx.setLineDash([]);
    path(); ctx.strokeStyle = '#3f3f46'; ctx.lineWidth = TRACK_W; ctx.stroke();
    path(); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 3; ctx.setLineDash([18, 22]); ctx.stroke(); ctx.setLineDash([]);
    // start line
    const sp = TRACK[0];
    ctx.save();
    ctx.translate(sp.x, sp.y); ctx.rotate(sp.ang);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#111' : '#fff';
      ctx.fillRect(c * 10 - 10, -TRACK_W / 2 + r * (TRACK_W / 6), 10, TRACK_W / 6);
    }
    ctx.restore();
    // grandstand + trees (deterministic decoration)
    ctx.font = '30px sans-serif'; ctx.textAlign = 'center';
    for (let i = 0; i < 46; i++) {
      const x = (i * 331) % 1560 + 20, y = (i * 197) % 1060 + 20;
      const near = TRACK.some((p, j) => j % 6 === 0 && Math.hypot(p.x - x, p.y - y) < TRACK_W * 0.85);
      if (!near) ctx.fillText('🌳', x, y);
    }
    // cars
    for (const car of [...s.cars].reverse()) {
      ctx.save();
      ctx.translate(car.x, car.y); ctx.rotate(car.ang);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.roundRect(-19, -8, 40, 18, 7); ctx.fill();
      ctx.fillStyle = '#111';
      [[13, -13], [13, 8], [-16, -13], [-16, 8]].forEach(([x, y]) => ctx.fillRect(x, y, 10, 6));
      ctx.fillStyle = car.color;
      ctx.beginPath(); ctx.roundRect(-20, -9, 42, 18, 8); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.roundRect(-4, -6, 14, 12, 5); ctx.fill();
      ctx.fillStyle = car.color;
      ctx.fillRect(-22, -13, 6, 26); // rear wing
      ctx.fillRect(19, -12, 5, 24); // front wing
      ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText(car.name, car.x, car.y - 24);
    }
    ctx.restore();
    if (s.countdown > 0 && status === 'playing') {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'black 84px sans-serif'; ctx.textAlign = 'center';
      ctx.font = '900 84px sans-serif';
      ctx.fillText(String(Math.ceil(s.countdown)), W / 2, H / 2 + 30);
    }
  }, [status]);

  const restart = useCallback(() => {
    const s = st.current;
    s.cars = grid(); s.raceT = 0; s.lapStart = 0; s.countdown = 3;
    setLap(1); setPosition(6); setSpeedKmh(0); setBestLap(null); setResult(''); setStatus('ready');
    draw();
  }, [grid, draw]);

  useEffect(() => { st.current.cars = grid(); draw(); }, [grid, draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current;
      if (s.countdown > 0) {
        s.countdown -= dt;
        if (s.countdown <= 0) { sfx.win(); s.lapStart = s.raceT; }
        draw();
        raf = requestAnimationFrame(loop);
        return;
      }
      s.raceT += dt;
      const me = s.cars[0];
      // --- player physics ---
      const nearest = (car: Car) => {
        let bestIdx = car.idx, bestD = Infinity;
        for (let o = -30; o <= 60; o++) {
          const idx = (car.idx + o + TRACK.length) % TRACK.length;
          const d = Math.hypot(TRACK[idx].x - car.x, TRACK[idx].y - car.y);
          if (d < bestD) { bestD = d; bestIdx = idx; }
        }
        return { idx: bestIdx, dist: bestD };
      };
      const myNear = nearest(me);
      const offTrack = myNear.dist > TRACK_W / 2;
      const maxSpeed = offTrack ? 165 : 415;
      if (s.keys.has('up')) me.speed += 300 * dt;
      else if (s.keys.has('down')) me.speed -= (me.speed > 0 ? 460 : 160) * dt;
      else me.speed -= me.speed * 0.55 * dt;
      me.speed = Math.max(-90, Math.min(maxSpeed, me.speed));
      if (offTrack && me.speed > maxSpeed) me.speed = Math.max(maxSpeed, me.speed - 320 * dt);
      const steer = (s.keys.has('left') ? -1 : 0) + (s.keys.has('right') ? 1 : 0);
      const steerAuthority = 2.15 * Math.min(1, Math.abs(me.speed) / 150);
      me.ang += steer * steerAuthority * dt * Math.sign(me.speed || 1);
      me.x += Math.cos(me.ang) * me.speed * dt;
      me.y += Math.sin(me.ang) * me.speed * dt;
      me.x = Math.max(24, Math.min(1576, me.x));
      me.y = Math.max(24, Math.min(1076, me.y));
      // progress unwrap
      const updateProgress = (car: Car, idx: number) => {
        let delta = idx - car.idx;
        if (delta > TRACK.length / 2) delta -= TRACK.length;
        if (delta < -TRACK.length / 2) delta += TRACK.length;
        car.progress += delta;
        car.idx = idx;
      };
      const prevLap = Math.floor(Math.max(0, me.progress) / TRACK.length) + 1;
      updateProgress(me, myNear.idx);
      const nowLap = Math.floor(Math.max(0, me.progress) / TRACK.length) + 1;
      if (nowLap > prevLap && nowLap <= 3) {
        const lapTime = s.raceT - s.lapStart;
        s.lapStart = s.raceT;
        setBestLap((b) => (b === null || lapTime < b ? lapTime : b));
        setLap(nowLap);
        sfx.score();
      }
      // --- AI cars ---
      for (const car of s.cars.slice(1)) {
        const look = TRACK[(car.idx + 16) % TRACK.length];
        const nx = Math.cos(look.ang + Math.PI / 2), ny = Math.sin(look.ang + Math.PI / 2);
        const tx = look.x + nx * car.offset, ty = look.y + ny * car.offset;
        const want = Math.atan2(ty - car.y, tx - car.x);
        let diff = want - car.ang;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        car.ang += Math.max(-2.4 * dt, Math.min(2.4 * dt, diff * 5 * dt));
        // corner speed from curvature ahead
        const a1 = TRACK[car.idx].ang, a2 = TRACK[(car.idx + 26) % TRACK.length].ang;
        let curve = Math.abs(a2 - a1);
        if (curve > Math.PI) curve = Math.PI * 2 - curve;
        const rubber = 1 + Math.max(-0.045, Math.min(0.045, (me.progress - car.progress) / 9000));
        const targetSpeed = Math.min(398, 398 - curve * 330) * car.skill * rubber;
        car.speed += Math.max(-420 * dt, Math.min(265 * dt, targetSpeed - car.speed));
        car.x += Math.cos(car.ang) * car.speed * dt;
        car.y += Math.sin(car.ang) * car.speed * dt;
        updateProgress(car, nearest(car).idx);
      }
      // gentle car-car collision (push apart, scrub speed)
      for (let i = 0; i < s.cars.length; i++) for (let j = i + 1; j < s.cars.length; j++) {
        const a = s.cars[i], b = s.cars[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 0 && d < 36) {
          const push = (36 - d) / 2;
          const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
          a.speed *= 0.94; b.speed *= 0.94;
          if (i === 0) sfx.hit();
        }
      }
      const sorted = [...s.cars].sort((a, b) => b.progress - a.progress);
      setPosition(sorted.indexOf(me) + 1);
      setSpeedKmh(Math.round(Math.abs(me.speed) * 0.82));
      if (me.progress >= TRACK.length * 3 && !me.finished) {
        me.finished = true;
        const pos = sorted.indexOf(me) + 1;
        const lapTime = s.raceT - s.lapStart;
        setBestLap((b) => (b === null || lapTime < b ? lapTime : b));
        setResult(pos === 1 ? `🏆 P1 — you win the Grand Prix in ${fmt(s.raceT)}!` : `🏁 Finished P${pos} of 6 in ${fmt(s.raceT)}.`);
        if (pos === 1) { winsRef.current += 1; submit(winsRef.current); sfx.win(); } else sfx.score();
        setStatus('over');
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, submit]);

  useEffect(() => {
    const map: Record<string, string> = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' };
    const down = (e: KeyboardEvent) => {
      const k = map[e.key] ?? map[e.key.toLowerCase()];
      if (k) { st.current.keys.add(k); e.preventDefault(); }
      if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
    };
    const up = (e: KeyboardEvent) => {
      const k = map[e.key] ?? map[e.key.toLowerCase()];
      if (k) st.current.keys.delete(k);
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const start = () => { if (status === 'over') restart(); setStatus('playing'); sfx.click(); };
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.keys.add(k); },
    onPointerUp: () => st.current.keys.delete(k),
    onPointerLeave: () => st.current.keys.delete(k),
    onPointerCancel: () => st.current.keys.delete(k),
  });

  return (
    <div>
      <Hud items={[['Position', `P${position}/6`], ['Lap', `${Math.min(3, lap)}/3`], ['Speed', `${speedKmh} km/h`], ['Best lap', bestLap ? fmt(bestLap) : '—'], ['GP wins', Math.max(best, winsRef.current)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Race again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full rounded-2xl shadow-inner" role="img" aria-label="F1 Racing game board"
          data-testid="f1-racing-board" data-position={position} data-lap={lap} data-speed={speedKmh} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div className="px-4">
              <p className="text-2xl font-black">{status === 'over' ? result : status === 'paused' ? 'Paused' : '🏎️ Mika Grand Prix'}</p>
              <p className="mt-1 text-sm opacity-85">3 laps vs 5 AI cars. ▲ accelerate, ▼ brake, ◀ ▶ steer. Grass is slow — stay on the black stuff!</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Race again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-2">
          <button type="button" aria-label="Steer left" className="btn-secondary !px-5 !py-3 text-lg" {...hold('left')}>◀</button>
          <button type="button" aria-label="Steer right" className="btn-secondary !px-5 !py-3 text-lg" {...hold('right')}>▶</button>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="Brake" className="btn-secondary !px-5 !py-3 text-lg" {...hold('down')}>🛑</button>
          <button type="button" aria-label="Accelerate" className="btn-primary !px-5 !py-3 text-lg" {...hold('up')}>▲ GAS</button>
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">You start P6 in the red car. Overtake cleanly — contact scrubs speed. Brake before the hairpin (top right), and use the kerbs, not the grass.</p>
    </div>
  );
}
