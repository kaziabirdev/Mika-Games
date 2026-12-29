import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Ninja Runner: endless rooftop runner. Double-jump gaps and spikes, slide
// under birds, grab coins. 3 hearts — a hit or a fall costs one heart and
// grants brief invincibility. Speed (and score rate) rises with distance.
const W = 720, H = 420, NINJA_X = 140;
const GRAV = 2150, JUMP_V = -840, DOUBLE_V = -740;

interface Platform { x: number; w: number; top: number }
interface Obstacle { x: number; top: number; kind: 'spikes' | 'barrier' | 'bird'; hit: boolean }
interface Coin { x: number; y: number; taken: boolean }
interface State {
  dist: number; y: number; vy: number; jumps: number; sliding: boolean; slideTimer: number;
  grounded: boolean; platforms: Platform[]; obstacles: Obstacle[]; coins: Coin[];
  nextX: number; hearts: number; coinCount: number; invincible: number; t: number; runPhase: number;
}

function freshState(): State {
  const s: State = {
    dist: 0, y: 300, vy: 0, jumps: 0, sliding: false, slideTimer: 0, grounded: true,
    platforms: [{ x: -200, w: 1100, top: 340 }], obstacles: [], coins: [],
    nextX: 900, hearts: 3, coinCount: 0, invincible: 0, t: 0, runPhase: 0,
  };
  return s;
}

/** Append rooftops (with gaps, obstacles, coins) until coverage reaches `until`. */
function generate(s: State, until: number) {
  while (s.nextX < until) {
    const difficulty = Math.min(1, s.nextX / 26000);
    const gap = 78 + Math.random() * (62 + difficulty * 55);
    const prev = s.platforms[s.platforms.length - 1];
    const top = Math.max(238, Math.min(348, prev.top + (Math.random() * 2 - 1) * 56));
    const x = s.nextX + gap;
    const w = 340 + Math.random() * 340;
    s.platforms.push({ x, w, top });
    // Coins: an arc over the gap half the time, else a line above the roof.
    if (Math.random() < 0.55) {
      for (let i = 0; i < 5; i++) {
        const f = i / 4;
        s.coins.push({ x: s.nextX + gap * f, y: Math.min(prev.top, top) - 46 - Math.sin(f * Math.PI) * 62, taken: false });
      }
    } else {
      const cy = top - 58 - Math.random() * 40;
      for (let i = 0; i < 4; i++) s.coins.push({ x: x + 70 + i * 42, y: cy, taken: false });
    }
    // Obstacles, kept away from both roof edges so landings stay fair.
    const slots = w > 520 ? 2 : 1;
    for (let i = 0; i < slots; i++) {
      if (Math.random() < 0.22) continue;
      const ox = x + 130 + i * 270 + Math.random() * 70;
      if (ox > x + w - 110) continue;
      const roll = Math.random();
      const kind: Obstacle['kind'] = roll < 0.4 ? 'spikes' : roll < 0.72 ? 'bird' : 'barrier';
      s.obstacles.push({ x: ox, top, kind, hit: false });
    }
    s.nextX = x + w;
  }
  const cut = s.dist - 400;
  s.platforms = s.platforms.filter((p) => p.x + p.w > cut);
  s.obstacles = s.obstacles.filter((o) => o.x > cut && !o.hit);
  s.coins = s.coins.filter((c) => c.x > cut && !c.taken);
}

