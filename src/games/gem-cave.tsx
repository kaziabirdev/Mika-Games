import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Gem Cave (Boulder Dash style): dig through dirt, collect the gem quota to
// open the exit, dodge falling boulders and fireflies. Boulders and gems obey
// gravity and roll off piles; you can push boulders sideways.
const COLS = 20, ROWS = 13, T = 38, W = COLS * T, H = ROWS * T;
type Tile = 'steel' | 'brick' | 'dirt' | 'empty' | 'boulder' | 'gem' | 'exit' | 'exitOpen';
interface Enemy { x: number; y: number; dir: number } // 0 up 1 right 2 down 3 left
interface State {
  grid: Tile[]; falling: Set<number>; px: number; py: number; enemies: Enemy[];
  score: number; lives: number; level: number; gems: number; quota: number;
  time: number; moveCd: number; physCd: number; enemyCd: number; msg: string; msgTimer: number;
}
const idx = (x: number, y: number) => y * COLS + x;
const DIRS = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];

function makeLevel(level: number, score: number, lives: number): State {
  const grid: Tile[] = new Array(COLS * ROWS).fill('dirt');
  for (let x = 0; x < COLS; x++) { grid[idx(x, 0)] = 'steel'; grid[idx(x, ROWS - 1)] = 'steel'; }
  for (let y = 0; y < ROWS; y++) { grid[idx(0, y)] = 'steel'; grid[idx(COLS - 1, y)] = 'steel'; }
  const rand = (n: number) => Math.floor(Math.random() * n);
  const place = (tile: Tile, count: number) => {
    let placed = 0, guard = 0;
    while (placed < count && guard++ < 600) {
      const x = 1 + rand(COLS - 2), y = 1 + rand(ROWS - 2);
      if (grid[idx(x, y)] !== 'dirt') continue;
      if (Math.abs(x - 1) + Math.abs(y - 1) <= 2) continue; // keep spawn clear
      grid[idx(x, y)] = tile; placed++;
    }
  };
  place('brick', 14 + level * 2);
  place('boulder', 16 + level * 3);
  const quota = 8 + level * 2;
  place('gem', quota + 8);
  grid[idx(1, 1)] = 'empty'; grid[idx(2, 1)] = 'empty'; grid[idx(1, 2)] = 'empty';
  grid[idx(COLS - 2, ROWS - 2)] = 'exit';
  grid[idx(COLS - 3, ROWS - 2)] = 'dirt'; grid[idx(COLS - 2, ROWS - 3)] = 'dirt';
  const enemies: Enemy[] = [];
  const enemyCount = Math.min(2 + level, 6);
  let guard = 0;
  while (enemies.length < enemyCount && guard++ < 400) {
    const x = 3 + rand(COLS - 5), y = 2 + rand(ROWS - 4);
    if (grid[idx(x, y)] !== 'dirt') continue;
    grid[idx(x, y)] = 'empty';
    enemies.push({ x, y, dir: rand(4) });
  }
  return {
    grid, falling: new Set(), px: 1, py: 1, enemies, score, lives, level,
    gems: 0, quota, time: 150, moveCd: 0, physCd: 0, enemyCd: 0,
    msg: `Level ${level}: collect ${quota} gems!`, msgTimer: 2.4,
  };
}

