import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Star Force-style vertical shooter: blast air squadrons and ground
// pyramids, rescue the POW capsule, and destroy each sector's fortress
// core. Your cannon powers up as sectors fall.
const W = 720, H = 520;
interface Enemy { x: number; y: number; vx: number; vy: number; hp: number; kind: number; t: number }
interface Ground { x: number; y: number; hp: number; kind: number }
interface Shot { x: number; y: number; vy: number; vx: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number;
  enemies: Enemy[]; grounds: Ground[]; shots: Shot[]; eShots: Shot[];
  score: number; lives: number; sector: number; kills: number; quota: number;
  spawnLeft: number; spawnT: number; groundT: number; scroll: number;
  pow: { x: number; y: number } | null; rescued: number; invuln: number; fireCd: number;
  boss: { x: number; y: number; hp: number; max: number; t: number } | null; msg: string;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 64, enemies: [], grounds: [], shots: [], eShots: [],
  score: 0, lives: 3, sector: 1, kills: 0, quota: 18, spawnLeft: 18, spawnT: 0.4, groundT: 1,
  scroll: 0, pow: null, rescued: 0, invuln: 0, fireCd: 0, boss: null,
  msg: '⭐ Star Force — arrows/WASD fly, Space fire. Destroy pyramids and rescue the POW!',
});

