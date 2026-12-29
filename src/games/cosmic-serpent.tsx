import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Cosmic Serpent: Salamander-style horizontal shooter — organic cavern,
// ripple lasers and missiles from power pods, a segmented serpent boss.
const W = 720, H = 520;
interface Foe { x: number; y: number; hp: number; kind: 'cell' | 'spitter' | 'serpent'; t: number; shootT: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; foes: Foe[];
  shots: { x: number; y: number; vx: number; vy: number; foe: boolean; ripple: boolean }[];
  pods: { x: number; y: number; kind: string }[]; score: number; lives: number; stage: number;
  power: number; missiles: boolean; scroll: number; spawnT: number; fireT: number; inv: number;
  kills: number; bossAt: number; msg: string; }
const fresh = (): S => ({ phase: 'ready', px: 110, py: H / 2, foes: [], shots: [], pods: [], score: 0, lives: 3,
  stage: 1, power: 1, missiles: false, scroll: 0, spawnT: 0.5, fireT: 0, inv: 0, kills: 0, bossAt: 22,
  msg: '🐍 Cosmic Serpent — hold Space to fire. The serpent awaits!' });
const gapAt = (x: number, scroll: number, stage: number) => {
  const centre = H / 2 + Math.sin((x + scroll) / 260) * 86;
  const half = Math.max(118, 196 - stage * 12);
  return { top: centre - half, bottom: centre + half };
};
export default function CosmicSerpent() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('cosmic-serpent');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.lives--; cur.power = 1; cur.missiles = false; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💀 ${why} Score ${cur.score} at stage ${cur.stage}.`; sfx.over(); }
    else { cur.inv = 2; cur.px = 110; cur.py = H / 2; cur.msg = `💥 ${why} ${cur.lives} ships left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    cur.scroll += dt * (105 + cur.stage * 12);
    const sp = 320;
    if (k.has('arrowleft') || k.has('a')) cur.px -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.px += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.py -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.py += sp * dt;
    cur.px = Math.max(34, Math.min(W - 120, cur.px));
    cur.py = Math.max(30, Math.min(H - 30, cur.py));
    const gap = gapAt(cur.px, cur.scroll, cur.stage);
    if (cur.py < gap.top + 16 || cur.py > gap.bottom - 16) hurt(cur, 'You scraped the cavern wall!');
    cur.fireT -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireT <= 0) {
      cur.fireT = 0.16;
      cur.shots.push({ x: cur.px + 26, y: cur.py, vx: 620, vy: 0, foe: false, ripple: cur.power >= 2 });
      if (cur.power >= 3) {
        cur.shots.push({ x: cur.px + 20, y: cur.py - 16, vx: 580, vy: -130, foe: false, ripple: true });
        cur.shots.push({ x: cur.px + 20, y: cur.py + 16, vx: 580, vy: 130, foe: false, ripple: true });
      }
      if (cur.missiles) {
        cur.shots.push({ x: cur.px + 8, y: cur.py + 18, vx: 330, vy: 190, foe: false, ripple: false });
        cur.shots.push({ x: cur.px + 8, y: cur.py - 18, vx: 330, vy: -190, foe: false, ripple: false });
      }
      sfx.click();
    }
    const bossAlive = cur.foes.some((f) => f.kind === 'serpent');
    cur.spawnT -= dt;
    if (cur.kills >= cur.bossAt && !bossAlive) {
      cur.foes.push({ x: W - 130, y: H / 2, hp: 46 + cur.stage * 26, kind: 'serpent', t: 0, shootT: 1 });
      cur.msg = '🐍 The Cosmic Serpent coils into the cavern! Shoot its head!';
      sfx.hit();
    } else if (cur.spawnT <= 0 && !bossAlive) {
      cur.spawnT = Math.max(0.6, 1.3 - cur.stage * 0.09);
      const g = gapAt(W, cur.scroll, cur.stage);
      const y = g.top + 50 + Math.random() * Math.max(40, g.bottom - g.top - 100);
      const kind = Math.random() < 0.4 ? 'spitter' : 'cell';
      cur.foes.push({ x: W + 36, y, hp: kind === 'spitter' ? 4 : 2, kind, t: Math.random() * 6, shootT: 1.5 });
    }
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'serpent') {
        f.x = W - 140 + Math.sin(f.t * 0.7) * 46;
        f.y = H / 2 + Math.sin(f.t * 1.15) * 128;
        f.shootT -= dt;
        if (f.shootT <= 0) {
          f.shootT = 0.95;
          for (const a of [-0.32, 0, 0.32]) {
            const base = Math.atan2(cur.py - f.y, cur.px - f.x) + a;
            cur.shots.push({ x: f.x - 40, y: f.y, vx: Math.cos(base) * 240, vy: Math.sin(base) * 240, foe: true, ripple: false });
          }
        }
        // body segments trail behind the head
        for (let seg = 1; seg <= 6; seg++) {
          const sx = f.x + seg * 44, sy = H / 2 + Math.sin(f.t * 1.15 - seg * 0.55) * 128;
          if (Math.abs(sx - cur.px) < 34 && Math.abs(sy - cur.py) < 34) hurt(cur, 'The serpent crushed you!');
        }
        if (Math.abs(f.x - cur.px) < 48 && Math.abs(f.y - cur.py) < 48) hurt(cur, 'The serpent bit you!');
      } else {
        f.x -= (128 + cur.stage * 10) * dt;
        f.y += Math.sin(f.t * 2.6) * 62 * dt;
        if (f.kind === 'spitter') {
          f.shootT -= dt;
          if (f.shootT <= 0 && f.x < W - 30 && f.x > cur.px + 80) {
            f.shootT = 1.9;
            const a = Math.atan2(cur.py - f.y, cur.px - f.x);
            cur.shots.push({ x: f.x - 18, y: f.y, vx: Math.cos(a) * 225, vy: Math.sin(a) * 225, foe: true, ripple: false });
          }
        }
        if (Math.abs(f.x - cur.px) < 36 && Math.abs(f.y - cur.py) < 36) { f.hp = 0; hurt(cur, 'Collision with a cell!'); }
      }
    }
    for (const sh of cur.shots) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (!sh.foe) {
        for (const f of cur.foes) {
          const rad = f.kind === 'serpent' ? 52 : 32;
          if (f.hp > 0 && Math.abs(sh.x - f.x) < rad && Math.abs(sh.y - f.y) < rad) {
            sh.x = 99999; f.hp -= sh.ripple ? 2 : 1;
            if (f.hp <= 0) {
              cur.kills++;
              cur.score += f.kind === 'serpent' ? 4000 : f.kind === 'spitter' ? 300 : 150;
              if (f.kind !== 'serpent' && Math.random() < 0.2) cur.pods.push({ x: f.x, y: f.y, kind: Math.random() < 0.5 ? '🌀' : '🚀' });
              sfx.score();
            }
            break;
          }
        }
      } else if (Math.abs(sh.x - cur.px) < 24 && Math.abs(sh.y - cur.py) < 24) { sh.x = -9999; hurt(cur, 'Shot down!'); }
    }
    for (const pod of cur.pods) {
      pod.x -= 105 * dt;
      if (Math.abs(pod.x - cur.px) < 38 && Math.abs(pod.y - cur.py) < 38) {
        pod.x = -9999;
        if (pod.kind === '🌀') { cur.power = Math.min(3, cur.power + 1); cur.msg = `🌀 Ripple laser level ${cur.power}!`; }
        else { cur.missiles = true; cur.msg = '🚀 Missiles online — they hug the cavern!'; }
        cur.score += 200; sfx.win();
      }
    }
    cur.pods = cur.pods.filter((p) => p.x > -40);
    cur.shots = cur.shots.filter((sh) => sh.x > -50 && sh.x < W + 60 && sh.y > -40 && sh.y < H + 40);
    const bossWas = bossAlive;
    cur.foes = cur.foes.filter((f) => f.hp > 0 && f.x > -70);
    if (bossWas && !cur.foes.some((f) => f.kind === 'serpent')) {
      cur.stage++; cur.bossAt = cur.kills + 22 + cur.stage * 3;
      cur.msg = `🏅 Stage ${cur.stage}! The cavern narrows…`;
      sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#2e1065'; g.fillRect(0, 0, W, H);
    // organic cavern walls
    for (const sideSign of [0, 1]) {
      g.fillStyle = sideSign ? '#7e22ce' : '#6d28d9';
      g.beginPath();
      for (let x = 0; x <= W; x += 24) {
        const gap = gapAt(x, cur.scroll, cur.stage);
        const y = sideSign ? gap.bottom : gap.top;
        if (x === 0) g.moveTo(x, sideSign ? H : 0);
        g.lineTo(x, y);
      }
      g.lineTo(W, sideSign ? H : 0); g.closePath(); g.fill();
    }
    g.font = '26px serif';
    for (let i = 0; i < 10; i++) {
      const x = ((i * 211 - cur.scroll) % (W + 80) + W + 80) % (W + 80) - 40;
      const gap = gapAt(x, cur.scroll, cur.stage);
      g.fillText(i % 2 ? '🪸' : '🍄', x, gap.top + 4);
      g.fillText(i % 2 ? '🍄' : '🪸', x + 60, gap.bottom + 30);
    }
    for (const pod of cur.pods) { g.font = '28px serif'; g.fillText(pod.kind, pod.x - 14, pod.y + 10); }
    for (const f of cur.foes) {
      if (f.kind === 'serpent') {
        for (let seg = 6; seg >= 1; seg--) {
          const sx = f.x + seg * 44, sy = H / 2 + Math.sin(f.t * 1.15 - seg * 0.55) * 128;
          g.fillStyle = seg % 2 ? '#16a34a' : '#22c55e';
          g.beginPath(); g.arc(sx, sy, 30 - seg * 2, 0, 7); g.fill();
        }
        g.font = '76px serif'; g.fillText('🐍', f.x - 38, f.y + 26);
        g.fillStyle = '#00000088'; g.fillRect(f.x - 70, 18, 140, 9);
        g.fillStyle = '#ef4444'; g.fillRect(f.x - 70, 18, 140 * Math.max(0, f.hp / (46 + cur.stage * 26)), 9);
      } else {
        g.font = '40px serif'; g.fillText(f.kind === 'spitter' ? '🦠' : '🫧', f.x - 20, f.y + 14);
      }
    }
    for (const sh of cur.shots) {
      if (sh.ripple && !sh.foe) { g.strokeStyle = '#67e8f9'; g.lineWidth = 3; g.beginPath(); g.arc(sh.x, sh.y, 11, 0, 7); g.stroke(); }
      else { g.fillStyle = sh.foe ? '#f87171' : '#fde047'; g.beginPath(); g.arc(sh.x, sh.y, sh.foe ? 5 : 4, 0, 7); g.fill(); }
    }
    const blink = cur.inv > 0 && Math.floor(cur.inv * 12) % 2 === 0;
    if (!blink) { g.font = '46px serif'; g.fillText('🛸', cur.px - 23, cur.py + 16); }
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif';
    g.fillText(`Stage ${cur.stage} · Kills ${cur.kills}/${cur.bossAt} · Power ${cur.power}${cur.missiles ? ' +🚀' : ''}`, 14, 26);
  };
  useEffect(draw);
  const hold = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="cosmic-serpent-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-power={s.power} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['🛸 Lives', s.lives], ['Stage', s.stage], ['💥 Kills', s.kills], ['🌀 Power', s.power], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow"
        onPointerMove={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); sRef.current.px = (e.clientX - r.left) / r.width * W; sRef.current.py = (e.clientY - r.top) / r.height * H; }}
        onPointerDown={() => hold(' ', true)} onPointerUp={() => hold(' ', false)} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {[['arrowleft', '⬅'], ['arrowup', '⬆'], ['arrowdown', '⬇'], ['arrowright', '➡']].map(([key, label]) => (
          <button key={key} type="button" className="btn-secondary" onPointerDown={() => hold(key, true)} onPointerUp={() => hold(key, false)} onPointerLeave={() => hold(key, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary" onPointerDown={() => hold(' ', true)} onPointerUp={() => hold(' ', false)}>🔫 Fire</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/drag fly · hold Space fire · stay off the cavern walls · 🌀 ripple laser, 🚀 missiles · behead the serpent!</p>
    </div>
  );
}
