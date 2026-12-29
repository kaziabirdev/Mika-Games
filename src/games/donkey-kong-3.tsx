import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Donkey Kong 3 style: Stanley defends his greenhouse. Spray DK up
// the vines before he climbs down; bugs swoop for the five flowers —
// lose every flower or let DK reach the bottom and you lose a life.
// Super spray can pushes DK fast. Clear stages to advance.
const W = 720, H = 460;
interface Bug { x: number; y: number; vx: number; vy: number; kind: 'bee' | 'worm' | 'moth'; hp: number; carrying: number }
interface Shot { x: number; y: number; super: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; dkY: number; dkX: number;
  bugs: Bug[]; shots: Shot[]; flowers: boolean[]; superT: number; superCan: boolean;
  score: number; lives: number; level: number; kills: number; sprayCd: number; spawnT: number;
  keys: Set<string>; touch: number; firing: boolean; msg: string;
}
const fresh = (): S => ({
  phase: 'ready', px: W / 2, dkY: 150, dkX: W / 2, bugs: [], shots: [],
  flowers: [true, true, true, true, true], superT: 0, superCan: true,
  score: 0, lives: 3, level: 1, kills: 0, sprayCd: 0, spawnT: 1,
  keys: new Set(), touch: 0, firing: false,
  msg: 'Spray Donkey Kong up the vines! Protect the five flowers!',
});
const FLOWER_X = [110, 235, 360, 485, 610];
export default function DonkeyKong3() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('donkey-kong-3'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = true;
      if ((ref.current.phase === 'ready' || ref.current.phase === 'over') && e.key === ' ') start();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.px = Math.max(50, Math.min(W - 50, cur.px + move * 330 * dt));
    cur.superT = Math.max(0, cur.superT - dt);
    cur.sprayCd -= dt;
    if (cur.firing && cur.sprayCd <= 0) {
      cur.sprayCd = cur.superT > 0 ? 0.09 : 0.16;
      cur.shots.push({ x: cur.px, y: H - 78, super: cur.superT > 0 });
      sfx.click();
    }
    // DK climbs down, swaying between vines
    cur.dkX = W / 2 + Math.sin(performance.now() / 1400) * 150;
    cur.dkY += (7 + cur.level * 1.6) * dt;
    // super spray can drops when DK is low, once per stage
    if (cur.superCan && cur.dkY > 210 && Math.random() < dt * 0.5) {
      cur.superCan = false; cur.superT = 6;
      cur.msg = '🧴 SUPER SPRAY! Blast DK to the top!'; sfx.score();
    }
    for (const sh of cur.shots) {
      sh.y -= 560 * dt;
      if (Math.abs(sh.x - cur.dkX) < 46 && Math.abs(sh.y - cur.dkY) < 40) {
        sh.y = -9999;
        cur.dkY -= sh.super ? 17 : 7;
        cur.score += 10; sfx.eat();
        if (cur.dkY <= 52) {
          cur.level++; cur.score += 1000; cur.dkY = 150; cur.bugs = []; cur.superCan = true;
          cur.flowers = cur.flowers.map((f) => f || Math.random() < 0.5);
          cur.msg = `🎉 DK driven off! Stage ${cur.level} — he climbs faster now! +1000`;
          sfx.win();
        }
      }
      for (const b of cur.bugs) {
        if (Math.abs(sh.x - b.x) < 26 && Math.abs(sh.y - b.y) < 24) {
          sh.y = -9999; b.hp--;
          if (b.hp <= 0) {
            if (b.carrying >= 0) { cur.flowers[b.carrying] = true; cur.score += 300; cur.msg = '🌸 Flower saved! +300'; }
            b.x = -9999; cur.kills++; cur.score += b.kind === 'moth' ? 300 : 200; sfx.score();
          } else sfx.hit();
        }
      }
    }
    cur.shots = cur.shots.filter((sh) => sh.y > -100);
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && cur.bugs.length < 3 + Math.min(3, cur.level)) {
      cur.spawnT = Math.max(1.1, 2.4 - cur.level * 0.25);
      const kind: Bug['kind'] = Math.random() < 0.25 ? 'moth' : Math.random() < 0.5 ? 'worm' : 'bee';
      cur.bugs.push({ x: Math.random() < 0.5 ? 40 : W - 40, y: 70 + Math.random() * 90, vx: (Math.random() < 0.5 ? 1 : -1) * (55 + cur.level * 8), vy: 18, kind, hp: kind === 'moth' ? 3 : kind === 'worm' ? 2 : 1, carrying: -1 });
    }
    for (const b of cur.bugs) {
      if (b.carrying >= 0) {
        b.y -= 62 * dt; b.x += Math.sin(performance.now() / 300 + b.y / 30) * 40 * dt;
        if (b.y < 30) { b.x = -9999; cur.msg = '🌸 A flower was stolen away!'; sfx.hit(); }
      } else {
        b.x += b.vx * dt;
        if (b.x < 36 || b.x > W - 36) b.vx *= -1;
        const targets = FLOWER_X.map((x, i) => (cur.flowers[i] ? x : -1)).filter((x) => x > 0);
        if (targets.length && b.y < H - 110) {
          const tx = targets.reduce((a, x) => (Math.abs(x - b.x) < Math.abs(a - b.x) ? x : a), targets[0]);
          b.x += Math.sign(tx - b.x) * 26 * dt;
          b.y += (24 + cur.level * 3) * dt;
        } else b.y += Math.sin(performance.now() / 260 + b.x / 36) * 30 * dt;
        const fi = FLOWER_X.findIndex((x, i) => cur.flowers[i] && Math.abs(x - b.x) < 26 && b.y > H - 118);
        if (fi >= 0) { cur.flowers[fi] = false; b.carrying = fi; cur.msg = '🐝 A bug grabbed a flower — shoot it down!'; sfx.hit(); }
      }
      if (Math.abs(b.x - cur.px) < 32 && Math.abs(b.y - (H - 52)) < 36 && b.carrying < 0) {
        b.x = -9999; cur.lives--; sfx.over();
        if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `Stung out in stage ${cur.level}. Score ${cur.score}.`; }
        else cur.msg = `🐝 Stung! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`;
      }
    }
    cur.bugs = cur.bugs.filter((b) => b.x > -1000);
    if (cur.phase === 'play' && (cur.dkY > H - 130 || cur.flowers.every((f) => !f) && !cur.bugs.some((b) => b.carrying >= 0))) {
      cur.lives--; sfx.over();
      if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `The greenhouse falls in stage ${cur.level}. Score ${cur.score}.`; }
      else {
        cur.dkY = 130; cur.bugs = []; cur.superCan = true;
        if (cur.flowers.every((f) => !f)) cur.flowers = [true, true, true, true, true];
        cur.msg = `🦍 DK reached the bottom! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — spray harder!`;
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#052e16'); grad.addColorStop(1, '#14532d');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    // vines
    g.strokeStyle = '#22c55e'; g.lineWidth = 5;
    for (const x of [W / 2 - 150, W / 2, W / 2 + 150]) {
      g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y <= H - 90; y += 30) g.lineTo(x + Math.sin(y / 46 + x) * 12, y);
      g.stroke();
    }
    g.font = '26px serif'; g.textAlign = 'center';
    for (let i = 0; i < 8; i++) g.fillText('🍃', 40 + i * 92, 34 + (i % 2) * 22);
    // DK
    g.font = '64px serif'; g.fillText('🦍', cur.dkX, cur.dkY + 22);
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(W / 2 - 130, 12, 260, 12);
    g.fillStyle = '#f59e0b'; g.fillRect(W / 2 - 130, 12, 260 * Math.max(0, Math.min(1, (H - 130 - cur.dkY) / (H - 182))), 12);
    g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.fillText('DK height — push him off the top!', W / 2, 40);
    for (const sh of cur.shots) { g.font = sh.super ? '26px serif' : '18px serif'; g.fillText(sh.super ? '💦' : '🫧', sh.x, sh.y); }
    g.font = '34px serif';
    for (const b of cur.bugs) {
      g.fillText(b.kind === 'bee' ? '🐝' : b.kind === 'worm' ? '🐛' : '🦋', b.x, b.y + 12);
      if (b.carrying >= 0) { g.font = '24px serif'; g.fillText('🌸', b.x, b.y + 34); g.font = '34px serif'; }
    }
    // flowers + Stanley
    FLOWER_X.forEach((x, i) => { g.font = '38px serif'; g.fillText(cur.flowers[i] ? '🌸' : '🥀', x, H - 66); });
    g.fillStyle = '#78350f'; g.fillRect(0, H - 58, W, 58);
    g.font = '46px serif'; g.fillText('🧑‍🌾', cur.px, H - 14);
    if (cur.superT > 0) { g.fillStyle = '#fde68a'; g.font = 'bold 16px sans-serif'; g.fillText(`🧴 SUPER SPRAY ${cur.superT.toFixed(0)}s`, W / 2, 62); }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage ${cur.level}`, 16, 28);
    g.textAlign = 'right'; g.fillText('❤️'.repeat(Math.max(0, cur.lives)), W - 16, 28);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; }, onPointerLeave: () => { ref.current.touch = 0; },
  });
  return (
    <div data-testid="dk3-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-level={s.level} data-lives={s.lives} data-flowers={s.flowers.filter(Boolean).length}>
      <Hud items={[['Score', s.score], ['Stage', s.level], ['🌸 Flowers', `${s.flowers.filter(Boolean).length}/5`], ['Bugs sprayed', s.kills], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" disabled={s.phase !== 'play'} onClick={() => { ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Donkey Kong 3 greenhouse" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🧑‍🌾 Defend the greenhouse</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again ▶</button>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-3">
        <button type="button" aria-label="Move left" className="btn-primary !px-8 !py-4 text-lg" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Spray" className="btn-primary !px-8 !py-4 text-lg"
          onPointerDown={(e) => { e.preventDefault(); ref.current.firing = true; }}
          onPointerUp={() => { ref.current.firing = false; }} onPointerLeave={() => { ref.current.firing = false; }}>💦 Spray</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-8 !py-4 text-lg" {...pad(1)}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · hold Space/X spray · push DK off the top · bugs steal flowers — shoot carriers to save them · super spray when DK is low</p>
    </div>
  );
}