export default function StarForce() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('star-force');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, sector ${cur.sector}, POWs rescued ${cur.rescued}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.eShots = []; cur.invuln = 2; cur.x = W / 2; cur.y = H - 64;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.fireCd -= dt;
    cur.scroll = (cur.scroll + dt * 130) % 64;
    const sp = 340;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.x -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.x += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.y -= sp * 0.75 * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.y += sp * 0.75 * dt;
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    cur.y = Math.max(H * 0.45, Math.min(H - 32, cur.y));
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.12;
      cur.shots.push({ x: cur.x, y: cur.y - 24, vy: -680, vx: 0 });
      if (cur.sector >= 2) cur.shots.push({ x: cur.x - 16, y: cur.y - 14, vy: -640, vx: -70 }, { x: cur.x + 16, y: cur.y - 14, vy: -640, vx: 70 });
      sfx.click();
    }
    cur.shots = cur.shots.filter((sh) => { sh.y += sh.vy * dt; sh.x += sh.vx * dt; return sh.y > -14; });
    cur.eShots = cur.eShots.filter((sh) => (sh.y += sh.vy * dt) < H + 14);
    // air squadrons
    cur.spawnT -= dt;
    if (cur.spawnLeft > 0 && cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = Math.max(0.32, 0.72 - cur.sector * 0.05);
      cur.spawnLeft--;
      const cx = 70 + Math.random() * (W - 140);
      cur.enemies.push({ x: cx, y: -30, vx: (Math.random() - 0.5) * 90, vy: 78 + cur.sector * 9, hp: cur.sector >= 3 && Math.random() < 0.3 ? 2 : 1, kind: Math.floor(Math.random() * 3), t: Math.random() * 6 });
      if (cur.spawnLeft === Math.floor(cur.quota / 2) && !cur.pow) {
        cur.pow = { x: 90 + Math.random() * (W - 180), y: -30 };
        cur.msg = '🆘 POW capsule drifting down — fly into it to rescue (+500)!';
      }
    }
    // ground pyramids / turrets scroll with terrain
    cur.groundT -= dt;
    if (cur.groundT <= 0 && !cur.boss) {
      cur.groundT = 1.5 + Math.random();
      cur.grounds.push({ x: 50 + Math.random() * (W - 100), y: -36, hp: 2, kind: Math.floor(Math.random() * 2) });
    }
    for (const g of cur.grounds) {
      g.y += 130 * dt;
      if (g.kind === 1 && g.y > 40 && g.y < cur.y - 80 && Math.random() < dt * 0.5) {
        cur.eShots.push({ x: g.x, y: g.y + 16, vy: 290, vx: Math.sign(cur.x - g.x) * 55 });
      }
    }
    cur.grounds = cur.grounds.filter((g) => g.y < H + 44);
    if (cur.pow) {
      cur.pow.y += 105 * dt;
      if (Math.abs(cur.pow.x - cur.x) < 36 && Math.abs(cur.pow.y - cur.y) < 36) {
        cur.score += 500; cur.rescued++; cur.pow = null;
        cur.msg = '🆘 POW rescued! +500.';
        sfx.score();
      } else if (cur.pow.y > H + 30) cur.pow = null;
    }
    for (const e of cur.enemies) {
      e.t += dt;
      e.x += (e.vx + Math.sin(e.t * 2.6) * 55) * dt;
      e.y += e.vy * dt;
      if (e.x < 28 || e.x > W - 28) e.vx *= -1;
      if (Math.random() < dt * (0.1 + cur.sector * 0.05) && e.y < cur.y - 70) cur.eShots.push({ x: e.x, y: e.y + 16, vy: 310, vx: 0 });
    }
    cur.enemies = cur.enemies.filter((e) => e.y < H + 42);
    // boss fortress core
    if (!cur.boss && cur.spawnLeft <= 0 && cur.enemies.length === 0) {
      const hp = 26 + cur.sector * 10;
      cur.boss = { x: W / 2, y: 92, hp, max: hp, t: 0 };
      cur.msg = `🏯 Sector ${cur.sector} fortress core! Shoot the red core!`;
      sfx.hit();
    }
    if (cur.boss) {
      const b = cur.boss;
      b.t += dt;
      b.x = W / 2 + Math.sin(b.t * 0.55) * 190;
      if (Math.random() < dt * 1.7) {
        cur.eShots.push({ x: b.x - 52, y: b.y + 26, vy: 300, vx: -45 }, { x: b.x + 52, y: b.y + 26, vy: 300, vx: 45 });
      }
    }
    // shots vs everything
    for (const sh of cur.shots) {
      let hit = false;
      for (const e of cur.enemies) {
        if (Math.abs(sh.x - e.x) < 36 && Math.abs(sh.y - e.y) < 30) {
          hit = true; e.hp--;
          if (e.hp <= 0) { e.y = H + 999; cur.kills++; cur.score += 100; sfx.eat(); }
          break;
        }
      }
      if (!hit) for (const g of cur.grounds) {
        if (Math.abs(sh.x - g.x) < 34 && Math.abs(sh.y - g.y) < 30) {
          hit = true; g.hp--;
          if (g.hp <= 0) { g.y = H + 999; cur.kills++; cur.score += g.kind === 0 ? 200 : 300; sfx.eat(); }
          break;
        }
      }
      if (!hit && cur.boss && Math.abs(sh.x - cur.boss.x) < 78 && Math.abs(sh.y - cur.boss.y) < 42) {
        hit = true;
        cur.boss.hp -= Math.abs(sh.x - cur.boss.x) < 30 ? 2 : 1;
        if (cur.boss.hp <= 0) {
          cur.score += 1500; cur.kills++;
          cur.sector++;
          cur.quota = 16 + cur.sector * 3;
          cur.spawnLeft = cur.quota;
          cur.boss = null;
          cur.eShots = [];
          cur.msg = `💥 Fortress destroyed! Sector ${cur.sector} — ${cur.sector === 2 ? 'twin side cannons online!' : 'faster squadrons ahead!'}`;
          sfx.score();
        }
      }
      if (hit) sh.y = -999;
    }
    cur.shots = cur.shots.filter((sh) => sh.y > -100);
    cur.enemies = cur.enemies.filter((e) => e.y < H + 42);
    cur.grounds = cur.grounds.filter((g) => g.y < H + 44);
    if (cur.invuln <= 0) {
      if (cur.enemies.some((e) => Math.abs(e.x - cur.x) < 30 && Math.abs(e.y - cur.y) < 28)) { loseLife(cur, 'Collision!'); return; }
      if (cur.eShots.some((sh) => Math.abs(sh.x - cur.x) < 18 && Math.abs(sh.y - cur.y) < 20)) { loseLife(cur, 'Shot down!'); return; }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#14532d'); grad.addColorStop(1, '#365314');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 2;
    for (let y = -64 + cur.scroll; y < H; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    for (let x = 0; x <= W; x += 90) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    ctx.textAlign = 'center';
    for (const g of cur.grounds) {
      ctx.font = '42px serif';
      ctx.fillText(g.kind === 0 ? '🔺' : '🗼', g.x, g.y + 16);
      if (g.hp === 1) { ctx.font = '18px serif'; ctx.fillText('💥', g.x + 16, g.y - 8); }
    }
    if (cur.pow) {
      ctx.font = '32px serif'; ctx.fillText('🆘', cur.pow.x, cur.pow.y + 12);
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cur.pow.x, cur.pow.y, 25, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.font = '34px serif';
    for (const e of cur.enemies) ctx.fillText(['🛸', '👾', '✈️'][e.kind], e.x, e.y + 12);
    if (cur.boss) {
      const b = cur.boss;
      ctx.fillStyle = '#475569'; ctx.fillRect(b.x - 92, b.y - 34, 184, 68);
      ctx.fillStyle = '#64748b'; ctx.fillRect(b.x - 92, b.y - 34, 184, 14);
      ctx.font = '44px serif'; ctx.fillText('🏯', b.x - 58, b.y + 16); ctx.fillText('🏯', b.x + 58, b.y + 16);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(b.x, b.y, 24 + Math.sin(b.t * 6) * 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fecaca'; ctx.font = 'bold 13px system-ui'; ctx.fillText('CORE', b.x, b.y + 5);
      ctx.fillStyle = '#00000066'; ctx.fillRect(b.x - 92, b.y - 50, 184, 10);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(b.x - 92, b.y - 50, 184 * Math.max(0, b.hp / b.max), 10);
    }
    ctx.fillStyle = '#fde68a';
    for (const sh of cur.shots) ctx.fillRect(sh.x - 2, sh.y - 9, 4, 14);
    ctx.fillStyle = '#f472b6';
    for (const sh of cur.eShots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 5, 0, Math.PI * 2); ctx.fill(); }
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '42px serif'; ctx.fillText('🚀', cur.x, cur.y + 15);
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.moveTo(cur.x - 7, cur.y + 22); ctx.lineTo(cur.x + 7, cur.y + 22); ctx.lineTo(cur.x, cur.y + 38 + Math.random() * 8); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Sector ${cur.sector} · ${cur.boss ? 'FORTRESS CORE' : `Squadron left ${cur.spawnLeft + cur.enemies.length}`}`, 12, 22);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-4" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="star-force-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-sector={s.sector} data-rescued={s.rescued} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Best', best], ['Sector', s.sector], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['POW', s.rescued]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Star Force playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('◀', 'arrowleft')}{touchBtn('▲', 'arrowup')}
        <button type="button" className="btn-primary !px-5" aria-label="Fire"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>🔫 Fire</button>
        {touchBtn('▼', 'arrowdown')}{touchBtn('▶', 'arrowright')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · Space fire · pyramids 200, turrets 300, POW +500 · destroy the fortress core each sector.</p>
    </div>
  );
}
