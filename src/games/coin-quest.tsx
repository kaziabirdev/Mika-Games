import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Mini platformer: 3 levels, run/jump with coyote time, coins, stompable enemies, spikes, flag goal.
const W = 720, H = 405, TILE = 36;
interface Level { map: string[]; name: string }
const LEVELS: Level[] = [
  { name: 'Green Hills', map: [
    '........................................',
    '........................................',
    '..........o.o...........................',
    '.........#####.........o.o......o.......',
    '......................#####...#####.....',
    '....o.o..........E...................F..',
    '..#######....########....E....##########',
    '........................................',
    '.P.....o......^^^..........o............',
    '########################################',
  ] },
  { name: 'Sky Steps', map: [
    '........................................',
    '.....................................F..',
    '....o............................######',
    '..#####......o.o.........o..............',
    '............#####......#####....E.......',
    '....................E...........####....',
    '......E....o............................',
    '....#####.#####....^^^....o....^^^......',
    '.P.............#############.###########',
    '########################################',
  ] },
  { name: 'Crystal Caves', map: [
    '........................................',
    '.................o.o.o..................',
    '....o..........#########.........o......',
    '..#####......................E..#####.F.',
    '...........E......o.o..............####.',
    '.........#####...#####....E.............',
    '...o...................#####....^^^.....',
    '.#####....^^^......E.........############',
    '.P......########.#####..o...............',
    '########################################',
  ] },
];

interface Enemy { x: number; y: number; vx: number; alive: boolean }
function parse(level: number) {
  const map = LEVELS[level].map;
  const solids = new Set<string>(); const coins = new Set<string>(); const spikes = new Set<string>();
  const enemies: Enemy[] = []; let start = { x: TILE, y: H - TILE * 2 }; let flag = { x: W - TILE, y: TILE };
  map.forEach((row, r) => [...row].forEach((ch, c) => {
    const key = `${c},${r}`;
    if (ch === '#') solids.add(key);
    else if (ch === 'o') coins.add(key);
    else if (ch === '^') spikes.add(key);
    else if (ch === 'E') enemies.push({ x: c * TILE + 4, y: r * TILE + 6, vx: 55, alive: true });
    else if (ch === 'P') start = { x: c * TILE + 4, y: r * TILE };
    else if (ch === 'F') flag = { x: c * TILE, y: r * TILE };
  }));
  return { solids, coins, spikes, enemies, start, flag, width: map[0].length * TILE };
}

