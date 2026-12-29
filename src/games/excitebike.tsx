import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Excitebike: side-scrolling motocross. Throttle, change lanes, hit
// ramps and land level (◀ ▶ pitch in the air) — land nose-first and
// you crash. Turbo overheats the engine; cool strips reset the gauge.
const W = 720, H = 420, TRACK = 2400;
interface Rival { dist: number; lane: number; pace: number; color: string }
interface S {
  phase: 'ready' | 'race' | 'paused' | 'over'; dist: number; speed: number; lane: number; laneY: number;
  air: number; vy: number; pitch: number; temp: number; crashes: number; time: number; jumps: number;
  rivals: Rival[]; keys: Set<string>; msg: string; place: number; touch: Record<string, boolean>;
}
const fresh = (): S => ({ phase: 'ready', dist: 0, speed: 0, lane: 1, laneY: 1, air: 0, vy: 0, pitch: 0,
  temp: 0, crashes: 0, time: 0, jumps: 0, place: 0, keys: new Set(), touch: {},
  rivals: [0, 1, 2].map((i) => ({ dist: 0, lane: i, pace: 21 + i * 1.6, color: ['#3b82f6', '#22c55e', '#a855f7'][i] })),
  msg: '🏍️ Hold ▶ throttle, ▲▼ change lane, ramps launch you — pitch with ◀ ▶ in the air and land level!' });
const rampsAt = (d: number) => Math.floor(d / 300) * 300 + 180;
const isRamp = (d: number) => Math.abs(d - rampsAt(d)) < 14;
const isMud = (d: number) => (d % 520) > 400 && (d % 520) < 470;
const isCool = (d: number) => (d % 700) > 560 && (d % 700) < 640;

