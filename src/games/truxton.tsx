import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Truxton-style vertical shooter: collect P orbs to grow your shot from
// a pea-shooter to a five-way storm, grab the skull bomb to clear the
// screen, and bring down the Dogurava battleship each stage. Getting
// hit drops your power back down.
const W = 720, H = 520;
interface Enemy { x: number; y: number; vx: number; vy: number; hp: number; kind: number; t: number }
interface Drop { x: number; y: number; kind: number } // 0=P, 1=skull bomb, 2=life
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number;
  enemies: Enemy[]; shots: { x: number; y: number; vx: number }[];
  eShots: { x: number; y: number; vy: number; vx: number }[]; drops: Drop[];
  score: number; lives: number; stage: number; kills: number; power: number; bombs: number;
  spawnLeft: number; spawnT: number; scroll: number; invuln: number; fireCd: number;
  boss: { x: number; hp: number; max: number; t: number } | null; msg: string;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 64, enemies: [], shots: [], eShots: [], drops: [],
  score: 0, lives: 3, stage: 1, kills: 0, power: 1, bombs: 2,
  spawnLeft: 20, spawnT: 0.4, scroll: 0, invuln: 0, fireCd: 0, boss: null,
  msg: '💀 Truxton — arrows fly, Space fire, X skull bomb. Grab P orbs to power up!',
});

