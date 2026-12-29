import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Spy Hunter — classic vertical road combat. Steer, accelerate
// and brake through curving traffic, shoot enemy cars, drop oil slicks for
// pursuers, and rendezvous with the weapons van for dual guns, oil refills
// and armour. Civilians cost you points and armour — drive clean.
const W = 760, H = 540, PLAYER_Y = 430, ROAD_HALF = 215;
interface Car { z: number; x: number; speed: number; kind: 'enemy' | 'civilian' | 'van'; hp: number; spin: number; id: number }
interface Bullet { z: number; x: number; vz: number }
interface Slick { z: number; x: number }
const curveAt = (z: number) => Math.sin(z * 0.0011) * 95 + Math.sin(z * 0.00037 + 1.7) * 70;

export default function SpyHunter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    z: 0, x: 0, speed: 0, score: 0, armor: 100, kills: 0, level: 1,
    cars: [] as Car[], bullets: [] as Bullet[], slicks: [] as Slick[],
    keys: new Set<string>(), touch: { left: false, right: false, gas: false, brake: false },
    fireCd: 0, hurtCd: 0, spawnT: 0, vanAt: 1800, oil: 3, dual: false, idSeq: 1,
    frame: 0, msg: '', msgT: 0, shake: 0, distScore: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, speed: 0, distance: 0, armor: 100, kills: 0, level: 1, oil: 3 });
  const [msg, setMsg] = useState('🕵️ Spy Hunter! ◀ ▶ steer · ▲ accelerate · Space shoot · X oil · rendezvous with the weapons van!');
  const { best, submit } = useHighScore('spy-hunter');
  const statusRef = useRef(status); statusRef.current = status;

  const spawnCar = useCallback((kind: Car['kind'], ahead = 950 + Math.random() * 500) => {
    const s = st.current;
    s.cars.push({
      z: s.z + ahead,
      x: kind === 'van' ? 1.22 : [-0.66, 0, 0.66][Math.floor(Math.random() * 3)] + (Math.random() - 0.5) * 0.12,
      speed: kind === 'van' ? 250 : kind === 'enemy' ? 235 + Math.random() * 90 + s.level * 8 : 205 + Math.random() * 55,
      kind, hp: kind === 'enemy' ? 2 : 1, spin: 0, id: s.idSeq++,
    });
  }, []);

  const reset = useCallback(() => {
    const s = st.current;
    s.z = 0; s.x = 0; s.speed = 0; s.score = 0; s.armor = 100; s.kills = 0; s.level = 1;
    s.cars = []; s.bullets = []; s.slicks = []; s.fireCd = 0; s.hurtCd = 0;
    s.spawnT = 1.2; s.vanAt = 1800; s.oil = 3; s.dual = false; s.shake = 0; s.distScore = 0;
    spawnCar('enemy', 720);
    s.cars[0].x = 0;
    spawnCar('civilian', 1250);
    setHud({ score: 0, speed: 0, distance: 0, armor: 100, kills: 0, level: 1, oil: 3 });
    setMsg('🕵️ Spy Hunter! ◀ ▶ steer · ▲ accelerate · Space shoot · X oil · rendezvous with the weapons van!');
  }, [spawnCar]);

  const fire = useCallback(() => {
    const s = st.current;
    if (statusRef.current !== 'playing' || s.fireCd > 0) return;
    s.fireCd = 0.24;
    const offsets = s.dual ? [-0.14, 0.14] : [0];
    for (const off of offsets) s.bullets.push({ z: s.z + 55, x: s.x + off, vz: s.speed + 760 });
    beep(840, 0.05, 'square', 0.03);
  }, []);
  const dropOil = useCallback(() => {
    const s = st.current;
    if (statusRef.current !== 'playing' || s.oil <= 0) return;
    s.oil -= 1;
    s.slicks.push({ z: s.z - 70, x: s.x });
    s.msg = `🛢️ Oil slick dropped (${s.oil} left)`;
    s.msgT = 1.2;
    beep(300, 0.12, 'triangle', 0.04);
  }, []);

  useEffect(() => { reset(); }, [reset]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key.startsWith('Arrow') || k === ' ') e.preventDefault();
      if (!e.repeat) {
        if (k === ' ') { if (statusRef.current === 'ready') setStatus('playing'); fire(); }
        if (k === 'x') dropOil();
      }
      st.current.keys.add(k);
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [fire, dropOil]);

  const screenX = useCallback((z: number, x: number) => {
    const s = st.current;
    return W / 2 + (curveAt(z) - curveAt(s.z)) + x * ROAD_HALF;
  }, []);
  const screenY = useCallback((z: number) => PLAYER_Y - (z - st.current.z) * 0.52, []);

  const drawCar = useCallback((ctx: CanvasRenderingContext2D, x: number, y: number, color: string, kind: Car['kind'] | 'player', spin = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);
    const w = kind === 'van' ? 62 : 52, h = kind === 'van' ? 112 : 92;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(4, 6, w * 0.58, h * 0.52, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#111827';
    for (const [wx, wy] of [[-w / 2, -h / 3], [w / 2, -h / 3], [-w / 2, h / 3], [w / 2, h / 3]] as const) {
      ctx.fillRect(wx - 6, wy - 13, 12, 26);
    }
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 13); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, 18, 8); ctx.fill();
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath(); ctx.roundRect(-w / 2 + 7, -h / 5, w - 14, h / 3.4, 7); ctx.fill();
    ctx.fillStyle = 'rgba(15,23,42,0.72)';
    ctx.beginPath(); ctx.roundRect(-w / 2 + 8, h / 8, w - 16, h / 5, 6); ctx.fill();
    if (kind === 'player') {
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(-5, -h / 2 + 4, 10, h - 8);
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(-13, -2, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#3b82f6'; ctx.beginPath(); ctx.arc(13, -2, 7, 0, 7); ctx.fill();
    }
    if (kind === 'enemy') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.moveTo(0, -h / 2 + 8); ctx.lineTo(13, -h / 4); ctx.lineTo(-13, -h / 4); ctx.fill();
    }
    if (kind === 'van') {
      ctx.fillStyle = '#ffffff'; ctx.font = 'black 17px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('ARMS', 0, 28);
    }
    ctx.fillStyle = '#fef08a';
    ctx.beginPath(); ctx.arc(-w / 2 + 9, -h / 2 + 6, 5, 0, 7); ctx.arc(w / 2 - 9, -h / 2 + 6, 5, 0, 7); ctx.fill();
    ctx.restore();
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 12, (Math.random() - 0.5) * s.shake * 8);
    ctx.fillStyle = '#14532d'; ctx.fillRect(-16, -16, W + 32, H + 32);
    // roadside texture stripes
    for (let i = 0; i < 28; i++) {
      const z = s.z + i * 90 - ((s.z * 1) % 90);
      const y = screenY(z);
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y - 46, W, 46);
    }
    // road segments
    for (let i = 16; i >= -2; i--) {
      const z0 = s.z + i * 95, z1 = z0 + 95;
      const y0 = screenY(z0), y1 = screenY(z1);
      const c0 = screenX(z0, 0), c1 = screenX(z1, 0);
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(c0 - ROAD_HALF - 22, y0); ctx.lineTo(c0 + ROAD_HALF + 22, y0);
      ctx.lineTo(c1 + ROAD_HALF + 22, y1); ctx.lineTo(c1 - ROAD_HALF - 22, y1);
      ctx.fill();
      ctx.fillStyle = i % 2 ? '#ef4444' : '#f8fafc';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(c0 + side * (ROAD_HALF + 8) - 7, y0); ctx.lineTo(c0 + side * (ROAD_HALF + 8) + 7, y0);
        ctx.lineTo(c1 + side * (ROAD_HALF + 8) + 7, y1); ctx.lineTo(c1 + side * (ROAD_HALF + 8) - 7, y1);
        ctx.fill();
      }
      if (Math.floor(z0 / 95) % 2 === 0) {
        ctx.fillStyle = 'rgba(248,250,252,0.85)';
        for (const lane of [-0.33, 0.33]) {
          ctx.beginPath();
          ctx.moveTo(screenX(z0, lane) - 4, y0); ctx.lineTo(screenX(z0, lane) + 4, y0);
          ctx.lineTo(screenX(z1, lane) + 4, y1); ctx.lineTo(screenX(z1, lane) - 4, y1);
          ctx.fill();
        }
      }
    }
    // trees / signs
    for (let i = 0; i < 18; i++) {
      const z = s.z + i * 150 - (s.z % 150);
      const side = i % 2 ? -1 : 1;
      const x = screenX(z, side * 1.55), y = screenY(z);
      ctx.fillStyle = '#166534';
      ctx.beginPath(); ctx.arc(x, y, 24 + (i % 3) * 5, 0, 7); ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.arc(x - 8, y - 8, 15, 0, 7); ctx.fill();
    }
    // slicks
    for (const slick of s.slicks) {
      const x = screenX(slick.z, slick.x), y = screenY(slick.z);
      if (y < -60 || y > H + 60) continue;
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.beginPath(); ctx.ellipse(x, y, 48, 22, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(147,197,253,0.5)';
      ctx.beginPath(); ctx.ellipse(x - 12, y - 5, 20, 7, -0.3, 0, 7); ctx.fill();
    }
    // cars far→near
    const sorted = [...s.cars].sort((a, b) => b.z - a.z);
    for (const car of sorted) {
      const y = screenY(car.z);
      if (y < -130 || y > H + 130) continue;
      const x = screenX(car.z, car.x);
      drawCar(ctx, x, y, car.kind === 'enemy' ? '#991b1b' : car.kind === 'van' ? '#f59e0b' : '#2563eb', car.kind, car.spin);
      if (car.kind === 'enemy' && car.hp === 1) {
        ctx.fillStyle = 'rgba(249,115,22,0.8)';
        ctx.beginPath(); ctx.arc(x, y - 28, 13 + Math.sin(s.frame * 0.5) * 4, 0, 7); ctx.fill();
      }
    }
    // bullets
    ctx.fillStyle = '#fde047';
    for (const b of s.bullets) {
      const x = screenX(b.z, b.x), y = screenY(b.z);
      ctx.fillRect(x - 2.5, y - 13, 5, 18);
    }
    // player (blink while hurt-invulnerable)
    if (!(s.hurtCd > 0 && Math.floor(s.frame / 4) % 2 === 0)) {
      drawCar(ctx, screenX(s.z, s.x), PLAYER_Y, '#0f172a', 'player');
    }
    if (s.msgT > 0) {
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 23px system-ui'; ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
      ctx.fillText(s.msg, W / 2, 44);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }, [drawCar, screenX, screenY]);

  const damage = useCallback((amount: number, why: string) => {
    const s = st.current;
    if (s.hurtCd > 0 || statusRef.current !== 'playing') return;
    s.hurtCd = 0.9; s.shake = 1; s.armor -= amount;
    s.msg = why; s.msgT = 1.5;
    sfx.hit();
    if (s.armor <= 0) {
      s.armor = 0;
      submit(s.score); sfx.over();
      setMsg(`💥 Spy car wrecked at ${Math.floor(s.z / 10)}m with ${s.score} points and ${s.kills} takedowns.`);
      setStatus('over');
    }
  }, [submit]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    const k = s.keys;
    const gas = k.has('arrowup') || k.has('w') || s.touch.gas;
    const brake = k.has('arrowdown') || k.has('s') || s.touch.brake;
    const left = k.has('arrowleft') || k.has('a') || s.touch.left;
    const right = k.has('arrowright') || k.has('d') || s.touch.right;
    const maxSpeed = 520 + s.level * 28;
    if (gas) s.speed += 310 * dt;
    else if (brake) s.speed -= 460 * dt;
    else s.speed -= 55 * dt;
    s.speed = Math.max(0, Math.min(maxSpeed, s.speed));
    const steer = 1.55 * Math.min(1, s.speed / 260 + 0.25);
    if (left) s.x -= steer * dt;
    if (right) s.x += steer * dt;
    if (Math.abs(s.x) > 1.08) {
      s.x = Math.max(-1.28, Math.min(1.28, s.x));
      if (s.speed > 260) { s.speed -= 260 * dt; damage(4, '⚠️ Shoulder scrape — armour damaged!'); }
    }
    s.z += s.speed * dt;
    const distPts = Math.floor(s.z / 25);
    if (distPts > s.distScore) { s.score += distPts - s.distScore; s.distScore = distPts; }
    const newLevel = 1 + Math.floor(s.z / 9000);
    if (newLevel > s.level) {
      s.level = newLevel;
      s.msg = `⭐ Level ${s.level} — traffic is faster and meaner!`;
      s.msgT = 2; sfx.win();
    }
    s.fireCd = Math.max(0, s.fireCd - dt);
    s.hurtCd = Math.max(0, s.hurtCd - dt);
    s.shake = Math.max(0, s.shake - dt * 2.2);
    s.msgT = Math.max(0, s.msgT - dt);

    s.spawnT -= dt;
    if (s.spawnT <= 0 && s.cars.filter((c) => c.kind !== 'van').length < 5 + s.level) {
      spawnCar(Math.random() < 0.58 ? 'enemy' : 'civilian');
      s.spawnT = Math.max(0.75, 1.7 - s.level * 0.14) + Math.random() * 0.7;
    }
    if (s.z >= s.vanAt && !s.cars.some((c) => c.kind === 'van')) {
      spawnCar('van', 1050);
      s.msg = '🚐 Weapons van ahead on the right shoulder — pull alongside!';
      s.msgT = 2.2;
      s.vanAt = s.z + 6500 + Math.random() * 2500;
    }

    for (const car of s.cars) {
      car.z += car.speed * dt;
      if (car.spin !== 0) {
        car.spin += dt * 7;
        car.x += Math.sin(car.spin) * dt * 0.9;
        car.speed = Math.max(40, car.speed - 320 * dt);
      } else if (car.kind === 'enemy' && Math.abs(car.z - s.z) < 260 && s.speed > 120) {
        // enemies try to ram / block
        const dir = Math.sign(s.x - car.x);
        car.x += dir * dt * 0.34;
        car.x = Math.max(-0.82, Math.min(0.82, car.x));
      }
      for (const slick of s.slicks) {
        if (car.kind === 'enemy' && car.spin === 0 && Math.abs(car.z - slick.z) < 55 && Math.abs(car.x - slick.x) < 0.3) {
          car.spin = 0.1; car.hp = Math.min(car.hp, 1);
          s.score += 250; s.kills += 1;
          s.msg = '🛢️ Oil slick takedown +250';
          s.msgT = 1.4; sfx.score();
        }
      }
      const dz = car.z - s.z;
      if (Math.abs(dz) < 82 && Math.abs(car.x - s.x) < 0.27) {
        if (car.kind === 'van') {
          car.hp = 0;
          if (!s.dual) { s.dual = true; s.msg = '🔫 Dual guns installed!'; }
          else if (s.oil < 5) { s.oil = Math.min(5, s.oil + 3); s.msg = `🛢️ Oil refilled (${s.oil})`; }
          else { s.armor = Math.min(100, s.armor + 35); s.msg = '🛡️ Armour repaired +35'; }
          s.msgT = 1.8; s.score += 150; sfx.win();
        } else if (car.spin === 0) {
          car.hp = 0;
          s.speed = Math.min(s.speed, 190);
          if (car.kind === 'civilian') {
            s.score = Math.max(0, s.score - 300);
            damage(16, '🚙 Civilian crash! −300 and armour damage.');
          } else {
            s.kills += 1; s.score += 200;
            damage(12, '💥 Rammed an enemy car +200, armour damaged.');
          }
        }
      }
    }
    s.cars = s.cars.filter((c) => c.hp > 0 && c.z > s.z - 520 && c.z < s.z + 2600);
    s.slicks = s.slicks.filter((slick) => slick.z > s.z - 900);

    for (const b of s.bullets) {
      b.z += b.vz * dt;
      for (const car of s.cars) {
        if (car.kind === 'van') continue;
        if (Math.abs(b.z - car.z) < 62 && Math.abs(b.x - car.x) < 0.24) {
          b.z = s.z - 9999;
          car.hp -= 1;
          if (car.hp <= 0) {
            if (car.kind === 'enemy') {
              s.kills += 1; s.score += 400;
              s.msg = '🎯 Enemy car destroyed +400';
              sfx.score();
            } else {
              s.score = Math.max(0, s.score - 400);
              s.msg = '🚙 You shot a civilian! −400';
              sfx.hit();
            }
            s.msgT = 1.4;
          } else beep(620, 0.05);
          break;
        }
      }
    }
    s.bullets = s.bullets.filter((b) => b.z < s.z + 1500 && b.z > s.z - 200);
    s.cars = s.cars.filter((c) => c.hp > 0);

    s.frame += 1;
    if (s.frame % 5 === 0) {
      setHud({ score: s.score, speed: Math.round(s.speed / 2.4), distance: Math.floor(s.z / 10), armor: Math.ceil(s.armor), kills: s.kills, level: s.level, oil: s.oil });
    }
    draw();
  }, [damage, draw, spawnCar]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);

  const hold = (key: 'left' | 'right' | 'gas' | 'brake') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.touch[key] = true; if (status === 'ready') setStatus('playing'); },
    onPointerUp: () => { st.current.touch[key] = false; },
    onPointerLeave: () => { st.current.touch[key] = false; },
    onPointerCancel: () => { st.current.touch[key] = false; },
  });

  return (
    <div data-testid="spy-hunter-board" data-score={hud.score} data-speed={hud.speed} data-distance={hud.distance} data-armor={hud.armor} data-kills={hud.kills} data-status={status}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Speed', `${hud.speed} km/h`], ['Distance', `${hud.distance}m`], ['Armour', hud.armor], ['Takedowns', hud.kills], ['Level', hud.level], ['Oil', hud.oil]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' || v === 'ready' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : status === 'over' ? msg : 'Red cars are enemies — shoot or oil them. Blue cars are civilians: do not hit them!'}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Highway Patrol game canvas" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Steer left" className="btn-secondary !px-5 !py-3 text-lg" {...hold('left')}>◀</button>
        <button type="button" aria-label="Accelerate" className="btn-secondary !px-5 !py-3" {...hold('gas')}>▲ Gas</button>
        <button type="button" aria-label="Brake" className="btn-secondary !px-5 !py-3" {...hold('brake')}>▼ Brake</button>
        <button type="button" aria-label="Steer right" className="btn-secondary !px-5 !py-3 text-lg" {...hold('right')}>▶</button>
        <button type="button" aria-label="Shoot" className="btn-primary !px-5 !py-3" onPointerDown={(e) => { e.preventDefault(); if (status === 'ready') setStatus('playing'); fire(); }}>🔫 Shoot</button>
        <button type="button" aria-label="Drop oil" className="btn-secondary !px-5 !py-3" onPointerDown={(e) => { e.preventDefault(); dropOil(); }}>🛢️ Oil</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">The orange weapons van parks on the right shoulder — pull alongside for dual guns, oil and armour repairs.</p>
    </div>
  );
}
