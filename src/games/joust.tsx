import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Joust: ostrich-mounted knight duels above a lava pit — the higher lance
// wins. Beaten buzzard knights become eggs; collect them before they hatch
// stronger. From wave 2 the PTERODACTYL swoops: meet its beak with your
// lance from above for 1000, or lose a life. Arena wraps left-right.
const W = 760, H = 480, LAVA = H - 34;
interface Knight { x: number; y: number; vx: number; vy: number; dir: 1 | -1; kind: number; flapT: number; dead: boolean; spawnT: number }
interface Egg { x: number; y: number; vx: number; vy: number; t: number; kind: number }
const PLATFORMS = [
  { x: 60, y: 150, w: 150 }, { x: 550, y: 150, w: 150 }, { x: 300, y: 235, w: 160 },
  { x: 40, y: 330, w: 170 }, { x: 550, y: 330, w: 170 }, { x: 315, y: 395, w: 130 },
];
const KIND = [
  { name: 'Bounder', color: '#ef4444', speed: 95, flap: 0.55, score: 500 },
  { name: 'Hunter', color: '#cbd5e1', speed: 125, flap: 0.42, score: 750 },
  { name: 'Shadow Lord', color: '#2563eb', speed: 155, flap: 0.32, score: 1500 },
];
const wrapX = (x: number) => ((x % W) + W) % W;

