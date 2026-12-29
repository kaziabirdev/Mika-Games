import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Galaxian/Phoenix-style: a swaying alien convoy, divers that peel off and
// swoop at your ship, a flagship worth big points, eggs that hatch on later
// waves. Move + shoot, survive the waves.
const W = 640, H = 560;
interface Alien { col: number; row: number; kind: 'drone' | 'escort' | 'flag' | 'egg'; mode: 'form' | 'dive' | 'return'; t: number; x: number; y: number; sx: number; sy: number; hp: number }
interface Bullet { x: number; y: number; vy: number; foe: boolean }
interface State {
  aliens: Alien[]; bullets: Bullet[]; px: number; score: number; lives: number; wave: number;
  time: number; fireCd: number; diveT: number; invuln: number; stars: { x: number; y: number; v: number }[];
}
function wave(w: number, score: number, lives: number): State {
  const aliens: Alien[] = [];
  const rows: Alien['kind'][] = w % 3 === 0 ? ['flag', 'escort', 'escort', 'drone', 'drone'] : ['escort', 'drone', 'drone', 'drone', 'drone'];
  rows.forEach((kind, row) => {
    const cols = row === 0 ? (kind === 'flag' ? 1 : 6) : 8;
    for (let col = 0; col < cols; col++) {
      const gx = W / 2 + (col - (cols - 1) / 2) * 56, gy = 70 + row * 44;
      aliens.push({ col, row, kind: row === 4 && w >= 3 && col % 3 === 0 ? 'egg' : kind, mode: 'form', t: 0, x: gx, y: gy, sx: gx, sy: gy, hp: kind === 'flag' ? 3 : kind === 'escort' ? 2 : 1 });
    }
  });
  return { aliens, bullets: [], px: W / 2, score, lives, wave: w, time: 0, fireCd: 0, diveT: 1.6, invuln: 0, stars: Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 20 + Math.random() * 60 })) };
}
const POINTS = { drone: 60, escort: 100, flag: 300, egg: 40 };

