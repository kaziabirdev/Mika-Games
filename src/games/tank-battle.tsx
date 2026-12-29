import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Tank Battle: top-down arena. WASD/arrows drive, mouse aims the turret,
// click/Space fires. Enemy tanks hunt you in waves; brick walls block
// movement and shells (and can be blasted apart).
const W = 720, H = 520;
interface Tank { x: number; y: number; hull: number; turret: number; hp: number; cool: number; ai: boolean; wander: number; color: string }
interface Shell { x: number; y: number; vx: number; vy: number; fromPlayer: boolean }
interface Wall { x: number; y: number; w: number; h: number; hp: number }
interface Boom { x: number; y: number; r: number; life: number }

const WALL_LAYOUT: [number, number, number, number][] = [
  [150, 110, 110, 26], [460, 110, 110, 26], [150, 384, 110, 26], [460, 384, 110, 26],
  [330, 60, 60, 26], [330, 434, 60, 26], [90, 230, 26, 70], [604, 230, 26, 70],
  [300, 228, 120, 26], [347, 160, 26, 60], [347, 300, 26, 60],
];
const hitWall = (walls: Wall[], x: number, y: number, r: number) =>
  walls.some((w) => x + r > w.x && x - r < w.x + w.w && y + r > w.y && y - r < w.y + w.h);

