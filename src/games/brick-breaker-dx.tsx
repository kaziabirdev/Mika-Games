import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Brick Breaker DX — the deluxe brick breaker: patterned levels, 2–3 hit and
// steel bricks, falling power-ups (wide paddle, multi-ball, laser cannons,
// slow ball, extra life) and a sticky launch between lives.
const W = 640, H = 500, COLS = 12, ROWS = 8;
const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];
type Power = 'wide' | 'multi' | 'laser' | 'slow' | 'life';
const POWER_ICON: Record<Power, string> = { wide: '↔️', multi: '⚪⚪', laser: '🔫', slow: '🐌', life: '❤️' };
interface Brick { x: number; y: number; w: number; h: number; hp: number; maxHp: number; steel: boolean; row: number }
interface Ball { x: number; y: number; vx: number; vy: number; stuck: boolean }
interface Drop { x: number; y: number; kind: Power }
interface Laser { x: number; y: number }

function makeBricks(level: number): Brick[] {
  const bw = (W - 32) / COLS, bh = 20, out: Brick[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    // Patterned layouts per level — walls, diamond, checker, fortress…
    const shape = (level - 1) % 5;
    let on = true;
    if (shape === 1) on = Math.abs(c - 5.5) + Math.abs(r - 3.5) * 1.4 <= 6; // diamond
    if (shape === 2) on = (r + c) % 2 === 0 || r === 0; // checker + lid
    if (shape === 3) on = c === 0 || c === COLS - 1 || r === 0 || r === ROWS - 1 || (r >= 3 && r <= 4 && c >= 5 && c <= 6); // fortress
    if (shape === 4) on = (c + r * 2 + level) % 4 !== 0; // diagonal stripes
    if (!on) continue;
    const steel = level >= 2 && (r * COLS + c + level * 7) % 23 === 0;
    const hp = steel ? 99 : r < Math.min(1 + level, 4) ? 2 : r === 0 && level >= 3 ? 3 : 1;
    out.push({ x: 16 + c * bw + 2, y: 46 + r * (bh + 4), w: bw - 4, h: bh, hp, maxHp: hp, steel, row: r });
  }
  return out;
}

