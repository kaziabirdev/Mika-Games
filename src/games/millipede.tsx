import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Millipede: shoot the descending chain segment by segment (shot segments
// become mushrooms and split the chain), DDT bombs clear a whole area,
// spiders bounce through your zone, dragonflies seed new mushrooms.
const W = 720, H = 520, CELL = 30, COLS = W / CELL, ROWS = 15, TOP = 40;
interface Seg { x: number; row: number; dir: number; head: boolean }
interface Bug { x: number; y: number; vx: number; vy: number; kind: 'spider' | 'dragonfly' | 'earwig'; hp: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; segs: Seg[]; mush: Set<string>;
  ddt: Set<string>; bugs: Bug[]; shots: { x: number; y: number }[]; score: number; lives: number;
  level: number; kills: number; t: number; bugT: number; msg: string; flash: { x: number; y: number; t: number } | null;
}
const key = (c: number, r: number) => `${c},${r}`;
function seedMushrooms(level: number): { mush: Set<string>; ddt: Set<string> } {
  const mush = new Set<string>(); const ddt = new Set<string>();
  const n = 26 + level * 3;
  while (mush.size < n) mush.add(key(Math.floor(Math.random() * COLS), 1 + Math.floor(Math.random() * 11)));
  while (ddt.size < 3) { const k = key(2 + Math.floor(Math.random() * (COLS - 4)), 2 + Math.floor(Math.random() * 9)); if (!mush.has(k)) ddt.add(k); }
  return { mush, ddt };
}
function spawnChain(level: number): Seg[] {
  const len = Math.min(12, 8 + level);
  const dir = Math.random() < 0.5 ? 1 : -1;
  const startX = dir > 0 ? -len * CELL : W + len * CELL;
  return Array.from({ length: len }, (_, i) => ({ x: startX + (dir > 0 ? -i : i) * CELL * 0.9, row: 0, dir, head: i === 0 }));
}
const fresh = (): S => {
  const { mush, ddt } = seedMushrooms(1);
  return { phase: 'play', px: W / 2, py: H - 56, segs: spawnChain(1), mush, ddt, bugs: [], shots: [], score: 0, lives: 3, level: 1, kills: 0, t: 0, bugT: 4, msg: '🐛 Millipede! Shoot the chain — head 100, body 10. DDT bombs clear an area!', flash: null };
};

export default function Millipede() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('millipede');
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
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — chain reset!`;
      cur.segs = spawnChain(cur.level); cur.bugs = []; cur.shots = [];
      cur.px = W / 2; cur.py = H - 56;
      // mushrooms in player zone regrow a little
      for (const k of [...cur.mush]) { const r = Number(k.split(',')[1]); if (r >= 12) cur.mush.delete(k); }
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    // player movement (bottom zone)
    const sp = 330;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.px -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.px += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.py -= sp * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.py += sp * dt;
    cur.px = Math.max(16, Math.min(W - 16, cur.px));
    cur.py = Math.max(TOP + 11 * CELL, Math.min(H - 24, cur.py));
    // firing
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.shots.length < 3 && (cur.shots.length === 0 || cur.shots[cur.shots.length - 1].y < cur.py - 90)) {
      cur.shots.push({ x: cur.px, y: cur.py - 18 }); sfx.click();
    }
    cur.shots = cur.shots.filter((sh) => (sh.y -= 560 * dt) > TOP - 10);
    // chain movement
    const speed = 95 + cur.level * 14;
    for (const seg of cur.segs) {
      seg.x += seg.dir * speed * dt;
      const col = Math.floor(seg.x / CELL);
      const blocked = seg.x < 14 || seg.x > W - 14 || cur.mush.has(key(col, seg.row)) || cur.ddt.has(key(col, seg.row));
      if (blocked && seg.x > -CELL && seg.x < W + CELL) {
        seg.row = Math.min(ROWS - 1, seg.row + 1);
        seg.dir *= -1;
        seg.x = Math.max(16, Math.min(W - 16, seg.x));
        if (seg.row >= ROWS - 1) seg.row = 11; // wrap back up like the original frenzy
      }
    }
    // bugs
    cur.bugT -= dt;
    if (cur.bugT <= 0) {
      cur.bugT = Math.max(2.6, 5.5 - cur.level * 0.35);
      const kind = Math.random() < 0.45 ? 'spider' : Math.random() < 0.6 ? 'dragonfly' : 'earwig';
      if (kind === 'spider') cur.bugs.push({ x: Math.random() < 0.5 ? 10 : W - 10, y: TOP + 11 * CELL, vx: (Math.random() < 0.5 ? 1 : -1) * 130, vy: 90, kind, hp: 1 });
      else if (kind === 'dragonfly') cur.bugs.push({ x: 30 + Math.random() * (W - 60), y: TOP, vx: (Math.random() - 0.5) * 60, vy: 120, kind, hp: 1 });
      else cur.bugs.push({ x: Math.random() < 0.5 ? 10 : W - 10, y: TOP + (2 + Math.floor(Math.random() * 8)) * CELL, vx: (Math.random() < 0.5 ? 1 : -1) * 170, vy: 0, kind, hp: 1 });
    }
    for (const b of cur.bugs) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.kind === 'spider') {
        if (b.x < 16 || b.x > W - 16) b.vx *= -1;
        if (b.y < TOP + 10 * CELL || b.y > H - 30) b.vy *= -1;
        if (Math.random() < dt * 0.7) b.vy = (Math.random() < 0.5 ? -1 : 1) * (70 + Math.random() * 90);
        // spider eats mushrooms
        const k = key(Math.floor(b.x / CELL), Math.floor((b.y - TOP) / CELL));
        if (cur.mush.has(k)) { cur.mush.delete(k); }
      }
      if (b.kind === 'dragonfly' && Math.random() < dt * 2.2) {
        const k = key(Math.floor(b.x / CELL), Math.floor((b.y - TOP) / CELL));
        if (!cur.ddt.has(k)) cur.mush.add(k);
      }
      if (b.kind === 'earwig') {
        const k = key(Math.floor(b.x / CELL), Math.floor((b.y - TOP) / CELL));
        if (cur.mush.has(k)) cur.mush.delete(k); // poisoned trail speeds chain (visual only here)
      }
    }
    cur.bugs = cur.bugs.filter((b) => b.y < H + 30 && b.x > -40 && b.x < W + 40);
    // shots vs world
    const deadShots = new Set<number>();
    cur.shots.forEach((sh, si) => {
      const col = Math.floor(sh.x / CELL), row = Math.floor((sh.y - TOP) / CELL);
      // DDT bomb
      if (cur.ddt.has(key(col, row))) {
        deadShots.add(si); cur.ddt.delete(key(col, row));
        cur.flash = { x: sh.x, y: sh.y, t: 0.35 }; sfx.hit();
        const R = 3.2 * CELL;
        const before = cur.segs.length;
        cur.segs = cur.segs.filter((seg) => Math.hypot(seg.x - sh.x, TOP + seg.row * CELL + 15 - sh.y) > R);
        cur.kills += before - cur.segs.length;
        cur.score += (before - cur.segs.length) * 50;
        cur.bugs = cur.bugs.filter((b) => { const alive = Math.hypot(b.x - sh.x, b.y - sh.y) > R; if (!alive) cur.score += 300; return alive; });
        for (const k of [...cur.mush]) { const [c, r] = k.split(',').map(Number); if (Math.hypot(c * CELL + 15 - sh.x, TOP + r * CELL + 15 - sh.y) <= R) { cur.mush.delete(k); cur.score += 5; } }
        cur.msg = '💣 DDT blast!';
        return;
      }
      // segments
      const segIdx = cur.segs.findIndex((seg) => Math.abs(seg.x - sh.x) < 17 && Math.abs(TOP + seg.row * CELL + 15 - sh.y) < 17);
      if (segIdx >= 0) {
        deadShots.add(si);
        const seg = cur.segs[segIdx];
        cur.score += seg.head ? 100 : 10; cur.kills++; sfx.eat();
        const c = Math.max(0, Math.min(COLS - 1, Math.floor(seg.x / CELL)));
        if (!cur.ddt.has(key(c, seg.row))) cur.mush.add(key(c, seg.row));
        cur.segs.splice(segIdx, 1);
        if (cur.segs[segIdx]) cur.segs[segIdx].head = true; // chain splits: next becomes head
        return;
      }
      // bugs
      const bugIdx = cur.bugs.findIndex((b) => Math.abs(b.x - sh.x) < 20 && Math.abs(b.y - sh.y) < 20);
      if (bugIdx >= 0) {
        deadShots.add(si);
        const b = cur.bugs[bugIdx];
        cur.score += b.kind === 'spider' ? 300 : b.kind === 'dragonfly' ? 200 : 100;
        cur.kills++; sfx.score();
        cur.bugs.splice(bugIdx, 1);
        return;
      }
      // mushrooms (4 hits in original; 1 hit +5 here for pace, labelled in how-to)
      if (cur.mush.has(key(col, row))) { deadShots.add(si); cur.mush.delete(key(col, row)); cur.score += 5; sfx.click(); }
    });
    cur.shots = cur.shots.filter((_, i) => !deadShots.has(i));
    if (cur.flash) { cur.flash.t -= dt; if (cur.flash.t <= 0) cur.flash = null; }
    // player collision
    const hitSeg = cur.segs.some((seg) => Math.abs(seg.x - cur.px) < 24 && Math.abs(TOP + seg.row * CELL + 15 - cur.py) < 24);
    const hitBug = cur.bugs.some((b) => Math.hypot(b.x - cur.px, b.y - cur.py) < 30);
    if (hitSeg || hitBug) { loseLife(cur, hitSeg ? 'The millipede got you!' : 'A bug got you!'); draw(); return; }
    // level clear
    if (cur.segs.length === 0) {
      cur.level++; cur.score += 250;
      const seeded = seedMushrooms(cur.level);
      cur.mush = seeded.mush; cur.ddt = seeded.ddt;
      cur.segs = spawnChain(cur.level);
      cur.msg = `🎉 Level ${cur.level}! Faster chain, more mushrooms.`;
      sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#111827'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1f2937'; g.fillRect(0, TOP + 11 * CELL, W, H - TOP - 11 * CELL);
    g.font = '22px serif'; g.textAlign = 'center';
    for (const k of cur.mush) { const [c, r] = k.split(',').map(Number); g.fillText('🍄', c * CELL + 15, TOP + r * CELL + 23); }
    for (const k of cur.ddt) { const [c, r] = k.split(',').map(Number); g.fillText('🧨', c * CELL + 15, TOP + r * CELL + 23); }
    for (const seg of cur.segs) {
      g.beginPath();
      g.fillStyle = seg.head ? '#f472b6' : '#a78bfa';
      g.arc(seg.x, TOP + seg.row * CELL + 15, seg.head ? 15 : 13, 0, Math.PI * 2); g.fill();
      if (seg.head) { g.font = '16px serif'; g.fillText('👀', seg.x, TOP + seg.row * CELL + 20); g.font = '22px serif'; }
    }
    for (const b of cur.bugs) g.fillText(b.kind === 'spider' ? '🕷️' : b.kind === 'dragonfly' ? '🪰' : '🦟', b.x, b.y + 8);
    g.fillStyle = '#fde68a';
    for (const sh of cur.shots) g.fillRect(sh.x - 2, sh.y - 9, 4, 12);
    if (cur.flash) { g.beginPath(); g.fillStyle = 'rgba(251,191,36,0.45)'; g.arc(cur.flash.x, cur.flash.y, 3.2 * CELL, 0, Math.PI * 2); g.fill(); }
    g.font = '34px serif'; g.fillText('🚀', cur.px, cur.py + 12);
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText(`Level ${cur.level} · segments ${cur.segs.length}`, 14, 26);
  };
  useEffect(draw);
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cur = sRef.current;
    cur.px = (e.clientX - rect.left) / rect.width * W;
    cur.py = Math.max(TOP + 11 * CELL, Math.min(H - 24, (e.clientY - rect.top) / rect.height * H));
    if (e.buttons) keys.current.add(' ');
  };
  return (
    <div data-testid="millipede-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-level={s.level} data-segs={s.segs.length}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Level', s.level]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; cur.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow"
        onPointerMove={pointer} onPointerDown={pointer} onPointerUp={() => keys.current.delete(' ')} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {([['◀', 'arrowleft'], ['▲', 'arrowup'], ['▼', 'arrowdown'], ['▶', 'arrowright']] as const).map(([label, k]) => (
          <button key={k} type="button" className="btn-secondary !px-4" onPointerDown={() => keys.current.add(k)} onPointerUp={() => keys.current.delete(k)} onPointerLeave={() => keys.current.delete(k)}>{label}</button>
        ))}
        <button type="button" className="btn-primary" onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')}>🔫 Fire</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag to move in your zone · hold Space to fire · head 100, body 10, spider 300 · shoot 🧨 DDT for a big blast.</p>
    </div>
  );
}
