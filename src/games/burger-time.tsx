import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// BurgerTime: walk across every burger layer to drop it a floor, stack
// four complete burgers on the plates, and pepper the chasing food gang.
const W = 640, H = 600;
const FLOORS = [528, 438, 348, 258, 168]; // y per floor, 0 = bottom
const LADDERS = [70, 205, 320, 435, 570];
const COLS = [128, 268, 408, 532];
const LAYER_NAMES = ['bun-bottom', 'patty', 'lettuce', 'bun-top'];
interface Layer { burger: number; kind: number; floor: number; walked: boolean[]; done: boolean; dropT: number; }
interface Foe { x: number; floor: number; y: number; kind: string; stun: number; climbTo: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; px: number; floor: number; py: number; dir: number;
  layers: Layer[]; foes: Foe[]; score: number; lives: number; level: number; pepper: number;
  dropped: number; inv: number; msg: string; }
function makeLayers(): Layer[] {
  const out: Layer[] = [];
  for (let b = 0; b < 4; b++) for (let kind = 0; kind < 4; kind++)
    out.push({ burger: b, kind, floor: kind + 1, walked: [false, false, false, false], done: false, dropT: 0 });
  return out;
}
function makeFoes(level: number): Foe[] {
  const kinds = ['🌭', '🍳', '🥒', '🌭'];
  return kinds.slice(0, Math.min(4, 2 + level)).map((kind, i) => ({
    x: i % 2 ? 60 : W - 60, floor: 1 + i, y: FLOORS[1 + i], kind, stun: 0, climbTo: -1,
  }));
}
const fresh = (): S => ({ phase: 'ready', px: 320, floor: 0, py: FLOORS[0], dir: 1, layers: makeLayers(),
  foes: makeFoes(1), score: 0, lives: 3, level: 1, pepper: 5, dropped: 0, inv: 0,
  msg: '🍔 BurgerTime — walk over every layer to drop it onto the plate!' });
