import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Bubbles (Williams-style): you are a bubble in a kitchen sink. Clean
// crumbs and ants to grow; a big enough bubble can wash down the drain
// to the next sink. Avoid the broom (sweeps you to a drain), the spider
// and the razor blades. Clean the quota, then reach the open drain!
const W = 720, H = 460;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; vx: number; vy: number;
  size: number; score: number; lives: number; level: number; cleaned: number; quota: number;
  ents: Ent[]; keys: Set<string>; touch: { x: number; y: number }; invuln: number; time: number; msg: string;
}
const fresh = (): S => ({
  phase: 'ready', x: W / 2, y: H / 2, vx: 0, vy: 0, size: 13, score: 0, lives: 3, level: 1,
  cleaned: 0, quota: 12, ents: [], keys: new Set(), touch: { x: 0, y: 0 }, invuln: 0, time: 0,
  msg: 'Clean crumbs 🍞 and ants 🐜 to grow, then wash down the drain!',
});
function spawnLevel(s: S) {
  s.ents = [];
  for (let i = 0; i < 14; i++) s.ents.push({ x: 50 + Math.random() * (W - 100), y: 50 + Math.random() * (H - 100), vx: 0, vy: 0, kind: i < 9 ? 'crumb' : 'ant', t: Math.random() * 9 });
  s.ents.push({ x: 80, y: 80, vx: 60, vy: 40, kind: 'broom', t: 0 });
  s.ents.push({ x: W - 80, y: 80, vx: -45, vy: 55, kind: 'spider', t: 0 });
  if (s.level >= 2) s.ents.push({ x: W / 2, y: 70, vx: 80, vy: 30, kind: 'razor', t: 0 });
  s.cleaned = 0; s.quota = 10 + s.level * 2; s.size = 13; s.x = W / 2; s.y = H / 2; s.vx = 0; s.vy = 0; s.invuln = 1.5;
}
export default function Bubbles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('bubbles');
  const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; spawnLevel(cur); ref.current = cur; sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && ref.current.phase !== 'play' && ref.current.phase !== 'paused') start();
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current; cur.time += dt;
    if (cur.invuln > 0) cur.invuln -= dt;
    const k = cur.keys;
    const ax = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch.x;
    const ay = ((k.has('arrowdown') || k.has('s')) ? 1 : 0) - ((k.has('arrowup') || k.has('w')) ? 1 : 0) + cur.touch.y;
    cur.vx += ax * 680 * dt; cur.vy += ay * 680 * dt;
    cur.vx *= Math.pow(0.12, dt); cur.vy *= Math.pow(0.12, dt);
    cur.x += cur.vx * dt; cur.y += cur.vy * dt;
    cur.x = Math.max(28, Math.min(W - 28, cur.x)); cur.y = Math.max(28, Math.min(H - 28, cur.y));
    const drainOpen = cur.cleaned >= cur.quota;
    // drain pull when close & open
    const dx = W / 2 - cur.x, dy = H / 2 - cur.y, dd = Math.hypot(dx, dy);
    if (drainOpen && dd < 46) {
      cur.score += 500 + cur.level * 250; cur.level++; sfx.win();
      cur.msg = `🌀 Down the drain! Sink ${cur.level} — clean ${10 + cur.level * 2}!`;
      spawnLevel(cur); draw(); sync(); return;
    }
    for (const e of cur.ents) {
      e.t += dt;
      if (e.kind === 'ant') { e.x += Math.sin(e.t * 2.1) * 26 * dt; e.y += Math.cos(e.t * 1.7) * 26 * dt; }
      if (e.kind === 'broom' || e.kind === 'spider' || e.kind === 'razor') {
        const sp = e.kind === 'broom' ? 48 + cur.level * 6 : e.kind === 'spider' ? 42 + cur.level * 5 : 80;
        const ex = cur.x - e.x, ey = cur.y - e.y, ed = Math.hypot(ex, ey) || 1;
        const chase = e.kind === 'razor' ? 0.2 : 0.5;
        e.vx += (ex / ed * sp - e.vx) * chase * dt; e.vy += (ey / ed * sp - e.vy) * chase * dt;
        e.x += e.vx * dt; e.y += e.vy * dt;
        if (e.x < 36 || e.x > W - 36) e.vx *= -1;
        if (e.y < 36 || e.y > H - 36) e.vy *= -1;
        e.x = Math.max(30, Math.min(W - 30, e.x)); e.y = Math.max(30, Math.min(H - 30, e.y));
      }
      const d = Math.hypot(e.x - cur.x, e.y - cur.y);
      if ((e.kind === 'crumb' || e.kind === 'ant') && d < cur.size + 20) {
        const wasAnt = e.kind === 'ant'; e.kind = 'gone'; cur.cleaned++; cur.size = Math.min(34, cur.size + 1.7);
        cur.score += wasAnt ? 50 : 25; sfx.eat();
        if (cur.cleaned === cur.quota) cur.msg = '🌀 Big enough! Wash down the centre drain!';
        else if (cur.cleaned % 4 === 0) cur.msg = `Cleaned ${cur.cleaned}/${cur.quota} — growing!`;
        // respawn a crumb elsewhere so quota stays reachable
        cur.ents.push({ x: 50 + Math.random() * (W - 100), y: 50 + Math.random() * (H - 100), vx: 0, vy: 0, kind: Math.random() < 0.35 ? 'ant' : 'crumb', t: 0 });
      } else if ((e.kind === 'broom' || e.kind === 'spider' || e.kind === 'razor') && d < cur.size + 20 && cur.invuln <= 0) {
        if (e.kind === 'broom' && cur.size > 24) {
          // big bubble shrugs off the broom, loses some size
          cur.size -= 7; cur.invuln = 1.2; e.vx *= -1.4; e.vy *= -1.4; sfx.hit();
          cur.msg = '🧹 The broom shrinks you — but you survive!';
        } else {
          cur.lives--; sfx.hit(); cur.invuln = 3; cur.size = 13;
          cur.x = W / 2; cur.y = H - 70; cur.vx = 0; cur.vy = 0;
          cur.msg = e.kind === 'razor' ? '🪒 Popped by a razor blade!' : e.kind === 'spider' ? '🕷️ The spider popped you!' : '🧹 Swept down the drain!';
          if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); cur.msg = `Game over — score ${cur.score}, sink ${cur.level}.`; }
        }
      }
    }
    cur.ents = cur.ents.filter((e) => e.kind !== 'gone');
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    g.fillStyle = '#e2e8f0'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#cbd5e1'; g.fillRect(18, 18, W - 36, H - 36);
    g.strokeStyle = '#94a3b8'; g.lineWidth = 3; g.strokeRect(18, 18, W - 36, H - 36);
    // faucet
    g.font = '44px serif'; g.textAlign = 'center'; g.fillText('🚰', W / 2, 52);
    // drain
    const open = cur.cleaned >= cur.quota;
    g.fillStyle = open ? '#0284c7' : '#64748b';
    g.beginPath(); g.arc(W / 2, H / 2, 34, 0, 7); g.fill();
    g.fillStyle = '#0f172a'; g.beginPath(); g.arc(W / 2, H / 2, 24, 0, 7); g.fill();
    g.strokeStyle = '#e2e8f0'; g.lineWidth = 3;
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(W / 2 + i * 12, H / 2 - 20); g.lineTo(W / 2 + i * 12, H / 2 + 20); g.stroke(); }
    if (open) { g.fillStyle = '#0369a1'; g.font = 'bold 15px sans-serif'; g.fillText('DRAIN OPEN ↓', W / 2, H / 2 + 56); }
    for (const e of cur.ents) {
      g.font = e.kind === 'broom' ? '42px serif' : e.kind === 'spider' ? '36px serif' : '26px serif';
      g.fillText(e.kind === 'crumb' ? '🍞' : e.kind === 'ant' ? '🐜' : e.kind === 'broom' ? '🧹' : e.kind === 'spider' ? '🕷️' : '🪒', e.x, e.y + 10);
    }
    if (!(cur.invuln > 0 && Math.floor(cur.time * 10) % 2 === 0)) {
      const grad = g.createRadialGradient(cur.x - cur.size / 3, cur.y - cur.size / 3, 2, cur.x, cur.y, cur.size);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)'); grad.addColorStop(0.5, 'rgba(125,211,252,0.55)'); grad.addColorStop(1, 'rgba(56,189,248,0.75)');
      g.fillStyle = grad; g.beginPath(); g.arc(cur.x, cur.y, cur.size, 0, 7); g.fill();
      g.strokeStyle = '#0284c7'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#0c4a6e'; g.font = `bold ${Math.max(11, cur.size * 0.55)}px sans-serif`;
      g.fillText('◡', cur.x, cur.y + cur.size * 0.35);
    }
    g.fillStyle = '#334155'; g.font = 'bold 14px sans-serif'; g.textAlign = 'left';
    g.fillText(`Sink ${cur.level} · cleaned ${cur.cleaned}/${cur.quota}`, 30, H - 28);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (x: number, y: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = { x, y }; },
    onPointerUp: () => { ref.current.touch = { x: 0, y: 0 }; },
    onPointerLeave: () => { ref.current.touch = { x: 0, y: 0 }; },
  });
  return (
    <div data-testid="bubbles-board" data-phase={s.phase} data-score={s.score} data-cleaned={s.cleaned} data-level={s.level} data-lives={s.lives} data-size={Math.floor(s.size)}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '🫧'.repeat(Math.max(0, s.lives)) || '—'], ['Sink', s.level], ['Cleaned', `${s.cleaned}/${s.quota}`]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Bubbles game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🫧 Start cleaning</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again ▶</button>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        <button type="button" aria-label="Float left" className="btn-secondary !px-6 !py-3" {...pad(-1, 0)}>◀</button>
        <button type="button" aria-label="Float up" className="btn-secondary !px-6 !py-3" {...pad(0, -1)}>▲</button>
        <button type="button" aria-label="Float down" className="btn-secondary !px-6 !py-3" {...pad(0, 1)}>▼</button>
        <button type="button" aria-label="Float right" className="btn-secondary !px-6 !py-3" {...pad(1, 0)}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD float · clean crumbs+ants to grow · big bubbles shrug off the broom · quota done → centre drain!</p>
    </div>
  );
}
