import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Pengo: push ice blocks to crush Sno-Bees (a pushed block slides until it
// hits something; push a block against a wall and it shatters). Eggs hidden
// in blocks hatch into more bees — crush or break them first. Line up the
// three diamond blocks for a big bonus. Space shakes the wall to stun bees
// touching it (here: stuns bees next to you).
const COLS = 13, ROWS = 15, CELL = 34, W = COLS * CELL, H = ROWS * CELL;
type CellKind = 0 | 1 | 2 | 3; // empty, ice, diamond, egg-block
interface Bee { x: number; y: number; stun: number; moveT: number }
interface Slide { x: number; y: number; dx: number; dy: number; kind: CellKind; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; grid: CellKind[]; px: number; py: number; face: [number, number];
  bees: Bee[]; eggsLeft: number; slide: Slide | null; score: number; lives: number; level: number;
  kills: number; pushes: number; moveT: number; hatchT: number; timeLeft: number; msg: string; diamondBonus: boolean;
}
const idx = (x: number, y: number) => y * COLS + x;
const inside = (x: number, y: number) => x >= 0 && x < COLS && y >= 0 && y < ROWS;
function buildLevel(level: number): { grid: CellKind[]; bees: Bee[]; eggs: number } {
  const grid: CellKind[] = Array(COLS * ROWS).fill(0);
  const spots: number[] = [];
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
    if (Math.abs(x - 6) <= 1 && Math.abs(y - 7) <= 1) continue;
    spots.push(idx(x, y));
  }
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const ice = 34 + level * 2;
  spots.slice(0, ice).forEach((i) => { grid[i] = 1; });
  const eggs = Math.min(6, 3 + level);
  spots.slice(ice, ice + eggs).forEach((i) => { grid[i] = 3; });
  spots.slice(ice + eggs, ice + eggs + 3).forEach((i) => { grid[i] = 2; });
  const beeCount = Math.min(5, 2 + level);
  const bees: Bee[] = [];
  const corners: [number, number][] = [[1, 1], [COLS - 2, 1], [1, ROWS - 2], [COLS - 2, ROWS - 2], [6, 1]];
  for (let i = 0; i < beeCount; i++) {
    let [x, y] = corners[i % corners.length];
    while (grid[idx(x, y)] !== 0) { x = 1 + Math.floor(Math.random() * (COLS - 2)); y = 1 + Math.floor(Math.random() * (ROWS - 2)); }
    bees.push({ x, y, stun: 0, moveT: Math.random() * 0.3 });
  }
  return { grid, bees, eggs };
}
const fresh = (level = 1, score = 0, lives = 3): S => {
  const { grid, bees, eggs } = buildLevel(level);
  return { phase: 'play', grid, px: 6, py: 7, face: [0, -1], bees, eggsLeft: eggs, slide: null, score, lives, level, kills: 0, pushes: 0, moveT: 0, hatchT: 14, timeLeft: 120, msg: '🐧 Pengo! Push ice blocks into Sno-Bees. Break egg blocks before they hatch!', diamondBonus: false };
};

