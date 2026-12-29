import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Congo Bongo-style jungle climb: hop the stepped pyramid tiers, grab
// gems, dodge monkeys and falling coconuts, reach the hut at the top.
const W = 720, H = 520;
interface Plat { x: number; y: number; w: number; }
interface Monkey { x: number; y: number; dir: number; min: number; max: number; }
interface S { phase: 'ready'|'play'|'paused'|'over'; px: number; py: number; vx: number; vy: number; ground: boolean;
  plats: Plat[]; monkeys: Monkey[]; gems: {x:number;y:number;got:boolean}[]; nuts: {x:number;y:number;vy:number}[];
  score: number; lives: number; level: number; msg: string; nutT: number; inv: number; maxH: number; }
function makeLevel(level: number): Pick<S,'plats'|'monkeys'|'gems'> {
  const plats: Plat[] = [{ x: 0, y: H - 26, w: W }];
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const y = H - 92 - i * 62;
    const inset = 40 + i * 38;
    plats.push({ x: inset, y, w: W - inset * 2 });
  }
  plats.push({ x: W / 2 - 70, y: 58, w: 140 });
  const monkeys: Monkey[] = [];
  for (let i = 1; i < plats.length - 1; i++) {
    const p = plats[i];
    monkeys.push({ x: p.x + p.w / 2, y: p.y - 20, dir: i % 2 ? 1 : -1, min: p.x + 14, max: p.x + p.w - 14 });
    if (level > 1 && i % 2 === 0) monkeys.push({ x: p.x + 40, y: p.y - 20, dir: 1, min: p.x + 14, max: p.x + p.w - 14 });
  }
  const gems = plats.slice(1).map((p, i) => ({ x: p.x + 30 + ((i * 137) % Math.max(60, p.w - 60)), y: p.y - 26, got: false }));
  return { plats, monkeys, gems };
}
const fresh = (): S => ({ phase: 'ready', px: 70, py: H - 60, vx: 0, vy: 0, ground: true, ...makeLevel(1),
  nuts: [], score: 0, lives: 3, level: 1, nutT: 1.4, inv: 0, maxH: 0, msg: 'Climb the jungle pyramid — reach the 🛖 hut at the top!' });
export default function CongoBongo() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const jumpQueued = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('congo-bongo');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); if (e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') jumpQueued.current = true; };
    const up = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.delete(e.key.toLowerCase()); };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
    else { cur.px = 70; cur.py = H - 60; cur.vy = 0; cur.inv = 1.6; cur.msg = `${why} ${cur.lives} lives left — climb again!`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt); cur.maxH = Math.max(cur.maxH, H - cur.py);
    const left = k.has('arrowleft') || k.has('a'), right = k.has('arrowright') || k.has('d');
    cur.vx = (right ? 230 : 0) - (left ? 230 : 0);
    if ((jumpQueued.current || k.has('arrowup') || k.has('w') || k.has(' ')) && cur.ground) { cur.vy = -610; cur.ground = false; jumpQueued.current = false; sfx.click(); }
    cur.vy += 1450 * dt;
    const prevY = cur.py;
    cur.px = Math.max(16, Math.min(W - 16, cur.px + cur.vx * dt));
    cur.py += cur.vy * dt;
    cur.ground = false;
    for (const p of cur.plats) {
      if (cur.vy >= 0 && prevY + 22 <= p.y + 4 && cur.py + 22 >= p.y && cur.px > p.x - 8 && cur.px < p.x + p.w + 8) {
        cur.py = p.y - 22; cur.vy = 0; cur.ground = true;
      }
    }
    if (cur.py > H + 30) hurt(cur, 'You fell!');
    cur.monkeys.forEach((m) => {
      m.x += m.dir * (52 + cur.level * 13) * dt;
      if (m.x < m.min || m.x > m.max) m.dir *= -1;
      m.x = Math.max(m.min, Math.min(m.max, m.x));
      if (Math.abs(m.x - cur.px) < 30 && Math.abs(m.y - cur.py) < 34) hurt(cur, '🐒 Monkey got you!');
    });
    cur.nutT -= dt;
    if (cur.nutT <= 0) { cur.nutT = Math.max(0.55, 1.5 - cur.level * 0.16); cur.nuts.push({ x: 40 + Math.random() * (W - 80), y: -16, vy: 60 }); }
    cur.nuts = cur.nuts.filter((n) => {
      n.vy += 620 * dt; n.y += n.vy * dt;
      if (Math.abs(n.x - cur.px) < 24 && Math.abs(n.y - cur.py) < 30) { hurt(cur, '🥥 Coconut bonk!'); return false; }
      return n.y < H + 20;
    });
    cur.gems.forEach((g) => {
      if (!g.got && Math.abs(g.x - cur.px) < 30 && Math.abs(g.y - cur.py) < 38) { g.got = true; cur.score += 150; cur.msg = '💎 Gem +150!'; sfx.score(); }
    });
    if (cur.py < 70 && Math.abs(cur.px - W / 2) < 78) {
      cur.level++; cur.score += 1000;
      const lvl = makeLevel(cur.level);
      cur.plats = lvl.plats; cur.monkeys = lvl.monkeys; cur.gems = lvl.gems; cur.nuts = [];
      cur.px = 70; cur.py = H - 60; cur.vy = 0; cur.inv = 1.2;
      cur.msg = `🛖 Summit +1000! Level ${cur.level} — more monkeys, faster coconuts!`; sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7dd3fc'); grad.addColorStop(0.55, '#bbf7d0'); grad.addColorStop(1, '#166534');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '34px serif'; g.textAlign = 'center';
    g.fillText('🌴', 42, 92); g.fillText('🌴', W - 42, 92); g.fillText('☀️', W - 70, 52);
    cur.plats.forEach((p, i) => {
      g.fillStyle = i === 0 ? '#14532d' : '#a16207';
      g.beginPath(); g.roundRect(p.x, p.y, p.w, 18, 7); g.fill();
      g.fillStyle = '#22c55e'; g.beginPath(); g.roundRect(p.x, p.y - 5, p.w, 10, 5); g.fill();
    });
    g.font = '46px serif'; g.fillText('🛖', W / 2, 56);
    cur.gems.forEach((gem) => { if (!gem.got) { g.font = '26px serif'; g.fillText('💎', gem.x, gem.y + 9); } });
    cur.monkeys.forEach((m) => { g.font = '34px serif'; g.fillText('🐒', m.x, m.y + 13); });
    cur.nuts.forEach((n) => { g.font = '26px serif'; g.fillText('🥥', n.x, n.y + 9); });
    if (!(cur.inv > 0 && Math.floor(cur.inv * 10) % 2)) { g.font = '40px serif'; g.fillText('🧭', cur.px, cur.py + 15); }
  };
  useEffect(draw, []);
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="congo-bongo-board" data-phase={s.phase} data-score={s.score} data-level={s.level} data-lives={s.lives} data-height={Math.round(H - s.py)} data-max-height={Math.round(s.maxH)}>
      <Hud items={[['Score', s.score], ['Level', s.level], ['Lives', '🧭'.repeat(Math.max(0, s.lives)) || '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Climb again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">
        {s.phase === 'over' ? `🐒 Game over — score ${s.score}, level ${s.level}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Congo Bongo game canvas" />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>⬆ Jump</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Space/▲ jump tier to tier · gems +150 · avoid monkeys and coconuts.</p>
    </div>
  );
}
