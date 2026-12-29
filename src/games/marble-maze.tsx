import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Marble Maze: isometric tilt-maze in the Marble Madness spirit. Roll the
// marble with momentum — tilt with arrow keys / WASD / drag — collect gems,
// avoid holes and acid, and reach the goal before the clock runs out.
// Five seeded courses, each guaranteed solvable with rising size and hazards.
const W = 760, H = 520;
let TW = 52, TH = 26; // scaled per level so big courses fit
const LEVELS = [
  { name: 'Warm-Up Run', time: 50, cols: 13, rows: 13, holes: 2, acid: 0, gems: 3, seed: 1103 },
  { name: 'Hole Alley', time: 60, cols: 15, rows: 15, holes: 5, acid: 0, gems: 3, seed: 2207 },
  { name: 'Acid Works', time: 65, cols: 15, rows: 15, holes: 3, acid: 4, gems: 4, seed: 3313 },
  { name: 'The Gauntlet', time: 75, cols: 17, rows: 17, holes: 6, acid: 5, gems: 4, seed: 4421 },
  { name: 'Marble Master', time: 85, cols: 17, rows: 17, holes: 8, acid: 7, gems: 5, seed: 5531 },
];

interface LevelData { walls: Set<string>; holes: { x: number; y: number }[]; acid: Set<string>; gems: { x: number; y: number; taken: boolean }[]; start: { x: number; y: number }; goal: { x: number; y: number }; cols: number; rows: number }
function mulberry(seed: number) {
  let a = seed;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Seeded perfect-maze generation: every course is solvable by construction,
// and hazards are only placed while a hazard-free path to the goal remains.
function parseLevel(i: number): LevelData {
  const cfg = LEVELS[i];
  const rnd = mulberry(cfg.seed);
  const { cols, rows } = cfg;
  const walls = new Set<string>();
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) walls.add(`${x},${y}`);
  const stack: [number, number][] = [[1, 1]];
  walls.delete('1,1');
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const opts: [number, number][] = [];
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && walls.has(`${nx},${ny}`)) opts.push([nx, ny]);
    }
    if (!opts.length) { stack.pop(); continue; }
    const [nx, ny] = opts[Math.floor(rnd() * opts.length)];
    walls.delete(`${(x + nx) / 2},${(y + ny) / 2}`);
    walls.delete(`${nx},${ny}`);
    stack.push([nx, ny]);
  }
  // knock out a few extra walls for loops / shortcuts
  for (let n = 0; n < cols; n++) {
    const x = 1 + Math.floor(rnd() * (cols - 2)), y = 1 + Math.floor(rnd() * (rows - 2));
    if ((x % 2 === 0) !== (y % 2 === 0)) walls.delete(`${x},${y}`);
  }
  const start = { x: 1.5, y: 1.5 };
  const goal = { x: cols - 1.5, y: rows - 1.5 };
  const blocked = new Set<string>();
  const pathExists = () => {
    const seen = new Set(['1,1']); const q: [number, number][] = [[1, 1]];
    while (q.length) {
      const [x, y] = q.pop()!;
      if (x === cols - 2 && y === rows - 2) return true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
        if (seen.has(key) || walls.has(key) || blocked.has(key)) continue;
        seen.add(key); q.push([nx, ny]);
      }
    }
    return false;
  };
  const floors: [number, number][] = [];
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    if (walls.has(`${x},${y}`)) continue;
    if (Math.abs(x - 1) + Math.abs(y - 1) <= 2) continue;
    if (Math.abs(x - (cols - 2)) + Math.abs(y - (rows - 2)) <= 1) continue;
    floors.push([x, y]);
  }
  for (let n = floors.length - 1; n > 0; n--) { const j = Math.floor(rnd() * (n + 1)); [floors[n], floors[j]] = [floors[j], floors[n]]; }
  const holes: { x: number; y: number }[] = [];
  const acid = new Set<string>();
  const place = (count: number, fn: (x: number, y: number) => void) => {
    let placed = 0;
    for (const [x, y] of floors) {
      if (placed >= count) break;
      const key = `${x},${y}`;
      if (blocked.has(key)) continue;
      blocked.add(key);
      if (pathExists()) { fn(x, y); placed++; } else blocked.delete(key);
    }
  };
  place(cfg.holes, (x, y) => holes.push({ x: x + 0.5, y: y + 0.5 }));
  place(cfg.acid, (x, y) => acid.add(`${x},${y}`));
  const gems: LevelData['gems'] = [];
  for (const [x, y] of floors) {
    if (gems.length >= cfg.gems) break;
    if (blocked.has(`${x},${y}`)) continue;
    blocked.add(`${x},${y}`);
    gems.push({ x: x + 0.5, y: y + 0.5, taken: false });
  }
  return { walls, holes, acid, gems, start, goal, cols, rows };
}

