import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// R.C. Pro-Am: top-down radio-control racing! Three laps against
// three rival cars on a dirt oval. Steer with ◀ ▶, accelerate ▲,
// brake/reverse ▼. Grab 🔥 turbo and 🔧 wrench pickups, avoid oil
// slicks, and stay on the dirt — grass slows you right down.
// Podium points carry into the next, faster race.
const W = 760, H = 500;
const CX = W / 2, CY = H / 2, RX = 290, RY = 165, ROAD = 58;
const trackPoint = (t: number) => ({ x: CX + Math.cos(t) * RX, y: CY + Math.sin(t) * RY });
const distToTrack = (x: number, y: number) => {
  const t = Math.atan2((y - CY) / RY, (x - CX) / RX);
  const p = trackPoint(t);
  return Math.hypot(x - p.x, y - p.y);
};
interface Rival { t: number; speed: number; travel: number; color: string; name: string; wobble: number }
interface Pickup { t: number; kind: 'turbo' | 'wrench'; taken: boolean }
interface S {
  phase: 'ready' | 'race' | 'paused' | 'over';
  x: number; y: number; angle: number; speed: number;
  lap: number; gate: number; progress: number; // progress in quarter laps
  rivals: Rival[]; pickups: Pickup[]; oils: { x: number; y: number }[];
  turboT: number; spinT: number; pickupsGot: number; race: number;
  score: number; position: number; time: number; keys: Set<string>; msg: string;
}
const GATES = [Math.PI / 2, 0, Math.PI * 1.5, Math.PI]; // anticlockwise from the bottom start
function makeRace(race: number, score: number): S {
  const start = trackPoint(Math.PI / 2);
  return {
    phase: 'ready',
    x: start.x, y: start.y + 14, angle: 0, speed: 0,
    lap: 1, gate: 1, progress: 0,
    rivals: [
      { t: Math.PI / 2 + 0.06, speed: 0.52 + race * 0.03, travel: -0.04, color: '#2563eb', name: 'Blue', wobble: 0 },
      { t: Math.PI / 2 - 0.05, speed: 0.55 + race * 0.03, travel: -0.04, color: '#16a34a', name: 'Green', wobble: 2 },
      { t: Math.PI / 2 + 0.12, speed: 0.49 + race * 0.03, travel: -0.04, color: '#9333ea', name: 'Purple', wobble: 4 },
    ],
    pickups: Array.from({ length: 8 }, (_, i) => ({
      t: (i / 8) * Math.PI * 2 + 0.4, kind: i % 2 ? 'wrench' as const : 'turbo' as const, taken: false,
    })),
    oils: [0.9, 2.4, 4.1, 5.5].map((t) => trackPoint(t)),
    turboT: 0, spinT: 0, pickupsGot: 0, race, score,
    position: 4, time: 0, keys: new Set(),
    msg: `🏁 Race ${race}: 3 laps vs Blue, Green and Purple. ▲ accelerate · ◀ ▶ steer · ▼ brake. Grab 🔥 turbo, avoid oil!`,
  };
}