export default function BurgerTime() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const pepperQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('burger-time');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); if (e.key === ' ' && !e.repeat) pepperQ.current = true; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S) => {
    if (cur.inv > 0) return;
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💀 Caught by the food gang at level ${cur.level} — score ${cur.score}.`; sfx.over(); }
    else { cur.inv = 2.5; cur.px = 320; cur.floor = 0; cur.py = FLOORS[0]; cur.msg = `💥 Caught! ${cur.lives} chefs left.`; }
  };
  const dropLayer = (cur: S, layer: Layer) => {
    layer.walked = [false, false, false, false];
    layer.floor--;
    layer.dropT = 0.45;
    cur.dropped++;
    cur.score += 100;
    sfx.score();
    if (layer.floor < 0) { layer.done = true; cur.score += 200; cur.msg = `🍔 ${LAYER_NAMES[layer.kind]} on the plate! +300`; }
    // cascade: landing on the layer below knocks it down too
    const below = cur.layers.find((l) => l.burger === layer.burger && l.kind === layer.kind - 1 && !l.done);
    if (below && below.floor === layer.floor) dropLayer(cur, below);
    if (cur.layers.every((l) => l.done)) {
      cur.score += 1000;
      cur.level++;
      cur.layers = makeLayers();
      cur.foes = makeFoes(cur.level);
      cur.pepper = Math.min(9, cur.pepper + 2);
      cur.px = 320; cur.floor = 0; cur.py = FLOORS[0];
      cur.msg = `🎉 Four burgers served! Level ${cur.level} — the gang is faster!`;
      sfx.win();
    }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    const atLadder = LADDERS.some((x) => Math.abs(x - cur.px) < 16);
    const climbing = Math.abs(cur.py - FLOORS[cur.floor]) > 2;
    if (!climbing) {
      const sp = 235;
      if (k.has('arrowleft') || k.has('a')) { cur.px -= sp * dt; cur.dir = -1; }
      if (k.has('arrowright') || k.has('d')) { cur.px += sp * dt; cur.dir = 1; }
      cur.px = Math.max(24, Math.min(W - 24, cur.px));
      if (atLadder && (k.has('arrowup') || k.has('w')) && cur.floor < 4) cur.floor++;
      else if (atLadder && (k.has('arrowdown') || k.has('s')) && cur.floor > 0) cur.floor--;
    }
    const targetY = FLOORS[cur.floor];
    if (cur.py < targetY) cur.py = Math.min(targetY, cur.py + 190 * dt);
    else if (cur.py > targetY) cur.py = Math.max(targetY, cur.py - 190 * dt);
    // walk over layers on this floor
    if (!climbing) {
      for (const layer of cur.layers) {
        if (layer.done || layer.floor !== cur.floor) continue;
        const cx = COLS[layer.burger];
        const seg = Math.floor((cur.px - (cx - 52)) / 26);
        if (seg >= 0 && seg < 4 && !layer.walked[seg]) {
          layer.walked[seg] = true;
          cur.score += 10;
          if (layer.walked.every(Boolean)) dropLayer(cur, layer);
        }
      }
    }
    if (pepperQ.current && cur.pepper > 0) {
      cur.pepper--;
      let hitAny = false;
      for (const f of cur.foes) {
        const dx = (f.x - cur.px) * cur.dir;
        if (f.floor === cur.floor && dx > 0 && dx < 120) { f.stun = 3; hitAny = true; cur.score += 50; }
      }
      cur.msg = hitAny ? '🌶️ Peppered! They are stunned!' : '🌶️ Pepper wasted — nobody there!';
      sfx.click();
    }
    pepperQ.current = false;
    for (const layer of cur.layers) layer.dropT = Math.max(0, layer.dropT - dt);
    for (const f of cur.foes) {
      if (f.stun > 0) { f.stun -= dt; continue; }
      const sp = 92 + cur.level * 14;
      if (f.climbTo >= 0) {
        const ty = FLOORS[f.climbTo];
        f.y += Math.sign(ty - f.y) * 150 * dt;
        if (Math.abs(f.y - ty) < 4) { f.floor = f.climbTo; f.y = ty; f.climbTo = -1; }
      } else if (f.floor === cur.floor) {
        f.x += Math.sign(cur.px - f.x) * sp * dt;
      } else {
        const ladder = LADDERS.reduce((a, b) => (Math.abs(b - f.x) < Math.abs(a - f.x) ? b : a));
        if (Math.abs(ladder - f.x) > 8) f.x += Math.sign(ladder - f.x) * sp * dt;
        else f.climbTo = f.floor + Math.sign(cur.floor - f.floor);
      }
      f.x = Math.max(24, Math.min(W - 24, f.x));
      if (f.floor === cur.floor && Math.abs(f.y - cur.py) < 26 && Math.abs(f.x - cur.px) < 32) hurt(cur);
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#1c1917'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#292524';
    for (let i = 0; i < 12; i++) g.fillRect((i * 173) % W, (i * 131) % H, 46, 30);
    for (const x of LADDERS) {
      g.strokeStyle = '#d6d3d1'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x - 11, FLOORS[4] - 6); g.lineTo(x - 11, FLOORS[0] + 8); g.stroke();
      g.beginPath(); g.moveTo(x + 11, FLOORS[4] - 6); g.lineTo(x + 11, FLOORS[0] + 8); g.stroke();
      g.lineWidth = 3;
      for (let y = FLOORS[4]; y < FLOORS[0]; y += 22) { g.beginPath(); g.moveTo(x - 11, y); g.lineTo(x + 11, y); g.stroke(); }
    }
    FLOORS.forEach((y) => { g.fillStyle = '#78716c'; g.fillRect(10, y + 8, W - 20, 9); g.fillStyle = '#a8a29e'; g.fillRect(10, y + 8, W - 20, 3); });
    // plates + finished stacks
    COLS.forEach((cx, b) => {
      g.fillStyle = '#e7e5e4'; g.beginPath(); g.ellipse(cx, FLOORS[0] + 34, 62, 11, 0, 0, 7); g.fill();
      const doneLayers = cur.layers.filter((l) => l.burger === b && l.done).sort((a, z) => a.kind - z.kind);
      doneLayers.forEach((l, i) => drawLayer(g, cx, FLOORS[0] + 30 - i * 13, l, true));
    });
    for (const layer of cur.layers) {
      if (layer.done) continue;
      const y = FLOORS[layer.floor] - (layer.dropT > 0 ? Math.sin(layer.dropT / 0.45 * Math.PI) * 8 : 0);
      drawLayer(g, COLS[layer.burger], y, layer, false);
    }
    for (const f of cur.foes) {
      g.font = '38px serif'; g.fillText(f.kind, f.x - 19, f.y + 4);
      if (f.stun > 0) { g.font = '20px serif'; g.fillText('💫', f.x - 10, f.y - 34); }
    }
    const blink = cur.inv > 0 && Math.floor(cur.inv * 12) % 2 === 0;
    if (!blink) { g.font = '42px serif'; g.fillText('👨‍🍳', cur.px - 21, cur.py + 4); }
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif';
    g.fillText(`Level ${cur.level} · 🌶️ ×${cur.pepper} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, 14, 28);
  };
  const drawLayer = (g: CanvasRenderingContext2D, cx: number, y: number, layer: Layer, stacked: boolean) => {
    const colours = ['#d97706', '#92400e', '#65a30d', '#f59e0b'];
    for (let seg = 0; seg < 4; seg++) {
      const x = cx - 52 + seg * 26;
      const dip = !stacked && layer.walked[seg] ? 5 : 0;
      g.fillStyle = colours[layer.kind];
      g.beginPath(); g.roundRect(x, y - 12 + dip, 26, layer.kind === 3 ? 15 : 11, 3); g.fill();
      if (layer.kind === 3) { g.fillStyle = '#fef3c7'; g.fillRect(x + 6, y - 10 + dip, 4, 3); g.fillRect(x + 15, y - 8 + dip, 4, 3); }
    }
  };
  useEffect(draw);
  const hold = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="burger-time-board" data-phase={s.phase} data-score={s.score} data-dropped={s.dropped} data-level={s.level} data-lives={s.lives} data-pepper={s.pepper} data-floor={s.floor}>
      <Hud items={[['Score', s.score], ['❤️ Lives', s.lives], ['Level', s.level], ['🌶️ Pepper', s.pepper], ['🍔 Layers dropped', s.dropped], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[640px] rounded-2xl shadow" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {[['arrowleft', '⬅'], ['arrowup', '⬆'], ['arrowdown', '⬇'], ['arrowright', '➡']].map(([key, label]) => (
          <button key={key} type="button" className="btn-secondary" onPointerDown={() => hold(key, true)} onPointerUp={() => hold(key, false)} onPointerLeave={() => hold(key, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary" onPointerDown={() => { pepperQ.current = true; }}>🌶️ Pepper</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows move/climb ladders · walk across a whole layer to drop it · Space peppers the gang · serve 4 burgers!</p>
    </div>
  );
}
