import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Dig Dug-style: tunnel through the dirt, inflate Pookas and fire-
// breathing Fygars with your pump, and drop rocks on them for bonuses.
const COLS = 15, ROWS = 11, CELL = 48, W = COLS * CELL, H = ROWS * CELL;
type Phase = 'ready' | 'play' | 'paused' | 'over';
interface Enemy { x: number; y: number; kind: 'pooka' | 'fygar'; inflate: number; t: number; fireT: number; ghost: boolean }
interface Rock { c: number; r: number; falling: number; done: boolean }
interface S {
  phase: Phase; dirt: boolean[]; px: number; py: number; dir: [number, number];
  keys: Set<string>; pump: number; enemies: Enemy[]; rocks: Rock[];
  score: number; lives: number; level: number; kills: number; dug: number; msg: string; veg: boolean;
}
const idx = (c: number, r: number) => r * COLS + c;
function fresh(level = 1, score = 0, lives = 3): S {
  const dirt = Array(COLS * ROWS).fill(true);
  // starter tunnels
  for (let c = 5; c <= 9; c++) dirt[idx(c, 5)] = false;
  for (let r = 3; r <= 7; r++) dirt[idx(7, r)] = false;
  const spots: [number, number][] = [[2, 2], [12, 2], [2, 8], [12, 8], [7, 1], [7, 9]];
  const n = Math.min(3 + level, 6);
  return {
    phase: 'play', dirt, px: 7.5, py: 5.5, dir: [1, 0], keys: new Set(), pump: 0,
    enemies: spots.slice(0, n).map(([c, r], i) => ({ x: c + 0.5, y: r + 0.5, kind: i % 2 ? 'fygar' : 'pooka', inflate: 0, t: Math.random(), fireT: 2 + i, ghost: false })),
    rocks: [{ c: 4, r: 2, falling: 0, done: false }, { c: 10, r: 7, falling: 0, done: false }],
    score, lives, level, kills: 0, dug: 0, veg: false,
    msg: `Level ${level}: dig tunnels and pump enemies until they pop! Drop rocks for big points.`,
  };
}

