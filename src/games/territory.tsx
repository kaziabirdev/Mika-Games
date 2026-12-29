import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Territory (Qix-style): leave the safe border to draw a line; close it to
// claim the smaller side. The Qix roams the open field — if it touches you
// or your unfinished line, you lose a life. Sparks patrol the border.
// Claim 75% to clear the level. Slow draw = double points.
const COLS = 60, ROWS = 42, C = 11, W = COLS * C, H = ROWS * C;
const TARGET = 75;
interface State {
  grid: Uint8Array; // 0 open, 1 claimed/border, 2 trail
  px: number; py: number; dir: [number, number]; drawing: boolean; slow: boolean;
  trail: [number, number][];
  qix: { x: number; y: number; vx: number; vy: number }[];
  sparks: { x: number; y: number; dx: number; dy: number }[];
  claimed: number; score: number; lives: number; level: number; moveT: number; sparkT: number; deadT: number;
}
const idx = (x: number, y: number) => y * COLS + x;

function fresh(level: number, score: number, lives: number): State {
  const grid = new Uint8Array(COLS * ROWS);
  for (let x = 0; x < COLS; x++) { grid[idx(x, 0)] = 1; grid[idx(x, ROWS - 1)] = 1; }
  for (let y = 0; y < ROWS; y++) { grid[idx(0, y)] = 1; grid[idx(COLS - 1, y)] = 1; }
  const qixCount = level >= 4 ? 2 : 1;
  return {
    grid, px: COLS >> 1, py: ROWS - 1, dir: [0, 0], drawing: false, slow: false, trail: [],
    qix: Array.from({ length: qixCount }, (_, i) => ({
      x: W * (0.35 + i * 0.3), y: H * 0.4, vx: (90 + level * 18) * (i ? -1 : 1), vy: 70 + level * 14,
    })),
    sparks: [{ x: 0, y: 0, dx: 1, dy: 0 }, { x: COLS - 1, y: ROWS - 1, dx: -1, dy: 0 }],
    claimed: 0, score, lives, level, moveT: 0, sparkT: 0, deadT: 0,
  };
}
function claimedPct(s: State) {
  let n = 0;
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (s.grid[idx(x, y)] === 1) n++;
  return n / ((COLS - 2) * (ROWS - 2)) * 100;
}

/** Close the trail: flood-fill from each Qix; open cells unreachable = claimed. */
function closeTrail(s: State) {
  for (const [x, y] of s.trail) s.grid[idx(x, y)] = 1;
  const reach = new Uint8Array(COLS * ROWS);
  const stack: [number, number][] = [];
  for (const q of s.qix) {
    const qx = Math.max(1, Math.min(COLS - 2, Math.floor(q.x / C)));
    const qy = Math.max(1, Math.min(ROWS - 2, Math.floor(q.y / C)));
    // find nearest open cell if qix sits on claimed
    outer: for (let r = 0; r < 8; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const nx = qx + dx, ny = qy + dy;
        if (nx > 0 && ny > 0 && nx < COLS - 1 && ny < ROWS - 1 && s.grid[idx(nx, ny)] === 0) { stack.push([nx, ny]); break outer; }
      }
    }
  }
  while (stack.length) {
    const [x, y] = stack.pop()!;
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS || reach[idx(x, y)] || s.grid[idx(x, y)] !== 0) continue;
    reach[idx(x, y)] = 1;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  let gained = 0;
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
    if (s.grid[idx(x, y)] === 0 && !reach[idx(x, y)]) { s.grid[idx(x, y)] = 1; gained++; }
  }
  s.score += Math.round(gained * (s.slow ? 2 : 1));
  s.trail = []; s.drawing = false;
  s.claimed = claimedPct(s);
  sfx.score();
}