export default function Excitebike() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('excitebike'); const s = ref.current;

  const start = () => { const cur = fresh(); cur.phase = 'race'; cur.msg = '🏁 GO! Watch the temperature gauge on turbo (hold ▶ + X)!'; ref.current = cur; sync(); };
  const held = (cur: S, k: string) => cur.keys.has(k) || cur.touch[k];
  useRaf(s.phase === 'race', (dt) => {
    const cur = ref.current;
    cur.time += dt;
    const throttle = held(cur, 'ArrowRight') || held(cur, 'd');
    const turbo = throttle && (held(cur, 'x') || held(cur, 'X'));
    if (cur.air > 0) {
      cur.vy -= 26 * dt; cur.air += cur.vy * dt;
      if (held(cur, 'ArrowLeft') || held(cur, 'a')) cur.pitch -= 1.5 * dt;
      if (throttle) cur.pitch += 1.5 * dt;
      cur.speed = Math.max(10, cur.speed - 2 * dt);
      if (cur.air <= 0) {
        cur.air = 0;
        if (Math.abs(cur.pitch) > 0.9) {
          cur.crashes++; cur.speed = 3; cur.pitch = 0; sfx.hit();
          cur.msg = `💥 Crashed landing! (${cur.crashes}) Land level next time — pitch gently.`;
        } else { cur.jumps++; cur.pitch = 0; sfx.score(); cur.msg = `✨ Clean landing! Jump ${cur.jumps} — keep it pinned!`; }
      }
    } else {
      if (held(cur, 'ArrowUp') || held(cur, 'w')) cur.lane = Math.max(0, cur.lane - 2.2 * dt);
      if (held(cur, 'ArrowDown') || held(cur, 's')) cur.lane = Math.min(3, cur.lane + 2.2 * dt);
      const target = turbo ? 34 : throttle ? 26 : 8;
      cur.speed += (target - cur.speed) * Math.min(1, dt * 1.6);
      if (isMud(cur.dist)) cur.speed = Math.min(cur.speed, 13);
      if (turbo) { cur.temp += dt * 16; if (cur.temp >= 100) { cur.temp = 55; cur.speed = 6; cur.crashes++; sfx.hit(); cur.msg = '🌡️ OVERHEATED! Engine cut — use cool strips (blue) to reset.'; } }
      else cur.temp = Math.max(0, cur.temp - dt * 9);
      if (isCool(cur.dist)) cur.temp = Math.max(0, cur.temp - dt * 60);
      if (isRamp(cur.dist) && cur.speed > 15) { cur.air = 0.1; cur.vy = 7 + cur.speed * 0.22; cur.pitch = -0.25; sfx.click(); }
    }
    cur.laneY += (cur.lane - cur.laneY) * Math.min(1, dt * 8);
    cur.dist += cur.speed * dt;
    for (const r of cur.rivals) r.dist += (r.pace + Math.sin(cur.time + r.lane) * 1.5) * dt;
    if (cur.dist >= TRACK) {
      cur.phase = 'over';
      cur.place = 1 + cur.rivals.filter((r) => r.dist > cur.dist).length;
      const scorePts = Math.max(100, 4000 - Math.floor(cur.time) * 25 - cur.crashes * 250 + cur.jumps * 100);
      submit(scorePts);
      cur.msg = `🏁 Finished ${['🥇 1st', '🥈 2nd', '🥉 3rd', '4th'][cur.place - 1]} in ${cur.time.toFixed(1)}s · ${cur.jumps} clean jumps · ${cur.crashes} crashes · ${scorePts} pts`;
      if (cur.place === 1) sfx.win(); else sfx.over();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(0.55, '#bae6fd'); sky.addColorStop(0.56, '#92400e'); sky.addColorStop(1, '#78350f');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '34px serif';
    for (let i = 0; i < 8; i++) ctx.fillText('🌴', ((i * 190 - cur.dist * 4) % (W + 120) + W + 120) % (W + 120) - 60, 120);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`🏁 ${Math.max(0, Math.floor(TRACK - cur.dist))}m to finish`, 14, 26);
    // temperature gauge
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(W - 190, 12, 170, 16);
    ctx.fillStyle = cur.temp > 75 ? '#ef4444' : cur.temp > 45 ? '#f59e0b' : '#22c55e';
    ctx.fillRect(W - 188, 14, 166 * Math.min(1, cur.temp / 100), 12);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('TEMP', W - 188, 40);
    const laneTop = 215, laneH = 46;
    for (let l = 0; l < 4; l++) {
      const y = laneTop + l * laneH;
      ctx.fillStyle = l % 2 ? '#b45309' : '#d97706'; ctx.fillRect(0, y, W, laneH - 4);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      for (let x = -((cur.dist * 14) % 60); x < W; x += 60) ctx.fillRect(x, y + laneH - 9, 34, 3);
    }
    // features ahead
    for (let d = Math.floor(cur.dist / 20) * 20; d < cur.dist + 90; d += 20) {
      const x = 170 + (d - cur.dist) * 7;
      if (x < -80 || x > W + 80) continue;
      if (isRamp(d)) { ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.moveTo(x, laneTop + 4 * laneH - 8); ctx.lineTo(x + 52, laneTop + 4 * laneH - 8); ctx.lineTo(x + 52, laneTop + 4 * laneH - 52); ctx.closePath(); ctx.fill(); }
      if (isMud(d)) { ctx.fillStyle = 'rgba(69,26,3,.75)'; ctx.fillRect(x, laneTop + laneH, 120, laneH * 2); ctx.font = '20px serif'; ctx.fillText('🟤', x + 40, laneTop + laneH * 2); }
      if (isCool(d)) { ctx.fillStyle = 'rgba(56,189,248,.8)'; ctx.fillRect(x, laneTop, 110, 4 * laneH - 8); ctx.font = '20px serif'; ctx.fillText('❄️', x + 42, laneTop + 30); }
    }
    const bike = (x: number, y: number, color: string, pitch: number, emoji: string) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(pitch);
      ctx.font = '40px serif'; ctx.textAlign = 'center'; ctx.fillText(emoji, 0, 12);
      ctx.fillStyle = color; ctx.fillRect(-20, 14, 40, 5);
      ctx.restore(); ctx.textAlign = 'left';
    };
    for (const r of cur.rivals) {
      const x = 170 + (r.dist - cur.dist) * 7;
      if (x > -60 && x < W + 60) bike(x, laneTop + r.lane * laneH + 30, r.color, 0, '🏍️');
    }
    bike(170, laneTop + cur.laneY * laneH + 30 - cur.air * 34, '#ef4444', cur.pitch, '🏍️');
    if (cur.phase === 'ready') { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🏍️ EXCITEBIKE', W / 2, H / 2 - 10); ctx.font = '17px sans-serif'; ctx.fillText('Throttle, ramps, level landings!', W / 2, H / 2 + 24); ctx.textAlign = 'left'; }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault(); ref.current.keys.add(e.key); };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key);
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const touchBtn = (k: string, label: string) => (
    <button type="button" aria-label={label} className="btn-secondary min-w-0 flex-1 !px-2 !py-3"
      onPointerDown={(e) => { e.preventDefault(); ref.current.touch[k] = true; }}
      onPointerUp={() => { ref.current.touch[k] = false; }} onPointerLeave={() => { ref.current.touch[k] = false; }}>{label}</button>
  );
  return (
    <div data-testid="excitebike-board" data-phase={s.phase} data-dist={Math.floor(s.dist)} data-speed={Math.round(s.speed)}
      data-jumps={s.jumps} data-crashes={s.crashes} data-temp={Math.round(s.temp)}>
      <Hud items={[['Distance', `${Math.floor(s.dist)}/${TRACK}m`], ['Speed', Math.round(s.speed)], ['Jumps', s.jumps], ['Crashes', s.crashes], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'race'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'race') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="overflow-hidden rounded-2xl shadow-lg"><canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Excitebike track" /></div>
      <div className="mt-3 flex flex-wrap gap-2">
        {s.phase !== 'race' && s.phase !== 'paused'
          ? <button type="button" className="btn-primary flex-1 !py-3" onClick={start}>🏁 Start race</button>
          : <>{touchBtn('ArrowUp', '▲ Lane')}{touchBtn('ArrowDown', '▼ Lane')}{touchBtn('ArrowLeft', '◀ Pitch')}{touchBtn('ArrowRight', '▶ Throttle')}{touchBtn('x', '🔥 Turbo')}</>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">▶ throttle · X turbo (overheats!) · ▲▼ lanes · ◀ ▶ pitch in air · mud slows you · ❄️ cool strips reset temperature · land level or crash</p>
    </div>
  );
}
