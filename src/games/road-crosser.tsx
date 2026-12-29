import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Road Crosser: hop across traffic, ride logs and turtles over the river, and
// fill all five home bays. Each level the traffic and river run faster.
const COLS = 15, ROWS = 13, CELL = 48, W = COLS * CELL, H = ROWS * CELL;
const BAYS = [1, 4, 7, 10, 13]; // home-bay columns on row 0
interface Lane { row: number; kind: 'car' | 'truck' | 'log' | 'turtle'; dir: 1 | -1; speed: number; len: number; spacing: number; color: string; dive?: boolean }
const LANES: Lane[] = [
  { row: 1, kind: 'log', dir: 1, speed: 68, len: 152, spacing: 268, color: '#92400e' },
  { row: 2, kind: 'turtle', dir: -1, speed: 58, len: 116, spacing: 238, color: '#15803d', dive: true },
  { row: 3, kind: 'log', dir: 1, speed: 96, len: 196, spacing: 332, color: '#78350f' },
  { row: 4, kind: 'log', dir: -1, speed: 80, len: 132, spacing: 252, color: '#92400e' },
  { row: 5, kind: 'turtle', dir: 1, speed: 64, len: 116, spacing: 246, color: '#16a34a', dive: true },
  { row: 7, kind: 'car', dir: -1, speed: 112, len: 78, spacing: 246, color: '#ef4444' },
  { row: 8, kind: 'truck', dir: 1, speed: 84, len: 132, spacing: 336, color: '#3b82f6' },
  { row: 9, kind: 'car', dir: 1, speed: 142, len: 78, spacing: 268, color: '#f59e0b' },
  { row: 10, kind: 'car', dir: -1, speed: 96, len: 78, spacing: 224, color: '#a855f7' },
  { row: 11, kind: 'truck', dir: 1, speed: 72, len: 114, spacing: 304, color: '#ec4899' },
];
const laneOf = (row: number) => LANES.find((l) => l.row === row);
type Status = 'ready' | 'playing' | 'paused' | 'over';