export default function Territory() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh(1, 0, 3));
  const dirRef = useRef<[number, number]>([0, 0]);
  const slowRef = useRef(false);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, claimed: 0 });
  const { best, submit } = useHighScore('territory');

  const start = () => { stateRef.current = fresh(1, 0, 3); dirRef.current = [0, 0]; setHud({ score: 0, lives: 3, level: 1, claimed: 0 }); setPhase('playing'); };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    const map: Record<string, [number, number]> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
    if (map[k]) { dirRef.current = map[k]; e.preventDefault(); }
    if (k === 'shift') slowRef.current = true;
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'shift') slowRef.current = false; };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const die = (s: State) => {
    s.lives -= 1; sfx.over();
    for (const [x, y] of s.trail) s.grid[idx(x, y)] = 0;
    s.trail = []; s.drawing = false; s.px = COLS >> 1; s.py = ROWS - 1; dirRef.current = [0, 0];
    s.deadT = 0.8;
    if (s.lives <= 0) { submit(s.score); setPhase('over'); }
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    if (s.deadT > 0) { s.deadT -= dt; draw(); return; }
    // Qix movement (bounce off claimed)
    for (const q of s.qix) {
      q.x += q.vx * dt; q.y += q.vy * dt;
      const gx = Math.floor(q.x / C), gy = Math.floor(q.y / C);
      const cellAt = (x: number, y: number) => (x < 0 || y < 0 || x >= COLS || y >= ROWS ? 1 : s.grid[idx(x, y)]);
      if (cellAt(gx + Math.sign(q.vx), gy) === 1) q.vx = -q.vx;
      if (cellAt(gx, gy + Math.sign(q.vy)) === 1) q.vy = -q.vy;
      q.x = Math.max(C, Math.min(W - C, q.x)); q.y = Math.max(C, Math.min(H - C, q.y));
      // touch trail or player?
      const qgx = Math.floor(q.x / C), qgy = Math.floor(q.y / C);
      if (s.grid[idx(qgx, qgy)] === 2 || (qgx === s.px && qgy === s.py && s.drawing)) { die(s); draw(); syncHud(); return; }
      // fuse: trail cells near qix burn — simplified: direct contact above
    }
    // Sparks patrol claimed edges
    s.sparkT += dt;
    const sparkInterval = Math.max(0.05, 0.1 - s.level * 0.008);
    while (s.sparkT >= sparkInterval) {
      s.sparkT -= sparkInterval;
      for (const sp of s.sparks) {
        // keep moving along claimed cells; turn when blocked (prefer keeping wall on one side)
        const tries: [number, number][] = [[sp.dx, sp.dy], [-sp.dy, sp.dx], [sp.dy, -sp.dx], [-sp.dx, -sp.dy]];
        for (const [dx, dy] of tries) {
          const nx = sp.x + dx, ny = sp.y + dy;
          if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && s.grid[idx(nx, ny)] === 1) { sp.x = nx; sp.y = ny; sp.dx = dx; sp.dy = dy; break; }
        }
        if (sp.x === s.px && sp.y === s.py && !s.drawing) { die(s); draw(); syncHud(); return; }
      }
    }
    // Player movement (grid steps)
    s.moveT += dt;
    const interval = slowRef.current ? 0.055 : 0.028;
    while (s.moveT >= interval) {
      s.moveT -= interval;
      const [dx, dy] = dirRef.current;
      if (dx === 0 && dy === 0) break;
      const nx = s.px + dx, ny = s.py + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) break;
      const cell = s.grid[idx(nx, ny)];
      if (cell === 2) { die(s); break; } // crossed own trail
      s.px = nx; s.py = ny;
      if (cell === 0) {
        if (!s.drawing) { s.drawing = true; s.slow = slowRef.current; s.trail = []; }
        s.grid[idx(nx, ny)] = 2; s.trail.push([nx, ny]);
      } else if (s.drawing) {
        closeTrail(s);
        if (s.claimed >= TARGET) {
          s.score += 500 + Math.round((s.claimed - TARGET) * 20);
          sfx.win();
          stateRef.current = fresh(s.level + 1, s.score, Math.min(5, s.lives + 1));
          dirRef.current = [0, 0];
        }
        break;
      }
    }
    draw(); syncHud();
  });

  const syncHud = () => {
    const s = stateRef.current;
    setHud((h) => {
      const next = { score: s.score, lives: s.lives, level: s.level, claimed: Math.floor(s.claimed) };
      return h.score !== next.score || h.lives !== next.lives || h.level !== next.level || h.claimed !== next.claimed ? next : h;
    });
  };

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    ctx.fillStyle = '#0b1026'; ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const v = s.grid[idx(x, y)];
      if (v === 1) { ctx.fillStyle = '#134e4a'; ctx.fillRect(x * C, y * C, C, C); }
      else if (v === 2) { ctx.fillStyle = s.slow ? '#f472b6' : '#facc15'; ctx.fillRect(x * C, y * C, C, C); }
    }
    for (const q of s.qix) {
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(performance.now() / 300);
      ctx.strokeStyle = '#e879f9'; ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(16, 6); ctx.lineTo(22, -4); ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = '#fae8ff'; ctx.beginPath(); ctx.arc(q.x, q.y, 5, 0, 7); ctx.fill();
    }
    ctx.font = '15px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const sp of s.sparks) ctx.fillText('✨', sp.x * C + C / 2, sp.y * C + C / 2);
    ctx.fillStyle = s.drawing ? '#fde047' : '#fff';
    ctx.beginPath(); ctx.arc(s.px * C + C / 2, s.py * C + C / 2, 6.5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 2.5; ctx.stroke();
  };
  useEffect(() => { draw(); }, [phase]);

  const pad = (dx: number, dy: number, label: string) => (
    <button type="button" aria-label={`Move ${label}`} className="btn-secondary !px-4 !py-2.5 text-lg"
      onPointerDown={(e) => { e.preventDefault(); dirRef.current = [dx, dy]; }}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Best', Math.max(best, hud.score)], ['Claimed', `${hud.claimed}% / ${TARGET}%`], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '0'], ['Level', hud.level]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[640px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="territory-board" data-claimed={hud.claimed}
          className="w-full touch-none rounded-xl shadow-lg" role="img" aria-label="Territory game board"
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const tx = (e.clientX - r.left) / r.width * COLS, ty = (e.clientY - r.top) / r.height * ROWS;
            const s = stateRef.current;
            dirRef.current = Math.abs(tx - s.px) > Math.abs(ty - s.py) ? [Math.sign(tx - s.px), 0] : [0, Math.sign(ty - s.py)];
          }} />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Game over — ${hud.score} pts` : '🗺️ Territory'}</p>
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
        <button type="button" className="btn-secondary !px-4 !py-2.5" aria-label="Slow draw, double points"
          onPointerDown={() => { slowRef.current = true; }} onPointerUp={() => { slowRef.current = false; }} onPointerLeave={() => { slowRef.current = false; }}>
          Slow ×2
        </button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Arrows/WASD, tap a direction, or use the pad. Draw into the open and reconnect to claim land. Hold Shift (or Slow) for double points. Do not let the Qix touch your line!</p>
    </div>
  );
}
