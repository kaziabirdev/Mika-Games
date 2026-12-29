import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Bosconian: free-roaming space shooter in a wrapping sector. Your
// ship fires forwards AND backwards. Destroy every enemy base —
// shoot all six pods or fly in and blast the core — while fighters,
// mines and spy ships hunt you. Radar (top right) shows everything.
const W = 720, H = 460, WORLD = 1600;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number }
interface Base { x: number; y: number; pods: boolean[]; core: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; dir: number; keys: Set<string>;
  bullets: Ent[]; foes: Ent[]; bases: Base[]; score: number; kills: number; lives: number; level: number;
  fireCd: number; spawnCd: number; invuln: number; msg: string; condition: string;
}
const wrap = (v: number) => ((v % WORLD) + WORLD) % WORLD;
const delta = (a: number, b: number) => { let d = a - b; if (d > WORLD / 2) d -= WORLD; if (d < -WORLD / 2) d += WORLD; return d; };
function makeBases(level: number): Base[] {
  return Array.from({ length: 3 + Math.min(3, level - 1) }, (_, i) => ({
    x: 250 + (i % 3) * 550 + Math.random() * 160, y: 250 + Math.floor(i / 3) * 700 + Math.random() * 200,
    pods: [true, true, true, true, true, true], core: 3,
  }));
}
const fresh = (level = 1, score = 0, lives = 3): S => ({
  phase: 'play', x: WORLD / 2, y: WORLD / 2, dir: -Math.PI / 2, keys: new Set(),
  bullets: [], foes: [], bases: makeBases(level), score, kills: 0, lives, level,
  fireCd: 0, spawnCd: 1, invuln: 2, condition: 'GREEN',
  msg: `Sector ${level} — destroy ${3 + Math.min(3, level - 1)} bases! Pods +200, core +1500. Watch the radar!`,
});
export default function Bosconian() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('bosconian');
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

  const die = (cur: S) => {
    cur.lives--; sfx.over();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💥 Ship lost. Final score ${cur.score}.`; }
    else { cur.x = WORLD / 2; cur.y = WORLD / 2; cur.invuln = 3; cur.foes = []; cur.msg = `💥 Hit! ${cur.lives} ships left.`; }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = cur.keys;
    let mx = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    let my = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
    if (mx || my) cur.dir = Math.atan2(my, mx);
    const speed = 265;
    cur.x = wrap(cur.x + Math.cos(cur.dir) * speed * dt);
    cur.y = wrap(cur.y + Math.sin(cur.dir) * speed * dt);
    cur.fireCd -= dt; cur.invuln -= dt; cur.spawnCd -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.16; sfx.click();
      for (const sign of [1, -1]) cur.bullets.push({ x: cur.x, y: cur.y, vx: Math.cos(cur.dir) * 560 * sign, vy: Math.sin(cur.dir) * 560 * sign, hp: 1, kind: 'b', t: 0.85 });
    }
    // spawns: fighters chase, mines drift, spy crosses
    if (cur.spawnCd <= 0 && cur.foes.length < 6 + cur.level) {
      cur.spawnCd = Math.max(0.7, 1.8 - cur.level * 0.15);
      const ang = Math.random() * Math.PI * 2;
      const kind = Math.random() < 0.55 ? 'fighter' : Math.random() < 0.7 ? 'mine' : 'spy';
      cur.foes.push({ x: wrap(cur.x + Math.cos(ang) * 620), y: wrap(cur.y + Math.sin(ang) * 620), vx: 0, vy: 0, hp: kind === 'spy' ? 2 : 1, kind, t: 0 });
    }
    cur.condition = cur.foes.some((f) => Math.hypot(delta(f.x, cur.x), delta(f.y, cur.y)) < 260) ? 'RED' : cur.foes.length ? 'YELLOW' : 'GREEN';
    for (const f of cur.foes) {
      f.t += dt;
      const dx = delta(cur.x, f.x), dy = delta(cur.y, f.y), d = Math.hypot(dx, dy) || 1;
      if (f.kind === 'fighter') { const sp = 118 + cur.level * 9; f.x = wrap(f.x + (dx / d) * sp * dt); f.y = wrap(f.y + (dy / d) * sp * dt); }
      else if (f.kind === 'spy') { f.x = wrap(f.x + 150 * dt); f.y = wrap(f.y + Math.sin(f.t * 2) * 60 * dt); }
      else { f.x = wrap(f.x + Math.sin(f.t) * 22 * dt); }
      if (d < 30 && cur.invuln <= 0) { die(cur); break; }
    }
    // bullets
    for (const b of cur.bullets) { b.x = wrap(b.x + b.vx * dt); b.y = wrap(b.y + b.vy * dt); b.t -= dt; }
    cur.bullets = cur.bullets.filter((b) => b.t > 0);
    const deadB = new Set<Ent>();
    for (const b of cur.bullets) {
      for (const f of cur.foes) {
        if (Math.hypot(delta(b.x, f.x), delta(b.y, f.y)) < 24) {
          deadB.add(b); f.hp--;
          if (f.hp <= 0) { cur.kills++; const pts = f.kind === 'spy' ? 500 : f.kind === 'mine' ? 100 : 200; cur.score += pts; sfx.eat(); cur.msg = `${f.kind === 'spy' ? '🕵️ Spy ship' : f.kind === 'mine' ? '💣 Mine' : '🛸 Fighter'} +${pts}!`; }
          break;
        }
      }
      if (deadB.has(b)) continue;
      for (const base of cur.bases) {
        let hit = false;
        base.pods.forEach((alive, i) => {
          if (!alive || hit) return;
          const px = base.x + Math.cos((i / 6) * Math.PI * 2) * 52, py = base.y + Math.sin((i / 6) * Math.PI * 2) * 52;
          if (Math.hypot(delta(b.x, px), delta(b.y, py)) < 26) { base.pods[i] = false; hit = true; cur.score += 200; sfx.score(); cur.msg = `💥 Pod destroyed +200 (${base.pods.filter(Boolean).length} left on this base).`; }
        });
        if (!hit && Math.hypot(delta(b.x, base.x), delta(b.y, base.y)) < 30) {
          hit = true; base.core--; sfx.hit();
          cur.msg = base.core > 0 ? `🎯 Core hit! ${base.core} more…` : '🏰 BASE DESTROYED +1500!';
          if (base.core <= 0) cur.score += 1500;
        }
        if (hit) { deadB.add(b); break; }
      }
    }
    cur.bullets = cur.bullets.filter((b) => !deadB.has(b));
    cur.foes = cur.foes.filter((f) => f.hp > 0);
    cur.bases = cur.bases.filter((base) => base.core > 0 && base.pods.some(Boolean));
    if (!cur.bases.length && cur.phase === 'play') {
      cur.score += 1000; sfx.win();
      const next = fresh(cur.level + 1, cur.score, cur.lives);
      next.kills = cur.kills;
      sRef.current = next;
      cur.msg = next.msg;
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#050510'; g.fillRect(0, 0, W, H);
    // stars (world-anchored grid)
    g.fillStyle = '#8899bb';
    for (let i = 0; i < 90; i++) {
      const sx = ((i * 173) % WORLD), sy = ((i * 311) % WORLD);
      const dx = delta(sx, cur.x), dy = delta(sy, cur.y);
      if (Math.abs(dx) < W / 2 && Math.abs(dy) < H / 2) g.fillRect(W / 2 + dx, H / 2 + dy, 2, 2);
    }
    const toScreen = (x: number, y: number): [number, number] => [W / 2 + delta(x, cur.x), H / 2 + delta(y, cur.y)];
    for (const base of cur.bases) {
      const [bx, by] = toScreen(base.x, base.y);
      if (bx < -120 || bx > W + 120 || by < -120 || by > H + 120) continue;
      g.strokeStyle = '#446'; g.beginPath(); g.arc(bx, by, 52, 0, Math.PI * 2); g.stroke();
      base.pods.forEach((alive, i) => {
        if (!alive) return;
        const px = bx + Math.cos((i / 6) * Math.PI * 2) * 52, py = by + Math.sin((i / 6) * Math.PI * 2) * 52;
        g.fillStyle = '#e879f9'; g.beginPath(); g.arc(px, py, 15, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#701a75'; g.beginPath(); g.arc(px, py, 7, 0, Math.PI * 2); g.fill();
      });
      g.fillStyle = '#facc15'; g.beginPath(); g.arc(bx, by, 20, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#713f12'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText(String(base.core), bx, by + 5);
    }
    g.font = '26px serif'; g.textAlign = 'center';
    for (const f of cur.foes) {
      const [fx, fy] = toScreen(f.x, f.y);
      if (fx < -40 || fx > W + 40 || fy < -40 || fy > H + 40) continue;
      g.fillText(f.kind === 'mine' ? '💣' : f.kind === 'spy' ? '🕵️' : '🛸', fx, fy + 9);
    }
    g.fillStyle = '#fde68a';
    for (const b of cur.bullets) { const [bx, by] = toScreen(b.x, b.y); g.beginPath(); g.arc(bx, by, 3.5, 0, Math.PI * 2); g.fill(); }
    // ship
    if (cur.invuln <= 0 || Math.floor(performance.now() / 140) % 2 === 0) {
      g.save(); g.translate(W / 2, H / 2); g.rotate(cur.dir);
      g.fillStyle = '#38bdf8'; g.beginPath(); g.moveTo(20, 0); g.lineTo(-14, 12); g.lineTo(-8, 0); g.lineTo(-14, -12); g.closePath(); g.fill();
      g.fillStyle = '#e0f2fe'; g.beginPath(); g.arc(4, 0, 5, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // radar
    const rx = W - 118, ry = 10, rs = 108;
    g.fillStyle = 'rgba(2,20,10,0.85)'; g.fillRect(rx, ry, rs, rs);
    g.strokeStyle = '#22c55e'; g.strokeRect(rx, ry, rs, rs);
    const dot = (x: number, y: number, color: string, r = 2.5) => { g.fillStyle = color; g.beginPath(); g.arc(rx + (x / WORLD) * rs, ry + (y / WORLD) * rs, r, 0, Math.PI * 2); g.fill(); };
    cur.bases.forEach((b) => dot(b.x, b.y, '#e879f9', 4));
    cur.foes.forEach((f) => dot(f.x, f.y, '#f87171'));
    dot(cur.x, cur.y, '#ffffff', 3);
    g.fillStyle = cur.condition === 'RED' ? '#ef4444' : cur.condition === 'YELLOW' ? '#eab308' : '#22c55e';
    g.font = 'bold 13px sans-serif'; g.textAlign = 'left';
    g.fillText(`CONDITION ${cur.condition}`, 12, 24);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const touch = (dirKey: string, down: boolean) => { if (down) sRef.current.keys.add(dirKey); else sRef.current.keys.delete(dirKey); };
  return (
    <div data-testid="bosconian-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-bases={s.bases.length} data-level={s.level}>
      <Hud items={[['Score', s.score], ['Sector', s.level], ['Bases', s.bases.length], ['Ships', '🚀'.repeat(Math.max(0, s.lives))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Bosconian game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Launch (Space)</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {[['arrowleft', '◀'], ['arrowup', '▲'], ['arrowdown', '▼'], ['arrowright', '▶']].map(([key, label]) => (
          <button key={key} type="button" aria-label={`Fly ${label}`} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => touch(key, true)} onPointerUp={() => touch(key, false)} onPointerLeave={() => touch(key, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary !px-6 !py-3" onPointerDown={() => touch(' ', true)} onPointerUp={() => touch(' ', false)} onPointerLeave={() => touch(' ', false)}>🔥 Fire</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD steer in 8 directions — your ship always flies forwards and shoots both ways. Pink dots on radar are bases.</p>
    </div>
  );
}
