import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Metal Fish: Darius-style undersea shooter. Blast robotic fish,
// seahorses and jellyfish, power up your cannons, and sink the
// giant mechanical whale at the end of each stage.
const W = 720, H = 430;
type Phase = 'ready' | 'play' | 'paused' | 'over';
interface Enemy { x: number; y: number; hp: number; kind: 'fish' | 'seahorse' | 'jelly' | 'crab' | 'boss'; t: number; baseY: number }
interface Bullet { x: number; y: number; vx: number; vy: number; foe: boolean }
interface S {
  phase: Phase; x: number; y: number; keys: Set<string>; fireT: number; weapon: number;
  enemies: Enemy[]; bullets: Bullet[]; spawnT: number; score: number; kills: number;
  lives: number; stage: number; inv: number; bossSpawned: boolean; msg: string; capsules: { x: number; y: number }[];
}
const fresh = (stage = 1, score = 0, lives = 3): S => ({
  phase: 'play', x: 90, y: H / 2, keys: new Set(), fireT: 0, weapon: 1,
  enemies: [], bullets: [], spawnT: 0.4, score, kills: 0, lives, stage, inv: 0,
  bossSpawned: false, capsules: [],
  msg: `Stage ${stage}: blast the robot sea-life! 18 kills summons the mechanical whale 🐋`,
});

