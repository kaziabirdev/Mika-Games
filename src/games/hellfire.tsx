import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Hellfire (inspired by Toaplan's 1989 shooter): enemies attack from
// every side, so your ship cycles its firing direction with X —
// Forward, Backward, Vertical (up+down), Diagonal (4-way). Space
// fires. P powers the shot up, S adds speed. Clear the quota, then
// destroy the stage boss core — some cores can only be hit from
// behind or diagonally!
const W = 720, H = 460;
const DIRS = ['Forward ➡️', 'Backward ⬅️', 'Vertical ↕️', 'Diagonal ✳️'];
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; stage: number; score: number; lives: number;
  x: number; y: number; dirMode: number; power: number; speedLv: number;
  bullets: Ent[]; foes: Ent[]; shots: Ent[]; pickups: Ent[];
  kills: number; quota: number; boss: Ent | null; spawnT: number; fireT: number;
  invuln: number; scroll: number; msg: string;
}
const fresh = (stage = 1, score = 0, lives = 3): S => ({
  phase: 'play', stage, score, lives, x: 110, y: H / 2, dirMode: 0, power: 1, speedLv: 1,
  bullets: [], foes: [], shots: [], pickups: [],
  kills: 0, quota: 16 + stage * 4, boss: null, spawnT: 0.5, fireT: 0,
  invuln: 1.2, scroll: 0,
  msg: `Stage ${stage}: foes come from ALL sides! Space fire, X cycles shot direction (${DIRS.join(' → ')}).`,
});