export default function Pengo() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const shakeQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('pengo');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      keys.current.add(e.key.toLowerCase());
      if (e.key === ' ' && !e.repeat) shakeQ.current = true;
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const checkDiamonds = (cur: S) => {
    if (cur.diamondBonus) return;
    const ds: [number, number][] = [];
    cur.grid.forEach((k, i) => { if (k === 2) ds.push([i % COLS, Math.floor(i / COLS)]); });
    if (ds.length !== 3) return;
    const sameRow = ds.every((d) => d[1] === ds[0][1]);
    const sameCol = ds.every((d) => d[0] === ds[0][0]);
    const xs = ds.map((d) => d[0]).sort((a, b) => a - b);
    const ys = ds.map((d) => d[1]).sort((a, b) => a - b);
    if ((sameRow && xs[2] - xs[0] === 2) || (sameCol && ys[2] - ys[0] === 2)) {
      cur.diamondBonus = true; cur.score += 5000;
      cur.msg = '💎💎💎 Diamond blocks lined up — +5000 bonus!';
      sfx.win();
    }
  };
  const levelClearCheck = (cur: S): boolean => {
    if (cur.bees.length === 0 && cur.eggsLeft === 0) {
      const bonus = Math.round(cur.timeLeft) * 10;
      cur.score += bonus;
      const next = fresh(cur.level + 1, cur.score, cur.lives);
      next.kills = cur.kills; next.pushes = cur.pushes;
      next.msg = `🎉 Level clear! Time bonus +${bonus}. Level ${next.level} — more bees!`;
      sRef.current = next;
      sfx.win(); sync();
      return true;
    }
    return false;
  };
  const tryMove = (cur: S, dx: number, dy: number) => {
    cur.face = [dx, dy];
    const nx = cur.px + dx, ny = cur.py + dy;
    if (!inside(nx, ny)) return;
    const cell = cur.grid[idx(nx, ny)];
    if (cell === 0) {
      if (cur.bees.some((b) => b.x === nx && b.y === ny && b.stun <= 0)) return; // cannot walk into a bee
      cur.px = nx; cur.py = ny;
      // stomping a stunned bee
      const bi = cur.bees.findIndex((b) => b.x === nx && b.y === ny);
      if (bi >= 0) { cur.bees.splice(bi, 1); cur.kills++; cur.score += 100; cur.msg = '🐧 Stomped a stunned Sno-Bee +100!'; sfx.eat(); }
      return;
    }
    // push the block
    if (cur.slide) return;
    const bx = nx + dx, by = ny + dy;
    cur.pushes++;
    if (!inside(bx, by) || cur.grid[idx(bx, by)] !== 0) {
      // shatter against wall/block (diamond blocks never break)
      if (cell === 2) { cur.msg = '💎 Diamond blocks cannot break — push them into line!'; return; }
      cur.grid[idx(nx, ny)] = 0;
      if (cell === 3) { cur.eggsLeft--; cur.score += 500; cur.msg = '🥚 Egg block smashed +500!'; }
      else { cur.score += 30; cur.msg = '🧊 Block shattered +30.'; }
      sfx.hit();
      levelClearCheck(cur);
      return;
    }
    cur.grid[idx(nx, ny)] = 0;
    cur.slide = { x: nx, y: ny, dx, dy, kind: cell, t: 0 };
    cur.px = nx; cur.py = ny;
    sfx.click();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.timeLeft -= dt;
    if (cur.timeLeft <= 0) { cur.timeLeft = 0; }
    // player movement (grid steps)
    cur.moveT -= dt;
    const dir: [number, number] | null =
      keys.current.has('arrowleft') || keys.current.has('a') ? [-1, 0] :
      keys.current.has('arrowright') || keys.current.has('d') ? [1, 0] :
      keys.current.has('arrowup') || keys.current.has('w') ? [0, -1] :
      keys.current.has('arrowdown') || keys.current.has('s') ? [0, 1] : null;
    if (dir && cur.moveT <= 0) { tryMove(cur, dir[0], dir[1]); cur.moveT = 0.16; if (sRef.current !== cur) { draw(); return; } }
    if (shakeQ.current) {
      shakeQ.current = false;
      let stunned = 0;
      for (const b of cur.bees) if (Math.abs(b.x - cur.px) + Math.abs(b.y - cur.py) <= 2) { b.stun = 3; stunned++; }
      cur.msg = stunned ? `📳 Wall shake! ${stunned} bee${stunned > 1 ? 's' : ''} stunned — stomp or crush them!` : '📳 You shake the wall… no bees close enough.';
      sfx.hit();
    }
    // sliding block
    if (cur.slide) {
      const sl = cur.slide;
      sl.t += dt;
      while (sl.t >= 0.055) {
        sl.t -= 0.055;
        const nx = sl.x + sl.dx, ny = sl.y + sl.dy;
        // crush bees in the path
        const bi = cur.bees.findIndex((b) => b.x === sl.x && b.y === sl.y);
        if (bi >= 0) { cur.bees.splice(bi, 1); cur.kills++; cur.score += 400; cur.msg = '🧊💥 Sno-Bee crushed +400!'; sfx.eat(); }
        if (!inside(nx, ny) || cur.grid[idx(nx, ny)] !== 0) {
          cur.grid[idx(sl.x, sl.y)] = sl.kind;
          cur.slide = null;
          checkDiamonds(cur);
          if (levelClearCheck(cur)) { draw(); return; }
          break;
        }
        sl.x = nx; sl.y = ny;
        const bi2 = cur.bees.findIndex((b) => b.x === sl.x && b.y === sl.y);
        if (bi2 >= 0) { cur.bees.splice(bi2, 1); cur.kills++; cur.score += 400; cur.msg = '🧊💥 Sno-Bee crushed +400!'; sfx.eat(); if (levelClearCheck(cur)) { draw(); return; } }
      }
    }
    // eggs hatch
    cur.hatchT -= dt;
    if (cur.hatchT <= 0) {
      cur.hatchT = Math.max(7, 14 - cur.level);
      const eggCells = cur.grid.map((k, i) => k === 3 ? i : -1).filter((i) => i >= 0);
      if (eggCells.length) {
        const i = eggCells[Math.floor(Math.random() * eggCells.length)];
        cur.grid[i] = 0; cur.eggsLeft--;
        cur.bees.push({ x: i % COLS, y: Math.floor(i / COLS), stun: 0, moveT: 0.4 });
        cur.msg = '🐣 An egg hatched into a Sno-Bee!';
        sfx.hit();
      }
    }
    // bees chase (greedy with randomness; they can melt through ice slowly in original — here they path around)
    for (const b of cur.bees) {
      if (b.stun > 0) { b.stun -= dt; continue; }
      b.moveT -= dt;
      if (b.moveT > 0) continue;
      b.moveT = Math.max(0.22, 0.42 - cur.level * 0.03);
      const options: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => [b.x + dx, b.y + dy] as [number, number])
        .filter(([x, y]) => inside(x, y) && cur.grid[idx(x, y)] === 0 && !(cur.slide && cur.slide.x === x && cur.slide.y === y));
      if (!options.length) continue;
      options.sort((a, z) => (Math.abs(a[0] - cur.px) + Math.abs(a[1] - cur.py)) - (Math.abs(z[0] - cur.px) + Math.abs(z[1] - cur.py)));
      const pick = Math.random() < 0.78 ? options[0] : options[Math.floor(Math.random() * options.length)];
      b.x = pick[0]; b.y = pick[1];
    }
    // bee catches pengo
    if (cur.bees.some((b) => b.x === cur.px && b.y === cur.py && b.stun <= 0)) {
      cur.lives--; sfx.hit();
      if (cur.lives <= 0) {
        cur.phase = 'over'; cur.msg = `🐝 Caught! Game over — score ${cur.score}, level ${cur.level}.`;
        submit(cur.score); sfx.over();
      } else {
        cur.msg = `🐝 Caught! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`;
        cur.px = 6; cur.py = 7;
        if (cur.grid[idx(6, 7)] !== 0) cur.grid[idx(6, 7)] = 0;
        cur.bees.forEach((b) => { b.stun = Math.max(b.stun, 2); });
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#0c2d48'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#7dd3fc'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
    g.font = '24px serif'; g.textAlign = 'center';
    const drawCell = (x: number, y: number, kind: CellKind) => {
      const px = x * CELL, py = y * CELL;
      if (kind === 2) { g.fillStyle = '#164e63'; g.fillRect(px + 2, py + 2, CELL - 4, CELL - 4); g.fillText('💎', px + CELL / 2, py + CELL / 2 + 8); }
      else if (kind === 3) { g.fillStyle = '#bae6fd'; g.fillRect(px + 2, py + 2, CELL - 4, CELL - 4); g.fillText('🥚', px + CELL / 2, py + CELL / 2 + 8); }
      else if (kind === 1) { g.fillStyle = '#7dd3fc'; g.fillRect(px + 2, py + 2, CELL - 4, CELL - 4); g.fillStyle = '#e0f2fe'; g.fillRect(px + 5, py + 5, CELL - 16, 7); }
    };
    cur.grid.forEach((k, i) => { if (k) drawCell(i % COLS, Math.floor(i / COLS), k); });
    if (cur.slide) drawCell(cur.slide.x, cur.slide.y, cur.slide.kind);
    for (const b of cur.bees) g.fillText(b.stun > 0 ? '💫' : '🐝', b.x * CELL + CELL / 2, b.y * CELL + CELL / 2 + 9);
    g.font = '30px serif';
    g.fillText('🐧', cur.px * CELL + CELL / 2, cur.py * CELL + CELL / 2 + 11);
  };
  useEffect(draw);
  const press = (k: string, down: boolean) => { if (down) keys.current.add(k); else keys.current.delete(k); };
  return (
    <div data-testid="pengo-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-pushes={s.pushes} data-lives={s.lives} data-level={s.level} data-bees={s.bees.length}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Level', s.level], ['Bees+eggs', s.bees.length + s.eggsLeft], ['⏱', `${Math.ceil(s.timeLeft)}s`]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[442px] rounded-2xl shadow" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {([['◀', 'arrowleft'], ['▲', 'arrowup'], ['▼', 'arrowdown'], ['▶', 'arrowright']] as const).map(([label, k]) => (
          <button key={k} type="button" className="btn-secondary !px-4" onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary" onPointerDown={() => { shakeQ.current = true; }}>📳 Shake</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Walk into a block to push it — it slides and crushes bees (+400). Push a block against a wall to shatter it; smash 🥚 eggs (+500) before they hatch. Line up 💎💎💎 for +5000. Space = wall shake stun.</p>
    </div>
  );
}
