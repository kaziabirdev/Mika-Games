import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Tutankham-style tomb raid: maze corridors, a key for the sealed door,
// treasure, mummies, and a horizontal laser with limited charges.
const COLS = 17, ROWS = 11, CELL = 42;
const MAPS = [
  ['#################','#S....#.....T...#','#.##..#..##.###.#','#..#.....#...#..#','##.#####.#.#.#.##','#......#...#.#K.#','#.####.#####.#..#','#.####.....#..#.#','#....#####.##.#.#','#T.......D....E.#','#################'],
  ['#################','#S..#.....#...T.#','##..#.###.#.###.#','#...#...#...#...#','#.#####.#####.#.#','#.....#.....#.#.#','#####.#.###.#.#K#','#T....#...#.#...#','#.#######.#.#####','#.....#...D...E.#','#################'],
];
interface Mummy { x: number; y: number; speed: number; }
interface S { phase: 'ready'|'play'|'paused'|'over'; grid: string[]; px: number; py: number; dir: number;
  mummies: Mummy[]; hDir: number; score: number; lives: number; level: number; key: boolean; charges: number;
  beam: { x: number; y: number; dx: number; t: number } | null; msg: string; inv: number; treasures: number; }
function makeLevel(level: number) {
  const src = MAPS[(level - 1) % MAPS.length];
  let px = 1, py = 1, treasures = 0;
  const grid = src.map((row, r) => row.split('').map((ch, c) => {
    if (ch === 'S') { px = c; py = r; return '.'; }
    if (ch === 'T') treasures++;
    return ch;
  }).join(''));
  const spots: [number, number][] = [[15, 1], [1, 9], [15, 5], [8, 1], [8, 9], [15, 9]];
  const mummies: Mummy[] = spots.slice(0, Math.min(6, 2 + level)).map(([x, y]) => ({ x, y, speed: 1.25 + level * 0.18 }));
  return { grid, px, py, mummies, treasures };
}
const fresh = (): S => ({ phase: 'ready', ...makeLevel(1), dir: 1, hDir: 1, score: 0, lives: 3, level: 1, key: false,
  charges: 6, beam: null, inv: 0, msg: 'Find the 🔑 key, grab treasure, open the sealed door and escape east!' });
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export default function Tutankham() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const fireQueued = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('tutankham');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); if (e.key === ' ' || e.key.toLowerCase() === 'z') fireQueued.current = true; };
    const up = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.delete(e.key.toLowerCase()); };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const cellAt = (cur: S, x: number, y: number) => cur.grid[Math.round(y)]?.[Math.round(x)] || '#';
  const blocked = (cur: S, x: number, y: number) => {
    const ch = cellAt(cur, x, y);
    return ch === '#' || (ch === 'D' && !cur.key);
  };
  const hurt = (cur: S) => {
    if (cur.inv > 0) return;
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
    else { const l = makeLevel(cur.level); cur.px = l.px; cur.py = l.py; cur.inv = 1.8; cur.charges = Math.max(cur.charges, 3); cur.msg = `🧟 Mummy caught you! ${cur.lives} lives left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    let want = -1;
    if (k.has('arrowup') || k.has('w')) want = 0;
    else if (k.has('arrowright') || k.has('d')) want = 1;
    else if (k.has('arrowdown') || k.has('s')) want = 2;
    else if (k.has('arrowleft') || k.has('a')) want = 3;
    if (want >= 0) {
      cur.dir = want; if (want === 1 || want === 3) cur.hDir = want;
      const [dx, dy] = DIRS[want];
      const nx = cur.px + dx * dt * 4.4, ny = cur.py + dy * dt * 4.4;
      // lane assist: snap the perpendicular axis toward corridor centre
      if (dx !== 0) cur.py += (Math.round(cur.py) - cur.py) * Math.min(1, dt * 10);
      else cur.px += (Math.round(cur.px) - cur.px) * Math.min(1, dt * 10);
      if (!blocked(cur, nx + dx * 0.34, ny + dy * 0.34)) { cur.px = nx; cur.py = ny; }
    }
    const here = cellAt(cur, cur.px, cur.py);
    const cx = Math.round(cur.px), cy = Math.round(cur.py);
    const setCell = (ch: string) => { cur.grid[cy] = cur.grid[cy].substring(0, cx) + ch + cur.grid[cy].substring(cx + 1); };
    if (here === 'T') { setCell('.'); cur.treasures--; cur.score += 300; cur.msg = '🏺 Treasure +300!'; sfx.score(); }
    if (here === 'K' && !cur.key) { setCell('.'); cur.key = true; cur.score += 200; cur.msg = '🔑 Key found! The sealed door (east) will open.'; sfx.win(); }
    if (here === 'D' && cur.key) { setCell('.'); cur.msg = '🚪 Door opened — escape through the exit!'; sfx.click(); }
    if (here === 'E') {
      cur.level++; cur.score += 1000 + cur.treasures * -50;
      const l = makeLevel(cur.level);
      cur.grid = l.grid; cur.px = l.px; cur.py = l.py; cur.mummies = l.mummies; cur.treasures = l.treasures;
      cur.key = false; cur.charges = 6; cur.inv = 1.2;
      cur.msg = `🎉 Escaped! Tomb ${cur.level} — more mummies, same curse.`; sfx.win();
    }
    if ((fireQueued.current || k.has(' ') || k.has('z')) && !cur.beam && cur.charges > 0  ) {
      cur.charges--; fireQueued.current = false;
      cur.beam = { x: cur.px, y: Math.round(cur.py), dx: cur.hDir === 1 ? 1 : -1, t: 0.55 };
      sfx.hit();
      const hitIdx = cur.mummies.findIndex((m) => Math.round(m.y) === Math.round(cur.py) &&
        (cur.hDir === 1 ? m.x > cur.px : m.x < cur.px) && Math.abs(m.x - cur.px) < 7 &&
        !cur.grid[Math.round(cur.py)].substring(Math.min(cx, Math.round(m.x)), Math.max(cx, Math.round(m.x))).includes('#'));
      if (hitIdx >= 0) { cur.mummies.splice(hitIdx, 1); cur.score += 250; cur.msg = '🔫 Laser mummy +250!'; sfx.score(); }
    }
    if (cur.beam) { cur.beam.t -= dt; if (cur.beam.t <= 0) cur.beam = null; }
    cur.mummies.forEach((m) => {
      const opts = DIRS.map(([dx, dy]) => {
        const nx = Math.round(m.x) + dx, ny = Math.round(m.y) + dy;
        const ch = cur.grid[ny]?.[nx];
        if (!ch || ch === '#' || ch === 'D' || ch === 'E') return null;
        return { dx, dy, cost: Math.abs(cur.px - nx) + Math.abs(cur.py - ny) + Math.random() * 1.8 };
      }).filter(Boolean) as { dx: number; dy: number; cost: number }[];
      opts.sort((a, b) => a.cost - b.cost);
      const c = opts[0];
      if (c) {
        if (c.dx !== 0) m.y += (Math.round(m.y) - m.y) * Math.min(1, dt * 8);
        else m.x += (Math.round(m.x) - m.x) * Math.min(1, dt * 8);
        m.x += c.dx * dt * m.speed; m.y += c.dy * dt * m.speed;
      }
      if (Math.abs(m.x - cur.px) < 0.55 && Math.abs(m.y - cur.py) < 0.55) hurt(cur);
    });
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#292524'; g.fillRect(0, 0, COLS * CELL, ROWS * CELL);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const ch = cur.grid[r][c]; const x = c * CELL, y = r * CELL;
      if (ch === '#') { g.fillStyle = (r + c) % 2 ? '#b45309' : '#92400e'; g.fillRect(x, y, CELL, CELL); g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeRect(x + 1, y + 1, CELL - 2, CELL - 2); }
      else { g.fillStyle = '#44403c'; g.fillRect(x, y, CELL, CELL); }
      g.textAlign = 'center'; g.font = '26px serif';
      if (ch === 'T') g.fillText('🏺', x + CELL / 2, y + CELL / 2 + 9);
      if (ch === 'K') g.fillText('🔑', x + CELL / 2, y + CELL / 2 + 9);
      if (ch === 'D') g.fillText('🚪', x + CELL / 2, y + CELL / 2 + 9);
      if (ch === 'E') g.fillText('🌅', x + CELL / 2, y + CELL / 2 + 9);
    }
    if (cur.beam) {
      g.strokeStyle = '#facc15'; g.lineWidth = 5; g.beginPath();
      g.moveTo(cur.beam.x * CELL + CELL / 2, cur.beam.y * CELL + CELL / 2);
      g.lineTo((cur.beam.x + cur.beam.dx * 6.5) * CELL + CELL / 2, cur.beam.y * CELL + CELL / 2); g.stroke();
    }
    cur.mummies.forEach((m) => { g.font = '32px serif'; g.textAlign = 'center'; g.fillText('🧟', m.x * CELL + CELL / 2, m.y * CELL + CELL / 2 + 11); });
    if (!(cur.inv > 0 && Math.floor(cur.inv * 10) % 2)) { g.font = '34px serif'; g.textAlign = 'center'; g.fillText('🤠', cur.px * CELL + CELL / 2, cur.py * CELL + CELL / 2 + 12); }
  };
  useEffect(draw, []);
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="tutankham-board" data-phase={s.phase} data-score={s.score} data-level={s.level} data-lives={s.lives} data-key={s.key ? 1 : 0} data-charges={s.charges} data-px={s.px.toFixed(1)} data-py={s.py.toFixed(1)} data-dir={s.dir}>
      <Hud items={[['Score', s.score], ['Tomb', s.level], ['🔑', s.key ? 'Yes' : 'No'], ['🔫 Charges', s.charges], ['Lives', '🤠'.repeat(Math.max(0, s.lives)) || '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Raid again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {s.phase === 'over' ? `🧟 The curse wins — score ${s.score}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={COLS * CELL} height={ROWS * CELL} className="w-full rounded-2xl shadow" aria-label="Tutankham game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🔫 Laser</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows explore · Space fires the laser sideways only (6 charges) · key opens the door to the exit.</p>
    </div>
  );
}
