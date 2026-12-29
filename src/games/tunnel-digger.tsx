import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Tunnel Digger (Dig Dug style): dig tunnels through dirt, pump monsters full
// of air until they pop, drop rocks on them, grab the bonus vegetable.
// Monsters hunt through tunnels and sometimes phase through dirt.
const COLS = 15, ROWS = 11, T = 48, W = COLS * T, H = ROWS * T;
type Dir = { x: number; y: number };
interface Enemy { x: number; y: number; dir: Dir; inflate: number; phase: number; kind: number; speed: number; dead: boolean }
interface Rock { cx: number; cy: number; y: number; state: 'rest' | 'shake' | 'fall' | 'gone'; timer: number }
interface State {
  dirt: boolean[]; px: number; py: number; facing: Dir; enemies: Enemy[]; rocks: Rock[];
  score: number; lives: number; level: number; pumpLen: number; pumpTarget: Enemy | null;
  veg: { x: number; y: number; timer: number } | null; vegSpawned: boolean; invincible: number; msg: string; msgTimer: number;
}
const idx = (x: number, y: number) => y * COLS + x;
const center = (c: number) => c * T + T / 2;

function makeLevel(level: number, score: number, lives: number): State {
  const dirt = new Array(COLS * ROWS).fill(true);
  // Surface row open + starting cross tunnel
  for (let x = 0; x < COLS; x++) dirt[idx(x, 0)] = false;
  const sx = 7, sy = 5;
  for (let x = sx - 2; x <= sx + 2; x++) dirt[idx(x, sy)] = false;
  for (let y = sy - 1; y <= sy + 1; y++) dirt[idx(sx, y)] = false;
  const enemyCount = Math.min(4 + level, 8);
  const enemies: Enemy[] = [];
  const spots: [number, number][] = [[2, 2], [12, 2], [2, 8], [12, 8], [7, 2], [3, 5], [11, 5], [7, 9]];
  for (let i = 0; i < enemyCount; i++) {
    const [ex, ey] = spots[i % spots.length];
    dirt[idx(ex, ey)] = false; dirt[idx(ex + 1, ey)] = false;
    enemies.push({ x: center(ex), y: center(ey), dir: { x: 1, y: 0 }, inflate: 0, phase: 0, kind: i % 2, speed: 52 + level * 7 + Math.random() * 14, dead: false });
  }
  const rocks: Rock[] = [];
  const rockSpots: [number, number][] = [[4, 3], [10, 3], [7, 7], [3, 9], [11, 9]];
  for (let i = 0; i < Math.min(3 + Math.floor(level / 2), 5); i++) {
    const [rx, ry] = rockSpots[i];
    dirt[idx(rx, ry)] = false;
    rocks.push({ cx: rx, cy: ry, y: center(ry), state: 'rest', timer: 0 });
  }
  return {
    dirt, px: center(sx), py: center(sy), facing: { x: 1, y: 0 }, enemies, rocks,
    score, lives, level, pumpLen: 0, pumpTarget: null, veg: null, vegSpawned: false,
    invincible: 1.2, msg: `Level ${level} — pop every monster!`, msgTimer: 2.2,
  };
}