export default function Truxton() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('truxton');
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
    cur.power = Math.max(1, cur.power - 2);
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage}, kills ${cur.kills}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left, power down to ${cur.power}!`;
      cur.eShots = []; cur.invuln = 2; cur.x = W / 2; cur.y = H - 64;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.fireCd -= dt;
    cur.scroll = (cur.scroll + dt * 150) % 72;
    const sp = 360;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.x -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.x += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.y -= sp * 0.75 * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.y += sp * 0.75 * dt;
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    cur.y = Math.max(H * 0.4, Math.min(H - 32, cur.y));
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.11;
      const p = cur.power;
      cur.shots.push({ x: cur.x, y: cur.y - 24, vx: 0 });
      if (p >= 2) cur.shots.push({ x: cur.x - 15, y: cur.y - 14, vx: -45 }, { x: cur.x + 15, y: cur.y - 14, vx: 45 });
      if (p >= 3) cur.shots.push({ x: cur.x - 22, y: cur.y - 6, vx: -130 }, { x: cur.x + 22, y: cur.y - 6, vx: 130 });
      if (p >= 4) cur.shots.push({ x: cur.x - 8, y: cur.y - 28, vx: -18 }, { x: cur.x + 8, y: cur.y - 28, vx: 18 });
      if (p >= 5) cur.shots.push({ x: cur.x - 28, y: cur.y, vx: -220 }, { x: cur.x + 28, y: cur.y, vx: 220 });
      sfx.click();
    }
    if (keys.current.has('x') && cur.bombs > 0 && cur.fireCd <= 0) {
      cur.fireCd = 0.5; cur.bombs--;
      const cleared = cur.enemies.length;
      cur.score += cleared * 100; cur.kills += cleared;
      cur.enemies = []; cur.eShots = [];
      if (cur.boss) cur.boss.hp -= 8;
      cur.msg = `💀 SKULL BOMB! Cleared ${cleared} enemies${cur.boss ? ' and wounded the battleship' : ''}!`;
      sfx.score();
      if (cur.boss && cur.boss.hp <= 0) {
        cur.score += 2500; cur.kills++; cur.stage++;
        cur.spawnLeft = 18 + cur.stage * 3; cur.boss = null;
        cur.msg = `💥 Dogurava destroyed by skull bomb! Stage ${cur.stage}!`;
      }
    }
    cur.shots = cur.shots.filter((sh) => { sh.y -= 700 * dt; sh.x += sh.vx * dt; return sh.y > -16; });
    cur.eShots = cur.eShots.filter((sh) => { sh.y += sh.vy * dt; sh.x += sh.vx * dt; return sh.y < H + 14; });
    cur.spawnT -= dt;
    if (cur.spawnLeft > 0 && cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = Math.max(0.34, 0.68 - cur.stage * 0.05);
      cur.spawnLeft--;
      const kind = Math.floor(Math.random() * 3);
      cur.enemies.push({
        x: 60 + Math.random() * (W - 120), y: -30,
        vx: (Math.random() - 0.5) * 110, vy: 82 + cur.stage * 10 + (kind === 2 ? -18 : 0),
        hp: kind === 2 ? 4 : cur.stage >= 3 && Math.random() < 0.3 ? 2 : 1,
        kind, t: Math.random() * 6,
      });
    }
    for (const e of cur.enemies) {
      e.t += dt;
      e.x += (e.vx + Math.sin(e.t * 2.4) * 62) * dt;
      e.y += e.vy * dt;
      if (e.x < 30 || e.x > W - 30) e.vx *= -1;
      if (Math.random() < dt * (0.08 + cur.stage * 0.045) && e.y > 20 && e.y < cur.y - 80) {
        cur.eShots.push({ x: e.x, y: e.y + 16, vy: 300, vx: Math.sign(cur.x - e.x) * 42 });
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.y < H + 42);
    for (const d of cur.drops) d.y += 120 * dt;
    cur.drops = cur.drops.filter((d) => {
      if (Math.abs(d.x - cur.x) < 36 && Math.abs(d.y - cur.y) < 36) {
        if (d.kind === 0) { cur.power = Math.min(5, cur.power + 1); cur.msg = `🅿️ Power up! Shot level ${cur.power}${cur.power >= 5 ? ' (MAX five-way storm!)' : ''}`; }
        else if (d.kind === 1) { cur.bombs = Math.min(5, cur.bombs + 1); cur.msg = `💀 Skull bomb stocked (${cur.bombs})! X to unleash.`; }
        else { cur.lives = Math.min(6, cur.lives + 1); cur.msg = '❤️ Extra life!'; }
        cur.score += 100; sfx.score();
        return false;
      }
      return d.y < H + 30;
    });
    if (!cur.boss && cur.spawnLeft <= 0 && cur.enemies.length === 0) {
      const hp = 34 + cur.stage * 14;
      cur.boss = { x: W / 2, hp, max: hp, t: 0 };
      cur.msg = `🚢 Dogurava battleship, stage ${cur.stage}! Shoot the bridge core!`;
      sfx.hit();
    }
    if (cur.boss) {
      const b = cur.boss;
      b.t += dt;
      b.x = W / 2 + Math.sin(b.t * 0.5) * 185;
      if (Math.random() < dt * 2) {
        cur.eShots.push(
          { x: b.x - 70, y: 118, vy: 300, vx: -55 },
          { x: b.x, y: 128, vy: 330, vx: 0 },
          { x: b.x + 70, y: 118, vy: 300, vx: 55 },
        );
      }
    }
    for (const sh of cur.shots) {
      let hit = false;
      for (const e of cur.enemies) {
        if (Math.abs(sh.x - e.x) < 36 && Math.abs(sh.y - e.y) < 30) {
          hit = true; e.hp--;
          if (e.hp <= 0) {
            cur.kills++; cur.score += e.kind === 2 ? 400 : 100; sfx.eat();
            if (e.kind === 2 || Math.random() < 0.16) {
              const roll = Math.random();
              cur.drops.push({ x: e.x, y: e.y, kind: roll < 0.62 ? 0 : roll < 0.9 ? 1 : 2 });
            }
            e.y = H + 999;
          }
          break;
        }
      }
      if (!hit && cur.boss && Math.abs(sh.x - cur.boss.x) < 105 && sh.y < 132 && sh.y > 30) {
        hit = true;
        cur.boss.hp -= Math.abs(sh.x - cur.boss.x) < 36 ? 2 : 1;
        if (cur.boss.hp <= 0) {
          cur.score += 2500; cur.kills++; cur.stage++;
          cur.spawnLeft = 18 + cur.stage * 3; cur.boss = null; cur.eShots = [];
          cur.bombs = Math.min(5, cur.bombs + 1);
          cur.msg = `💥 Dogurava sunk! Stage ${cur.stage} — faster fleet, +1 skull bomb.`;
          sfx.win();
        }
      }
      if (hit) sh.y = -999;
    }
    cur.shots = cur.shots.filter((sh) => sh.y > -100);
    cur.enemies = cur.enemies.filter((e) => e.y < H + 42);
    if (cur.invuln <= 0) {
      if (cur.enemies.some((e) => Math.abs(e.x - cur.x) < 30 && Math.abs(e.y - cur.y) < 28)) { loseLife(cur, 'Collision!'); return; }
      if (cur.eShots.some((sh) => Math.abs(sh.x - cur.x) < 17 && Math.abs(sh.y - cur.y) < 19)) { loseLife(cur, 'Shot down!'); return; }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c1a2e'); grad.addColorStop(1, '#123a5c');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(125,211,252,.18)'; ctx.lineWidth = 2;
    for (let y = -72 + cur.scroll; y < H; y += 72) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 46; i++) ctx.fillRect((i * 157) % W, (i * 89 + cur.scroll * 2) % H, 2, 2);
    ctx.textAlign = 'center';
    for (const d of cur.drops) {
      ctx.font = '30px serif';
      ctx.fillText(['🅿️', '💀', '❤️'][d.kind], d.x, d.y + 11);
    }
    ctx.font = '34px serif';
    for (const e of cur.enemies) ctx.fillText(['🛸', '👾', '🚁'][e.kind], e.x, e.y + 12);
    if (cur.boss) {
      const b = cur.boss;
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(b.x - 130, 118); ctx.lineTo(b.x - 92, 52); ctx.lineTo(b.x + 92, 52); ctx.lineTo(b.x + 130, 118);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#64748b'; ctx.fillRect(b.x - 92, 52, 184, 16);
      ctx.font = '40px serif'; ctx.fillText('🚢', b.x - 72, 108); ctx.fillText('🚢', b.x + 72, 108);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(b.x, 92, 22 + Math.sin(b.t * 6) * 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fecaca'; ctx.font = 'bold 12px system-ui'; ctx.fillText('CORE', b.x, 96);
      ctx.fillStyle = '#00000066'; ctx.fillRect(b.x - 130, 30, 260, 10);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(b.x - 130, 30, 260 * Math.max(0, b.hp / b.max), 10);
    }
    ctx.fillStyle = '#fde68a';
    for (const sh of cur.shots) ctx.fillRect(sh.x - 2, sh.y - 10, 4, 15);
    ctx.fillStyle = '#f472b6';
    for (const sh of cur.eShots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 5, 0, Math.PI * 2); ctx.fill(); }
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '42px serif'; ctx.fillText('🚀', cur.x, cur.y + 15);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.moveTo(cur.x - 7, cur.y + 22); ctx.lineTo(cur.x + 7, cur.y + 22); ctx.lineTo(cur.x, cur.y + 38 + Math.random() * 8); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · ${cur.boss ? 'DOGURAVA' : `Fleet left ${cur.spawnLeft + cur.enemies.length}`} · Power ${cur.power}/5 · 💀×${cur.bombs}`, 12, 22);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-4" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="truxton-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-power={s.power} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Power', `${s.power}/5`], ['💀', s.bombs]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Truxton playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('◀', 'arrowleft')}{touchBtn('▲', 'arrowup')}
        <button type="button" className="btn-primary !px-5" aria-label="Fire"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>🔫 Fire</button>
        <button type="button" className="btn-secondary !px-4" aria-label="Skull bomb"
          onPointerDown={() => keys.current.add('x')} onPointerUp={() => keys.current.delete('x')} onPointerLeave={() => keys.current.delete('x')}>💀 Bomb</button>
        {touchBtn('▼', 'arrowdown')}{touchBtn('▶', 'arrowright')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">🅿️ power orbs grow your shot to five-way · 💀 skull bomb clears the screen · hit = power down · sink the Dogurava each stage.</p>
    </div>
  );
}
