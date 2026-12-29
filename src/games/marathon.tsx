import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Marathon (42.195 km, scaled): alternate taps to run, but pacing is
// everything — sprinting drains stamina, steady rhythm preserves it.
// Grab drinks at aid stations, ease off on hills, and beat three CPU
// rivals. Top two advances to a hotter, hillier race.
const W = 720, H = 440;
const FINISH = 42195;
const STATIONS = [5000, 10000, 15000, 20000, 25000, 30000, 35000, 40000];
const HILLS: [number, number][] = [[8000, 11000], [19000, 23000], [31000, 35500]];
interface Runner { x: number; speed: number; base: number; lane: number; done: number; stamina: number }
interface S {
  phase: 'ready' | 'run' | 'paused' | 'over'; x: number; speed: number; tapSide: number;
  stamina: number; t: number; race: number; cpus: Runner[]; drinks: number; stationIdx: number;
  msg: string; place: number; score: number; wall: boolean;
}
function makeCpus(race: number): Runner[] {
  return [0, 1, 3].map((lane, i) => ({
    x: 0, speed: 0, lane, done: 0, stamina: 100,
    base: 4.55 + race * 0.22 + i * 0.13 + Math.random() * 0.16,
  }));
}
const fresh = (): S => ({
  phase: 'run', x: 0, speed: 0, tapSide: 0, stamina: 100, t: 0, race: 1,
  cpus: makeCpus(1), drinks: 0, stationIdx: 0,
  msg: '🏃 Marathon — alternate ◀ ▶ in a steady rhythm. Do not sprint: stamina is everything!',
  place: 0, score: 0, wall: false,
});
const fmtTime = (t: number) => {
  const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sec = Math.floor(t % 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

export default function Marathon() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('marathon');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const tapSide = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'run') return;
    if (side !== cur.tapSide) {
      cur.tapSide = side;
      const tired = cur.stamina < 25 ? 0.45 : 1;
      cur.speed = Math.min(6.4, cur.speed + 0.34 * tired);
    } else cur.speed = Math.max(0, cur.speed - 0.12);
  };
  const drink = () => {
    const cur = sRef.current;
    if (cur.phase !== 'run') return;
    const near = STATIONS.some((st) => Math.abs(cur.x - st) < 260);
    if (near) {
      cur.stamina = Math.min(100, cur.stamina + 26);
      cur.drinks++;
      cur.speed *= 0.92;
      cur.msg = '🥤 Drink taken! Stamina restored.';
      sfx.score();
    } else {
      cur.msg = '🥤 No aid station here — stations every 5 km (blue flags).';
      sfx.click();
    }
    sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') tapSide(-1);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') tapSide(1);
      if (e.key === ' ') drink();
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  const finishRace = (cur: S) => {
    const cpuDone = cur.cpus.filter((c) => c.done > 0).length;
    cur.place = cpuDone + 1;
    const placePts = [900, 600, 350, 180][cur.place - 1] ?? 80;
    cur.score += placePts + Math.round(cur.stamina * 2);
    const advance = cur.place <= 2;
    cur.msg = `🏁 ${fmtTime(cur.t)} — ${['1st', '2nd', '3rd', '4th'][cur.place - 1]} place! Drinks ${cur.drinks}. ${advance ? `Race ${cur.race + 1} unlocked — hotter and hillier!` : 'Top two advances — pace smarter and retry!'}`;
    submit(cur.score);
    (cur.place === 1 ? sfx.win : sfx.score)();
    cur.phase = 'over';
    sync();
  };
  const nextRace = () => {
    const cur = sRef.current;
    const race = cur.place <= 2 ? cur.race + 1 : cur.race;
    const score = cur.score;
    sRef.current = { ...fresh(), race, cpus: makeCpus(race), score, msg: `🏃 Race ${race} — GO! Steady rhythm, drink at blue flags, ease on hills.` };
    sync();
  };
  useRaf(s.phase === 'run', (dt) => {
    const cur = sRef.current;
    const SIM = 52; // scaled time: full marathon in about 2-3 real minutes of tapping; progress still honest km
    const sdt = dt * SIM;
    cur.t += sdt;
    const onHill = HILLS.some(([a, b]) => cur.x >= a && cur.x <= b);
    const heat = 1 + (cur.race - 1) * 0.16;
    // stamina: drain rises sharply above steady pace
    const drain = Math.max(0, (cur.speed - 4.35)) * 0.55 * heat * (onHill ? 1.7 : 1);
    const recover = cur.speed < 3.9 ? 0.55 : 0.08;
    cur.stamina = Math.max(0, Math.min(100, cur.stamina + (recover - drain) * sdt * 0.075));
    if (cur.stamina <= 0 && !cur.wall) {
      cur.wall = true;
      cur.msg = '🧱 THE WALL! Stamina empty — speed capped until you drink or slow down.';
      sfx.hit();
    }
    if (cur.stamina > 18) cur.wall = false;
    const cap = cur.wall ? 3.1 : onHill ? 5.2 : 6.4;
    cur.speed = Math.min(cap, Math.max(0, cur.speed - dt * (onHill ? 0.55 : 0.34)));
    cur.x += cur.speed * sdt;
    while (cur.stationIdx < STATIONS.length && cur.x > STATIONS[cur.stationIdx] + 260) cur.stationIdx++;
    const nearStation = STATIONS.some((st) => Math.abs(cur.x - st) < 260);
    if (nearStation && Math.random() < dt * 0.7) cur.msg = '🥤 Aid station! Press Space / Drink to restore stamina.';
    if (onHill && Math.random() < dt * 0.35) cur.msg = '⛰️ Hill! Ease the pace or stamina melts.';
    for (const c of cur.cpus) {
      if (c.done) continue;
      const cpuHill = HILLS.some(([a, b]) => c.x >= a && c.x <= b);
      c.stamina = Math.max(8, c.stamina - sdt * 0.0035 * (cpuHill ? 1.6 : 1));
      const target = c.base * (cur.t < 90 ? 0.72 + cur.t / 320 : 1) * (cpuHill ? 0.88 : 1) * (c.stamina < 30 ? 0.9 : 1);
      c.speed += (target - c.speed) * Math.min(1, dt * 1.6);
      c.x += c.speed * sdt;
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
    grad.addColorStop(0, '#fda4af'); grad.addColorStop(0.42, '#fde68a'); grad.addColorStop(0.43, '#78716c'); grad.addColorStop(1, '#44403c');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.font = '30px serif';
    g.fillText('🌇', 70, 58); g.fillText('🏙️', W - 80, 62);
    const VIEW = 2600;
    const cam = Math.max(0, Math.min(FINISH - VIEW, cur.x - 620));
    const sx = (m: number) => (m - cam) / VIEW * W;
    const laneY = [218, 278, 338, 398];
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 3;
    for (let l = 0; l <= 4; l++) {
      const y = 188 + l * 60;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    g.font = 'bold 12px sans-serif';
    for (let km = 0; km <= 42; km++) {
      const m = km * 1000;
      if (sx(m) < -24 || sx(m) > W + 24) continue;
      g.fillStyle = '#fff';
      g.fillText(`${km}k`, sx(m), 182);
      g.fillRect(sx(m) - 1, 188, 2, 240);
    }
    for (const [a, b] of HILLS) {
      if (sx(b) < -30 || sx(a) > W + 30) continue;
      g.fillStyle = 'rgba(120,53,15,.45)';
      g.fillRect(sx(a), 188, sx(b) - sx(a), 240);
      g.font = '26px serif'; g.fillText('⛰️', sx((a + b) / 2), 176);
    }
    g.font = '30px serif';
    for (const st of STATIONS) {
      if (sx(st) < -30 || sx(st) > W + 30) continue;
      g.fillText('🥤', sx(st), 176);
      g.fillStyle = '#38bdf8'; g.fillRect(sx(st) - 2, 188, 4, 240);
    }
    if (sx(FINISH) < W + 50) {
      g.font = '46px serif'; g.fillText('🏁', sx(FINISH), 176);
      g.fillStyle = '#fff'; g.fillRect(sx(FINISH) - 2, 188, 4, 240);
    }
    for (const c of cur.cpus) {
      g.font = '40px serif';
      g.fillText('🏃', sx(c.x), laneY[c.lane] - 2);
    }
    g.font = '46px serif';
    g.fillText(cur.wall ? '🥵' : '🏃', sx(cur.x), laneY[2] - 2);
    g.fillStyle = '#fde68a'; g.font = 'bold 13px sans-serif';
    g.fillText('YOU', sx(cur.x), laneY[2] - 54);
    g.textAlign = 'left'; g.fillStyle = '#111827'; g.font = 'bold 15px sans-serif';
    g.fillText(`Race ${cur.race} · ${fmtTime(cur.t)} · ${(cur.x / 1000).toFixed(1)} / 42.2 km · pace ${cur.speed > 0.2 ? (1000 / cur.speed / 60).toFixed(1) : '—'} min/km`, 14, 26);
    g.fillStyle = '#00000055'; g.fillRect(14, H - 28, 240, 14);
    g.fillStyle = cur.stamina > 45 ? '#4ade80' : cur.stamina > 20 ? '#facc15' : '#ef4444';
    g.fillRect(16, H - 26, 236 * cur.stamina / 100, 10);
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif';
    g.fillText(`Stamina ${Math.round(cur.stamina)}%`, 264, H - 16);
  };
  useEffect(draw);
  return (
    <div data-testid="marathon-board" data-phase={s.phase} data-score={s.score} data-race={s.race}
      data-progress={Math.round(s.x / FINISH * 100)} data-km={Math.round(s.x / 100) / 10}
      data-stamina={Math.round(s.stamina)} data-drinks={s.drinks} data-place={s.place}>
      <Hud items={[['Score', s.score], ['Best', best], ['Race', s.race], ['⏱', fmtTime(s.t)], ['Stamina', `${Math.round(s.stamina)}%`]]}>
        {s.phase === 'ready'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'over'
            ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); nextRace(); }}><Play size={15} /> {s.place <= 2 ? `Race ${s.race + 1}` : 'Retry race'}</button>
            : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; cur.phase = cur.phase === 'paused' ? 'run' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Marathon course" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6" aria-label="Run left" onPointerDown={() => tapSide(-1)}>◀ Run</button>
        <button type="button" className="btn-primary !px-6" aria-label="Drink" onPointerDown={drink}>🥤 Drink</button>
        <button type="button" className="btn-secondary !px-6" aria-label="Run right" onPointerDown={() => tapSide(1)}>Run ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ steady — sprinting drains stamina · Space at 🥤 stations every 5 km · ease on ⛰️ hills · avoid the wall · top two advances.</p>
    </div>
  );
}
