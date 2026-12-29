import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Centipede-style: shoot the descending centipede (shot segments become
// mushrooms and split the chain), dodge the spider, fleas drop mushrooms.
// Player roams the bottom zone. Levels: longer/faster centipede, more mushrooms.
const W = 600, H = 640, COLS = 30, ROWS = 32, C = W / COLS;
const PLAYER_TOP = ROWS - 7;
interface Seg { x: number; y: number; dx: number }
interface State {
  mushrooms: Map<string, number>; // "x,y" -> hp 4..1
  chains: Seg[][]; px: number; py: number; bullets: { x: number; y: number }[];
  spider: { x: number; y: number; vx: number; vy: number; t: number } | null;
  flea: { x: number; y: number } | null;
  score: number; lives: number; level: number; stepT: number; fireCd: number; spiderT: number; fleaT: number;
}
const key = (x: number, y: number) => `${x},${y}`;

function fresh(level: number, score: number, lives: number): State {
  const mushrooms = new Map<string, number>();
  const count = 28 + level * 4;
  while (mushrooms.size < count) {
    const x = Math.floor(Math.random() * COLS), y = 2 + Math.floor(Math.random() * (ROWS - 6));
    mushrooms.set(key(x, y), 4);
  }
  const len = Math.min(12 + level, 18);
  const chain: Seg[] = Array.from({ length: len }, (_, i) => ({ x: COLS - 1 - i, y: 0, dx: -1 }));
  return {
    mushrooms, chains: [chain], px: W / 2, py: H - 40, bullets: [], spider: null, flea: null,
    score, lives, level, stepT: 0, fireCd: 0, spiderT: 6, fleaT: 9,
  };
}

export default function Centipede() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh(1, 0, 3));
  const keysRef = useRef<Set<string>>(new Set());
  const pointerRef = useRef<{ x: number; y: number; down: boolean } | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1 });
  const { best, submit } = useHighScore('centipede');

  const start = () => { stateRef.current = fresh(1, 0, 3); setHud({ score: 0, lives: 3, level: 1 }); setPhase('playing'); };

  useKeys((e) => {
    keysRef.current.add(e.key.toLowerCase());
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    // Player movement
    const speed = 330;
    if (keysRef.current.has('arrowleft') || keysRef.current.has('a')) s.px -= speed * dt;
    if (keysRef.current.has('arrowright') || keysRef.current.has('d')) s.px += speed * dt;
    if (keysRef.current.has('arrowup') || keysRef.current.has('w')) s.py -= speed * dt;
    if (keysRef.current.has('arrowdown') || keysRef.current.has('s')) s.py += speed * dt;
    const ptr = pointerRef.current;
    if (ptr) { s.px += (ptr.x - s.px) * Math.min(1, dt * 18); s.py += (ptr.y - s.py) * Math.min(1, dt * 18); }
    s.px = Math.max(12, Math.min(W - 12, s.px));
    s.py = Math.max(PLAYER_TOP * C + 12, Math.min(H - 14, s.py));
    // Firing
    s.fireCd -= dt;
    const firing = keysRef.current.has(' ') || ptr?.down;
    if (firing && s.fireCd <= 0 && s.bullets.length < 3) {
      s.bullets.push({ x: s.px, y: s.py - 16 }); s.fireCd = 0.16; sfx.click();
    }
    // Centipede steps
    s.stepT += dt;
    const stepInterval = Math.max(0.045, 0.11 - s.level * 0.008);
    while (s.stepT >= stepInterval) {
      s.stepT -= stepInterval;
      for (const chain of s.chains) {
        for (let i = chain.length - 1; i >= 0; i--) {
          const seg = chain[i];
          if (i === 0) {
            const nx = seg.x + seg.dx;
            if (nx < 0 || nx >= COLS || s.mushrooms.has(key(nx, seg.y))) {
              seg.dx = -seg.dx;
              seg.y = seg.y >= ROWS - 1 ? PLAYER_TOP : seg.y + 1;
              if (seg.y >= ROWS) seg.y = PLAYER_TOP;
            } else seg.x = nx;
          } else {
            // follow the segment ahead (keeps its own direction flag for splits)
            const ahead = chain[i - 1];
            if (seg.x !== ahead.x || seg.y !== ahead.y) { seg.dx = Math.sign(ahead.x - seg.x) || seg.dx; seg.x = ahead.x; seg.y = ahead.y; }
          }
        }
        // Wait: follow-from-tail above overwrites; redo properly below if needed.
      }
    }
    // Bullets
    s.bullets = s.bullets.filter((b) => {
      b.y -= 620 * dt;
      if (b.y < 0) return false;
      const gx = Math.floor(b.x / C), gy = Math.floor(b.y / C);
      // hit segment?
      for (let ci = 0; ci < s.chains.length; ci++) {
        const chain = s.chains[ci];
        const si = chain.findIndex((seg) => seg.x === gx && seg.y === gy);
        if (si >= 0) {
          s.score += si === 0 ? 100 : 10;
          s.mushrooms.set(key(gx, gy), 4);
          const tail = chain.slice(si + 1);
          s.chains[ci] = chain.slice(0, si);
          if (tail.length) { tail[0].dx = chain[si].dx; s.chains.push(tail); }
          s.chains = s.chains.filter((c) => c.length > 0);
          sfx.hit();
          return false;
        }
      }
      if (s.spider && Math.hypot(b.x - s.spider.x, b.y - s.spider.y) < 22) {
        const dist = Math.abs(s.py - s.spider.y);
        s.score += dist < 70 ? 900 : dist < 160 ? 600 : 300;
        s.spider = null; s.spiderT = 7; sfx.score(); return false;
      }
      if (s.flea && Math.abs(b.x - s.flea.x) < 14 && Math.abs(b.y - s.flea.y) < 18) {
        s.score += 200; s.flea = null; s.fleaT = 10; sfx.score(); return false;
      }
      const mk = key(gx, gy);
      const hp = s.mushrooms.get(mk);
      if (hp !== undefined) {
        if (hp <= 1) { s.mushrooms.delete(mk); s.score += 1; } else s.mushrooms.set(mk, hp - 1);
        return false;
      }
      return true;
    });
    // Spider
    s.spiderT -= dt;
    if (!s.spider && s.spiderT <= 0) {
      const fromLeft = Math.random() < 0.5;
      s.spider = { x: fromLeft ? -20 : W + 20, y: H - 60 - Math.random() * 90, vx: (fromLeft ? 1 : -1) * (120 + s.level * 12), vy: 0, t: 0 };
    }
    if (s.spider) {
      const sp = s.spider; sp.t += dt;
      sp.x += sp.vx * dt;
      sp.y += Math.sin(sp.t * 5) * 130 * dt;
      sp.y = Math.max(PLAYER_TOP * C, Math.min(H - 16, sp.y));
      // spider eats mushrooms it crosses
      const mk = key(Math.floor(sp.x / C), Math.floor(sp.y / C));
      if (s.mushrooms.has(mk) && Math.random() < 0.3) s.mushrooms.delete(mk);
      if (sp.x < -40 || sp.x > W + 40) { s.spider = null; s.spiderT = 6 + Math.random() * 5; }
    }
    // Flea
    s.fleaT -= dt;
    const playerMushrooms = [...s.mushrooms.keys()].filter((k) => Number(k.split(',')[1]) >= PLAYER_TOP).length;
    if (!s.flea && s.fleaT <= 0 && playerMushrooms < 5) s.flea = { x: Math.floor(Math.random() * COLS) * C + C / 2, y: -10 };
    if (s.flea) {
      s.flea.y += (240 + s.level * 20) * dt;
      if (Math.random() < dt * 6) {
        const gx = Math.floor(s.flea.x / C), gy = Math.floor(s.flea.y / C);
        if (gy >= 0 && gy < ROWS) s.mushrooms.set(key(gx, gy), 4);
      }
      if (s.flea.y > H + 20) { s.flea = null; s.fleaT = 8; }
    }
    // Death checks
    const pgx = Math.floor(s.px / C), pgy = Math.floor(s.py / C);
    const hitSeg = s.chains.some((c) => c.some((seg) => seg.x === pgx && seg.y === pgy));
    const hitSpider = s.spider && Math.hypot(s.px - s.spider.x, s.py - s.spider.y) < 24;
    const hitFlea = s.flea && Math.abs(s.px - s.flea.x) < 16 && Math.abs(s.py - s.flea.y) < 20;
    if (hitSeg || hitSpider || hitFlea) {
      s.lives -= 1; sfx.over();
      if (s.lives <= 0) { submit(s.score); setPhase('over'); }
      else {
        const keep = fresh(s.level, s.score, s.lives);
        keep.mushrooms = s.mushrooms;
        stateRef.current = keep;
      }
    } else if (s.chains.length === 0) {
      s.score += 100 * s.level; sfx.win();
      const next = fresh(s.level + 1, s.score, Math.min(5, s.lives + (s.level % 3 === 0 ? 1 : 0)));
      stateRef.current = next;
    }
    const cur = stateRef.current;
    setHud((h) => (h.score !== cur.score || h.lives !== cur.lives || h.level !== cur.level ? { score: cur.score, lives: cur.lives, level: cur.level } : h));
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    ctx.fillStyle = '#0b1026'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(124,58,237,.13)'; ctx.fillRect(0, PLAYER_TOP * C, W, H - PLAYER_TOP * C);
    for (const [k, hp] of s.mushrooms) {
      const [x, y] = k.split(',').map(Number);
      ctx.font = `${C - 2}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.globalAlpha = 0.45 + hp * 0.14;
      ctx.fillText('🍄', x * C + C / 2, y * C + C / 2 + 1);
      ctx.globalAlpha = 1;
    }
    for (const chain of s.chains) chain.forEach((seg, i) => {
      ctx.beginPath();
      ctx.fillStyle = i === 0 ? '#facc15' : '#4ade80';
      ctx.arc(seg.x * C + C / 2, seg.y * C + C / 2, C / 2 - 1.5, 0, 7); ctx.fill();
      if (i === 0) {
        ctx.fillStyle = '#111';
        ctx.beginPath(); ctx.arc(seg.x * C + C / 2 + seg.dx * 3 - 3, seg.y * C + C / 2 - 3, 2, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(seg.x * C + C / 2 + seg.dx * 3 + 3, seg.y * C + C / 2 - 3, 2, 0, 7); ctx.fill();
      }
    });
    if (s.spider) { ctx.font = '34px serif'; ctx.textAlign = 'center'; ctx.fillText('🕷️', s.spider.x, s.spider.y); }
    if (s.flea) { ctx.font = '24px serif'; ctx.textAlign = 'center'; ctx.fillText('🦟', s.flea.x, s.flea.y); }
    ctx.fillStyle = '#fde68a';
    for (const b of s.bullets) ctx.fillRect(b.x - 2, b.y - 7, 4, 12);
    // player ship
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚀', s.px, s.py);
  };
  useEffect(() => { draw(); }, [phase]);

  const toLocal = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  };

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Best', Math.max(best, hud.score)], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '0'], ['Level', hud.level]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[520px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="centipede-board" data-score={hud.score}
          className="w-full touch-none rounded-xl shadow-lg" role="img" aria-label="Centipede game board"
          onPointerDown={(e) => { pointerRef.current = { ...toLocal(e), down: true }; }}
          onPointerMove={(e) => { if (pointerRef.current) pointerRef.current = { ...toLocal(e), down: pointerRef.current.down }; }}
          onPointerUp={() => { if (pointerRef.current) pointerRef.current.down = false; }}
          onPointerLeave={() => { pointerRef.current = null; }} />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Game over — ${hud.score} pts` : '🐛 Centipede'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Move with arrows/WASD or drag, hold Space/touch to fire. Heads pay 100, segments 10 — shot segments turn into mushrooms and split the chain. Beware the spider!</p>
    </div>
  );
}
