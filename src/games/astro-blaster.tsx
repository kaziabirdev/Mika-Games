import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Astro Blaster: vertical space shooter — asteroid fields split apart,
// UFOs strafe across, power pods upgrade your cannon, and a mothership
// boss guards every fifth wave.
const W = 720, H = 460;
interface Ent { x: number; y: number; vx: number; vy: number; r: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; keys: Set<string>;
  bullets: Ent[]; foes: Ent[]; pods: Ent[]; stars: { x: number; y: number; v: number }[];
  score: number; kills: number; lives: number; wave: number; quota: number; power: number;
  fireCd: number; spawnCd: number; invuln: number; boss: Ent | null; msg: string; shake: number;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 60, keys: new Set(), bullets: [], foes: [], pods: [],
  stars: Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 30 + Math.random() * 90 })),
  score: 0, kills: 0, lives: 3, wave: 1, quota: 12, power: 1, fireCd: 0, spawnCd: 0, invuln: 0, boss: null, shake: 0,
  msg: 'Wave 1 — blast 12 targets! Grab ⚡ pods to upgrade your cannon.',
});
export default function AstroBlaster() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('astro-blaster');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && sRef.current.phase === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const spawn = (cur: S) => {
    const roll = Math.random();
    if (roll < 0.45) cur.foes.push({ x: 30 + Math.random() * (W - 60), y: -30, vx: (Math.random() - 0.5) * 60, vy: 55 + Math.random() * 55 + cur.wave * 6, r: 26, hp: 3, kind: 'rock', t: Math.random() * 6 });
    else if (roll < 0.75) cur.foes.push({ x: Math.random() < 0.5 ? -30 : W + 30, y: 50 + Math.random() * 130, vx: (Math.random() < 0.5 ? 1 : -1) * (95 + cur.wave * 8), vy: 26, r: 20, hp: 2, kind: 'ufo', t: 0 });
    else cur.foes.push({ x: 40 + Math.random() * (W - 80), y: -30, vx: 0, vy: 85 + cur.wave * 7, r: 18, hp: 2, kind: 'drone', t: Math.random() * 6 });
  };
  const hurt = (cur: S) => {
    if (cur.invuln > 0) return;
    cur.lives--; cur.invuln = 1.6; cur.power = Math.max(1, cur.power - 1); cur.shake = 0.35;
    sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `💥 Ship lost on wave ${cur.wave}. Score ${cur.score} — blast again!`;
    } else cur.msg = `💥 Hull hit! ${cur.lives} ships left.`;
  };
  const killFoe = (cur: S, f: Ent) => {
    cur.kills++;
    cur.score += f.kind === 'rock' ? 50 : f.kind === 'ufo' ? 150 : 100;
    sfx.eat();
    if (f.kind === 'rock' && f.r > 15) {
      for (const dir of [-1, 1]) cur.foes.push({ x: f.x, y: f.y, vx: dir * (50 + Math.random() * 50), vy: 80 + Math.random() * 50, r: 14, hp: 1, kind: 'rock', t: 0 });
    }
    if (Math.random() < 0.14) cur.pods.push({ x: f.x, y: f.y, vx: 0, vy: 95, r: 13, hp: 1, kind: Math.random() < 0.7 ? 'power' : 'life', t: 0 });
    if (!cur.boss && cur.kills >= cur.quota) {
      cur.wave++; cur.kills = 0; cur.quota = 10 + cur.wave * 2; cur.foes = cur.foes.filter((x) => x.kind === 'rock');
      if (cur.wave % 5 === 0) {
        cur.boss = { x: W / 2, y: 80, vx: 90, vy: 0, r: 52, hp: 40 + cur.wave * 4, kind: 'boss', t: 0 };
        cur.msg = `🛸 MOTHERSHIP on wave ${cur.wave}! Focus fire on its core!`;
      } else cur.msg = `Wave ${cur.wave} — blast ${cur.quota} targets!`;
      sfx.score();
    }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = cur.keys;
    const sp = 330;
    if (k.has('arrowleft') || k.has('a')) cur.x -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.x += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.y -= sp * 0.8 * dt;
    if (k.has('arrowdown') || k.has('s')) cur.y += sp * 0.8 * dt;
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    cur.y = Math.max(H * 0.35, Math.min(H - 30, cur.y));
    cur.fireCd -= dt; cur.invuln -= dt; cur.shake = Math.max(0, cur.shake - dt);
    if ((k.has(' ') || k.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.16;
      const offs = cur.power === 1 ? [0] : cur.power === 2 ? [-11, 11] : [-17, 0, 17];
      for (const o of offs) cur.bullets.push({ x: cur.x + o, y: cur.y - 22, vx: o * 2.2, vy: -560, r: 4, hp: 1, kind: 'b', t: 0 });
      sfx.click();
    }
    cur.spawnCd -= dt;
    if (!cur.boss && cur.spawnCd <= 0 && cur.foes.length < 9) { spawn(cur); cur.spawnCd = Math.max(0.35, 0.95 - cur.wave * 0.05); }
    for (const st of cur.stars) { st.y += st.v * dt; if (st.y > H) { st.y = 0; st.x = Math.random() * W; } }
    cur.bullets = cur.bullets.filter((b) => b.y > -20);
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    const targets = cur.boss ? [...cur.foes, cur.boss] : cur.foes;
    for (const b of cur.bullets) {
      for (const f of targets) {
        if (f.hp > 0 && Math.hypot(b.x - f.x, b.y - f.y) < f.r + 6) {
          b.y = -99; f.hp--;
          if (f.hp <= 0) {
            if (f.kind === 'boss') {
              cur.score += 2000; cur.boss = null; cur.kills = 0; cur.wave++;
              cur.msg = `🎆 Mothership destroyed! +2000. Wave ${cur.wave} begins!`;
              sfx.win();
            } else killFoe(cur, f);
          }
          break;
        }
      }
    }
    cur.foes = cur.foes.filter((f) => f.hp > 0 && f.y < H + 50 && f.x > -70 && f.x < W + 70);
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'drone') f.x += Math.sin(f.t * 3.2) * 130 * dt;
      if (f.kind === 'ufo' && Math.random() < dt * 0.5) cur.foes.push({ x: f.x, y: f.y + 16, vx: (cur.x - f.x) * 0.55, vy: 210, r: 6, hp: 99, kind: 'ebullet', t: 0 });
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (Math.hypot(f.x - cur.x, f.y - cur.y) < f.r + 17) { if (f.kind !== 'ebullet') f.hp = 0; hurt(cur); }
    }
    if (cur.boss) {
      const b = cur.boss; b.t += dt;
      b.x += b.vx * dt;
      if (b.x < 90 || b.x > W - 90) b.vx *= -1;
      b.y = 80 + Math.sin(b.t * 1.4) * 22;
      if (Math.random() < dt * 2.2) cur.foes.push({ x: b.x + (Math.random() - 0.5) * 70, y: b.y + 40, vx: (cur.x - b.x) * 0.5, vy: 230, r: 6, hp: 99, kind: 'ebullet', t: 0 });
      if (Math.hypot(b.x - cur.x, b.y - cur.y) < b.r + 17) hurt(cur);
    }
    cur.pods = cur.pods.filter((p) => p.y < H + 30);
    for (const p of cur.pods) {
      p.y += p.vy * dt;
      if (Math.hypot(p.x - cur.x, p.y - cur.y) < 34) {
        p.y = H + 99;
        if (p.kind === 'power') { cur.power = Math.min(3, cur.power + 1); cur.msg = `⚡ Cannon upgraded to level ${cur.power}!`; }
        else { cur.lives = Math.min(5, cur.lives + 1); cur.msg = '❤️ Extra ship!'; }
        cur.score += 100; sfx.score();
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    ctx.save();
    if (cur.shake > 0) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b0620'); bg.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = bg; ctx.fillRect(-12, -12, W + 24, H + 24);
    ctx.fillStyle = '#fff';
    for (const st of cur.stars) ctx.fillRect(st.x, st.y, 2, 2);
    ctx.textAlign = 'center';
    for (const p of cur.pods) { ctx.font = '24px serif'; ctx.fillText(p.kind === 'power' ? '⚡' : '❤️', p.x, p.y + 8); }
    for (const f of cur.foes) {
      ctx.font = `${f.r * 2}px serif`;
      ctx.fillText(f.kind === 'rock' ? '☄️' : f.kind === 'ufo' ? '🛸' : f.kind === 'drone' ? '👾' : '🔴', f.x, f.y + f.r * 0.72);
    }
    if (cur.boss) {
      ctx.font = '110px serif'; ctx.fillText('🛸', cur.boss.x, cur.boss.y + 38);
      ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(cur.boss.x - 80, cur.boss.y - 72, 160, 12);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(cur.boss.x - 80, cur.boss.y - 72, 160 * Math.max(0, cur.boss.hp) / (40 + cur.wave * 4), 12);
    }
    ctx.fillStyle = '#fde68a';
    for (const b of cur.bullets) ctx.fillRect(b.x - 2, b.y - 9, 4, 13);
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 10) % 2)) {
      ctx.font = '46px serif'; ctx.fillText('🚀', cur.x, cur.y + 16);
    }
    ctx.textAlign = 'left'; ctx.font = 'bold 15px system-ui'; ctx.fillStyle = '#e0e7ff';
    ctx.fillText(`Wave ${cur.wave} · ${cur.boss ? 'BOSS!' : `Targets ${cur.kills}/${cur.quota}`} · Cannon Lv${cur.power}`, 14, 24);
    ctx.restore();
  };
  useEffect(() => { draw(); });
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); sRef.current.keys.add(key); },
    onPointerUp: () => sRef.current.keys.delete(key),
    onPointerLeave: () => sRef.current.keys.delete(key),
  });
  return (
    <div data-testid="astro-blaster-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-wave={s.wave} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['Best', best], ['Wave', s.wave], ['Ships', '🚀'.repeat(Math.max(0, s.lives)) || '0']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Astro Blaster starfield"
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); sRef.current.x = (e.clientX - r.left) / r.width * W; sRef.current.y = Math.max(H * 0.35, (e.clientY - r.top) / r.height * H); }}
        onPointerDown={() => sRef.current.keys.add(' ')} onPointerUp={() => sRef.current.keys.delete(' ')} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move left" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move up" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Fire" {...hold(' ')}>🔥 Fire</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move down" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move right" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag to fly · hold Space to fire · big rocks split · mothership every 5th wave.</p>
    </div>
  );
}
