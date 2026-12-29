import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Balloon Fight: flap to stay airborne (Space/W/tap), drift with ◀ ▶.
// Land on an enemy's balloons to pop them; a balloon-less enemy floats
// down by parachute — touch him mid-fall to kick him away for bonus
// points, but if he lands he re-inflates and takes off again! An enemy
// landing on YOUR balloons pops one; lose both and you fall. Skim the
// water and the big fish will leap for you.
const W = 720, H = 460, WATER = 414;
const PLATS = [
  { x: 40, y: 330, w: 180 }, { x: 500, y: 330, w: 180 },
  { x: 255, y: 238, w: 210 }, { x: 70, y: 140, w: 150 }, { x: 500, y: 140, w: 150 },
];
interface Enemy {
  x: number; y: number; vx: number; vy: number; balloons: number;
  state: 'fly' | 'chute' | 'inflate' | 'gone'; timer: number; flapT: number; hue: string;
}
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over';
  px: number; py: number; pvx: number; pvy: number; face: number; balloons: number;
  enemies: Enemy[]; score: number; lives: number; wave: number; pops: number;
  invuln: number; fishT: number; fishY: number; fishX: number; msg: string;
  keys: Set<string>; touch: number;
}
function spawnWave(wave: number): Enemy[] {
  const hues = ['#f472b6', '#fb923c', '#a78bfa', '#34d399', '#facc15', '#60a5fa'];
  return Array.from({ length: Math.min(3 + wave, 7) }, (_, i) => ({
    x: 90 + i * 95, y: 70 + (i % 3) * 46, vx: (i % 2 ? -1 : 1) * (46 + wave * 6),
    vy: 0, balloons: wave >= 2 && i % 2 === 0 ? 2 : 1,
    state: 'fly' as const, timer: 0, flapT: Math.random() * 0.8, hue: hues[i % hues.length],
  }));
}
const fresh = (): S => ({
  phase: 'ready', px: 360, py: 300, pvx: 0, pvy: 0, face: 1, balloons: 2,
  enemies: spawnWave(1), score: 0, lives: 3, wave: 1, pops: 0,
  invuln: 0, fishT: 3, fishY: 0, fishX: 360, msg: '🎈 Flap with Space/W or tap! Land on enemy balloons to pop them, then kick the parachuter!',
  keys: new Set(), touch: 0,
});

