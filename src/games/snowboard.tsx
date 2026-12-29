import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Snowboard Downhill: carve down a pseudo-3D mountain. Steer ◀ ▶, tuck ▲
// for speed, brake ▼, hit ramps and throw tricks in the air (Q/E spin,
// W grab) — land clean for big points, land mid-trick and you crash.
// Thread the slalom gates, dodge pines and rocks, beat the checkpoints.
const W = 760, H = 500, HORIZON = 168;
interface Obj { z: number; x: number; type: 'tree' | 'rock' | 'gate' | 'ramp' | 'coin'; done: boolean }
const curveAt = (z: number) => Math.sin(z * 0.00055) * 1.25 + Math.sin(z * 0.0013 + 2.1) * 0.6;

export default function Snowboard() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    z: 0, x: 0, speed: 0, score: 0, time: 40, distance: 0, checkpoint: 2400, gates: 0, tricks: 0,
    air: 0, airT: 0, airDur: 0, spin: 0, grab: 0, trickPts: 0, crashT: 0, combo: 1,
    objs: [] as Obj[], spawnZ: 300, keys: new Set<string>(),
    touch: { left: false, right: false, tuck: false, brake: false },
    msg: '', msgT: 0, lean: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, speed: 0, time: 40, distance: 0, gates: 0 });
  const [msg, setMsg] = useState('◀ ▶ carve · ▲ tuck · ▼ brake. Ramps launch you — Q/E spin, W grab in the air!');
  const { best, submit } = useHighScore('snowboard');
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    const s = st.current;
    s.z = 0; s.x = 0; s.speed = 0; s.score = 0; s.time = 40; s.distance = 0;
    s.checkpoint = 2400; s.gates = 0; s.tricks = 0; s.air = 0; s.airT = 0; s.spin = 0;
    s.grab = 0; s.trickPts = 0; s.crashT = 0; s.combo = 1; s.objs = []; s.spawnZ = 320; s.lean = 0;
    setHud({ score: 0, speed: 0, time: 40, distance: 0, gates: 0 });
    setMsg('◀ ▶ carve · ▲ tuck · ▼ brake. Ramps launch you — Q/E spin, W grab in the air!');
  }, []);

  const trick = useCallback((kind: 'spinL' | 'spinR' | 'grab') => {
    const s = st.current;
    if (statusRef.current !== 'playing' || s.air <= 0) return;
    if (kind === 'grab') {
      if (s.grab === 0) { s.grab = 1; s.trickPts += 150; s.msg = '🤙 Indy grab +150'; s.msgT = 1.1; beep(760, 0.07); }
    } else {
      s.spin += kind === 'spinL' ? -180 : 180;
      s.trickPts += 200;
      s.msg = `${Math.abs(s.spin)}° spin… land it!`;
      s.msgT = 1.1;
      beep(620 + Math.abs(s.spin) / 2, 0.07, 'triangle', 0.04);
    }
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key.startsWith('Arrow') || k === ' ') e.preventDefault();
      if (!e.repeat) {
        if (k === 'q') trick('spinL');
        if (k === 'e') trick('spinR');
        if (k === 'w' || k === ' ') trick('grab');
        if (statusRef.current === 'ready' && (e.key.startsWith('Arrow') || k === ' ')) setStatus('playing');
      }
      st.current.keys.add(k);
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [trick]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // sky + peaks
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON + 40);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HORIZON + 40);
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(96, 54, 28, 0, 7); ctx.fill();
    for (const [mx, mh, mw] of [[60, 120, 260], [300, 150, 320], [560, 110, 280]] as const) {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.moveTo(mx, HORIZON + 6); ctx.lineTo(mx + mw / 2, HORIZON + 6 - mh); ctx.lineTo(mx + mw, HORIZON + 6); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(mx + mw / 2 - 34, HORIZON + 6 - mh + 40); ctx.lineTo(mx + mw / 2, HORIZON + 6 - mh);
      ctx.lineTo(mx + mw / 2 + 34, HORIZON + 6 - mh + 40); ctx.lineTo(mx + mw / 2 + 12, HORIZON + 6 - mh + 30);
      ctx.lineTo(mx + mw / 2, HORIZON + 6 - mh + 42); ctx.lineTo(mx + mw / 2 - 14, HORIZON + 6 - mh + 30);
      ctx.closePath(); ctx.fill();
    }
    // slope segments far→near
    const SEG = 26;
    let cx = W / 2 - s.x * 150;
    let dx = 0;
    const rows: { y: number; cx: number; half: number; z: number }[] = [];
    for (let i = SEG; i >= 0; i--) {
      const p = i / SEG;
      const y = HORIZON + Math.pow(1 - p, 2.1) * (H - HORIZON);
      const half = 30 + Math.pow(1 - p, 1.65) * 330;
      rows.push({ y, cx, half, z: s.z + p * 1700 });
      dx += curveAt(s.z + p * 1700) * 2.6 * p;
      cx += dx * 0.22;
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i], b = rows[i + 1];
      const stripe = Math.floor(a.z / 110) % 2 === 0;
      ctx.fillStyle = stripe ? '#f1f5f9' : '#e2e8f0';
      ctx.fillRect(0, a.y, W, b.y - a.y + 1);
      // piste
      ctx.fillStyle = stripe ? '#ffffff' : '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(a.cx - a.half, a.y); ctx.lineTo(a.cx + a.half, a.y);
      ctx.lineTo(b.cx + b.half, b.y); ctx.lineTo(b.cx - b.half, b.y);
      ctx.fill();
      // edge lines
      ctx.fillStyle = '#38bdf8';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(a.cx + side * a.half - 3, a.y); ctx.lineTo(a.cx + side * a.half + 3, a.y);
        ctx.lineTo(b.cx + side * b.half + 3, b.y); ctx.lineTo(b.cx + side * b.half - 3, b.y);
        ctx.fill();
      }
    }
    const project = (oz: number, ox: number) => {
      const dz = oz - s.z;
      if (dz < -40 || dz > 1700) return null;
      const p = Math.max(0, dz / 1700);
      const y = HORIZON + Math.pow(1 - p, 2.1) * (H - HORIZON);
      const half = 30 + Math.pow(1 - p, 1.65) * 330;
      // centre x at that depth (approx via curve integral steps)
      let ccx = W / 2 - s.x * 150; let ddx = 0;
      const steps = 26;
      for (let i = steps; i >= 0; i--) {
        const pp = i / steps;
        if (pp <= p) break;
        ddx += curveAt(s.z + pp * 1700) * 2.6 * pp;
        ccx += ddx * 0.22;
      }
      return { x: ccx + ox * half, y, scale: Math.pow(1 - p, 1.5) };
    };
    // objects far→near
    const sorted = [...s.objs].sort((a, b) => b.z - a.z);
    for (const o of sorted) {
      const pr = project(o.z, o.x);
      if (!pr || pr.scale < 0.02) continue;
      const size = 14 + pr.scale * 62;
      ctx.font = `${size}px system-ui`; ctx.textAlign = 'center';
      if (o.type === 'tree') ctx.fillText('🌲', pr.x, pr.y);
      else if (o.type === 'rock') ctx.fillText('🪨', pr.x, pr.y);
      else if (o.type === 'coin') ctx.fillText('⭐', pr.x, pr.y - size * 0.5);
      else if (o.type === 'ramp') {
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(pr.x - size * 0.9, pr.y); ctx.lineTo(pr.x + size * 0.9, pr.y);
        ctx.lineTo(pr.x + size * 0.55, pr.y - size * 0.62); ctx.lineTo(pr.x - size * 0.55, pr.y - size * 0.62);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(9, size * 0.34)}px system-ui`;
        ctx.fillText('▲▲', pr.x, pr.y - size * 0.16);
      } else if (o.type === 'gate') {
        ctx.strokeStyle = o.done ? '#22c55e' : '#ef4444'; ctx.lineWidth = Math.max(2, size * 0.09);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(pr.x + side * size * 1.05, pr.y);
          ctx.lineTo(pr.x + side * size * 1.05, pr.y - size * 1.15);
          ctx.stroke();
          ctx.fillStyle = side < 0 ? '#2563eb' : '#ef4444';
          ctx.fillRect(pr.x + side * size * 1.05, pr.y - size * 1.15, size * 0.42 * (side < 0 ? 1 : -1), size * 0.3);
        }
      }
    }
    // rider
    {
      const airLift = s.air > 0 ? Math.sin(Math.min(1, s.airT / Math.max(0.01, s.airDur)) * Math.PI) * 118 : 0;
      const rx = W / 2, ry = H - 74 - airLift;
      ctx.fillStyle = 'rgba(15,23,42,.28)';
      ctx.beginPath(); ctx.ellipse(rx, H - 58, 34 - airLift * 0.14, 8, 0, 0, 7); ctx.fill();
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(s.crashT > 0 ? s.crashT * 7 : s.lean * 0.34 + (s.spin % 360) * (Math.PI / 180) * 0.9);
      ctx.font = '58px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('🏂', 0, 22);
      ctx.restore();
      if (s.air > 0 && s.trickPts > 0) {
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(rx - 92, ry - 92, 184, 34);
        ctx.fillStyle = '#fde047'; ctx.font = 'bold 19px system-ui';
        ctx.fillText(`Trick bank: ${s.trickPts}`, rx, ry - 69);
      }
    }
    // speed lines when tucking fast
    if (s.speed > 62 && s.crashT <= 0) {
      ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2;
      for (let i = 0; i < 7; i++) {
        const lx = (i * 127 + Math.floor(s.z * 0.7) % 97) % W;
        const ly = 190 + ((i * 61 + Math.floor(s.z * 1.7)) % 260);
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + 30); ctx.stroke();
      }
    }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W / 2 - 240, 18, 480, 42);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.msg, W / 2, 46);
    }
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('🏂 Snowboard Downhill', W / 2, H / 2 - 16);
      ctx.font = '16px system-ui';
      ctx.fillText('Press ▲ to drop in. Gates +200 · clean tricks multiply!', W / 2, H / 2 + 20);
    }
  }, []);

  useEffect(() => { draw(); }, [draw, status]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    if (s.msgT > 0) s.msgT -= dt;
    const k = s.keys;
    const left = k.has('arrowleft') || k.has('a') || s.touch.left;
    const right = k.has('arrowright') || k.has('d') || s.touch.right;
    const tuck = k.has('arrowup') || s.touch.tuck;
    const brake = k.has('arrowdown') || k.has('s') || s.touch.brake;

    if (s.crashT > 0) {
      s.crashT -= dt;
      s.speed = Math.max(0, s.speed - 90 * dt);
    } else {
      const target = tuck ? 88 : brake ? 30 : 58;
      s.speed += (target - s.speed) * Math.min(1, dt * (tuck ? 0.55 : 0.9));
      const steer = (right ? 1 : 0) - (left ? 1 : 0);
      s.lean += (steer - s.lean) * Math.min(1, dt * 7);
      s.x += steer * dt * (s.air > 0 ? 0.55 : 1.55);
      s.x -= curveAt(s.z) * dt * (s.speed / 88) * 0.34; // centrifugal push
      if (Math.abs(s.x) > 1.06) {
        s.x = Math.sign(s.x) * 1.06;
        s.speed = Math.max(26, s.speed - 26 * dt); // deep snow drag
      }
    }
    const dz = s.speed * 13.5 * dt;
    s.z += dz;
    s.distance = Math.floor(s.z / 10);
    s.score += Math.floor(dz * 0.14 * (s.speed > 70 ? 2 : 1));
    s.time -= dt;
    if (s.z >= s.checkpoint) {
      s.checkpoint += 2400;
      s.time += 22;
      s.score += 500;
      s.msg = '⏱️ Checkpoint! +22s, +500';
      s.msgT = 2;
      sfx.score();
    }
    if (s.time <= 0) {
      s.time = 0;
      setStatus('over'); submit(s.score); sfx.over();
      setMsg(`🏁 Run over — ${s.distance}m, ${s.gates} gates, ${s.tricks} tricks. Score ${s.score}.`);
      setHud({ score: s.score, speed: 0, time: 0, distance: s.distance, gates: s.gates });
      draw();
      return;
    }
    // spawn objects
    while (s.spawnZ < s.z + 1750) {
      const r = Math.random();
      const density = Math.min(0.5, s.z / 26000);
      if (r < 0.34 + density) {
        s.objs.push({ z: s.spawnZ, x: (Math.random() * 2 - 1) * 0.92, type: Math.random() < 0.68 ? 'tree' : 'rock', done: false });
      } else if (r < 0.52) {
        s.objs.push({ z: s.spawnZ, x: (Math.random() * 2 - 1) * 0.55, type: 'gate', done: false });
      } else if (r < 0.64) {
        s.objs.push({ z: s.spawnZ, x: (Math.random() * 2 - 1) * 0.7, type: 'ramp', done: false });
      } else if (r < 0.8) {
        const gx = (Math.random() * 2 - 1) * 0.8;
        for (let i = 0; i < 3; i++) s.objs.push({ z: s.spawnZ + i * 90, x: gx, type: 'coin', done: false });
      }
      s.spawnZ += 210 + Math.random() * 190;
    }
    s.objs = s.objs.filter((o) => o.z > s.z - 120);
    // airtime
    if (s.air > 0) {
      s.airT += dt;
      if (s.airT >= s.airDur) {
        s.air = 0;
        const spinRem = Math.abs(s.spin % 360);
        const clean = spinRem < 40 || spinRem > 320;
        if (s.trickPts > 0 && clean) {
          const pts = s.trickPts * s.combo;
          s.score += pts; s.tricks++;
          s.msg = `✨ Clean landing! +${pts}${s.combo > 1 ? ` (×${s.combo} combo)` : ''}`;
          s.msgT = 1.9;
          s.combo = Math.min(4, s.combo + 1);
          sfx.win();
        } else if (s.trickPts > 0) {
          s.crashT = 1.15; s.combo = 1; s.speed = 16;
          s.msg = '💥 Sketchy landing — crashed! Trick points lost.';
          s.msgT = 2;
          sfx.hit();
        } else {
          s.score += 60;
          s.msg = 'Clean air +60';
          s.msgT = 1.1;
        }
        s.spin = 0; s.grab = 0; s.trickPts = 0;
      }
    }
    // collisions / pickups
    for (const o of s.objs) {
      if (o.done) continue;
      const rel = o.z - s.z;
      if (rel > 26 || rel < -26) continue;
      const dx = Math.abs(o.x - s.x);
      if (o.type === 'gate') {
        if (rel <= 0) {
          o.done = true;
          if (dx < 0.34) {
            s.gates++; s.score += 200 * s.combo;
            s.msg = `🚩 Gate! +${200 * s.combo}`;
            s.msgT = 1.2;
            beep(880, 0.08);
          } else {
            s.combo = 1;
            s.msg = 'Missed the gate — combo reset.';
            s.msgT = 1.2;
          }
        }
      } else if (o.type === 'coin') {
        if (dx < 0.17) { o.done = true; s.score += 75; beep(1240, 0.06, 'sine', 0.04); }
      } else if (o.type === 'ramp') {
        if (dx < 0.24 && s.air <= 0 && s.crashT <= 0) {
          o.done = true;
          s.air = 1; s.airT = 0;
          s.airDur = 0.85 + s.speed / 88 * 0.75;
          s.spin = 0; s.grab = 0; s.trickPts = 0;
          s.msg = '🚀 Air! Q/E spin · W grab';
          s.msgT = 1.3;
          beep(520, 0.1, 'triangle', 0.04);
        }
      } else { // tree / rock
        if (dx < 0.13 && s.air <= 0 && s.crashT <= 0) {
          o.done = true;
          s.crashT = 1.25; s.combo = 1; s.speed = 14;
          s.score = Math.max(0, s.score - 150);
          s.msg = o.type === 'tree' ? '🌲 Into the pines! −150' : '🪨 Rock strike! −150';
          s.msgT = 1.9;
          sfx.hit();
        }
      }
    }
    setHud({ score: s.score, speed: Math.round(s.speed), time: Math.ceil(s.time), distance: s.distance, gates: s.gates });
    draw();
  }, [draw, submit]);

  useRaf(status === 'playing', step);

  const hold = (key: 'left' | 'right' | 'tuck' | 'brake') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.touch[key] = true; if (status === 'ready') setStatus('playing'); },
    onPointerUp: () => { st.current.touch[key] = false; },
    onPointerLeave: () => { st.current.touch[key] = false; },
    onPointerCancel: () => { st.current.touch[key] = false; },
  });

  return (
    <div data-testid="snowboard-board" data-score={hud.score} data-speed={hud.speed} data-time={hud.time} data-distance={hud.distance} data-gates={hud.gates} data-status={status}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Speed', `${hud.speed} km/h`], ['Time', `${hud.time}s`], ['Distance', `${hud.distance}m`], ['Gates', hud.gates]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Snowboard Downhill game canvas" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Carve left" className="btn-secondary !px-5 !py-3 text-lg" {...hold('left')}>◀</button>
        <button type="button" aria-label="Tuck" className="btn-secondary !px-5 !py-3" {...hold('tuck')}>▲ Tuck</button>
        <button type="button" aria-label="Brake" className="btn-secondary !px-5 !py-3" {...hold('brake')}>▼ Brake</button>
        <button type="button" aria-label="Carve right" className="btn-secondary !px-5 !py-3 text-lg" {...hold('right')}>▶</button>
        <button type="button" aria-label="Spin left" className="btn-primary !px-4 !py-3" onPointerDown={(e) => { e.preventDefault(); trick('spinL'); }}>↩ Spin</button>
        <button type="button" aria-label="Grab" className="btn-primary !px-4 !py-3" onPointerDown={(e) => { e.preventDefault(); trick('grab'); }}>🤙 Grab</button>
        <button type="button" aria-label="Spin right" className="btn-primary !px-4 !py-3" onPointerDown={(e) => { e.preventDefault(); trick('spinR'); }}>↪ Spin</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">Each 180° of spin banks 200, a grab 150 — but only clean landings pay out, multiplied by your combo (up to ×4).</p>
    </div>
  );
}
