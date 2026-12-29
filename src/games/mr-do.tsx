import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Mr. Do!-style: dig tunnels through the orchard, eat every cherry,
// drop apples on monsters, and throw your power ball (it returns!).
const COLS = 15, ROWS = 11, CELL = 44;
interface Monster { x: number; y: number; dir: number; speed: number; }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'clear'; grid: number[]; // 0 dirt 1 tunnel 2 cherry 3 apple
  px: number; py: number; dir: number; monsters: Monster[]; score: number; lives: number; level: number;
  ball: { x: number; y: number; dx: number; dy: number; returning: boolean } | null; ballCd: number;
  falling: { c: number; r: number; y: number }[]; cherries: number; msg: string; moveT: number;
}
function makeLevel(level: number): Pick<S, 'grid' | 'monsters' | 'cherries'> {
  const grid = Array(COLS * ROWS).fill(0);
  const cx = 7, cy = 5;
  grid[cy * COLS + cx] = 1;
  // cherry patches
  let cherries = 0;
  const patches = 5 + Math.min(3, level);
  for (let p = 0; p < patches; p++) {
    const ox = 1 + Math.floor(Math.random() * (COLS - 4));
    const oy = 1 + Math.floor(Math.random() * (ROWS - 4));
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
      const i = (oy + dy) * COLS + ox + dx;
      if (grid[i] === 0 && Math.abs(ox + dx - cx) + Math.abs(oy + dy - cy) > 2) { grid[i] = 2; cherries++; }
    }
  }
  for (let a = 0; a < 4 + level; a++) {
    const i = Math.floor(Math.random() * grid.length);
    if (grid[i] === 0) grid[i] = 3;
  }
  const monsters: Monster[] = [];
  const corners = [[0, 0], [COLS - 1, 0], [0, ROWS - 1], [COLS - 1, ROWS - 1], [7, 0], [7, ROWS - 1]];
  for (let m = 0; m < Math.min(6, 3 + level); m++) {
    const [x, y] = corners[m];
    grid[y * COLS + x] = 1;
    monsters.push({ x, y, dir: m % 4, speed: 1.55 + level * 0.22 });
  }
  return { grid, monsters, cherries };
}
const fresh = (): S => ({ phase: 'ready', ...makeLevel(1), px: 7, py: 5, dir: 1, score: 0, lives: 3, level: 1,
  ball: null, ballCd: 0, falling: [], moveT: 0, msg: 'Dig tunnels, eat every cherry, drop apples on monsters!' });
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export default function MrDo() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('mr-do');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const die = (cur: S) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
    else { cur.px = 7; cur.py = 5; cur.ball = null; cur.msg = `Caught! ${cur.lives} lives left — keep digging!`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.ballCd = Math.max(0, cur.ballCd - dt);
    // player movement (grid-smooth)
    let want = -1;
    if (k.has('arrowup') || k.has('w')) want = 0;
    else if (k.has('arrowright') || k.has('d')) want = 1;
    else if (k.has('arrowdown') || k.has('s')) want = 2;
    else if (k.has('arrowleft') || k.has('a')) want = 3;
    if (want >= 0) {
      cur.dir = want;
      const [dx, dy] = DIRS[want];
      const nx = cur.px + dx * dt * 4.6, ny = cur.py + dy * dt * 4.6;
      const cellX = Math.round(nx), cellY = Math.round(ny);
      if (cellX >= 0 && cellX < COLS && cellY >= 0 && cellY < ROWS) {
        // apples block digging from the side/below
        const target = cur.grid[cellY * COLS + cellX];
        if (!(target === 3 && want !== 2)) {
          cur.px = Math.max(0, Math.min(COLS - 1, nx));
          cur.py = Math.max(0, Math.min(ROWS - 1, ny));
          const ci = Math.round(cur.py) * COLS + Math.round(cur.px);
          if (cur.grid[ci] === 0) { cur.grid[ci] = 1; cur.score += 10; }
          else if (cur.grid[ci] === 2) { cur.grid[ci] = 1; cur.cherries--; cur.score += 100; sfx.eat(); }
        }
      }
    }
    // apples fall when tunnel dug beneath
    for (let c = 0; c < COLS; c++) for (let r = ROWS - 2; r >= 0; r--) {
      const i = r * COLS + c;
      if (cur.grid[i] === 3 && cur.grid[i + COLS] === 1 && Math.abs(cur.px - c) > 0.6) {
        cur.grid[i] = 1; cur.falling.push({ c, r, y: r });
      }
    }
    cur.falling = cur.falling.filter((f) => {
      f.y += dt * 7;
      const below = Math.floor(f.y) + 1;
      const hitMonster = cur.monsters.findIndex((m) => Math.abs(m.x - f.c) < 0.7 && Math.abs(m.y - f.y) < 0.8);
      if (hitMonster >= 0) { cur.monsters.splice(hitMonster, 1); cur.score += 500; cur.msg = '🍎 Apple squash +500!'; sfx.score(); return false; }
      if (Math.abs(cur.px - f.c) < 0.6 && Math.abs(cur.py - f.y) < 0.8 && f.y > f.r + 0.5) { die(cur); return false; }
      if (below >= ROWS || cur.grid[below * COLS + f.c] !== 1) {
        const land = Math.min(ROWS - 1, Math.floor(f.y));
        if (cur.grid[land * COLS + f.c] === 1) cur.grid[land * COLS + f.c] = 3;
        return false;
      }
      return true;
    });
    // power ball
    if ((k.has(' ') || k.has('z')) && !cur.ball && cur.ballCd <= 0) {
      const [dx, dy] = DIRS[cur.dir];
      cur.ball = { x: cur.px, y: cur.py, dx, dy, returning: false }; sfx.click();
    }
    if (cur.ball) {
      const b = cur.ball;
      if (b.returning) {
        const dx = cur.px - b.x, dy = cur.py - b.y; const d = Math.hypot(dx, dy) || 1;
        b.x += dx / d * dt * 9; b.y += dy / d * dt * 9;
        if (d < 0.35) { cur.ball = null; cur.ballCd = 0.4; }
      } else {
        b.x += b.dx * dt * 8; b.y += b.dy * dt * 8;
        const ci = Math.round(b.y) * COLS + Math.round(b.x);
        if (b.x < 0 || b.x >= COLS || b.y < 0 || b.y >= ROWS || cur.grid[ci] === 0 || cur.grid[ci] === 3) b.returning = true;
        const mi = cur.monsters.findIndex((m) => Math.abs(m.x - b.x) < 0.65 && Math.abs(m.y - b.y) < 0.65);
        if (mi >= 0) { cur.monsters.splice(mi, 1); cur.score += 400; cur.msg = '⚪ Power ball hit +400!'; sfx.score(); b.returning = true; }
      }
    }
    // monsters chase through tunnels, slowly dig
    cur.moveT += dt;
    cur.monsters.forEach((m) => {
      const opts = DIRS.map(([dx, dy], d) => {
        const nx = Math.round(m.x) + dx, ny = Math.round(m.y) + dy;
        if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) return null;
        const cell = cur.grid[ny * COLS + nx];
        const cost = Math.abs(cur.px - nx) + Math.abs(cur.py - ny) + (cell === 0 ? 6 : cell === 3 ? 99 : 0) + Math.random() * 1.6;
        return { d, dx, dy, cost, cell };
      }).filter(Boolean) as { d: number; dx: number; dy: number; cost: number; cell: number }[];
      opts.sort((a, b) => a.cost - b.cost);
      const chosen = opts[0];
      if (chosen) {
        const sp = m.speed * (chosen.cell === 0 ? 0.32 : 1);
        m.x += chosen.dx * dt * sp; m.y += chosen.dy * dt * sp; m.dir = chosen.d;
        const ci = Math.round(m.y) * COLS + Math.round(m.x);
        if (cur.grid[ci] === 0) cur.grid[ci] = 1;
      }
      if (Math.abs(m.x - cur.px) < 0.55 && Math.abs(m.y - cur.py) < 0.55) die(cur);
    });
    if (cur.cherries <= 0 || cur.monsters.length === 0) {
      cur.level++; cur.score += 1000;
      const lvl = makeLevel(cur.level);
      cur.grid = lvl.grid; cur.monsters = lvl.monsters; cur.cherries = lvl.cherries;
      cur.px = 7; cur.py = 5; cur.ball = null; cur.falling = [];
      cur.msg = `🎉 Orchard cleared +1000! Level ${cur.level} — faster monsters!`; sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#451a03'; g.fillRect(0, 0, COLS * CELL, ROWS * CELL);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const v = cur.grid[r * COLS + c];
      const x = c * CELL, y = r * CELL;
      if (v === 1) { g.fillStyle = '#1c0a00'; g.fillRect(x, y, CELL, CELL); }
      else {
        g.fillStyle = (r + c) % 2 ? '#92400e' : '#78350f'; g.fillRect(x, y, CELL, CELL);
        g.fillStyle = 'rgba(0,0,0,.18)';
        g.beginPath(); g.arc(x + 12 + (r * 7 + c * 3) % 20, y + 14, 3, 0, 7); g.arc(x + 30, y + 30, 2.4, 0, 7); g.fill();
      }
      g.textAlign = 'center';
      if (v === 2) { g.font = '26px serif'; g.fillText('🍒', x + CELL / 2, y + CELL / 2 + 9); }
      if (v === 3) { g.font = '30px serif'; g.fillText('🍎', x + CELL / 2, y + CELL / 2 + 11); }
    }
    cur.falling.forEach((f) => { g.font = '30px serif'; g.textAlign = 'center'; g.fillText('🍎', f.c * CELL + CELL / 2, f.y * CELL + CELL / 2 + 11); });
    cur.monsters.forEach((m) => { g.font = '32px serif'; g.textAlign = 'center'; g.fillText('👾', m.x * CELL + CELL / 2, m.y * CELL + CELL / 2 + 11); });
    if (cur.ball) { g.font = '22px serif'; g.textAlign = 'center'; g.fillText('⚪', cur.ball.x * CELL + CELL / 2, cur.ball.y * CELL + CELL / 2 + 8); }
    g.font = '34px serif'; g.textAlign = 'center';
    g.fillText('🤡', cur.px * CELL + CELL / 2, cur.py * CELL + CELL / 2 + 12);
  };
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="mr-do-board" data-phase={s.phase} data-score={s.score} data-cherries={s.cherries} data-level={s.level} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['Level', s.level], ['🍒 Left', s.cherries], ['Lives', '🤡'.repeat(Math.max(0, s.lives)) || '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Dig again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {s.phase === 'over' ? `👾 Game over — score ${s.score}, level ${s.level}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={COLS * CELL} height={ROWS * CELL} className="w-full rounded-2xl shadow" aria-label="Mr Do game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>⚪ Ball</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows dig · Space throws the returning power ball · dig under apples to drop them on monsters.</p>
    </div>
  );
}
