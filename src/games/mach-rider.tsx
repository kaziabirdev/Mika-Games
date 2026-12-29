import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Mach Rider: post-apocalyptic motorcycle combat. Race the endless
// highway, weave between cars, blast enemy riders, grab fuel —
// reach each sector checkpoint before the tank runs dry!
const W = 720, H = 420;
interface Foe { x: number; y: number; vx: number; vy: number; hp: number; kind: string }
interface Shot { x: number; y: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'clear'; stage: number;
  x: number; speed: number; dist: number; fuel: number; hp: number;
  score: number; kills: number; foes: Foe[]; shots: Shot[]; spawnT: number; road: number;
  keys: Set<string>; fireCd: number; invuln: number; msg: string;
}
const fresh = (): S => ({ phase: 'ready', stage: 1, x: W / 2, speed: 0, dist: 0, fuel: 100, hp: 3,
  score: 0, kills: 0, foes: [], shots: [], spawnT: 0, road: 0, keys: new Set(), fireCd: 0, invuln: 0,
  msg: '🏍️ Mach Rider! Hold ▲ to accelerate, ◀ ▶ steer, Space shoots. Reach 3000m before fuel runs out!' });

export default function MachRider() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('mach-rider'); const s = ref.current;
  const start = () => { const cur = ref.current; if (cur.phase === 'ready') { cur.phase = 'play'; sync(); } };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    const accel = cur.keys.has('arrowup') || cur.keys.has('w');
    const brake = cur.keys.has('arrowdown') || cur.keys.has('s');
    cur.speed = Math.max(0, Math.min(1, cur.speed + (accel ? 0.55 : brake ? -0.9 : -0.12) * dt));
    const steer = (cur.keys.has('arrowright') || cur.keys.has('d') ? 1 : 0) - (cur.keys.has('arrowleft') || cur.keys.has('a') ? 1 : 0);
    cur.x = Math.max(150, Math.min(W - 150, cur.x + steer * (140 + cur.speed * 220) * dt));
    const v = cur.speed * (260 + cur.stage * 30);
    cur.dist += v * dt * 0.14; cur.road = (cur.road + v * dt) % 60;
    cur.fuel -= dt * (1.1 + cur.speed * 1.6);
    cur.fireCd -= dt; cur.invuln -= dt;
    if ((cur.keys.has(' ') || cur.keys.has('x')) && cur.fireCd <= 0) {
      cur.fireCd = 0.22; cur.shots.push({ x: cur.x, y: H - 96 }); sfx.click();
    }
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && cur.speed > 0.15) {
      cur.spawnT = Math.max(0.55, 1.25 - cur.stage * 0.1) * (0.7 + Math.random() * 0.7);
      const kinds = ['🏍️', '🚗', '🚙', '🛵'];
      cur.foes.push({ x: 170 + Math.random() * (W - 340), y: -50, vx: (Math.random() - 0.5) * 40,
        vy: 60 + Math.random() * 70, hp: Math.random() < 0.3 ? 2 : 1, kind: kinds[Math.floor(Math.random() * kinds.length)] });
    }
    for (const sh of cur.shots) sh.y -= 560 * dt;
    cur.shots = cur.shots.filter((sh) => sh.y > -20);
    for (const f of cur.foes) { f.y += (f.vy + v * 0.55) * dt; f.x += f.vx * dt; }
    for (const sh of cur.shots) for (const f of cur.foes) {
      if (f.hp > 0 && Math.abs(sh.x - f.x) < 34 && Math.abs(sh.y - f.y) < 40) {
        sh.y = -99; f.hp--;
        if (f.hp <= 0) { cur.kills++; cur.score += 300; cur.fuel = Math.min(100, cur.fuel + 4); sfx.score(); }
      }
    }
    cur.foes = cur.foes.filter((f) => {
      if (f.hp <= 0 || f.y > H + 60) return false;
      if (cur.invuln <= 0 && Math.abs(f.x - cur.x) < 42 && Math.abs(f.y - (H - 70)) < 46) {
        cur.hp--; cur.invuln = 1.4; cur.speed *= 0.35; sfx.hit();
        cur.msg = cur.hp > 0 ? `💥 Crash! ${cur.hp} armour left — keep riding!` : '💥 Wrecked!';
        return false;
      }
      return true;
    });
    cur.score += Math.round(v * dt * 0.06);
    if (cur.dist >= 3000) {
      cur.phase = 'clear'; cur.score += 1000 + Math.round(cur.fuel) * 10; submit(cur.score); sfx.win();
      cur.msg = `🏁 Sector ${cur.stage} clear! Score ${cur.score}. Next sector is faster with more traffic!`;
    } else if (cur.fuel <= 0 || cur.hp <= 0) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = cur.fuel <= 0 ? `⛽ Out of fuel at ${Math.round(cur.dist)}m. Score ${cur.score}.` : `💥 Wrecked at ${Math.round(cur.dist)}m. Score ${cur.score}.`;
    }
    sync();
  });

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    ctx.fillStyle = '#1c1917'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#292524'; ctx.fillRect(0, 0, 120, H); ctx.fillRect(W - 120, 0, 120, H);
    ctx.fillStyle = '#44403c'; ctx.fillRect(120, 0, W - 240, H);
    ctx.fillStyle = '#facc15';
    for (let y = -60 + cur.road; y < H; y += 60) { ctx.fillRect(W / 2 - 4, y, 8, 34); ctx.fillRect(150, y, 5, 30); ctx.fillRect(W - 155, y, 5, 30); }
    ctx.font = '34px system-ui'; ctx.textAlign = 'center';
    for (let y = 20; y < H; y += 90) { ctx.fillText('🌵', 60, y + (cur.road % 90)); ctx.fillText('🪨', W - 60, y + 40 + (cur.road % 90)); }
    ctx.fillStyle = '#fde68a';
    for (const sh of cur.shots) ctx.fillRect(sh.x - 3, sh.y - 12, 6, 16);
    ctx.font = '52px system-ui';
    for (const f of cur.foes) ctx.fillText(f.kind, f.x, f.y + 18);
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      ctx.font = '64px system-ui'; ctx.fillText('🏍️', cur.x, H - 42);
    }
    ctx.fillStyle = '#0c0a09'; ctx.fillRect(16, 14, 170, 16);
    ctx.fillStyle = cur.fuel > 30 ? '#22c55e' : '#ef4444'; ctx.fillRect(18, 16, 166 * Math.max(0, cur.fuel) / 100, 12);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`⛽ ${Math.max(0, Math.round(cur.fuel))}%`, 20, 48);
    ctx.fillText(`${Math.round(cur.dist)}m / 3000m`, 20, 68);
  });

  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    cur.keys.add(k);
    if (cur.phase === 'ready' && (k === ' ' || k === 'enter')) start();
    const up = (ev: KeyboardEvent) => cur.keys.delete(ev.key.toLowerCase());
    window.addEventListener('keyup', up, { once: true });
  }, []); // eslint-disable-line
  const holdBtn = (k: string) => ({
    onPointerDown: () => { ref.current.keys.add(k); if (ref.current.phase === 'ready') start(); },
    onPointerUp: () => ref.current.keys.delete(k), onPointerLeave: () => ref.current.keys.delete(k),
  });
  return (
    <div data-testid="mach-rider-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills}
      data-dist={Math.round(s.dist)} data-fuel={Math.round(s.fuel)} data-hp={s.hp} data-stage={s.stage}>
      <Hud items={[['Sector', s.stage], ['Distance', `${Math.round(s.dist)}m`], ['Fuel', `${Math.max(0, Math.round(s.fuel))}%`], ['Score', s.score], ['Kills', s.kills], ['Armour', '❤️'.repeat(Math.max(0, s.hp))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Mach Rider highway" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>🏍️ Start riding</button>}
        {s.phase === 'clear' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; cur.stage++; cur.dist = 0; cur.fuel = 100; cur.hp = 3; cur.foes = []; cur.shots = []; cur.speed = 0; cur.phase = 'play'; cur.msg = `Sector ${cur.stage} — faster, denser traffic!`; sync(); }}>Sector {s.stage + 1} ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Ride again ▶</button>}
      </div>
      <div className="mt-2 flex justify-center gap-2 sm:hidden">
        <button type="button" aria-label="Steer left" className="btn-secondary !px-5 !py-3" {...holdBtn('arrowleft')}>◀</button>
        <button type="button" aria-label="Accelerate" className="btn-secondary !px-5 !py-3" {...holdBtn('arrowup')}>▲ Gas</button>
        <button type="button" aria-label="Shoot" className="btn-secondary !px-5 !py-3" {...holdBtn(' ')}>🔫</button>
        <button type="button" aria-label="Steer right" className="btn-secondary !px-5 !py-3" {...holdBtn('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">▲ accelerate · ▼ brake · ◀ ▶ steer · Space shoot · blast riders for fuel · reach 3000m per sector</p>
    </div>
  );
}