export default function NinjaRunner() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef<State>(freshState());
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [coins, setCoins] = useState(0);
  const [hearts, setHearts] = useState(3);
  const { best, submit } = useHighScore('ninja-runner');
  const statusRef = useRef(status); statusRef.current = status;
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const downHeld = useRef(false);

  const reset = useCallback(() => {
    st.current = freshState();
    generate(st.current, 2200);
    st.current.y = 340;
    setScore(0); setCoins(0); setHearts(3);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // Night sky + moon
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0f172a'); sky.addColorStop(0.65, '#312e81'); sky.addColorStop(1, '#7c2d12');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(618, 66, 30, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(254,249,195,.18)'; ctx.beginPath(); ctx.arc(618, 66, 46, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 46; i++) {
      const x = ((i * 173 - s.dist * 0.08) % W + W) % W;
      ctx.fillRect(x, (i * 61) % 190, 2, 2);
    }
    // Parallax mountain + skyline layers (deterministic silhouettes)
    const layer = (factor: number, base: number, amp: number, color: string, seed: number) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 36) {
        const wx = (x + s.dist * factor) / 90;
        const y = base - Math.abs(Math.sin(wx * 1.7 + seed)) * amp - Math.sin(wx * 0.6 + seed * 2) * 14;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    };
    layer(0.18, 348, 120, 'rgba(30,27,75,.85)', 1.3);
    layer(0.42, 372, 82, 'rgba(49,46,129,.9)', 4.1);
    // Lit windows on the near skyline
    ctx.fillStyle = 'rgba(253,224,71,.65)';
    for (let i = 0; i < 60; i++) {
      const x = ((i * 137 - s.dist * 0.42) % W + W) % W;
      const y = 292 + ((i * 53) % 86);
      if ((i * 7) % 3) ctx.fillRect(x, y, 5, 7);
    }
    // Rooftops
    for (const p of s.platforms) {
      const x = p.x - s.dist;
      if (x + p.w < 0 || x > W) continue;
      const grad = ctx.createLinearGradient(0, p.top, 0, H);
      grad.addColorStop(0, '#44403c'); grad.addColorStop(1, '#1c1917');
      ctx.fillStyle = grad; ctx.fillRect(x, p.top, p.w, H - p.top);
      ctx.fillStyle = '#b45309'; ctx.fillRect(x, p.top, p.w, 9);
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(x, p.top, p.w, 3);
      // roof tiles + windows below
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1;
      for (let tx = x + 26; tx < x + p.w; tx += 52) { ctx.beginPath(); ctx.moveTo(tx, p.top + 9); ctx.lineTo(tx - 8, p.top + 26); ctx.stroke(); }
      ctx.fillStyle = 'rgba(253,224,71,.5)';
      for (let wx = x + 22; wx < x + p.w - 20; wx += 58) {
        for (let wy = p.top + 38; wy < H - 24; wy += 44) {
          if (((wx * 3 + wy) | 0) % 3) ctx.fillRect(wx, wy, 16, 20);
        }
      }
    }
    // Coins
    for (const c of s.coins) {
      const x = c.x - s.dist;
      if (x < -20 || x > W + 20) continue;
      const squish = Math.abs(Math.cos(s.t * 5 + c.x * 0.05));
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.ellipse(x, c.y + Math.sin(s.t * 3 + c.x) * 2, 4 + squish * 7, 11, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#854d0e'; ctx.font = '900 11px system-ui'; ctx.textAlign = 'center';
      if (squish > 0.45) ctx.fillText('¥', x, c.y + 4);
    }
    // Obstacles
    for (const o of s.obstacles) {
      const x = o.x - s.dist;
      if (x < -70 || x > W + 70) continue;
      if (o.kind === 'spikes') {
        ctx.fillStyle = '#d6d3d1';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(x + i * 11, o.top); ctx.lineTo(x + i * 11 + 5.5, o.top - 26); ctx.lineTo(x + i * 11 + 11, o.top);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = '#78716c'; ctx.fillRect(x - 2, o.top - 4, 48, 4);
      } else if (o.kind === 'barrier') {
        ctx.fillStyle = '#7f1d1d'; ctx.fillRect(x, o.top - 58, 30, 58);
        ctx.fillStyle = '#f8fafc';
        for (let i = 0; i < 3; i++) ctx.fillRect(x, o.top - 50 + i * 18, 30, 8);
        ctx.strokeStyle = '#450a0a'; ctx.lineWidth = 2; ctx.strokeRect(x, o.top - 58, 30, 58);
      } else {
        // Bird at head height — slide under it.
        const by = o.top - 46 + Math.sin(s.t * 6 + o.x) * 4;
        const flap = Math.sin(s.t * 16 + o.x) * 12;
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath(); ctx.ellipse(x + 16, by, 19, 11, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(x + 2, by - 5, 8, 0, 7); ctx.fill();
        ctx.fillStyle = '#0369a1';
        ctx.beginPath(); ctx.moveTo(x + 14, by - 4); ctx.lineTo(x + 30, by - 16 - flap); ctx.lineTo(x + 34, by); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f97316';
        ctx.beginPath(); ctx.moveTo(x - 6, by - 5); ctx.lineTo(x - 16, by - 2); ctx.lineTo(x - 6, by + 1); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, by - 7, 3, 0, 7); ctx.fill();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x - 1, by - 7, 1.6, 0, 7); ctx.fill();
      }
    }
    // Ninja (blink while invincible)
    const blink = s.invincible > 0 && Math.floor(s.t * 14) % 2 === 0;
    if (!blink) {
      ctx.save(); ctx.translate(NINJA_X, s.y);
      const sliding = s.sliding && s.grounded;
      ctx.strokeStyle = '#111827'; ctx.lineCap = 'round';
      if (sliding) {
        ctx.lineWidth = 11;
        ctx.beginPath(); ctx.moveTo(-22, -8); ctx.lineTo(6, -14); ctx.stroke(); // torso low
        ctx.beginPath(); ctx.moveTo(4, -12); ctx.lineTo(30, -4); ctx.stroke(); // front leg
        ctx.beginPath(); ctx.moveTo(-20, -8); ctx.lineTo(-34, -2); ctx.stroke(); // back leg
        ctx.fillStyle = '#111827'; ctx.beginPath(); ctx.arc(14, -20, 11, 0, 7); ctx.fill();
        ctx.fillStyle = '#fbbf24'; ctx.fillRect(4, -26, 20, 5); // headband
        ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(2, -24); ctx.quadraticCurveTo(-20, -30, -38, -22 + Math.sin(s.t * 12) * 4); ctx.stroke();
        ctx.fillStyle = '#fde68a'; ctx.fillRect(16, -20, 8, 4); // eyes strip
      } else {
        const air = !s.grounded;
        const legSwing = air ? 0.7 : Math.sin(s.runPhase) * 15;
        ctx.lineWidth = 10;
        ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(3, -52); ctx.stroke(); // torso
        ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(legSwing, air ? -12 : -2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(-legSwing, air ? -16 : -2); ctx.stroke();
        const armSwing = air ? -16 : Math.sin(s.runPhase) * 12;
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(3, -48); ctx.lineTo(3 + armSwing, -34); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(3, -48); ctx.lineTo(3 - armSwing, -34); ctx.stroke();
        ctx.fillStyle = '#111827'; ctx.beginPath(); ctx.arc(6, -62, 12, 0, 7); ctx.fill();
        ctx.fillStyle = '#fbbf24'; ctx.fillRect(-6, -70, 24, 6);
        ctx.fillStyle = '#fde68a'; ctx.fillRect(10, -63, 8, 4);
        ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(-6, -67); ctx.quadraticCurveTo(-28, -74, -44, -62 + Math.sin(s.t * 11) * 5); ctx.stroke();
        // katana on back
        ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-10, -56); ctx.lineTo(-24, -76); ctx.stroke();
      }
      ctx.restore();
    }
    // Distance ribbon
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = '900 22px system-ui'; ctx.textAlign = 'right';
    ctx.fillText(`${Math.floor(s.dist / 10)} m`, W - 16, 34);
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);
  useEffect(() => { draw(); }, [draw, status]);

  const gameOver = useCallback(() => {
    const s = st.current;
    const final = Math.floor(s.dist / 10) + s.coinCount * 25;
    setScore(final); setStatus('over'); submit(final); sfx.over();
  }, [submit]);

  const hurt = useCallback((fell: boolean) => {
    const s = st.current;
    if (s.invincible > 0 && !fell) return;
    s.hearts -= 1; setHearts(Math.max(0, s.hearts)); sfx.hit();
    if (s.hearts <= 0) { gameOver(); return; }
    s.invincible = 1.4;
    if (fell) {
      // Respawn on the next rooftop ahead.
      const worldX = s.dist + NINJA_X;
      const next = s.platforms.find((p) => p.x + p.w > worldX + 30) ?? s.platforms[s.platforms.length - 1];
      if (next) { s.dist = Math.max(0, next.x + 50 - NINJA_X); s.y = next.top; }
      s.vy = 0; s.jumps = 0; s.grounded = true; s.sliding = false;
    }
  }, [gameOver]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt;
    if (s.invincible > 0) s.invincible -= dt;
    if (s.slideTimer > 0) s.slideTimer -= dt;
    const speed = Math.min(565, 268 + s.dist * 0.011);
    s.dist += speed * dt;
    s.runPhase += dt * (9 + speed * 0.016);
    generate(s, s.dist + W + 1400);

    const worldX = s.dist + NINJA_X;
    const ground = s.platforms.find((p) => worldX >= p.x - 6 && worldX <= p.x + p.w + 6);
    s.sliding = downHeld.current || s.slideTimer > 0;
    if (!s.grounded) {
      s.vy += GRAV * dt * (s.sliding ? 1.9 : 1); // slide in air = fast fall
      s.y += s.vy * dt;
      if (ground && s.vy >= 0 && s.y >= ground.top && s.y - s.vy * dt <= ground.top + 14) {
        s.y = ground.top; s.vy = 0; s.grounded = true; s.jumps = 0;
      }
    } else if (ground) {
      // Follow roof height (steps between touching roofs) or start falling at an edge.
      if (s.y < ground.top - 2 && ground.top - s.y < 30) s.y = ground.top;
      else if (s.y > ground.top + 2) { s.grounded = false; s.vy = 0; }
      else s.y = ground.top;
    } else {
      s.grounded = false; s.vy = 0; s.jumps = Math.max(s.jumps, 1); // ran off an edge: one air jump left
    }
    // Falling into the side of a taller rooftop is a crash, not a fall-through.
    if (!s.grounded && ground && s.vy > 0 && s.y > ground.top + 24) hurt(true);
    if (s.y > H + 40) hurt(true);
    if (statusRef.current !== 'playing') { draw(); return; }

    // Ninja hitbox (feet at s.y)
    const height = s.sliding && s.grounded ? 30 : 70;
    const box = { l: worldX - 13, r: worldX + 15, t: s.y - height, b: s.y - 2 };
    for (const c of s.coins) {
      if (!c.taken && Math.abs(c.x - worldX) < 30 && c.y > box.t - 16 && c.y < box.b + 16) {
        c.taken = true; s.coinCount += 1; setCoins(s.coinCount); sfx.eat();
      }
    }
    if (s.invincible <= 0) {
      for (const o of s.obstacles) {
        if (o.hit) continue;
        const ob = o.kind === 'bird'
          ? { l: o.x - 14, r: o.x + 34, t: o.top - 60, b: o.top - 34 }
          : o.kind === 'spikes'
            ? { l: o.x + 3, r: o.x + 41, t: o.top - 22, b: o.top }
            : { l: o.x + 2, r: o.x + 28, t: o.top - 58, b: o.top };
        if (box.l < ob.r && box.r > ob.l && box.t < ob.b && box.b > ob.t) {
          o.hit = true; hurt(false); break;
        }
      }
    }
    setScore(Math.floor(s.dist / 10) + s.coinCount * 25);
    draw();
  });

  const jump = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'ready' || statusRef.current === 'over') {
      reset(); setStatus('playing'); return;
    }
    if (statusRef.current !== 'playing') return;
    if (s.grounded) { s.vy = JUMP_V; s.grounded = false; s.jumps = 1; s.sliding = false; s.slideTimer = 0; sfx.click(); }
    else if (s.jumps < 2) { s.vy = DOUBLE_V; s.jumps = 2; sfx.eat(); }
  }, [reset]);

  const startSlide = useCallback(() => {
    downHeld.current = true;
    st.current.slideTimer = 0.55;
  }, []);
  const endSlide = useCallback(() => { downHeld.current = false; }, []);

  const start = () => {
    if (status === 'paused') { setStatus('playing'); return; }
    reset(); setStatus('playing'); sfx.click();
  };
  const togglePause = useCallback(() => {
    setStatus((cur) => (cur === 'playing' ? 'paused' : cur === 'paused' ? 'playing' : cur));
  }, []);

  useKeys((e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault(); if (!e.repeat) jump();
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      e.preventDefault(); if (!e.repeat) startSlide();
    } else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    else if (e.code === 'Enter' && statusRef.current !== 'playing') start();
  }, [jump, startSlide, togglePause, status]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => { if (e.code === 'ArrowDown' || e.code === 'KeyS') endSlide(); };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, [endSlide]);

  const message = status === 'over'
    ? `Game over — score ${score}. Best ${Math.max(best, score)}.`
    : status === 'paused' ? 'Paused. Press P or Resume to keep running.'
    : status === 'ready' ? 'Space / tap to jump (twice for a double jump). ↓ / swipe down to slide under birds.'
    : 'Jump the spikes and gaps, slide under birds, grab the coins!';

  return (
    <div>
      <Hud items={[['Score', score], ['Coins', `🪙 ${coins}`], ['Hearts', '❤️'.repeat(Math.max(0, hearts)) || '—'], ['Best', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={togglePause}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={start}><Play size={15} /> {status === 'over' ? 'Run again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="ninja-message" aria-live="polite">{message}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="ninja-board"
          className="game-canvas h-auto w-full select-none rounded-2xl shadow"
          aria-label="Ninja Runner game board — tap to jump, swipe down to slide"
          onPointerDown={(e) => { touchStart.current = { x: e.clientX, y: e.clientY, t: performance.now() }; }}
          onPointerUp={(e) => {
            const t0 = touchStart.current; touchStart.current = null;
            if (!t0) return;
            const dy = e.clientY - t0.y;
            if (dy > 34) { if (statusRef.current === 'playing') startSlide(); }
            else jump();
          }}
          onPointerCancel={() => { touchStart.current = null; }} />
        {status !== 'playing' && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div className="px-4">
              <p className="text-3xl font-black">{status === 'over' ? `🥷 ${score}` : status === 'paused' ? 'Paused' : '🥷 Ninja Runner'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, score)} · ${coins} coins` : 'Double-jump the gaps · slide under birds · 3 hearts'}</p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Run again' : status === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] gap-2">
        <button type="button" className="btn-primary flex-1 !py-3" aria-label="Jump"
          onPointerDown={(e) => { e.preventDefault(); jump(); }}><ArrowUp size={18} /> Jump ×2</button>
        <button type="button" className="btn-secondary flex-1 !py-3" aria-label="Slide"
          onPointerDown={(e) => { e.preventDefault(); if (statusRef.current === 'playing') startSlide(); }}
          onPointerUp={endSlide} onPointerLeave={endSlide} onPointerCancel={endSlide}><ArrowDown size={18} /> Slide</button>
      </div>
    </div>
  );
}
