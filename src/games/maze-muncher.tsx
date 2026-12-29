import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Original maze (19 x 21). # wall, . dot, o power pellet, - ghost door, space empty.
const MAP = [
  '###################',
  '#........#........#',
  '#o##.###.#.###.##o#',
  '#.................#',
  '#.##.#.#####.#.##.#',
  '#....#...#...#....#',
  '####.### # ###.####',
  '####.#       #.####',
  '####.# ##-## #.####',
  '     .  #   #  .   ',
  '####.# ##### #.####',
  '####.#       #.####',
  '####.# ##### #.####',
  '#........#........#',
  '#.##.###.#.###.##.#',
  '#o.#.....P.....#.o#',
  '##.#.#.#####.#.#.##',
  '#....#...#...#....#',
  '#.######.#.######.#',
  '#.................#',
  '###################',
];
const COLS = 19, ROWS = 21, TILE = 24;
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
type Dir = keyof typeof DIRS;
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

interface Ghost { x: number; y: number; dir: Dir; color: string; name: string; home: [number, number]; release: number; eaten: boolean }
const GHOST_DEFS = [
  { color: '#ef4444', name: 'Ruby', home: [17, 1] as [number, number], release: 0 },
  { color: '#f9a8d4', name: 'Pinky', home: [1, 1] as [number, number], release: 2 },
  { color: '#22d3ee', name: 'Cyan', home: [17, 19] as [number, number], release: 5 },
  { color: '#fb923c', name: 'Amber', home: [1, 19] as [number, number], release: 9 },
];

function tileAt(x: number, y: number): string {
  if (y < 0 || y >= ROWS) return '#';
  if (x < 0 || x >= COLS) return ' '; // tunnel row wraps
  return MAP[y][x];
}
const walkable = (x: number, y: number, ghost = false) => {
  const t = tileAt(x, y);
  return t !== '#' && (ghost || t !== '-');
};

