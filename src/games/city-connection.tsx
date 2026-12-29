import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// City Connection (inspired by Jaleco's 1985 arcade game): drive the
// little hatchback over every elevated road tile to paint it green.
// Police cars hunt you — stun them with oil cans (X), then ram them
// while they spin for big points. The flag-waving cat cannot be hurt:
// jump it or go around. Collect 3 balloons to warp to the next city.
const W = 720, H = 460;
const TIERS = [118, 198, 278, 358];
const COLS = 24, TILE = W / COLS;
const CITIES = ['New York 🗽', 'London 🎡', 'Paris 🗼', 'Tokyo 🌸', 'Sydney 🦘', 'Rio 🎭'];
interface Cop { x: number; y: number; vy: number; dir: number; stun: number; tier: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; stage: number; score: number; lives: number;
  x: number; y: number; vy: number; dir: number; speed: number; grounded: boolean;
  roads: boolean[][]; painted: boolean[][]; cops: Cop[]; oils: { x: number; y: number; vx: number }[];
  cans: number; canPickups: { x: number; tier: number }[]; cat: { x: number; tier: number };
  balloon: { x: number; y: number } | null; balloons: number; balloonT: number;
  invuln: number; time: number; msg: string;
}
function makeRoads(stage: number): boolean[][] {
  let seed = stage * 7919 + 13;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  return TIERS.map((_, t) => {
    const row = Array(COLS).fill(true);
    const gaps = t === 3 ? 0 : 2 + (stage % 2); // bottom highway is solid
    for (let i = 0; i < gaps; i++) {
      const start = 2 + Math.floor(rnd() * (COLS - 6));
      const len = 2 + Math.floor(rnd() * 2);
      for (let c = start; c < Math.min(COLS - 1, start + len); c++) row[c] = false;
    }
    row[0] = true; row[COLS - 1] = true;
    return row;
  });
}
const fresh = (stage = 1, score = 0, lives = 3, balloons = 0): S => {
  const roads = makeRoads(stage);
  return {
    phase: 'play', stage, score, lives,
    x: 80, y: TIERS[3] - 16, vy: 0, dir: 1, speed: 0, grounded: true,
    roads, painted: roads.map((r) => r.map(() => false)),
    cops: [{ x: W - 70, y: TIERS[3] - 16, vy: 0, dir: -1, stun: 0, tier: 3 }],
    oils: [], cans: 3,
    canPickups: [{ x: 200, tier: 2 }, { x: 520, tier: 1 }, { x: 360, tier: 0 }],
    cat: { x: 430 + (stage % 3) * 60, tier: stage % 3 },
    balloon: null, balloons, balloonT: 14,
    invuln: 1.5, time: 0,
    msg: `${CITIES[(stage - 1) % CITIES.length]} — paint every road tile green! ◀ ▶ drive, Space jump, X oil can.`,
  };
};
const tileAt = (s: S, x: number, tier: number) => {
  const c = Math.floor(x / TILE);
  return c >= 0 && c < COLS && s.roads[tier][c];
};
const paintedPct = (s: S) => {
  let total = 0, done = 0;
  s.roads.forEach((row, t) => row.forEach((r, c) => { if (r) { total++; if (s.painted[t][c]) done++; } }));
  return Math.round((done / total) * 100);
};

