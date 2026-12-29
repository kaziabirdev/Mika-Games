import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Paperboy: ride the street, throw newspapers into subscribers'
// mailboxes (bonus: doorstep), never break a non-subscriber window,
// dodge cars, dogs and hydrants. Papers are limited — grab bundles!
const W = 720, H = 460;
interface House { y: number; sub: boolean; done: boolean; broken: boolean }
interface Ob { x: number; y: number; vx: number; kind: string }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; speed: number; scroll: number;
  houses: House[]; obs: Ob[]; papersFly: { x: number; y: number; vx: number }[];
  score: number; lives: number; papers: number; delivered: number; broken: number; day: number;
  msg: string; invuln: number; spawnT: number; dist: number; goal: number;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function fresh(day = 1, score = 0, lives = 3): S {
  const houses: House[] = [];
  for (let i = 0; i < 14; i++) houses.push({ y: -i * 150 - 60, sub: Math.random() < 0.65, done: false, broken: false });
  return {
    phase: 'play', x: 300, speed: 150, scroll: 0, houses, obs: [], papersFly: [],
    score, lives, papers: 12, delivered: 0, broken: 0, day, invuln: 1.5, spawnT: 1, dist: 0, goal: 2200 + day * 300,
    msg: `Day ${day}: deliver to 🏠 subscribers' 📬 mailboxes. Non-subscribers (grey) — leave them alone!`,
  };
}
export default function Paperboy() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef<Set<string>>(new Set());
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('paperboy');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  const throwPaper = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    if (cur.papers <= 0) { cur.msg = '🗞️ Out of papers! Ride over a bundle to restock.'; sync(); return; }
    cur.papers--;
    cur.papersFly.push({ x: cur.x - 10, y: H - 120, vx: -330 });
    sfx.click(); sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      if (e.key === ' ' && !e.repeat) { if (sRef.current.phase === 'play') throwPaper(); else start(); }
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    const ax = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    cur.x = Math.max(190, Math.min(560, cur.x + ax * 300 * dt));
    const target = k.has('arrowup') || k.has('w') ? 265 : k.has('arrowdown') || k.has('s') ? 95 : 165;
    cur.speed += (target - cur.speed) * Math.min(1, dt * 3);
    const dy = cur.speed * dt;
    cur.scroll += dy; cur.dist += dy; cur.invuln = Math.max(0, cur.invuln - dt);
    cur.houses.forEach((h) => { h.y += dy; });
    cur.houses = cur.houses.filter((h) => h.y < H + 90);
    while (cur.houses.length < 6) {
      const topY = Math.min(...cur.houses.map((h) => h.y), -60);
      cur.houses.push({ y: topY - 150, sub: Math.random() < 0.65, done: false, broken: false });
    }
    cur.spawnT -= dt;
    if (cur.spawnT <= 0) {
      cur.spawnT = rnd(0.9, 1.7) / (1 + cur.day * 0.08);
      const kinds = ['car', 'dog', 'hydrant', 'bundle', 'car', 'dog'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      cur.obs.push({ x: kind === 'car' ? rnd(430, 540) : rnd(210, 520), y: -50, vx: kind === 'dog' ? rnd(-40, 40) : 0, kind });
    }
    cur.obs.forEach((o) => { o.y += dy * (o.kind === 'car' ? 1.55 : 1); o.x += o.vx * dt; });
    cur.obs = cur.obs.filter((o) => o.y < H + 60);
    // flying papers hit houses
    cur.papersFly.forEach((p) => { p.x += p.vx * dt; p.y += dy * 0.55; });
    for (const p of cur.papersFly) {
      if (p.x < 175) {
        p.vx = 0;
        const house = cur.houses.reduce<House | null>((bestH, h) => (!bestH || Math.abs(h.y - p.y) < Math.abs(bestH.y - p.y) ? h : bestH), null);
        if (house && Math.abs(house.y - p.y) < 62 && !house.done && !house.broken) {
          if (house.sub) {
            house.done = true; cur.delivered++;
            const mailbox = Math.abs(house.y - p.y) < 30;
            cur.score += mailbox ? 250 : 100; sfx.score();
            cur.msg = mailbox ? '📬 Perfect mailbox delivery! +250' : '🗞️ Delivered to the yard. +100';
          } else {
            house.broken = true; cur.broken++; cur.score = Math.max(0, cur.score - 150); sfx.hit();
            cur.msg = '💥 You broke a non-subscriber window! −150';
          }
        }
        p.x = -999;
      }
    }
    cur.papersFly = cur.papersFly.filter((p) => p.x > -100);
    // collisions
    const bikeY = H - 120;
    for (const o of cur.obs) {
      if (Math.abs(o.y - bikeY) < 34 && Math.abs(o.x - cur.x) < 36) {
        if (o.kind === 'bundle') { o.y = H + 999; cur.papers += 10; cur.score += 50; sfx.score(); cur.msg = '📦 Paper bundle! +10 papers.'; }
        else if (cur.invuln <= 0) {
          o.y = H + 999; cur.lives--; cur.invuln = 2; sfx.hit();
          cur.msg = cur.lives > 0 ? `💥 Crash with the ${o.kind}! ${cur.lives} lives left.` : '💀 Route over — too many crashes.';
          if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); }
        }
      }
    }
    if (cur.dist >= cur.goal && cur.phase === 'play') {
      const bonus = cur.delivered * 100 + cur.papers * 10;
      cur.score += bonus;
      const nd = cur.day + 1;
      sRef.current = fresh(nd, cur.score, Math.min(5, cur.lives + (cur.broken === 0 ? 1 : 0)));
      sRef.current.msg = `🎉 Day ${cur.day} complete! Delivered ${cur.delivered}, bonus +${bonus}.${cur.broken === 0 ? ' Perfect route — bonus life!' : ''} Day ${nd} is busier!`;
      sfx.win();
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#7dd3fc'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#86efac'; g.fillRect(0, 0, 185, H); // lawns
    g.fillStyle = '#d6d3d1'; g.fillRect(185, 0, 55, H); // sidewalk
    g.fillStyle = '#57534e'; g.fillRect(240, 0, 360, H); // road
    g.fillStyle = '#facc15';
    for (let y = -60; y < H; y += 70) g.fillRect(415, y + (cur.scroll % 70), 8, 38);
    g.fillStyle = '#86efac'; g.fillRect(600, 0, 120, H);
    g.textAlign = 'center';
    for (const h of cur.houses) {
      g.font = '74px serif';
      g.globalAlpha = h.sub ? 1 : 0.45;
      g.fillText('🏠', 92, h.y + 26);
      g.globalAlpha = 1;
      g.font = '30px serif';
      g.fillText(h.broken ? '💥' : h.done ? '✅' : h.sub ? '📬' : '🚫', 168, h.y + 10);
      g.fillStyle = h.sub ? '#166534' : '#57534e'; g.font = 'bold 12px sans-serif';
      g.fillText(h.sub ? 'SUBSCRIBER' : 'no paper', 92, h.y + 52);
    }
    for (const o of cur.obs) {
      g.font = o.kind === 'car' ? '58px serif' : '40px serif';
      g.fillText(o.kind === 'car' ? '🚗' : o.kind === 'dog' ? '🐕' : o.kind === 'hydrant' ? '🧯' : '📦', o.x, o.y + 18);
    }
    for (const p of cur.papersFly) { g.font = '26px serif'; g.fillText('🗞️', p.x, p.y); }
    if (cur.invuln <= 0 || Math.floor(cur.invuln * 8) % 2 === 0) {
      g.font = '58px serif'; g.fillText('🚴', cur.x, H - 92);
    }
    // progress
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(250, 12, 340, 14);
    g.fillStyle = '#22c55e'; g.fillRect(252, 14, 336 * Math.min(1, cur.dist / cur.goal), 10);
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText(`DAY ${cur.day} ROUTE`, 420, 42);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const touch = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="paperboy-board" data-phase={s.phase} data-score={s.score} data-delivered={s.delivered} data-papers={s.papers} data-day={s.day} data-dist={Math.floor(s.dist)}>
      <Hud items={[['Score', s.score], ['Lives', s.lives], ['🗞️ Papers', s.papers], ['Delivered', s.delivered], ['Day', s.day], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Paperboy game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Start route</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Ride again</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {[['arrowleft', '◀'], ['arrowup', '▲ faster'], ['arrowdown', '▼ slower'], ['arrowright', '▶']].map(([key, label]) => (
          <button key={key} type="button" className="btn-secondary !px-5 !py-3" aria-label={label}
            onPointerDown={() => touch(key, true)} onPointerUp={() => touch(key, false)} onPointerLeave={() => touch(key, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary !px-7 !py-3" onClick={throwPaper}>🗞️ Throw paper</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ steer · ▲ ▼ speed · Space throws left. Mailbox +250, yard +100, broken window −150. Grab 📦 bundles!</p>
    </div>
  );
}
