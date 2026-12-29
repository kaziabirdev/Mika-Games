import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Storm Raider (Raiden-style): red power-ups spread your vulcan, blue
// power-ups charge a piercing laser, M adds homing missiles. Clear each
// stage's squadron quota, then bring down the gunship boss.
const W = 720, H = 520;
interface Enemy { x: number; y: number; vx: number; vy: number; hp: number; kind: number; t: number }
interface Shot { x: number; y: number; vx: number; vy: number; homing: boolean }
interface Drop { x: number; y: number; kind: string }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number;
  enemies: Enemy[]; shots: Shot[]; eShots: Shot[]; drops: Drop[];
  score: number; lives: number; stage: number; kills: number; quota: number; spawnLeft: number; spawnT: number;
  weapon: 'red' | 'blue'; power: number; missiles: number; invuln: number; fireCd: number; missileCd: number;
  boss: { x: number; y: number; hp: number; max: number; t: number } | null; scroll: number; msg: string;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 64, enemies: [], shots: [], eShots: [], drops: [],
  score: 0, lives: 3, stage: 1, kills: 0, quota: 22, spawnLeft: 22, spawnT: 0.4,
  weapon: 'red', power: 1, missiles: 0, invuln: 0, fireCd: 0, missileCd: 0, boss: null, scroll: 0,
  msg: '🛩️ Storm Raider — arrows fly, Space fire. 🔴 spread · 🔵 laser · M missiles!',
});

