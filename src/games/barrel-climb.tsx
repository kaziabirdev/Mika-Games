import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Barrel Climb: run, jump and climb slanted girders while an ape hurls rolling
// barrels down at you. Reach the flag at the top to clear each level.
const W = 720, H = 600;
interface Girder { x1: number; x2: number; y1: number; y2: number }
const GIRDERS: Girder[] = [ // top → bottom, slopes alternate so barrels zigzag down
  { x1: 48, x2: 672, y1: 96, y2: 112 }, { x1: 48, x2: 672, y1: 192, y2: 176 },
  { x1: 48, x2: 672, y1: 272, y2: 288 }, { x1: 48, x2: 672, y1: 368, y2: 352 },
  { x1: 48, x2: 672, y1: 448, y2: 464 }, { x1: 16, x2: 704, y1: 552, y2: 536 },
];
const surfY = (g: number, x: number) => { const p = GIRDERS[g]; return p.y1 + (p.y2 - p.y1) * ((x - p.x1) / (p.x2 - p.x1)); };
const downhill = (g: number) => (GIRDERS[g].y2 > GIRDERS[g].y1 ? 1 : -1);
interface Ladder { x: number; upper: number; lower: number }
const LADDERS: Ladder[] = [
  { x: 600, upper: 0, lower: 1 }, { x: 120, upper: 1, lower: 2 }, { x: 360, upper: 1, lower: 2 },
  { x: 600, upper: 2, lower: 3 }, { x: 120, upper: 3, lower: 4 }, { x: 360, upper: 3, lower: 4 },
  { x: 600, upper: 4, lower: 5 },
];
interface Barrel { x: number; y: number; g: number; dir: number; vy: number; mode: 'roll' | 'fall' | 'ladder'; rot: number; scored: boolean; targetY: number; lower: number }
type Status = 'ready' | 'playing' | 'paused' | 'over';

