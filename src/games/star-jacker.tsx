import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Star Jacker (inspired by Sega's 1983 shooter): you fly ALL your ships
// at once — a flagship with wingmen trailing its path. Every ship fires
// its cannon (Space, air targets) and drops bombs on the reticle ahead
// (X, ground targets). More ships = more firepower but a bigger target:
// any ship hit is lost. Clear the quota, then bomb the crescent boss;
// surviving a stage earns a bonus ship (max 5).
const W = 720, H = 460;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; stage: number; score: number;
  x: number; y: number; ships: number; trail: { x: number; y: number }[];
  bullets: Ent[]; bombs: Ent[]; foes: Ent[]; grounds: Ent[]; shots: Ent[];
  kills: number; quota: number; boss: Ent | null; spawnT: number; groundT: number;
  fireT: number; bombT: number; invuln: number; scroll: number; msg: string;
}
const fresh = (stage = 1, score = 0, ships = 3): S => ({
  phase: 'play', stage, score, x: W / 2, y: H - 90, ships,
  trail: Array.from({ length: 90 }, () => ({ x: W / 2, y: H - 90 })),
  bullets: [], bombs: [], foes: [], grounds: [], shots: [],
  kills: 0, quota: 14 + stage * 4, boss: null, spawnT: 0.4, groundT: 1,
  fireT: 0, bombT: 0, invuln: 1.2, scroll: 0,
  msg: `Stage ${stage}: all ${ships} ships fly together! Space cannons (air), X bombs (ground reticle).`,
});