export default function CityConnection() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('city-connection');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat) {
        const cur = sRef.current;
        if (cur.phase === 'play' && e.key === ' ' && cur.grounded) { cur.vy = keys.current.has('arrowup') ? -640 : -520; cur.grounded = false; sfx.click(); }
        if (cur.phase === 'play' && (e.key === 'x' || e.key === 'X') && cur.cans > 0) {
          cur.cans--; cur.oils.push({ x: cur.x + cur.dir * 26, y: cur.y, vx: cur.dir * 430 }); sfx.click();
        }
      }
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `🚓 ${why} No cars left — score ${cur.score}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.x = 80; cur.y = TIERS[3] - 16; cur.vy = 0; cur.speed = 0; cur.invuln = 2.8;
      cur.cops = [{ x: W - 70, y: TIERS[3] - 16, vy: 0, dir: -1, stun: 0, tier: 3 }];
      cur.msg = `${why} ${cur.lives} car${cur.lives > 1 ? 's' : ''} left — keep painting!`;
    }
  };
  const nextStage = (cur: S, warp: boolean) => {
    const bonus = warp ? 1000 + cur.cans * 200 : 1500 + Math.max(0, 900 - Math.round(cur.time) * 5);
    const next = fresh(cur.stage + 1, cur.score + bonus, cur.lives, warp ? 0 : cur.balloons);
    next.msg = warp ? `🎈🎈🎈 Balloon warp! +${bonus}. ${next.msg}` : `🎉 City painted! +${bonus}. ${next.msg}`;
    sRef.current = next;
    sfx.win();
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = keys.current;
    cur.time += dt;
    cur.invuln = Math.max(0, cur.invuln - dt);
    if (k.has('arrowleft') || k.has('a')) { cur.dir = -1; cur.speed = Math.min(290, cur.speed + 620 * dt); }
    else if (k.has('arrowright') || k.has('d')) { cur.dir = 1; cur.speed = Math.min(290, cur.speed + 620 * dt); }
    else cur.speed = Math.max(0, cur.speed - 340 * dt);
    cur.x += cur.dir * cur.speed * dt;
    if (cur.x < 18) { cur.x = 18; cur.speed = 0; }
    if (cur.x > W - 18) { cur.x = W - 18; cur.speed = 0; }
    // gravity + landing (rise through roads, land falling)
    const prevY = cur.y;
    cur.vy += 1350 * dt;
    cur.y += cur.vy * dt;
    cur.grounded = false;
    if (cur.vy >= 0) {
      for (let t = 0; t < 4; t++) {
        const surface = TIERS[t] - 16;
        if (prevY <= surface + 4 && cur.y >= surface && tileAt(cur, cur.x, t)) {
          cur.y = surface; cur.vy = 0; cur.grounded = true;
          const c = Math.floor(cur.x / TILE);
          if (!cur.painted[t][c]) { cur.painted[t][c] = true; cur.score += 30; }
          break;
        }
      }
    }
    if (cur.y > H - 24) { loseLife(cur, 'You fell off the highway!'); draw(); sync(); return; }
    if (paintedPct(cur) >= 100) { nextStage(cur, false); draw(); sync(); return; }

    // pickups
    cur.canPickups = cur.canPickups.filter((p) => {
      if (Math.abs(p.x - cur.x) < 30 && Math.abs(TIERS[p.tier] - 16 - cur.y) < 34) {
        cur.cans = Math.min(9, cur.cans + 2); cur.score += 100; cur.msg = '🛢️ +2 oil cans! X stuns police, then ram them spinning.';
        sfx.score(); return false;
      }
      return true;
    });
    cur.balloonT -= dt;
    if (!cur.balloon && cur.balloonT <= 0) cur.balloon = { x: 60 + Math.random() * (W - 120), y: 60 };
    if (cur.balloon) {
      cur.balloon.y += Math.sin(cur.time * 2) * 22 * dt;
      if (Math.hypot(cur.balloon.x - cur.x, cur.balloon.y - cur.y) < 42) {
        cur.balloons++; cur.balloon = null; cur.balloonT = 16; cur.score += 300; sfx.score();
        if (cur.balloons >= 3) { nextStage(cur, true); draw(); sync(); return; }
        cur.msg = `🎈 Balloon ${cur.balloons}/3 — three warps you to the next city!`;
      }
    }
    // cat (invulnerable!)
    if (cur.invuln <= 0 && Math.abs(cur.cat.x - cur.x) < 24 && Math.abs(TIERS[cur.cat.tier] - 16 - cur.y) < 30) {
      loseLife(cur, 'You hit the flag cat! 🐱 Jump it next time.'); draw(); sync(); return;
    }
    // oil cans vs cops
    for (const o of cur.oils) {
      o.x += o.vx * dt;
      for (const cop of cur.cops) if (Math.abs(cop.x - o.x) < 30 && Math.abs(cop.y - o.y) < 30) { cop.stun = 3.2; o.x = -999; cur.msg = '🛢️ Police spinning — RAM them now for +1000!'; sfx.score(); }
    }
    cur.oils = cur.oils.filter((o) => o.x > -40 && o.x < W + 40);
    // cops
    if (cur.cops.length < Math.min(3, 1 + Math.floor(cur.stage / 2)) && Math.random() < dt * 0.14)
      cur.cops.push({ x: Math.random() < 0.5 ? 30 : W - 30, y: TIERS[0] - 16, vy: 0, dir: 1, stun: 0, tier: 0 });
    for (const cop of cur.cops) {
      cop.stun = Math.max(0, cop.stun - dt);
      const copTier = TIERS.findIndex((y) => Math.abs(y - 16 - cop.y) < 6);
      if (copTier >= 0) cop.tier = copTier;
      if (cop.stun <= 0) {
        const targetDir = cur.x > cop.x ? 1 : -1;
        if (Math.abs(cur.y - cop.y) < 40 && Math.random() < dt * 2.2) cop.dir = targetDir; // police turn with a delay
        cop.x += cop.dir * (74 + cur.stage * 10) * dt;
      }
      cop.vy += 1350 * dt;
      const py = cop.y; cop.y += cop.vy * dt;
      if (cop.vy >= 0) for (let t = 0; t < 4; t++) {
        const surface = TIERS[t] - 16;
        if (py <= surface + 4 && cop.y >= surface && tileAt(cur, cop.x, t)) { cop.y = surface; cop.vy = 0; cop.tier = t; break; }
      }
      if (cop.x < 16) cop.dir = 1;
      if (cop.x > W - 16) cop.dir = -1;
      if (cop.y > H + 30) { cop.x = W - 40; cop.y = TIERS[0] - 16; cop.vy = 0; }
      if (Math.abs(cop.x - cur.x) < 25 && Math.abs(cop.y - cur.y) < 21) {
        if (cop.stun > 0) {
          cur.score += 1000; cop.x = Math.random() < 0.5 ? 24 : W - 24; cop.y = TIERS[0] - 16; cop.stun = 0;
          cur.msg = '💥 Rammed the spinning police car off the road! +1000';
          sfx.win();
        } else if (cur.invuln <= 0) { loseLife(cur, 'Police caught you!'); draw(); sync(); return; }
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(1, '#fef9c3');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.fillText('☀️', W - 50, 44);
    ctx.fillStyle = 'rgba(100,116,139,.35)';
    for (let i = 0; i < 9; i++) ctx.fillRect(i * 86 + 8, 300 - (i % 3) * 46, 58, 160);
    TIERS.forEach((y, t) => {
      for (let c = 0; c < COLS; c++) {
        if (!cur.roads[t][c]) continue;
        ctx.fillStyle = cur.painted[t][c] ? '#22c55e' : '#f8fafc';
        ctx.fillRect(c * TILE + 1, y, TILE - 2, 13);
        ctx.fillStyle = '#475569'; ctx.fillRect(c * TILE + 1, y + 13, TILE - 2, 5);
      }
      ctx.fillStyle = 'rgba(71,85,105,.6)';
      ctx.fillRect(24, y + 18, 8, 34); ctx.fillRect(W - 32, y + 18, 8, 34);
    });
    ctx.font = '26px serif';
    for (const p of cur.canPickups) ctx.fillText('🛢️', p.x, TIERS[p.tier] - 6);
    if (cur.balloon) ctx.fillText('🎈', cur.balloon.x, cur.balloon.y);
    ctx.font = '32px serif';
    ctx.fillText('🐱', cur.cat.x, TIERS[cur.cat.tier] - 8);
    ctx.font = '18px serif'; ctx.fillText('🏁', cur.cat.x + 20, TIERS[cur.cat.tier] - 26);
    for (const o of cur.oils) { ctx.font = '20px serif'; ctx.fillText('🛢️', o.x, o.y + 6); }
    for (const cop of cur.cops) {
      ctx.save(); ctx.translate(cop.x, cop.y);
      if (cop.stun > 0) ctx.rotate(Math.sin(cur.time * 14) * 0.5);
      ctx.scale(cop.dir, 1); ctx.font = '36px serif'; ctx.fillText('🚓', 0, 12); ctx.restore();
      if (cop.stun > 0) { ctx.font = '18px serif'; ctx.fillText('💫', cop.x, cop.y - 26); }
    }
    ctx.save(); ctx.translate(cur.x, cur.y); ctx.scale(cur.dir, 1);
    if (cur.invuln > 0 && Math.floor(cur.invuln * 9) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.font = '40px serif'; ctx.fillText('🚗', 0, 14); ctx.restore();
    ctx.textAlign = 'left'; ctx.font = 'bold 14px system-ui'; ctx.fillStyle = '#1e3a5f';
    ctx.fillText(`${CITIES[(cur.stage - 1) % CITIES.length]} · Painted ${paintedPct(cur)}% · 🛢️×${cur.cans} · 🎈×${cur.balloons}`, 14, 24);
  };
  useEffect(() => { draw(); });
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key),
    onPointerLeave: () => keys.current.delete(key),
  });
  const tapKey = (key: string) => () => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  return (
    <div data-testid="city-connection-board" data-phase={s.phase} data-painted={paintedPct(s)} data-score={s.score} data-lives={s.lives} data-stage={s.stage} data-cans={s.cans}>
      <Hud items={[['Score', s.score], ['Best', best], ['City', CITIES[(s.stage - 1) % CITIES.length]], ['Painted', `${paintedPct(s)}%`], ['Cars', s.lives]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="City Connection playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Drive left" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Jump" onPointerDown={tapKey(' ')}>⬆ Jump</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Throw oil can" onPointerDown={tapKey('x')}>🛢️ Oil</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Drive right" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ drive · Space jump (hold ▲ for a higher leap) · X oil can stuns police — ram them spinning! Never hit the cat 🐱.</p>
    </div>
  );
}