export default function TankBattle() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    player: null as Tank | null, enemies: [] as Tank[], shells: [] as Shell[], walls: [] as Wall[],
    booms: [] as Boom[], keys: new Set<string>(), mouse: { x: W / 2, y: 80 }, firing: false, touchMove: null as { x: number; y: number } | null,
    wave: 1, score: 0, lives: 3, t: 0, spawnQueue: 0, spawnT: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [lives, setLives] = useState(3);
  const [hp, setHp] = useState(3);
  const { best, submit } = useHighScore('tank-battle');
  const statusRef = useRef(status); statusRef.current = status;

  const spawnWave = useCallback((n: number) => {
    st.current.spawnQueue = 2 + n;
    st.current.spawnT = 0;
  }, []);

  const reset = useCallback(() => {
    st.current = {
      player: { x: W / 2, y: H - 70, hull: -Math.PI / 2, turret: -Math.PI / 2, hp: 3, cool: 0, ai: false, wander: 0, color: '#22c55e' },
      enemies: [], shells: [], walls: WALL_LAYOUT.map(([x, y, w, h]) => ({ x, y, w, h, hp: 3 })),
      booms: [], keys: new Set(), mouse: { x: W / 2, y: 80 }, firing: false, touchMove: null,
      wave: 1, score: 0, lives: 3, t: 0, spawnQueue: 0, spawnT: 0,
    };
    spawnWave(1);
    setScore(0); setWave(1); setLives(3); setHp(3);
  }, [spawnWave]);

  const drawTank = (ctx: CanvasRenderingContext2D, t: Tank) => {
    ctx.save(); ctx.translate(t.x, t.y);
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(2, 4, 24, 18, 0, 0, 7); ctx.fill();
    ctx.save(); ctx.rotate(t.hull);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-20, -19, 40, 9); ctx.fillRect(-20, 10, 40, 9);
    ctx.fillStyle = '#374151';
    for (let i = -16; i <= 16; i += 8) { ctx.fillRect(i, -19, 4, 9); ctx.fillRect(i, 10, 4, 9); }
    ctx.fillStyle = t.color;
    ctx.beginPath(); ctx.roundRect(-18, -13, 36, 26, 5); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.rotate(t.turret);
    ctx.fillStyle = '#111827'; ctx.fillRect(8, -3, 26, 6);
    ctx.fillStyle = t.color;
    ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.arc(-3, -3, 5, 0, 7); ctx.fill();
    ctx.restore();
    ctx.restore();
    if (t.ai && t.hp > 1) {
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(t.x - 18, t.y - 32, 36, 5);
      ctx.fillStyle = '#f87171'; ctx.fillRect(t.x - 18, t.y - 32, 36 * (t.hp / 3), 5);
    }
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#3f6212'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.045)';
    for (let x = 0; x < W; x += 40) for (let y = 0; y < H; y += 40) if ((x + y) / 40 % 2 === 0) ctx.fillRect(x, y, 40, 40);
    for (const w of s.walls) {
      ctx.fillStyle = w.hp === 3 ? '#b45309' : w.hp === 2 ? '#92400e' : '#78350f';
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5;
      const horiz = w.w >= w.h;
      for (let i = 18; i < (horiz ? w.w : w.h); i += 18) {
        ctx.beginPath();
        if (horiz) { ctx.moveTo(w.x + i, w.y); ctx.lineTo(w.x + i, w.y + w.h); }
        else { ctx.moveTo(w.x, w.y + i); ctx.lineTo(w.x + w.w, w.y + i); }
        ctx.stroke();
      }
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    }
    for (const e of s.enemies) drawTank(ctx, e);
    if (s.player) drawTank(ctx, s.player);
    for (const sh of s.shells) {
      ctx.fillStyle = sh.fromPlayer ? '#fde047' : '#fca5a5';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(sh.x, sh.y, 4, 0, 7); ctx.fill();
      ctx.shadowBlur = 0;
    }
    for (const b of s.booms) {
      ctx.globalAlpha = Math.max(0, b.life * 2.4);
      const gr = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r);
      gr.addColorStop(0, '#fef08a'); gr.addColorStop(0.5, '#f97316'); gr.addColorStop(1, 'rgba(220,38,38,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current, p = s.player;
    if (!p) return;
    s.t += dt;
    // spawn
    if (s.spawnQueue > 0) {
      s.spawnT -= dt;
      if (s.spawnT <= 0 && s.enemies.length < 4) {
        s.spawnT = 1.1; s.spawnQueue--;
        const spots = [[70, 60], [W - 70, 60], [70, H / 2], [W - 70, H / 2], [W / 2, 55]];
        const [x, y] = spots[Math.floor(Math.random() * spots.length)];
        s.enemies.push({ x, y, hull: Math.PI / 2, turret: Math.PI / 2, hp: s.wave >= 3 ? 3 : 2, cool: 1 + Math.random(), ai: true, wander: 0, color: ['#ef4444', '#f97316', '#a855f7'][s.wave % 3] });
      }
    } else if (!s.enemies.length) {
      s.wave++; setWave(s.wave); spawnWave(s.wave); sfx.score();
      s.walls = WALL_LAYOUT.map(([x, y, w, h]) => ({ x, y, w, h, hp: 3 }));
    }
    // player movement (8-way, hull faces travel)
    let mx = 0, my = 0;
    if (s.keys.has('KeyA') || s.keys.has('ArrowLeft')) mx -= 1;
    if (s.keys.has('KeyD') || s.keys.has('ArrowRight')) mx += 1;
    if (s.keys.has('KeyW') || s.keys.has('ArrowUp')) my -= 1;
    if (s.keys.has('KeyS') || s.keys.has('ArrowDown')) my += 1;
    if (s.touchMove && !mx && !my) {
      const dx = s.touchMove.x - p.x, dy = s.touchMove.y - p.y;
      if (Math.hypot(dx, dy) > 26) { mx = dx; my = dy; }
    }
    if (mx || my) {
      const len = Math.hypot(mx, my), sp = 168;
      const nx = p.x + (mx / len) * sp * dt, ny = p.y + (my / len) * sp * dt;
      if (!hitWall(s.walls, nx, p.y, 19)) p.x = Math.max(24, Math.min(W - 24, nx));
      if (!hitWall(s.walls, p.x, ny, 19)) p.y = Math.max(24, Math.min(H - 24, ny));
      p.hull = Math.atan2(my, mx);
    }
    p.turret = Math.atan2(s.mouse.y - p.y, s.mouse.x - p.x);
    p.cool -= dt;
    if ((s.firing || s.keys.has('Space')) && p.cool <= 0) {
      p.cool = 0.34;
      s.shells.push({ x: p.x + Math.cos(p.turret) * 34, y: p.y + Math.sin(p.turret) * 34, vx: Math.cos(p.turret) * 460, vy: Math.sin(p.turret) * 460, fromPlayer: true });
      beep(220, 0.09, 'square', 0.05);
    }
    // enemies
    for (const e of s.enemies) {
      const dx = p.x - e.x, dy = p.y - e.y, dist = Math.hypot(dx, dy);
      e.wander -= dt;
      const want = Math.atan2(dy, dx) + (e.wander > 0 ? Math.sin(s.t * 2 + e.x) * 0.9 : 0);
      let diff = want - e.hull;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      e.hull += Math.max(-1.7 * dt, Math.min(1.7 * dt, diff));
      if (dist > 150) {
        const sp = 74 + s.wave * 7;
        const nx = e.x + Math.cos(e.hull) * sp * dt, ny = e.y + Math.sin(e.hull) * sp * dt;
        if (!hitWall(s.walls, nx, ny, 19)) { e.x = Math.max(24, Math.min(W - 24, nx)); e.y = Math.max(24, Math.min(H - 24, ny)); }
        else e.wander = 0.8;
      }
      e.turret = Math.atan2(dy, dx);
      e.cool -= dt;
      if (e.cool <= 0 && dist < 430) {
        e.cool = Math.max(0.85, 1.9 - s.wave * 0.14) + Math.random() * 0.7;
        const aim = e.turret + (Math.random() - 0.5) * 0.14;
        s.shells.push({ x: e.x + Math.cos(aim) * 34, y: e.y + Math.sin(aim) * 34, vx: Math.cos(aim) * 330, vy: Math.sin(aim) * 330, fromPlayer: false });
        beep(160, 0.08, 'square', 0.03);
      }
    }
    // shells
    for (const sh of s.shells) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    s.shells = s.shells.filter((sh) => {
      if (sh.x < 0 || sh.x > W || sh.y < 0 || sh.y > H) return false;
      const wall = s.walls.find((w) => sh.x > w.x && sh.x < w.x + w.w && sh.y > w.y && sh.y < w.y + w.h);
      if (wall) {
        wall.hp--; s.booms.push({ x: sh.x, y: sh.y, r: 20, life: 0.32 });
        if (wall.hp <= 0) s.walls = s.walls.filter((w) => w !== wall);
        return false;
      }
      if (sh.fromPlayer) {
        const e = s.enemies.find((t) => Math.hypot(t.x - sh.x, t.y - sh.y) < 23);
        if (e) {
          e.hp--; s.booms.push({ x: sh.x, y: sh.y, r: 26, life: 0.36 }); sfx.hit();
          if (e.hp <= 0) {
            s.enemies = s.enemies.filter((t) => t !== e);
            s.score += 100; setScore(s.score);
            s.booms.push({ x: e.x, y: e.y, r: 46, life: 0.5 }); sfx.score();
          }
          return false;
        }
      } else if (Math.hypot(p.x - sh.x, p.y - sh.y) < 22) {
        p.hp--; setHp(p.hp); s.booms.push({ x: sh.x, y: sh.y, r: 30, life: 0.4 }); sfx.hit();
        if (p.hp <= 0) {
          s.lives--; setLives(s.lives);
          s.booms.push({ x: p.x, y: p.y, r: 56, life: 0.6 });
          if (s.lives <= 0) { setStatus('over'); submit(s.score); sfx.over(); }
          else { p.x = W / 2; p.y = H - 70; p.hp = 3; setHp(3); s.shells = s.shells.filter((x) => x.fromPlayer); }
        }
        return false;
      }
      return true;
    });
    for (const b of s.booms) { b.r += 90 * dt; b.life -= dt; }
    s.booms = s.booms.filter((b) => b.life > 0);
    draw();
  });

  const start = () => { if (status === 'over' || status === 'ready') reset(); setStatus('playing'); sfx.click(); };
  const point = (clientX: number, clientY: number) => {
    const cv = canvasRef.current; if (!cv) return;
    const rect = cv.getBoundingClientRect();
    st.current.mouse = { x: (clientX - rect.left) * (W / rect.width), y: (clientY - rect.top) * (H / rect.height) };
  };
  useKeys((e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    st.current.keys.add(e.code);
    if (e.code === 'KeyP' && statusRef.current === 'playing') setStatus('paused');
  }, [status]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.code);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  return (
    <div>
      <Hud items={[['Score', score], ['Best', best], ['Wave', wave], ['Lives', '❤️'.repeat(Math.max(0, lives)) || 0], ['Hull', `${Math.max(0, hp)}/3`]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="tank-board"
          className="w-full cursor-crosshair touch-none select-none rounded-2xl shadow"
          onPointerMove={(e) => { point(e.clientX, e.clientY); if (e.pointerType === 'touch' && st.current.touchMove) { const r = e.currentTarget.getBoundingClientRect(); st.current.touchMove = { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; } }}
          onPointerDown={(e) => { point(e.clientX, e.clientY); if (e.pointerType === 'touch') { const r = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - r.left) * (W / r.width); if (x < W / 2) st.current.touchMove = { x, y: (e.clientY - r.top) * (H / r.height) }; else st.current.firing = true; } else st.current.firing = true; }}
          onPointerUp={() => { st.current.firing = false; st.current.touchMove = null; }} onPointerLeave={() => { st.current.firing = false; st.current.touchMove = null; }}
          aria-label="Tank Battle game board" />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/40 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'over' ? `💥 Score ${score}` : status === 'paused' ? 'Paused' : 'Tank Battle!'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, score)} · reached wave ${wave}` : 'WASD / arrows drive · mouse aims · click or Space fires'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Touch: hold left half to drive toward your finger, tap/hold right half to aim and fire.</p>
    </div>
  );
}