export default function StormRaider() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('storm-raider');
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
    cur.power = Math.max(1, cur.power - 1);
    if (cur.lives <= 0) {
      cur.phase = 'over';
      cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage}, kills ${cur.kills}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left, weapon powered down.`;
      cur.eShots = []; cur.invuln = 2; cur.x = W / 2; cur.y = H - 64;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.fireCd -= dt; cur.missileCd -= dt;
    cur.scroll = (cur.scroll + dt * 150) % 72;
    const sp = 345;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.x -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.x += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.y -= sp * 0.78 * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.y += sp * 0.78 * dt;
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    cur.y = Math.max(H * 0.42, Math.min(H - 32, cur.y));
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.fireCd <= 0) {
      if (cur.weapon === 'red') {
        cur.fireCd = 0.13;
        const spread = [-0.32, -0.16, 0, 0.16, 0.32].slice(2 - Math.min(2, cur.power - 1), 3 + Math.min(2, cur.power - 1));
        for (const a of spread) cur.shots.push({ x: cur.x, y: cur.y - 22, vx: Math.sin(a) * 640, vy: -Math.cos(a) * 640, homing: false });
      } else {
        cur.fireCd = 0.09;
        for (let i = 0; i < cur.power; i++) {
          const off = (i - (cur.power - 1) / 2) * 13;
          cur.shots.push({ x: cur.x + off, y: cur.y - 24, vx: 0, vy: -820, homing: false });
        }
      }
      sfx.click();
    }
    if (cur.missiles > 0 && cur.missileCd <= 0 && (keys.current.has(' ') || keys.current.has('z'))) {
      cur.missileCd = 0.55;
      cur.shots.push({ x: cur.x - 22, y: cur.y, vx: -120, vy: -260, homing: true }, { x: cur.x + 22, y: cur.y, vx: 120, vy: -260, homing: true });
    }
    for (const sh of cur.shots) {
      if (sh.homing) {
        let target: { x: number; y: number } | null = cur.boss;
        let bd = 1e9;
        for (const e of cur.enemies) { const d = (e.x - sh.x) ** 2 + (e.y - sh.y) ** 2; if (d < bd) { bd = d; target = e; } }
        if (target) {
          const dx = target.x - sh.x, dy = target.y - sh.y, len = Math.hypot(dx, dy) || 1;
          sh.vx += (dx / len * 430 - sh.vx) * Math.min(1, dt * 4);
          sh.vy += (dy / len * 430 - sh.vy) * Math.min(1, dt * 4);
        }
      }
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
    }
    cur.shots = cur.shots.filter((sh) => sh.y > -16 && sh.x > -20 && sh.x < W + 20);
    cur.eShots = cur.eShots.filter((sh) => { sh.x += sh.vx * dt; sh.y += sh.vy * dt; return sh.y < H + 14; });
    cur.spawnT -= dt;
    if (cur.spawnLeft > 0 && cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = Math.max(0.3, 0.66 - cur.stage * 0.045);
      cur.spawnLeft--;
      const carrier = cur.spawnLeft % 7 === 3;
      cur.enemies.push({
        x: 60 + Math.random() * (W - 120), y: -30,
        vx: (Math.random() - 0.5) * 110, vy: 86 + cur.stage * 10,
        hp: carrier ? 3 : cur.stage >= 3 && Math.random() < 0.3 ? 2 : 1,
        kind: carrier ? 3 : Math.floor(Math.random() * 3), t: Math.random() * 6,
      });
    }
    for (const e of cur.enemies) {
      e.t += dt;
      e.x += (e.vx + Math.sin(e.t * 2.2) * 46) * dt;
      e.y += e.vy * dt;
      if (e.x < 28 || e.x > W - 28) e.vx *= -1;
      if (Math.random() < dt * (0.12 + cur.stage * 0.05) && e.y < cur.y - 70) {
        cur.eShots.push({ x: e.x, y: e.y + 16, vx: Math.sign(cur.x - e.x) * 42, vy: 305, homing: false });
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.y < H + 42);
    for (const d of cur.drops) d.y += 118 * dt;
    cur.drops = cur.drops.filter((d) => {
      if (Math.abs(d.x - cur.x) < 34 && Math.abs(d.y - cur.y) < 36) {
        if (d.kind === 'M') { cur.missiles = Math.min(2, cur.missiles + 1); cur.msg = '🚀 Homing missiles online!'; }
        else {
          const kind = d.kind === 'R' ? 'red' : 'blue';
          if (cur.weapon === kind) cur.power = Math.min(4, cur.power + 1);
          else { cur.weapon = kind; cur.power = Math.max(1, cur.power); }
          cur.msg = kind === 'red' ? `🔴 Vulcan spread power ${cur.power}!` : `🔵 Laser power ${cur.power}!`;
        }
        cur.score += 100;
        sfx.score();
        return false;
      }
      return d.y < H + 30;
    });
    if (!cur.boss && cur.spawnLeft <= 0 && cur.enemies.length === 0) {
      const hp = 34 + cur.stage * 14;
      cur.boss = { x: W / 2, y: 96, hp, max: hp, t: 0 };
      cur.msg = `🚁 Stage ${cur.stage} gunship boss! Dodge the fans!`;
      sfx.hit();
    }
    if (cur.boss) {
      const b = cur.boss;
      b.t += dt;
      b.x = W / 2 + Math.sin(b.t * 0.62) * 205;
      b.y = 96 + Math.sin(b.t * 1.3) * 22;
      if (Math.random() < dt * 2.1) {
        for (const vx of [-95, -45, 0, 45, 95]) cur.eShots.push({ x: b.x, y: b.y + 34, vx, vy: 285, homing: false });
      }
    }
    for (const sh of cur.shots) {
      let hit = false;
      for (const e of cur.enemies) {
        if (Math.abs(sh.x - e.x) < 36 && Math.abs(sh.y - e.y) < 30) {
          hit = true; e.hp -= sh.homing ? 2 : 1;
          if (e.hp <= 0) {
            const ex = e.x, ey = e.y;
            e.y = H + 999; cur.kills++; cur.score += e.kind === 3 ? 300 : 100;
            sfx.eat();
            if (e.kind === 3) cur.drops.push({ x: ex, y: ey, kind: ['R', 'B', 'M'][Math.floor(Math.random() * 3)] });
          }
          break;
        }
      }
      if (!hit && cur.boss && Math.abs(sh.x - cur.boss.x) < 86 && Math.abs(sh.y - cur.boss.y) < 44) {
        hit = true;
        cur.boss.hp -= sh.homing ? 2 : 1;
        if (cur.boss.hp <= 0) {
          cur.score += 2000; cur.kills++;
          cur.stage++;
          cur.quota = 20 + cur.stage * 3;
          cur.spawnLeft = cur.quota;
          cur.boss = null; cur.eShots = [];
          cur.msg = `💥 Gunship down! Stage ${cur.stage} — denser squadrons!`;
          sfx.score();
        }
      }
      if (hit) sh.y = -999;
    }
    cur.shots = cur.shots.filter((sh) => sh.y > -100);
    cur.enemies = cur.enemies.filter((e) => e.y < H + 42);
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
    grad.addColorStop(0, '#1c1917'); grad.addColorStop(1, '#44403c');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.13)'; ctx.lineWidth = 2;
    for (let y = -72 + cur.scroll; y < H; y += 72) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.textAlign = 'center';
    for (const d of cur.drops) {
      ctx.font = '30px serif';
      ctx.fillText(d.kind === 'R' ? '🔴' : d.kind === 'B' ? '🔵' : '🅼', d.x, d.y + 11);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui';
      ctx.fillText(d.kind, d.x, d.y + 5);
    }
    ctx.font = '34px serif';
    for (const e of cur.enemies) ctx.fillText(['🛩️', '🚁', '✈️', '🛸'][e.kind], e.x, e.y + 12);
    if (cur.boss) {
      const b = cur.boss;
      ctx.font = '96px serif'; ctx.fillText('🚁', b.x, b.y + 34);
      ctx.fillStyle = '#00000066'; ctx.fillRect(b.x - 96, b.y - 58, 192, 10);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(b.x - 96, b.y - 58, 192 * Math.max(0, b.hp / b.max), 10);
    }
    for (const sh of cur.shots) {
      if (sh.homing) { ctx.font = '18px serif'; ctx.fillText('🚀', sh.x, sh.y + 6); }
      else if (cur.weapon === 'blue') { ctx.fillStyle = '#38bdf8'; ctx.fillRect(sh.x - 3, sh.y - 16, 6, 24); }
      else { ctx.fillStyle = '#fca5a5'; ctx.fillRect(sh.x - 2, sh.y - 8, 4, 13); }
    }
    ctx.fillStyle = '#fbbf24';
    for (const sh of cur.eShots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 5, 0, Math.PI * 2); ctx.fill(); }
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '42px serif'; ctx.fillText('🛩️', cur.x, cur.y + 15);
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.moveTo(cur.x - 7, cur.y + 22); ctx.lineTo(cur.x + 7, cur.y + 22); ctx.lineTo(cur.x, cur.y + 38 + Math.random() * 8); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · ${cur.weapon === 'red' ? '🔴' : '🔵'} power ${cur.power}${cur.missiles ? ` · 🚀×${cur.missiles}` : ''} · ${cur.boss ? 'GUNSHIP' : `left ${cur.spawnLeft + cur.enemies.length}`}`, 12, 22);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-4" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="storm-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-power={s.power} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Weapon', `${s.weapon === 'red' ? '🔴' : '🔵'} ${s.power}`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Storm Raider playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('◀', 'arrowleft')}{touchBtn('▲', 'arrowup')}
        <button type="button" className="btn-primary !px-5" aria-label="Fire"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>🔫 Fire</button>
        {touchBtn('▼', 'arrowdown')}{touchBtn('▶', 'arrowright')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · Space fire · carriers drop 🔴 spread / 🔵 laser / M homing missiles · gunship boss each stage.</p>
    </div>
  );
}
