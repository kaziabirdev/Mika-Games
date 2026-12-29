import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Wrecking Crew: Mario the demolition man! Smash every wall panel
// in the building with your hammer, climb ladders between floors,
// dodge Gotchawrenches and Foreman Spike, and chain the bombs.
// Clear all panels to finish the phase.
const W = 720, H = 460;
const FLOORS = [404, 318, 232, 146]; // platform top y per floor
interface Wall { x: number; floor: number; hp: number; bomb: boolean; gone: boolean }
interface Foe { x: number; floor: number; vx: number; kind: 'wrench' | 'spike'; stun: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; pvy: number; face: number;
  onGround: boolean; climbing: boolean; walls: Wall[]; foes: Foe[];
  score: number; lives: number; level: number; smashed: number; swingCd: number; swingT: number;
  invuln: number; keys: Set<string>; touch: number; hammering: boolean; msg: string;
}
function setup(level: number): Pick<S, 'walls' | 'foes'> {
  const walls: Wall[] = [];
  FLOORS.forEach((_, f) => {
    const count = 5 + Math.min(3, level);
    for (let i = 0; i < count; i++) {
      const x = 90 + i * (560 / count) + ((f * 37 + i * 53) % 30);
      walls.push({ x, floor: f, hp: i % 3 === 2 ? 2 : 1, bomb: i === 2, gone: false });
    }
  });
  const foes: Foe[] = [
    { x: 560, floor: 0, vx: -44 - level * 6, kind: 'wrench', stun: 0 },
    { x: 180, floor: 1, vx: 48 + level * 6, kind: 'wrench', stun: 0 },
    { x: 480, floor: 2, vx: -52 - level * 6, kind: 'spike', stun: 0 },
    { x: 260, floor: 3, vx: 56 + level * 6, kind: 'wrench', stun: 0 },
  ];
  return { walls, foes };
}
const LADDERS = [{ x: 130, from: 0 }, { x: 590, from: 1 }, { x: 200, from: 2 }, { x: 520, from: 0 }, { x: 360, from: 1 }];
const fresh = (): S => ({
  phase: 'ready', px: 70, py: FLOORS[0], pvy: 0, face: 1, onGround: true, climbing: false,
  score: 0, lives: 3, level: 1, smashed: 0, swingCd: 0, swingT: 0, invuln: 0,
  keys: new Set(), touch: 0, hammering: false,
  msg: 'Smash every wall panel! Space swings the hammer, ladders connect floors, bombs chain!',
  ...setup(1),
});
export default function WreckingCrew() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('wrecking-crew'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.hammering = true;
      if ((ref.current.phase === 'ready' || ref.current.phase === 'over') && e.key === ' ') start();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.hammering = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const smashAt = (cur: S, wall: Wall, chained: boolean) => {
    if (wall.gone) return;
    wall.hp--;
    if (wall.hp > 0) { sfx.hit(); return; }
    wall.gone = true; cur.smashed++;
    cur.score += wall.bomb ? 300 : 100;
    sfx.score();
    if (wall.bomb) {
      cur.msg = '💣 Bomb chain! Neighbouring panels smashed!';
      for (const w of cur.walls) if (!w.gone && w.floor === wall.floor && Math.abs(w.x - wall.x) < 130) smashAt(cur, w, true);
    } else if (!chained) cur.msg = `🧱 Panel smashed! ${cur.walls.filter((w) => !w.gone).length} to go.`;
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.swingCd -= dt; cur.swingT = Math.max(0, cur.swingT - dt);
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    // ladders
    const ladder = LADDERS.find((l) => Math.abs(cur.px - l.x) < 24 &&
      cur.py <= FLOORS[l.from] + 4 && cur.py >= FLOORS[l.from + 1] - 4);
    if (ladder && (k.has('arrowup') || k.has('arrowdown') || k.has('w') || k.has('s'))) cur.climbing = true;
    if (cur.climbing && ladder) {
      cur.px = ladder.x; cur.pvy = 0;
      if (k.has('arrowup') || k.has('w')) cur.py -= 165 * dt;
      if (k.has('arrowdown') || k.has('s')) cur.py += 165 * dt;
      if (cur.py <= FLOORS[ladder.from + 1]) { cur.py = FLOORS[ladder.from + 1]; cur.climbing = false; cur.onGround = true; }
      if (cur.py >= FLOORS[ladder.from]) { cur.py = FLOORS[ladder.from]; cur.climbing = false; cur.onGround = true; }
      if (move) cur.climbing = false;
    } else {
      cur.climbing = false;
      cur.px += move * 235 * dt;
      if (move) cur.face = Math.sign(move);
      cur.px = Math.max(36, Math.min(W - 36, cur.px));
      // gravity + floor landing (fall through gaps at edges of upper floors)
      const floorBelow = FLOORS.filter((y) => y >= cur.py - 2).sort((a, b) => a - b)[0] ?? FLOORS[0];
      if (!cur.onGround || cur.py < floorBelow - 1) {
        cur.pvy += 1500 * dt; cur.py += cur.pvy * dt;
        if (cur.py >= floorBelow) { cur.py = floorBelow; cur.pvy = 0; cur.onGround = true; }
      }
      // walk off upper floor edge gaps
      const fi = FLOORS.indexOf(cur.py);
      if (fi > 0 && (cur.px < 52 || cur.px > W - 52)) cur.onGround = false;
    }
    // hammer
    if (cur.hammering && cur.swingCd <= 0) {
      cur.swingCd = 0.34; cur.swingT = 0.18; sfx.click();
      const hx = cur.px + cur.face * 44;
      const wall = cur.walls.find((w) => !w.gone && Math.abs(w.x - hx) < 46 && Math.abs(FLOORS[w.floor] - cur.py) < 30);
      if (wall) smashAt(cur, wall, false);
      const foe = cur.foes.find((f) => f.stun <= 0 && Math.abs(f.x - hx) < 48 && Math.abs(FLOORS[f.floor] - cur.py) < 30);
      if (foe) { foe.stun = 3; foe.vx = -foe.vx; cur.score += 200; cur.msg = foe.kind === 'spike' ? '🔨 Foreman Spike bonked! +200' : '🔨 Gotchawrench bonked! +200'; sfx.score(); }
    }
    // foes patrol
    for (const f of cur.foes) {
      if (f.stun > 0) { f.stun -= dt; continue; }
      f.x += f.vx * dt;
      if (f.x < 48 || f.x > W - 48) { f.vx = -f.vx; f.x = Math.max(48, Math.min(W - 48, f.x)); }
      if (cur.invuln <= 0 && Math.abs(f.x - cur.px) < 30 && Math.abs(FLOORS[f.floor] - cur.py) < 30) {
        cur.lives--; cur.invuln = 2.6; sfx.hit();
        cur.msg = f.kind === 'spike' ? '💥 Foreman Spike caught you!' : '💥 Gotchawrench got you!';
        cur.px = 70; cur.py = FLOORS[0];
        if (cur.lives <= 0) {
          cur.phase = 'over'; submit(cur.score); sfx.over();
          cur.msg = `🏚️ Demolition over! Score ${cur.score}, phase ${cur.level}, ${cur.smashed} panels smashed.`;
        }
      }
    }
    if (cur.phase === 'play' && cur.walls.every((w) => w.gone)) {
      cur.level++; cur.score += 1000;
      const next = setup(cur.level); cur.walls = next.walls; cur.foes = next.foes;
      cur.px = 70; cur.py = FLOORS[0]; cur.invuln = 2;
      cur.msg = `🏗️ Phase ${cur.level - 1} demolished! +1000. Phase ${cur.level} — more panels, faster crew!`;
      sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    g.fillStyle = '#1e293b'; g.fillRect(0, 0, W, H);
    g.font = '24px serif'; g.textAlign = 'center';
    g.fillText('🌙', 680, 36); g.fillText('🏢', 40, 36);
    // floors
    FLOORS.forEach((y, f) => {
      g.fillStyle = '#78716c'; g.fillRect(28, y, W - 56, 12);
      g.fillStyle = '#a8a29e'; g.fillRect(28, y, W - 56, 4);
      g.fillStyle = '#fbbf24'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left';
      g.fillText(`${f + 1}F`, 34, y - 6);
    });
    // ladders
    g.strokeStyle = '#d6d3d1'; g.lineWidth = 3;
    for (const l of LADDERS) {
      const top = FLOORS[l.from + 1], bot = FLOORS[l.from];
      g.beginPath(); g.moveTo(l.x - 10, top); g.lineTo(l.x - 10, bot); g.moveTo(l.x + 10, top); g.lineTo(l.x + 10, bot); g.stroke();
      for (let y = top + 12; y < bot; y += 16) { g.beginPath(); g.moveTo(l.x - 10, y); g.lineTo(l.x + 10, y); g.stroke(); }
    }
    // walls
    for (const w of cur.walls) {
      if (w.gone) continue;
      const y = FLOORS[w.floor];
      g.fillStyle = w.bomb ? '#7f1d1d' : w.hp > 1 ? '#b45309' : '#dc2626';
      g.fillRect(w.x - 24, y - 58, 48, 58);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2;
      for (let r = 0; r < 4; r++) { g.beginPath(); g.moveTo(w.x - 24, y - 58 + r * 15); g.lineTo(w.x + 24, y - 58 + r * 15); g.stroke(); }
      g.font = '22px serif'; g.textAlign = 'center';
      if (w.bomb) g.fillText('💣', w.x, y - 18);
      else if (w.hp > 1) g.fillText('🧱', w.x, y - 18);
    }
    // foes
    for (const f of cur.foes) {
      g.font = '36px serif'; g.textAlign = 'center';
      g.fillText(f.stun > 0 ? '💫' : f.kind === 'spike' ? '👷' : '🔧', f.x, FLOORS[f.floor] - 8);
    }
    // Mario + hammer
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      g.font = '40px serif'; g.textAlign = 'center';
      g.fillText('👷‍♂️', cur.px, cur.py - 6);
      const hx = cur.px + cur.face * (cur.swingT > 0 ? 46 : 30);
      g.font = '30px serif';
      g.fillText('🔨', hx, cur.py - (cur.swingT > 0 ? 34 : 22));
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Phase ${cur.level} · panels left ${cur.walls.filter((w) => !w.gone).length}`, 18, 30);
    g.textAlign = 'right';
    g.fillText(`Score ${cur.score} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 18, 30);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; },
    onPointerLeave: () => { ref.current.touch = 0; },
  });
  const climb = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.keys.add(key); },
    onPointerUp: () => ref.current.keys.delete(key),
    onPointerLeave: () => ref.current.keys.delete(key),
  });
  return (
    <div data-testid="wrecking-crew-board" data-phase={s.phase} data-score={s.score} data-level={s.level} data-smashed={s.smashed} data-lives={s.lives} data-left={s.walls.filter((w) => !w.gone).length}>
      <Hud items={[['Score', s.score], ['Phase', s.level], ['Panels left', s.walls.filter((w) => !w.gone).length], ['Lives', s.lives], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Wrecking Crew game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🔨 Start demolition</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Demolish again ▶</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Move left" className="btn-primary !px-4 !py-4" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Climb up" className="btn-secondary !px-4 !py-4" {...climb('arrowup')}>▲</button>
        <button type="button" aria-label="Climb down" className="btn-secondary !px-4 !py-4" {...climb('arrowdown')}>▼</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-4 !py-4" {...pad(1)}>▶</button>
        <button type="button" aria-label="Swing hammer" className="btn-primary !px-5 !py-4"
          onPointerDown={(e) => { e.preventDefault(); ref.current.hammering = true; }}
          onPointerUp={() => { ref.current.hammering = false; }}
          onPointerLeave={() => { ref.current.hammering = false; }}>🔨 Hammer</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · ▲ ▼ ladders · Space hammer · smash all panels, chain bombs, bonk the crew</p>
    </div>
  );
}
