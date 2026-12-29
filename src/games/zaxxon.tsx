import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Zaxxon-style isometric shooter: fly over the fortress, manage your
// altitude to clear walls and slip through gates, bomb fuel tanks and
// turrets, and face the robot boss at the end of each sector.
interface Ent { kind: 'tank' | 'turret' | 'wall' | 'gate' | 'fuel' | 'plane'; x: number; y: number; hp: number; }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; alt: number;
  score: number; lives: number; fuel: number; sector: number; dist: number;
  ents: Ent[]; shots: { x: number; y: number; alt: number }[]; spawnT: number; fireT: number;
  boss: number; bossHp: number; msg: string;
}
const fresh = (): S => ({ phase: 'ready', x: 150, y: 300, alt: 55, score: 0, lives: 3, fuel: 100,
  sector: 1, dist: 0, ents: [], shots: [], spawnT: 0, fireT: 0, boss: 0, bossHp: 0,
  msg: 'Fly the fortress! Altitude is life — clear walls, thread gates, bomb fuel tanks.' });
export default function Zaxxon() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('zaxxon');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const die = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; cur.msg = why; submit(cur.score); sfx.over(); }
    else { cur.alt = 55; cur.y = 300; cur.fuel = Math.max(cur.fuel, 45); cur.msg = `${why} ${cur.lives} ships left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    const speed = 150 + cur.sector * 14;
    cur.dist += dt * speed / 42;
    cur.fuel -= dt * 2.1;
    if (k.has('arrowup') || k.has('w')) cur.alt = Math.min(100, cur.alt + dt * 62);
    if (k.has('arrowdown') || k.has('s')) cur.alt = Math.max(6, cur.alt - dt * 62);
    if (k.has('arrowleft') || k.has('a')) cur.y = Math.max(120, cur.y - dt * 190);
    if (k.has('arrowright') || k.has('d')) cur.y = Math.min(430, cur.y + dt * 190);
    cur.fireT -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireT <= 0) {
      cur.shots.push({ x: cur.x + 26, y: cur.y, alt: cur.alt }); cur.fireT = 0.17; sfx.click();
    }
    if (cur.fuel <= 0) { cur.fuel = 40; die(cur, '⛽ Out of fuel!'); }
    // boss every 100 distance
    if (cur.dist >= 100 && !cur.boss) { cur.boss = 1; cur.bossHp = 26 + cur.sector * 8; cur.msg = '🤖 ZAXXON ROBOT! Shoot its core — stay at mid altitude!'; }
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = Math.max(0.55, 1.15 - cur.sector * 0.07);
      const roll = Math.random();
      const kind: Ent['kind'] = roll < 0.3 ? 'tank' : roll < 0.5 ? 'turret' : roll < 0.66 ? 'wall' : roll < 0.8 ? 'gate' : roll < 0.92 ? 'fuel' : 'plane';
      cur.ents.push({ kind, x: 820, y: 130 + Math.random() * 290, hp: kind === 'turret' ? 2 : 1 });
    }
    cur.ents.forEach((e) => { e.x -= dt * speed; });
    cur.shots.forEach((sh) => { sh.x += dt * 520; });
    // shots vs ents / boss
    cur.shots = cur.shots.filter((sh) => {
      if (sh.x > 760) return false;
      if (cur.boss && sh.x > 610 && Math.abs(sh.y - 275) < 85 && sh.alt > 30 && sh.alt < 78) {
        cur.bossHp--; cur.score += 50; sfx.hit();
        if (cur.bossHp <= 0) {
          cur.boss = 0; cur.sector++; cur.dist = 0; cur.fuel = 100; cur.score += 2000;
          cur.msg = `💥 Robot destroyed! Sector ${cur.sector} — faster and meaner!`; sfx.win();
        }
        return false;
      }
      const hit = cur.ents.find((e) => Math.abs(e.x - sh.x) < 26 && Math.abs(e.y - sh.y) < 30 && (e.kind === 'plane' ? Math.abs(sh.alt - 60) < 26 : sh.alt < 46));
      if (hit) {
        hit.hp--;
        if (hit.hp <= 0) {
          cur.score += hit.kind === 'fuel' ? 150 : hit.kind === 'turret' ? 200 : 100;
          if (hit.kind === 'fuel') cur.fuel = Math.min(100, cur.fuel + 26);
          cur.ents = cur.ents.filter((e) => e !== hit); sfx.score();
        }
        return false;
      }
      return true;
    });
    // collisions with player plane at x=150
    for (const e of [...cur.ents]) {
      if (Math.abs(e.x - cur.x) < 24 && Math.abs(e.y - cur.y) < 34) {
        const crash =
          (e.kind === 'wall' && cur.alt < 58) ||
          (e.kind === 'gate' && (cur.alt < 34 || cur.alt > 76)) ||
          ((e.kind === 'tank' || e.kind === 'turret' || e.kind === 'fuel') && cur.alt < 20) ||
          (e.kind === 'plane' && Math.abs(cur.alt - 60) < 22);
        if (crash) { cur.ents = cur.ents.filter((x) => x !== e); die(cur, e.kind === 'wall' ? '🧱 Crashed into a wall! Climb higher.' : e.kind === 'gate' ? '🚪 Missed the gate opening!' : '💥 Collision!'); break; }
        if (e.kind === 'gate' && !crash) { cur.score += 250; cur.ents = cur.ents.filter((x) => x !== e); cur.msg = '🚪 Clean through the gate +250!'; sfx.score(); }
      }
    }
    cur.ents = cur.ents.filter((e) => e.x > 40);
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current; const W = 720, H = 480;
    g.fillStyle = '#0b1226'; g.fillRect(0, 0, W, H);
    // isometric fortress floor
    for (let row = 0; row < 9; row++) for (let col = 0; col < 12; col++) {
      const x = col * 64 - ((cur.dist * 42) % 64), y = 96 + row * 44;
      g.fillStyle = (row + col) % 2 ? '#1e3a5f' : '#274b73';
      g.beginPath(); g.moveTo(x, y + 22); g.lineTo(x + 32, y); g.lineTo(x + 64, y + 22); g.lineTo(x + 32, y + 44); g.closePath(); g.fill();
      g.strokeStyle = '#38bdf8'; g.globalAlpha = 0.25; g.stroke(); g.globalAlpha = 1;
    }
    const iso = (x: number, y: number, alt: number) => [x, y - alt * 1.15] as const;
    // entities sorted far to near
    [...cur.ents].sort((a, b) => a.y - b.y).forEach((e) => {
      const [x, gy] = iso(e.x, e.y, 0);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x, gy, 26, 9, 0, 0, 7); g.fill();
      g.textAlign = 'center';
      if (e.kind === 'wall') {
        g.fillStyle = '#b45309'; g.fillRect(x - 12, gy - 66, 24, 66);
        g.fillStyle = '#f59e0b'; for (let i = 0; i < 4; i++) g.fillRect(x - 12, gy - 66 + i * 17, 24, 3);
        g.font = '11px sans-serif'; g.fillStyle = '#fff'; g.fillText('WALL', x, gy - 72);
      } else if (e.kind === 'gate') {
        g.strokeStyle = '#22c55e'; g.lineWidth = 6;
        g.strokeRect(x - 8, gy - 92, 16, 92);
        g.fillStyle = 'rgba(34,197,94,.18)'; g.fillRect(x - 8, gy - 92, 16, 92);
        g.font = '11px sans-serif'; g.fillStyle = '#bbf7d0'; g.fillText('GATE', x, gy - 98);
      } else {
        const emoji = e.kind === 'tank' ? '🛡️' : e.kind === 'turret' ? '🗼' : e.kind === 'fuel' ? '⛽' : '🛩️';
        const [, ey] = iso(e.x, e.y, e.kind === 'plane' ? 60 : 12);
        g.font = '34px serif'; g.fillText(emoji, x, ey);
      }
    });
    if (cur.boss) {
      const [bx, by] = iso(640, 275, 52);
      g.font = '110px serif'; g.textAlign = 'center'; g.fillText('🤖', bx, by);
      g.fillStyle = '#450a0a'; g.fillRect(bx - 70, by - 118, 140, 12);
      g.fillStyle = '#ef4444'; g.fillRect(bx - 70, by - 118, 140 * Math.max(0, cur.bossHp) / (26 + cur.sector * 8), 12);
    }
    cur.shots.forEach((sh) => { const [x, y] = iso(sh.x, sh.y, sh.alt); g.fillStyle = '#fde047'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); });
    // player + shadow + altitude line
    const [px, py] = iso(cur.x, cur.y, cur.alt);
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(cur.x, cur.y, 24, 8, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([4, 5]);
    g.beginPath(); g.moveTo(px, py + 10); g.lineTo(cur.x, cur.y); g.stroke(); g.setLineDash([]);
    g.font = '40px serif'; g.textAlign = 'center'; g.fillText('✈️', px, py);
    // altimeter + fuel
    g.fillStyle = 'rgba(2,6,23,.75)'; g.fillRect(12, 12, 190, 58);
    g.fillStyle = '#e2e8f0'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left';
    g.fillText(`ALT ${Math.round(cur.alt)}`, 20, 30);
    g.fillStyle = '#334155'; g.fillRect(78, 20, 112, 10);
    g.fillStyle = '#38bdf8'; g.fillRect(78, 20, 112 * cur.alt / 100, 10);
    g.fillStyle = '#e2e8f0'; g.fillText('FUEL', 20, 54);
    g.fillStyle = '#334155'; g.fillRect(78, 44, 112, 10);
    g.fillStyle = cur.fuel < 25 ? '#ef4444' : '#22c55e'; g.fillRect(78, 44, 112 * Math.max(0, cur.fuel) / 100, 10);
  };
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="zaxxon-board" data-phase={s.phase} data-score={s.score} data-dist={Math.round(s.dist)} data-alt={Math.round(s.alt)} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['Sector', s.sector], ['Distance', `${Math.min(100, Math.round(s.dist))}%`], ['Lives', '✈️'.repeat(Math.max(0, s.lives)) || '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Fly again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {s.phase === 'over' ? `💥 Mission over — score ${s.score}, sector ${s.sector}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={480} className="w-full rounded-2xl shadow" aria-label="Zaxxon game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲ Climb</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🔥 Fire</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼ Dive</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">▲▼ altitude · ◀▶ lane · Space fire. Walls need altitude 58+, gates 34–76, ground targets need low shots.</p>
    </div>
  );
}