export default function DigDug() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('dig-dug');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  const die = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `${why} Game over — score ${cur.score}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.px = 7.5; cur.py = 5.5;
      cur.msg = `${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
    }
    sync();
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = cur.keys;
    let dx = 0, dy = 0;
    if (k.has('arrowleft') || k.has('a')) dx = -1;
    else if (k.has('arrowright') || k.has('d')) dx = 1;
    else if (k.has('arrowup') || k.has('w')) dy = -1;
    else if (k.has('arrowdown') || k.has('s')) dy = 1;
    const pumping = k.has(' ') || k.has('x');
    if ((dx || dy) && !pumping) {
      cur.dir = [dx, dy];
      const speed = 3.4;
      // snap to corridor centre on the perpendicular axis
      if (dx) cur.py += (Math.floor(cur.py) + 0.5 - cur.py) * Math.min(1, dt * 10);
      if (dy) cur.px += (Math.floor(cur.px) + 0.5 - cur.px) * Math.min(1, dt * 10);
      cur.px = Math.max(0.5, Math.min(COLS - 0.5, cur.px + dx * speed * dt));
      cur.py = Math.max(0.5, Math.min(ROWS - 0.5, cur.py + dy * speed * dt));
      const c = Math.floor(cur.px), r = Math.floor(cur.py);
      if (cur.dirt[idx(c, r)]) { cur.dirt[idx(c, r)] = false; cur.dug++; cur.score += 10; }
    }
    // pump
    cur.pump = pumping ? Math.min(3, cur.pump + dt * 9) : 0;
    if (pumping) {
      for (const e of cur.enemies) {
        const along = (e.x - cur.px) * cur.dir[0] + (e.y - cur.py) * cur.dir[1];
        const side = Math.abs((e.x - cur.px) * cur.dir[1] - (e.y - cur.py) * cur.dir[0]);
        if (along > 0.3 && along <= cur.pump + 0.4 && side < 0.55) {
          e.inflate += dt * 1.7;
          if (e.inflate >= 1) {
            e.inflate = 99; cur.kills++;
            const pts = e.kind === 'fygar' ? 400 : 200;
            cur.score += pts; cur.msg = `💥 ${e.kind === 'fygar' ? 'Fygar' : 'Pooka'} popped! +${pts}`;
            sfx.score();
          }
        }
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.inflate < 90);
    for (const e of cur.enemies) {
      if (e.inflate > 0) e.inflate = Math.max(0, e.inflate - dt * 0.25);
      e.t += dt; e.fireT -= dt;
      const ec = Math.floor(e.x), er = Math.floor(e.y);
      e.ghost = cur.dirt[idx(Math.max(0, Math.min(COLS - 1, ec)), Math.max(0, Math.min(ROWS - 1, er)))];
      if (e.inflate < 0.55) {
        const sp = (e.ghost ? 0.55 : 1.25) * (1 + cur.level * 0.06);
        const vx = cur.px - e.x, vy = cur.py - e.y;
        const len = Math.hypot(vx, vy) || 1;
        // move axis-dominant so they follow tunnels believably
        if (Math.abs(vx) > Math.abs(vy)) e.x += Math.sign(vx) * sp * dt;
        else e.y += Math.sign(vy) * sp * dt;
        e.x = Math.max(0.5, Math.min(COLS - 0.5, e.x));
        e.y = Math.max(0.5, Math.min(ROWS - 0.5, e.y));
        void len;
      }
      if (Math.hypot(e.x - cur.px, e.y - cur.py) < 0.62 && e.inflate < 0.4) { die(cur, e.kind === 'fygar' ? '🐲 The Fygar caught you!' : '👓 A Pooka caught you!'); return; }
      // fygar fire: horizontal flame when roughly level
      if (e.kind === 'fygar' && e.fireT <= 0) {
        e.fireT = 3.2;
        if (Math.abs(e.y - cur.py) < 0.6 && Math.abs(e.x - cur.px) < 3.4 && e.inflate === 0) { die(cur, '🔥 Fygar flame roasted you!'); return; }
      }
    }
    // rocks fall when tunnel dug beneath
    for (const rock of cur.rocks) {
      if (rock.done) continue;
      if (rock.falling === 0 && rock.r + 1 < ROWS && !cur.dirt[idx(rock.c, rock.r + 1)]) rock.falling = 0.001;
      if (rock.falling > 0) {
        rock.falling += dt * 5;
        const ry = rock.r + rock.falling;
        for (const e of cur.enemies) {
          if (Math.abs(e.x - (rock.c + 0.5)) < 0.7 && Math.abs(e.y - (ry + 0.5)) < 0.7) {
            e.inflate = 99; cur.kills++; cur.score += 1000; cur.msg = '🪨 Rock crush! +1000'; sfx.score();
          }
        }
        cur.enemies = cur.enemies.filter((e) => e.inflate < 90);
        if (Math.abs(cur.px - (rock.c + 0.5)) < 0.6 && Math.abs(cur.py - (ry + 0.5)) < 0.6) { die(cur, '🪨 The rock crushed you!'); rock.done = true; return; }
        if (rock.r + Math.floor(rock.falling) + 1 >= ROWS || cur.dirt[idx(rock.c, Math.min(ROWS - 1, rock.r + Math.floor(rock.falling) + 1))]) {
          rock.r += Math.floor(rock.falling); rock.falling = 0; rock.done = true;
          cur.dirt[idx(rock.c, rock.r)] = false;
        }
      }
    }
    if (!cur.veg && cur.kills >= 2) { cur.veg = true; cur.msg = '🥕 A bonus vegetable appeared in the centre!'; }
    if (cur.veg && Math.hypot(cur.px - 7.5, cur.py - 5.5) < 0.7) { cur.veg = false; cur.score += 500; cur.msg = '🥕 Vegetable bonus +500!'; sfx.score(); }
    if (cur.enemies.length === 0) {
      const next = fresh(cur.level + 1, cur.score + 500, cur.lives);
      next.kills = cur.kills; next.dug = cur.dug;
      next.msg = `🎉 Level clear! +500. Level ${next.level} — more monsters!`;
      sRef.current = next; sfx.win();
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const strata = ['#f59e0b', '#d97706', '#b45309', '#92400e', '#78350f'];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      g.fillStyle = cur.dirt[idx(c, r)] ? strata[Math.min(4, Math.floor(r / 2.4))] : '#1c1917';
      g.fillRect(c * CELL, r * CELL, CELL, CELL);
      if (cur.dirt[idx(c, r)]) { g.fillStyle = '#00000022'; g.fillRect(c * CELL + ((c * 7 + r * 13) % 30), r * CELL + ((c * 11 + r * 5) % 30), 7, 5); }
    }
    g.font = '30px serif'; g.textAlign = 'center';
    for (const rock of cur.rocks) if (!rock.done) g.fillText('🪨', (rock.c + 0.5) * CELL, (rock.r + rock.falling + 0.72) * CELL);
    if (cur.veg) g.fillText('🥕', 7.5 * CELL, 5.72 * CELL);
    for (const e of cur.enemies) {
      const size = 30 + e.inflate * 26;
      g.font = `${size}px serif`;
      g.globalAlpha = e.ghost ? 0.55 : 1;
      g.fillText(e.kind === 'fygar' ? '🐲' : '👓', e.x * CELL, e.y * CELL + size / 3);
      g.globalAlpha = 1;
      if (e.kind === 'fygar' && e.fireT < 0.45 && e.inflate === 0) {
        g.font = '26px serif';
        const dirn = cur.px >= e.x ? 1 : -1;
        for (let i = 1; i <= 3; i++) g.fillText('🔥', (e.x + dirn * i * 0.8) * CELL, e.y * CELL + 9);
      }
    }
    if (cur.pump > 0) {
      g.strokeStyle = '#f8fafc'; g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cur.px * CELL, cur.py * CELL);
      g.lineTo((cur.px + cur.dir[0] * cur.pump) * CELL, (cur.py + cur.dir[1] * cur.pump) * CELL);
      g.stroke();
      g.font = '22px serif';
      g.fillText('🎈', (cur.px + cur.dir[0] * cur.pump) * CELL, (cur.py + cur.dir[1] * cur.pump) * CELL + 8);
    }
    g.font = '34px serif';
    g.fillText('⛏️', cur.px * CELL, cur.py * CELL + 12);
    g.textAlign = 'left';
  };
  useEffect(draw);

  const press = (key: string, down: boolean) => { if (down) s.keys.add(key); else s.keys.delete(key); };
  const pad = (label: string, key: string) => (
    <button type="button" className="btn-secondary" onPointerDown={() => press(key, true)} onPointerUp={() => press(key, false)} onPointerLeave={() => press(key, false)}>{label}</button>
  );
  return (
    <div data-testid="dig-dug-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-dug={s.dug} data-lives={s.lives} data-level={s.level} data-enemies={s.enemies.length}>
      <Hud items={[['Score', s.score], ['Best', best], ['Level', s.level], ['Monsters', s.enemies.length], ['Lives', '⛏️'.repeat(Math.max(0, s.lives)) || '—']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {pad('◀', 'arrowleft')}{pad('▲', 'arrowup')}{pad('▼', 'arrowdown')}{pad('▶', 'arrowright')}
        <button type="button" className="btn-primary" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)} onPointerLeave={() => press(' ', false)}>🎈 Pump</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD dig · hold Space to inflate monsters · dig under 🪨 rocks to drop them.</p>
    </div>
  );
}