export default function BrickBreakerDx() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    paddle: W / 2, paddleW: 104, balls: [{ x: W / 2, y: H - 52, vx: 0, vy: 0, stuck: true }] as Ball[],
    bricks: makeBricks(1), drops: [] as Drop[], lasers: [] as Laser[], keys: new Set<string>(),
    wideUntil: 0, laserUntil: 0, lastShot: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [level, setLevel] = useState(1);
  const [powerMsg, setPowerMsg] = useState('');
  const { best, submit } = useHighScore('brick-breaker-dx');
  const scoreRef = useRef(0);
  const addScore = useCallback((pts: number) => {
    scoreRef.current += pts; setScore(scoreRef.current); submit(scoreRef.current);
  }, [submit]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#171233'); grad.addColorStop(1, '#0b1026');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    for (let i = 0; i < 40; i++) ctx.fillRect((i * 173) % W, (i * 97) % H, 2, 2);
    for (const b of s.bricks) {
      if (b.hp <= 0) continue;
      ctx.fillStyle = b.steel ? '#64748b' : COLORS[b.row];
      ctx.globalAlpha = b.steel ? 1 : 0.45 + 0.55 * (b.hp / b.maxHp);
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 4); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(b.x + 3, b.y + 3, b.w - 6, 4);
      if (b.steel) { ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('✕', b.x + b.w / 2, b.y + 15); }
      else if (b.maxHp > 1) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(String(b.hp), b.x + b.w / 2, b.y + 15); }
    }
    for (const d of s.drops) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.roundRect(d.x - 17, d.y - 11, 34, 22, 11); ctx.fill();
      ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(POWER_ICON[d.kind], d.x, d.y + 5);
    }
    ctx.fillStyle = '#f472b6';
    for (const l of s.lasers) ctx.fillRect(l.x - 2, l.y - 12, 4, 14);
    const pw = s.paddleW;
    const pg = ctx.createLinearGradient(s.paddle - pw / 2, 0, s.paddle + pw / 2, 0);
    pg.addColorStop(0, '#ec4899'); pg.addColorStop(1, '#8b5cf6');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.roundRect(s.paddle - pw / 2, H - 30, pw, 14, 7); ctx.fill();
    if (performance.now() < s.laserUntil) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(s.paddle - pw / 2 + 2, H - 42, 6, 14); ctx.fillRect(s.paddle + pw / 2 - 8, H - 42, 6, 14);
    }
    for (const ball of s.balls) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ball.x, ball.y, 8, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(236,72,153,.85)';
      ctx.beginPath(); ctx.arc(ball.x - 2, ball.y - 2, 3, 0, 7); ctx.fill();
    }
    if (s.balls.some((b) => b.stuck)) {
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Click or press Space to launch!', W / 2, H - 70);
    }
  }, []);

  const launch = useCallback(() => {
    const speed = 330 + level * 18;
    for (const ball of st.current.balls) {
      if (!ball.stuck) continue;
      const angle = -Math.PI / 2 + (Math.random() * 0.7 - 0.35);
      ball.vx = Math.cos(angle) * speed; ball.vy = Math.sin(angle) * speed; ball.stuck = false;
      sfx.click();
    }
  }, [level]);

  const resetForLife = useCallback(() => {
    const s = st.current;
    s.balls = [{ x: s.paddle, y: H - 46, vx: 0, vy: 0, stuck: true }];
    s.drops = []; s.lasers = []; s.wideUntil = 0; s.laserUntil = 0; s.paddleW = 104;
  }, []);

  const restart = useCallback(() => {
    st.current.bricks = makeBricks(1); st.current.paddle = W / 2;
    scoreRef.current = 0; setScore(0); setLives(3); setLevel(1); setStatus('ready'); setPowerMsg('');
    resetForLife(); draw();
  }, [draw, resetForLife]);

  useEffect(() => { draw(); }, [draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current;
      if (s.keys.has('left')) s.paddle -= 560 * dt;
      if (s.keys.has('right')) s.paddle += 560 * dt;
      s.paddleW = t < s.wideUntil ? 156 : 104;
      s.paddle = Math.max(s.paddleW / 2, Math.min(W - s.paddleW / 2, s.paddle));
      const damageBrick = (b: Brick) => {
        if (b.steel) { sfx.hit(); return; }
        b.hp -= 1;
        if (b.hp <= 0) {
          addScore((ROWS - b.row) * 10);
          sfx.eat();
          if (Math.random() < 0.16) {
            const kinds: Power[] = ['wide', 'multi', 'laser', 'slow', 'life'];
            s.drops.push({ x: b.x + b.w / 2, y: b.y + b.h, kind: kinds[Math.floor(Math.random() * kinds.length)] });
          }
        } else { addScore(5); sfx.click(); }
      };
      const applyPower = (kind: Power) => {
        addScore(50); sfx.score();
        if (kind === 'wide') { s.wideUntil = t + 14000; setPowerMsg('↔️ Wide paddle!'); }
        if (kind === 'laser') { s.laserUntil = t + 12000; setPowerMsg('🔫 Laser cannons!'); }
        if (kind === 'slow') { s.balls.forEach((b) => { b.vx *= 0.72; b.vy *= 0.72; }); setPowerMsg('🐌 Slow ball!'); }
        if (kind === 'life') { setLives((l) => Math.min(6, l + 1)); setPowerMsg('❤️ Extra life!'); }
        if (kind === 'multi') {
          const src = s.balls.filter((b) => !b.stuck);
          src.forEach((b) => {
            const sp = Math.hypot(b.vx, b.vy);
            const a = Math.atan2(b.vy, b.vx) + 0.5;
            s.balls.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, stuck: false });
          });
          setPowerMsg('⚪⚪ Multi-ball!');
        }
        setTimeout(() => setPowerMsg(''), 2200);
      };
      // Lasers auto-fire while active.
      if (t < s.laserUntil && t - s.lastShot > 260) {
        s.lastShot = t;
        s.lasers.push({ x: s.paddle - s.paddleW / 2 + 5, y: H - 44 }, { x: s.paddle + s.paddleW / 2 - 5, y: H - 44 });
        sfx.click();
      }
      for (const l of s.lasers) l.y -= 620 * dt;
      s.lasers = s.lasers.filter((l) => {
        if (l.y < 0) return false;
        const hit = s.bricks.find((b) => b.hp > 0 && l.x > b.x && l.x < b.x + b.w && l.y > b.y && l.y < b.y + b.h);
        if (hit) { damageBrick(hit); return false; }
        return true;
      });
      for (const ball of s.balls) {
        if (ball.stuck) { ball.x = s.paddle; ball.y = H - 46; continue; }
        ball.x += ball.vx * dt; ball.y += ball.vy * dt;
        if (ball.x < 8) { ball.x = 8; ball.vx = Math.abs(ball.vx); }
        if (ball.x > W - 8) { ball.x = W - 8; ball.vx = -Math.abs(ball.vx); }
        if (ball.y < 8) { ball.y = 8; ball.vy = Math.abs(ball.vy); }
        if (ball.vy > 0 && ball.y > H - 44 && ball.y < H - 16 && Math.abs(ball.x - s.paddle) < s.paddleW / 2 + 8) {
          const rel = Math.max(-1, Math.min(1, (ball.x - s.paddle) / (s.paddleW / 2)));
          const speed = Math.min(620, Math.hypot(ball.vx, ball.vy) * 1.015);
          const angle = rel * 1.15 - Math.PI / 2;
          ball.vx = Math.cos(angle) * speed; ball.vy = Math.sin(angle) * speed; ball.y = H - 44;
          sfx.click();
        }
        for (const b of s.bricks) {
          if (b.hp <= 0) continue;
          if (ball.x > b.x - 8 && ball.x < b.x + b.w + 8 && ball.y > b.y - 8 && ball.y < b.y + b.h + 8) {
            const overlapX = Math.min(ball.x - (b.x - 8), b.x + b.w + 8 - ball.x);
            const overlapY = Math.min(ball.y - (b.y - 8), b.y + b.h + 8 - ball.y);
            if (overlapX < overlapY) ball.vx = -ball.vx; else ball.vy = -ball.vy;
            damageBrick(b);
            break;
          }
        }
      }
      s.balls = s.balls.filter((b) => b.y < H + 16);
      if (s.balls.length === 0) {
        setLives((l) => {
          if (l <= 1) { setStatus('over'); sfx.over(); return 0; }
          sfx.hit(); return l - 1;
        });
        resetForLife();
      }
      for (const d of s.drops) d.y += 170 * dt;
      s.drops = s.drops.filter((d) => {
        if (d.y > H) return false;
        if (d.y > H - 44 && Math.abs(d.x - s.paddle) < s.paddleW / 2 + 14) {
          applyPower(d.kind);
          return false;
        }
        return true;
      });
      if (s.bricks.every((b) => b.steel || b.hp <= 0)) {
        const next = level + 1;
        setLevel(next); s.bricks = makeBricks(next); s.drops = []; s.lasers = [];
        addScore(250); sfx.win(); setPowerMsg(`🎉 Level ${next}!`);
        resetForLife();
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, level, addScore, resetForLife]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') { st.current.keys.add('left'); e.preventDefault(); }
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') { st.current.keys.add('right'); e.preventDefault(); }
      if (e.key === ' ') {
        e.preventDefault();
        if (status === 'playing') launch();
        else setStatus((s) => (s === 'paused' || s === 'ready' ? 'playing' : s));
      }
      if (e.key.toLowerCase() === 'p') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') st.current.keys.delete('left');
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') st.current.keys.delete('right');
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [status, launch]);

  const movePaddle = (clientX: number) => {
    const cv = canvasRef.current; if (!cv) return;
    const rect = cv.getBoundingClientRect();
    st.current.paddle = Math.max(40, Math.min(W - 40, ((clientX - rect.left) / rect.width) * W));
    if (status !== 'playing') draw();
  };
  const start = () => { if (status === 'over') restart(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', `${lives} ${'❤️'.repeat(Math.max(0, lives))}`], ['Level', level]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[640px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full rounded-2xl shadow-inner" role="img" aria-label="Brick Breaker DX game board"
          data-testid="brick-breaker-dx-board" data-score={score} data-level={level}
          onMouseMove={(e) => movePaddle(e.clientX)}
          onTouchMove={(e) => movePaddle(e.touches[0].clientX)}
          onClick={() => { if (status === 'ready') start(); else if (status === 'playing') launch(); }} />
        {powerMsg && <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 font-black text-amber-300">{powerMsg}</div>}
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div>
              <p className="text-2xl font-black">{status === 'over' ? `Game over — ${score} points` : status === 'paused' ? 'Paused' : 'Brick Breaker DX'}</p>
              <p className="mt-1 text-sm opacity-85">Catch falling power-ups: ↔️ wide · ⚪⚪ multi-ball · 🔫 lasers · 🐌 slow · ❤️ life</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Mouse, touch or ◀ ▶ move the paddle; click/Space launches the ball. Numbered bricks take extra hits, ✕ steel never breaks. Clear every breakable brick to advance — layouts change each level.</p>
    </div>
  );
}
