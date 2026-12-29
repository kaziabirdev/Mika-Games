import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Flicky-style platformer: round up the lost chicks — they follow you in
// a line — and lead them to the exit door. Cats patrol the floors; a
// touch costs a life and scatters your chicks. Delivering several chicks
// at once earns a chain bonus. Clear every chick to advance a level.
const W = 720, H = 500;
const FLOORS = [452, 372, 292, 212, 132]; // y of floor tops, ground first
interface Chick { x: number; y: number; floor: number; state: 'lost' | 'follow' | 'saved'; trail: { x: number; y: number }[] }
interface Cat { x: number; floor: number; dir: number; speed: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; vy: number; dir: number; grounded: boolean;
  chicks: Chick[]; cats: Cat[]; score: number; lives: number; level: number; saved: number; invuln: number; msg: string;
}
function makeLevel(level: number): Pick<S, 'chicks' | 'cats'> {
  const nChicks = Math.min(5 + level, 9);
  const chicks: Chick[] = [];
  for (let i = 0; i < nChicks; i++) {
    const floor = i < 2 ? 1 : 1 + Math.floor(Math.random() * 4);
    chicks.push({ x: 60 + Math.random() * (W - 160), y: FLOORS[floor], floor, state: 'lost', trail: [] });
  }
  const cats: Cat[] = [];
  const nCats = Math.min(1 + level, 4);
  for (let i = 0; i < nCats; i++) {
    cats.push({ x: 120 + Math.random() * (W - 240), floor: Math.floor(Math.random() * 5), dir: Math.random() < 0.5 ? -1 : 1, speed: 46 + level * 12 + Math.random() * 22 });
  }
  return { chicks, cats };
}
const fresh = (): S => ({
  phase: 'play', x: 70, y: FLOORS[0], vy: 0, dir: 1, grounded: true,
  ...makeLevel(1), score: 0, lives: 3, level: 1, saved: 0, invuln: 0,
  msg: '🐤 Flicky — gather the chicks and lead them to the door (right, ground floor)!',
});
const DOOR_X = W - 62;