export default function CoinQuest() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const { best, submit } = useHighScore('coin-quest');
  const st = useRef({
    level: 0, world: parse(0), x: 40, y: 300, vx: 0, vy: 0, grounded: false, coyote: 0, face: 1,
    keys: new Set<string>(), cam: 0, score: 0, lives: 3, invuln: 0, time: 0,
  });
  const statusRef = useRef(status); statusRef.current = status;

  const loadLevel = useCallback((lv: number, keepScore = true) => {
    const s = st.current;
    s.level = lv; s.world = parse(lv);
    s.x = s.world.start.x; s.y = s.world.start.y; s.vx = 0; s.vy = 0; s.cam = 0; s.invuln = 0;
    if (!keepScore) { s.score = 0; s.lives = 3; setScore(0); setLives(3); }
    setLevel(lv + 1);
  }, []);
  const reset = useCallback(() => loadLevel(0, false), [loadLevel]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current, w = s.world;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    const palettes = [['#7dd3fc', '#e0f2fe'], ['#fda4af', '#fef3c7'], ['#312e81', '#6d28d9']][s.level];
    sky.addColorStop(0, palettes[0]); sky.addColorStop(1, palettes[1]);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '34px serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(s.level === 2 ? '🌙' : '☀️', W - 70 - (s.cam * 0.05 % 40), 52);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 260 - s.cam * 0.3) % (W + 220) + W + 220) % (W + 220) - 110;
      ctx.beginPath(); ctx.ellipse(cx, 46 + (i % 3) * 26, 42, 15, 0, 0, 7); ctx.fill();
    }
    ctx.save(); ctx.translate(-Math.round(s.cam), 0);
    for (const key of w.solids) {
      const [c, r] = key.split(',').map(Number);
      const x = c * TILE, y = r * TILE;
      if (x + TILE < s.cam || x > s.cam + W) continue;
      ctx.fillStyle = s.level === 2 ? '#4c1d95' : '#92400e'; ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = s.level === 2 ? '#a78bfa' : '#22c55e'; ctx.fillRect(x, y, TILE, 10);
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
    }
    ctx.font = '26px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const key of w.coins) {
      const [c, r] = key.split(',').map(Number);
      const bob = Math.sin(s.time * 4 + c) * 3;
      ctx.fillText('🪙', c * TILE + TILE / 2, r * TILE + TILE / 2 + bob);
    }
    ctx.fillStyle = '#e5e7eb';
    for (const key of w.spikes) {
      const [c, r] = key.split(',').map(Number);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(c * TILE + i * 12, (r + 1) * TILE); ctx.lineTo(c * TILE + i * 12 + 6, r * TILE + 12); ctx.lineTo(c * TILE + i * 12 + 12, (r + 1) * TILE);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.font = '34px serif';
    ctx.fillText('🏁', w.flag.x + TILE / 2, w.flag.y + TILE / 2);
    for (const e of w.enemies) if (e.alive) ctx.fillText('👾', e.x + 14, e.y + 16);
    if (!(s.invuln > 0 && Math.floor(s.invuln * 10) % 2 === 0)) {
      ctx.save(); ctx.translate(s.x + 14, s.y + 16); ctx.scale(s.face, 1);
      ctx.font = '34px serif'; ctx.fillText('🦊', 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const PW = 28, PH = 32;
    const solidAt = (x: number, y: number) => st.current.world.solids.has(`${Math.floor(x / TILE)},${Math.floor(y / TILE)}`);
    const collide = (s: typeof st.current) => {
      // X axis
      s.x += s.vx * (1 / 60);
      if (s.vx > 0 && (solidAt(s.x + PW, s.y + 2) || solidAt(s.x + PW, s.y + PH - 2))) { s.x = Math.floor((s.x + PW) / TILE) * TILE - PW - 0.01; s.vx = 0; }
      if (s.vx < 0 && (solidAt(s.x, s.y + 2) || solidAt(s.x, s.y + PH - 2))) { s.x = (Math.floor(s.x / TILE) + 1) * TILE + 0.01; s.vx = 0; }
      // Y axis
      s.y += s.vy * (1 / 60);
      s.grounded = false;
      if (s.vy > 0 && (solidAt(s.x + 2, s.y + PH) || solidAt(s.x + PW - 2, s.y + PH))) { s.y = Math.floor((s.y + PH) / TILE) * TILE - PH; s.vy = 0; s.grounded = true; }
      if (s.vy < 0 && (solidAt(s.x + 2, s.y) || solidAt(s.x + PW - 2, s.y))) { s.y = (Math.floor(s.y / TILE) + 1) * TILE + 0.01; s.vy = 0; }
    };
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current, w = s.world;
      s.time += dt; s.invuln = Math.max(0, s.invuln - dt);
      const left = s.keys.has('arrowleft') || s.keys.has('a');
      const right = s.keys.has('arrowright') || s.keys.has('d');
      s.vx = (right ? 235 : 0) - (left ? 235 : 0);
      if (s.vx) s.face = Math.sign(s.vx);
      s.vy = Math.min(760, s.vy + 1750 * dt);
      s.coyote = s.grounded ? 0.11 : Math.max(0, s.coyote - dt);
      // fixed-step physics at 60Hz for stable collisions
      const steps = Math.max(1, Math.round(dt * 60));
      for (let i = 0; i < steps; i++) collide(s);
      s.x = Math.max(0, Math.min(w.width - PW, s.x));
      s.cam = Math.max(0, Math.min(w.width - W, s.x - W * 0.38));
      // coins
      const pc = Math.floor((s.x + PW / 2) / TILE), pr = Math.floor((s.y + PH / 2) / TILE);
      if (w.coins.delete(`${pc},${pr}`)) { s.score += 50; setScore(s.score); sfx.eat(); }
      const hurt = () => {
        if (s.invuln > 0) return;
        s.lives--; setLives(s.lives); sfx.over();
        if (s.lives <= 0) { setStatus('over'); submit(s.score); }
        else { s.x = w.start.x; s.y = w.start.y; s.vx = 0; s.vy = 0; s.invuln = 1.5; s.cam = Math.max(0, Math.min(w.width - W, s.x - W * 0.38)); }
      };
      if (w.spikes.has(`${pc},${Math.floor((s.y + PH - 4) / TILE)}`)) hurt();
      if (s.y > H + 80) hurt();
      for (const e of w.enemies) {
        if (!e.alive) continue;
        e.x += e.vx * dt;
        const aheadX = e.vx > 0 ? e.x + 30 : e.x - 2;
        if (solidAt(aheadX, e.y + 14) || !solidAt(aheadX, e.y + 40)) e.vx *= -1;
        if (Math.abs(e.x - s.x) < 30 && Math.abs(e.y - s.y) < 30) {
          if (s.vy > 120 && s.y + PH - e.y < 20) { e.alive = false; s.vy = -520; s.score += 100; setScore(s.score); sfx.hit(); }
          else hurt();
        }
      }
      if (Math.abs(s.x - w.flag.x) < 34 && Math.abs(s.y - w.flag.y) < 52) {
        s.score += 250; setScore(s.score); sfx.win();
        if (s.level < LEVELS.length - 1) loadLevel(s.level + 1);
        else { setStatus('won'); submit(s.score); }
      }
      draw();
      if (statusRef.current === 'playing') raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, submit, loadLevel]);

  const jump = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'ready') setStatus('playing');
    if (statusRef.current === 'playing' && (s.grounded || s.coyote > 0)) { s.vy = -640; s.grounded = false; s.coyote = 0; sfx.click(); }
  }, []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if ((k === 'arrowup' || k === 'w' || k === ' ') && !e.repeat) jump();
      if (k === 'p') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
      st.current.keys.add(k);
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [jump]);
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); if (statusRef.current === 'ready') setStatus('playing'); st.current.keys.add(k); },
    onPointerUp: () => st.current.keys.delete(k),
    onPointerLeave: () => st.current.keys.delete(k),
  });
  const start = () => { if (status === 'over' || status === 'won') reset(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', '❤️'.repeat(Math.max(0, lives)) || '0'], ['Level', `${level}/3 · ${LEVELS[level - 1].name}`]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' || status === 'won' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="platformer-board" role="img" aria-label="Coin Quest platformer"
          className="game-canvas w-full rounded-2xl shadow-lg" />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div>
              <p className="text-2xl font-black">{status === 'won' ? `🏆 You finished all 3 levels — ${score} points!` : status === 'over' ? `Game over — ${score} points` : status === 'paused' ? 'Paused' : 'Help the fox reach the flag!'}</p>
              <p className="mt-1 text-sm opacity-85">◀ ▶ move · Space / ▲ jump · stomp 👾 · avoid spikes</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' || status === 'won' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-4 flex w-full max-w-[420px] items-center justify-between gap-2 sm:hidden">
        <span className="flex gap-2">
          <button type="button" className="btn-secondary !px-6 !py-3 text-lg" aria-label="Move left" {...hold('arrowleft')}>⬅️</button>
          <button type="button" className="btn-secondary !px-6 !py-3 text-lg" aria-label="Move right" {...hold('arrowright')}>➡️</button>
        </span>
        <button type="button" className="btn-primary !px-8 !py-3 text-lg" aria-label="Jump" onPointerDown={(e) => { e.preventDefault(); jump(); }}>⬆️ Jump</button>
      </div>
    </div>
  );
}