export default function MarbleMaze() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    level: 0, data: parseLevel(0), x: 1.5, y: 1.5, vx: 0, vy: 0, score: 0, time: LEVELS[0].time,
    falls: 0, keys: new Set<string>(), tilt: { x: 0, y: 0 }, drag: null as null | { sx: number; sy: number },
    fallT: 0, msg: '', msgT: 0, gemsGot: 0, totalTime: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [hud, setHud] = useState({ score: 0, level: 1, time: LEVELS[0].time, gems: 0, falls: 0, x: 1.5, y: 1.5 });
  const [msg, setMsg] = useState('Tilt with arrow keys / WASD / drag. Reach 🏁 before time runs out — mind the holes!');
  const { best, submit } = useHighScore('marble-maze');
  const statusRef = useRef(status); statusRef.current = status;

  const loadLevel = useCallback((i: number, keepScore: boolean) => {
    const s = st.current;
    s.level = i; s.data = parseLevel(i);
    s.x = s.data.start.x; s.y = s.data.start.y; s.vx = 0; s.vy = 0;
    s.time = LEVELS[i].time; s.fallT = 0; s.gemsGot = 0;
    if (!keepScore) { s.score = 0; s.falls = 0; s.totalTime = 0; }
    s.msg = `Level ${i + 1}: ${LEVELS[i].name}`; s.msgT = 2;
    setHud({ score: s.score, level: i + 1, time: s.time, gems: 0, falls: s.falls, x: s.x, y: s.y });
  }, []);

  const reset = useCallback(() => { loadLevel(0, false); setMsg('Tilt with arrow keys / WASD / drag. Reach 🏁 before time runs out — mind the holes!'); }, [loadLevel]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow')) e.preventDefault();
      st.current.keys.add(e.key.toLowerCase());
      if (statusRef.current === 'ready' && (e.key.startsWith('Arrow') || 'wasd'.includes(e.key.toLowerCase()))) setStatus('playing');
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  const iso = useCallback((x: number, y: number) => {
    const d = st.current.data;
    const ox = W / 2, oy = 46 - ((d.cols + d.rows) * TH) / 2 + H / 2 - 30;
    return { sx: ox + (x - y) * (TW / 2), sy: oy + (x + y) * (TH / 2) };
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current; const d = s.data;
    TW = Math.min(52, Math.floor(1420 / (d.cols + d.rows))); TH = TW / 2;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0f172a'); bg.addColorStop(1, '#312e81');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const tile = (x: number, y: number, lift: number, fill: string) => {
      const { sx, sy } = iso(x, y);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(sx, sy - lift); ctx.lineTo(sx + TW / 2, sy + TH / 2 - lift);
      ctx.lineTo(sx, sy + TH - lift); ctx.lineTo(sx - TW / 2, sy + TH / 2 - lift);
      ctx.closePath(); ctx.fill();
    };
    // floor + walls in painter order
    for (let y = 0; y < d.rows; y++) for (let x = 0; x < d.cols; x++) {
      const key = `${x},${y}`;
      const checker = (x + y) % 2 === 0;
      if (d.walls.has(key)) {
        // sides
        const { sx, sy } = iso(x + 0.5, y + 0.5);
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(sx - TW / 2, sy - 14); ctx.lineTo(sx, sy + TH / 2 - 14); ctx.lineTo(sx, sy + TH / 2 + 2); ctx.lineTo(sx - TW / 2, sy + 2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(sx + TW / 2, sy - 14); ctx.lineTo(sx, sy + TH / 2 - 14); ctx.lineTo(sx, sy + TH / 2 + 2); ctx.lineTo(sx + TW / 2, sy + 2);
        ctx.closePath(); ctx.fill();
        tile(x + 0.5, y + 0.5, 14 + TH / 2, checker ? '#94a3b8' : '#7c8da6');
      } else if (d.acid.has(key)) {
        tile(x + 0.5, y + 0.5, TH / 2, '#65a30d');
        const { sx, sy } = iso(x + 0.5, y + 0.5);
        ctx.fillStyle = '#a3e635';
        ctx.beginPath(); ctx.ellipse(sx, sy, 12, 6, 0, 0, 7); ctx.fill();
      } else {
        tile(x + 0.5, y + 0.5, TH / 2, checker ? '#e0e7ff' : '#c7d2fe');
      }
    }
    // holes
    for (const h of d.holes) {
      const { sx, sy } = iso(h.x, h.y);
      ctx.fillStyle = '#020617';
      ctx.beginPath(); ctx.ellipse(sx, sy, 15, 7.5, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2; ctx.stroke();
    }
    // goal
    {
      const { sx, sy } = iso(d.goal.x, d.goal.y);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.ellipse(sx, sy, 17, 8.5, 0, 0, 7); ctx.fill();
      ctx.font = '22px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('🏁', sx, sy - 8);
    }
    // gems
    ctx.font = '17px system-ui'; ctx.textAlign = 'center';
    for (const gm of d.gems) {
      if (gm.taken) continue;
      const { sx, sy } = iso(gm.x, gm.y);
      ctx.fillText('💎', sx, sy - 4 + Math.sin(s.totalTime * 4 + gm.x) * 2);
    }
    // marble shadow + marble
    {
      const { sx, sy } = iso(s.x, s.y);
      const shrink = s.fallT > 0 ? Math.max(0.15, 1 - s.fallT * 1.8) : 1;
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(sx, sy + 3, 13 * shrink, 6 * shrink, 0, 0, 7); ctx.fill();
      const grad = ctx.createRadialGradient(sx - 5, sy - 16, 2, sx, sy - 9, 15);
      grad.addColorStop(0, '#fbcfe8'); grad.addColorStop(0.45, '#ec4899'); grad.addColorStop(1, '#9d174d');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(sx, sy - 9 * shrink, 13 * shrink, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath(); ctx.arc(sx - 4.5, sy - 15 * shrink, 3.2 * shrink, 0, 7); ctx.fill();
    }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(W / 2 - 200, 18, 400, 42);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 21px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.msg, W / 2, 46);
    }
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 30px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('🔮 Marble Maze', W / 2, H / 2 - 14);
      ctx.font = '16px system-ui';
      ctx.fillText('Arrow keys / WASD / drag to tilt. Momentum is real — brake early!', W / 2, H / 2 + 20);
    }
  }, [iso]);

  useEffect(() => { draw(); }, [draw, status]);

  const collide = (x: number, y: number) => {
    const d = st.current.data; const r = 0.3;
    for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++)
      for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
        if (!d.walls.has(`${tx},${ty}`)) continue;
        const cx = Math.max(tx, Math.min(x, tx + 1));
        const cy = Math.max(ty, Math.min(y, ty + 1));
        if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
      }
    return false;
  };

  const step = useCallback((dt: number) => {
    const s = st.current; const d = s.data;
    s.totalTime += dt;
    if (s.msgT > 0) s.msgT -= dt;
    s.time -= dt;
    if (s.time <= 0) {
      s.time = 0; setStatus('over'); submit(s.score); sfx.over();
      setMsg(`⏰ Time up on level ${s.level + 1}! Score ${s.score}.`);
      setHud({ score: s.score, level: s.level + 1, time: 0, gems: s.gemsGot, falls: s.falls, x: s.x, y: s.y });
      draw(); return;
    }
    if (s.fallT > 0) {
      s.fallT += dt;
      if (s.fallT > 0.55) {
        s.fallT = 0; s.x = d.start.x; s.y = d.start.y; s.vx = 0; s.vy = 0;
      }
      setHud({ score: s.score, level: s.level + 1, time: Math.ceil(s.time), gems: s.gemsGot, falls: s.falls, x: s.x, y: s.y });
      draw(); return;
    }
    // tilt input: screen directions -> grid axes
    let tx = s.tilt.x, ty = s.tilt.y;
    const k = s.keys;
    const sxIn = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    const syIn = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
    if (sxIn || syIn) { tx = (sxIn + syIn) * 0.7071; ty = (syIn - sxIn) * 0.7071; }
    const ACC = 7.5;
    s.vx += tx * ACC * dt; s.vy += ty * ACC * dt;
    const drag = Math.pow(0.45, dt);
    s.vx *= drag; s.vy *= drag;
    const sp = Math.hypot(s.vx, s.vy), MAX = 4.6;
    if (sp > MAX) { s.vx *= MAX / sp; s.vy *= MAX / sp; }
    // move with axis-separated collision (substeps for fast rolls)
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const nx = s.x + (s.vx * dt) / steps;
      if (!collide(nx, s.y)) s.x = nx; else { if (Math.abs(s.vx) > 1.6) beep(180, 0.05, 'square', 0.03); s.vx *= -0.32; }
      const ny = s.y + (s.vy * dt) / steps;
      if (!collide(s.x, ny)) s.y = ny; else { if (Math.abs(s.vy) > 1.6) beep(180, 0.05, 'square', 0.03); s.vy *= -0.32; }
    }
    // gems
    for (const gm of d.gems) {
      if (!gm.taken && Math.hypot(s.x - gm.x, s.y - gm.y) < 0.42) {
        gm.taken = true; s.gemsGot++; s.score += 150; s.time += 2; sfx.score();
        s.msg = '💎 Gem +150, +2s'; s.msgT = 1.2;
      }
    }
    // holes / acid
    const inHole = d.holes.some((h) => Math.hypot(s.x - h.x, s.y - h.y) < 0.3);
    const inAcid = d.acid.has(`${Math.floor(s.x)},${Math.floor(s.y)}`);
    if (inHole || inAcid) {
      s.falls++; s.time = Math.max(0, s.time - 5); s.fallT = 0.01; sfx.hit();
      s.msg = inHole ? '🕳️ Down a hole! −5s' : '🧪 Acid! −5s'; s.msgT = 1.6;
    }
    // goal
    if (Math.hypot(s.x - d.goal.x, s.y - d.goal.y) < 0.45) {
      const bonus = Math.ceil(s.time) * 20;
      s.score += 500 + bonus;
      sfx.win();
      if (s.level + 1 >= LEVELS.length) {
        setStatus('won'); submit(s.score);
        setMsg(`🏆 All 5 courses cleared! Final score ${s.score} (falls: ${s.falls}).`);
      } else {
        loadLevel(s.level + 1, true);
        setMsg(`Level cleared! Time bonus +${bonus}.`);
      }
    }
    setHud({ score: s.score, level: s.level + 1, time: Math.ceil(s.time), gems: s.gemsGot, falls: s.falls, x: s.x, y: s.y });
    draw();
  }, [draw, loadLevel, submit]);

  useRaf(status === 'playing', step);

  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>, phase: 'down' | 'move' | 'up') => {
    const s = st.current;
    if (phase === 'down') {
      s.drag = { sx: e.clientX, sy: e.clientY };
      if (status === 'ready') setStatus('playing');
    } else if (phase === 'move' && s.drag) {
      const dx = (e.clientX - s.drag.sx) / 55, dy = (e.clientY - s.drag.sy) / 55;
      const cl = (v: number) => Math.max(-1, Math.min(1, v));
      s.tilt = { x: cl((dx + dy) * 0.7071), y: cl((dy - dx) * 0.7071) };
    } else { s.drag = null; s.tilt = { x: 0, y: 0 }; }
  };

  return (
    <div data-testid="marble-maze-board" data-score={hud.score} data-level={hud.level} data-time={hud.time} data-gems={hud.gems} data-x={hud.x.toFixed(2)} data-y={hud.y.toFixed(2)} data-status={status}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Level', `${hud.level}/5`], ['Time', `${hud.time}s`], ['Gems', hud.gems], ['Falls', hud.falls]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : msg}</p>
      <canvas ref={canvasRef} width={W} height={H}
        onPointerDown={(e) => onPointer(e, 'down')} onPointerMove={(e) => onPointer(e, 'move')}
        onPointerUp={(e) => onPointer(e, 'up')} onPointerCancel={(e) => onPointer(e, 'up')}
        className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Marble Maze game canvas" />
      <p className="mt-2 text-center text-xs opacity-65">💎 gems +150 and +2s · holes &amp; acid −5s and back to start · finish bonus = 20 × seconds left.</p>
    </div>
  );
}