export default function RcProAm() {
  const ref = useRef<S>(makeRace(1, 0));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('rc-pro-am'); const s = ref.current;

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    ctx.fillStyle = '#4ade80'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#22c55e';
    for (let i = 0; i < 40; i++) ctx.fillRect((i * 173) % W, (i * 97) % H, 26, 10);
    // dirt oval
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = ROAD * 2;
    ctx.beginPath(); ctx.ellipse(CX, CY, RX, RY, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = ROAD * 2 - 16;
    ctx.beginPath(); ctx.ellipse(CX, CY, RX, RY, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3; ctx.setLineDash([16, 18]);
    ctx.beginPath(); ctx.ellipse(CX, CY, RX, RY, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // start line + next gate
    const sp = trackPoint(Math.PI / 2);
    ctx.fillStyle = '#111827'; ctx.fillRect(sp.x - 4, sp.y - ROAD, 8, ROAD * 2);
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) ctx.fillRect(sp.x - 4, sp.y - ROAD + i * 20, 8, 10);
    const gp = trackPoint(GATES[cur.gate % 4]);
    ctx.font = '26px serif'; ctx.textAlign = 'center';
    ctx.fillText('🚩', gp.x, gp.y - ROAD - 6);
    // oil
    for (const o of cur.oils) {
      ctx.fillStyle = 'rgba(17,24,39,.8)';
      ctx.beginPath(); ctx.ellipse(o.x, o.y, 20, 12, 0.4, 0, Math.PI * 2); ctx.fill();
    }
    // pickups
    ctx.font = '24px serif';
    for (const p of cur.pickups) {
      if (p.taken) continue;
      const pt = trackPoint(p.t);
      ctx.fillText(p.kind === 'turbo' ? '🔥' : '🔧', pt.x, pt.y + 8);
    }
    const car = (x: number, y: number, angle: number, color: string, label: string) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(-16, -9, 32, 18, 6); ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.fillRect(-13, -13, 9, 5); ctx.fillRect(5, -13, 9, 5);
      ctx.fillRect(-13, 8, 9, 5); ctx.fillRect(5, 8, 9, 5);
      ctx.fillStyle = '#e0f2fe'; ctx.fillRect(-4, -6, 11, 12);
      ctx.restore();
      ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = '#111827';
      ctx.fillText(label, x, y - 18);
    };
    for (const r of cur.rivals) {
      const p = trackPoint(r.t);
      const ahead = trackPoint(r.t + 0.05);
      car(p.x, p.y, Math.atan2(ahead.y - p.y, ahead.x - p.x), r.color, r.name);
    }
    car(cur.x, cur.y, cur.angle + (cur.spinT > 0 ? Math.sin(cur.time * 22) * 0.9 : 0), '#dc2626', 'YOU');
    if (cur.phase === 'ready' || cur.phase === 'over') {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'black 40px sans-serif';
      ctx.fillText(cur.phase === 'ready' ? '🏁 R.C. PRO-AM' : '🏁 RACE OVER', W / 2, H / 2 - 12);
      ctx.font = 'bold 17px sans-serif';
      ctx.fillText(cur.phase === 'ready' ? 'Press Start race — 3 laps!' : `Finished P${cur.position} · score ${cur.score}`, W / 2, H / 2 + 24);
    }
  };
  useEffect(draw);

  useRaf(s.phase === 'race', (dt) => {
    const cur = ref.current;
    cur.time += dt;
    const gas = cur.keys.has('ArrowUp') || cur.keys.has('w');
    const brake = cur.keys.has('ArrowDown') || cur.keys.has('s');
    const left = cur.keys.has('ArrowLeft') || cur.keys.has('a');
    const right = cur.keys.has('ArrowRight') || cur.keys.has('d');
    const offRoad = distToTrack(cur.x, cur.y) > ROAD;
    const maxSpeed = (cur.turboT > 0 ? 330 : 245) * (offRoad ? 0.45 : 1);
    if (gas) cur.speed += 190 * dt;
    else if (brake) cur.speed -= 260 * dt;
    else cur.speed -= cur.speed * 0.7 * dt;
    cur.speed = Math.max(-70, Math.min(maxSpeed, cur.speed));
    cur.turboT = Math.max(0, cur.turboT - dt);
    cur.spinT = Math.max(0, cur.spinT - dt);
    const steer = (left ? -1 : 0) + (right ? 1 : 0);
    if (cur.spinT <= 0) cur.angle += steer * dt * 2.5 * Math.min(1, Math.abs(cur.speed) / 130) * (cur.speed < 0 ? -1 : 1);
    cur.x += Math.cos(cur.angle) * cur.speed * dt;
    cur.y += Math.sin(cur.angle) * cur.speed * dt;
    cur.x = Math.max(18, Math.min(W - 18, cur.x));
    cur.y = Math.max(18, Math.min(H - 18, cur.y));
    // oil spin
    if (cur.spinT <= 0 && Math.abs(cur.speed) > 90) {
      for (const o of cur.oils) {
        if (Math.hypot(cur.x - o.x, cur.y - o.y) < 20) {
          cur.spinT = 0.8; cur.speed *= 0.35; sfx.hit();
          cur.msg = '🛢️ Oil slick! You spin — steer out of it!';
        }
      }
    }
    // pickups
    for (const p of cur.pickups) {
      if (p.taken) continue;
      const pt = trackPoint(p.t);
      if (Math.hypot(cur.x - pt.x, cur.y - pt.y) < 30) {
        p.taken = true; cur.pickupsGot++;
        if (p.kind === 'turbo') { cur.turboT = 2.2; cur.score += 100; cur.msg = '🔥 Turbo! Full speed ahead (+100)!'; }
        else { cur.score += 150; cur.msg = '🔧 Wrench collected (+150) — car tuned!'; }
        sfx.score();
      }
    }
    // gates / laps: gates in order around the oval (counterclockwise from bottom)
    const gateT = GATES[cur.gate % 4];
    const gp = trackPoint(gateT);
    if (Math.hypot(cur.x - gp.x, cur.y - gp.y) < ROAD + 26) {
      cur.gate++; cur.progress++;
      if (cur.progress % 4 === 0) {
        cur.lap++;
        cur.pickups.forEach((p) => { p.taken = false; });
        if (cur.lap > 3) {
          cur.phase = 'over';
          const pts = [1000, 700, 450, 250][cur.position - 1] || 250;
          cur.score += pts; submit(cur.score);
          cur.msg = `🏁 Finished P${cur.position} in race ${cur.race}! +${pts} podium points. Score ${cur.score}.`;
          if (cur.position <= 2) sfx.win(); else sfx.over();
        } else {
          cur.msg = `🏁 Lap ${cur.lap}/3 — position P${cur.position}. Keep pushing!`;
          sfx.score();
        }
      }
    }
    // rivals
    for (const r of cur.rivals) {
      const step = r.speed * dt * (1 + Math.sin(cur.time * 0.7 + r.wobble) * 0.08);
      r.t -= step; r.travel += step / (Math.PI / 2);
      if (r.t < -Math.PI * 1.5) r.t += Math.PI * 2;
    }
    const ahead = cur.rivals.filter((r) => r.travel > cur.progress + 0.5).length;
    cur.position = ahead + 1;
    draw(); sync();
  });

  useKeys((e) => {
    const cur = ref.current;
    if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
    if (e.type === 'keydown') cur.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (e.key === ' ' && cur.phase === 'ready') { cur.phase = 'race'; sync(); }
    if (e.key.toLowerCase() === 'p' && (cur.phase === 'race' || cur.phase === 'paused')) {
      cur.phase = cur.phase === 'paused' ? 'race' : 'paused'; sync();
    }
  });
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const touchBtn = (key: string, label: string) => (
    <button type="button" className="btn-secondary !px-5 !py-3 text-lg" aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); ref.current.keys.add(key); }}
      onPointerUp={() => ref.current.keys.delete(key)}
      onPointerLeave={() => ref.current.keys.delete(key)}>{label}</button>
  );

  return (
    <div data-testid="rc-pro-am-board" data-phase={s.phase} data-lap={s.lap} data-position={s.position}
      data-score={s.score} data-progress={s.progress} data-pickups={s.pickupsGot}
      data-speed={Math.round(Math.abs(s.speed))} data-race={s.race}>
      <Hud items={[['Race', s.race], ['Lap', `${Math.min(3, s.lap)}/3`], ['Position', `P${s.position}`], ['Speed', Math.round(Math.abs(s.speed))], ['Score', s.score], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; if (cur.phase === 'race' || cur.phase === 'paused') { cur.phase = cur.phase === 'paused' ? 'race' : 'paused'; sync(); } }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => { ref.current = makeRace(1, 0); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto block h-auto w-full max-w-[760px] rounded-2xl shadow" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current.phase = 'race'; sfx.click(); sync(); }}>🏁 Start race</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = makeRace(s.race + 1, s.score); sync(); }}>Next race ▶</button>}
        <span className="flex gap-2">{touchBtn('ArrowLeft', '◀')}{touchBtn('ArrowRight', '▶')}</span>
        <span className="flex gap-2">{touchBtn('ArrowDown', '▼ Brake')}{touchBtn('ArrowUp', '▲ Gas')}</span>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Follow the 🚩 gates · grass slows you · oil spins you · 🔥 turbo · 🔧 +150</p>
    </div>
  );
}
