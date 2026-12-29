import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Lane racer: dodge traffic across 3 lanes, speed ramps, near-miss bonuses, coins.
const W = 420, H = 560, LANES = [95, 210, 325];
interface Car { lane: number; y: number; speed: number; emoji: string; passed: boolean }
interface Coin { lane: number; y: number }

export default function LaneRacer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const { best, submit } = useHighScore('lane-racer');
  const st = useRef({ lane: 1, x: LANES[1], cars: [] as Car[], coins: [] as Coin[], dist: 0, speed: 260, spawn: 0, coinSpawn: 2, offset: 0, score: 0, near: 0, bonus: 0 });
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    Object.assign(st.current, { lane: 1, x: LANES[1], cars: [], coins: [], dist: 0, speed: 260, spawn: 0.6, coinSpawn: 2, offset: 0, score: 0, near: 0, bonus: 0 });
    setScore(0); setSpeedKmh(0);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#14532d'; ctx.fillRect(0, 0, W, H); // grass
    ctx.fillStyle = '#166534';
    for (let y = -40; y < H; y += 40) { const yy = y + (s.offset % 40); ctx.fillRect(0, yy, 34, 20); ctx.fillRect(W - 34, yy, 34, 20); }
    ctx.fillStyle = '#3f3f46'; ctx.fillRect(34, 0, W - 68, H); // asphalt
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(40, 0, 5, H); ctx.fillRect(W - 45, 0, 5, H);
    ctx.fillStyle = '#facc15';
    for (const x of [152, 268]) for (let y = -60; y < H; y += 60) ctx.fillRect(x - 3, y + (s.offset % 60), 6, 34);
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of s.coins) ctx.fillText('🪙', LANES[c.lane], c.y);
    ctx.font = '52px serif';
    for (const c of s.cars) { ctx.save(); ctx.translate(LANES[c.lane], c.y); ctx.rotate(Math.PI / 2); ctx.fillText(c.emoji, 0, 0); ctx.restore(); }
    // player car (drawn, top-down)
    const x = s.x, y = H - 84;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.roundRect(-25, -38, 54, 84, 16); ctx.fill();
    ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.roundRect(-27, -44, 54, 88, 16); ctx.fill();
    ctx.fillStyle = '#991b1b'; ctx.beginPath(); ctx.roundRect(-27, 18, 54, 26, 12); ctx.fill();
    ctx.fillStyle = '#bae6fd'; ctx.beginPath(); ctx.roundRect(-20, -30, 40, 22, 7); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-20, 2, 40, 16, 7); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(-22, -46, 10, 6); ctx.fillRect(12, -46, 10, 6);
    ctx.fillStyle = '#111827';
    for (const [wx, wy] of [[-31, -30], [24, -30], [-31, 24], [24, 24]]) { ctx.beginPath(); ctx.roundRect(wx, wy, 8, 18, 3); ctx.fill(); }
    ctx.restore();
    if (s.near > 0) {
      ctx.fillStyle = '#facc15'; ctx.font = 'black 24px system-ui';
      ctx.fillText('NEAR MISS +25', W / 2, 70);
    }
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      const s = st.current;
      s.speed = Math.min(640, s.speed + dt * 7);
      s.dist += s.speed * dt;
      s.offset += s.speed * dt;
      s.near = Math.max(0, s.near - dt);
      s.x += (LANES[s.lane] - s.x) * Math.min(1, dt * 11);
      s.score = Math.floor(s.dist / 12) + s.bonus;
      setScore(s.score); setSpeedKmh(Math.round(s.speed / 4.4));
      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = Math.max(0.55, 1.25 - s.speed / 900) * (0.75 + Math.random() * 0.6);
        const lane = Math.floor(Math.random() * 3);
        // never wall off all three lanes at the same height
        const blocked = new Set(s.cars.filter((c) => c.y < 130).map((c) => c.lane));
        if (!(blocked.size >= 2 && !blocked.has(lane))) {
          s.cars.push({ lane, y: -60, speed: 90 + Math.random() * 90, emoji: ['🚗', '🚙', '🚕', '🚚', '🚌'][Math.floor(Math.random() * 5)], passed: false });
        }
      }
      s.coinSpawn -= dt;
      if (s.coinSpawn <= 0) { s.coinSpawn = 1.6 + Math.random() * 2.4; s.coins.push({ lane: Math.floor(Math.random() * 3), y: -30 }); }
      const py = H - 84;
      for (const c of s.cars) {
        c.y += (s.speed - c.speed) * dt;
        if (!c.passed && c.y > py + 52) {
          c.passed = true;
          if (Math.abs(c.lane - s.lane) === 1) { s.bonus += 25; s.near = 0.9; sfx.score(); }
        }
        if (Math.abs(c.y - py) < 74 && Math.abs(LANES[c.lane] - s.x) < 48) {
          setStatus('over'); submit(s.score); sfx.over(); draw(); return;
        }
      }
      s.cars = s.cars.filter((c) => c.y < H + 70);
      s.coins = s.coins.filter((c) => {
        c.y += s.speed * dt;
        if (Math.abs(c.y - py) < 48 && Math.abs(LANES[c.lane] - s.x) < 44) {
          s.bonus += 50; sfx.eat(); return false;
        }
        return c.y < H + 40;
      });
      draw();
      if (statusRef.current === 'playing') raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, submit]);

  const move = useCallback((d: number) => {
    st.current.lane = Math.max(0, Math.min(2, st.current.lane + d));
    if (statusRef.current === 'ready') setStatus('playing');
    sfx.click();
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') { e.preventDefault(); move(-1); }
      if (k === 'arrowright' || k === 'd') { e.preventDefault(); move(1); }
      if (k === 'p' || k === ' ') { e.preventDefault(); setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' || s === 'ready' ? 'playing' : s)); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [move]);
  const touch = useRef<number | null>(null);
  const start = () => { if (status === 'over') reset(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Speed', `${speedKmh} km/h`]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Race again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[420px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="racer-board" role="img" aria-label="Lane racer game"
          className="game-canvas w-full rounded-2xl shadow-lg"
          onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
          onTouchMove={(e) => {
            if (touch.current === null) return;
            const dx = e.touches[0].clientX - touch.current;
            if (Math.abs(dx) > 36) { move(Math.sign(dx)); touch.current = e.touches[0].clientX; }
          }}
          onPointerDown={(e) => {
            const rect = canvasRef.current!.getBoundingClientRect();
            const rel = (e.clientX - rect.left) / rect.width;
            st.current.lane = rel < 0.38 ? 0 : rel > 0.62 ? 2 : 1;
            if (statusRef.current === 'ready') setStatus('playing');
          }} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-2xl font-black">{status === 'over' ? `Crash! ${score} points` : status === 'paused' ? 'Paused' : 'Ready to race?'}</p>
              <p className="mt-1 text-sm opacity-85">◀ ▶ or swipe to change lanes · near misses +25 · coins +50</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Race again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-4 flex w-56 gap-2 sm:hidden">
        <button type="button" className="btn-secondary flex-1 !py-3 text-lg" aria-label="Move left" onClick={() => move(-1)}>⬅️</button>
        <button type="button" className="btn-secondary flex-1 !py-3 text-lg" aria-label="Move right" onClick={() => move(1)}>➡️</button>
      </div>
    </div>
  );
}