export default function Hellfire() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('hellfire');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat && (e.key === 'x' || e.key === 'X')) {
        const cur = sRef.current;
        if (cur.phase === 'play') { cur.dirMode = (cur.dirMode + 1) % 4; cur.msg = `Shot direction: ${DIRS[cur.dirMode]}`; sfx.score(); sync(); }
      }
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = keys.current;
    const sp = 245 + cur.speedLv * 38;
    if (k.has('arrowleft') || k.has('a')) cur.x -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.x += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.y -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.y += sp * dt;
    cur.x = Math.max(26, Math.min(W - 26, cur.x));
    cur.y = Math.max(34, Math.min(H - 26, cur.y));
    cur.scroll = (cur.scroll + dt * 95) % 64;
    cur.invuln = Math.max(0, cur.invuln - dt);

    cur.fireT -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireT <= 0) {
      cur.fireT = 0.16;
      const bs = 560;
      const vecs: [number, number][] =
        cur.dirMode === 0 ? [[bs, 0]] :
        cur.dirMode === 1 ? [[-bs, 0]] :
        cur.dirMode === 2 ? [[0, -bs], [0, bs]] :
        [[bs * 0.72, -bs * 0.72], [bs * 0.72, bs * 0.72], [-bs * 0.72, -bs * 0.72], [-bs * 0.72, bs * 0.72]];
      for (const [vx, vy] of vecs) {
        cur.bullets.push({ x: cur.x, y: cur.y, vx, vy, hp: cur.power, kind: 'b', t: 0 });
        if (cur.power >= 3 && cur.dirMode <= 1) cur.bullets.push({ x: cur.x, y: cur.y + (vy === 0 ? 11 : 0), vx, vy, hp: cur.power, kind: 'b', t: 0 });
      }
      sfx.click();
    }

    cur.spawnT -= dt;
    if (!cur.boss && cur.kills < cur.quota && cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.4, 0.95 - cur.stage * 0.06);
      const side = Math.random();
      const kind = Math.random() < 0.18 ? 'carrier' : Math.random() < 0.4 ? 'diver' : 'fighter';
      if (side < 0.55) cur.foes.push({ x: W + 26, y: 50 + Math.random() * (H - 100), vx: -(130 + cur.stage * 14), vy: 0, hp: kind === 'carrier' ? 4 : 1, kind, t: Math.random() * 6 });
      else if (side < 0.75) cur.foes.push({ x: -26, y: 50 + Math.random() * (H - 100), vx: 150 + cur.stage * 12, vy: 0, hp: 2, kind: 'rear', t: 0 });
      else cur.foes.push({ x: 120 + Math.random() * (W - 240), y: Math.random() < 0.5 ? -24 : H + 24, vx: -40, vy: 0, hp: 2, kind: 'diver', t: Math.random() * 6 });
      // fix diver vertical velocity toward middle
      const f = cur.foes[cur.foes.length - 1];
      if (f.kind === 'diver' && (f.y < 0 || f.y > H)) f.vy = f.y < 0 ? 150 : -150;
    }
    if (!cur.boss && cur.kills >= cur.quota && cur.foes.length === 0) {
      cur.boss = { x: W - 105, y: H / 2, vx: 0, vy: 0, hp: 34 + cur.stage * 10, kind: 'boss', t: 0 };
      cur.msg = '🔥 Stage boss! Its core is shielded from the front — use Backward/Diagonal shots from behind it!';
      sfx.over();
    }

    for (const f of cur.foes) {
      f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.kind === 'fighter') f.y += Math.sin(f.t * 3) * 46 * dt;
      if (f.kind === 'diver' && f.vy === 0) f.y += Math.sin(f.t * 4.2) * 120 * dt;
      if (Math.random() < dt * 0.4) cur.shots.push({ x: f.x, y: f.y, vx: (cur.x - f.x) * 0.62, vy: (cur.y - f.y) * 0.62, hp: 1, kind: 's', t: 0 });
    }
    if (cur.boss) {
      const b = cur.boss; b.t += dt;
      b.y = H / 2 + Math.sin(b.t * 0.9) * 118;
      if (Math.random() < dt * 2.4) cur.shots.push({ x: b.x - 40, y: b.y, vx: (cur.x - b.x) * 0.66, vy: (cur.y - b.y) * 0.66, hp: 1, kind: 's', t: 0 });
      if (Math.random() < dt * 0.5) cur.foes.push({ x: b.x, y: b.y - 70, vx: -170, vy: -40, hp: 1, kind: 'fighter', t: 0 });
    }
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    for (const sh of cur.shots) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    for (const p of cur.pickups) { p.x -= 85 * dt; p.t += dt; }

    for (const b of cur.bullets) {
      for (const f of cur.foes) {
        if (b.hp > 0 && f.hp > 0 && Math.abs(b.x - f.x) < 29 && Math.abs(b.y - f.y) < 29) {
          f.hp -= b.hp; b.hp = 0;
          if (f.hp <= 0) {
            cur.kills++; cur.score += f.kind === 'carrier' ? 400 : 200; sfx.eat();
            if (f.kind === 'carrier') cur.pickups.push({ x: f.x, y: f.y, vx: 0, vy: 0, hp: 1, kind: Math.random() < 0.65 ? 'P' : 'S', t: 0 });
          }
        }
      }
      if (b.hp > 0 && cur.boss) {
        const boss = cur.boss;
        const coreHit = Math.hypot(b.x - (boss.x + 34), b.y - boss.y) < 30;
        const bodyHit = Math.abs(b.x - boss.x) < 52 && Math.abs(b.y - boss.y) < 74;
        if (coreHit) {
          boss.hp -= b.hp; b.hp = 0; cur.score += 40; sfx.hit();
          if (boss.hp <= 0) {
            cur.score += 4000;
            const next = fresh(cur.stage + 1, cur.score, cur.lives);
            next.power = cur.power; next.speedLv = cur.speedLv;
            next.msg = `🔥 Boss core destroyed! +4000. ${next.msg}`;
            sRef.current = next; sfx.win(); draw(); sync(); return;
          }
        } else if (bodyHit) { b.hp = 0; cur.msg = '🛡️ Shielded! Hit the glowing core on its BACK (right side).'; }
      }
    }
    cur.bullets = cur.bullets.filter((e) => e.hp > 0 && e.x > -40 && e.x < W + 40 && e.y > -40 && e.y < H + 40);
    cur.foes = cur.foes.filter((e) => e.hp > 0 && e.x > -70 && e.x < W + 70 && e.y > -70 && e.y < H + 70);
    cur.shots = cur.shots.filter((e) => e.x > -40 && e.x < W + 40 && e.y > -40 && e.y < H + 40);
    cur.pickups = cur.pickups.filter((p) => {
      if (Math.hypot(p.x - cur.x, p.y - cur.y) < 34) {
        if (p.kind === 'P') { cur.power = Math.min(4, cur.power + 1); cur.msg = `🅿️ Power up! Shot power ${cur.power}.`; }
        else { cur.speedLv = Math.min(4, cur.speedLv + 1); cur.msg = `⚡ Speed up! Level ${cur.speedLv}.`; }
        cur.score += 150; sfx.score(); return false;
      }
      return p.x > -30;
    });

    if (cur.invuln <= 0) {
      const hit = [...cur.shots, ...cur.foes].some((e) => Math.hypot(e.x - cur.x, e.y - cur.y) < 22)
        || (cur.boss ? Math.abs(cur.boss.x - cur.x) < 58 && Math.abs(cur.boss.y - cur.y) < 80 : false);
      if (hit) {
        cur.lives--; cur.invuln = 1.7; cur.shots = []; cur.power = Math.max(1, cur.power - 1);
        sfx.hit();
        if (cur.lives <= 0) {
          cur.phase = 'over'; cur.msg = `💥 Shot down on stage ${cur.stage}. Score ${cur.score}.`;
          submit(cur.score); sfx.over();
        } else { cur.x = 110; cur.y = H / 2; cur.msg = `💥 Hit! ${cur.lives} lives left, power down. X changes shot direction!`; }
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    ctx.fillStyle = '#160b1e'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    for (let i = 0; i < 42; i++) ctx.fillRect(((i * 173 - cur.scroll * 2) % W + W) % W, (i * 83) % H, 2, 2);
    ctx.strokeStyle = 'rgba(244,114,182,.22)'; ctx.lineWidth = 3;
    for (let x = -64 + -cur.scroll; x < W; x += 64) { ctx.beginPath(); ctx.moveTo(x, H - 26); ctx.lineTo(x + 34, H - 26); ctx.stroke(); }
    ctx.textAlign = 'center';
    for (const p of cur.pickups) {
      ctx.font = 'bold 19px system-ui';
      ctx.fillStyle = p.kind === 'P' ? '#f59e0b' : '#38bdf8';
      ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0, 7); ctx.fill();
      ctx.fillStyle = '#111827'; ctx.fillText(p.kind, p.x, p.y + 7);
    }
    for (const f of cur.foes) { ctx.font = '32px serif'; ctx.fillText(f.kind === 'carrier' ? '🛸' : f.kind === 'rear' ? '👾' : '🛩️', f.x, f.y + 11); }
    if (cur.boss) {
      const b = cur.boss;
      ctx.font = '96px serif'; ctx.fillText('🏯', b.x, b.y + 34);
      ctx.font = '34px serif'; ctx.fillText('🔴', b.x + 34, b.y + 12);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(b.x - 75, b.y - 92, 150, 10);
      ctx.fillStyle = '#f43f5e'; ctx.fillRect(b.x - 75, b.y - 92, 150 * Math.max(0, b.hp) / (34 + cur.stage * 10), 10);
      ctx.font = 'bold 12px system-ui'; ctx.fillStyle = '#fecdd3'; ctx.fillText('CORE →', b.x + 34, b.y - 34);
    }
    ctx.fillStyle = '#fde68a';
    for (const b of cur.bullets) { ctx.beginPath(); ctx.arc(b.x, b.y, 4.6, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#fb7185';
    for (const sh of cur.shots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 4.6, 0, 7); ctx.fill(); }
    ctx.save(); ctx.translate(cur.x, cur.y);
    if (cur.invuln > 0 && Math.floor(cur.invuln * 9) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.font = '40px serif'; ctx.fillText('🚀', 0, 14);
    ctx.restore();
    ctx.font = '20px serif';
    const arrow = ['➡️', '⬅️', '↕️', '✳️'][cur.dirMode];
    ctx.fillText(arrow, cur.x, cur.y - 30);
    ctx.textAlign = 'left'; ctx.font = 'bold 14px system-ui'; ctx.fillStyle = '#fbcfe8';
    ctx.fillText(`Stage ${cur.stage} · ${cur.boss ? 'HIT THE CORE!' : `Kills ${Math.min(cur.kills, cur.quota)}/${cur.quota}`} · Shot ${DIRS[cur.dirMode]} · Power ${cur.power}`, 14, 24);
  };
  useEffect(() => { draw(); });
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key),
    onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="hellfire-board" data-phase={s.phase} data-kills={s.kills} data-score={s.score} data-lives={s.lives} data-stage={s.stage} data-dir={s.dirMode}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Lives', s.lives], ['Shot', DIRS[s.dirMode]]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Hellfire playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Left" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Up" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary !px-5 !py-3" aria-label="Fire" {...hold(' ')}>🔥 Fire</button>
        <button type="button" className="btn-primary !px-5 !py-3" aria-label="Cycle shot direction" onPointerDown={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }))}>🔀 Direction</button>
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Down" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Right" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · Space fire · X cycles Forward → Backward → Vertical → Diagonal. Boss cores hide at the back!</p>
    </div>
  );
}
