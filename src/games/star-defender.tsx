import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Star Defender: a Galaga-style formation shooter. Enemies swoop and dive at
// your ship; diving kills pay double, and bonus stars grant double-shot.
const W = 720, H = 600, PLAYER_Y = 538;
type EnemyState = 'enter' | 'form' | 'dive' | 'return';
interface Enemy {
  col: number; row: number; x: number; y: number; hp: number; state: EnemyState;
  delay: number; p: number; sx: number; sy: number; tx: number; flash: number;
}
interface Bullet { x: number; y: number; vx: number; vy: number }
interface Particle { x: number; y: number; vx: number; vy: number; t: number; color: string }
const ROW_INFO = [
  { name: 'boss', points: 150, hp: 2, color: '#e879f9', dark: '#a21caf' },
  { name: 'butterfly', points: 100, hp: 1, color: '#f87171', dark: '#b91c1c' },
  { name: 'bee', points: 50, hp: 1, color: '#facc15', dark: '#a16207' },
  { name: 'bee', points: 50, hp: 1, color: '#38bdf8', dark: '#0369a1' },
];
type Status = 'ready' | 'playing' | 'paused' | 'over';

export default function StarDefender() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef<Set<string>>(new Set());
  const pointer = useRef<{ x: number | null; firing: boolean }>({ x: null, firing: false });
  const st = useRef({
    px: W / 2, t: 0, enemies: [] as Enemy[], bullets: [] as Bullet[], ebullets: [] as Bullet[],
    particles: [] as Particle[], star: null as null | { x: number; y: number },
    score: 0, lives: 3, wave: 1, fireT: 0, diveT: 2.4, shootT: 1.4, invuln: 0,
    doubleT: 0, banner: '', bannerT: 0, wavePause: 0,
  });
  const [status, setStatus] = useState<Status>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1, left: 32 });
  const [msg, setMsg] = useState('Defend the stars! Diving enemies are worth double points.');
  const { best, submit } = useHighScore('star-defender');
  const statusRef = useRef(status); statusRef.current = status;

  const slotPos = useCallback((e: Enemy) => {
    const s = st.current;
    const ox = W / 2 + Math.sin(s.t * 0.65) * 38;
    const oy = 96 + Math.sin(s.t * 1.05) * 9;
    return { x: ox + (e.col - 3.5) * 66, y: oy + e.row * 48 };
  }, []);
  const spawnWave = useCallback(() => {
    const s = st.current;
    s.enemies = [];
    let i = 0;
    for (let row = 0; row < 4; row++) for (let col = 0; col < 8; col++) {
      const fromLeft = (row + col) % 2 === 0;
      s.enemies.push({
        col, row, x: fromLeft ? -50 : W + 50, y: 50 + row * 34,
        hp: ROW_INFO[row].hp, state: 'enter', delay: i * 0.055, p: 0,
        sx: fromLeft ? -50 : W + 50, sy: 50 + row * 34, tx: 0, flash: 0,
      });
      i++;
    }
    s.diveT = 2.6; s.shootT = 1.6; s.ebullets = [];
  }, []);
  const reset = useCallback(() => {
    const s = st.current;
    s.score = 0; s.lives = 3; s.wave = 1; s.px = W / 2; s.bullets = []; s.particles = [];
    s.star = null; s.invuln = 0; s.doubleT = 0; s.banner = ''; s.wavePause = 0;
    spawnWave();
    setHud({ score: 0, lives: 3, wave: 1, left: s.enemies.length });
    setMsg('Defend the stars! Diving enemies are worth double points.');
  }, [spawnWave]);

  const explode = (x: number, y: number, color: string, n = 16) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 190;
      st.current.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0.55 + Math.random() * 0.3, color });
    }
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#030712'); bg.addColorStop(0.6, '#111133'); bg.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const x = (i * 167) % W;
      const y = ((i * 211 + s.t * (26 + (i % 4) * 17)) % H + H) % H;
      ctx.fillStyle = i % 5 ? 'rgba(255,255,255,.75)' : '#a5b4fc';
      ctx.fillRect(x, y, i % 7 ? 2 : 3, i % 7 ? 2 : 3);
    }
    // bonus star
    if (s.star) {
      ctx.save(); ctx.translate(s.star.x, s.star.y); ctx.rotate(s.t * 3);
      ctx.fillStyle = '#fde047'; ctx.font = '34px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 0); ctx.restore();
    }
    // enemies
    for (const e of s.enemies) {
      const info = ROW_INFO[e.row];
      const flap = Math.sin(s.t * 9 + e.col) * 6;
      ctx.save(); ctx.translate(e.x, e.y);
      if (e.state === 'dive') ctx.rotate(Math.sin(e.p * Math.PI * 2) * 0.45);
      ctx.fillStyle = e.flash > 0 ? '#ffffff' : info.color;
      // wings
      ctx.beginPath();
      ctx.ellipse(-17, -3 - flap * 0.5, 13, 7, -0.55, 0, 7);
      ctx.ellipse(17, -3 - flap * 0.5, 13, 7, 0.55, 0, 7);
      ctx.fill();
      ctx.fillStyle = e.flash > 0 ? '#fff' : info.dark;
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 16, 0, 0, 7); ctx.fill(); // body
      ctx.fillStyle = e.flash > 0 ? '#fff' : info.color;
      ctx.beginPath(); ctx.arc(0, -13, 8, 0, 7); ctx.fill(); // head
      if (e.row === 0) { // boss horns / crown
        ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-8, -18); ctx.lineTo(-13, -27); ctx.moveTo(8, -18); ctx.lineTo(13, -27); ctx.stroke();
        if (e.hp === 2) { ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, -21, 3.4, 0, 7); ctx.fill(); }
      }
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.arc(-3.4, -13, 2, 0, 7); ctx.arc(3.4, -13, 2, 0, 7); ctx.fill();
      ctx.restore();
    }
    // bullets
    ctx.fillStyle = '#fef08a';
    for (const b of s.bullets) { ctx.beginPath(); ctx.roundRect(b.x - 2.4, b.y - 9, 4.8, 15, 2.4); ctx.fill(); }
    ctx.fillStyle = '#fb7185';
    for (const b of s.ebullets) { ctx.beginPath(); ctx.arc(b.x, b.y, 4.6, 0, 7); ctx.fill(); }
    // particles
    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.t * 2));
      ctx.fillStyle = p.color; ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
    // player ship (blink while invulnerable)
    if (!(s.invuln > 0 && Math.floor(s.t * 10) % 2 === 0)) {
      ctx.save(); ctx.translate(s.px, PLAYER_Y);
      const flame = 13 + Math.sin(s.t * 34) * 5;
      ctx.fillStyle = '#fb923c';
      ctx.beginPath(); ctx.moveTo(-6, 17); ctx.lineTo(0, 17 + flame); ctx.lineTo(6, 17); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(7, 6); ctx.lineTo(24, 17); ctx.lineTo(10, 17); ctx.lineTo(5, 11); ctx.lineTo(-5, 11); ctx.lineTo(-10, 17); ctx.lineTo(-24, 17); ctx.lineTo(-7, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e0f2fe'; ctx.beginPath(); ctx.ellipse(0, -6, 4.6, 9, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#dc2626'; ctx.fillRect(-24, 13, 7, 5); ctx.fillRect(17, 13, 7, 5);
      if (s.doubleT > 0) { ctx.fillStyle = '#fde047'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText('★×2', 0, -32); }
      ctx.restore();
    }
    if (s.banner && s.bannerT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, H / 2 - 46, W, 92);
      ctx.fillStyle = '#fff'; ctx.font = '900 40px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.banner, W / 2, H / 2 + 14);
    }
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);
  const syncHud = () => {
    const s = st.current;
    const next = { score: s.score, lives: s.lives, wave: s.wave, left: s.enemies.length };
    setHud((h) => (h.score === next.score && h.lives === next.lives && h.wave === next.wave && h.left === next.left ? h : next));
  };

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt; s.bannerT = Math.max(0, s.bannerT - dt);
    s.invuln = Math.max(0, s.invuln - dt); s.doubleT = Math.max(0, s.doubleT - dt);
    s.fireT -= dt;

    // player movement: keys or pointer-follow
    if (keys.current.has('left')) s.px -= 400 * dt;
    if (keys.current.has('right')) s.px += 400 * dt;
    if (pointer.current.x !== null) {
      const dx = pointer.current.x - s.px;
      s.px += Math.max(-620 * dt, Math.min(620 * dt, dx));
    }
    s.px = Math.max(28, Math.min(W - 28, s.px));

    // firing (hold Space or press/hold pointer)
    if ((keys.current.has('fire') || pointer.current.firing) && s.fireT <= 0) {
      s.fireT = 0.16;
      if (s.doubleT > 0) s.bullets.push({ x: s.px - 11, y: PLAYER_Y - 18, vx: 0, vy: -580 }, { x: s.px + 11, y: PLAYER_Y - 18, vx: 0, vy: -580 });
      else s.bullets.push({ x: s.px, y: PLAYER_Y - 24, vx: 0, vy: -580 });
      sfx.click();
    }
    s.bullets = s.bullets.filter((b) => { b.x += b.vx * dt; b.y += b.vy * dt; return b.y > -20; });
    s.ebullets = s.ebullets.filter((b) => { b.x += b.vx * dt; b.y += b.vy * dt; return b.y < H + 20 && b.x > -20 && b.x < W + 20; });
    s.particles = s.particles.filter((p) => { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; return p.t > 0; });
    if (s.star) {
      s.star.y += 118 * dt; s.star.x += Math.sin(s.t * 4) * 26 * dt;
      if (Math.abs(s.star.x - s.px) < 34 && Math.abs(s.star.y - PLAYER_Y) < 34) {
        s.score += 250; s.doubleT = 12; s.star = null; sfx.score();
        setMsg('★ Bonus star! +250 and double-shot for 12 seconds.');
      } else if (s.star.y > H + 24) s.star = null;
    }

    // enemies
    for (const e of s.enemies) {
      e.flash = Math.max(0, e.flash - dt);
      const slot = slotPos(e);
      if (e.state === 'enter') {
        if (e.delay > 0) { e.delay -= dt; continue; }
        e.p += dt / 1.5;
        const p = Math.min(1, e.p), ease = 1 - (1 - p) ** 3;
        e.x = e.sx + (slot.x - e.sx) * ease;
        e.y = e.sy + (slot.y - e.sy) * ease + Math.sin(p * Math.PI) * 66;
        if (p >= 1) { e.state = 'form'; e.p = 0; }
      } else if (e.state === 'form') { e.x = slot.x; e.y = slot.y; }
      else if (e.state === 'dive') {
        e.p += dt / Math.max(1.7, 2.7 - s.wave * 0.12);
        const p = e.p;
        e.x = e.sx + (e.tx - e.sx) * Math.min(1, p * 1.25) + Math.sin(p * Math.PI * 2) * 58 * (1 - p);
        e.y = e.sy + (H + 56 - e.sy) * p ** 1.12;
        if (p >= 1) { e.state = 'return'; e.x = slot.x; e.y = -44; e.p = 0; }
      } else { // return to formation from the top
        const dx = slot.x - e.x, dy = slot.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 12) { e.state = 'form'; e.x = slot.x; e.y = slot.y; }
        else { e.x += (dx / d) * 300 * dt; e.y += (dy / d) * 300 * dt; }
      }
    }
    // launch divers
    s.diveT -= dt;
    if (s.diveT <= 0 && s.enemies.length) {
      s.diveT = Math.max(0.85, 2.3 - s.wave * 0.2) * (0.75 + Math.random() * 0.6);
      const formed = s.enemies.filter((e) => e.state === 'form');
      const divers = s.enemies.filter((e) => e.state === 'dive').length;
      if (formed.length && divers < 2 + Math.min(3, s.wave)) {
        const e = formed[Math.floor(Math.random() * formed.length)];
        e.state = 'dive'; e.p = 0; e.sx = e.x; e.sy = e.y;
        e.tx = Math.max(40, Math.min(W - 40, s.px + (Math.random() - 0.5) * 130));
      }
    }
    // enemy fire
    s.shootT -= dt;
    if (s.shootT <= 0 && s.enemies.length) {
      s.shootT = Math.max(0.55, 1.5 - s.wave * 0.13) * (0.7 + Math.random() * 0.7);
      const shooters = s.enemies.filter((e) => e.state === 'form' || e.state === 'dive');
      if (shooters.length && s.ebullets.length < 4 + s.wave) {
        const e = shooters[Math.floor(Math.random() * shooters.length)];
        const dx = s.px - e.x, dy = PLAYER_Y - e.y, d = Math.hypot(dx, dy) || 1;
        const sp = 225 + s.wave * 17;
        s.ebullets.push({ x: e.x, y: e.y + 14, vx: (dx / d) * sp, vy: (dy / d) * sp });
      }
    }

    // player bullets vs enemies
    const dead = new Set<Enemy>();
    s.bullets = s.bullets.filter((b) => {
      const hit = s.enemies.find((e) => !dead.has(e) && Math.abs(e.x - b.x) < 21 && Math.abs(e.y - b.y) < 21);
      if (!hit) return true;
      hit.hp--; hit.flash = 0.12;
      if (hit.hp <= 0) {
        dead.add(hit);
        const pts = ROW_INFO[hit.row].points * (hit.state === 'dive' ? 2 : 1);
        s.score += pts; explode(hit.x, hit.y, ROW_INFO[hit.row].color);
        sfx.eat();
        if (!s.star && (hit.row === 0 ? Math.random() < 0.45 : Math.random() < 0.05)) s.star = { x: hit.x, y: hit.y };
        if (hit.state === 'dive') setMsg(`Diving ${ROW_INFO[hit.row].name} destroyed! +${pts} (double)`);
      } else sfx.hit();
      return false;
    });
    if (dead.size) s.enemies = s.enemies.filter((e) => !dead.has(e));

    // player hit?
    const playerHit = s.invuln <= 0 && (
      s.ebullets.some((b) => Math.abs(b.x - s.px) < 17 && Math.abs(b.y - PLAYER_Y) < 19) ||
      s.enemies.some((e) => e.state === 'dive' && Math.abs(e.x - s.px) < 30 && Math.abs(e.y - PLAYER_Y) < 32)
    );
    if (playerHit) {
      s.lives--; explode(s.px, PLAYER_Y, '#38bdf8', 26); sfx.hit();
      s.ebullets = [];
      if (s.lives <= 0) {
        setStatus('over'); submit(s.score); sfx.over();
        setMsg(`Your ship was destroyed on wave ${s.wave} with ${s.score} points.`);
      } else {
        s.banner = `💥 Ship lost! ${s.lives} left`; s.bannerT = 1.4;
        setMsg(`Ship destroyed! ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left — brief shield up.`);
        s.px = W / 2; s.invuln = 2.4; s.doubleT = 0;
      }
    } else if (!s.enemies.length) {
      if (s.wavePause <= 0) {
        const bonus = 300 + s.wave * 100;
        s.score += bonus; s.wave++;
        if (s.wave % 3 === 1 && s.lives < 5) s.lives++;
        s.banner = `🎉 Wave ${s.wave}! +${bonus}`; s.bannerT = 1.8; s.wavePause = 1.8;
        setMsg(`Wave cleared! +${bonus} bonus. Wave ${s.wave}: more divers, faster fire.`);
        sfx.win(); spawnWave();
        for (const e of s.enemies) e.delay += 1.5; // breathe before they stream in
      }
    }
    s.wavePause = Math.max(0, s.wavePause - dt);
    syncHud(); draw();
  });

  const start = useCallback(() => {
    if (statusRef.current === 'over' || statusRef.current === 'ready') reset();
    setStatus('playing'); sfx.click();
  }, [reset]);
  useKeys((e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); keys.current.add('left'); pointer.current.x = null; }
    if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); keys.current.add('right'); pointer.current.x = null; }
    if (e.code === 'Space') { e.preventDefault(); if (statusRef.current === 'playing') keys.current.add('fire'); else if (!e.repeat) start(); }
    if (e.code === 'KeyP') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
    if (e.code === 'Enter' && statusRef.current !== 'playing') start();
  }, [start]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.current.delete('left');
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.current.delete('right');
      if (e.code === 'Space') keys.current.delete('fire');
    };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const toGameX = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return ((e.clientX - rect.left) / rect.width) * W;
  };

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '0'], ['Wave', hud.wave], ['Enemies', hud.left], ['Best', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')} aria-label="Pause (P)"><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Defend again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }} aria-label="Restart"><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="star-message" aria-live="polite">{msg}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="star-board"
          className="w-full touch-none select-none rounded-2xl shadow" aria-label="Star Defender game board"
          onPointerMove={(e) => { pointer.current.x = toGameX(e); }}
          onPointerDown={(e) => {
            e.preventDefault();
            pointer.current.x = toGameX(e); pointer.current.firing = true;
            if (statusRef.current !== 'playing') start();
          }}
          onPointerUp={() => { pointer.current.firing = false; }}
          onPointerLeave={() => { pointer.current.firing = false; }}
          onPointerCancel={() => { pointer.current.firing = false; }} />
        {status !== 'playing' && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div className="px-4">
              <p className="text-3xl font-black">{status === 'over' ? `🚀 ${hud.score} points` : status === 'paused' ? 'Paused' : '🚀 Star Defender'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, hud.score)} · reached wave ${hud.wave}` : 'Move with mouse / touch / ←→ · hold to fire · catch ★ stars'}</p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Defend again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <p className="mx-auto mt-2 max-w-[720px] text-sm opacity-70">Bosses (top row) take 2 hits. Shooting an enemy mid-dive pays double. Catch a ★ for +250 and 12s of double-shot.</p>
    </div>
  );
}
