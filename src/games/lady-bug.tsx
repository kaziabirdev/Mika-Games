import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Lady Bug-style maze: eat all dots, turnstile gates rotate as you pass
// (blocking bugs!), collect hearts for EXTRA letters, avoid skulls/bugs.
const MAP = [
  '###############',
  '#.....#.#.....#',
  '#.###.#.#.###.#',
  '#.#...T.T...#.#',
  '#.#.#######.#.#',
  '#...#.....#...#',
  '###.#.###.#.###',
  '#...T.....T...#',
  '###.#.###.#.###',
  '#...#.....#...#',
  '#.#.#######.#.#',
  '#.#...T.T...#.#',
  '#.###.#.#.###.#',
  '#.....#.#.....#',
  '###############',
];
const COLS = 15, ROWS = 15, CELL = 36, W = COLS * CELL, H = ROWS * CELL;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
interface Ent { x: number; y: number; dx: number; dy: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; dots: Set<string>; gates: Map<string, boolean>;
  player: Ent; want: [number, number]; bugs: (Ent & { rel: number })[]; score: number; lives: number; level: number;
  inv: number; msg: string; extra: string; items: Map<string, string>; itemT: number; eaten: number; }
const key = (x: number, y: number) => `${x},${y}`;
function fresh(level = 1, score = 0, lives = 3, extra = ''): S {
  const dots = new Set<string>(); const gates = new Map<string, boolean>();
  MAP.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') dots.add(key(x, y));
    if (ch === 'T') {
      dots.add(key(x, y));
      const hOpen = MAP[y][x - 1] !== '#' && MAP[y][x + 1] !== '#';
      const vOpen = MAP[y - 1][x] !== '#' && MAP[y + 1][x] !== '#';
      // gate starts aligned with its corridor: true blocks vertical (horizontal corridor)
      gates.set(key(x, y), hOpen && !vOpen ? true : vOpen && !hOpen ? false : (x + y) % 2 === 0);
    }
  }));
  return { phase: 'ready', dots, gates, player: { x: 7, y: 13, dx: 0, dy: 0 }, want: [0, 0],
    bugs: [0, 1, 2, 3].map((i) => ({ x: 7, y: 7, dx: 0, dy: -1, rel: i * 4 })),
    score, lives, level, inv: 0, extra, items: new Map(), itemT: 6, eaten: 0,
    msg: '🐞 Lady Bug — eat every dot! Turnstiles rotate behind you and block the bugs.' };
}
const isWall = (x: number, y: number) => x < 0 || y < 0 || x >= COLS || y >= ROWS || MAP[y][x] === '#';
// gate horizontal=true blocks vertical passage; false blocks horizontal
function canPass(s: S, x: number, y: number, dx: number, dy: number): boolean {
  const nx = x + dx, ny = y + dy;
  if (isWall(nx, ny)) return false;
  const gHere = s.gates.get(key(x, y)); const gNext = s.gates.get(key(nx, ny));
  if (gHere !== undefined && ((dy !== 0) === gHere)) return false;
  if (gNext !== undefined && ((dy !== 0) === gNext)) return false;
  return true;
}
function bfsDir(s: S, from: Ent, tx: number, ty: number): [number, number] {
  const seen = new Map<string, [number, number]>();
  const q: [number, number][] = [[from.x, from.y]];
  seen.set(key(from.x, from.y), [0, 0]);
  while (q.length) {
    const [x, y] = q.shift()!;
    if (x === tx && y === ty) break;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (seen.has(key(nx, ny)) || !canPass(s, x, y, dx, dy)) continue;
      seen.set(key(nx, ny), x === from.x && y === from.y ? [dx, dy] : seen.get(key(x, y))!);
      q.push([nx, ny]);
    }
  }
  return seen.get(key(tx, ty)) || [0, 0];
}
export default function LadyBug() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const moveT = useRef(0);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('lady-bug');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      const cur = sRef.current;
      const map: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1], d: [1, 0], a: [-1, 0], s: [0, 1], w: [0, -1] };
      const d = map[e.key] || map[e.key.toLowerCase()];
      if (d) { e.preventDefault(); cur.want = d; }
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💀 ${why} Score ${cur.score}.`; sfx.over(); }
    else { cur.inv = 2; cur.player = { x: 7, y: 13, dx: 0, dy: 0 }; cur.want = [0, 0]; cur.msg = `💥 ${why} ${cur.lives} lives left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.inv = Math.max(0, cur.inv - dt);
    cur.itemT -= dt;
    if (cur.itemT <= 0) {
      cur.itemT = 7;
      const spots = [...cur.dots];
      if (spots.length) {
        const spot = spots[Math.floor(Math.random() * spots.length)];
        cur.items.set(spot, Math.random() < 0.55 ? '♥' : '☠');
        setTimeout(() => { cur.items.delete(spot); }, 6000);
      }
    }
    moveT.current -= dt;
    const stepEvery = 0.16;
    while (moveT.current <= 0) {
      moveT.current += stepEvery;
      const p = cur.player;
      if ((cur.want[0] || cur.want[1]) && canPass(cur, p.x, p.y, cur.want[0], cur.want[1])) { p.dx = cur.want[0]; p.dy = cur.want[1]; }
      if ((p.dx || p.dy) && canPass(cur, p.x, p.y, p.dx, p.dy)) {
        const fromKey = key(p.x, p.y);
        p.x += p.dx; p.y += p.dy;
        // turnstile rotates AFTER you leave it, sealing the way behind you
        if (cur.gates.has(fromKey)) cur.gates.set(fromKey, !cur.gates.get(fromKey));
        const k = key(p.x, p.y);
        if (cur.dots.delete(k)) { cur.score += 10; cur.eaten++; if (cur.eaten % 12 === 0) sfx.click(); }
        const item = cur.items.get(k);
        if (item === '♥') {
          cur.items.delete(k);
          const next = 'EXTRA'[cur.extra.length];
          cur.extra += next; cur.score += 300;
          cur.msg = `♥ Heart! Letter ${next} — EXTRA: ${cur.extra}${'·'.repeat(5 - cur.extra.length)}`;
          sfx.score();
          if (cur.extra === 'EXTRA') { cur.lives++; cur.extra = ''; cur.msg = '🎉 EXTRA complete — extra life!'; sfx.win(); }
        } else if (item === '☠') { cur.items.delete(k); hurt(cur, 'You ate a skull!'); }
        if (cur.dots.size === 0) {
          const nl = cur.level + 1;
          const keep = { score: cur.score + 500, lives: cur.lives, extra: cur.extra };
          sRef.current = fresh(nl, keep.score, keep.lives, keep.extra);
          sRef.current.phase = 'play';
          sRef.current.msg = `🌟 Maze cleared! +500. Level ${nl} — bugs are faster!`;
          sfx.win(); draw(); sync(); return;
        }
      }
      for (const b of cur.bugs) {
        if (b.rel > 0) { b.rel -= stepEvery; continue; }
        if (Math.random() < 0.82 - Math.min(0.2, cur.level * 0.02)) {
          const d = bfsDir(cur, b, p.x, p.y);
          if ((d[0] || d[1]) && canPass(cur, b.x, b.y, d[0], d[1])) { b.dx = d[0]; b.dy = d[1]; }
        }
        if (!canPass(cur, b.x, b.y, b.dx, b.dy)) {
          const opts = DIRS.filter(([dx, dy]) => canPass(cur, b.x, b.y, dx, dy));
          if (opts.length) { const [dx, dy] = opts[Math.floor(Math.random() * opts.length)]; b.dx = dx; b.dy = dy; }
        }
        if (canPass(cur, b.x, b.y, b.dx, b.dy)) { b.x += b.dx; b.y += b.dy; }
        if (b.x === p.x && b.y === p.y) hurt(cur, 'Caught by a bug!');
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#052e16'; g.fillRect(0, 0, W, H);
    MAP.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === '#') { g.fillStyle = '#15803d'; g.beginPath(); g.roundRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4, 8); g.fill(); g.fillStyle = '#22c55e'; g.beginPath(); g.roundRect(x * CELL + 6, y * CELL + 5, CELL - 12, 8, 4); g.fill(); }
    }));
    g.fillStyle = '#fde68a';
    cur.dots.forEach((k) => { const [x, y] = k.split(',').map(Number); g.beginPath(); g.arc(x * CELL + 18, y * CELL + 18, 3.5, 0, 7); g.fill(); });
    cur.gates.forEach((horiz, k) => {
      const [x, y] = k.split(',').map(Number);
      g.strokeStyle = '#f59e0b'; g.lineWidth = 5; g.beginPath();
      if (horiz) { g.moveTo(x * CELL + 3, y * CELL + 18); g.lineTo(x * CELL + CELL - 3, y * CELL + 18); }
      else { g.moveTo(x * CELL + 18, y * CELL + 3); g.lineTo(x * CELL + 18, y * CELL + CELL - 3); }
      g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x * CELL + 18, y * CELL + 18, 4, 0, 7); g.fill();
    });
    g.font = '24px serif'; g.textAlign = 'center';
    cur.items.forEach((v, k) => { const [x, y] = k.split(',').map(Number); g.fillText(v === '♥' ? '❤️' : '💀', x * CELL + 18, y * CELL + 27); });
    for (const b of cur.bugs) g.fillText(b.rel > 0 ? '🥚' : '🪲', b.x * CELL + 18, b.y * CELL + 27);
    const blink = cur.inv > 0 && Math.floor(cur.inv * 10) % 2 === 0;
    if (!blink) g.fillText('🐞', cur.player.x * CELL + 18, cur.player.y * CELL + 27);
    g.textAlign = 'left';
  };
  useEffect(draw);
  const dir = (dx: number, dy: number) => { sRef.current.want = [dx, dy]; };
  return (
    <div data-testid="lady-bug-board" data-phase={s.phase} data-score={s.score} data-dots={s.dots.size} data-eaten={s.eaten} data-level={s.level}>
      <Hud items={[['Score', s.score], ['❤️ Lives', s.lives], ['Level', s.level], ['Dots left', s.dots.size], ['EXTRA', s.extra || '—'], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[540px] rounded-2xl shadow" />
      <div className="mx-auto mt-3 grid w-40 grid-cols-3 gap-1">
        <span /><button type="button" className="btn-secondary px-2" onClick={() => dir(0, -1)}>⬆</button><span />
        <button type="button" className="btn-secondary px-2" onClick={() => dir(-1, 0)}>⬅</button>
        <button type="button" className="btn-secondary px-2" onClick={() => dir(0, 1)}>⬇</button>
        <button type="button" className="btn-secondary px-2" onClick={() => dir(1, 0)}>➡</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD move · orange turnstiles rotate as you pass — trap the bugs · ❤️ = EXTRA letter · 💀 deadly.</p>
    </div>
  );
}