export default function BarrelClimb() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef<Set<string>>(new Set());
  const st = useRef({
    hx: 70, hy: surfY(5, 70), hvy: 0, g: 5, air: false, climbing: null as Ladder | null,
    face: 1, runT: 0, barrels: [] as Barrel[], spawnT: 1.2, apeT: 0,
    score: 0, lives: 3, level: 1, invuln: 0, banner: '', bannerT: 0,
  });
  const [status, setStatus] = useState<Status>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1 });
  const [msg, setMsg] = useState('Climb to the flag at the top — jump barrels for 100 points!');
  const { best, submit } = useHighScore('barrel-climb');
  const statusRef = useRef(status); statusRef.current = status;

  const placeHero = useCallback(() => {
    const s = st.current;
    s.hx = 70; s.g = 5; s.hy = surfY(5, 70); s.hvy = 0; s.air = false; s.climbing = null; s.face = 1;
  }, []);
  const reset = useCallback(() => {
    const s = st.current;
    s.barrels = []; s.spawnT = 1.2; s.score = 0; s.lives = 3; s.level = 1; s.invuln = 0; s.banner = '';
    placeHero(); setHud({ score: 0, lives: 3, level: 1 });
    setMsg('Climb to the flag at the top — jump barrels for 100 points!');
  }, [placeHero]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#171233'); bg.addColorStop(1, '#2b1a4d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    for (let i = 0; i < 46; i++) ctx.fillRect((i * 173) % W, (i * 97) % H, 2, 2);
    // ladders
    for (const lad of LADDERS) {
      const yT = surfY(lad.upper, lad.x), yB = surfY(lad.lower, lad.x);
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(lad.x - 11, yT); ctx.lineTo(lad.x - 11, yB); ctx.moveTo(lad.x + 11, yT); ctx.lineTo(lad.x + 11, yB); ctx.stroke();
      ctx.lineWidth = 3;
      for (let y = yT + 12; y < yB; y += 16) { ctx.beginPath(); ctx.moveTo(lad.x - 11, y); ctx.lineTo(lad.x + 11, y); ctx.stroke(); }
    }
    // girders
    GIRDERS.forEach((p, gi) => {
      ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 13; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x1, p.y1 + 6); ctx.lineTo(p.x2, p.y2 + 6); ctx.stroke();
      ctx.strokeStyle = '#f87171'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(p.x1, p.y1 + 1); ctx.lineTo(p.x2, p.y2 + 1); ctx.stroke();
      ctx.fillStyle = '#fecaca';
      for (let x = p.x1 + 18; x < p.x2; x += 42) { ctx.beginPath(); ctx.arc(x, surfY(gi, x) + 6, 2.4, 0, 7); ctx.fill(); }
    });
    // ape (top-left) with throwing arm
    const apeY = surfY(0, 82);
    const throwPose = s.apeT > 0;
    ctx.save(); ctx.translate(82, apeY);
    ctx.fillStyle = '#78350f';
    ctx.beginPath(); ctx.ellipse(0, -26, 24, 28, 0, 0, 7); ctx.fill(); // body
    ctx.beginPath(); ctx.arc(4, -62, 17, 0, 7); ctx.fill(); // head
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.ellipse(10, -56, 11, 9, 0, 0, 7); ctx.fill(); // muzzle
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.arc(2, -66, 2.6, 0, 7); ctx.arc(13, -66, 2.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(16, -42); ctx.lineTo(throwPose ? 44 : 34, throwPose ? -66 : -18); ctx.stroke(); // throwing arm
    ctx.beginPath(); ctx.moveTo(-16, -42); ctx.lineTo(-34, -14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-10, -4); ctx.lineTo(-18, 0); ctx.moveTo(12, -4); ctx.lineTo(22, 0); ctx.stroke();
    ctx.fillStyle = '#f59e0b'; ctx.font = '900 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('🦍', 0, -88);
    ctx.restore();
    // flag + princess (top-right)
    const flagY = surfY(0, 648);
    ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(648, flagY); ctx.lineTo(648, flagY - 64); ctx.stroke();
    ctx.fillStyle = '#ec4899';
    ctx.beginPath(); ctx.moveTo(648, flagY - 64); ctx.lineTo(648 + 34 + Math.sin(s.runT * 6) * 3, flagY - 54); ctx.lineTo(648, flagY - 44); ctx.closePath(); ctx.fill();
    ctx.font = '30px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('👸', 618, flagY - 2);
    // barrels
    for (const b of s.barrels) {
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot);
      ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill();
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-13, -5); ctx.lineTo(13, -5); ctx.moveTo(-13, 5); ctx.lineTo(13, 5); ctx.stroke();
      ctx.restore();
    }
    // hero (blink while invulnerable)
    if (!(s.invuln > 0 && Math.floor(s.runT * 10) % 2 === 0)) {
      ctx.save(); ctx.translate(s.hx, s.hy); ctx.scale(s.face, 1);
      const legSwing = s.climbing ? Math.sin(s.runT * 10) * 5 : s.air ? 6 : Math.sin(s.runT * 14) * 7;
      ctx.strokeStyle = '#1d4ed8'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(legSwing, 0); ctx.moveTo(0, -14); ctx.lineTo(-legSwing, 0); ctx.stroke(); // legs
      ctx.fillStyle = '#dc2626'; ctx.fillRect(-8, -30, 16, 17); // shirt
      ctx.fillStyle = '#2563eb'; ctx.fillRect(-8, -19, 16, 7); // overalls
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 6;
      const armY = s.climbing ? -38 : -20 + legSwing * 0.6;
      ctx.beginPath(); ctx.moveTo(4, -27); ctx.lineTo(13, armY); ctx.moveTo(-4, -27); ctx.lineTo(-13, s.climbing ? -34 : -20 - legSwing * 0.6); ctx.stroke();
      ctx.fillStyle = '#fcd9b8'; ctx.beginPath(); ctx.arc(1, -37, 8.5, 0, 7); ctx.fill(); // head
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(1, -40, 9, Math.PI, 0); ctx.fill(); ctx.fillRect(1, -42, 12, 3.4); // cap
      ctx.fillStyle = '#111827'; ctx.beginPath(); ctx.arc(5, -37, 1.7, 0, 7); ctx.fill();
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
    setHud((h) => (h.score === s.score && h.lives === s.lives && h.level === s.level ? h : { score: s.score, lives: s.lives, level: s.level }));
  };

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.runT += dt; s.apeT = Math.max(0, s.apeT - dt);
    s.invuln = Math.max(0, s.invuln - dt); s.bannerT = Math.max(0, s.bannerT - dt);
    const k = keys.current;
    const left = k.has('left'), right = k.has('right'), up = k.has('up'), down = k.has('down');

    // --- hero ---
    if (s.climbing) {
      const lad = s.climbing;
      const yT = surfY(lad.upper, lad.x), yB = surfY(lad.lower, lad.x);
      if (up) s.hy -= 155 * dt;
      if (down) s.hy += 155 * dt;
      if (s.hy <= yT) { s.hy = yT; s.g = lad.upper; s.climbing = null; }
      else if (s.hy >= yB) { s.hy = yB; s.g = lad.lower; s.climbing = null; }
    } else if (s.air) {
      const prevY = s.hy;
      s.hvy += 1150 * dt; s.hy += s.hvy * dt;
      if (left) { s.hx -= 185 * dt; s.face = -1; }
      if (right) { s.hx += 185 * dt; s.face = 1; }
      s.hx = Math.max(20, Math.min(W - 20, s.hx));
      if (s.hvy > 0) {
        for (let gi = 0; gi < GIRDERS.length; gi++) {
          const p = GIRDERS[gi];
          if (s.hx < p.x1 - 4 || s.hx > p.x2 + 4) continue;
          const sy = surfY(gi, Math.max(p.x1, Math.min(p.x2, s.hx)));
          if (prevY <= sy + 2 && s.hy >= sy) { s.hy = sy; s.g = gi; s.air = false; s.hvy = 0; break; }
        }
        if (s.hy > H - 8) { s.hy = surfY(5, s.hx); s.g = 5; s.air = false; s.hvy = 0; }
      }
    } else {
      // grab a ladder?
      const lad = LADDERS.find((l) => Math.abs(l.x - s.hx) < 15 && ((up && l.lower === s.g) || (down && l.upper === s.g)));
      if (lad) { s.climbing = lad; s.hx = lad.x; s.hy += up ? -4 : 4; }
      else {
        if (left) { s.hx -= 195 * dt; s.face = -1; }
        if (right) { s.hx += 195 * dt; s.face = 1; }
        const p = GIRDERS[s.g];
        if (s.hx < p.x1 - 6 || s.hx > p.x2 + 6) { s.air = true; s.hvy = 30; } // walked off the edge
        else s.hy = surfY(s.g, s.hx);
        s.hx = Math.max(20, Math.min(W - 20, s.hx));
      }
    }

    // --- barrels ---
    const speed = Math.min(215, 92 + s.level * 15);
    s.spawnT -= dt;
    if (s.spawnT <= 0) {
      s.spawnT = Math.max(1.05, 2.7 - s.level * 0.28) * (0.85 + Math.random() * 0.4);
      s.apeT = 0.45;
      s.barrels.push({ x: 122, y: surfY(0, 122) - 13, g: 0, dir: 1, vy: 0, mode: 'roll', rot: 0, scored: false, targetY: 0, lower: 0 });
    }
    for (const b of s.barrels) {
      if (b.mode === 'roll') {
        const prevX = b.x;
        b.x += b.dir * speed * dt; b.rot += (b.dir * speed * dt) / 13;
        const p = GIRDERS[b.g];
        if (b.x < p.x1 - 8 || b.x > p.x2 + 8) { b.mode = 'fall'; b.vy = 0; }
        else {
          b.y = surfY(b.g, b.x) - 13;
          for (const lad of LADDERS) {
            if (lad.upper !== b.g) continue;
            const crossed = (prevX < lad.x && b.x >= lad.x) || (prevX > lad.x && b.x <= lad.x);
            if (crossed && Math.random() < 0.22 + s.level * 0.03) {
              b.mode = 'ladder'; b.x = lad.x; b.lower = lad.lower; b.targetY = surfY(lad.lower, lad.x) - 13;
              break;
            }
          }
        }
      } else if (b.mode === 'ladder') {
        b.y += 185 * dt; b.rot += dt * 3;
        if (b.y >= b.targetY) { b.y = b.targetY; b.g = b.lower; b.dir = downhill(b.g); b.mode = 'roll'; }
      } else { // fall to the girder below
        const prevY = b.y;
        b.vy += 1150 * dt; b.y += b.vy * dt; b.x += b.dir * speed * 0.55 * dt; b.rot += dt * 5;
        for (let gi = b.g + 1; gi < GIRDERS.length; gi++) {
          const p = GIRDERS[gi];
          if (b.x < p.x1 || b.x > p.x2) continue;
          const sy = surfY(gi, b.x) - 13;
          if (prevY <= sy && b.y >= sy) { b.y = sy; b.g = gi; b.dir = downhill(gi); b.mode = 'roll'; break; }
        }
      }
      // jump-over bonus
      if (!b.scored && s.air && Math.abs(b.x - s.hx) < 16 && s.hy < b.y - 6) {
        b.scored = true; s.score += 100; sfx.eat();
        setMsg(`Jumped a barrel! +100 (score ${s.score})`);
      }
    }
    s.barrels = s.barrels.filter((b) => b.y < H + 40 && b.x > 8 && b.x < W - 4);

    // --- collisions / goal ---
    const hitBarrel = s.invuln <= 0 && s.barrels.some((b) => Math.abs(b.x - s.hx) < 21 && b.y > s.hy - 40 && b.y < s.hy + 6);
    if (hitBarrel) {
      s.lives--; sfx.hit();
      if (s.lives <= 0) {
        setStatus('over'); submit(s.score); sfx.over();
        setMsg(`Game over on level ${s.level} with ${s.score} points.`);
      } else {
        s.banner = `💥 Ouch! ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left`; s.bannerT = 1.4;
        setMsg(`A barrel got you! ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`);
        s.barrels = []; s.spawnT = 1.4; s.invuln = 2; placeHero();
      }
    } else if (!s.air && !s.climbing && s.g === 0 && s.hx > 622) {
      const bonus = 500 + s.level * 100;
      s.score += bonus; s.level++;
      if (s.level % 3 === 1 && s.lives < 5) s.lives++;
      s.banner = `🎉 Level ${s.level}! +${bonus}`; s.bannerT = 1.8;
      setMsg(`You reached the flag! +${bonus} bonus. Level ${s.level}: barrels are faster and more frequent.`);
      s.barrels = []; s.spawnT = 1.6; s.invuln = 1.5; placeHero(); sfx.win();
    }
    syncHud(); draw();
  });

  const jump = useCallback(() => {
    const s = st.current;
    if (statusRef.current !== 'playing') return;
    if (s.climbing) { s.climbing = null; s.air = true; s.hvy = -400; sfx.click(); }
    else if (!s.air) { s.air = true; s.hvy = -445; sfx.click(); }
  }, []);
  const start = () => {
    if (status === 'over' || status === 'ready') reset();
    setStatus('playing'); sfx.click();
  };
  useKeys((e) => {
    const map: Record<string, string> = {
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    };
    if (map[e.code]) { e.preventDefault(); keys.current.add(map[e.code]); }
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { if (statusRef.current === 'playing') jump(); else start(); } }
    if (e.code === 'KeyP') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
    if (e.code === 'Enter' && statusRef.current !== 'playing') start();
  }, [status, jump]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      const map: Record<string, string> = {
        ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
        ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      };
      if (map[e.code]) keys.current.delete(map[e.code]);
    };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const hold = (dir: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(dir); },
    onPointerUp: () => keys.current.delete(dir),
    onPointerLeave: () => keys.current.delete(dir),
    onPointerCancel: () => keys.current.delete(dir),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const padBtn = 'grid h-14 w-14 touch-none select-none place-items-center rounded-2xl bg-violet-100 text-2xl font-black text-violet-800 shadow active:bg-violet-300 dark:bg-violet-900/60 dark:text-violet-100';

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '0'], ['Level', hud.level], ['Best', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')} aria-label="Pause (P)"><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Climb again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }} aria-label="Restart"><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="barrel-message" aria-live="polite">{msg}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="barrel-board"
          className="w-full touch-none select-none rounded-2xl shadow" aria-label="Barrel Climb game board" />
        {status !== 'playing' && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div className="px-4">
              <p className="text-3xl font-black">{status === 'over' ? `💥 ${hud.score} points` : status === 'paused' ? 'Paused' : '🦍 Barrel Climb'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, hud.score)} · reached level ${hud.level}` : 'Arrows/WASD to run & climb · Space to jump barrels'}</p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Climb again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] items-center justify-between gap-2" aria-label="Touch controls">
        <div className="flex gap-2">
          <button type="button" className={padBtn} aria-label="Move left" {...hold('left')}>◀</button>
          <button type="button" className={padBtn} aria-label="Move right" {...hold('right')}>▶</button>
        </div>
        <button type="button" className={`${padBtn} !w-20 !bg-pink-500 text-base text-white active:!bg-pink-600`} aria-label="Jump"
          onPointerDown={(e) => { e.preventDefault(); if (statusRef.current === 'playing') jump(); else start(); }}>JUMP</button>
        <div className="flex gap-2">
          <button type="button" className={padBtn} aria-label="Climb up" {...hold('up')}>▲</button>
          <button type="button" className={padBtn} aria-label="Climb down" {...hold('down')}>▼</button>
        </div>
      </div>
    </div>
  );
}