export default function MetalFish() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('metal-fish');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); sRef.current.keys.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.lives--; cur.weapon = Math.max(1, cur.weapon - 1); cur.inv = 1.6; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `${why} Game over — score ${cur.score}.`;
      submit(cur.score); sfx.over();
    } else cur.msg = `${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = cur.keys;
    cur.inv = Math.max(0, cur.inv - dt);
    const sp = 285;
    if (k.has('arrowleft') || k.has('a')) cur.x -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.x += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.y -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.y += sp * dt;
    cur.x = Math.max(34, Math.min(W - 60, cur.x));
    cur.y = Math.max(36, Math.min(H - 36, cur.y));
    cur.fireT -= dt;
    if ((k.has(' ') || k.has('x')) && cur.fireT <= 0) {
      cur.fireT = 0.16;
      cur.bullets.push({ x: cur.x + 30, y: cur.y, vx: 560, vy: 0, foe: false });
      if (cur.weapon >= 2) {
        cur.bullets.push({ x: cur.x + 24, y: cur.y - 14, vx: 540, vy: -70, foe: false });
        cur.bullets.push({ x: cur.x + 24, y: cur.y + 14, vx: 540, vy: 70, foe: false });
      }
      if (cur.weapon >= 3) cur.bullets.push({ x: cur.x + 18, y: cur.y, vx: 520, vy: 150, foe: false }, { x: cur.x + 18, y: cur.y, vx: 520, vy: -150, foe: false });
      sfx.click();
    }
    // spawning
    cur.spawnT -= dt;
    if (!cur.bossSpawned && cur.kills >= 18) {
      cur.bossSpawned = true;
      cur.enemies.push({ x: W - 90, y: H / 2, hp: 60 + cur.stage * 25, kind: 'boss', t: 0, baseY: H / 2 });
      cur.msg = '🐋 The mechanical whale approaches — aim for its core!';
      sfx.over();
    } else if (!cur.bossSpawned && cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.55, 1.15 - cur.stage * 0.1);
      const kinds: Enemy['kind'][] = ['fish', 'fish', 'seahorse', 'jelly', 'crab'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const y = 50 + Math.random() * (H - 100);
      cur.enemies.push({ x: W + 40, y, baseY: y, hp: kind === 'crab' ? 4 : kind === 'jelly' ? 2 : 1, kind, t: Math.random() * 6 });
    }
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === 'boss') {
        e.y = e.baseY + Math.sin(e.t * 0.8) * 105;
        e.x = W - 95 + Math.sin(e.t * 0.45) * 26;
        if (Math.random() < dt * 1.5) {
          const dx = cur.x - e.x, dy = cur.y - e.y, len = Math.hypot(dx, dy) || 1;
          cur.bullets.push({ x: e.x - 55, y: e.y, vx: (dx / len) * 235, vy: (dy / len) * 235, foe: true });
        }
        if (Math.random() < dt * 0.35) cur.enemies.push({ x: e.x - 70, y: e.y + (Math.random() < 0.5 ? -60 : 60), baseY: e.y, hp: 1, kind: 'fish', t: 0 });
      } else {
        const vx = e.kind === 'seahorse' ? 105 : e.kind === 'crab' ? 62 : e.kind === 'jelly' ? 78 : 138;
        e.x -= vx * dt * (1 + cur.stage * 0.05);
        e.y = e.baseY + Math.sin(e.t * (e.kind === 'jelly' ? 3.2 : 2.1)) * (e.kind === 'seahorse' ? 52 : 30);
        if ((e.kind === 'crab' || e.kind === 'jelly') && Math.random() < dt * 0.5) {
          const dx = cur.x - e.x, dy = cur.y - e.y, len = Math.hypot(dx, dy) || 1;
          cur.bullets.push({ x: e.x - 18, y: e.y, vx: (dx / len) * 205, vy: (dy / len) * 205, foe: true });
        }
      }
      const rad = e.kind === 'boss' ? 62 : 30;
      if (Math.hypot(e.x - cur.x, e.y - cur.y) < rad) hurt(cur, e.kind === 'boss' ? '🐋 The whale rammed you!' : '🐟 A robot fish rammed you!');
    }
    for (const b of cur.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.foe) {
        if (Math.hypot(b.x - cur.x, b.y - cur.y) < 24) { b.x = -9999; hurt(cur, '💥 Enemy fire hit you!'); }
      } else {
        for (const e of cur.enemies) {
          const rad = e.kind === 'boss' ? 64 : 32;
          if (Math.hypot(b.x - e.x, b.y - e.y) < rad) {
            b.x = 9999; e.hp--;
            if (e.hp <= 0) {
              cur.kills++;
              const pts = e.kind === 'boss' ? 3000 : e.kind === 'crab' ? 300 : e.kind === 'jelly' ? 200 : 100;
              cur.score += pts;
              if (e.kind === 'boss') {
                const next = fresh(cur.stage + 1, cur.score + 1000, cur.lives);
                next.kills = 0; next.weapon = cur.weapon;
                next.msg = `🎉 Whale sunk! Stage ${next.stage} — deeper, faster robot fish!`;
                sRef.current = next; sfx.win(); return;
              }
              cur.msg = `💥 ${e.kind} destroyed +${pts}`;
              if (Math.random() < 0.16) cur.capsules.push({ x: e.x, y: e.y });
              sfx.score();
            }
            break;
          }
        }
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.hp > 0 && e.x > -70);
    cur.bullets = cur.bullets.filter((b) => b.x > -60 && b.x < W + 60 && b.y > -40 && b.y < H + 40);
    for (const cap of cur.capsules) {
      cap.x -= 70 * dt;
      if (Math.hypot(cap.x - cur.x, cap.y - cur.y) < 38) {
        cap.x = -9999;
        cur.weapon = Math.min(3, cur.weapon + 1);
        cur.score += 250; cur.msg = `🔫 Weapon level ${cur.weapon}! +250`;
        sfx.score();
      }
    }
    cur.capsules = cur.capsules.filter((c) => c.x > -40);
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c4a6e'); grad.addColorStop(1, '#082f49');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '26px serif'; g.textAlign = 'center';
    const now = performance.now() / 1000;
    for (let i = 0; i < 14; i++) {
      const x = W - ((i * 173 + now * 42) % (W + 80));
      g.globalAlpha = 0.35; g.fillText('🫧', x, 40 + ((i * 97) % (H - 90))); g.globalAlpha = 1;
    }
    for (let i = 0; i < 9; i++) {
      const x = W - ((i * 211 + now * 95) % (W + 120));
      g.fillText(i % 2 ? '🪸' : '🌿', x, H - 12);
    }
    const emoji: Record<Enemy['kind'], string> = { fish: '🐠', seahorse: '🦄', jelly: '🪼', crab: '🦀', boss: '🐋' };
    for (const e of cur.enemies) {
      g.font = e.kind === 'boss' ? '118px serif' : e.kind === 'crab' ? '48px serif' : '42px serif';
      g.save(); g.translate(e.x, e.y); g.scale(-1, 1);
      g.fillText(emoji[e.kind], 0, e.kind === 'boss' ? 42 : 15);
      g.restore();
      if (e.kind === 'boss') {
        g.fillStyle = '#00000088'; g.fillRect(e.x - 70, e.y - 86, 140, 13);
        g.fillStyle = '#ef4444'; g.fillRect(e.x - 68, e.y - 84, 136 * Math.max(0, e.hp) / (60 + cur.stage * 25), 9);
      }
    }
    g.font = '30px serif';
    for (const cap of cur.capsules) g.fillText('🔫', cap.x, cap.y + 10);
    for (const b of cur.bullets) {
      g.fillStyle = b.foe ? '#f472b6' : '#fde047';
      g.beginPath(); g.arc(b.x, b.y, b.foe ? 6 : 5, 0, Math.PI * 2); g.fill();
    }
    if (!(cur.inv > 0 && Math.floor(cur.inv * 12) % 2)) {
      g.font = '52px serif';
      g.fillText('🚤', cur.x, cur.y + 18);
      g.font = '24px serif'; g.fillText('🐟', cur.x + 8, cur.y - 22);
    }
    g.textAlign = 'left';
  };
  useEffect(draw);

  const press = (key: string, down: boolean) => { if (down) s.keys.add(key); else s.keys.delete(key); };
  const pad = (label: string, key: string) => (
    <button type="button" className="btn-secondary" onPointerDown={() => press(key, true)} onPointerUp={() => press(key, false)} onPointerLeave={() => press(key, false)}>{label}</button>
  );
  return (
    <div data-testid="metal-fish-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-weapon={s.weapon}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Kills', `${Math.min(s.kills, 18)}/18`], ['Lives', '🚤'.repeat(Math.max(0, s.lives)) || '—']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow"
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); s.x = ((e.clientX - r.left) / r.width) * W; s.y = ((e.clientY - r.top) / r.height) * H; }}
        onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)} />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {pad('◀', 'arrowleft')}{pad('▲', 'arrowup')}{pad('▼', 'arrowdown')}{pad('▶', 'arrowright')}
        <button type="button" className="btn-primary" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)} onPointerLeave={() => press(' ', false)}>🔫 Fire</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag to swim · hold Space to fire · grab 🔫 capsules to power up.</p>
    </div>
  );
}