export default function StarJacker() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('star-jacker');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const shipPos = (cur: S) => Array.from({ length: cur.ships }, (_, i) =>
    i === 0 ? { x: cur.x, y: cur.y } : cur.trail[Math.min(cur.trail.length - 1, i * 16)]);

  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = keys.current;
    const sp = 300;
    if (k.has('arrowleft') || k.has('a')) cur.x -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.x += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.y -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.y += sp * dt;
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    cur.y = Math.max(60, Math.min(H - 30, cur.y));
    cur.trail.unshift({ x: cur.x, y: cur.y });
    cur.trail.pop();
    cur.scroll = (cur.scroll + dt * 130) % 48;
    cur.invuln = Math.max(0, cur.invuln - dt);
    const ships = shipPos(cur);

    cur.fireT -= dt; cur.bombT -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireT <= 0) {
      cur.fireT = 0.17;
      for (const p of ships) cur.bullets.push({ x: p.x, y: p.y - 16, vx: 0, vy: -520, hp: 1, kind: 'b', t: 0 });
      sfx.click();
    }
    if (k.has('x') && cur.bombT <= 0) {
      cur.bombT = 0.42;
      for (const p of ships) cur.bombs.push({ x: p.x, y: p.y - 60, vx: 0, vy: -60, hp: 1, kind: 'bomb', t: 0.32 });
    }

    // spawns
    cur.spawnT -= dt; cur.groundT -= dt;
    if (!cur.boss && cur.kills < cur.quota && cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.42, 1.05 - cur.stage * 0.07);
      const kind = Math.random() < 0.22 ? 'orb' : Math.random() < 0.3 ? 'missile' : 'fighter';
      cur.foes.push({ x: 40 + Math.random() * (W - 80), y: -24, vx: (Math.random() - 0.5) * 90, vy: kind === 'missile' ? 300 : 130 + cur.stage * 12, hp: kind === 'orb' ? 3 : 1, kind, t: Math.random() * 6 });
    }
    if (cur.groundT <= 0) {
      cur.groundT = 1.5;
      cur.grounds.push({ x: 50 + Math.random() * (W - 100), y: -30, vx: 0, vy: 105, hp: 2, kind: Math.random() < 0.5 ? 'dome' : 'turret', t: 0 });
    }
    if (!cur.boss && cur.kills >= cur.quota && cur.foes.length === 0) {
      cur.boss = { x: W / 2, y: 92, vx: 95, vy: 0, hp: 26 + cur.stage * 8, kind: 'boss', t: 0 };
      cur.msg = '🌙 Crescent boss! Only BOMBS (X) hurt it — line up the reticle!';
      sfx.over();
    }

    const step = (e: Ent) => { e.x += e.vx * dt; e.y += e.vy * dt; e.t += dt; };
    cur.bullets.forEach(step); cur.shots.forEach(step); cur.grounds.forEach(step);
    for (const f of cur.foes) { step(f); f.x += Math.sin(f.t * 3.2) * 55 * dt; if (f.kind !== 'missile' && Math.random() < dt * 0.35) cur.shots.push({ x: f.x, y: f.y + 14, vx: (cur.x - f.x) * 0.55, vy: 215, hp: 1, kind: 's', t: 0 }); }
    for (const gd of cur.grounds) if (gd.kind === 'turret' && gd.y > 30 && Math.random() < dt * 0.5) cur.shots.push({ x: gd.x, y: gd.y, vx: (cur.x - gd.x) * 0.4, vy: 200, hp: 1, kind: 's', t: 0 });
    if (cur.boss) {
      const b = cur.boss; b.x += b.vx * dt; b.t += dt;
      if (b.x < 110 || b.x > W - 110) b.vx *= -1;
      b.y = 92 + Math.sin(b.t * 1.4) * 26;
      if (Math.random() < dt * 2.2) cur.shots.push({ x: b.x, y: b.y + 26, vx: (cur.x - b.x) * 0.7, vy: 235, hp: 1, kind: 's', t: 0 });
    }
    // bombs fall to reticle point then explode
    for (const b of cur.bombs) { b.t -= dt; b.y += b.vy * dt; }
    const exploded = cur.bombs.filter((b) => b.t <= 0);
    cur.bombs = cur.bombs.filter((b) => b.t > 0);
    for (const b of exploded) {
      sfx.hit();
      for (const gd of cur.grounds) if (Math.hypot(gd.x - b.x, gd.y - (b.y - 8)) < 46) { gd.hp -= 2; if (gd.hp <= 0) { cur.score += 250; cur.kills++; } }
      if (cur.boss && Math.hypot(cur.boss.x - b.x, cur.boss.y - (b.y - 8)) < 78) {
        cur.boss.hp -= 3; cur.score += 60;
        if (cur.boss.hp <= 0) {
          cur.score += 3000;
          const bonus = Math.min(5, cur.ships + 1);
          sRef.current = fresh(cur.stage + 1, cur.score, bonus);
          sRef.current.msg = `🌙 Boss bombed! +3000 and a bonus ship — ${bonus} ships into stage ${cur.stage + 1}!`;
          sfx.win(); draw(); sync(); return;
        }
      }
    }
    cur.grounds = cur.grounds.filter((e) => e.hp > 0 && e.y < H + 40);
    // bullets vs foes
    for (const b of cur.bullets) for (const f of cur.foes) {
      if (f.hp > 0 && Math.abs(b.x - f.x) < 20 && Math.abs(b.y - f.y) < 20) {
        f.hp--; b.hp = 0;
        if (f.hp <= 0) { cur.kills++; cur.score += f.kind === 'orb' ? 300 : f.kind === 'missile' ? 200 : 150; sfx.eat(); }
      }
    }
    cur.bullets = cur.bullets.filter((e) => e.hp > 0 && e.y > -30);
    cur.foes = cur.foes.filter((e) => e.hp > 0 && e.y < H + 40);
    cur.shots = cur.shots.filter((e) => e.y < H + 30 && e.x > -30 && e.x < W + 30);

    // any ship hit loses that ship
    if (cur.invuln <= 0) {
      const hit = [...cur.shots, ...cur.foes].some((e) => ships.some((p) => Math.hypot(p.x - e.x, p.y - e.y) < 21));
      if (hit) {
        cur.ships--; cur.invuln = 1.6; cur.shots = [];
        sfx.hit();
        if (cur.ships <= 0) {
          cur.phase = 'over'; cur.msg = `💥 Squadron wiped out on stage ${cur.stage}. Score ${cur.score}.`;
          submit(cur.score); sfx.over();
        } else cur.msg = `💥 A ship was hit — ${cur.ships} left. Smaller squadron, less firepower!`;
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    ctx.fillStyle = '#0b1026'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 46; i++) ctx.fillRect((i * 167) % W, ((i * 89 + cur.scroll * 2) % H), 2, 2);
    ctx.strokeStyle = 'rgba(56,189,248,.25)'; ctx.lineWidth = 2;
    for (let y = -48 + cur.scroll; y < H; y += 48) { ctx.beginPath(); ctx.moveTo(26, y); ctx.lineTo(26, y + 26); ctx.moveTo(W - 26, y); ctx.lineTo(W - 26, y + 26); ctx.stroke(); }
    ctx.textAlign = 'center';
    for (const gd of cur.grounds) { ctx.font = '34px serif'; ctx.fillText(gd.kind === 'dome' ? '🛖' : '🗼', gd.x, gd.y + 12); }
    for (const f of cur.foes) { ctx.font = '30px serif'; ctx.fillText(f.kind === 'orb' ? '🔮' : f.kind === 'missile' ? '🚀' : '🛸', f.x, f.y + 10); }
    if (cur.boss) {
      ctx.font = '84px serif'; ctx.fillText('🌙', cur.boss.x, cur.boss.y + 30);
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(cur.boss.x - 70, cur.boss.y - 58, 140, 10);
      ctx.fillStyle = '#f43f5e'; ctx.fillRect(cur.boss.x - 70, cur.boss.y - 58, 140 * Math.max(0, cur.boss.hp) / (26 + cur.stage * 8), 10);
    }
    ctx.fillStyle = '#fde68a';
    for (const b of cur.bullets) ctx.fillRect(b.x - 2, b.y - 9, 4, 14);
    ctx.fillStyle = '#fb7185';
    for (const sh of cur.shots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 4.5, 0, 7); ctx.fill(); }
    for (const b of cur.bombs) { ctx.font = '20px serif'; ctx.fillText('💣', b.x, b.y); }
    const ships = shipPos(cur);
    // bomb reticles
    ctx.strokeStyle = 'rgba(250,204,21,.85)'; ctx.lineWidth = 2;
    for (const p of ships) { ctx.beginPath(); ctx.arc(p.x, p.y - 68, 13, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(p.x - 18, p.y - 68); ctx.lineTo(p.x + 18, p.y - 68); ctx.stroke(); }
    ships.forEach((p, i) => {
      if (cur.invuln > 0 && Math.floor(cur.invuln * 9) % 2 === 0) ctx.globalAlpha = 0.35;
      ctx.font = i === 0 ? '38px serif' : '30px serif';
      ctx.fillText('🚀', p.x, p.y + 13);
      ctx.globalAlpha = 1;
    });
    ctx.textAlign = 'left'; ctx.font = 'bold 14px system-ui'; ctx.fillStyle = '#e0e7ff';
    ctx.fillText(`Stage ${cur.stage} · Ships ${'🚀'.repeat(Math.max(0, cur.ships))} · ${cur.boss ? 'BOMB THE BOSS!' : `Kills ${Math.min(cur.kills, cur.quota)}/${cur.quota}`}`, 14, 24);
  };
  useEffect(() => { draw(); });
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key),
    onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="star-jacker-board" data-phase={s.phase} data-kills={s.kills} data-score={s.score} data-ships={s.ships} data-stage={s.stage}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Ships', s.ships], ['Kills', `${Math.min(s.kills, s.quota)}/${s.quota}`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Star Jacker playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Left" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Up" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary !px-5 !py-3" aria-label="Fire cannons" {...hold(' ')}>🔥 Fire</button>
        <button type="button" className="btn-primary !px-5 !py-3" aria-label="Drop bombs" {...hold('x')}>💣 Bomb</button>
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Down" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary !px-5 !py-3" aria-label="Right" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly the whole squadron · Space cannons hit air foes · X bombs land on the yellow reticles (ground + boss).</p>
    </div>
  );
}
