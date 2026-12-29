import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Rolling Thunder-style: two-floor spy action. Shoot masked agents,
// leap between floors, hide in doorways to dodge bullets, grab ammo
// from marked doors, and reach the exit before the timer dies.
interface Enemy { x: number; floor: number; hp: number; shootT: number; kind: 'agent' | 'brute'; }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; floor: number; yOff: number; vy: number; face: number;
  hp: number; ammo: number; score: number; stage: number; time: number; cam: number;
  enemies: Enemy[]; shots: { x: number; floor: number; dx: number; foe: boolean }[];
  doors: { x: number; floor: number; ammo: boolean }[]; hiding: boolean; msg: string; fireCd: number; hurtT: number;
}
const LEN = 2600;
function makeStage(stage: number): Pick<S, 'enemies' | 'doors'> {
  const enemies: Enemy[] = [];
  for (let i = 0; i < 9 + stage * 2; i++) {
    enemies.push({ x: 420 + i * 210 + Math.random() * 90, floor: i % 2, hp: i % 4 === 3 ? 3 : 1, shootT: 1 + Math.random() * 1.6, kind: i % 4 === 3 ? 'brute' : 'agent' });
  }
  const doors = [300, 850, 1400, 1950].flatMap((x) => [{ x, floor: 0, ammo: x % 2 === 0 }, { x: x + 260, floor: 1, ammo: x % 3 === 0 }]);
  doors.forEach((d, i) => { d.ammo = i % 3 === 0; });
  return { enemies, doors };
}
const fresh = (): S => ({ phase: 'ready', x: 90, floor: 0, yOff: 0, vy: 0, face: 1, hp: 3, ammo: 24,
  score: 0, stage: 1, time: 99, cam: 0, ...makeStage(1), shots: [], hiding: false, fireCd: 0, hurtT: 0,
  msg: 'Infiltrate! Shoot agents, leap floors with ▲, hide in doorways (▼), reach the exit!' });
