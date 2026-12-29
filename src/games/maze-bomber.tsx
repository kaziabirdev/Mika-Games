import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Maze Bomber (Bomberman-style): blast soft blocks, trap 3 roaming enemies
// with cross-shaped flames, grab power-ups (extra bomb / bigger flame /
// speed), then reach the exit door. Your own bombs can kill you!
const COLS = 15, ROWS = 11, C = 44, W = COLS * C, H = ROWS * C;
type Cell = 0 | 1 | 2; // empty, hard, soft
interface Bomb { x: number; y: number; t: number; range: number }
interface Flame { x: number; y: number; t: number }
interface Enemy { x: number; y: number; dx: number; dy: number; speed: number; kind: number }
interface State {
  grid: Cell[]; px: number; py: number; bombs: Bomb[]; flames: Flame[];
  enemies: Enemy[]; powerups: Map<string, string>; door: [number, number] | null;
  maxBombs: number; range: number; speedBoost: number;
  score: number; lives: number; level: number; invincible: number; timeLeft: number;
}
const idx = (x: number, y: number) => y * COLS + x;
const key = (x: number, y: number) => `${x},${y}`;

function fresh(level: number, score: number, lives: number): State {
  const grid: Cell[] = Array(COLS * ROWS).fill(0);
  for (let x = 0; x < COLS; x++) { grid[idx(x, 0)] = 1; grid[idx(x, ROWS - 1)] = 1; }
  for (let y = 0; y < ROWS; y++) { grid[idx(0, y)] = 1; grid[idx(COLS - 1, y)] = 1; }
  for (let y = 2; y < ROWS - 1; y += 2) for (let x = 2; x < COLS - 1; x += 2) grid[idx(x, y)] = 1;
  const safe = new Set(['1,1', '2,1', '1,2']);
  const softCells: [number, number][] = [];
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
    if (grid[idx(x, y)] === 0 && !safe.has(key(x, y)) && Math.random() < 0.62) { grid[idx(x, y)] = 2; softCells.push([x, y]); }
  }
  // Hide door + 2 power-ups under soft blocks.
  const shuffled = [...softCells].sort(() => Math.random() - 0.5);
  const powerups = new Map<string, string>();
  powerups.set(key(...(shuffled[1] ?? [3, 3])), '💣');
  powerups.set(key(...(shuffled[2] ?? [5, 5])), '🔥');
  if (level >= 2) powerups.set(key(...(shuffled[3] ?? [7, 7])), '👟');
  const spawns: [number, number][] = [[COLS - 2, 1], [1, ROWS - 2], [COLS - 2, ROWS - 2], [7, 5], [COLS - 2, 5]];
  const enemyCount = Math.min(3 + Math.floor((level - 1) / 2), 5);
  const enemies: Enemy[] = spawns.slice(0, enemyCount).map(([x, y], i) => {
    grid[idx(x, y)] = 0;
    return { x: x * C + C / 2, y: y * C + C / 2, dx: i % 2 ? 1 : -1, dy: 0, speed: 62 + level * 7 + i * 6, kind: i % 3 };
  });
  return {
    grid, px: C * 1.5, py: C * 1.5, bombs: [], flames: [], enemies, powerups,
    door: null, maxBombs: 1, range: 2, speedBoost: 0,
    score, lives, level, invincible: 1.5, timeLeft: 180,
  };
}
const doorHidden = new WeakMap<State, [number, number]>();