export default function BalloonFight() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('balloon-fight'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const flap = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase !== 'play' || cur.balloons <= 0) return;
    cur.pvy = -272; sfx.click();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'w' || e.key === 'ArrowUp') flap();
      if (e.key.toLowerCase() === 'p') togglePause();
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line
  const togglePause = () => {
    const cur = ref.current;
    if (cur.phase === 'play') cur.phase = 'paused';
    else if (cur.phase === 'paused') cur.phase = 'play';
    sync();
  };
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.over();
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score);
      cur.msg = `💦 ${why} Game over — score ${cur.score}, wave ${cur.wave}, ${cur.pops} balloons popped.`;
    } else {
      cur.px = 360; cur.py = 270; cur.pvx = 0; cur.pvy = 0; cur.balloons = 2; cur.invuln = 2.5;
      cur.msg = `${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — back in the air!`;
    }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.pvx += move * 520 * dt;
    cur.pvx *= Math.pow(0.32, dt); // air drag — drift, don't stop dead
    cur.pvx = Math.max(-235, Math.min(235, cur.pvx));
    if (move) cur.face = Math.sign(move);
    cur.pvy += (cur.balloons > 0 ? 640 : 980) * dt;
    cur.pvy = Math.min(cur.pvy, cur.balloons > 0 ? 330 : 520);
    cur.px += cur.pvx * dt; cur.py += cur.pvy * dt;
    if (cur.px < -24) cur.px = W + 24; else if (cur.px > W + 24) cur.px = -24; // wrap-around sky
    if (cur.py < 46) { cur.py = 46; cur.pvy = Math.max(cur.pvy, 0); }
    // platforms: land on top, bump underneath
    for (const p of PLATS) {
      if (cur.px > p.x - 14 && cur.px < p.x + p.w + 14) {
        const feet = cur.py + 24;
        if (cur.pvy >= 0 && feet >= p.y && feet - cur.pvy * dt <= p.y + 16) {
          if (cur.balloons <= 0) { loseLife(cur, '🪂 You crash-landed with no balloons!'); break; }
          cur.py = p.y - 24; cur.pvy = 0;
        } else if (cur.pvy < 0 && cur.py - 34 <= p.y + 14 && cur.py - 34 - cur.pvy * dt >= p.y) {
          cur.py = p.y + 48; cur.pvy = 40;
        }
      }
    }
    if (cur.phase !== 'play') { draw(); sync(); return; }
    // the fish watches the waterline
    cur.fishT -= dt;
    if (cur.fishY > 0) cur.fishY = Math.max(0, cur.fishY - dt * 190);
    if (cur.py > WATER - 58 && cur.fishT <= 0) {
      cur.fishT = 2.6; cur.fishY = 74; cur.fishX = cur.px; sfx.hit();
      cur.msg = '🐟 THE FISH LEAPS! Get higher!';
    }
    if (cur.fishY > 30 && Math.abs(cur.px - cur.fishX) < 34 && cur.py > WATER - 66) {
      loseLife(cur, '🐟 The fish got you!'); draw(); sync(); return;
    }
    if (cur.py + 20 >= WATER) { loseLife(cur, '💦 Splash! Into the water!'); draw(); sync(); return; }

    for (const e of cur.enemies) {
      if (e.state === 'gone') continue;
      if (e.state === 'fly') {
        e.flapT -= dt;
        // hunt: flap to hover slightly above the player, drift toward him
        const targetY = cur.py - 46;
        if (e.y > targetY && e.flapT <= 0) { e.vy = -238; e.flapT = 0.55 + Math.random() * 0.5; }
        e.vy += 600 * dt; e.vy = Math.min(e.vy, 300);
        const dir = Math.sign(cur.px - e.x) || 1;
        e.vx += dir * 130 * dt;
        e.vx = Math.max(-(105 + cur.wave * 12), Math.min(105 + cur.wave * 12, e.vx));
        e.x += e.vx * dt; e.y += e.vy * dt;
        if (e.x < -24) e.x = W + 24; else if (e.x > W + 24) e.x = -24;
        if (e.y < 46) { e.y = 46; e.vy = Math.max(e.vy, 0); }
        for (const p of PLATS) {
          if (e.x > p.x - 12 && e.x < p.x + p.w + 12 && e.vy >= 0 && e.y + 24 >= p.y && e.y + 24 - e.vy * dt <= p.y + 16) {
            e.y = p.y - 24; e.vy = -190; // bounce off and keep hunting
          }
        }
        if (e.y + 18 >= WATER) { e.state = 'gone'; cur.score += 300; cur.msg = '💦 An enemy ditched in the water! +300'; sfx.score(); continue; }
      } else if (e.state === 'chute') {
        e.y += 62 * dt; e.x += Math.sin(performance.now() / 420 + e.x) * 22 * dt;
        let landed = false;
        for (const p of PLATS) {
          if (e.x > p.x && e.x < p.x + p.w && e.y + 24 >= p.y && e.y + 24 <= p.y + 22) {
            e.y = p.y - 24; e.state = 'inflate'; e.timer = 2.6; landed = true;
            cur.msg = '🪂 He landed and is re-inflating — pop him again before he takes off!';
            break;
          }
        }
        if (!landed && e.y + 18 >= WATER) { e.state = 'gone'; cur.score += 300; cur.msg = '🐟 The fish took the parachuter! +300'; sfx.score(); }
      } else if (e.state === 'inflate') {
        e.timer -= dt;
        if (e.timer <= 0) { e.state = 'fly'; e.balloons = 1; e.vy = -260; cur.msg = '🎈 He re-inflated and is airborne again!'; }
      }
      // --- contact with the player ---
      const dx = Math.abs(e.x - cur.px), dy = cur.py - e.y; // dy>0: player below enemy
      if (e.state === 'chute' && dx < 38 && Math.abs(dy) < 46) {
        e.state = 'gone'; cur.score += 750; cur.pops++;
        cur.msg = '🦶 KICKED the parachuter away! +750'; sfx.win();
        cur.pvy = -210;
      } else if (e.state === 'inflate' && dx < 38 && Math.abs(dy) < 46) {
        e.state = 'gone'; cur.score += 500; cur.pops++;
        cur.msg = '💥 Bumped him off the platform before he could inflate! +500'; sfx.score();
      } else if (e.state === 'fly' && dx < 40 && Math.abs(dy) < 58) {
        if (dy > 16 && cur.pvy < 60) {
          // enemy above you: he pops YOUR balloon
          if (cur.invuln <= 0 && cur.balloons > 0) {
            cur.balloons--; cur.invuln = 1.4; sfx.hit();
            cur.msg = cur.balloons > 0 ? '💥 He popped one of your balloons! One left — flap carefully!' : '💥 BOTH balloons gone — you are falling!';
            e.vy = -240;
          }
        } else if (dy < -14) {
          // you land on his balloons: POP
          e.balloons--; cur.pops++; cur.pvy = -300; sfx.score();
          if (e.balloons <= 0) {
            e.state = 'chute'; cur.score += 500;
            cur.msg = '🎈 POP! He parachutes down — touch him mid-fall to kick him for +750!';
          } else {
            cur.score += 250;
            cur.msg = '🎈 Pop! One balloon left on him — land on him again!';
            e.vy = 160;
          }
        } else {
          // side bump: bounce apart
          const push = Math.sign(cur.px - e.x) || 1;
          cur.pvx = push * 190; e.vx = -push * 150; sfx.click();
        }
      }
    }
    if (cur.enemies.every((e) => e.state === 'gone')) {
      cur.score += 1000 + cur.wave * 250; cur.wave++;
      cur.enemies = spawnWave(cur.wave); cur.balloons = 2; cur.invuln = 2;
      cur.msg = `🏆 Wave cleared! Bonus banked, balloons restored. Wave ${cur.wave} — ${cur.enemies.length} balloonists${cur.wave >= 2 ? ', some with 2 balloons' : ''}!`;
      sfx.win();
    }
    draw(); sync();
  });

  const drawBalloonist = (g: CanvasRenderingContext2D, x: number, y: number, balloons: number, color: string, emoji: string, chute: boolean) => {
    g.textAlign = 'center';
    if (chute) { g.font = '34px serif'; g.fillText('🪂', x, y - 18); }
    for (let i = 0; i < balloons; i++) {
      const bx = x + (balloons === 2 ? (i === 0 ? -15 : 15) : 0);
      g.fillStyle = color;
      g.beginPath(); g.ellipse(bx, y - 42, 16, 20, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.ellipse(bx - 5, y - 50, 5, 8, -0.4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(bx, y - 22); g.lineTo(x, y - 8); g.stroke();
    }
    g.font = '34px serif'; g.fillText(emoji, x, y + 14);
  };
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c2d57'); grad.addColorStop(0.7, '#155e8a'); grad.addColorStop(1, '#1d7fb8');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    const t = performance.now() / 9000;
    for (let i = 0; i < 5; i++) g.fillText('☁️', ((i * 190 + t * 40) % (W + 120)) - 60, 52 + (i % 3) * 38);
    g.fillText('🌙', 668, 44);
    for (const p of PLATS) {
      g.fillStyle = '#7c4a21'; g.fillRect(p.x, p.y, p.w, 15);
      g.fillStyle = '#a16207'; g.fillRect(p.x, p.y, p.w, 5);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      for (let x = p.x + 14; x < p.x + p.w; x += 34) g.fillRect(x, p.y + 6, 3, 9);
    }
    // water
    g.fillStyle = '#0e4d7a'; g.fillRect(0, WATER, W, H - WATER);
    g.fillStyle = 'rgba(147,211,252,0.8)';
    for (let x = 0; x < W; x += 36) {
      const off = Math.sin(performance.now() / 380 + x / 40) * 3;
      g.fillRect(x + off, WATER + 4, 22, 3);
    }
    if (cur.fishY > 2) { g.font = '52px serif'; g.fillText('🐟', cur.fishX, WATER + 16 - cur.fishY); }
    for (const e of cur.enemies) {
      if (e.state === 'gone') continue;
      drawBalloonist(g, e.x, e.y, e.state === 'fly' ? e.balloons : 0, e.hue, e.state === 'inflate' ? '😮' : '😠', e.state === 'chute');
      if (e.state === 'inflate') {
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(e.x - 26, e.y - 52, 52, 8);
        g.fillStyle = '#facc15'; g.fillRect(e.x - 26, e.y - 52, 52 * (1 - Math.max(0, e.timer) / 2.6), 8);
      }
    }
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0)
      drawBalloonist(g, cur.px, cur.py, cur.balloons, '#ef4444', '🧑', false);
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Wave ${cur.wave} · ${cur.enemies.filter((e) => e.state !== 'gone').length} balloonists left`, 18, 28);
    g.textAlign = 'right';
    g.fillText(`Score ${cur.score} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 18, 28);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; },
    onPointerLeave: () => { ref.current.touch = 0; },
  });
  return (
    <div data-testid="balloon-fight-board" data-phase={s.phase} data-score={s.score} data-wave={s.wave}
      data-lives={s.lives} data-balloons={s.balloons} data-pops={s.pops}
      data-enemies={s.enemies.filter((e) => e.state !== 'gone').length}>
      <Hud items={[['Score', s.score], ['Wave', s.wave], ['Balloons', '🎈'.repeat(s.balloons) || '0'], ['Pops', s.pops], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary !px-3 !py-1.5" onClick={togglePause}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={togglePause}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Balloon Fight game area"
          onPointerDown={(e) => { e.preventDefault(); flap(); }} />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-6 !py-3" onClick={start}>🎈 Take off!</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-6 !py-3" onClick={start}>Fly again ▶</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Drift left" className="btn-primary !px-5 !py-4" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Flap" className="btn-primary !px-6 !py-4"
          onPointerDown={(e) => { e.preventDefault(); flap(); }}>🎈 Flap</button>
        <button type="button" aria-label="Drift right" className="btn-primary !px-5 !py-4" {...pad(1)}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">
        Space/W/tap = flap · ◀ ▶ drift (you keep sliding — air has no brakes!) · land on balloons to pop ·
        kick parachuters for +750 · don't let them re-inflate · beware the fish 🐟
      </p>
    </div>
  );
}
