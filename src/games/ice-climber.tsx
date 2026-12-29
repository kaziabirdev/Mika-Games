import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Ice Climber: climb the ice mountain floor by floor as the screen
// scrolls upward. Jump and smash ice bricks overhead with your hammer
// (Space swings it too) to make your own path. Topi seals patrol the
// floors and helpfully fill the holes you broke; Nitpicker birds dive
// across. Grab vegetables for bonus points, and at the summit leap for
// the condor's feet to clear the stage!
const W = 720, H = 520, COLS = 12, TILE = W / COLS, ROW_H = 78;
interface Seal { x: number; row: number; vx: number }
interface Bird { x: number; y: number; vx: number; t: number }
interface Veg { x: number; row: number; kind: string; pts: number; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'clear' | 'over';
  px: number; py: number; pvx: number; pvy: number; face: number; onGround: boolean;
  camY: number; rows: boolean[][]; floors: number; summitY: number;
  seals: Seal[]; birds: Bird[]; vegs: Veg[];
  score: number; lives: number; stage: number; broken: number; kills: number;
  swingT: number; invuln: number; sealT: number; birdT: number; checkpointRow: number;
  condorT: number; msg: string; keys: Set<string>; touch: number;
}
function rng(seed: number) {
  let a = seed * 2654435761 >>> 0;
  return () => { a ^= a << 13; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
}
function buildStage(stage: number): Pick<S, 'rows' | 'floors' | 'summitY' | 'vegs'> {
  const floors = Math.min(10 + stage * 2, 18);
  const rand = rng(stage * 977 + 13);
  const rows: boolean[][] = [];
  for (let r = 0; r <= floors; r++) {
    if (r === 0 || r === floors) { rows.push(Array(COLS).fill(true)); continue; }
    const row = Array(COLS).fill(true);
    const gaps = 1 + Math.floor(rand() * 2);
    for (let gIdx = 0; gIdx < gaps; gIdx++) {
      const start = Math.floor(rand() * (COLS - 3));
      const len = 2 + Math.floor(rand() * 2);
      for (let c = start; c < Math.min(COLS, start + len); c++) row[c] = false;
    }
    if (row.every((t) => !t)) row[5] = row[6] = true;
    rows.push(row);
  }
  const kinds: [string, number][] = [['🥕', 300], ['🍆', 400], ['🥒', 500], ['🌽', 600], ['🍄', 800]];
  const vegs: Veg[] = [];
  for (let r = 3; r < floors; r += 3) {
    const [kind, pts] = kinds[Math.min(kinds.length - 1, Math.floor(r / 3) - 1 + (stage - 1)) % kinds.length];
    vegs.push({ x: 90 + rand() * (W - 180), row: r, kind, pts, taken: false });
  }
  return { rows, floors, summitY: -floors * ROW_H, vegs };
}
const rowY = (r: number) => -r * ROW_H;
const fresh = (stage = 1, score = 0, lives = 3): S => ({
  phase: 'ready', px: 360, py: -26, pvx: 0, pvy: 0, face: 1, onGround: true,
  camY: -H + 70, seals: [], birds: [], score, lives, stage, broken: 0, kills: 0,
  swingT: 0, invuln: 0, sealT: 2.5, birdT: 6, checkpointRow: 0, condorT: 0,
  msg: '🧊 Climb! W jumps — smash bricks overhead with your head/hammer, Space swings at seals. Reach the condor at the summit!',
  keys: new Set(), touch: 0, ...buildStage(stage),
});

export default function IceClimber() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('ice-climber'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const nextStage = () => {
    const cur = ref.current;
    const nxt = fresh(cur.stage + 1, cur.score, cur.lives);
    nxt.broken = cur.broken; nxt.kills = cur.kills; nxt.phase = 'play';
    nxt.msg = `🏔️ Stage ${nxt.stage} — a taller mountain (${nxt.floors} floors)! The condor waits above…`;
    ref.current = nxt; sync();
  };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'clear') { nextStage(); return; }
    if (cur.phase !== 'play' || !cur.onGround) return;
    cur.pvy = -640; cur.onGround = false; sfx.click();
  };
  const swing = () => {
    const cur = ref.current;
    if (cur.phase !== 'play') return;
    cur.swingT = 0.28; sfx.click();
    // hammer smashes the brick overhead / ahead-above
    const col = Math.floor((cur.px + cur.face * 26) / TILE);
    const headRow = Math.round(-(cur.py - 30) / ROW_H);
    for (const r of [headRow, headRow + 1]) {
      if (r > 0 && r < cur.floors && col >= 0 && col < COLS && cur.rows[r]?.[col]
        && Math.abs(rowY(r) - (cur.py - 44)) < 60) {
        cur.rows[r][col] = false; cur.broken++; cur.score += 10;
        cur.msg = '🔨 Brick smashed! A path upward!'; sfx.hit();
        break;
      }
    }
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z' || e.key === 'ArrowUp') jump();
      if (e.key === ' ' || e.key.toLowerCase() === 'x') swing();
      if (e.key.toLowerCase() === 'p') togglePause();
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line
  const togglePause = () => {
    const cur = ref.current;
    if (cur.phase === 'play') cur.phase = 'paused';
    else if (cur.phase === 'paused') cur.phase = 'play';
    sync();
  };
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.over();
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score);
      cur.msg = `🥶 ${why} Game over on stage ${cur.stage} — score ${cur.score}, ${cur.broken} bricks smashed.`;
    } else {
      cur.px = 360; cur.py = rowY(cur.checkpointRow) - 26; cur.pvx = 0; cur.pvy = 0;
      cur.camY = cur.py - H * 0.55;
      cur.invuln = 2.5;
      cur.msg = `${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — back on floor ${cur.checkpointRow}!`;
    }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.swingT = Math.max(0, cur.swingT - dt);
    cur.condorT += dt;
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    const speed = cur.onGround ? 215 : 185;
    cur.pvx = move * speed;
    if (move) cur.face = Math.sign(move);
    cur.px = Math.max(24, Math.min(W - 24, cur.px + cur.pvx * dt));
    const prevFeet = cur.py + 26, prevHead = cur.py - 26;
    cur.pvy += 1500 * dt; cur.py += cur.pvy * dt;
    cur.onGround = false;
    const col = Math.max(0, Math.min(COLS - 1, Math.floor(cur.px / TILE)));
    if (cur.pvy >= 0) {
      // land on the highest floor crossed this frame
      for (let r = cur.floors; r >= 0; r--) {
        const y = rowY(r);
        if (cur.rows[r][col] && prevFeet <= y + 4 && cur.py + 26 >= y) {
          cur.py = y - 26; cur.pvy = 0; cur.onGround = true;
          if (r > cur.checkpointRow) { cur.checkpointRow = r; cur.score += 50; cur.msg = `🧊 Floor ${r}/${cur.floors}! +50. Keep climbing!`; }
          break;
        }
      }
    } else {
      // head meets a brick: smash it (not ground/summit)
      const r = Math.round(-(cur.py - 26) / ROW_H);
      if (r > 0 && r < cur.floors && cur.rows[r]?.[col] && prevHead >= rowY(r) + 16 && cur.py - 26 <= rowY(r) + 18) {
        cur.rows[r][col] = false; cur.broken++; cur.score += 10;
        cur.pvy = 90; sfx.hit(); cur.msg = '💥 Head-smash! Brick broken — jump through the hole!';
      }
    }
    // camera scrolls up with you, and creeps up on its own
    const target = cur.py - H * 0.55;
    if (target < cur.camY) cur.camY += (target - cur.camY) * Math.min(1, dt * 7);
    cur.camY -= 4.5 * dt;
    if (cur.py - cur.camY > H + 50) { loseLife(cur, '⬇️ The scrolling mountain left you behind!'); draw(); sync(); return; }
    // condor grab at the summit
    const condorX = W / 2 + Math.sin(cur.condorT * 0.9) * 190;
    const condorY = cur.summitY - 96 + Math.sin(cur.condorT * 2.2) * 12;
    if (Math.abs(cur.px - condorX) < 52 && Math.abs(cur.py - condorY) < 62 && cur.checkpointRow >= cur.floors - 1) {
      cur.score += 1000 + cur.stage * 500 + cur.lives * 200;
      cur.phase = 'clear'; submit(cur.score); sfx.win();
      cur.msg = `🦅 CONDOR GRABBED! Stage ${cur.stage} cleared! Summit bonus banked — score ${cur.score}.`;
      draw(); sync(); return;
    }
    // seals (Topi): patrol, fill holes, menace climbers
    cur.sealT -= dt;
    if (cur.sealT <= 0 && cur.seals.length < 3 + cur.stage) {
      cur.sealT = Math.max(2.2, 4.5 - cur.stage * 0.3);
      const row = Math.min(cur.floors - 1, cur.checkpointRow + 1 + Math.floor(Math.random() * 3));
      const fromLeft = Math.random() < 0.5;
      cur.seals.push({ x: fromLeft ? 30 : W - 30, row, vx: (fromLeft ? 1 : -1) * (52 + cur.stage * 7) });
    }
    for (const seal of [...cur.seals]) {
      seal.x += seal.vx * dt;
      const aheadCol = Math.max(0, Math.min(COLS - 1, Math.floor((seal.x + Math.sign(seal.vx) * 30) / TILE)));
      if (seal.row > 0 && !cur.rows[seal.row][aheadCol]) {
        cur.rows[seal.row][aheadCol] = true; // Topi fills your hole!
        seal.vx = -seal.vx;
        cur.msg = '🦭 A Topi seal filled a hole in the ice!';
      }
      if (seal.x < 26 || seal.x > W - 26) seal.vx = -seal.vx;
      const sy = rowY(seal.row) - 20;
      const hammerHit = cur.swingT > 0 && Math.abs(seal.x - (cur.px + cur.face * 44)) < 46 && Math.abs(sy - cur.py) < 52;
      if (hammerHit) {
        cur.seals = cur.seals.filter((x) => x !== seal);
        cur.kills++; cur.score += 300; sfx.score(); cur.msg = '🔨 Seal bonked! +300';
      } else if (cur.invuln <= 0 && Math.abs(seal.x - cur.px) < 38 && Math.abs(sy - cur.py) < 44) {
        loseLife(cur, '🦭 A Topi seal knocked you off!'); draw(); sync(); return;
      }
    }
    // Nitpicker birds swoop across
    cur.birdT -= dt;
    if (cur.birdT <= 0) {
      cur.birdT = Math.max(3.5, 7 - cur.stage * 0.4);
      const fromLeft = Math.random() < 0.5;
      cur.birds.push({ x: fromLeft ? -30 : W + 30, y: cur.py - 60 - Math.random() * 90, vx: (fromLeft ? 1 : -1) * (150 + cur.stage * 16), t: 0 });
    }
    for (const b of [...cur.birds]) {
      b.t += dt; b.x += b.vx * dt;
      const by = b.y + Math.sin(b.t * 5) * 26;
      if (b.x < -60 || b.x > W + 60) { cur.birds = cur.birds.filter((x) => x !== b); continue; }
      const hammerHit = cur.swingT > 0 && Math.abs(b.x - (cur.px + cur.face * 44)) < 50 && Math.abs(by - cur.py) < 56;
      if (hammerHit) {
        cur.birds = cur.birds.filter((x) => x !== b);
        cur.kills++; cur.score += 500; sfx.score(); cur.msg = '🔨 Nitpicker swatted! +500';
      } else if (cur.invuln <= 0 && Math.abs(b.x - cur.px) < 36 && Math.abs(by - cur.py) < 42) {
        loseLife(cur, '🐦 A Nitpicker pecked you off the ice!'); draw(); sync(); return;
      }
    }
    for (const v of cur.vegs) {
      if (!v.taken && Math.abs(v.x - cur.px) < 40 && Math.abs(rowY(v.row) - 24 - cur.py) < 52) {
        v.taken = true; cur.score += v.pts; sfx.win();
        cur.msg = `${v.kind} Vegetable bonus! +${v.pts}`;
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#082f49'); grad.addColorStop(1, '#0e5a7d');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 46; i++) {
      const sx = (i * 167) % W, sy = ((i * 211 - cur.camY * 0.35) % H + H) % H;
      g.fillRect(sx, sy, 2.4, 2.4);
    }
    g.font = '30px serif'; g.textAlign = 'center'; g.fillText('🌙', 664, 42);
    // floors of ice bricks
    for (let r = 0; r <= cur.floors; r++) {
      const y = rowY(r) - cur.camY;
      if (y < -40 || y > H + 40) continue;
      for (let c = 0; c < COLS; c++) {
        if (!cur.rows[r][c]) continue;
        const x = c * TILE;
        g.fillStyle = r === cur.floors ? '#fde68a' : r === 0 ? '#bae6fd' : (r + c) % 2 ? '#7dd3fc' : '#a5e3fc';
        g.fillRect(x + 1, y, TILE - 2, 18);
        g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(x + 1, y, TILE - 2, 5);
        g.strokeStyle = 'rgba(8,74,110,0.55)'; g.lineWidth = 1;
        g.strokeRect(x + 1.5, y + 0.5, TILE - 3, 17);
        if ((r * 7 + c * 3) % 5 === 0) { // crack detail
          g.beginPath(); g.moveTo(x + 14, y + 6); g.lineTo(x + 26, y + 13); g.lineTo(x + 40, y + 8); g.stroke();
        }
      }
      g.fillStyle = 'rgba(255,255,255,0.75)'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left';
      if (r > 0) g.fillText(r === cur.floors ? 'SUMMIT' : `${r}`, 6, y - 5);
    }
    for (const v of cur.vegs) {
      if (v.taken) continue;
      const y = rowY(v.row) - cur.camY - 14;
      if (y < -40 || y > H + 40) continue;
      g.font = '32px serif'; g.textAlign = 'center'; g.fillText(v.kind, v.x, y);
    }
    const condorX = W / 2 + Math.sin(cur.condorT * 0.9) * 190;
    const condorY = cur.summitY - 96 + Math.sin(cur.condorT * 2.2) * 12 - cur.camY;
    if (condorY > -80 && condorY < H + 60) {
      g.font = '58px serif'; g.textAlign = 'center'; g.fillText('🦅', condorX, condorY + 20);
      g.font = 'bold 13px sans-serif'; g.fillStyle = '#fde68a';
      g.fillText('GRAB THE CONDOR!', condorX, condorY - 34);
    }
    for (const seal of cur.seals) {
      const y = rowY(seal.row) - cur.camY - 6;
      if (y < -50 || y > H + 50) continue;
      g.font = '40px serif'; g.textAlign = 'center'; g.fillText('🦭', seal.x, y);
    }
    for (const b of cur.birds) {
      const y = b.y + Math.sin(b.t * 5) * 26 - cur.camY;
      g.font = '36px serif'; g.textAlign = 'center'; g.fillText('🐦', b.x, y + 12);
    }
    const py = cur.py - cur.camY;
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      g.fillStyle = '#2563eb'; // blue parka
      g.beginPath(); g.roundRect(cur.px - 17, py - 8, 34, 34, 10); g.fill();
      g.fillStyle = '#fcd9b8';
      g.beginPath(); g.arc(cur.px, py - 18, 13, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1d4ed8';
      g.beginPath(); g.arc(cur.px, py - 24, 14, Math.PI, Math.PI * 2); g.fill();
      g.font = cur.swingT > 0 ? '40px serif' : '28px serif'; g.textAlign = 'center';
      g.fillText('🔨', cur.px + cur.face * (cur.swingT > 0 ? 42 : 28), py + (cur.swingT > 0 ? -16 : 8));
    }
    const pct = Math.max(0, Math.min(100, Math.round(-cur.py / -cur.summitY * 100)));
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage ${cur.stage} · Floor ${cur.checkpointRow}/${cur.floors} · ${pct}% up`, 18, 28);
    g.textAlign = 'right';
    g.fillText(`Score ${cur.score} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 18, 28);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; },
    onPointerLeave: () => { ref.current.touch = 0; },
  });
  const pct = Math.max(0, Math.min(100, Math.round(-s.py / -s.summitY * 100)));
  return (
    <div data-testid="ice-climber-board" data-phase={s.phase} data-score={s.score} data-stage={s.stage}
      data-lives={s.lives} data-floor={s.checkpointRow} data-floors={s.floors}
      data-height={pct} data-broken={s.broken} data-kills={s.kills}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['Floor', `${s.checkpointRow}/${s.floors}`], ['Height', `${pct}%`], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary !px-3 !py-1.5" onClick={togglePause}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={togglePause}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Ice Climber game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-6 !py-3" onClick={start}>🧊 Start climbing</button>}
        {s.phase === 'clear' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-6 !py-3" onClick={nextStage}>🦅 Next mountain ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-6 !py-3" onClick={start}>Climb again ▶</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Move left" className="btn-primary !px-5 !py-4" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Jump" className="btn-secondary !px-5 !py-4"
          onPointerDown={(e) => { e.preventDefault(); jump(); }}>▲ Jump</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-5 !py-4" {...pad(1)}>▶</button>
        <button type="button" aria-label="Swing hammer" className="btn-primary !px-5 !py-4"
          onPointerDown={(e) => { e.preventDefault(); swing(); }}>🔨 Hammer</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">
        ◀ ▶ move · W jump (head-smash bricks!) · Space hammer · seals fill your holes — bonk them ·
        vegetables = bonus · leap for the condor 🦅 at the summit
      </p>
    </div>
  );
}