export default function Joust() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    px: W / 2, py: 300, pvx: 0, pvy: 0, pdir: 1 as 1 | -1, flapAnim: 0, invuln: 0, deadT: 0,
    knights: [] as Knight[], eggs: [] as Egg[], score: 0, lives: 3, wave: 1, toSpawn: 0, spawnT: 0,
    keys: new Set<string>(), touch: { left: false, right: false, flap: false }, time: 0, msg: '', msgT: 0, kills: 0, ptero: null as null | {x:number;y:number;vx:number}, pteroT: 14, pteroKills: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1, left: 0 });
  const [msg, setMsg] = useState('Flap with Space/tap, steer ◀ ▶. Higher lance wins — collect eggs before they hatch!');
  const { best, submit } = useHighScore('joust');
  const statusRef = useRef(status); statusRef.current = status;

  const startWave = useCallback((wave: number) => {
    const s = st.current;
    s.wave = wave;
    s.toSpawn = 3 + wave * 2;
    s.spawnT = 0.5;
    s.msg = `Wave ${wave} — ${s.toSpawn} knights!`; s.msgT = 2.2;
  }, []);

  const reset = useCallback(() => {
    const s = st.current;
    s.px = W / 2; s.py = 300; s.pvx = 0; s.pvy = 0; s.invuln = 1.5; s.deadT = 0;
    s.knights = []; s.eggs = []; s.score = 0; s.lives = 3; s.kills = 0; s.time = 0; s.ptero = null; s.pteroT = 14; s.pteroKills = 0;
    startWave(1);
    setHud({ score: 0, lives: 3, wave: 1, left: s.toSpawn });
    setMsg('Flap with Space/tap, steer ◀ ▶. Higher lance wins — collect eggs before they hatch!');
  }, [startWave]);

  const flap = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'ready') { reset(); setStatus('playing'); }
    if (statusRef.current !== 'playing' || s.deadT > 0) return;
    s.pvy = Math.max(s.pvy - 265, -310);
    s.flapAnim = 0.22;
    beep(520, 0.05, 'triangle', 0.03);
  }, [reset]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (e.key === ' ' && !e.repeat) flap();
      st.current.keys.add(e.key);
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [flap]);

  const drawBird = (ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, color: string, flapAnim: number, lance: string) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    // body
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(0, 4, 17, 10, 0, 0, 7); ctx.fill();
    // wing
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    const wy = flapAnim > 0 ? -12 : 2;
    ctx.beginPath(); ctx.ellipse(-3, wy, 13, 5.5, flapAnim > 0 ? -0.7 : 0.35, 0, 7); ctx.fill();
    // neck + head + beak
    ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(20, -13); ctx.stroke();
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(21, -14, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.moveTo(26, -15); ctx.lineTo(38, -12); ctx.lineTo(26, -10); ctx.fill();
    // legs
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-4, 12); ctx.lineTo(-6, 20); ctx.moveTo(5, 12); ctx.lineTo(7, 20); ctx.stroke();
    // knight + lance
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(-4, -22, 9, 15);
    ctx.beginPath(); ctx.arc(0, -25, 6, 0, 7); ctx.fill();
    ctx.fillStyle = lance; ctx.fillRect(-2, -33, 4, 7);
    ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(2, -16); ctx.lineTo(34, -19); ctx.stroke();
    ctx.restore();
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1e1b4b'); sky.addColorStop(0.7, '#4c1d95'); sky.addColorStop(1, '#7c2d12');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 60; i++) ctx.fillRect((i * 137) % W, (i * 89) % 320, 2, 2);
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(W - 80, 56, 26, 0, 7); ctx.fill();
    ctx.fillStyle = '#312e81'; ctx.beginPath(); ctx.arc(W - 94, 48, 22, 0, 7); ctx.fill();
    // platforms
    for (const p of PLATFORMS) {
      ctx.fillStyle = '#57534e'; ctx.fillRect(p.x, p.y, p.w, 12);
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(p.x, p.y, p.w, 4);
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      for (let x = p.x + 14; x < p.x + p.w; x += 28) ctx.fillRect(x, p.y + 6, 12, 3);
    }
    // lava
    const lavaGrad = ctx.createLinearGradient(0, LAVA, 0, H);
    lavaGrad.addColorStop(0, '#f97316'); lavaGrad.addColorStop(1, '#dc2626');
    ctx.fillStyle = lavaGrad; ctx.fillRect(0, LAVA, W, H - LAVA);
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 16; i++) {
      const bx = (i * 61 + Math.sin(s.time * 2 + i) * 8 + W) % W;
      ctx.beginPath(); ctx.arc(bx, LAVA + 8 + (i % 3) * 7, 4 + Math.sin(s.time * 3 + i * 2) * 1.6, 0, 7); ctx.fill();
    }
    // eggs
    for (const e of s.eggs) {
      ctx.fillStyle = '#fef3c7'; ctx.strokeStyle = KIND[e.kind].color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(e.x, e.y, 8, 10.5, 0, 0, 7); ctx.fill(); ctx.stroke();
      if (e.t > 5.5) { ctx.strokeStyle = '#78716c'; ctx.beginPath(); ctx.moveTo(e.x - 5, e.y - 3); ctx.lineTo(e.x, e.y + 2); ctx.lineTo(e.x + 5, e.y - 4); ctx.stroke(); }
    }
    // knights
    for (const k of s.knights) {
      if (k.spawnT > 0 && Math.floor(s.time * 8) % 2 === 0) continue;
      drawBird(ctx, k.x, k.y, k.dir, KIND[k.kind].color, k.flapT > 0.12 ? 0.2 : 0, KIND[k.kind].color);
    }
    if (s.ptero) { const p=s.ptero; ctx.save(); ctx.translate(p.x,p.y); ctx.scale(p.vx>=0?1:-1,1);
      ctx.fillStyle='#65a30d'; ctx.beginPath(); ctx.ellipse(0,0,26,9,0,0,7); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-6,0); ctx.lineTo(-34,-26-Math.sin(s.time*14)*8); ctx.lineTo(8,-4); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-6,0); ctx.lineTo(-34,24+Math.sin(s.time*14)*8); ctx.lineTo(8,4); ctx.fill();
      ctx.fillStyle='#facc15'; ctx.beginPath(); ctx.moveTo(24,-3); ctx.lineTo(58,0); ctx.lineTo(24,3); ctx.fill();
      ctx.restore(); }
    // player
    if (s.deadT <= 0 && !(s.invuln > 0 && Math.floor(s.time * 10) % 2 === 0)) {
      drawBird(ctx, s.px, s.py, s.pdir, '#facc15', s.flapAnim, '#ec4899');
    }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(W / 2 - 190, 64, 380, 44);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 24px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.msg, W / 2, 94);
    }
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 30px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('⚔️ Joust', W / 2, H / 2 - 16);
      ctx.font = '17px system-ui';
      ctx.fillText('Press Space / tap Flap — the higher lance wins!', W / 2, H / 2 + 20);
    }
  }, []);

  useEffect(() => { draw(); }, [draw, status]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    s.time += dt;
    if (s.msgT > 0) s.msgT -= dt;
    if (s.flapAnim > 0) s.flapAnim -= dt;
    if (s.invuln > 0) s.invuln -= dt;

    // spawn knights
    if (s.toSpawn > 0) {
      s.spawnT -= dt;
      if (s.spawnT <= 0 && s.knights.length < 4) {
        const kind = s.wave >= 3 && Math.random() < 0.25 ? 2 : s.wave >= 2 && Math.random() < 0.45 ? 1 : 0;
        const spots = [{ x: 120, y: 120 }, { x: 640, y: 120 }, { x: 380, y: 200 }];
        const spot = spots[Math.floor(Math.random() * spots.length)];
        s.knights.push({ x: spot.x, y: spot.y, vx: (Math.random() < 0.5 ? -1 : 1) * KIND[kind].speed * 0.6, vy: 0, dir: 1, kind, flapT: Math.random() * 0.4, dead: false, spawnT: 1 });
        s.toSpawn--; s.spawnT = 1.6;
      }
    }

    const onPlatform = (x: number, y: number, vy: number) => {
      if (vy < 0) return null;
      for (const p of PLATFORMS) if (x > p.x - 6 && x < p.x + p.w + 6 && y + 20 >= p.y && y + 20 <= p.y + 16) return p;
      return null;
    };

    // player physics
    if (s.deadT > 0) {
      s.deadT -= dt;
      if (s.deadT <= 0) {
        if (s.lives <= 0) { setStatus('over'); submit(s.score); sfx.over(); setMsg(`Game over — score ${s.score}. Wave ${s.wave} reached.`); }
        else { s.px = W / 2; s.py = 280; s.pvx = 0; s.pvy = 0; s.invuln = 2.5; }
      }
    } else {
      const left = s.keys.has('ArrowLeft') || s.keys.has('a') || s.touch.left;
      const right = s.keys.has('ArrowRight') || s.keys.has('d') || s.touch.right;
      if (left) { s.pvx -= 620 * dt; s.pdir = -1; }
      if (right) { s.pvx += 620 * dt; s.pdir = 1; }
      s.pvx *= Math.pow(0.32, dt); // air drag
      s.pvx = Math.max(-265, Math.min(265, s.pvx));
      s.pvy = Math.min(430, s.pvy + 780 * dt);
      s.px = wrapX(s.px + s.pvx * dt);
      s.py += s.pvy * dt;
      if (s.py < 34) { s.py = 34; s.pvy = Math.max(0, s.pvy); }
      const plat = onPlatform(s.px, s.py, s.pvy);
      if (plat) {
        s.py = plat.y - 20;
        if (Math.abs(s.pvx) < 26) s.pvy = 0; else s.pvy = Math.min(0, s.pvy); // run along platform
        if (!left && !right) s.pvx *= Math.pow(0.02, dt);
      }
      if (s.py > LAVA - 14) {
        s.lives--; s.deadT = 1.1; sfx.hit();
        s.msg = '🔥 Into the lava!'; s.msgT = 1.6;
      }
    }

    // knights AI + physics
    for (const k of s.knights) {
      if (k.spawnT > 0) k.spawnT -= dt;
      k.flapT -= dt;
      const targetY = s.deadT > 0 ? 170 : s.py - 26; // aim above player
      if (k.flapT <= 0) {
        k.flapT = KIND[k.kind].flap * (0.75 + Math.random() * 0.5);
        if (k.y > targetY) k.vy = Math.max(k.vy - 300, -320);
      }
      // steer toward player horizontally (wrap-aware)
      let dx = s.px - k.x; if (dx > W / 2) dx -= W; if (dx < -W / 2) dx += W;
      k.vx += Math.sign(dx) * 260 * dt;
      const maxV = KIND[k.kind].speed + s.wave * 6;
      k.vx = Math.max(-maxV, Math.min(maxV, k.vx));
      k.dir = k.vx >= 0 ? 1 : -1;
      k.vy = Math.min(420, k.vy + 780 * dt);
      k.x = wrapX(k.x + k.vx * dt);
      k.y += k.vy * dt;
      if (k.y < 34) { k.y = 34; k.vy = Math.max(0, k.vy); }
      const plat = onPlatform(k.x, k.y, k.vy);
      if (plat) { k.y = plat.y - 20; k.vy = -190; k.flapT = KIND[k.kind].flap; } // bounce back into flight
      if (k.y > LAVA - 12) { k.dead = true; s.score += 250; s.msg = 'Knight in the lava +250'; s.msgT = 1.4; }
    }
    s.knights = s.knights.filter((k) => !k.dead);

    // eggs physics
    for (const e of s.eggs) {
      e.t += dt;
      e.vy = Math.min(460, e.vy + 820 * dt);
      e.x = wrapX(e.x + e.vx * dt);
      e.y += e.vy * dt;
      const plat = onPlatform(e.x, e.y - 10, e.vy);
      if (plat && e.vy > 0) { e.y = plat.y - 10; e.vy = -e.vy * 0.42; e.vx *= 0.72; if (Math.abs(e.vy) < 40) e.vy = 0; }
      if (e.y > LAVA - 8) { e.t = 999; s.msg = 'Egg lost in lava'; s.msgT = 1.2; }
      // collect
      if (s.deadT <= 0 && Math.abs(e.x - s.px) < 30 && Math.abs(e.y - s.py) < 34) {
        e.t = 999;
        const pts = 250 + e.kind * 250;
        s.score += pts; sfx.score();
        s.msg = `🥚 Egg collected +${pts}`; s.msgT = 1.3;
      }
      // hatch
      if (e.t > 7 && e.t < 900) {
        e.t = 999;
        s.knights.push({ x: e.x, y: Math.max(60, e.y - 26), vx: 60, vy: -160, dir: 1, kind: Math.min(2, e.kind + 1), flapT: 0.3, dead: false, spawnT: 0.6 });
        s.msg = '🐣 An egg hatched — stronger knight!'; s.msgT = 1.6;
        beep(880, 0.12, 'square', 0.04);
      }
    }
    s.eggs = s.eggs.filter((e) => e.t < 900);

    // joust collisions
    if (s.deadT <= 0) {
      for (const k of s.knights) {
        if (k.spawnT > 0) continue;
        let dx = Math.abs(k.x - s.px); if (dx > W / 2) dx = W - dx;
        if (dx < 34 && Math.abs(k.y - s.py) < 30) {
          if (s.py < k.y - 7) {
            // player higher — knight becomes egg
            k.dead = true; s.kills++;
            s.score += KIND[k.kind].score; sfx.score();
            s.eggs.push({ x: k.x, y: k.y, vx: k.vx * 0.7, vy: -120, t: 0, kind: k.kind });
            s.pvy = Math.min(s.pvy, -120);
            s.msg = `⚔️ ${KIND[k.kind].name} unhorsed +${KIND[k.kind].score}!`; s.msgT = 1.6;
          } else if (k.y < s.py - 7) {
            if (s.invuln <= 0) {
              s.lives--; s.deadT = 1.2; sfx.hit();
              s.msg = '💥 Unhorsed by a higher lance!'; s.msgT = 1.8;
            } else { s.pvy = 180; k.vy = -200; }
          } else {
            // equal height — bounce apart
            s.pvx = (s.px < k.x ? -1 : 1) * 190; k.vx = -s.pvx;
            beep(240, 0.08, 'square', 0.04);
          }
        }
      }
      s.knights = s.knights.filter((k) => !k.dead);
    }

    // pterodactyl from wave 2
    if (s.wave >= 2 && !s.ptero) { s.pteroT -= dt;
      if (s.pteroT <= 0) { const fromLeft = Math.random()<0.5;
        s.ptero = { x: fromLeft?-40:W+40, y: 90+Math.random()*180, vx: (fromLeft?1:-1)*(190+s.wave*12) };
        s.msg='🦖 PTERODACTYL! Lance its beak from above!'; s.msgT=2; beep(140,0.3,'sawtooth',0.05); } }
    if (s.ptero) { const p=s.ptero; p.x += p.vx*dt; p.y += Math.sign(s.py-p.y)*55*dt;
      if (p.x < -90 || p.x > W+90) { s.ptero=null; s.pteroT=16; }
      else if (s.deadT<=0 && Math.abs(p.x-s.px)<42 && Math.abs(p.y-s.py)<30) {
        if (s.py < p.y-6) { s.score+=1000; s.pteroKills++; s.ptero=null; s.pteroT=18; sfx.win();
          s.msg='🦖 Pterodactyl slain +1000!'; s.msgT=2; }
        else if (s.invuln<=0) { s.lives--; s.deadT=1.2; s.ptero=null; s.pteroT=16; sfx.hit();
          s.msg='🦖 The pterodactyl got you!'; s.msgT=2; }
      } }
    // wave clear
    if (s.toSpawn === 0 && s.knights.length === 0 && s.eggs.length === 0 && s.deadT <= 0) {
      const bonus = 500 + s.wave * 250;
      s.score += bonus;
      startWave(s.wave + 1);
      s.msg = `Wave cleared! Bonus +${bonus}`; s.msgT = 2.4;
      sfx.win();
    }

    setHud({ score: s.score, lives: Math.max(0, s.lives), wave: s.wave, left: s.toSpawn + s.knights.length });
    draw();
  }, [draw, startWave, submit]);

  useRaf(status === 'playing', step);

  const hold = (key: 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.touch[key] = true; },
    onPointerUp: () => { st.current.touch[key] = false; },
    onPointerLeave: () => { st.current.touch[key] = false; },
    onPointerCancel: () => { st.current.touch[key] = false; },
  });

  return (
    <div data-testid="joust-board" data-kills={st.current.kills} data-ptero={st.current.pteroKills} data-score={hud.score} data-lives={hud.lives} data-wave={hud.wave} data-left={hud.left} data-status={status}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '—'], ['Wave', hud.wave], ['Knights left', hud.left]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : msg}</p>
      <canvas ref={canvasRef} width={W} height={H} onPointerDown={(e) => { e.preventDefault(); flap(); }}
        className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Joust game canvas" />
      <div className="mt-3 flex items-center justify-center gap-3">
        <button type="button" aria-label="Steer left" className="btn-secondary !px-6 !py-3 text-lg" {...hold('left')}>◀</button>
        <button type="button" aria-label="Flap" className="btn-primary !px-8 !py-3 text-lg"
          onPointerDown={(e) => { e.preventDefault(); flap(); }}>🪽 Flap</button>
        <button type="button" aria-label="Steer right" className="btn-secondary !px-6 !py-3 text-lg" {...hold('right')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">Stay above enemy lances. Bounders 500 · Hunters 750 · Shadow Lords 1500 · Pterodactyl 1000 (lance from above!). Eggs hatch in 7s!</p>
    </div>
  );
}