export default function GemCave() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(makeLevel(1, 0, 3));
  const keysRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, gems: 0, quota: 10, time: 150 });
  const { best, submit } = useHighScore('gem-cave');

  const start = () => { stateRef.current = makeLevel(1, 0, 3); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow')) e.preventDefault();
    keysRef.current.add(k);
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.msgTimer = Math.max(0, s.msgTimer - dt);
    s.time -= dt;
    if (s.time <= 0) { die(s, 'Out of time!'); }
    s.moveCd -= dt; s.physCd -= dt; s.enemyCd -= dt;

    // Player step movement
    if (s.moveCd <= 0 && phase === 'playing') {
      const keys = keysRef.current;
      let d: { x: number; y: number } | null = null;
      if (keys.has('arrowleft') || keys.has('a')) d = DIRS[3];
      else if (keys.has('arrowright') || keys.has('d')) d = DIRS[1];
      else if (keys.has('arrowup') || keys.has('w')) d = DIRS[0];
      else if (keys.has('arrowdown') || keys.has('s')) d = DIRS[2];
      if (d) {
        s.moveCd = 0.115;
        const nx = s.px + d.x, ny = s.py + d.y;
        const tile = s.grid[idx(nx, ny)];
        if (tile === 'empty' || tile === 'dirt') {
          if (tile === 'dirt') s.score += 1;
          s.grid[idx(nx, ny)] = 'empty'; s.px = nx; s.py = ny;
        } else if (tile === 'gem') {
          s.grid[idx(nx, ny)] = 'empty'; s.px = nx; s.py = ny;
          s.gems++; s.score += 25; sfx.eat();
          if (s.gems === s.quota) {
            const ei = s.grid.indexOf('exit');
            if (ei >= 0) s.grid[ei] = 'exitOpen';
            s.msg = 'Exit is open — escape! 🚪'; s.msgTimer = 2.4; sfx.score();
          }
        } else if (tile === 'exitOpen') {
          const bonus = Math.floor(s.time) * 5;
          const next = makeLevel(s.level + 1, s.score + bonus, s.lives);
          next.msg = `Level ${s.level} clear! Time bonus +${bonus}`; next.msgTimer = 2.6;
          stateRef.current = next; sfx.win();
        } else if (tile === 'boulder' && d.y === 0 && !s.falling.has(idx(nx, ny))) {
          const bx = nx + d.x;
          if (s.grid[idx(bx, ny)] === 'empty' && Math.random() < 0.75) {
            s.grid[idx(bx, ny)] = 'boulder'; s.grid[idx(nx, ny)] = 'empty';
            s.px = nx; s.py = ny; sfx.click();
          }
        }
        // Walked into an enemy?
        if (stateRef.current === s && s.enemies.some((e) => e.x === s.px && e.y === s.py)) die(s, 'Caught by a firefly!');
      }
    }

    const cur = stateRef.current;
    // Gravity tick
    if (cur.physCd <= 0) {
      cur.physCd = 0.11;
      physics(cur);
    }
    // Enemy tick (left-hand wall follower through empty cells)
    if (cur.enemyCd <= 0) {
      cur.enemyCd = Math.max(0.14, 0.26 - cur.level * 0.015);
      for (const e of cur.enemies) {
        const order = [(e.dir + 3) % 4, e.dir, (e.dir + 1) % 4, (e.dir + 2) % 4];
        for (const nd of order) {
          const nx = e.x + DIRS[nd].x, ny = e.y + DIRS[nd].y;
          if (cur.grid[idx(nx, ny)] === 'empty' && !(nx === cur.px && ny === cur.py)) {
            e.x = nx; e.y = ny; e.dir = nd; break;
          }
        }
        if (Math.abs(e.x - cur.px) + Math.abs(e.y - cur.py) === 0) die(cur, 'Caught by a firefly!');
        // Adjacent fireflies are dangerous too (classic rule) — only same cell kills here for fairness.
      }
    }

    function physics(st: State) {
      const newFalling = new Set<number>();
      for (let y = ROWS - 2; y >= 1; y--) {
        for (let x = 1; x < COLS - 1; x++) {
          const i = idx(x, y);
          const tile = st.grid[i];
          if (tile !== 'boulder' && tile !== 'gem') continue;
          const below = idx(x, y + 1);
          const wasFalling = st.falling.has(i);
          const crushIdx = wasFalling ? st.enemies.findIndex((e) => e.x === x && e.y === y + 1) : -1;
          if (crushIdx >= 0) {
            st.enemies.splice(crushIdx, 1);
            st.score += 250; st.msg = 'Firefly crushed! +250 💎'; st.msgTimer = 1.6; sfx.score();
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const gx = x + dx, gy = y + 1 + dy;
              if (gx > 0 && gy > 0 && gx < COLS - 1 && gy < ROWS - 1 && st.grid[idx(gx, gy)] === 'dirt') st.grid[idx(gx, gy)] = 'gem';
            }
            if (st.grid[below] === 'empty') { st.grid[below] = tile; st.grid[i] = 'empty'; newFalling.add(below); }
          } else if (st.grid[below] === 'empty' && !(x === st.px && y + 1 === st.py)) {
            st.grid[below] = tile; st.grid[i] = 'empty'; newFalling.add(below);
          } else if (wasFalling && x === st.px && y + 1 === st.py) {
            die(st, 'Crushed by a boulder!');
            return;
          } else if (wasFalling) {
            // Landed: check enemy crush
            const ei = st.enemies.findIndex((e) => e.x === x && e.y === y + 1);
            if (ei >= 0) {
              st.enemies.splice(ei, 1);
              st.score += 250; st.msg = 'Firefly crushed! +250 💎'; st.msgTimer = 1.6; sfx.score();
              for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const gx = x + dx, gy = y + 1 + dy;
                if (gx > 0 && gy > 0 && gx < COLS - 1 && gy < ROWS - 1 && st.grid[idx(gx, gy)] === 'dirt') st.grid[idx(gx, gy)] = 'gem';
              }
            }
          } else {
            // Roll off round surfaces
            const under = st.grid[below];
            if (under === 'boulder' || under === 'gem' || under === 'brick') {
              for (const side of [-1, 1]) {
                const sx = x + side;
                if (st.grid[idx(sx, y)] === 'empty' && st.grid[idx(sx, y + 1)] === 'empty' && !(sx === st.px && y === st.py)) {
                  st.grid[idx(sx, y)] = tile; st.grid[i] = 'empty'; newFalling.add(idx(sx, y));
                  break;
                }
              }
            }
          }
        }
      }
      st.falling = newFalling;
    }

    function die(st: State, why: string) {
      if (phase !== 'playing') return;
      st.lives--; sfx.hit();
      if (st.lives <= 0) { submit(st.score); sfx.over(); setPhase('over'); }
      else {
        const fresh = makeLevel(st.level, st.score, st.lives);
        fresh.msg = `${why} ${st.lives} ${st.lives === 1 ? 'life' : 'lives'} left.`; fresh.msgTimer = 2.2;
        stateRef.current = fresh;
      }
    }

    const after = stateRef.current;
    setHud((h) => {
      const next = { score: after.score, lives: after.lives, level: after.level, gems: after.gems, quota: after.quota, time: Math.max(0, Math.ceil(after.time)) };
      return JSON.stringify(h) !== JSON.stringify(next) ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, W, H);
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const tile = s.grid[idx(x, y)];
        const cx = x * T + T / 2, cy = y * T + T / 2;
        if (tile === 'dirt') { ctx.fillStyle = '#92400e'; ctx.fillRect(x * T, y * T, T, T); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x * T + 8, y * T + 10, 5, 5); ctx.fillRect(x * T + 24, y * T + 24, 5, 5); }
        else if (tile === 'steel') { ctx.fillStyle = '#475569'; ctx.fillRect(x * T, y * T, T, T); ctx.fillStyle = '#64748b'; ctx.fillRect(x * T + 3, y * T + 3, T - 6, T - 6); }
        else if (tile === 'brick') ctx.fillText('🧱', cx, cy);
        else if (tile === 'boulder') ctx.fillText('🪨', cx, cy);
        else if (tile === 'gem') ctx.fillText('💎', cx, cy);
        else if (tile === 'exit') { ctx.globalAlpha = 0.45; ctx.fillText('🚪', cx, cy); ctx.globalAlpha = 1; }
        else if (tile === 'exitOpen') { ctx.fillStyle = 'rgba(34,197,94,.35)'; ctx.fillRect(x * T, y * T, T, T); ctx.fillText('🚪', cx, cy); }
      }
    }
    for (const e of s.enemies) ctx.fillText('🔥', e.x * T + T / 2, e.y * T + T / 2);
    ctx.fillText('🧑‍🚀', s.px * T + T / 2, s.py * T + T / 2);
    if (s.msgTimer > 0 && s.msg) {
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.font = 'bold 17px system-ui';
      const w = ctx.measureText(s.msg).width + 44;
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 10, w, 36, 18); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(s.msg, W / 2, 29);
    }
  };
  useEffect(() => { draw(); }, [phase]);

  const pad = (label: string, key: string) => (
    <button type="button" aria-label={`Move ${label}`} className="btn-secondary !px-4 !py-3 text-lg touch-none select-none"
      onPointerDown={(e) => { e.preventDefault(); keysRef.current.add(key); }}
      onPointerUp={() => keysRef.current.delete(key)} onPointerLeave={() => keysRef.current.delete(key)}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Gems', `${hud.gems}/${hud.quota}`], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '—'], ['Level', hud.level], ['Time', `${hud.time}s`], ['Best', best]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="gem-cave-board" data-gems={hud.gems} data-score={hud.score}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Gem Cave board. Dig, collect gems, reach the exit." />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Game over — score ${hud.score}` : '💎 Gem Cave'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1 justify-center sm:hidden" style={{ width: 180, marginInline: 'auto' }}>
        <span />{pad('▲', 'arrowup')}<span />
        {pad('◀', 'arrowleft')}{pad('▼', 'arrowdown')}{pad('▶', 'arrowright')}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Dig with arrows/WASD. Collect the gem quota to open the exit (bottom right). Boulders fall and roll — never dig straight under one! Push boulders sideways, crush fireflies for +250.</p>
    </div>
  );
}
