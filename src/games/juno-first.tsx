import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Juno First-style vertical shooter: your ship flies up a scrolling
// starfield, alien squadrons sweep in and dive, and a stranded astronaut
// capsule drifts down each warp — catch it for +500. Clear the squadron
// quota to warp to the next stage; aliens get faster and shoot more.
const W = 720, H = 520;
interface Enemy { x: number; y: number; vx: number; vy: number; hp: number; kind: number; t: number; dive: boolean }
interface Shot { x: number; y: number; vy: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; enemies: Enemy[]; shots: Shot[]; eShots: Shot[];
  score: number; lives: number; stage: number; kills: number; quota: number; spawnLeft: number; spawnT: number;
  capsule: { x: number; y: number } | null; rescued: number; invuln: number; fireCd: number; msg: string;
  stars: { x: number; y: number; sp: number }[];
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 70, enemies: [], shots: [], eShots: [],
  score: 0, lives: 3, stage: 1, kills: 0, quota: 14, spawnLeft: 14, spawnT: 0.5,
  capsule: null, rescued: 0, invuln: 0, fireCd: 0,
  msg: '🚀 Juno First — fly with arrows/WASD, fire with Space. Catch the astronaut capsule!',
  stars: Array.from({ length: 90 }, () => ({ x: Math.random() * W, y: Math.random() * H, sp: 60 + Math.random() * 160 })),
});

