import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 720, H = 500;
// City grid: roads every 120px, blocks between.
const ROAD_X = [60, 180, 300, 420, 540, 660];
const ROAD_Y = [50, 150, 250, 350, 450];
const onRoad = () => {
  if (Math.random() < 0.5) return { x: ROAD_X[Math.floor(Math.random() * ROAD_X.length)], y: 30 + Math.random() * (H - 60) };
  return { x: 30 + Math.random() * (W - 60), y: ROAD_Y[Math.floor(Math.random() * ROAD_Y.length)] };
};
interface Car { x: number; y: number; vx: number; vy: number; color: string; emoji: string }

export default function TaxiDash() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [fares, setFares] = useState(0);
  const [time, setTime] = useState(90);
  const [message, setMessage] = useState('Pick up the passenger 🧍, then race to the flag 🏁!');
  const keys = useRef<Set<string>>(new Set());
  const { best, submit } = useHighScore('taxi-dash');
  const st = useRef({
    taxi: { x: 300, y: 250, angle: -Math.PI / 2, speed: 0 },
    passenger: onRoad(), dest: onRoad(), carrying: false,
    cars: [] as Car[], coins: [] as { x: number; y: number }[],
    t: 0, crashCd: 0,
  });
  const scoreRef = useRef(0); const faresRef = useRef(0); const timeRef = useRef(90);

  const spawnCars = useCallback(() => {
    const colors = ['#38bdf8', '#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#f87171'];
    st.current.cars = Array.from({ length: 7 }, (_, i) => {
      const horiz = i % 2 === 0;
      const speed = 55 + Math.random() * 55;
      return horiz
        ? { x: Math.random() * W, y: ROAD_Y[i % ROAD_Y.length] + (i % 4 < 2 ? -13 : 13), vx: (i % 4 < 2 ? speed : -speed), vy: 0, color: colors[i % colors.length], emoji: '🚗' }
        : { x: ROAD_X[i % ROAD_X.length] + (i % 4 < 2 ? 13 : -13), y: Math.random() * H, vx: 0, vy: (i % 4 < 2 ? speed : -speed), color: colors[i % colors.length], emoji: '🚙' };
    });
    st.current.coins = Array.from({ length: 6 }, () => onRoad());
  }, []);

  const reset = useCallback(() => {
    scoreRef.current = 0; faresRef.current = 0; timeRef.current = 90;
    setScore(0); setFares(0); setTime(90);
    st.current.taxi = { x: 300, y: 250, angle: -Math.PI / 2, speed: 0 };
    st.current.passenger = onRoad(); st.current.dest = onRoad(); st.current.carrying = false;
    st.current.crashCd = 0;
    spawnCars();
    setMessage('Pick up the passenger 🧍, then race to the flag 🏁!');
  }, [spawnCars]);
  useEffect(() => { reset(); }, [reset]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // blocks / buildings
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, W, H);
    for (let bx = 0; bx < 6; bx++) for (let by = 0; by < 5; by++) {
      const x = bx * 120 + 34, y = by * 100 + 26;
      const hue = ['#334155', '#3b2f4a', '#233a4a', '#3a2f33'][(bx * 7 + by * 3) % 4];
      ctx.fillStyle = hue; ctx.fillRect(x, y, 52, 48);
      ctx.fillStyle = 'rgba(250,204,21,.75)';
      for (let wy = 0; wy < 3; wy++) for (let wx = 0; wx < 3; wx++)
        if ((bx * 13 + by * 7 + wx * 3 + wy) % 3) ctx.fillRect(x + 7 + wx * 16, y + 7 + wy * 15, 8, 8);
    }
    // roads
    ctx.fillStyle = '#0f172a';
    for (const x of ROAD_X) ctx.fillRect(x - 26, 0, 52, H);
    for (const y of ROAD_Y) ctx.fillRect(0, y - 26, W, 52);
    ctx.strokeStyle = 'rgba(250,204,21,.8)'; ctx.lineWidth = 3; ctx.setLineDash([14, 12]);
    for (const x of ROAD_X) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (const y of ROAD_Y) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.setLineDash([]);
    // coins
    ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of s.coins) ctx.fillText('🪙', c.x, c.y + Math.sin(s.t * 4 + c.x) * 2);
    // target marker + arrow
    const target = s.carrying ? s.dest : s.passenger;
    const pulse = 20 + Math.sin(s.t * 5) * 4;
    ctx.strokeStyle = s.carrying ? '#4ade80' : '#facc15'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(target.x, target.y, pulse, 0, 7); ctx.stroke();
    ctx.font = '34px serif';
    ctx.fillText(s.carrying ? '🏁' : '🧍', target.x, target.y - 4);
    const ang = Math.atan2(target.y - s.taxi.y, target.x - s.taxi.x);
    ctx.save(); ctx.translate(s.taxi.x + Math.cos(ang) * 46, s.taxi.y + Math.sin(ang) * 46); ctx.rotate(ang);
    ctx.fillStyle = s.carrying ? '#4ade80' : '#facc15';
    ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, -8); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
    // traffic
    for (const car of s.cars) {
      ctx.save(); ctx.translate(car.x, car.y);
      ctx.rotate(Math.atan2(car.vy, car.vx) + Math.PI / 2);
      ctx.fillStyle = car.color;
      ctx.beginPath(); ctx.roundRect(-13, -20, 26, 40, 7); ctx.fill();
      ctx.fillStyle = 'rgba(15,23,42,.85)'; ctx.fillRect(-10, -8, 20, 14);
      ctx.restore();
    }
    // taxi
    const t = s.taxi;
    ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.angle + Math.PI / 2);
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.roundRect(-15, -23, 30, 46, 8); ctx.fill();
    ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#1e293b'; ctx.fillRect(-11, -10, 22, 16);
    ctx.fillStyle = '#111827'; ctx.fillRect(-9, -30, 18, 8);
    ctx.fillStyle = '#facc15'; ctx.font = '900 7px system-ui'; ctx.fillText('TAXI', 0, -26);
    ctx.fillStyle = '#fff7cc';
    ctx.beginPath(); ctx.arc(-9, -22, 3.5, 0, 7); ctx.arc(9, -22, 3.5, 0, 7); ctx.fill();
    ctx.restore();
    if (s.carrying) { ctx.font = '20px serif'; ctx.fillText('🧍', t.x + 20, t.y - 20); }
  }, []);
  useEffect(() => { draw(); }, [draw, status]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current; const t = s.taxi;
    s.t += dt; s.crashCd = Math.max(0, s.crashCd - dt);
    timeRef.current -= dt;
    setTime(Math.max(0, Math.ceil(timeRef.current)));
    if (timeRef.current <= 0) {
      setStatus('over'); submit(scoreRef.current); sfx.over();
      setMessage(`⏰ Time! ${faresRef.current} fares delivered, score ${scoreRef.current}.`);
      draw(); return;
    }
    const k = keys.current;
    const accel = (k.has('up') ? 1 : 0) - (k.has('down') ? 0.7 : 0);
    t.speed += accel * 260 * dt;
    t.speed *= Math.pow(0.35, dt); // drag
    t.speed = Math.max(-90, Math.min(235, t.speed));
    const steer = (k.has('left') ? -1 : 0) + (k.has('right') ? 1 : 0);
    if (Math.abs(t.speed) > 4) t.angle += steer * 2.9 * dt * Math.sign(t.speed) * Math.min(1, Math.abs(t.speed) / 90);
    t.x += Math.cos(t.angle) * t.speed * dt;
    t.y += Math.sin(t.angle) * t.speed * dt;
    t.x = Math.max(18, Math.min(W - 18, t.x));
    t.y = Math.max(18, Math.min(H - 18, t.y));
    // traffic
    for (const car of s.cars) {
      car.x += car.vx * dt; car.y += car.vy * dt;
      if (car.x < -40) car.x = W + 40; if (car.x > W + 40) car.x = -40;
      if (car.y < -40) car.y = H + 40; if (car.y > H + 40) car.y = -40;
      if (s.crashCd === 0 && Math.hypot(car.x - t.x, car.y - t.y) < 34) {
        s.crashCd = 1; t.speed *= -0.35;
        scoreRef.current = Math.max(0, scoreRef.current - 30); setScore(scoreRef.current);
        setMessage('💥 Crash! −30 points. Watch the traffic!');
        sfx.hit();
      }
    }
    // coins
    s.coins = s.coins.filter((c) => {
      if (Math.hypot(c.x - t.x, c.y - t.y) < 30) {
        scoreRef.current += 25; setScore(scoreRef.current); beep(1174, 0.07);
        return false;
      }
      return true;
    });
    if (s.coins.length < 3) s.coins.push(onRoad());
    // pickup / dropoff
    const target = s.carrying ? s.dest : s.passenger;
    if (Math.hypot(target.x - t.x, target.y - t.y) < 40) {
      if (!s.carrying) {
        s.carrying = true;
        do { s.dest = onRoad(); } while (Math.hypot(s.dest.x - t.x, s.dest.y - t.y) < 260);
        setMessage('🧍 Passenger aboard! Follow the green arrow to the flag!');
        sfx.score();
      } else {
        s.carrying = false;
        faresRef.current++; setFares(faresRef.current);
        const fare = 150 + Math.round(Math.min(120, Math.abs(t.speed)));
        scoreRef.current += fare; setScore(scoreRef.current);
        timeRef.current += 12;
        setMessage(`🏁 Delivered! +${fare} points, +12 seconds. Next passenger!`);
        sfx.win();
        do { s.passenger = onRoad(); } while (Math.hypot(s.passenger.x - t.x, s.passenger.y - t.y) < 200);
      }
    }
    draw();
  });

  const start = () => { reset(); setStatus('playing'); sfx.click(); };
  useKeys((e) => {
    const map: Record<string, string> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
    if (map[e.code]) { e.preventDefault(); keys.current.add(map[e.code]); }
    if (e.code === 'Space') { e.preventDefault(); if (status !== 'playing') start(); }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [status]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      const map: Record<string, string> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
      if (map[e.code]) keys.current.delete(map[e.code]);
    };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const pad = (dirName: string, label: string) => (
    <button type="button" aria-label={`Drive ${dirName}`}
      className="btn-secondary !px-4 !py-3 text-lg select-none"
      onPointerDown={(e) => { e.preventDefault(); keys.current.add(dirName); }}
      onPointerUp={() => keys.current.delete(dirName)}
      onPointerLeave={() => keys.current.delete(dirName)}
      onPointerCancel={() => keys.current.delete(dirName)}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['Score', score], ['Fares', fares], ['Time', `${time}s`], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="taxi-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="taxi-board"
          className="game-canvas h-auto w-full rounded-2xl shadow-lg"
          aria-label="Taxi Dash game — drive with arrow keys or on-screen pedals" />
        {(status === 'ready' || status === 'over' || status === 'paused') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'ready' ? '🚕 Taxi Dash' : status === 'paused' ? '⏸ Paused' : `🏁 ${fares} fares!`}</p>
              <p className="mt-1 font-semibold">{status === 'ready' ? '90 seconds. Pick up, drop off, repeat!' : status === 'over' ? `Score ${score}` : ''}</p>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] items-center justify-between gap-2">
        <span className="flex gap-2">{pad('left', '◀')}{pad('right', '▶')}</span>
        <span className="text-center text-sm opacity-70">Arrows / WASD drive · follow the arrow</span>
        <span className="flex gap-2">{pad('down', '▼ Brake')}{pad('up', '▲ Gas')}</span>
      </div>
    </div>
  );
}
