import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Mappy-style trampoline platformer: recover the stolen goods from the
// cat gang's mansion. Bounce on trampolines to reach upper floors, drop
// through gaps, and slam doors on cats to stun them. One microwave door
// per level blasts every cat on its floor. Trampolines break after four
// bounces in a row — land somewhere!
const W = 720, H = 520;
const FLOORS = [470, 392, 314, 236, 158, 86];
const SEGMENTS: [number, number][][] = [
  [[30, 690]],
  [[30, 300], [380, 690]],
  [[30, 180], [260, 520], [600, 690]],
  [[30, 420], [500, 690]],
  [[30, 240], [320, 690]],
  [[120, 600]],
];
const TRAMPS = [90, 360, 630];
const ITEM_TYPES = ['📺', '💻', '🎸', '⌚'];
interface Ent { x: number; y: number; vy: number; floor: number; dir: number; stun: number; goro: boolean }
interface Item { x: number; floor: number; type: number; taken: boolean }
interface Door { x: number; floor: number; open: boolean; microwave: boolean; used: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; player: Ent; cats: Ent[]; items: Item[]; doors: Door[];
  score: number; lives: number; level: number; collected: number; lastType: number; trampUse: number[];
  msg: string; invuln: number; kills: number;
}
const onSegment = (floor: number, x: number) => SEGMENTS[floor].some(([a, b]) => x >= a - 4 && x <= b + 4);
function makeLevel(level: number): Pick<S, 'cats' | 'items' | 'doors'> {
  const spots: [number, number][] = [[280, 0], [560, 0], [150, 1], [540, 1], [390, 2], [645, 2], [250, 3], [590, 3], [140, 4], [470, 4], [220, 5], [500, 5]];
  const items = spots.slice(0, 8).map(([x, floor], i) => ({ x, floor, type: i % 4, taken: false }));
  const doorSpots: [number, number][] = [[520, 0], [200, 1], [420, 2], [150, 3], [520, 4], [330, 5]];
  const mw = Math.floor(Math.random() * doorSpots.length);
  const doors = doorSpots.map(([x, floor], i) => ({ x, floor, open: i % 2 === 0, microwave: i === mw, used: false }));
  const catCount = Math.min(3 + level, 6);
  const cats: Ent[] = Array.from({ length: catCount }, (_, i) => {
    const floor = 1 + (i % 5);
    return { x: 140 + i * 95, y: FLOORS[floor], vy: 0, floor, dir: i % 2 ? 1 : -1, stun: 0, goro: level >= 2 && i === 0 };
  });
  return { cats, items, doors };
}
const fresh = (): S => ({
  phase: 'play', player: { x: 200, y: FLOORS[0], vy: 0, floor: 0, dir: 1, stun: 0, goro: false },
  ...makeLevel(1), score: 0, lives: 3, level: 1, collected: 0, lastType: -1, trampUse: [0, 0, 0],
  msg: '🐭 Mappy — recover the stolen goods! Bounce trampolines, slam doors on cats with Space.', invuln: 0, kills: 0,
});