export default function MazeMuncher() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const { best, submit } = useHighScore('maze-muncher');
  const g = useRef({
    dots: new Set<string>(), pellets: new Set<string>(),
    px: 9, py: 15, dir: 'left' as Dir, want: 'left' as Dir,
    ghosts: [] as Ghost[], fright: 0, modeT: 0, scatter: true, chain: 0, mouth: 0, fruit: false, fruitT: 0, eatenDots: 0, totalDots: 0,
  });

  const resetPositions = useCallback(() => {
    const s = g.current;
    s.px = 9; s.py = 15; s.dir = 'left'; s.want = 'left'; s.fright = 0; s.chain = 0;
    s.ghosts = GHOST_DEFS.map((d, i) => ({ x: 8 + (i % 3), y: i === 0 ? 7 : 9, dir: i % 2 ? 'right' : 'left', color: d.color, name: d.name, home: d.home, release: d.release, eaten: false }));
  }, []);
  const resetLevel = useCallback(() => {
    const s = g.current;
    s.dots.clear(); s.pellets.clear(); s.eatenDots = 0; s.fruit = false;
    MAP.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === '.') s.dots.add(`${x},${y}`);
      if (ch === 'o') s.pellets.add(`${x},${y}`);
    }));
    s.totalDots = s.dots.size + s.pellets.size;
    resetPositions();
  }, [resetPositions]);

  useEffect(() => { resetLevel(); draw(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { submit(score); }, [score, submit]);

  const start = () => {
    if (state === 'over' || state === 'won') { setScore(0); setLives(3); setLevel(1); resetLevel(); }
    setState('playing'); sfx.click();
  };
  const restart = () => { setScore(0); setLives(3); setLevel(1); resetLevel(); setState('playing'); };

  const setWant = (d: Dir) => { g.current.want = d; if (state === 'ready') start(); };
  useKeys((e) => {
    const map: Record<string, Dir> = { ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right' };
    const d = map[e.key];
    if (d) { e.preventDefault(); setWant(d); }
    if (e.key === ' ') { e.preventDefault(); if (state === 'playing') setState('paused'); else start(); }
  }, [state]);

  const touchStart = useRef<[number, number] | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; touchStart.current = [t.clientX, t.clientY]; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.current[0], dy = t.clientY - touchStart.current[1];
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) setWant(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    touchStart.current = null;
  };

  function moveEntity(e: { x: number; y: number; dir: Dir }, speed: number, dt: number, decide: (cx: number, cy: number) => Dir | null, ghost = false) {
    let remaining = speed * dt;
    for (let guard = 0; guard < 4 && remaining > 0; guard++) {
      const cx = Math.round(e.x), cy = Math.round(e.y);
      const atCenter = Math.abs(e.x - cx) < 0.02 && Math.abs(e.y - cy) < 0.02;
      if (atCenter) {
        e.x = cx; e.y = cy;
        const nd = decide(cx, cy);
        if (nd) e.dir = nd;
        const [dx, dy] = DIRS[e.dir];
        if (!walkable(cx + dx, cy + dy, ghost)) return;
      }
      const [dx, dy] = DIRS[e.dir];
      // distance to next tile centre along direction
      const nextCx = dx > 0 ? Math.floor(e.x) + 1 : dx < 0 ? Math.ceil(e.x) - 1 : e.x;
      const nextCy = dy > 0 ? Math.floor(e.y) + 1 : dy < 0 ? Math.ceil(e.y) - 1 : e.y;
      const dist = Math.abs(nextCx - e.x) + Math.abs(nextCy - e.y) || 1;
      const step = Math.min(remaining, dist);
      e.x += dx * step; e.y += dy * step; remaining -= step;
      if (e.x < -0.6) e.x = COLS - 0.4;
      if (e.x > COLS - 0.4) e.x = -0.6;
    }
  }

  const update = (dt: number) => {
    const s = g.current;
    s.mouth += dt * 10;
    s.modeT += dt;
    if (s.modeT > (s.scatter ? 7 : 20)) { s.modeT = 0; s.scatter = !s.scatter; }
    if (s.fright > 0) s.fright -= dt;
    if (s.fruit) { s.fruitT -= dt; if (s.fruitT <= 0) s.fruit = false; }
    const speed = 6.2 + Math.min(1.6, level * 0.25);
    const player = { x: s.px, y: s.py, dir: s.dir };
    moveEntity(player, speed, dt, (cx, cy) => {
      const [wx, wy] = DIRS[s.want];
      return walkable(cx + wx, cy + wy) ? s.want : null;
    });
    s.px = player.x; s.py = player.y; s.dir = player.dir;
    const tx = Math.round(s.px), ty = Math.round(s.py), key = `${tx},${ty}`;
    if (s.dots.delete(key)) { setScore((v) => v + 10); s.eatenDots++; beep(700, 0.03, 'square', 0.015); }
    if (s.pellets.delete(key)) { setScore((v) => v + 50); s.eatenDots++; s.fright = 6.5; s.chain = 0; sfx.score(); }
    if (!s.fruit && s.eatenDots === 70) { s.fruit = true; s.fruitT = 9; }
    if (s.fruit && tx === 9 && ty === 11) { s.fruit = false; setScore((v) => v + 300); sfx.score(); }
    if (s.dots.size === 0 && s.pellets.size === 0) {
      setLevel((l) => l + 1); resetLevel(); sfx.win(); return;
    }
    // Ghosts
    for (const gh of s.ghosts) {
      if (gh.release > 0) { gh.release -= dt; if (gh.release > 0) continue; gh.x = 9; gh.y = 7; }
      const target: [number, number] = gh.eaten ? [9, 7]
        : s.fright > 0 ? [Math.floor(Math.random() * COLS), Math.floor(Math.random() * ROWS)]
        : s.scatter ? gh.home
        : gh.name === 'Ruby' ? [tx, ty]
        : gh.name === 'Pinky' ? [tx + DIRS[s.dir][0] * 4, ty + DIRS[s.dir][1] * 4]
        : gh.name === 'Cyan' ? [tx + DIRS[s.dir][0] * 2, ty + DIRS[s.dir][1] * 2]
        : Math.hypot(gh.x - tx, gh.y - ty) > 6 ? [tx, ty] : gh.home;
      const gs = gh.eaten ? 11 : s.fright > 0 ? 3.6 : 5.4 + Math.min(1.5, level * 0.22);
      moveEntity(gh, gs, dt, (cx, cy) => {
        if (gh.eaten && cx === 9 && cy === 7) { gh.eaten = false; }
        const options = (Object.keys(DIRS) as Dir[]).filter((d) => d !== OPP[gh.dir] && walkable(cx + DIRS[d][0], cy + DIRS[d][1], true));
        if (!options.length) return OPP[gh.dir];
        if (s.fright > 0 && !gh.eaten) return options[Math.floor(Math.random() * options.length)];
        return options.sort((a, b) => {
          const da = (cx + DIRS[a][0] - target[0]) ** 2 + (cy + DIRS[a][1] - target[1]) ** 2;
          const db = (cx + DIRS[b][0] - target[0]) ** 2 + (cy + DIRS[b][1] - target[1]) ** 2;
          return da - db;
        })[0];
      }, true);
      if (Math.hypot(gh.x - s.px, gh.y - s.py) < 0.55 && !gh.eaten) {
        if (s.fright > 0) {
          gh.eaten = true; s.chain++;
          setScore((v) => v + 200 * 2 ** (s.chain - 1)); sfx.score();
        } else {
          sfx.over();
          if (lives <= 1) { setLives(0); setState('over'); }
          else { setLives((l) => l - 1); resetPositions(); setState('paused'); }
          return;
        }
      }
    }
    draw();
  };
  useRaf(state === 'playing', update);
  useEffect(() => { draw(); /* eslint-disable-next-line */ }, [state]);

  function draw() {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = g.current;
    ctx.fillStyle = '#070714'; ctx.fillRect(0, 0, COLS * TILE, ROWS * TILE);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const t = MAP[y][x];
      if (t === '#') {
        ctx.fillStyle = '#191238'; ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        ctx.strokeStyle = '#4338ca'; ctx.lineWidth = 2;
        ctx.beginPath();
        if (tileAt(x, y - 1) !== '#') { ctx.moveTo(x * TILE + 3, y * TILE + 3); ctx.lineTo(x * TILE + TILE - 3, y * TILE + 3); }
        if (tileAt(x, y + 1) !== '#') { ctx.moveTo(x * TILE + 3, y * TILE + TILE - 3); ctx.lineTo(x * TILE + TILE - 3, y * TILE + TILE - 3); }
        if (tileAt(x - 1, y) !== '#') { ctx.moveTo(x * TILE + 3, y * TILE + 3); ctx.lineTo(x * TILE + 3, y * TILE + TILE - 3); }
        if (tileAt(x + 1, y) !== '#') { ctx.moveTo(x * TILE + TILE - 3, y * TILE + 3); ctx.lineTo(x * TILE + TILE - 3, y * TILE + TILE - 3); }
        ctx.stroke();
      } else if (t === '-') {
        ctx.fillStyle = '#f9a8d4'; ctx.fillRect(x * TILE + 2, y * TILE + TILE / 2 - 2, TILE - 4, 4);
      }
    }
    ctx.fillStyle = '#fde68a';
    s.dots.forEach((k) => { const [x, y] = k.split(',').map(Number); ctx.beginPath(); ctx.arc(x * TILE + TILE / 2, y * TILE + TILE / 2, 3, 0, Math.PI * 2); ctx.fill(); });
    const pulse = 6 + Math.sin(performance.now() / 180) * 2;
    s.pellets.forEach((k) => { const [x, y] = k.split(',').map(Number); ctx.beginPath(); ctx.arc(x * TILE + TILE / 2, y * TILE + TILE / 2, pulse, 0, Math.PI * 2); ctx.fill(); });
    if (s.fruit) { ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.fillText('🍒', 9 * TILE + TILE / 2, 11 * TILE + TILE / 2 + 7); }
    // Player
    const px = s.px * TILE + TILE / 2, py = s.py * TILE + TILE / 2;
    const angle = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[s.dir];
    const mouth = 0.12 + Math.abs(Math.sin(s.mouth)) * 0.28;
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.moveTo(px, py);
    ctx.arc(px, py, TILE * 0.44, angle + mouth * Math.PI, angle + (2 - mouth) * Math.PI);
    ctx.closePath(); ctx.fill();
    // Ghosts
    for (const gh of s.ghosts) {
      const gx = gh.x * TILE + TILE / 2, gy = gh.y * TILE + TILE / 2, r = TILE * 0.42;
      const frightened = s.fright > 0 && !gh.eaten;
      const flash = frightened && s.fright < 2 && Math.floor(performance.now() / 250) % 2 === 0;
      if (!gh.eaten) {
        ctx.fillStyle = frightened ? (flash ? '#f8fafc' : '#2563eb') : gh.color;
        ctx.beginPath();
        ctx.arc(gx, gy - 2, r, Math.PI, 0);
        ctx.lineTo(gx + r, gy + r);
        for (let i = 0; i < 4; i++) ctx.lineTo(gx + r - (i + 0.5) * (r / 2), gy + r - 5), ctx.lineTo(gx + r - (i + 1) * (r / 2), gy + r);
        ctx.closePath(); ctx.fill();
      }
      if (frightened && !gh.eaten) {
        ctx.fillStyle = flash ? '#ef4444' : '#fde68a';
        ctx.beginPath(); ctx.arc(gx - 5, gy - 3, 2.4, 0, Math.PI * 2); ctx.arc(gx + 5, gy - 3, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = ctx.fillStyle; ctx.beginPath();
        ctx.moveTo(gx - 7, gy + 5); ctx.lineTo(gx - 3.5, gy + 2); ctx.lineTo(gx, gy + 5); ctx.lineTo(gx + 3.5, gy + 2); ctx.lineTo(gx + 7, gy + 5); ctx.stroke();
      } else {
        const [dx, dy] = DIRS[gh.dir];
        for (const side of [-1, 1]) {
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.ellipse(gx + side * 5 + dx * 2, gy - 4 + dy * 2, 4, 5, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#1e3a8a';
          ctx.beginPath(); ctx.arc(gx + side * 5 + dx * 4, gy - 4 + dy * 4, 2.2, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    if (state !== 'playing') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, COLS * TILE, ROWS * TILE);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 30px system-ui';
      ctx.fillText(state === 'over' ? 'Game Over' : state === 'paused' ? 'Paused' : 'Ready?', COLS * TILE / 2, ROWS * TILE / 2 - 8);
      ctx.font = '16px system-ui';
      ctx.fillText(state === 'over' ? `Score ${score} — press Play to retry` : 'Arrow keys / WASD / swipe', COLS * TILE / 2, ROWS * TILE / 2 + 24);
    }
  }

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', '🟡'.repeat(Math.max(0, lives)) || '0'], ['Level', level]]}>
        {state === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setState('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={start}><Play size={15} /> Play</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[456px]" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <canvas ref={canvasRef} width={COLS * TILE} height={ROWS * TILE} data-testid="maze-board"
          className="game-canvas h-auto w-full rounded-2xl shadow-lg ring-1 ring-indigo-500/40" aria-label="Maze Muncher game board" />
      </div>
      <div className="mx-auto mt-4 grid w-40 grid-cols-3 gap-1.5 sm:hidden" aria-label="Direction pad">
        <span /><button type="button" className="btn-secondary !py-3" aria-label="Move up" onClick={() => setWant('up')}>▲</button><span />
        <button type="button" className="btn-secondary !py-3" aria-label="Move left" onClick={() => setWant('left')}>◀</button>
        <button type="button" className="btn-secondary !py-3" aria-label="Move down" onClick={() => setWant('down')}>▼</button>
        <button type="button" className="btn-secondary !py-3" aria-label="Move right" onClick={() => setWant('right')}>▶</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Eat every dot. Power pellets turn the ghosts blue — eat them for 200, 400, 800, 1600! 🍒 appears at 70 dots.</p>
    </div>
  );
}