export default function MazeBomber() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh(1, 0, 3));
  const keysRef = useRef<Set<string>>(new Set());
  const touchDir = useRef<[number, number]>([0, 0]);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, enemies: 3, time: 180 });
  const { best, submit } = useHighScore('maze-bomber');

  const newLevel = (level: number, score: number, lives: number) => {
    const s = fresh(level, score, lives);
    // re-derive hidden door: first soft cell recorded during fresh is lost;
    // pick a soft cell now and remember it.
    const soft: [number, number][] = [];
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (s.grid[idx(x, y)] === 2) soft.push([x, y]);
    doorHidden.set(s, soft[Math.floor(Math.random() * soft.length)] ?? [COLS - 2, ROWS - 2]);
    stateRef.current = s;
  };
  const start = () => { newLevel(1, 0, 3); setHud({ score: 0, lives: 3, level: 1, enemies: 3, time: 180 }); setPhase('playing'); };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    keysRef.current.add(k);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === ' ' || k === 'x') dropBomb();
  }, [phase]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const dropBomb = () => {
    if (phase !== 'playing') return;
    const s = stateRef.current;
    const gx = Math.floor(s.px / C), gy = Math.floor(s.py / C);
    if (s.bombs.length >= s.maxBombs || s.bombs.some((b) => b.x === gx && b.y === gy)) return;
    s.bombs.push({ x: gx, y: gy, t: 2.2, range: s.range });
    sfx.click();
  };

  const solid = (s: State, gx: number, gy: number, ignoreBombAt?: [number, number]) => {
    if (gx < 0 || gy < 0 || gx >= COLS || gy >= ROWS) return true;
    if (s.grid[idx(gx, gy)] !== 0) return true;
    return s.bombs.some((b) => b.x === gx && b.y === gy && !(ignoreBombAt && b.x === ignoreBombAt[0] && b.y === ignoreBombAt[1]));
  };
  const canStand = (s: State, x: number, y: number, r: number, ignoreBombAt?: [number, number]) => {
    for (const [ox, oy] of [[-r, -r], [r, -r], [-r, r], [r, r]] as const) {
      if (solid(s, Math.floor((x + ox) / C), Math.floor((y + oy) / C), ignoreBombAt)) return false;
    }
    return true;
  };

  const explode = (s: State, bomb: Bomb) => {
    const cells: [number, number][] = [[bomb.x, bomb.y]];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      for (let i = 1; i <= bomb.range; i++) {
        const x = bomb.x + dx * i, y = bomb.y + dy * i;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) break;
        const cell = s.grid[idx(x, y)];
        if (cell === 1) break;
        cells.push([x, y]);
        if (cell === 2) {
          s.grid[idx(x, y)] = 0; s.score += 10;
          const hidden = doorHidden.get(s);
          if (hidden && hidden[0] === x && hidden[1] === y) s.door = [x, y];
          break;
        }
      }
    }
    for (const [x, y] of cells) s.flames.push({ x, y, t: 0.55 });
    // chain reactions
    for (const other of s.bombs) {
      if (other !== bomb && other.t > 0.12 && cells.some(([x, y]) => x === other.x && y === other.y)) other.t = 0.12;
    }
    sfx.hit();
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.timeLeft -= dt;
    s.invincible = Math.max(0, s.invincible - dt);
    // movement with corner assist
    let dx = 0, dy = 0;
    if (keysRef.current.has('arrowleft') || keysRef.current.has('a')) dx = -1;
    else if (keysRef.current.has('arrowright') || keysRef.current.has('d')) dx = 1;
    else if (keysRef.current.has('arrowup') || keysRef.current.has('w')) dy = -1;
    else if (keysRef.current.has('arrowdown') || keysRef.current.has('s')) dy = 1;
    else { [dx, dy] = touchDir.current; }
    const speed = 168 + s.speedBoost;
    const myBomb: [number, number] = [Math.floor(s.px / C), Math.floor(s.py / C)];
    if (dx !== 0 || dy !== 0) {
      // align to corridor centre on the perpendicular axis
      if (dx !== 0) { const cy = (Math.floor(s.py / C) + 0.5) * C; s.py += Math.sign(cy - s.py) * Math.min(Math.abs(cy - s.py), speed * dt); }
      else { const cx = (Math.floor(s.px / C) + 0.5) * C; s.px += Math.sign(cx - s.px) * Math.min(Math.abs(cx - s.px), speed * dt); }
      const nx = s.px + dx * speed * dt, ny = s.py + dy * speed * dt;
      if (canStand(s, nx, ny, 15, myBomb)) { s.px = nx; s.py = ny; }
    }
    // bombs
    for (const b of s.bombs) b.t -= dt;
    const exploding = s.bombs.filter((b) => b.t <= 0);
    s.bombs = s.bombs.filter((b) => b.t > 0);
    for (const b of exploding) explode(s, b);
    for (const f of s.flames) f.t -= dt;
    s.flames = s.flames.filter((f) => f.t > 0);
    const inFlame = (x: number, y: number) => s.flames.some((f) => f.x === Math.floor(x / C) && f.y === Math.floor(y / C));
    // enemies: wander, chase when close (kind 2), avoid flames a bit
    for (const en of s.enemies) {
      const gx = Math.floor(en.x / C), gy = Math.floor(en.y / C);
      const atCentre = Math.abs(en.x - (gx + 0.5) * C) < 4 && Math.abs(en.y - (gy + 0.5) * C) < 4;
      if (atCentre) {
        en.x = (gx + 0.5) * C; en.y = (gy + 0.5) * C;
        const options = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).filter(([ox, oy]) => !solid(s, gx + ox, gy + oy));
        if (options.length) {
          const distToPlayer = Math.hypot(s.px - en.x, s.py - en.y);
          let pick: readonly [number, number];
          if (en.kind === 2 && distToPlayer < C * 4.5 && Math.random() < 0.75) {
            pick = [...options].sort((a, b) =>
              Math.hypot(s.px - (gx + a[0]) * C, s.py - (gy + a[1]) * C) - Math.hypot(s.px - (gx + b[0]) * C, s.py - (gy + b[1]) * C))[0];
          } else {
            const forward = options.find(([ox, oy]) => ox === en.dx && oy === en.dy);
            pick = forward && Math.random() < 0.65 ? forward : options[Math.floor(Math.random() * options.length)];
          }
          [en.dx, en.dy] = pick;
        } else { en.dx = -en.dx; en.dy = -en.dy; }
      }
      const nx = en.x + en.dx * en.speed * dt, ny = en.y + en.dy * en.speed * dt;
      if (canStand(s, nx, ny, 14)) { en.x = nx; en.y = ny; }
      else { en.dx = -en.dx; en.dy = -en.dy; }
    }
    const before = s.enemies.length;
    s.enemies = s.enemies.filter((en) => !inFlame(en.x, en.y));
    if (s.enemies.length < before) { s.score += 100 * (before - s.enemies.length); sfx.score(); }
    // power-ups
    const pgx = Math.floor(s.px / C), pgy = Math.floor(s.py / C);
    const pu = s.powerups.get(key(pgx, pgy));
    if (pu && s.grid[idx(pgx, pgy)] === 0) {
      s.powerups.delete(key(pgx, pgy));
      if (pu === '💣') s.maxBombs = Math.min(5, s.maxBombs + 1);
      if (pu === '🔥') s.range = Math.min(6, s.range + 1);
      if (pu === '👟') s.speedBoost = Math.min(70, s.speedBoost + 35);
      s.score += 50; sfx.score();
    }
    // death / win
    const touched = s.enemies.some((en) => Math.hypot(en.x - s.px, en.y - s.py) < 30);
    if ((inFlame(s.px, s.py) || touched || s.timeLeft <= 0) && s.invincible <= 0) {
      s.lives -= 1; sfx.over();
      if (s.lives <= 0) { submit(s.score); setPhase('over'); }
      else newLevel(s.level, s.score, s.lives);
    } else if (s.door && s.enemies.length === 0 && pgx === s.door[0] && pgy === s.door[1]) {
      s.score += 200 + Math.max(0, Math.round(s.timeLeft));
      sfx.win();
      newLevel(s.level + 1, s.score, Math.min(5, s.lives + (s.level % 3 === 0 ? 1 : 0)));
    }
    const cur = stateRef.current;
    setHud((h) => {
      const next = { score: cur.score, lives: cur.lives, level: cur.level, enemies: cur.enemies.length, time: Math.max(0, Math.ceil(cur.timeLeft)) };
      return JSON.stringify(h) !== JSON.stringify(next) ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    ctx.fillStyle = '#14532d'; ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const cell = s.grid[idx(x, y)];
      if (cell === 1) { ctx.fillStyle = '#475569'; ctx.fillRect(x * C + 1, y * C + 1, C - 2, C - 2); ctx.fillStyle = '#64748b'; ctx.fillRect(x * C + 5, y * C + 5, C - 10, 8); }
      else if (cell === 2) { ctx.fillStyle = '#b45309'; ctx.fillRect(x * C + 1, y * C + 1, C - 2, C - 2); ctx.strokeStyle = '#92400e'; ctx.strokeRect(x * C + 6, y * C + 6, C - 12, C - 12); }
      else if ((x + y) % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.fillRect(x * C, y * C, C, C); }
    }
    ctx.font = '26px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (s.door) ctx.fillText(s.enemies.length === 0 ? '🚪' : '🔒', s.door[0] * C + C / 2, s.door[1] * C + C / 2);
    for (const [k, pu] of s.powerups) {
      const [x, y] = k.split(',').map(Number);
      if (s.grid[idx(x, y)] === 0) ctx.fillText(pu, x * C + C / 2, y * C + C / 2);
    }
    for (const f of s.flames) {
      ctx.fillStyle = `rgba(249,115,22,${0.55 + f.t})`;
      ctx.fillRect(f.x * C + 2, f.y * C + 2, C - 4, C - 4);
      ctx.fillStyle = 'rgba(253,224,71,.9)';
      ctx.fillRect(f.x * C + 10, f.y * C + 10, C - 20, C - 20);
    }
    for (const b of s.bombs) {
      const pulse = 1 + Math.sin(performance.now() / (b.t < 0.6 ? 45 : 120)) * 0.12;
      ctx.font = `${Math.round(30 * pulse)}px serif`;
      ctx.fillText('💣', b.x * C + C / 2, b.y * C + C / 2);
    }
    ctx.font = '30px serif';
    for (const en of s.enemies) ctx.fillText(['👾', '👹', '🤖'][en.kind], en.x, en.y);
    if (!(s.invincible > 0 && Math.floor(performance.now() / 140) % 2 === 0)) ctx.fillText('🧑‍🚀', s.px, s.py);
  };
  useEffect(() => { draw(); }, [phase]);

  const pad = (dx: number, dy: number, label: string) => (
    <button type="button" aria-label={`Move ${label}`} className="btn-secondary !px-4 !py-2.5 text-lg select-none"
      onPointerDown={(e) => { e.preventDefault(); touchDir.current = [dx, dy]; }}
      onPointerUp={() => { touchDir.current = [0, 0]; }} onPointerLeave={() => { touchDir.current = [0, 0]; }}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Best', Math.max(best, hud.score)], ['Enemies', hud.enemies], ['Time', `${hud.time}s`], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '0'], ['Level', hud.level]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[660px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="maze-bomber-board" data-score={hud.score}
          className="w-full touch-none rounded-xl shadow-lg" role="img" aria-label="Maze Bomber board" />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Game over — ${hud.score} pts` : '💣 Maze Bomber'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        {pad(-1, 0, '◀')}
        <span className="flex flex-col gap-2">{pad(0, -1, '▲')}{pad(0, 1, '▼')}</span>
        {pad(1, 0, '▶')}
        <button type="button" className="btn-primary !px-5 !py-3" onClick={dropBomb}>💣 Bomb</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Arrows/WASD or pad to move, Space/X or Bomb button to drop. Blast all enemies, find the hidden door under a soft block, and escape. Mind your own flames!</p>
    </div>
  );
}
