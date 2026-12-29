import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 720, H = 480;
interface Hole {
  par: number; tee: [number, number]; cup: [number, number];
  walls: [number, number, number, number][]; // x,y,w,h
  water: [number, number, number][]; // x,y,r
  sand: [number, number, number][];
  name: string;
}
const HOLES: Hole[] = [
  { name: 'First Tee', par: 2, tee: [110, 240], cup: [610, 240], walls: [], water: [], sand: [[360, 330, 52]] },
  { name: 'The Bend', par: 3, tee: [110, 390], cup: [610, 100], walls: [[330, 170, 26, 310]], water: [], sand: [[520, 330, 46]] },
  { name: 'Pond Hop', par: 3, tee: [100, 240], cup: [620, 240], walls: [], water: [[360, 240, 78]], sand: [[560, 130, 42]] },
  { name: 'Zigzag', par: 3, tee: [100, 100], cup: [620, 390], walls: [[240, 0, 24, 300], [470, 180, 24, 300]], water: [], sand: [[360, 240, 44]] },
  { name: 'Island Green', par: 3, tee: [100, 390], cup: [590, 120], walls: [[300, 250, 180, 24]], water: [[470, 330, 62], [220, 130, 52]], sand: [[590, 250, 48]] },
  { name: 'The Corridor', par: 4, tee: [90, 240], cup: [640, 240], walls: [[210, 110, 300, 24], [210, 346, 300, 24], [350, 210, 24, 60]], water: [], sand: [[580, 120, 40], [150, 380, 40]] },
  { name: 'Sand Trap Alley', par: 3, tee: [110, 120], cup: [610, 370], walls: [[330, 60, 24, 220]], water: [[540, 130, 50]], sand: [[250, 300, 58], [460, 300, 58]] },
  { name: 'Double Trouble', par: 4, tee: [100, 240], cup: [630, 110], walls: [[260, 150, 24, 330], [470, 0, 24, 300]], water: [[365, 390, 48]], sand: [[560, 300, 46]] },
  { name: 'Championship', par: 4, tee: [90, 410], cup: [640, 80], walls: [[220, 190, 24, 290], [420, 0, 24, 290], [300, 330, 200, 22]], water: [[560, 300, 56], [150, 120, 46]], sand: [[360, 140, 48]] },
];
const TOTAL_PAR = HOLES.reduce((s, h) => s + h.par, 0);