export default function Flicky() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('flicky');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat && (e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w')) jumpQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    const sp = 265;
    if (keys.current.has('arrowleft') || keys.current.has('a')) { cur.x -= sp * dt; cur.dir = -1; }
    if (keys.current.has('arrowright') || keys.current.has('d')) { cur.x += sp * dt; cur.dir = 1; }
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    if (jumpQ.current) {
      jumpQ.current = false;
      if (cur.grounded) { cur.vy = -560; cur.grounded = false; sfx.click(); }
    }
    if (!cur.grounded) {
      const prevY = cur.y;
      cur.vy += 1500 * dt;
      cur.y += cur.vy * dt;
      if (cur.vy > 0) {
        for (let i = 0; i < FLOORS.length; i++) {
          const fy = FLOORS[i];
          const inGap = i > 0 && (i % 2 === 1 ? cur.x < 90 : cur.x > W - 90);
          if (!inGap && prevY <= fy + 2 && cur.y >= fy) { cur.y = fy; cur.vy = 0; cur.grounded = true; break; }
        }
      }
      if (cur.y > FLOORS[0]) { cur.y = FLOORS[0]; cur.vy = 0; cur.grounded = true; }
    } else {
      // walk off a floor edge? floors span full width with gaps at alternating ends
      const fi = FLOORS.indexOf(cur.y);
      if (fi > 0) {
        const gapLeft = fi % 2 === 1;
        if ((gapLeft && cur.x < 90) || (!gapLeft && cur.x > W - 90)) { cur.grounded = false; cur.vy = 30; }
      }
    }
    // chicks: collect + follow in a trail chain
    const followers = cur.chicks.filter((c) => c.state === 'follow');
    for (const c of cur.chicks) {
      if (c.state === 'lost' && Math.abs(c.x - cur.x) < 44 && Math.abs(c.y - cur.y) < 52) {
        c.state = 'follow'; c.trail = [];
        cur.msg = `🐤 Chick following! ${followers.length + 1} in line — lead them to the door.`;
        sfx.eat();
      }
    }
    const line = cur.chicks.filter((c) => c.state === 'follow');
    line.forEach((c, i) => {
      const target = i === 0 ? { x: cur.x - cur.dir * 34, y: cur.y } : { x: line[i - 1].x, y: line[i - 1].y };
      const dx = target.x - c.x, dy = target.y - c.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        const step = Math.min(dist, 330 * dt);
        c.x += (dx / dist) * step; c.y += (dy / dist) * step;
      }
    });
    // deliver at the door
    if (line.length && cur.y === FLOORS[0] && cur.x > DOOR_X - 26) {
      const n = line.length;
      const pts = n * 200 + (n >= 3 ? (n - 2) * 300 : 0);
      cur.score += pts; cur.saved += n;
      for (const c of line) c.state = 'saved';
      cur.msg = `🚪 Delivered ${n} chick${n > 1 ? 's' : ''}! +${pts}${n >= 3 ? ' (chain bonus!)' : ''}`;
      sfx.score();
      if (cur.chicks.every((c) => c.state === 'saved')) {
        cur.level++;
        const next = makeLevel(cur.level);
        cur.chicks = next.chicks; cur.cats = next.cats;
        cur.x = 70; cur.y = FLOORS[0]; cur.vy = 0; cur.grounded = true; cur.invuln = 1.5;
        cur.score += 500;
        cur.msg = `🎉 Level clear! +500. Level ${cur.level}: ${cur.chicks.length} chicks, ${cur.cats.length} cats.`;
        sfx.win();
      }
    }
    // cats patrol and chase on their floor
    for (const cat of cur.cats) {
      const fy = FLOORS[cat.floor];
      if (Math.abs(cur.y - fy) < 10 && Math.abs(cur.x - cat.x) < 260) cat.dir = cur.x > cat.x ? 1 : -1;
      cat.x += cat.dir * cat.speed * dt;
      if (cat.x < 36) { cat.x = 36; cat.dir = 1; }
      if (cat.x > W - 36) { cat.x = W - 36; cat.dir = -1; }
      if (cur.invuln <= 0 && Math.abs(cat.x - cur.x) < 27 && Math.abs(fy - cur.y) < 36) {
        cur.lives--; sfx.hit();
        for (const c of cur.chicks) if (c.state === 'follow') {
          c.state = 'lost';
          c.floor = 1 + Math.floor(Math.random() * 4);
          c.x = 60 + Math.random() * (W - 160); c.y = FLOORS[c.floor];
        }
        if (cur.lives <= 0) {
          cur.phase = 'over';
          cur.msg = `🐱 Caught! Game over — score ${cur.score}, saved ${cur.saved} chicks, level ${cur.level}.`;
          submit(cur.score); sfx.over();
        } else {
          cur.msg = `🐱 Cat got you! Chicks scattered. ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`;
          cur.x = 70; cur.y = FLOORS[0]; cur.vy = 0; cur.grounded = true; cur.invuln = 2;
        }
        break;
      }
    }
    draw();
    sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#fef3c7'); grad.addColorStop(1, '#fde68a');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // floors with alternating gaps
    FLOORS.forEach((fy, i) => {
      ctx.fillStyle = i === 0 ? '#92400e' : '#b45309';
      const gapLeft = i % 2 === 1;
      if (i === 0) ctx.fillRect(0, fy, W, H - fy);
      else if (gapLeft) ctx.fillRect(90, fy, W - 90, 12);
      else ctx.fillRect(0, fy, W - 90, 12);
    });
    // door
    ctx.fillStyle = '#065f46';
    ctx.fillRect(DOOR_X - 24, FLOORS[0] - 74, 48, 74);
    ctx.fillStyle = '#a7f3d0';
    ctx.fillRect(DOOR_X - 18, FLOORS[0] - 68, 36, 68);
    ctx.font = '26px serif'; ctx.textAlign = 'center';
    ctx.fillText('🚪', DOOR_X, FLOORS[0] - 38);
    // chicks
    ctx.font = '26px serif';
    for (const c of cur.chicks) if (c.state !== 'saved') ctx.fillText('🐤', c.x, c.y - 4);
    // cats
    ctx.font = '34px serif';
    for (const cat of cur.cats) ctx.fillText('🐱', cat.x, FLOORS[cat.floor] - 4);
    // player (blue bird)
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '38px serif';
      ctx.save();
      ctx.translate(cur.x, cur.y - 8);
      if (cur.dir < 0) ctx.scale(-1, 1);
      ctx.fillText('🐦', 0, 12);
      ctx.restore();
    }
    ctx.fillStyle = '#78350f';
    ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    const left = cur.chicks.filter((c) => c.state !== 'saved').length;
    ctx.fillText(`Level ${cur.level} · Chicks to save ${left} · Saved ${cur.saved}`, 12, 24);
  };
  useEffect(() => { draw(); });
  const following = s.chicks.filter((c) => c.state === 'follow').length;
  return (
    <div data-testid="flicky-board" data-phase={s.phase} data-score={s.score} data-saved={s.saved} data-following={following} data-lives={s.lives} data-level={s.level}>
      <Hud items={[['Score', s.score], ['Best', best], ['Level', s.level], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Saved', s.saved]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Flicky playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-5" aria-label="Left"
          onPointerDown={() => keys.current.add('arrowleft')} onPointerUp={() => keys.current.delete('arrowleft')} onPointerLeave={() => keys.current.delete('arrowleft')}>◀</button>
        <button type="button" className="btn-primary !px-5" aria-label="Jump" onPointerDown={() => { jumpQ.current = true; }}>▲ Jump</button>
        <button type="button" className="btn-secondary !px-5" aria-label="Right"
          onPointerDown={() => keys.current.add('arrowright')} onPointerUp={() => keys.current.delete('arrowright')} onPointerLeave={() => keys.current.delete('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Space/▲ jump between floors (gaps alternate sides) · chicks follow in a line · 200 per chick + chain bonus.</p>
    </div>
  );
}