export default function Mappy() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const doorQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('mappy');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.key === ' ' && !e.repeat) doorQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, recovered ${cur.collected} items.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.player = { x: 200, y: FLOORS[0], vy: 0, floor: 0, dir: 1, stun: 0, goro: false };
      cur.trampUse = [0, 0, 0]; cur.invuln = 2;
      for (const c of cur.cats) c.stun = Math.max(c.stun, 1.2);
    }
    sync();
  };
  // shared physics: returns 'landed' | 'bounced' | 'fell' | null
  const physics = (cur: S, e: Ent, dt: number, isPlayer: boolean): string | null => {
    if (e.floor >= 0) {
      // grounded: check support / trampoline
      const ti = TRAMPS.findIndex((tx) => Math.abs(e.x - tx) < 20);
      if (e.floor === 0 && ti >= 0) {
        if (isPlayer) {
          cur.trampUse[ti]++;
          if (cur.trampUse[ti] > 4) { e.floor = -1; e.vy = 60; return 'fell'; }
        }
        e.floor = -1; e.vy = -855; sfx.click();
        return 'bounced';
      }
      if (!onSegment(e.floor, e.x)) { e.floor = -1; e.vy = 30; }
      return null;
    }
    const prevY = e.y;
    e.vy += 850 * dt;
    e.y += e.vy * dt;
    if (e.vy > 0) {
      // falling: land on first floor crossed with support
      for (let f = FLOORS.length - 1; f >= 0; f--) {
        if (prevY <= FLOORS[f] && e.y >= FLOORS[f] && onSegment(f, e.x)) {
          const ti = TRAMPS.findIndex((tx) => Math.abs(e.x - tx) < 20);
          if (f === 0 && ti >= 0) continue; // trampoline handles it below
          e.y = FLOORS[f]; e.floor = f; e.vy = 0;
          if (isPlayer) cur.trampUse = [0, 0, 0];
          return 'landed';
        }
      }
      if (e.y >= FLOORS[0]) {
        const ti = TRAMPS.findIndex((tx) => Math.abs(e.x - tx) < 20);
        if (ti >= 0) {
          e.y = FLOORS[0];
          if (isPlayer) {
            cur.trampUse[ti]++;
            if (cur.trampUse[ti] > 4) return 'fell';
          }
          e.vy = -855; sfx.click();
          return 'bounced';
        }
        e.y = FLOORS[0]; e.floor = 0; e.vy = 0;
        if (isPlayer) cur.trampUse = [0, 0, 0];
        return 'landed';
      }
    }
    if (e.y < 30) { e.y = 30; e.vy = Math.max(e.vy, 0); }
    return null;
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    const p = cur.player;
    // player steering (ground + air)
    let move = 0;
    if (keys.current.has('arrowleft') || keys.current.has('a')) move = -1;
    if (keys.current.has('arrowright') || keys.current.has('d')) move = 1;
    if (move) p.dir = move;
    p.x = Math.max(36, Math.min(W - 36, p.x + move * (p.floor >= 0 ? 185 : 150) * dt));
    const pres = physics(cur, p, dt, true);
    if (pres === 'fell') { loseLife(cur, 'The trampoline broke!'); draw(); return; }
    // doors
    if (doorQ.current) {
      doorQ.current = false;
      const door = cur.doors.find((d) => d.floor === p.floor && Math.abs(d.x - p.x) < 44);
      if (door) {
        door.open = !door.open; sfx.click();
        if (door.microwave && !door.used) {
          door.used = true;
          let blasted = 0;
          for (const c of cur.cats) {
            if (c.floor === door.floor && Math.sign(c.x - door.x) === p.dir && Math.abs(c.x - door.x) < 300) {
              c.stun = 4; blasted++; cur.score += 300; cur.kills++;
            }
          }
          cur.msg = blasted ? `⚡ Microwave blast! ${blasted} cat${blasted > 1 ? 's' : ''} stunned +${blasted * 300}!` : '⚡ Microwave blast — no cats in range!';
          sfx.score();
        } else {
          for (const c of cur.cats) {
            if (c.floor === door.floor && Math.abs(c.x - door.x) < 34 && c.stun <= 0) {
              c.stun = 3; cur.score += 200; cur.kills++;
              cur.msg = '🚪 Door slam! Cat stunned +200!';
              sfx.score();
            }
          }
        }
      }
    }
    // items
    if (p.floor >= 0) {
      for (const it of cur.items) {
        if (!it.taken && it.floor === p.floor && Math.abs(it.x - p.x) < 28) {
          it.taken = true; cur.collected++;
          const pair = cur.lastType === it.type;
          cur.score += pair ? 400 : 100;
          cur.msg = pair ? `🎁 Pair bonus! ${ITEM_TYPES[it.type]} +400` : `🎁 Recovered ${ITEM_TYPES[it.type]} +100 (${cur.items.filter((i) => i.taken).length}/${cur.items.length})`;
          cur.lastType = pair ? -1 : it.type;
          sfx.eat();
        }
      }
    }
    if (cur.items.every((i) => i.taken)) {
      cur.level++;
      cur.score += 500;
      const lvl = makeLevel(cur.level);
      cur.cats = lvl.cats; cur.items = lvl.items; cur.doors = lvl.doors;
      cur.player = { x: 200, y: FLOORS[0], vy: 0, floor: 0, dir: 1, stun: 0, goro: false };
      cur.trampUse = [0, 0, 0]; cur.invuln = 1.5;
      cur.msg = `🎉 Mansion cleared! Level ${cur.level} — more cats, faster paws.`;
      sfx.win();
      draw(); sync(); return;
    }
    // cats AI
    for (const c of cur.cats) {
      if (c.stun > 0) { c.stun -= dt; continue; }
      const speed = (c.goro ? 118 : 92) + cur.level * 7;
      let target = c.x;
      if (c.floor >= 0) {
        if (p.floor === c.floor) target = p.x;
        else if (p.floor > c.floor || p.floor === -1 && p.y < c.y - 40) {
          // go up: nearest trampoline (must drop to bottom first if not there)
          if (c.floor === 0) target = TRAMPS.reduce((a, b) => Math.abs(b - c.x) < Math.abs(a - c.x) ? b : a);
          else {
            // find a gap on this floor to drop down
            const segs = SEGMENTS[c.floor];
            let gapX = c.x;
            for (let i = 0; i < segs.length - 1; i++) gapX = (segs[i][1] + segs[i + 1][0]) / 2;
            target = segs.length > 1 ? gapX : (c.x < W / 2 ? 34 : W - 34);
          }
        } else {
          const segs = SEGMENTS[c.floor];
          let gapX = c.x;
          for (let i = 0; i < segs.length - 1; i++) gapX = (segs[i][1] + segs[i + 1][0]) / 2;
          target = segs.length > 1 ? gapX : p.x;
        }
      } else {
        target = p.x; // steer in air toward player
      }
      const dx = target - c.x;
      if (Math.abs(dx) > 6) {
        c.dir = Math.sign(dx);
        c.x = Math.max(36, Math.min(W - 36, c.x + c.dir * speed * dt));
      }
      physics(cur, c, dt, false);
      // catch player
      if (cur.invuln <= 0 && Math.abs(c.x - p.x) < 27 && Math.abs(c.y - p.y) < 34) {
        loseLife(cur, c.goro ? 'Goro caught you!' : 'A Meowky caught you!');
        draw(); return;
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#312e81'); grad.addColorStop(1, '#1e1b4b');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '22px serif'; g.textAlign = 'center';
    for (let i = 0; i < 8; i++) g.fillText('🖼️', 60 + i * 88, 44);
    // floors
    FLOORS.forEach((y, f) => {
      for (const [a, b] of SEGMENTS[f]) {
        g.fillStyle = '#b45309'; g.fillRect(a, y, b - a, 10);
        g.fillStyle = '#f59e0b'; g.fillRect(a, y, b - a, 3);
      }
    });
    // trampolines
    TRAMPS.forEach((tx, i) => {
      const used = cur.trampUse[i];
      g.fillStyle = used >= 3 ? '#dc2626' : used >= 2 ? '#f97316' : '#22c55e';
      g.fillRect(tx - 24, FLOORS[0] - 4, 48, 7);
      g.fillStyle = '#fff'; g.font = 'bold 10px sans-serif';
      if (used > 0) g.fillText(`${used}/4`, tx, FLOORS[0] + 22);
      g.font = '22px serif';
    });
    // doors
    for (const d of cur.doors) {
      const y = FLOORS[d.floor];
      g.fillStyle = d.microwave && !d.used ? '#7c3aed' : '#92400e';
      if (d.open) g.fillRect(d.x - 4, y - 56, 8, 56);
      else g.fillRect(d.x - 17, y - 56, 34, 56);
      g.font = '17px serif';
      g.fillText(d.microwave ? (d.used ? '🚪' : '⚡') : '🚪', d.x, y - 62);
      g.font = '22px serif';
    }
    for (const it of cur.items) if (!it.taken) g.fillText(ITEM_TYPES[it.type], it.x, FLOORS[it.floor] - 8);
    for (const c of cur.cats) {
      g.save(); g.translate(c.x, c.y - 6); g.scale(c.dir, 1);
      g.font = c.goro ? '42px serif' : '34px serif';
      g.fillText(c.stun > 0 ? '😵' : c.goro ? '🦁' : '🐱', 0, 0);
      g.restore();
      if (c.stun > 0) { g.font = '15px serif'; g.fillText('💫', c.x, c.y - 44); g.font = '22px serif'; }
    }
    const p = cur.player;
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      g.save(); g.translate(p.x, p.y - 6); g.scale(p.dir, 1);
      g.font = '36px serif'; g.fillText('🐭', 0, 0);
      g.restore();
    }
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText(`Level ${cur.level} · goods ${cur.items.filter((i) => i.taken).length}/${cur.items.length}`, 14, 26);
  };
  useEffect(draw);
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * W;
    keys.current.delete('arrowleft'); keys.current.delete('arrowright');
    if (e.buttons) keys.current.add(x < sRef.current.player.x ? 'arrowleft' : 'arrowright');
  };
  return (
    <div data-testid="mappy-board" data-phase={s.phase} data-score={s.score} data-lives={s.lives} data-level={s.level} data-collected={s.collected} data-kills={s.kills}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Level', s.level], ['Goods', `${s.items.filter((i) => i.taken).length}/${s.items.length}`]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow"
        onPointerMove={pointer} onPointerDown={pointer} onPointerUp={() => { keys.current.delete('arrowleft'); keys.current.delete('arrowright'); }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-5" onPointerDown={() => keys.current.add('arrowleft')} onPointerUp={() => keys.current.delete('arrowleft')} onPointerLeave={() => keys.current.delete('arrowleft')}>◀ Run</button>
        <button type="button" className="btn-primary !px-5" onPointerDown={() => { doorQ.current = true; }}>🚪 Door</button>
        <button type="button" className="btn-secondary !px-5" onPointerDown={() => keys.current.add('arrowright')} onPointerUp={() => keys.current.delete('arrowright')} onPointerLeave={() => keys.current.delete('arrowright')}>Run ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run & steer in the air · trampolines bounce you up (4 bounces max!) · Space slams doors · ⚡ microwave door blasts its floor · collect matching goods in a row for pair bonus.</p>
    </div>
  );
}