export default function MiniGolf() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [holeIdx, setHoleIdx] = useState(0);
  const [strokes, setStrokes] = useState(0);
  const [totalStrokes, setTotalStrokes] = useState(0);
  const [scorecard, setScorecard] = useState<number[]>([]);
  const [message, setMessage] = useState('Drag back from the ball to aim, release to putt!');
  const { best, submit } = useHighScore('mini-golf');
  const st = useRef({
    ball: { x: HOLES[0].tee[0], y: HOLES[0].tee[1], vx: 0, vy: 0 },
    drag: null as null | { x: number; y: number },
    kbAim: 0, kbPower: 0.45, t: 0, sunk: false,
  });
  const holeRef = useRef(0); const strokesRef = useRef(0); const totalRef = useRef(0);
  const statusRef = useRef(status); statusRef.current = status;
  const hole = HOLES[holeIdx];
  const relPar = totalStrokes - HOLES.slice(0, scorecard.length).reduce((s, h) => s + h.par, 0);

  const loadHole = useCallback((idx: number) => {
    holeRef.current = idx; strokesRef.current = 0;
    setHoleIdx(idx); setStrokes(0);
    st.current.ball = { x: HOLES[idx].tee[0], y: HOLES[idx].tee[1], vx: 0, vy: 0 };
    st.current.drag = null; st.current.sunk = false;
    setMessage(`⛳ Hole ${idx + 1}: ${HOLES[idx].name} · Par ${HOLES[idx].par}. Drag back to putt!`);
  }, []);
  const reset = useCallback(() => {
    totalRef.current = 0; setTotalStrokes(0); setScorecard([]);
    loadHole(0);
  }, [loadHole]);
  useEffect(() => { reset(); setStatus('ready'); }, [reset]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current; const h = HOLES[holeRef.current];
    // fairway stripes
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? '#22c55e' : '#16a34a';
      ctx.fillRect((W / 12) * i, 0, W / 12, H);
    }
    ctx.strokeStyle = '#14532d'; ctx.lineWidth = 14; ctx.strokeRect(0, 0, W, H);
    // sand
    for (const [x, y, r] of h.sand) {
      ctx.fillStyle = '#fde68a';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, 0.4, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(217,119,6,.5)';
      for (let i = 0; i < 14; i++) ctx.fillRect(x - r / 2 + ((i * 37) % r), y - r / 3 + ((i * 23) % (r / 1.6)), 3, 3);
    }
    // water
    for (const [x, y, r] of h.water) {
      const g = ctx.createRadialGradient(x - r / 3, y - r / 3, 6, x, y, r);
      g.addColorStop(0, '#7dd3fc'); g.addColorStop(1, '#0369a1');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.74, -0.3, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(x, y, r * 0.62, r * 0.44, -0.3, 0.4, 2.4); ctx.stroke();
    }
    // walls
    for (const [x, y, w, hh] of h.walls) {
      ctx.fillStyle = '#92400e'; ctx.fillRect(x, y, w, hh);
      ctx.fillStyle = '#b45309';
      const horiz = w > hh;
      const len = horiz ? w : hh;
      for (let d = 8; d < len; d += 22) ctx.fillRect(horiz ? x + d : x + 3, horiz ? y + 3 : y + d, horiz ? 3 : w - 6, horiz ? hh - 6 : 3);
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, hh);
    }
    // tee + cup
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.arc(h.tee[0], h.tee[1], 15, 0, 7); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.arc(h.cup[0], h.cup[1], 13, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(h.cup[0], h.cup[1], 15, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(h.cup[0], h.cup[1]); ctx.lineTo(h.cup[0], h.cup[1] - 52); ctx.stroke();
    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.moveTo(h.cup[0], h.cup[1] - 52);
    ctx.lineTo(h.cup[0] + 30 + Math.sin(s.t * 6) * 3, h.cup[1] - 43);
    ctx.lineTo(h.cup[0], h.cup[1] - 34);
    ctx.closePath(); ctx.fill();
    // aim line
    const b = s.ball;
    const speed = Math.hypot(b.vx, b.vy);
    if (statusRef.current === 'playing' && speed < 1 && !s.sunk) {
      let ax: number, ay: number, power: number;
      if (s.drag) {
        ax = b.x - s.drag.x; ay = b.y - s.drag.y;
        power = Math.min(1, Math.hypot(ax, ay) / 190);
      } else {
        ax = Math.cos(s.kbAim); ay = Math.sin(s.kbAim); power = s.kbPower;
      }
      const len = 46 + power * 170;
      const ang = Math.atan2(ay, ax);
      ctx.strokeStyle = power > 0.78 ? '#ef4444' : power > 0.45 ? '#facc15' : '#4ade80';
      ctx.lineWidth = 4; ctx.setLineDash([9, 8]);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + Math.cos(ang) * len, b.y + Math.sin(ang) * len); ctx.stroke();
      ctx.setLineDash([]);
      // power bar
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.beginPath(); ctx.roundRect(b.x - 42, b.y + 24, 84, 11, 6); ctx.fill();
      ctx.fillStyle = power > 0.78 ? '#ef4444' : power > 0.45 ? '#facc15' : '#4ade80';
      ctx.beginPath(); ctx.roundRect(b.x - 42, b.y + 24, 84 * power, 11, 6); ctx.fill();
    }
    // ball
    if (!s.sunk) {
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(b.x + 3, b.y + 6, 11, 5, 0, 0, 7); ctx.fill();
      const g = ctx.createRadialGradient(b.x - 4, b.y - 5, 2, b.x, b.y, 12);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cbd5e1');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(b.x, b.y, 11, 0, 7); ctx.fill();
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }, []);
  useEffect(() => { draw(); }, [draw, status, holeIdx]);

  const sink = useCallback(() => {
    const h = HOLES[holeRef.current];
    const sc = strokesRef.current;
    const diff = sc - h.par;
    const label = sc === 1 ? '🎉 HOLE IN ONE!!!' : diff <= -2 ? '🦅 Eagle!' : diff === -1 ? '🐦 Birdie!' : diff === 0 ? '⛳ Par!' : diff === 1 ? 'Bogey.' : `+${diff} over par.`;
    totalRef.current += sc; setTotalStrokes(totalRef.current);
    setScorecard((card) => [...card, sc]);
    sfx.win();
    if (holeRef.current >= HOLES.length - 1) {
      const points = Math.max(100, 1500 - (totalRef.current - TOTAL_PAR) * 60);
      submit(points);
      setStatus('over');
      setMessage(`${label} Round complete: ${totalRef.current} strokes (par ${TOTAL_PAR}) · ${points} points!`);
    } else {
      setMessage(`${label} Hole ${holeRef.current + 1} done in ${sc}. Next hole…`);
      window.setTimeout(() => { if (statusRef.current === 'playing') loadHole(holeRef.current + 1); }, 1600);
    }
  }, [loadHole, submit]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current; const b = s.ball; const h = HOLES[holeRef.current];
    s.t += dt;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0) {
      const inSand = h.sand.some(([x, y, r]) => Math.hypot(b.x - x, b.y - y) < r);
      const friction = inSand ? 2.6 : 0.85;
      const ns = Math.max(0, speed - friction * 130 * dt - speed * 0.55 * dt);
      if (ns < 7) { b.vx = 0; b.vy = 0; }
      else { b.vx *= ns / speed; b.vy *= ns / speed; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      // boundary bounce
      if (b.x < 20) { b.x = 20; b.vx = Math.abs(b.vx) * 0.72; beep(300, 0.05); }
      if (b.x > W - 20) { b.x = W - 20; b.vx = -Math.abs(b.vx) * 0.72; beep(300, 0.05); }
      if (b.y < 20) { b.y = 20; b.vy = Math.abs(b.vy) * 0.72; beep(300, 0.05); }
      if (b.y > H - 20) { b.y = H - 20; b.vy = -Math.abs(b.vy) * 0.72; beep(300, 0.05); }
      // wall bounce (circle vs AABB, resolve on smaller penetration)
      for (const [x, y, w, hh] of h.walls) {
        const cx = Math.max(x, Math.min(b.x, x + w));
        const cy = Math.max(y, Math.min(b.y, y + hh));
        const dx = b.x - cx, dy = b.y - cy;
        if (dx * dx + dy * dy < 11 * 11) {
          if (Math.abs(dx) > Math.abs(dy)) { b.vx = (dx > 0 ? Math.abs(b.vx) : -Math.abs(b.vx)) * 0.72; b.x = cx + (dx > 0 ? 11 : -11); }
          else { b.vy = (dy > 0 ? Math.abs(b.vy) : -Math.abs(b.vy)) * 0.72; b.y = cy + (dy > 0 ? 11 : -11); }
          beep(260, 0.05, 'triangle');
        }
      }
      // water hazard: +1 penalty, back to tee
      if (h.water.some(([x, y, r]) => Math.hypot(b.x - x, b.y - y) < r * 0.82)) {
        strokesRef.current++; setStrokes(strokesRef.current);
        b.x = h.tee[0]; b.y = h.tee[1]; b.vx = 0; b.vy = 0;
        setMessage('💦 Splash! +1 penalty stroke, back to the tee.');
        sfx.hit();
      }
      // cup
      const cupDist = Math.hypot(b.x - h.cup[0], b.y - h.cup[1]);
      if (cupDist < 15 && Math.hypot(b.vx, b.vy) < 300) {
        b.vx = 0; b.vy = 0; s.sunk = true;
        sink();
      } else if (cupDist < 22 && Math.hypot(b.vx, b.vy) >= 300) {
        setMessage('😱 Too hot — it lips out! Softer next time.');
      }
    }
    draw();
  });

  const shoot = (dx: number, dy: number, power: number) => {
    const s = st.current;
    if (status !== 'playing' || Math.hypot(s.ball.vx, s.ball.vy) > 1 || s.sunk) return;
    const ang = Math.atan2(dy, dx);
    const speed = 90 + power * 560;
    s.ball.vx = Math.cos(ang) * speed;
    s.ball.vy = Math.sin(ang) * speed;
    strokesRef.current++; setStrokes(strokesRef.current);
    beep(520, 0.06, 'triangle', 0.05);
  };
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };
  const start = () => { reset(); setStatus('playing'); sfx.click(); };
  useKeys((e) => {
    if (e.key === 'p' || e.key === 'Escape') { setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s)); return; }
    if (status !== 'playing') { if (e.code === 'Space') { e.preventDefault(); start(); } return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); st.current.kbAim -= 0.09; }
    if (e.key === 'ArrowRight') { e.preventDefault(); st.current.kbAim += 0.09; }
    if (e.key === 'ArrowUp') { e.preventDefault(); st.current.kbPower = Math.min(1, st.current.kbPower + 0.05); }
    if (e.key === 'ArrowDown') { e.preventDefault(); st.current.kbPower = Math.max(0.05, st.current.kbPower - 0.05); }
    if (e.code === 'Space') {
      e.preventDefault();
      shoot(Math.cos(st.current.kbAim), Math.sin(st.current.kbAim), st.current.kbPower);
    }
  }, [status]);

  return (
    <div>
      <Hud items={[['Hole', `${holeIdx + 1} / 9`], ['Par', hole.par], ['Strokes', strokes], ['Total', `${totalStrokes} (${relPar === 0 ? 'E' : relPar > 0 ? `+${relPar}` : relPar})`], ['Best', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="golf-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="golf-board"
          className="game-canvas h-auto w-full cursor-crosshair rounded-2xl shadow-lg"
          onPointerDown={(e) => { if (status === 'playing') st.current.drag = pointer(e); }}
          onPointerMove={(e) => { if (st.current.drag) st.current.drag = pointer(e); }}
          onPointerUp={() => {
            const s = st.current;
            if (s.drag) {
              const dx = s.ball.x - s.drag.x, dy = s.ball.y - s.drag.y;
              const power = Math.min(1, Math.hypot(dx, dy) / 190);
              s.drag = null;
              if (power > 0.04) shoot(dx, dy, power);
            }
          }}
          aria-label="Mini Golf game — drag back from the ball and release to putt" />
        {(status === 'ready' || status === 'over' || status === 'paused') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'ready' ? '⛳ Mini Golf' : status === 'paused' ? '⏸ Paused' : '🏆 Round complete!'}</p>
              <p className="mt-1 font-semibold">{status === 'ready' ? `9 holes · total par ${TOTAL_PAR}` : status === 'over' ? `${totalStrokes} strokes (par ${TOTAL_PAR})` : ''}</p>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 grid max-w-[720px] grid-cols-9 overflow-hidden rounded-xl border border-neutral-200 text-center dark:border-neutral-800" aria-label="Scorecard">
        {HOLES.map((h, i) => (
          <div key={h.name} className={`border-r border-neutral-200 last:border-r-0 dark:border-neutral-800 ${i === holeIdx && status !== 'over' ? 'bg-violet-100 dark:bg-violet-900/40' : 'bg-white dark:bg-neutral-900'}`}>
            <div className="border-b border-neutral-200 py-1 text-[11px] font-bold opacity-60 dark:border-neutral-800">H{i + 1} · P{h.par}</div>
            <div className="py-1 text-sm font-black">{scorecard[i] ?? '—'}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-sm opacity-70">Drag back and release to putt (longer drag = more power). Keyboard: ◀ ▶ aim, ▲ ▼ power, Space putts. Water costs +1, sand slows you down.</p>
    </div>
  );
}
