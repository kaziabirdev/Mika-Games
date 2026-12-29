import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Vapor Trail: vertical helicopter shooter over coast and city —
// gunships, tanks and missile boats, P-power pods widen your cannon,
// and the Vapor Bomb clears the screen when things get desperate.
const W = 720, H = 460;
interface Ent { x: number; y: number; vx: number; vy: number; r: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; keys: Set<string>;
  bullets: Ent[]; foes: Ent[]; pods: Ent[]; scroll: number;
  score: number; kills: number; lives: number; stage: number; quota: number; power: number; bombs: number;
  fireCd: number; spawnCd: number; invuln: number; boss: Ent | null; msg: string; flash: number;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 64, keys: new Set(), bullets: [], foes: [], pods: [], scroll: 0,
  score: 0, kills: 0, lives: 3, stage: 1, quota: 16, power: 1, bombs: 3,
  fireCd: 0, spawnCd: 0, invuln: 0, boss: null, flash: 0,
  msg: 'Stage 1 — coastal strike! Blast 16 targets. X = Vapor Bomb 💥',
});
export default function VaporTrail() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('vapor-trail');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const bomb = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.bombs <= 0) return;
    cur.bombs--; cur.flash = 0.45;
    let cleared = 0;
    for (const f of cur.foes) if (f.kind !== 'ebullet') { cleared++; cur.score += 60; }
    cur.kills += cleared;
    cur.foes = [];
    if (cur.boss) cur.boss.hp -= 18;
    cur.msg = `💥 VAPOR BOMB! ${cleared} targets vaporized.`;
    sfx.win(); sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if ((e.key === 'x' || e.key === 'X') && !e.repeat) bomb();
      sRef.current.keys.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const hurt = (cur: S) => {
    if (cur.invuln > 0) return;
    cur.lives--; cur.invuln = 1.6; cur.power = Math.max(1, cur.power - 1); sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `💥 Heli down on stage ${cur.stage}. Score ${cur.score}.`;
    } else cur.msg = `💥 Hit! ${cur.lives} helis left.`;
  };
  const advance = (cur: S) => {
    if (cur.boss) return;
    if (cur.kills < cur.quota) return;
    cur.stage++; cur.kills = 0; cur.quota = 14 + cur.stage * 2; cur.bombs = Math.min(5, cur.bombs + 1);
    if (cur.stage % 4 === 0) {
      cur.boss = { x: W / 2, y: 86, vx: 105, vy: 0, r: 56, hp: 46 + cur.stage * 5, kind: 'boss', t: 0 };
      cur.msg = `🚢 Missile cruiser boss on stage ${cur.stage}! Bomb it with X!`;
    } else cur.msg = `Stage ${cur.stage} — blast ${cur.quota} targets! +1 bomb.`;
    sfx.score();
  };
  const killFoe = (cur: S, f: Ent) => {
    cur.kills++;
    cur.score += f.kind === 'tank' ? 80 : f.kind === 'boat' ? 120 : 150;
    sfx.eat();
    if (Math.random() < 0.13) cur.pods.push({ x: f.x, y: f.y, vx: 0, vy: 100, r: 13, hp: 1, kind: Math.random() < 0.75 ? 'power' : 'bomb', t: 0 });
    advance(cur);
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = cur.keys;
    cur.scroll = (cur.scroll + dt * 130) % 96;
    cur.flash = Math.max(0, cur.flash - dt);
    const sp = 345;
    if (k.has('arrowleft') || k.has('a')) cur.x -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.x += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.y -= sp * 0.82 * dt;
    if (k.has('arrowdown') || k.has('s')) cur.y += sp * 0.82 * dt;
    cur.x = Math.max(26, Math.min(W - 26, cur.x));
    cur.y = Math.max(H * 0.32, Math.min(H - 32, cur.y));
    cur.fireCd -= dt; cur.invuln -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.15;
      const offs = cur.power === 1 ? [0] : cur.power === 2 ? [-13, 13] : cur.power === 3 ? [-19, 0, 19] : [-25, -8, 8, 25];
      for (const o of offs) cur.bullets.push({ x: cur.x + o, y: cur.y - 24, vx: o * 1.7, vy: -600, r: 4, hp: 1, kind: 'b', t: 0 });
      sfx.click();
    }
    cur.spawnCd -= dt;
    if (!cur.boss && cur.spawnCd <= 0 && cur.foes.length < 10) {
      cur.spawnCd = Math.max(0.38, 0.92 - cur.stage * 0.05);
      const roll = Math.random();
      if (roll < 0.4) cur.foes.push({ x: 50 + Math.random() * (W - 100), y: -34, vx: 0, vy: 62 + cur.stage * 5, r: 22, hp: 3, kind: 'tank', t: 0 });
      else if (roll < 0.72) cur.foes.push({ x: 60 + Math.random() * (W - 120), y: -34, vx: (Math.random() - 0.5) * 70, vy: 108 + cur.stage * 7, r: 21, hp: 2, kind: 'heli', t: Math.random() * 6 });
      else cur.foes.push({ x: Math.random() < 0.5 ? 90 : W - 90, y: -40, vx: 0, vy: 48 + cur.stage * 4, r: 26, hp: 4, kind: 'boat', t: 0 });
    }
    cur.bullets = cur.bullets.filter((b) => b.y > -24);
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    const targets = cur.boss ? [...cur.foes, cur.boss] : cur.foes;
    for (const b of cur.bullets) for (const f of targets) {
      if (f.hp > 0 && Math.hypot(b.x - f.x, b.y - f.y) < f.r + 6) {
        b.y = -99; f.hp--;
        if (f.hp <= 0) {
          if (f.kind === 'boss') {
            cur.score += 2500; cur.boss = null; cur.kills = cur.quota;
            cur.msg = '🎆 Cruiser sunk! +2500!';
            sfx.win(); advance(cur);
          } else killFoe(cur, f);
        }
        break;
      }
    }
    cur.foes = cur.foes.filter((f) => f.hp > 0 && f.y < H + 56);
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'heli') f.x += Math.sin(f.t * 2.6) * 120 * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if ((f.kind === 'tank' || f.kind === 'boat') && Math.random() < dt * 0.42) {
        cur.foes.push({ x: f.x, y: f.y + 18, vx: (cur.x - f.x) * 0.5, vy: 215, r: 6, hp: 99, kind: 'ebullet', t: 0 });
      }
      if (Math.hypot(f.x - cur.x, f.y - cur.y) < f.r + 17) { if (f.kind !== 'ebullet') f.hp = 0; hurt(cur); }
    }
    if (cur.boss) {
      const b = cur.boss; b.t += dt; b.x += b.vx * dt;
      if (b.x < 100 || b.x > W - 100) b.vx *= -1;
      b.y = 86 + Math.sin(b.t * 1.2) * 18;
      if (Math.random() < dt * 2.4) cur.foes.push({ x: b.x + (Math.random() - 0.5) * 84, y: b.y + 42, vx: (cur.x - b.x) * 0.5, vy: 235, r: 6, hp: 99, kind: 'ebullet', t: 0 });
      if (Math.hypot(b.x - cur.x, b.y - cur.y) < b.r + 17) hurt(cur);
    }
    cur.pods = cur.pods.filter((p) => p.y < H + 30);
    for (const p of cur.pods) {
      p.y += p.vy * dt;
      if (Math.hypot(p.x - cur.x, p.y - cur.y) < 36) {
        p.y = H + 99; cur.score += 100;
        if (p.kind === 'power') { cur.power = Math.min(4, cur.power + 1); cur.msg = `⚡ Cannon power ${cur.power}!`; }
        else { cur.bombs = Math.min(5, cur.bombs + 1); cur.msg = '💣 +1 Vapor Bomb!'; }
        sfx.score();
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    ctx.fillStyle = '#14532d'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0369a1'; ctx.fillRect(0, 0, 118, H); ctx.fillRect(W - 118, 0, 118, H);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    for (let y = -96 + cur.scroll; y < H; y += 96) { ctx.fillRect(112, y, 8, 44); ctx.fillRect(W - 120, y, 8, 44); }
    ctx.fillStyle = '#365314';
    for (let y = -96 + cur.scroll; y < H; y += 96) for (const x of [190, 330, 470, 560]) ctx.fillRect(x, y + (x % 40), 44, 26);
    ctx.textAlign = 'center';
    for (const p of cur.pods) { ctx.font = '25px serif'; ctx.fillText(p.kind === 'power' ? '⚡' : '💣', p.x, p.y + 8); }
    for (const f of cur.foes) {
      ctx.font = `${f.r * 2}px serif`;
      ctx.fillText(f.kind === 'tank' ? '🛡️' : f.kind === 'heli' ? '🚁' : f.kind === 'boat' ? '🚤' : '🔴', f.x, f.y + f.r * 0.72);
    }
    if (cur.boss) {
      ctx.font = '118px serif'; ctx.fillText('🚢', cur.boss.x, cur.boss.y + 40);
      ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(cur.boss.x - 84, cur.boss.y - 76, 168, 12);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(cur.boss.x - 84, cur.boss.y - 76, 168 * Math.max(0, cur.boss.hp) / (46 + cur.stage * 5), 12);
    }
    ctx.fillStyle = '#fef08a';
    for (const b of cur.bullets) ctx.fillRect(b.x - 2, b.y - 10, 4, 14);
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 10) % 2)) {
      ctx.font = '50px serif'; ctx.fillText('🚁', cur.x, cur.y + 17);
    }
    if (cur.flash > 0) { ctx.fillStyle = `rgba(255,240,200,${cur.flash})`; ctx.fillRect(0, 0, W, H); }
    ctx.textAlign = 'left'; ctx.font = 'bold 15px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText(`Stage ${cur.stage} · ${cur.boss ? 'BOSS!' : `Targets ${cur.kills}/${cur.quota}`} · Power ${cur.power} · Bombs ${cur.bombs}`, 14, 24);
  };
  useEffect(() => { draw(); });
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); sRef.current.keys.add(key); },
    onPointerUp: () => sRef.current.keys.delete(key),
    onPointerLeave: () => sRef.current.keys.delete(key),
  });
  return (
    <div data-testid="vapor-trail-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Helis', '🚁'.repeat(Math.max(0, s.lives)) || '0']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Vapor Trail coast"
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); sRef.current.x = (e.clientX - r.left) / r.width * W; sRef.current.y = Math.max(H * 0.32, (e.clientY - r.top) / r.height * H); }}
        onPointerDown={() => sRef.current.keys.add(' ')} onPointerUp={() => sRef.current.keys.delete(' ')} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move left" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move up" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Fire" {...hold(' ')}>🔥 Fire</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Vapor Bomb" onClick={bomb}>💥 Bomb</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move down" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move right" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag · hold Space to fire · X Vapor Bomb clears the screen.</p>
    </div>
  );
}