export default function JunoFirst() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('juno-first');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage}, rescued ${cur.rescued}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.eShots = []; cur.invuln = 2; cur.x = W / 2; cur.y = H - 70;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.fireCd -= dt;
    for (const st of cur.stars) { st.y += st.sp * dt; if (st.y > H) { st.y = -2; st.x = Math.random() * W; } }
    const sp = 330;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.x -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.x += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.y -= sp * 0.8 * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.y += sp * 0.8 * dt;
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    cur.y = Math.max(H * 0.35, Math.min(H - 34, cur.y));
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.11;
      cur.shots.push({ x: cur.x - 11, y: cur.y - 20, vy: -650 }, { x: cur.x + 11, y: cur.y - 20, vy: -650 });
      sfx.click();
    }
    cur.shots = cur.shots.filter((sh) => (sh.y += sh.vy * dt) > -12);
    cur.eShots = cur.eShots.filter((sh) => (sh.y += sh.vy * dt) < H + 12);
    // spawn squadrons sweeping in from the sides/top
    cur.spawnT -= dt;
    if (cur.spawnLeft > 0 && cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.35, 0.8 - cur.stage * 0.05);
      cur.spawnLeft--;
      cur.enemies.push({
        x: 50 + Math.random() * (W - 100), y: -30,
        vx: (Math.random() - 0.5) * (70 + cur.stage * 12),
        vy: 52 + cur.stage * 6, hp: cur.stage >= 3 && Math.random() < 0.25 ? 2 : 1,
        kind: Math.floor(Math.random() * 3), t: Math.random() * 6, dive: false,
      });
      if (cur.spawnLeft === Math.floor(cur.quota / 2) && !cur.capsule) {
        cur.capsule = { x: 80 + Math.random() * (W - 160), y: -30 };
        cur.msg = '🧑‍🚀 Astronaut capsule drifting down — catch it for +500!';
      }
    }
    if (cur.capsule) {
      cur.capsule.y += 95 * dt;
      cur.capsule.x += Math.sin(cur.capsule.y / 40) * 30 * dt;
      if (Math.abs(cur.capsule.x - cur.x) < 34 && Math.abs(cur.capsule.y - cur.y) < 34) {
        cur.score += 500; cur.rescued++; cur.capsule = null;
        cur.msg = '🧑‍🚀 Rescued! +500 points.';
        sfx.score();
      } else if (cur.capsule.y > H + 30) cur.capsule = null;
    }
    for (const e of cur.enemies) {
      e.t += dt;
      if (!e.dive && e.y > 120 && Math.random() < dt * (0.08 + cur.stage * 0.03)) e.dive = true;
      if (e.dive) {
        e.vx += Math.sign(cur.x - e.x) * 130 * dt;
        e.vy = Math.min(300, e.vy + 190 * dt);
      } else {
        e.x += e.vx * dt;
        if (e.x < 30 || e.x > W - 30) e.vx *= -1;
        e.y += (e.vy + Math.sin(e.t * 3) * 22) * dt;
      }
      if (e.dive) { e.x += e.vx * dt; e.y += e.vy * dt; }
      if (Math.random() < dt * (0.14 + cur.stage * 0.06) && e.y < cur.y - 60) {
        cur.eShots.push({ x: e.x, y: e.y + 16, vy: 300 + cur.stage * 18 });
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.y < H + 40);
    // shots vs enemies
    for (const sh of cur.shots) {
      for (const e of cur.enemies) {
        if (Math.abs(sh.x - e.x) < 37 && Math.abs(sh.y - e.y) < 30) {
          sh.y = -999; e.hp--;
          if (e.hp <= 0) {
            e.y = H + 999;
            cur.kills++;
            cur.score += e.dive ? 200 : 100;
            sfx.eat();
          }
          break;
        }
      }
    }
    cur.shots = cur.shots.filter((sh) => sh.y > -100);
    cur.enemies = cur.enemies.filter((e) => e.y < H + 40);
    // collisions with player
    if (cur.invuln <= 0) {
      if (cur.enemies.some((e) => Math.abs(e.x - cur.x) < 30 && Math.abs(e.y - cur.y) < 28)) { loseLife(cur, 'Alien collision!'); return; }
      if (cur.eShots.some((sh) => Math.abs(sh.x - cur.x) < 18 && Math.abs(sh.y - cur.y) < 20)) { loseLife(cur, 'Shot down!'); return; }
    }
    // stage clear: quota spawned and field empty
    if (cur.spawnLeft <= 0 && cur.enemies.length === 0) {
      cur.stage++;
      cur.quota = 12 + cur.stage * 3;
      cur.spawnLeft = cur.quota;
      cur.spawnT = 1;
      cur.score += 300;
      cur.msg = `🌌 Warp! Stage ${cur.stage} — aliens faster, quota ${cur.quota}. Bonus +300.`;
      sfx.score();
    }
    draw();
    sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0b0620'); grad.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (const st of cur.stars) ctx.fillRect(st.x, st.y, 2, 2);
    // capsule
    if (cur.capsule) {
      ctx.font = '34px serif'; ctx.textAlign = 'center';
      ctx.fillText('🧑‍🚀', cur.capsule.x, cur.capsule.y + 12);
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cur.capsule.x, cur.capsule.y, 24, 0, Math.PI * 2); ctx.stroke();
    }
    // enemies
    ctx.font = '34px serif'; ctx.textAlign = 'center';
    for (const e of cur.enemies) ctx.fillText(['👾', '🛸', '👽'][e.kind], e.x, e.y + 12);
    // shots
    ctx.fillStyle = '#fde68a';
    for (const sh of cur.shots) ctx.fillRect(sh.x - 2, sh.y - 9, 4, 14);
    ctx.fillStyle = '#f472b6';
    for (const sh of cur.eShots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 5, 0, Math.PI * 2); ctx.fill(); }
    // player ship
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '42px serif';
      ctx.fillText('🚀', cur.x, cur.y + 15);
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(cur.x - 7, cur.y + 22); ctx.lineTo(cur.x + 7, cur.y + 22); ctx.lineTo(cur.x, cur.y + 38 + Math.random() * 8);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · Aliens left ${cur.spawnLeft + cur.enemies.length}`, 12, 22);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-4" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="juno-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-rescued={s.rescued}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Rescued', s.rescued]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Juno First playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('◀', 'arrowleft')}{touchBtn('▲', 'arrowup')}
        <button type="button" className="btn-primary !px-5" aria-label="Fire"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>🔫 Fire</button>
        {touchBtn('▼', 'arrowdown')}{touchBtn('▶', 'arrowright')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · Space fire · diving aliens 200, others 100 · rescue the capsule for +500.</p>
    </div>
  );
}
