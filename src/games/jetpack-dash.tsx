import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Jetpack Dash: hold to thrust, release to fall. Dodge electric zappers
// (horizontal/vertical/diagonal), grab coin lines and shield bubbles.
// Speed and zapper density rise with distance; milestones every 500m.
const W = 760, H = 420, FLOOR = H - 46, CEIL = 26, PX = 150;
interface Zapper { x: number; y: number; len: number; angle: number }
interface Coin { x: number; y: number; taken: boolean }
interface State {
  y: number; vy: number; dist: number; coins: number; shield: boolean;
  zappers: Zapper[]; coinList: Coin[]; bubble: { x: number; y: number } | null;
  nextX: number; invincible: number; milestone: number; runPhase: number;
}
function fresh(): State {
  return { y: H / 2, vy: 0, dist: 0, coins: 0, shield: false, zappers: [], coinList: [], bubble: null, nextX: 900, invincible: 0, milestone: 500, runPhase: 0 };
}
function generate(s: State, worldX: number) {
  while (s.nextX < worldX + W + 500) {
    const difficulty = Math.min(1, s.dist / 2200);
    const roll = Math.random();
    if (roll < 0.62) {
      const angle = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4][Math.floor(Math.random() * (difficulty > 0.25 ? 4 : 2))];
      const len = 95 + Math.random() * 90;
      const y = angle === Math.PI / 2 ? CEIL + len / 2 + Math.random() * (FLOOR - CEIL - len) : CEIL + 50 + Math.random() * (FLOOR - CEIL - 100);
      s.zappers.push({ x: s.nextX, y, len, angle });
    } else if (roll < 0.92) {
      const cy = CEIL + 40 + Math.random() * (FLOOR - CEIL - 80);
      const shape = Math.floor(Math.random() * 3);
      for (let i = 0; i < 8; i++) {
        const f = i / 7;
        s.coinList.push({
          x: s.nextX + i * 34,
          y: shape === 0 ? cy : shape === 1 ? cy + Math.sin(f * Math.PI) * -52 : cy + (f - 0.5) * 90,
          taken: false,
        });
      }
    } else if (!s.shield && !s.bubble) {
      s.bubble = { x: s.nextX, y: CEIL + 60 + Math.random() * (FLOOR - CEIL - 120) };
    }
    s.nextX += 330 - difficulty * 110 + Math.random() * 190;
  }
}
function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export default function JetpackDash() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const thrustRef = useRef(false);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ dist: 0, coins: 0, shield: false });
  const { best, submit } = useHighScore('jetpack-dash');

  const start = () => { stateRef.current = fresh(); setHud({ dist: 0, coins: 0, shield: false }); setPhase('playing'); };
  useKeys((e) => {
    if (e.key === ' ' || e.key === 'ArrowUp') { thrustRef.current = true; e.preventDefault(); }
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'ArrowUp') thrustRef.current = false; };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const speed = 330 + Math.min(300, s.dist * 0.11);
    s.dist += speed * dt / 46; // metres
    const worldX = s.dist * 46;
    generate(s, worldX);
    // physics
    s.vy += (thrustRef.current ? -2350 : 1750) * dt;
    s.vy = Math.max(-460, Math.min(560, s.vy));
    s.y += s.vy * dt;
    if (s.y < CEIL + 18) { s.y = CEIL + 18; s.vy = Math.max(s.vy, 0); }
    if (s.y > FLOOR - 18) { s.y = FLOOR - 18; s.vy = Math.min(s.vy, 0); s.runPhase += dt * 14; }
    s.invincible = Math.max(0, s.invincible - dt);
    if (s.dist >= s.milestone) { s.milestone += 500; sfx.score(); }
    // cleanup + collisions (screen coords: world - worldX + PX offset handled by storing world x, player world x = worldX)
    const playerWorldX = worldX;
    s.zappers = s.zappers.filter((z) => z.x > worldX - 300);
    s.coinList = s.coinList.filter((c) => c.x > worldX - 80 && !c.taken);
    for (const c of s.coinList) {
      if (Math.hypot(c.x - playerWorldX, c.y - s.y) < 34) { c.taken = true; s.coins += 1; if (s.coins % 10 === 0) sfx.eat(); }
    }
    if (s.bubble) {
      if (s.bubble.x < worldX - 80) s.bubble = null;
      else if (Math.hypot(s.bubble.x - playerWorldX, s.bubble.y - s.y) < 40) { s.shield = true; s.bubble = null; sfx.score(); }
    }
    if (s.invincible <= 0) {
      for (const z of s.zappers) {
        const x1 = z.x - Math.cos(z.angle) * z.len / 2, y1 = z.y - Math.sin(z.angle) * z.len / 2;
        const x2 = z.x + Math.cos(z.angle) * z.len / 2, y2 = z.y + Math.sin(z.angle) * z.len / 2;
        if (distToSegment(playerWorldX, s.y, x1, y1, x2, y2) < 21) {
          if (s.shield) { s.shield = false; s.invincible = 1.6; sfx.hit(); }
          else { submit(Math.floor(s.dist) + s.coins * 2); sfx.over(); setPhase('over'); }
          break;
        }
      }
    }
    setHud((h) => {
      const next = { dist: Math.floor(s.dist), coins: s.coins, shield: s.shield };
      return h.dist !== next.dist || h.coins !== next.coins || h.shield !== next.shield ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const worldX = s.dist * 46;
    const toScreen = (wx: number) => wx - worldX + PX;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(0.7, '#312e81'); grad.addColorStop(1, '#4c1d95');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // parallax pillars
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    for (let i = 0; i < 7; i++) {
      const x = ((i * 190 - (worldX * 0.35) % 190) + W) % (W + 190) - 95;
      ctx.fillRect(x, CEIL, 54, FLOOR - CEIL);
    }
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, W, CEIL); ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = '#facc15';
    const stripeOff = -(worldX % 56);
    for (let x = stripeOff; x < W; x += 56) { ctx.fillRect(x, CEIL - 5, 28, 5); ctx.fillRect(x, FLOOR, 28, 5); }
    // coins
    ctx.font = '21px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of s.coinList) ctx.fillText('🪙', toScreen(c.x), c.y);
    if (s.bubble) ctx.fillText('🫧', toScreen(s.bubble.x), s.bubble.y);
    // zappers
    for (const z of s.zappers) {
      const cx = toScreen(z.x);
      const x1 = cx - Math.cos(z.angle) * z.len / 2, y1 = z.y - Math.sin(z.angle) * z.len / 2;
      const x2 = cx + Math.cos(z.angle) * z.len / 2, y2 = z.y + Math.sin(z.angle) * z.len / 2;
      ctx.strokeStyle = 'rgba(56,189,248,.35)'; ctx.lineWidth = 11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 3.5;
      ctx.beginPath();
      const steps = 9;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const jitter = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 9;
        const px = x1 + (x2 - x1) * f - Math.sin(z.angle) * jitter;
        const py = y1 + (y2 - y1) * f + Math.cos(z.angle) * jitter;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      for (const [ex, ey] of [[x1, y1], [x2, y2]] as const) { ctx.beginPath(); ctx.arc(ex, ey, 7, 0, 7); ctx.fill(); }
    }
    // player
    const blink = s.invincible > 0 && Math.floor(performance.now() / 120) % 2 === 0;
    if (!blink) {
      if (thrustRef.current && phase === 'playing') {
        ctx.font = '24px serif';
        ctx.fillText('🔥', PX - 17, s.y + 17 + Math.random() * 5);
      }
      ctx.font = '36px serif';
      ctx.fillText('🧑‍🚀', PX, s.y);
      if (s.shield) {
        ctx.strokeStyle = 'rgba(125,211,252,.9)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(PX, s.y, 29, 0, 7); ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`${Math.floor(s.dist)}m`, 14, CEIL + 20);
  };
  useEffect(() => { draw(); }, [phase]);

  return (
    <div>
      <Hud items={[['Distance', `${hud.dist}m`], ['Coins', hud.coins], ['Score', hud.dist + hud.coins * 2], ['Best', best], ['Shield', hud.shield ? '🫧 On' : '—']]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="jetpack-dash-board" data-distance={hud.dist}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Jetpack Dash board. Hold to thrust."
          onPointerDown={(e) => { e.preventDefault(); thrustRef.current = true; }}
          onPointerUp={() => { thrustRef.current = false; }}
          onPointerLeave={() => { thrustRef.current = false; }} />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Zapped at ${hud.dist}m!` : '🚀 Jetpack Dash'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Hold Space, ↑, mouse or touch to thrust; release to fall. Dodge the zappers, grab coins (2 pts each) and shield bubbles.</p>
    </div>
  );
}