export default function TunnelDigger() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(makeLevel(1, 0, 3));
  const keysRef = useRef<Set<string>>(new Set());
  const pumpHeld = useRef(false);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, left: 5 });
  const { best, submit } = useHighScore('tunnel-digger');

  const start = () => { stateRef.current = makeLevel(1, 0, 3); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    keysRef.current.add(k);
    if (k === ' ' || k === 'x') pumpHeld.current = true;
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysRef.current.delete(k);
      if (k === ' ' || k === 'x') pumpHeld.current = false;
    };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.invincible = Math.max(0, s.invincible - dt);
    s.msgTimer = Math.max(0, s.msgTimer - dt);
    const keys = keysRef.current;
    let move: Dir | null = null;
    if (keys.has('arrowleft') || keys.has('a')) move = { x: -1, y: 0 };
    else if (keys.has('arrowright') || keys.has('d')) move = { x: 1, y: 0 };
    else if (keys.has('arrowup') || keys.has('w')) move = { x: 0, y: -1 };
    else if (keys.has('arrowdown') || keys.has('s')) move = { x: 0, y: 1 };

    // Player movement (grid-aligned turning, digs dirt)
    const speed = 150;
    if (move && !s.pumpTarget) {
      s.facing = move;
      // snap to lane when turning
      if (move.x !== 0) s.py += (center(Math.floor(s.py / T)) - s.py) * Math.min(1, dt * 14);
      else s.px += (center(Math.floor(s.px / T)) - s.px) * Math.min(1, dt * 14);
      s.px = Math.max(T / 2, Math.min(W - T / 2, s.px + move.x * speed * dt));
      s.py = Math.max(T / 2, Math.min(H - T / 2, s.py + move.y * speed * dt));
      const cx = Math.floor(s.px / T), cy = Math.floor(s.py / T);
      if (s.dirt[idx(cx, cy)]) { s.dirt[idx(cx, cy)] = false; s.score += 10; }
    }

    // Pump
    if (pumpHeld.current) {
      s.pumpLen = Math.min(3.2 * T, s.pumpLen + dt * 520);
      if (!s.pumpTarget) {
        for (const e of s.enemies) {
          if (e.dead) continue;
          const dx = e.x - s.px, dy = e.y - s.py;
          const along = dx * s.facing.x + dy * s.facing.y;
          const side = Math.abs(dx * s.facing.y - dy * s.facing.x);
          if (along > 10 && along <= s.pumpLen + 14 && side < 26) { s.pumpTarget = e; break; }
        }
      }
      if (s.pumpTarget) {
        const e = s.pumpTarget;
        e.inflate += dt * 1.5;
        if (Math.random() < dt * 6) sfx.click();
        if (e.inflate >= 3) {
          e.dead = true; s.pumpTarget = null; s.pumpLen = 0;
          const pts = 200 + (Math.floor(e.y / T) * 50);
          s.score += pts; s.msg = `Pop! +${pts}`; s.msgTimer = 1.2; sfx.score();
        }
      }
    } else {
      s.pumpLen = Math.max(0, s.pumpLen - dt * 700);
      if (s.pumpTarget) { s.pumpTarget.inflate = Math.max(0, s.pumpTarget.inflate - dt * 2.2); if (s.pumpTarget.inflate <= 0) s.pumpTarget = null; }
    }

    // Rocks
    for (const r of s.rocks) {
      if (r.state === 'rest') {
        const below = r.cy + 1;
        if (below < ROWS && !s.dirt[idx(r.cx, below)]) { r.state = 'shake'; r.timer = 0.55; }
      } else if (r.state === 'shake') {
        r.timer -= dt;
        if (r.timer <= 0) r.state = 'fall';
      } else if (r.state === 'fall') {
        r.y += dt * 340;
        const cy = Math.floor(r.y / T);
        // crush enemies / player in path
        for (const e of s.enemies) {
          if (!e.dead && Math.abs(e.x - center(r.cx)) < 30 && Math.abs(e.y - r.y) < 34) {
            e.dead = true; s.score += 1000; s.msg = 'Rock crush! +1000'; s.msgTimer = 1.4; sfx.score();
          }
        }
        if (s.invincible <= 0 && Math.abs(s.px - center(r.cx)) < 28 && Math.abs(s.py - r.y) < 34) killPlayer(s);
        if (cy >= ROWS - 1 || (cy + 1 < ROWS && s.dirt[idx(r.cx, cy + 1)] && r.y >= center(cy))) {
          r.state = 'gone'; s.dirt[idx(r.cx, Math.min(cy, ROWS - 1))] = true;
        }
      }
    }

    // Enemies
    const alive = s.enemies.filter((e) => !e.dead);
    for (const e of alive) {
      if (e.inflate > 0) { if (s.pumpTarget !== e) e.inflate = Math.max(0, e.inflate - dt * 1.6); continue; }
      const ecx = Math.floor(e.x / T), ecy = Math.floor(e.y / T);
      const inDirt = s.dirt[idx(ecx, ecy)];
      e.phase = Math.max(0, e.phase - dt);
      // Decide to phase through dirt occasionally when far / no tunnel path
      if (!inDirt && e.phase <= 0 && Math.random() < dt * 0.05) e.phase = 2.4;
      const phasing = e.phase > 0 || inDirt;
      // Direction choice at tile centres
      const nearCentre = Math.abs(e.x - center(ecx)) < 5 && Math.abs(e.y - center(ecy)) < 5;
      if (nearCentre) {
        e.x = center(ecx); e.y = center(ecy);
        const options: Dir[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]
          .filter((d) => {
            const nx = ecx + d.x, ny = ecy + d.y;
            if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return false;
            return phasing || !s.dirt[idx(nx, ny)];
          });
        if (options.length) {
          const notBack = options.filter((d) => !(d.x === -e.dir.x && d.y === -e.dir.y));
          const pool = notBack.length ? notBack : options;
          // chase: prefer direction reducing distance to player
          pool.sort((a, b) => {
            const da = Math.hypot(s.px - (e.x + a.x * T), s.py - (e.y + a.y * T));
            const db = Math.hypot(s.px - (e.x + b.x * T), s.py - (e.y + b.y * T));
            return da - db;
          });
          e.dir = Math.random() < 0.78 ? pool[0] : pool[Math.floor(Math.random() * pool.length)];
        }
      }
      const sp = e.speed * (phasing ? 0.42 : 1);
      e.x = Math.max(T / 2, Math.min(W - T / 2, e.x + e.dir.x * sp * dt));
      e.y = Math.max(T / 2, Math.min(H - T / 2, e.y + e.dir.y * sp * dt));
      if (!phasing && s.invincible <= 0 && e.inflate <= 0 && Math.hypot(e.x - s.px, e.y - s.py) < 30) killPlayer(s);
    }

    function killPlayer(st: State) {
      st.lives--; sfx.hit();
      st.pumpTarget = null; st.pumpLen = 0;
      if (st.lives <= 0) { submit(st.score); sfx.over(); setPhase('over'); }
      else {
        st.px = center(7); st.py = center(5); st.invincible = 2;
        st.msg = 'Ouch! Watch the monsters.'; st.msgTimer = 1.6;
      }
    }

    // Vegetable bonus after 2 rocks fall or half enemies gone
    if (!s.vegSpawned && alive.length <= Math.ceil(s.enemies.length / 2)) {
      s.vegSpawned = true;
      s.veg = { x: center(7), y: center(5), timer: 9 };
    }
    if (s.veg) {
      s.veg.timer -= dt;
      if (Math.hypot(s.veg.x - s.px, s.veg.y - s.py) < 34) { s.score += 400; s.msg = 'Bonus veg! +400'; s.msgTimer = 1.4; sfx.score(); s.veg = null; }
      else if (s.veg.timer <= 0) s.veg = null;
    }

    if (alive.length === 0 && phase === 'playing') {
      const next = makeLevel(s.level + 1, s.score + 500, s.lives);
      next.msg = `Level ${s.level} clear! +500`; next.msgTimer = 2.2;
      stateRef.current = next; sfx.win();
    }
    const cur = stateRef.current;
    setHud((h) => {
      const next = { score: cur.score, lives: cur.lives, level: cur.level, left: cur.enemies.filter((e) => !e.dead).length };
      return JSON.stringify(h) !== JSON.stringify(next) ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    // dirt layers
    const layerColors = ['#7dd3fc', '#b45309', '#92400e', '#78350f', '#451a03'];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (s.dirt[idx(x, y)]) {
          ctx.fillStyle = layerColors[Math.min(4, 1 + Math.floor(y / 3))];
          ctx.fillRect(x * T, y * T, T, T);
          ctx.fillStyle = 'rgba(0,0,0,.18)';
          ctx.fillRect(x * T + ((x * 7 + y * 13) % 30) + 6, y * T + ((x * 11 + y * 5) % 30) + 6, 5, 5);
        } else {
          ctx.fillStyle = y === 0 ? '#38bdf8' : '#1c0a00';
          ctx.fillRect(x * T, y * T, T, T);
        }
      }
    }
    ctx.fillStyle = '#22c55e'; ctx.fillRect(0, T - 8, W, 8);
    // veg
    ctx.font = '34px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (s.veg) ctx.fillText('🍆', s.veg.x, s.veg.y);
    // rocks
    for (const r of s.rocks) {
      if (r.state === 'gone') continue;
      const shakeX = r.state === 'shake' ? (Math.random() - 0.5) * 5 : 0;
      ctx.fillText('🪨', center(r.cx) + shakeX, r.y);
    }
    // pump hose
    if (s.pumpLen > 4) {
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.px, s.py);
      const tx = s.pumpTarget ? s.pumpTarget.x : s.px + s.facing.x * s.pumpLen;
      const ty = s.pumpTarget ? s.pumpTarget.y : s.py + s.facing.y * s.pumpLen;
      ctx.lineTo(tx, ty); ctx.stroke();
    }
    // enemies
    for (const e of s.enemies) {
      if (e.dead) continue;
      const ecx = Math.floor(e.x / T), ecy = Math.floor(e.y / T);
      const phasing = s.dirt[idx(ecx, ecy)] || e.phase > 0;
      ctx.globalAlpha = phasing ? 0.45 : 1;
      const size = 36 + e.inflate * 13;
      ctx.font = `${size}px serif`;
      ctx.fillText(e.kind === 0 ? '👹' : '👺', e.x, e.y);
      ctx.globalAlpha = 1;
      if (e.inflate > 0) {
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = 'bold 13px system-ui';
        ctx.fillText('💨'.repeat(Math.ceil(e.inflate)), e.x, e.y - 30);
      }
    }
    // player
    const blink = s.invincible > 0 && Math.floor(performance.now() / 130) % 2 === 0;
    if (!blink) { ctx.font = '36px serif'; ctx.fillText('⛏️', s.px - 8, s.py - 6); ctx.fillText('🧑', s.px + 4, s.py + 6); }
    if (s.msgTimer > 0 && s.msg) {
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      const w = ctx.measureText(s.msg).width + 90;
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 12, w, 36, 18); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui';
      ctx.fillText(s.msg, W / 2, 31);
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
      <Hud items={[['Score', hud.score], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '—'], ['Level', hud.level], ['Monsters left', hud.left], ['Best', best]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="tunnel-digger-board" data-score={hud.score} data-left={hud.left}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Tunnel Digger board. Dig tunnels and pump monsters." />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Game over — score ${hud.score}` : '⛏️ Tunnel Digger'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-4 sm:hidden">
        <div className="grid grid-cols-3 gap-1">
          <span />{pad('▲', 'arrowup')}<span />
          {pad('◀', 'arrowleft')}{pad('▼', 'arrowdown')}{pad('▶', 'arrowright')}
        </div>
        <button type="button" aria-label="Pump" className="btn-primary !px-6 !py-6 touch-none select-none"
          onPointerDown={(e) => { e.preventDefault(); pumpHeld.current = true; }}
          onPointerUp={() => { pumpHeld.current = false; }} onPointerLeave={() => { pumpHeld.current = false; }}>💨 Pump</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Arrows/WASD dig and move. Hold Space facing a monster to pump it until it pops (deeper = more points). Dig under rocks to drop them (+1000). Monsters phase through dirt sometimes — keep moving!</p>
    </div>
  );
}
