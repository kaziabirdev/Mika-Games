import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Road Blasters: pseudo-3D armed highway racer. Blast rally
// checkpoints before time runs out, shoot traffic with Space,
// near-misses build combo, turbo (Shift) scores double.
const W = 760, H = 500, HORIZON = 205;
interface Car { z: number; lane: number; speed: number; emoji: string; passed: boolean }
const TRAFFIC = ['🚗', '🚙', '🚕', '🛻', '🚚', '🚌'];
const curveAt = (z: number) => Math.sin(z * 0.00042) * 1.15 + Math.sin(z * 0.0011 + 1.7) * 0.55;

export default function RoadBlasters() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    z: 0, x: 0, speed: 0, score: 0, combo: 1, time: 45, distance: 0, checkpoint: 2600,
    cars: [] as Car[], keys: new Set<string>(), touch: { left: false, right: false, gas: false, brake: false, turbo: false },
    lean: 0, crash: 0, nearMsg: '', nearT: 0, spawnT: 0, overtakes: 0, topSpeed: 0, kills: 0, blastCd: 0, blastQueued: false,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, speed: 0, time: 45, combo: 1, overtakes: 0, kills: 0 });
  const [msg, setMsg] = useState('💥 Road Blasters! ▲ throttle · ◀ ▶ steer · Space blast · Shift turbo. Hit every rally checkpoint!');
  const { best, submit } = useHighScore('road-blasters');
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    st.current = {
      z: 0, x: 0, speed: 0, score: 0, combo: 1, time: 45, distance: 0, checkpoint: 2600,
      cars: [], keys: new Set(), touch: { left: false, right: false, gas: false, brake: false, turbo: false },
      lean: 0, crash: 0, nearMsg: '', nearT: 0, spawnT: 0.6, overtakes: 0, topSpeed: 0, kills: 0, blastCd: 0, blastQueued: false,
    };
    setHud({ score: 0, speed: 0, time: 45, combo: 1, overtakes: 0, kills: 0 });
    setMsg('💥 Road Blasters! ▲ throttle · ◀ ▶ steer · Space blast · Shift turbo. Hit every rally checkpoint!');
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // sky + sun + sea
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, '#38bdf8'); sky.addColorStop(1, '#bae6fd');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HORIZON);
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(W - 110, 62, 34, 0, 7); ctx.fill();
    ctx.fillStyle = '#0ea5e9'; ctx.fillRect(0, HORIZON - 26, W, 26);
    ctx.fillStyle = '#16a34a'; ctx.fillRect(0, HORIZON, W, H - HORIZON);
    // mountains
    ctx.fillStyle = 'rgba(71,85,105,.75)';
    ctx.beginPath(); ctx.moveTo(0, HORIZON);
    for (let i = 0; i <= 8; i++) ctx.lineTo((W / 8) * i, HORIZON - 34 - ((i * 53) % 64));
    ctx.lineTo(W, HORIZON); ctx.fill();
    // road segments from horizon to camera
    const SEG = 26;
    let roadX = W / 2 - s.x * 130;
    let dx = 0;
    const rows: { y: number; cx: number; half: number; z: number }[] = [];
    for (let i = SEG; i >= 0; i--) {
      const p = i / SEG; // 0 near, 1 far
      const y = HORIZON + Math.pow(1 - p, 2.15) * (H - HORIZON);
      const half = 26 + Math.pow(1 - p, 1.7) * 300;
      rows.push({ y, cx: roadX, half, z: s.z + p * 1500 });
      dx += curveAt(s.z + p * 1500) * 2.4 * p;
      roadX += dx * 0.24;
    }
    // draw far→near
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i], b = rows[i + 1];
      const stripe = Math.floor((a.z) / 90) % 2 === 0;
      ctx.fillStyle = stripe ? '#15803d' : '#16a34a';
      ctx.fillRect(0, a.y, W, b.y - a.y + 1);
      // rumble strips
      ctx.fillStyle = stripe ? '#ef4444' : '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(a.cx - a.half * 1.14, a.y); ctx.lineTo(a.cx + a.half * 1.14, a.y);
      ctx.lineTo(b.cx + b.half * 1.14, b.y); ctx.lineTo(b.cx - b.half * 1.14, b.y);
      ctx.fill();
      ctx.fillStyle = stripe ? '#3f3f46' : '#44444c';
      ctx.beginPath();
      ctx.moveTo(a.cx - a.half, a.y); ctx.lineTo(a.cx + a.half, a.y);
      ctx.lineTo(b.cx + b.half, b.y); ctx.lineTo(b.cx - b.half, b.y);
      ctx.fill();
      // lane dashes
      if (stripe) {
        ctx.fillStyle = '#fde68a';
        for (const laneOff of [-0.34, 0.34]) {
          ctx.beginPath();
          ctx.moveTo(a.cx + a.half * laneOff - a.half * 0.02, a.y);
          ctx.lineTo(a.cx + a.half * laneOff + a.half * 0.02, a.y);
          ctx.lineTo(b.cx + b.half * laneOff + b.half * 0.02, b.y);
          ctx.lineTo(b.cx + b.half * laneOff - b.half * 0.02, b.y);
          ctx.fill();
        }
      }
      // roadside palms
      if (Math.floor(a.z / 260) !== Math.floor(b.z / 260)) {
        ctx.font = `${14 + (1 - i / rows.length) * 44}px system-ui`;
        ctx.textAlign = 'center';
        ctx.fillText('🌴', a.cx - a.half * 1.55, a.y);
        ctx.fillText('🌴', a.cx + a.half * 1.55, a.y);
      }
    }
    const project = (z: number, lane: number) => {
      const rel = z - s.z;
      if (rel < -60 || rel > 1500) return null;
      const p = Math.max(0, Math.min(1, rel / 1500));
      const y = HORIZON + Math.pow(1 - p, 2.15) * (H - HORIZON);
      const half = 26 + Math.pow(1 - p, 1.7) * 300;
      // curve offset: integrate roughly like the road rows
      let cx = W / 2 - s.x * 130; let ddx = 0;
      const steps = 14;
      for (let i = 1; i <= steps; i++) {
        const pp = (i / steps) * p;
        ddx += curveAt(s.z + pp * 1500) * 2.4 * pp;
        cx += ddx * 0.24 * (SEG / steps) * (p > 0 ? 1 : 0) * 0.96;
      }
      return { x: cx + lane * half * 0.62, y, scale: 1 - p, half };
    };
    // traffic far→near
    const sorted = [...s.cars].sort((a, b) => b.z - a.z);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const car of sorted) {
      const pr = project(car.z, car.lane);
      if (!pr) continue;
      const size = 16 + pr.scale * 92;
      ctx.font = `${size}px system-ui`;
      ctx.fillText(car.emoji, pr.x, pr.y - size * 0.32);
    }
    // checkpoint banner distance
    const toCheck = Math.max(0, Math.round(s.checkpoint - s.distance));
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 150, 12, 300, 34, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui';
    ctx.fillText(`⏱ ${Math.ceil(s.time)}s · 🏁 checkpoint ${toCheck}m`, W / 2, 30);
    // player bike
    const turbo = (s.keys.has('Shift') || s.touch.turbo) && s.speed > 60;
    ctx.save();
    ctx.translate(W / 2, H - 62);
    ctx.rotate(s.lean * 0.42 + (turbo ? -0.34 : 0));
    ctx.font = '92px system-ui';
    ctx.fillText('🏎️', 0, 0);
    ctx.restore();
    if (s.crash > 0) {
      ctx.fillStyle = `rgba(239,68,68,${Math.min(0.45, s.crash)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '900 40px system-ui';
      ctx.fillText('💥 CRASH!', W / 2, H / 2);
    }
    if (s.nearT > 0) {
      ctx.fillStyle = '#fde047'; ctx.font = '900 30px system-ui';
      ctx.fillText(s.nearMsg, W / 2, 92);
    }
    // speedometer
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.roundRect(W - 168, H - 74, 154, 60, 12); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '900 30px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(s.speed * 1.55)}`, W - 118, H - 46);
    ctx.font = 'bold 13px system-ui'; ctx.fillText('km/h', W - 62, H - 42);
    if (statusRef.current === 'ready' || statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(8,20,36,.74)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '900 42px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '💥 ROAD BLASTERS' : '🏁 TIME UP!', W / 2, H / 2 - 30);
      ctx.font = '600 19px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? 'Press Play — blast the highway!' : `Score ${s.score} · ${s.overtakes} overtakes · top ${Math.round(s.topSpeed * 1.55)} km/h`, W / 2, H / 2 + 12);
    }
  }, []);

  const step = useCallback((dt: number) => {
    const s = st.current;
    const gas = s.keys.has('ArrowUp') || s.keys.has('w') || s.touch.gas;
    const brake = s.keys.has('ArrowDown') || s.keys.has('s') || s.touch.brake;
    const left = s.keys.has('ArrowLeft') || s.keys.has('a') || s.touch.left;
    const right = s.keys.has('ArrowRight') || s.keys.has('d') || s.touch.right;
    const turbo = (s.keys.has('Shift') || s.touch.turbo) && s.speed > 60;
    s.blastCd -= dt;
    if ((s.keys.has(' ') || s.keys.has('x') || s.blastQueued) && s.blastCd <= 0) {
      s.blastQueued = false;
      s.blastCd = 0.35;
      const target = s.cars.filter((c) => c.z > s.z + 40 && c.z < s.z + 1150 && Math.abs(c.lane - s.x) < 0.78).sort((a, b) => a.z - b.z)[0];
      if (target) { s.cars = s.cars.filter((c) => c !== target); s.kills++; s.score += 250 * s.combo; s.nearMsg = '💥 BLASTED! +250'; s.nearT = 0.9; sfx.hit(); }
      else beep(720, 0.05, 'square', 0.03);
    }
    if (gas) s.speed += 62 * dt;
    else s.speed -= 26 * dt;
    if (brake) s.speed -= 130 * dt;
    s.speed = Math.max(0, Math.min(168, s.speed));
    s.topSpeed = Math.max(s.topSpeed, s.speed);
    const steer = (right ? 1 : 0) - (left ? 1 : 0);
    s.lean += ((steer) - s.lean) * Math.min(1, dt * 9);
    s.x += steer * dt * (0.85 + s.speed / 130) * (turbo ? 0.55 : 1);
    s.x -= curveAt(s.z) * dt * (s.speed / 168) * 0.42; // centrifugal push
    if (Math.abs(s.x) > 1.45) { // off-road rumble slows you
      s.speed = Math.max(38, s.speed - 90 * dt);
      s.x = Math.max(-1.7, Math.min(1.7, s.x));
    }
    s.z += s.speed * dt * 3.1;
    s.distance += s.speed * dt * 3.1;
    s.time -= dt;
    s.crash = Math.max(0, s.crash - dt);
    s.nearT = Math.max(0, s.nearT - dt);
    if (s.distance >= s.checkpoint) {
      s.checkpoint += 2600; s.time += 22; s.score += 500;
      s.nearMsg = '🏁 CHECKPOINT +22s'; s.nearT = 1.6; sfx.win();
      setMsg('Checkpoint reached — +22 seconds! Keep weaving!');
    }
    if (s.time <= 0 && statusRef.current === 'playing') {
      s.time = 0; setStatus('over'); submit(s.score); sfx.over();
      setMsg(`Time up — score ${s.score}, ${s.overtakes} overtakes.`);
    }
    // traffic spawn
    s.spawnT -= dt;
    if (s.spawnT <= 0) {
      s.cars.push({
        z: s.z + 1450, lane: [-0.85, -0.28, 0.28, 0.85][Math.floor(Math.random() * 4)],
        speed: 34 + Math.random() * 30, emoji: TRAFFIC[Math.floor(Math.random() * TRAFFIC.length)], passed: false,
      });
      s.spawnT = Math.max(0.55, 1.5 - s.distance / 9000);
    }
    for (const car of s.cars) car.z += car.speed * dt * 3.1;
    for (const car of [...s.cars]) {
      const rel = car.z - s.z;
      if (!car.passed && rel < -30) {
        car.passed = true;
        s.overtakes++;
        const gap = Math.abs(car.lane - s.x);
        const near = gap < 0.62 && s.speed > 78;
        if (near) {
          s.combo = Math.min(9, s.combo + 1);
          const pts = 100 * s.combo * (turbo ? 2 : 1);
          s.score += pts;
          s.nearMsg = `🔥 NEAR MISS +${pts} (×${s.combo})`;
          s.nearT = 1.1; beep(980, 0.08, 'square', 0.03);
        } else {
          s.score += 40 * (turbo ? 2 : 1);
        }
      }
      if (Math.abs(rel) < 42 && Math.abs(car.lane - s.x) < 0.34 && s.crash <= 0 && s.speed > car.speed + 8) {
        s.crash = 0.9; s.speed = car.speed * 0.55; s.combo = 1;
        s.score = Math.max(0, s.score - 250);
        s.nearMsg = '💥 CRASH −250'; s.nearT = 1.2;
        sfx.hit();
        setMsg('Crash! Combo lost. Ease off and pick your gaps.');
      }
      if (rel < -260) s.cars.splice(s.cars.indexOf(car), 1);
    }
    if (turbo) s.score += Math.round(dt * 26);
    setHud({ score: s.score, speed: Math.round(s.speed), time: Math.ceil(s.time), combo: s.combo, overtakes: s.overtakes, kills: s.kills });
    draw();
  }, [draw, submit]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);
  useKeys((e) => {
    if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
    st.current.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if ((e.key === ' ' || e.key.toLowerCase() === 'x') && !e.repeat) st.current.blastQueued = true;
    if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const touchBtn = (key: 'left' | 'right' | 'gas' | 'brake' | 'turbo', label: string) => (
    <button type="button" aria-label={label} className="btn-secondary touch-none px-4 py-3"
      onPointerDown={(e) => { e.preventDefault(); st.current.touch[key] = true; }}
      onPointerUp={() => { st.current.touch[key] = false; }}
      onPointerLeave={() => { st.current.touch[key] = false; }}
      onPointerCancel={() => { st.current.touch[key] = false; }}>{label}</button>
  );

  return (
    <div data-testid="road-blasters-board" data-score={hud.score} data-speed={hud.speed} data-time={hud.time} data-overtakes={hud.overtakes} data-kills={hud.kills}>
      <Hud items={[['Score', hud.score], ['Speed', `${hud.speed} km/h`], ['Time', `${hud.time}s`], ['Combo', `×${hud.combo}`], ['Overtakes', hud.overtakes], ['Best', best]]}>
        {status !== 'playing'
          ? <button type="button" className="btn-primary" onClick={() => { if (status === 'over') reset(); setStatus('playing'); }}><Play size={16} /> Play</button>
          : <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl bg-sky-300" aria-label="Road Blasters game canvas"
        onPointerDown={(e) => {
          const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
          const fx = (e.clientX - rect.left) / rect.width;
          st.current.touch.left = fx < 0.4; st.current.touch.right = fx > 0.6; st.current.touch.gas = true;
        }}
        onPointerUp={() => { st.current.touch.left = false; st.current.touch.right = false; st.current.touch.gas = false; }}
        onPointerLeave={() => { st.current.touch.left = false; st.current.touch.right = false; st.current.touch.gas = false; }} />
      <p className="mt-2 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused — press Play to resume.' : msg}</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-2">{touchBtn('left', '◀')}{touchBtn('right', '▶')}</div>
        <div className="flex gap-2"><button type="button" aria-label="Blast" className="btn-primary touch-none px-3 py-3" onPointerDown={(e) => { e.preventDefault(); st.current.blastQueued = true; }}>💥</button>{touchBtn('turbo', '🔥')}{touchBtn('brake', '▼')}{touchBtn('gas', '▲ Gas')}</div>
      </div>
    </div>
  );
}