export default function RoadCrosser() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const st = useRef({
    fx: 7 * CELL + CELL / 2, row: 12, face: -Math.PI / 2,
    anim: null as null | { fx0: number; fy0: number; fx1: number; fy1: number; t: number },
    offsets: LANES.map((_, i) => i * 97), t: 0,
    score: 0, lives: 3, level: 1, timeLeft: 30, homes: [false, false, false, false, false],
    bestRow: 12, banner: '', bannerT: 0,
  });
  const [status, setStatus] = useState<Status>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, time: 30, homes: 0 });
  const [msg, setMsg] = useState('Cross the road, ride the river, fill all 5 home bays!');
  const { best, submit } = useHighScore('road-crosser');
  const statusRef = useRef(status); statusRef.current = status;
  const speedMul = () => Math.min(2.2, 1 + (st.current.level - 1) * 0.18);
  const lifeTime = () => Math.max(20, 32 - st.current.level * 2);

  const placeFrog = useCallback(() => {
    const s = st.current;
    s.fx = 7 * CELL + CELL / 2; s.row = 12; s.anim = null; s.face = -Math.PI / 2;
    s.timeLeft = lifeTime(); s.bestRow = 12;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const reset = useCallback(() => {
    const s = st.current;
    s.score = 0; s.lives = 3; s.level = 1; s.homes = [false, false, false, false, false]; s.banner = '';
    placeFrog(); setHud({ score: 0, lives: 3, level: 1, time: Math.ceil(s.timeLeft), homes: 0 });
    setMsg('Cross the road, ride the river, fill all 5 home bays!');
  }, [placeFrog]);

  // Entity centre positions for a lane (wrapping pattern).
  const entities = useCallback((lane: Lane, li: number): number[] => {
    const count = Math.ceil((W + lane.len) / lane.spacing) + 1;
    const total = lane.spacing * count;
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      const raw = ((i * lane.spacing + st.current.offsets[li]) % total + total) % total;
      out.push(raw - lane.len / 2);
    }
    return out;
  }, []);
  const turtleDown = (li: number, i: number) => ((st.current.t + i * 1.9 + li) % 6.5) > 5.1;
  const turtleSinking = (li: number, i: number) => { const p = (st.current.t + i * 1.9 + li) % 6.5; return p > 4.4 && p <= 5.1; };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    for (let r = 0; r < ROWS; r++) {
      const y = r * CELL;
      if (r === 0) ctx.fillStyle = '#14532d';
      else if (r >= 1 && r <= 5) ctx.fillStyle = r % 2 ? '#1d4ed8' : '#2563eb';
      else if (r === 6 || r === 12) ctx.fillStyle = '#16a34a';
      else ctx.fillStyle = '#27272a';
      ctx.fillRect(0, y, W, CELL);
      if (r >= 7 && r <= 11) { // lane dashes
        ctx.fillStyle = 'rgba(250,204,21,.75)';
        for (let x = 6; x < W; x += 44) ctx.fillRect(x, y + CELL - 3, 24, 3);
      }
      if (r >= 1 && r <= 5) { // river sparkle
        ctx.strokeStyle = 'rgba(191,219,254,.5)'; ctx.lineWidth = 2;
        for (let i = 0; i < 7; i++) {
          const x = ((i * 131 + s.t * 26 * (r % 2 ? 1 : -1)) % W + W) % W;
          ctx.beginPath(); ctx.moveTo(x, y + 12 + (i % 3) * 12); ctx.lineTo(x + 22, y + 12 + (i % 3) * 12); ctx.stroke();
        }
      }
      if (r === 6 || r === 12) {
        ctx.fillStyle = 'rgba(255,255,255,.16)';
        for (let x = 10; x < W; x += 36) ctx.fillRect(x, y + 8 + ((x * 7) % 28), 3, 8);
      }
    }
    // home bays
    BAYS.forEach((col, i) => {
      const x = col * CELL;
      ctx.fillStyle = s.homes[i] ? '#166534' : '#0ea5e9';
      ctx.beginPath(); ctx.roundRect(x + 3, 3, CELL - 6, CELL - 6, 10); ctx.fill();
      ctx.font = '28px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.homes[i] ? '🐸' : '🏠', x + CELL / 2, CELL - 12);
    });
    // lane entities
    LANES.forEach((lane, li) => {
      const cy = lane.row * CELL + CELL / 2;
      entities(lane, li).forEach((cx, i) => {
        const x = cx - lane.len / 2;
        if (lane.kind === 'log') {
          ctx.fillStyle = lane.color;
          ctx.beginPath(); ctx.roundRect(x, cy - 15, lane.len, 30, 15); ctx.fill();
          ctx.strokeStyle = 'rgba(254,215,170,.55)'; ctx.lineWidth = 2;
          for (let lx = x + 16; lx < x + lane.len - 8; lx += 26) { ctx.beginPath(); ctx.moveTo(lx, cy - 11); ctx.lineTo(lx, cy + 11); ctx.stroke(); }
          ctx.fillStyle = '#d6a05a';
          ctx.beginPath(); ctx.ellipse(x + 7, cy, 6, 12, 0, 0, 7); ctx.ellipse(x + lane.len - 7, cy, 6, 12, 0, 0, 7); ctx.fill();
        } else if (lane.kind === 'turtle') {
          const down = lane.dive && turtleDown(li, i), sinking = lane.dive && turtleSinking(li, i);
          ctx.globalAlpha = down ? 0.18 : sinking ? 0.55 : 1;
          const n = 3;
          for (let k = 0; k < n; k++) {
            const tx = x + (k + 0.5) * (lane.len / n);
            ctx.fillStyle = lane.color;
            ctx.beginPath(); ctx.ellipse(tx, cy + (sinking ? 5 : 0), 17, 14, 0, 0, 7); ctx.fill();
            ctx.fillStyle = '#14532d';
            ctx.beginPath(); ctx.ellipse(tx, cy + (sinking ? 5 : 0), 10, 8, 0, 0, 7); ctx.fill();
            ctx.fillStyle = '#4ade80';
            ctx.beginPath(); ctx.arc(tx + lane.dir * 18, cy + (sinking ? 5 : 0), 6, 0, 7); ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else {
          const hgt = lane.kind === 'truck' ? 34 : 30;
          ctx.fillStyle = lane.color;
          ctx.beginPath(); ctx.roundRect(x, cy - hgt / 2, lane.len, hgt, 8); ctx.fill();
          ctx.fillStyle = 'rgba(15,23,42,.85)';
          const cabW = lane.kind === 'truck' ? 26 : 30;
          const cabX = lane.dir === 1 ? x + lane.len - cabW - 6 : x + 6;
          ctx.beginPath(); ctx.roundRect(cabX, cy - hgt / 2 + 5, cabW, hgt - 10, 5); ctx.fill();
          ctx.fillStyle = '#bae6fd';
          ctx.fillRect(lane.dir === 1 ? cabX + cabW - 8 : cabX + 2, cy - hgt / 2 + 8, 6, hgt - 16);
          ctx.fillStyle = '#111827';
          for (const wx of [x + 14, x + lane.len - 14]) for (const wy of [cy - hgt / 2 - 2, cy + hgt / 2 + 2]) {
            ctx.beginPath(); ctx.arc(wx, wy, 6, 0, 7); ctx.fill();
          }
          ctx.fillStyle = '#fef08a';
          const hx = lane.dir === 1 ? x + lane.len - 3 : x + 3;
          ctx.beginPath(); ctx.arc(hx, cy - 9, 3.4, 0, 7); ctx.arc(hx, cy + 9, 3.4, 0, 7); ctx.fill();
        }
      });
    });
    // frog
    let fy = s.row * CELL + CELL / 2, fx = s.fx;
    let hopLift = 0;
    if (s.anim) {
      const p = Math.min(1, s.anim.t / 0.13);
      fx = s.anim.fx0 + (s.anim.fx1 - s.anim.fx0) * p;
      fy = s.anim.fy0 + (s.anim.fy1 - s.anim.fy0) * p;
      hopLift = Math.sin(p * Math.PI) * 7;
    }
    ctx.save(); ctx.translate(fx, fy - hopLift); ctx.rotate(s.face + Math.PI / 2);
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.ellipse(-13, 10, 8, 11, 0.6, 0, 7); ctx.ellipse(13, 10, 8, 11, -0.6, 0, 7); ctx.fill(); // back legs
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 17, 0, 0, 7); ctx.fill(); // body
    ctx.fillStyle = '#bbf7d0'; ctx.beginPath(); ctx.ellipse(0, 4, 8, 10, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.arc(-8, -14, 6.5, 0, 7); ctx.arc(8, -14, 6.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-8, -15, 4.4, 0, 7); ctx.arc(8, -15, 4.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.arc(-8, -16, 2.2, 0, 7); ctx.arc(8, -16, 2.2, 0, 7); ctx.fill();
    ctx.restore();
    // timer bar
    const frac = Math.max(0, s.timeLeft / lifeTime());
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, H - 7, W, 7);
    ctx.fillStyle = frac < 0.25 ? '#ef4444' : '#4ade80'; ctx.fillRect(0, H - 7, W * frac, 7);
    if (s.banner && s.bannerT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, H / 2 - 44, W, 88);
      ctx.fillStyle = '#fff'; ctx.font = '900 38px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.banner, W / 2, H / 2 + 13);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entities]);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  const syncHud = () => {
    const s = st.current;
    const next = { score: s.score, lives: s.lives, level: s.level, time: Math.ceil(s.timeLeft), homes: s.homes.filter(Boolean).length };
    setHud((h) => (h.score === next.score && h.lives === next.lives && h.level === next.level && h.time === next.time && h.homes === next.homes ? h : next));
  };

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt; s.bannerT = Math.max(0, s.bannerT - dt);
    const mul = speedMul();
    LANES.forEach((lane, li) => {
      const total = lane.spacing * (Math.ceil((W + lane.len) / lane.spacing) + 1);
      s.offsets[li] = ((s.offsets[li] + lane.dir * lane.speed * mul * dt) % total + total) % total;
    });
    s.timeLeft -= dt;

    const die = (reason: string) => {
      s.lives--; sfx.hit();
      if (s.lives <= 0) {
        setStatus('over'); submit(s.score); sfx.over();
        setMsg(`${reason} Game over — ${s.score} points, level ${s.level}.`);
      } else {
        s.banner = `💥 ${reason}`; s.bannerT = 1.3;
        setMsg(`${reason} ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`);
        placeFrog();
      }
    };

    if (s.anim) {
      s.anim.t += dt;
      if (s.anim.t >= 0.13) { s.fx = s.anim.fx1; s.anim = null; }
    }
    if (!s.anim && statusRef.current === 'playing') {
      if (s.timeLeft <= 0) die('⏰ Out of time!');
      else if (s.row === 0) {
        const col = Math.floor(s.fx / CELL);
        const bay = BAYS.indexOf(col);
        if (bay >= 0 && !s.homes[bay] && Math.abs(s.fx - (col * CELL + CELL / 2)) < CELL / 2) {
          s.homes[bay] = true;
          const pts = 200 + Math.ceil(s.timeLeft) * 5;
          s.score += pts; sfx.score();
          if (s.homes.every(Boolean)) {
            s.score += 1000; s.level++; s.homes = [false, false, false, false, false];
            if (s.lives < 5) s.lives++;
            s.banner = `🎉 Level ${s.level}!`; s.bannerT = 1.8;
            setMsg(`All 5 bays filled! +${pts} and a 1000 level bonus. Level ${s.level} is faster.`);
            sfx.win();
          } else {
            s.banner = `🏠 Home! +${pts}`; s.bannerT = 1.2;
            setMsg(`Home bay filled! +${pts} (${s.homes.filter(Boolean).length}/5).`);
          }
          placeFrog();
        } else die('🌿 That was hedge, not a home bay!');
      } else {
        const lane = laneOf(s.row);
        if (lane && (lane.kind === 'car' || lane.kind === 'truck')) {
          const li = LANES.indexOf(lane);
          if (entities(lane, li).some((cx) => Math.abs(cx - s.fx) < lane.len / 2 + 12)) die('🚗 Squished by traffic!');
        } else if (lane) { // river: must be riding something
          const li = LANES.indexOf(lane);
          const riding = entities(lane, li).some((cx, i) =>
            Math.abs(cx - s.fx) < lane.len / 2 - 4 && !(lane.kind === 'turtle' && lane.dive && turtleDown(li, i)));
          if (!riding) die('💦 Splash! You drowned.');
          else {
            s.fx += lane.dir * lane.speed * mul * dt;
            if (s.fx < 8 || s.fx > W - 8) die('🌊 Swept away by the river!');
          }
        }
      }
    }
    syncHud(); draw();
  });

  const hop = useCallback((dx: number, dy: number) => {
    const s = st.current;
    if (statusRef.current !== 'playing' || s.anim) return;
    const newRow = Math.max(0, Math.min(ROWS - 1, s.row + dy));
    const newFx = Math.max(CELL / 2, Math.min(W - CELL / 2, s.fx + dx * CELL));
    if (newRow === s.row && newFx === s.fx) return;
    s.face = Math.atan2(dy, dx);
    s.anim = { fx0: s.fx, fy0: s.row * CELL + CELL / 2, fx1: newFx, fy1: newRow * CELL + CELL / 2, t: 0 };
    s.row = newRow;
    if (newRow < s.bestRow) { s.bestRow = newRow; s.score += 10; }
    sfx.click();
  }, []);
  const start = useCallback(() => {
    if (statusRef.current === 'over' || statusRef.current === 'ready') reset();
    setStatus('playing'); sfx.click();
  }, [reset]);

  useKeys((e) => {
    const dirs: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
      ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1],
    };
    if (dirs[e.code]) { e.preventDefault(); if (statusRef.current === 'playing') hop(...dirs[e.code]); }
    if (e.code === 'KeyP') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
    if ((e.code === 'Space' || e.code === 'Enter') && statusRef.current !== 'playing') { e.preventDefault(); start(); }
  }, [hop, start]);

  const padBtn = 'grid h-14 w-14 touch-none select-none place-items-center rounded-2xl bg-violet-100 text-2xl font-black text-violet-800 shadow active:bg-violet-300 dark:bg-violet-900/60 dark:text-violet-100';
  const pad = (dx: number, dy: number, label: string, glyph: string) => (
    <button type="button" className={padBtn} aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); if (statusRef.current === 'playing') hop(dx, dy); else start(); }}>{glyph}</button>
  );

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '0'], ['Level', hud.level], ['Home', `${hud.homes}/5`], ['Time', `${hud.time}s`], ['Best', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')} aria-label="Pause (P)"><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Hop again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }} aria-label="Restart"><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="road-message" aria-live="polite">{msg}</p>
      <div className="relative mx-auto w-full max-w-[640px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="road-board"
          className="w-full touch-none select-none rounded-2xl shadow" aria-label="Road Crosser game board"
          onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={(e) => {
            const from = swipe.current; swipe.current = null;
            if (!from) return;
            const dx = e.clientX - from.x, dy = e.clientY - from.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
            if (statusRef.current !== 'playing') { start(); return; }
            if (Math.abs(dx) > Math.abs(dy)) hop(Math.sign(dx), 0); else hop(0, Math.sign(dy));
          }} />
        {status !== 'playing' && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div className="px-4">
              <p className="text-3xl font-black">{status === 'over' ? `🐸 ${hud.score} points` : status === 'paused' ? 'Paused' : '🐸 Road Crosser'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, hud.score)} · reached level ${hud.level}` : 'Arrows/WASD or swipe to hop · mind the diving turtles!'}</p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Hop again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 grid w-fit grid-cols-3 gap-2" aria-label="Touch controls">
        <span />{pad(0, -1, 'Hop up', '▲')}<span />
        {pad(-1, 0, 'Hop left', '◀')}{pad(0, 1, 'Hop down', '▼')}{pad(1, 0, 'Hop right', '▶')}
      </div>
    </div>
  );
}