export default function RollingThunder() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('rolling-thunder');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S) => {
    if (cur.hurtT > 0 || cur.hiding) return;
    cur.hp--; cur.hurtT = 1.1; sfx.hit();
    if (cur.hp <= 0) { cur.phase = 'over'; cur.msg = '🕶️ Agent down!'; submit(cur.score); sfx.over(); }
    else cur.msg = `Hit! ${cur.hp} HP left — hide in a doorway to dodge!`;
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.time -= dt; cur.fireCd -= dt; cur.hurtT = Math.max(0, cur.hurtT - dt);
    if (cur.time <= 0) { cur.phase = 'over'; cur.msg = '⏰ Time up — the base locks down!'; submit(cur.score); sfx.over(); }
    const nearDoor = cur.doors.find((d) => d.floor === cur.floor && Math.abs(d.x - cur.x) < 34);
    cur.hiding = !!(k.has('arrowdown') || k.has('s')) && !!nearDoor;
    if (cur.hiding && nearDoor?.ammo) {
      nearDoor.ammo = false; cur.ammo += 18; cur.score += 100;
      cur.msg = '🔫 Ammo door! +18 bullets.'; sfx.score();
    }
    if (!cur.hiding) {
      if (k.has('arrowleft') || k.has('a')) { cur.x = Math.max(30, cur.x - dt * 235); cur.face = -1; }
      if (k.has('arrowright') || k.has('d')) { cur.x = Math.min(LEN, cur.x + dt * 235); cur.face = 1; }
    }
    // leap between floors
    if ((k.has('arrowup') || k.has('w')) && cur.yOff === 0) { cur.vy = -560; }
    if (cur.vy !== 0 || cur.yOff < 0) {
      cur.yOff += cur.vy * dt; cur.vy += 1500 * dt;
      if (cur.floor === 0 && cur.yOff <= -168) { cur.floor = 1; cur.yOff = 0; cur.vy = 0; }
      else if (cur.floor === 1 && cur.yOff >= 168) { cur.floor = 0; cur.yOff = 0; cur.vy = 0; }
      else if (cur.vy > 0 && cur.yOff >= 0 && cur.floor === 0) { cur.yOff = 0; cur.vy = 0; }
      else if (cur.vy > 0 && cur.yOff >= 0 && cur.floor === 1) { /* falling through to lower floor handled above */ }
    }
    if ((k.has(' ') || k.has('z')) && cur.fireCd <= 0 && !cur.hiding) {
      if (cur.ammo > 0) {
        cur.ammo--; cur.fireCd = 0.22;
        cur.shots.push({ x: cur.x + cur.face * 24, floor: cur.floor, dx: cur.face * 640, foe: false }); sfx.click();
      } else { cur.fireCd = 0.4; cur.msg = '🔫 Out of ammo! Find an ammo door (▼ to enter).'; }
    }
    cur.enemies.forEach((e) => {
      const dx = cur.x - e.x;
      if (Math.abs(dx) < 520 && e.floor === cur.floor) {
        e.shootT -= dt;
        if (Math.abs(dx) > 150) e.x += Math.sign(dx) * dt * (e.kind === 'brute' ? 52 : 74);
        if (e.shootT <= 0 && Math.abs(dx) < 460) {
          e.shootT = 1.5 + Math.random() * 1.3 - cur.stage * 0.08;
          cur.shots.push({ x: e.x + Math.sign(dx) * 22, floor: e.floor, dx: Math.sign(dx) * 330, foe: true });
        }
        if (Math.abs(dx) < 34 && e.floor === cur.floor) hurt(cur);
      }
    });
    cur.shots = cur.shots.filter((sh) => {
      sh.x += sh.dx * dt;
      if (sh.x < cur.cam - 60 || sh.x > cur.cam + 820) return false;
      if (sh.foe) {
        if (sh.floor === cur.floor && Math.abs(sh.x - cur.x) < 20 && cur.yOff === 0) { hurt(cur); return false; }
        return true;
      }
      const hit = cur.enemies.find((e) => e.floor === sh.floor && Math.abs(e.x - sh.x) < 24);
      if (hit) {
        hit.hp--;
        if (hit.hp <= 0) { cur.enemies = cur.enemies.filter((e) => e !== hit); cur.score += hit.kind === 'brute' ? 400 : 200; sfx.score(); }
        return false;
      }
      return true;
    });
    if (cur.x >= LEN - 40) {
      cur.stage++; cur.score += 1000 + Math.round(cur.time) * 10;
      const st = makeStage(cur.stage);
      cur.enemies = st.enemies; cur.doors = st.doors; cur.shots = [];
      cur.x = 90; cur.floor = 0; cur.time = 99; cur.ammo += 12; cur.hp = Math.min(3, cur.hp + 1);
      cur.msg = `🚪 Stage clear! Stage ${cur.stage} — more agents, faster shots!`; sfx.win();
    }
    cur.cam = Math.max(0, Math.min(LEN - 680, cur.x - 300));
    draw(); sync();
  });
  const floorY = (f: number) => (f === 0 ? 392 : 224);
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current; const W = 720, H = 440;
    g.fillStyle = '#111827'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1f2937'; g.fillRect(0, 60, W, 330);
    // brick pattern
    g.strokeStyle = 'rgba(255,255,255,.06)';
    for (let y = 70; y < 390; y += 22) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (const f of [0, 1]) {
      const y = floorY(f);
      g.fillStyle = '#374151'; g.fillRect(0, y, W, 14);
      g.fillStyle = '#f59e0b'; g.fillRect(0, y, W, 3);
      g.fillStyle = '#0f172a'; g.fillRect(0, y + 14, W, f === 0 ? 36 : 60);
    }
    g.textAlign = 'center';
    cur.doors.forEach((d) => {
      const x = d.x - cur.cam; if (x < -50 || x > W + 50) return;
      const y = floorY(d.floor);
      g.fillStyle = d.ammo ? '#14532d' : '#292524'; g.fillRect(x - 24, y - 96, 48, 96);
      g.strokeStyle = d.ammo ? '#22c55e' : '#78716c'; g.lineWidth = 3; g.strokeRect(x - 24, y - 96, 48, 96);
      g.font = '20px serif'; g.fillText(d.ammo ? '🔫' : '🚪', x, y - 58);
    });
    // exit
    const ex = LEN - 20 - cur.cam;
    if (ex < W + 60) {
      g.fillStyle = '#065f46'; g.fillRect(ex - 28, floorY(0) - 120, 56, 120);
      g.font = 'bold 15px sans-serif'; g.fillStyle = '#a7f3d0'; g.fillText('EXIT', ex, floorY(0) - 92);
      g.font = '26px serif'; g.fillText('🚪', ex, floorY(0) - 50);
    }
    cur.enemies.forEach((e) => {
      const x = e.x - cur.cam; if (x < -50 || x > W + 50) return;
      g.font = e.kind === 'brute' ? '46px serif' : '38px serif';
      g.fillText(e.kind === 'brute' ? '🦍' : '🥷', x, floorY(e.floor) - 8);
      if (e.hp > 1) { g.fillStyle = '#ef4444'; g.fillRect(x - 18, floorY(e.floor) - 62, 36 * e.hp / 3, 5); }
    });
    cur.shots.forEach((sh) => {
      g.fillStyle = sh.foe ? '#f87171' : '#fde047';
      g.fillRect(sh.x - cur.cam - 5, floorY(sh.floor) - 46, 10, 3);
    });
    const px = cur.x - cur.cam;
    const py = floorY(cur.floor) + cur.yOff;
    if (!cur.hiding && !(cur.hurtT > 0 && Math.floor(cur.hurtT * 10) % 2 === 0)) {
      g.save(); g.translate(px, py - 8); g.scale(cur.face, 1);
      g.font = '42px serif'; g.fillText('🕵️', 0, 0); g.restore();
    }
    if (cur.hiding) { g.font = 'bold 13px sans-serif'; g.fillStyle = '#bbf7d0'; g.fillText('HIDDEN', px, py - 108); }
  };
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="rolling-thunder-board" data-phase={s.phase} data-score={s.score} data-prog={Math.round(s.x / LEN * 100)} data-hp={s.hp} data-ammo={s.ammo}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['HP', '❤️'.repeat(Math.max(0, s.hp)) || '—'], ['Ammo', s.ammo], ['⏱', Math.max(0, Math.ceil(s.time))], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Retry</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-slate-100 px-4 py-2 text-sm font-medium dark:bg-slate-900" aria-live="polite">
        {s.phase === 'over' ? `${s.msg} Score ${s.score}, stage ${s.stage}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={440} className="w-full rounded-2xl shadow" aria-label="Rolling Thunder game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲ Leap</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🔫 Fire</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼ Hide</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀▶ move · ▲ leap floors · ▼ hide in doorways (ammo doors refill) · Space shoot.</p>
    </div>
  );
}