export default function PhoenixAttack() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(wave(1, 0, 3));
  const keysRef = useRef<Set<string>>(new Set());
  const pointerRef = useRef<{ x: number; down: boolean } | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1 });
  const { best, submit } = useHighScore('phoenix-attack');
  const start = () => { stateRef.current = wave(1, 0, 3); setHud({ score: 0, lives: 3, wave: 1 }); setPhase('playing'); };
  useKeys((e) => { keysRef.current.add(e.key.toLowerCase()); if (['arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.time += dt; s.fireCd -= dt; s.invuln -= dt;
    for (const st of s.stars) { st.y += st.v * dt; if (st.y > H) { st.y = -2; st.x = Math.random() * W; } }
    const k = keysRef.current;
    if (k.has('arrowleft') || k.has('a')) s.px -= 380 * dt;
    if (k.has('arrowright') || k.has('d')) s.px += 380 * dt;
    if (pointerRef.current) s.px += (pointerRef.current.x - s.px) * Math.min(1, dt * 14);
    s.px = Math.max(24, Math.min(W - 24, s.px));
    const firing = k.has(' ') || pointerRef.current?.down;
    if (firing && s.fireCd <= 0 && s.bullets.filter((b) => !b.foe).length < 3) {
      s.bullets.push({ x: s.px, y: H - 62, vy: -560, foe: false }); s.fireCd = 0.22; sfx.click();
    }
    // convoy sway + breathing descent
    const sway = Math.sin(s.time * 0.9) * 46;
    const descend = Math.min(60, s.time * 1.1 * (1 + s.wave * 0.12));
    // launch divers
    s.diveT -= dt;
    const inForm = s.aliens.filter((a) => a.mode === 'form' && a.kind !== 'egg');
    if (s.diveT <= 0 && inForm.length) {
      const a = inForm[Math.floor(Math.random() * inForm.length)];
      a.mode = 'dive'; a.t = 0; a.sx = a.x; a.sy = a.y;
      s.diveT = Math.max(0.55, 2.1 - s.wave * 0.16);
      if (s.wave >= 3 && inForm.length > 4 && Math.random() < 0.5) {
        const b = inForm[Math.floor(Math.random() * inForm.length)];
        if (b !== a) { b.mode = 'dive'; b.t = 0; b.sx = b.x; b.sy = b.y; }
      }
    }
    for (const a of s.aliens) {
      const gx = W / 2 + (a.col - ((a.row === 0 && a.kind === 'flag' ? 1 : a.row === 0 ? 6 : 8) - 1) / 2) * 56 + sway;
      const gy = 70 + a.row * 44 + descend + Math.sin(s.time * 2 + a.col) * 3;
      if (a.mode === 'form') { a.x = gx; a.y = gy; }
      else if (a.mode === 'dive') {
        a.t += dt * (0.42 + s.wave * 0.02);
        const t = a.t;
        // swooping curve toward the player's column, then off the bottom
        a.x = a.sx + (s.px - a.sx) * Math.min(1, t * 1.15) + Math.sin(t * Math.PI * 2.2) * 70 * (1 - t);
        a.y = a.sy + (H + 50 - a.sy) * t * t * (3 - 2 * t) + t * 60;
        if (Math.random() < dt * (0.5 + s.wave * 0.12) && a.y < H - 160) s.bullets.push({ x: a.x, y: a.y + 14, vy: 300 + s.wave * 14, foe: true });
        if (t >= 1) { a.mode = 'return'; a.t = 0; a.sx = a.x; a.sy = -30; a.y = -30; }
      } else {
        a.t += dt * 1.4;
        a.x = a.sx + (gx - a.sx) * Math.min(1, a.t);
        a.y = a.sy + (gy - a.sy) * Math.min(1, a.t);
        if (a.t >= 1) a.mode = 'form';
      }
      // eggs hatch into drones over time on later waves
      if (a.kind === 'egg' && s.time > 14) { a.kind = 'drone'; a.hp = 1; }
    }
    // bullets
    for (const b of s.bullets) b.y += b.vy * dt;
    s.bullets = s.bullets.filter((b) => b.y > -20 && b.y < H + 20);
    const dead = new Set<Alien>();
    for (const b of s.bullets.filter((x) => !x.foe)) {
      const hit = s.aliens.find((a) => !dead.has(a) && Math.abs(a.x - b.x) < 22 && Math.abs(a.y - b.y) < 18);
      if (hit) {
        b.y = -99; hit.hp--;
        if (hit.hp <= 0) { dead.add(hit); s.score += POINTS[hit.kind] * (hit.mode === 'dive' ? 2 : 1); sfx.eat(); }
        else sfx.hit();
      }
    }
    s.aliens = s.aliens.filter((a) => !dead.has(a));
    // player hit
    const hurt = s.invuln <= 0 && (s.bullets.some((b) => b.foe && Math.abs(b.x - s.px) < 18 && Math.abs(b.y - (H - 44)) < 20)
      || s.aliens.some((a) => a.mode === 'dive' && Math.abs(a.x - s.px) < 30 && Math.abs(a.y - (H - 44)) < 26));
    if (hurt) {
      s.lives--; s.invuln = 2; s.bullets = s.bullets.filter((b) => !b.foe); sfx.hit();
      if (s.lives <= 0) { submit(s.score); sfx.over(); setPhase('over'); }
    }
    if (!s.aliens.length && phase === 'playing') {
      const next = wave(s.wave + 1, s.score + 250, s.lives);
      next.stars = s.stars; stateRef.current = next; sfx.score();
    }
    setHud({ score: stateRef.current.score, lives: stateRef.current.lives, wave: stateRef.current.wave });
    draw();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#070b24'); grad.addColorStop(1, '#1b0f33');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    for (const st of s.stars) ctx.fillRect(st.x, st.y, 2, 2);
    for (const a of s.aliens) {
      ctx.save(); ctx.translate(a.x, a.y);
      const flap = Math.sin(s.time * 10 + a.col * 2) * 5;
      if (a.kind === 'egg') {
        ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.ellipse(0, 0, 12, 16, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.arc(-4, -3, 3, 0, Math.PI * 2); ctx.arc(5, 4, 2.5, 0, Math.PI * 2); ctx.fill();
      } else {
        const body = a.kind === 'flag' ? '#f59e0b' : a.kind === 'escort' ? '#e879f9' : '#38bdf8';
        ctx.fillStyle = body;
        ctx.beginPath(); // wings
        ctx.moveTo(-22, -2 - flap); ctx.lineTo(-6, 4); ctx.lineTo(-18, 10); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(22, -2 - flap); ctx.lineTo(6, 4); ctx.lineTo(18, 10); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 0, a.kind === 'flag' ? 15 : 11, a.kind === 'flag' ? 17 : 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(-4, -3, 2.6, 0, Math.PI * 2); ctx.arc(4, -3, 2.6, 0, Math.PI * 2); ctx.fill();
        if (a.kind === 'flag') { ctx.fillStyle = '#fde68a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('♛', 0, -18); }
      }
      ctx.restore();
    }
    for (const b of s.bullets) { ctx.fillStyle = b.foe ? '#fb7185' : '#fde047'; ctx.fillRect(b.x - 2, b.y - 7, 4, 14); }
    if (!(s.invuln > 0 && Math.floor(s.time * 10) % 2)) {
      ctx.save(); ctx.translate(s.px, H - 44);
      ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(9, 10); ctx.lineTo(24, 18); ctx.lineTo(8, 18); ctx.lineTo(5, 24); ctx.lineTo(-5, 24); ctx.lineTo(-8, 18); ctx.lineTo(-24, 18); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8b5cf6'; ctx.beginPath(); ctx.ellipse(0, -4, 5, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fb923c'; ctx.beginPath(); ctx.moveTo(-5, 24); ctx.lineTo(0, 34 + Math.random() * 8); ctx.lineTo(5, 24); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  };
  useEffect(() => { draw(); }, []); // eslint-disable-line

  const toLocal = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return (e.clientX - rect.left) / rect.width * W;
  };
  return (
    <div data-testid="phoenix-board" data-score={hud.score} data-wave={hud.wave} data-status={phase}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, hud.lives))], ['Wave', hud.wave]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPhase(phase === 'playing' ? 'paused' : 'playing')} aria-label={phase === 'playing' ? 'Pause' : 'Resume'}>{phase === 'playing' ? <Pause size={15} /> : <Play size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[640px]">
        <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl shadow-lg"
          onPointerDown={(e) => { pointerRef.current = { x: toLocal(e), down: true }; }}
          onPointerMove={(e) => { if (pointerRef.current) pointerRef.current.x = toLocal(e); }}
          onPointerUp={() => { pointerRef.current = null; }} onPointerLeave={() => { pointerRef.current = null; }} />
        {phase !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-2xl font-black">{phase === 'over' ? 'Game Over' : phase === 'paused' ? 'Paused' : '🛸 Phoenix Attack'}</p>
              <p className="mt-1 text-sm opacity-80">{phase === 'over' ? `Final score ${hud.score} · Wave ${hud.wave}` : 'Divers score double. Flagships are worth 300!'}</p>
              <button type="button" className="btn-primary mt-4" onClick={phase === 'paused' ? () => setPhase('playing') : start}>{phase === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">◀ ▶ / A D or drag to move · hold Space / touch to fire</p>
    </div>
  );
}
