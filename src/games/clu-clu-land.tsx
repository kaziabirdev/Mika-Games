import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Clu Clu Land: Bubbles the fish swims the lanes of an undersea
// maze, swinging around turn posts. Gold ingots hide under the
// floor in a secret picture — swim over them to reveal the shape.
// Sea urchins patrol; stun them with your sonic wave (Space), then
// squash them against the wall. Reveal every ingot to clear.
const W = 720, H = 460;
const COLS = 9, ROWS = 6, GX = 92, GY = 84, DX = 67, DY = 62;
const cellX = (c: number) => GX + c * DX;
const cellY = (r: number) => GY + r * DY;
interface Urchin { x: number; y: number; dx: number; dy: number; stun: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; dx: number; dy: number;
  wantX: number; wantY: number; ingots: Set<string>; found: Set<string>; urchins: Urchin[];
  score: number; lives: number; level: number; kills: number; invuln: number; waveCd: number;
  keys: Set<string>; msg: string;
}
// secret pictures as [col,row] ingot cells
const PICTURES: [number, number][][] = [
  [[4,0],[3,1],[5,1],[2,2],[6,2],[1,3],[7,3],[2,4],[6,4],[3,5],[5,5],[4,2],[4,3]], // heart-ish
  [[4,0],[4,1],[4,2],[4,3],[4,4],[4,5],[1,2],[2,2],[3,2],[5,2],[6,2],[7,2],[2,4],[6,4]], // anchor
  [[2,0],[6,0],[3,1],[5,1],[4,2],[1,3],[7,3],[2,4],[6,4],[3,5],[5,5],[4,4]], // star
];
function setup(level: number): Pick<S, 'ingots' | 'found' | 'urchins'> {
  const pic = PICTURES[(level - 1) % PICTURES.length];
  const ingots = new Set(pic.map(([c, r]) => `${c},${r}`));
  const urchins: Urchin[] = [
    { x: cellX(7), y: cellY(1), dx: -1, dy: 0, stun: 0 },
    { x: cellX(1), y: cellY(4), dx: 1, dy: 0, stun: 0 },
    { x: cellX(5), y: cellY(5), dx: 0, dy: -1, stun: 0 },
  ].slice(0, 2 + Math.min(1, level - 1));
  return { ingots, found: new Set(), urchins };
}
const fresh = (): S => ({
  phase: 'ready', px: cellX(0), py: cellY(2), dx: 1, dy: 0, wantX: 1, wantY: 0,
  score: 0, lives: 3, level: 1, kills: 0, invuln: 0, waveCd: 0, keys: new Set(),
  msg: 'Swim the lanes! Arrow keys steer at turn posts, Space fires a sonic wave. Reveal the hidden gold picture!',
  ...setup(1),
});
export default function CluCluLand() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('clu-clu-land'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const steer = (x: number, y: number) => { ref.current.wantX = x; ref.current.wantY = y; };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') steer(-1, 0);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') steer(1, 0);
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') steer(0, -1);
      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') steer(0, 1);
      if ((ref.current.phase === 'ready' || ref.current.phase === 'over') && e.key === ' ') start();
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const atPost = (x: number, y: number) => {
    const c = Math.round((x - GX) / DX), r = Math.round((y - GY) / DY);
    return Math.abs(x - cellX(c)) < 7 && Math.abs(y - cellY(r)) < 7 ? { c, r } : null;
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.waveCd -= dt;
    const speed = 175 + cur.level * 8;
    // turn at posts toward wanted direction (reverse anytime)
    const post = atPost(cur.px, cur.py);
    if (post) {
      if ((cur.wantX === -cur.dx && cur.wantY === -cur.dy) || (cur.wantX !== cur.dx || cur.wantY !== cur.dy)) {
        const nc = post.c + cur.wantX, nr = post.r + cur.wantY;
        if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS) {
          cur.px = cellX(post.c); cur.py = cellY(post.r);
          cur.dx = cur.wantX; cur.dy = cur.wantY;
        }
      }
    }
    cur.px += cur.dx * speed * dt; cur.py += cur.dy * speed * dt;
    // bounce off maze edges
    if (cur.px < cellX(0)) { cur.px = cellX(0); cur.dx = 1; cur.wantX = 1; }
    if (cur.px > cellX(COLS - 1)) { cur.px = cellX(COLS - 1); cur.dx = -1; cur.wantX = -1; }
    if (cur.py < cellY(0)) { cur.py = cellY(0); cur.dy = 1; cur.wantY = 1; }
    if (cur.py > cellY(ROWS - 1)) { cur.py = cellY(ROWS - 1); cur.dy = -1; cur.wantY = -1; }
    // reveal ingots
    const pc = Math.round((cur.px - GX) / DX), pr = Math.round((cur.py - GY) / DY);
    const key = `${pc},${pr}`;
    if (cur.ingots.has(key) && !cur.found.has(key) &&
        Math.abs(cur.px - cellX(pc)) < 26 && Math.abs(cur.py - cellY(pr)) < 24) {
      cur.found.add(key); cur.score += 200; sfx.score();
      cur.msg = `🪙 Gold ingot! ${cur.found.size}/${cur.ingots.size} of the picture revealed.`;
    }
    // sonic wave
    if ((cur.keys.has(' ') || cur.keys.has('x')) && cur.waveCd <= 0) {
      cur.waveCd = 0.7; sfx.click();
      for (const u of cur.urchins) {
        const ahead = (u.x - cur.px) * cur.dx + (u.y - cur.py) * cur.dy;
        const side = Math.abs((u.x - cur.px) * cur.dy - (u.y - cur.py) * cur.dx);
        if (ahead > 0 && ahead < 190 && side < 34) { u.stun = 3.2; cur.msg = '🌊 Urchin stunned! Swim into it to squash it!'; }
      }
    }
    // urchins patrol lanes
    for (const u of cur.urchins) {
      if (u.stun > 0) u.stun -= dt;
      else {
        const us = 92 + cur.level * 10;
        u.x += u.dx * us * dt; u.y += u.dy * us * dt;
        const up2 = atPost(u.x, u.y);
        if (up2 && Math.random() < dt * 1.4) {
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, y]) => {
            const nc = up2.c + x, nr = up2.r + y;
            return nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS && !(x === -u.dx && y === -u.dy);
          });
          if (dirs.length) { const [x, y] = dirs[Math.floor(Math.random() * dirs.length)]; u.dx = x; u.dy = y; u.x = cellX(up2.c); u.y = cellY(up2.r); }
        }
        if (u.x < cellX(0) || u.x > cellX(COLS - 1)) { u.dx = -u.dx; u.x = Math.max(cellX(0), Math.min(cellX(COLS - 1), u.x)); }
        if (u.y < cellY(0) || u.y > cellY(ROWS - 1)) { u.dy = -u.dy; u.y = Math.max(cellY(0), Math.min(cellY(ROWS - 1), u.y)); }
      }
      if (Math.hypot(u.x - cur.px, u.y - cur.py) < 34) {
        if (u.stun > 0) {
          cur.urchins = cur.urchins.filter((x) => x !== u);
          cur.kills++; cur.score += 500; sfx.score();
          cur.msg = '💥 Urchin squashed! +500';
        } else if (cur.invuln <= 0) {
          cur.lives--; cur.invuln = 2.2; sfx.hit();
          cur.msg = '🦔 Ouch! A sea urchin pricked Bubbles!';
          cur.px = cellX(0); cur.py = cellY(2); cur.dx = 1; cur.dy = 0; cur.wantX = 1; cur.wantY = 0;
          if (cur.lives <= 0) {
            cur.phase = 'over'; submit(cur.score); sfx.over();
            cur.msg = `🌊 Game over! Score ${cur.score}, stage ${cur.level}, picture ${cur.found.size}/${cur.ingots.size}.`;
          }
        }
      }
    }
    if (cur.phase === 'play' && cur.found.size >= cur.ingots.size) {
      cur.level++; cur.score += 1000;
      const next = setup(cur.level);
      cur.ingots = next.ingots; cur.found = next.found; cur.urchins = next.urchins;
      cur.px = cellX(0); cur.py = cellY(2); cur.dx = 1; cur.dy = 0; cur.wantX = 1; cur.wantY = 0; cur.invuln = 2;
      cur.msg = `🖼️ Picture complete! +1000. Stage ${cur.level} — a new hidden shape!`;
      sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#075985'); grad.addColorStop(1, '#082f49');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '22px serif'; g.textAlign = 'center';
    g.fillText('🫧', 40, 60); g.fillText('🪸', 680, 430); g.fillText('🐚', 44, 432); g.fillText('🫧', 676, 70);
    // lanes
    g.strokeStyle = 'rgba(125,211,252,0.5)'; g.lineWidth = 10; g.lineCap = 'round';
    for (let r = 0; r < ROWS; r++) { g.beginPath(); g.moveTo(cellX(0), cellY(r)); g.lineTo(cellX(COLS - 1), cellY(r)); g.stroke(); }
    for (let c = 0; c < COLS; c++) { g.beginPath(); g.moveTo(cellX(c), cellY(0)); g.lineTo(cellX(c), cellY(ROWS - 1)); g.stroke(); }
    // turn posts + ingots
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      g.fillStyle = '#f59e0b';
      g.beginPath(); g.arc(cellX(c), cellY(r), 5, 0, Math.PI * 2); g.fill();
      if (cur.found.has(`${c},${r}`)) { g.font = '30px serif'; g.fillText('🪙', cellX(c), cellY(r) + 10); }
    }
    for (const u of cur.urchins) {
      g.font = '34px serif';
      g.fillText(u.stun > 0 ? '💫' : '🦔', u.x, u.y + 12);
    }
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      g.save(); g.translate(cur.px, cur.py);
      if (cur.dx < 0) g.scale(-1, 1);
      g.font = '40px serif'; g.fillText('🐠', 0, 14);
      g.restore();
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage ${cur.level} · gold ${cur.found.size}/${cur.ingots.size}`, 18, 30);
    g.textAlign = 'right';
    g.fillText(`Score ${cur.score} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 18, 30);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (x: number, y: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); steer(x, y); },
  });
  return (
    <div data-testid="clu-clu-land-board" data-phase={s.phase} data-score={s.score} data-level={s.level} data-found={s.found.size} data-lives={s.lives} data-kills={s.kills}>
      <Hud items={[['Score', s.score], ['Stage', s.level], ['Gold', `${s.found.size}/${s.ingots.size}`], ['Lives', s.lives], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Clu Clu Land game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🐠 Start swimming</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Swim again ▶</button>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        <button type="button" aria-label="Swim left" className="btn-primary !px-6 !py-4" {...pad(-1, 0)}>◀</button>
        <button type="button" aria-label="Swim up" className="btn-secondary !px-6 !py-4" {...pad(0, -1)}>▲</button>
        <button type="button" aria-label="Swim down" className="btn-secondary !px-6 !py-4" {...pad(0, 1)}>▼</button>
        <button type="button" aria-label="Swim right" className="btn-primary !px-6 !py-4" {...pad(1, 0)}>▶</button>
        <button type="button" aria-label="Sonic wave" className="btn-primary !px-8 !py-4"
          onPointerDown={(e) => { e.preventDefault(); ref.current.keys.add(' '); }}
          onPointerUp={() => ref.current.keys.delete(' ')}
          onPointerLeave={() => ref.current.keys.delete(' ')}>🌊 Wave</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows steer at turn posts · Space sonic wave stuns urchins · reveal every gold ingot in the hidden picture</p>
    </div>
  );
}
