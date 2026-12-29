import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Bio Ship: R-Type-style horizontal shooter. Your Force pod docks to
// the nose (invincible shield + firepower), launches forward with X,
// and a held charge shot melts armour. Organic cavern, core boss.
interface Foe { x: number; y: number; hp: number; kind: 'bug' | 'turret' | 'carrier' | 'spitter'; t: number; }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; score: number; lives: number; stage: number;
  dist: number; foes: Foe[]; shots: { x: number; y: number; dx: number; dy: number; big: boolean }[];
  foeShots: { x: number; y: number; dx: number; dy: number }[];
  force: { mode: 'docked' | 'free' | 'return'; x: number; y: number };
  charge: number; charging: boolean; spawnT: number; fireT: number; boss: number; bossHp: number; hurtT: number; msg: string;
}
const fresh = (): S => ({ phase: 'ready', x: 110, y: 220, score: 0, lives: 3, stage: 1, dist: 0,
  foes: [], shots: [], foeShots: [], force: { mode: 'docked', x: 150, y: 220 },
  charge: 0, charging: false, spawnT: 0, fireT: 0, boss: 0, bossHp: 0, hurtT: 0,
  msg: 'Charge shot: hold Space, release for a mega beam! X launches/recalls the Force pod.' });
export default function BioShip() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('bio-ship');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      const cur = sRef.current;
      if (e.key.toLowerCase() === 'x' && cur.phase === 'play') {
        if (cur.force.mode === 'docked') { cur.force.mode = 'free'; cur.msg = '🔮 Force launched! It blocks bullets and rams foes.'; }
        else cur.force.mode = 'return';
        sfx.click();
      }
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase());
      const cur = sRef.current;
      if (e.key === ' ' && cur.phase === 'play' && cur.charging) {
        cur.charging = false;
        if (cur.charge > 0.35) {
          cur.shots.push({ x: cur.x + 30, y: cur.y, dx: 560, dy: 0, big: true });
          cur.msg = '💥 CHARGE BEAM!'; sfx.hit();
        }
        cur.charge = 0;
      }
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S) => {
    if (cur.hurtT > 0) return;
    cur.lives--; cur.hurtT = 1.4; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
    else { cur.x = 110; cur.y = 220; cur.force.mode = 'docked'; cur.msg = `Ship lost! ${cur.lives} left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.hurtT = Math.max(0, cur.hurtT - dt);
    cur.dist += dt * (2.6 + cur.stage * 0.35);
    const sp = 255;
    if (k.has('arrowup') || k.has('w')) cur.y -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.y += sp * dt;
    if (k.has('arrowleft') || k.has('a')) cur.x -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.x += sp * dt;
    cur.x = Math.max(36, Math.min(560, cur.x));
    cur.y = Math.max(56, Math.min(404, cur.y));
    // terrain squeeze
    const gap = 150 - Math.min(46, cur.stage * 7);
    const mid = 230 + Math.sin(cur.dist * 0.55) * 62;
    if (cur.y < mid - gap || cur.y > mid + gap) hurt(cur);
    cur.fireT -= dt;
    if (k.has(' ') || k.has('z')) {
      cur.charging = true; cur.charge = Math.min(1, cur.charge + dt * 0.85);
      if (cur.fireT <= 0) {
        cur.fireT = 0.16;
        cur.shots.push({ x: cur.x + 26, y: cur.y, dx: 620, dy: 0, big: false });
        if (cur.force.mode === 'docked') cur.shots.push({ x: cur.force.x + 18, y: cur.force.y, dx: 620, dy: 0, big: false });
      }
    }
    // force pod
    if (cur.force.mode === 'docked') { cur.force.x = cur.x + 42; cur.force.y = cur.y; }
    else if (cur.force.mode === 'free') {
      cur.force.x = Math.min(650, cur.force.x + dt * 130);
      cur.force.y += (cur.y - cur.force.y) * dt * 3.2;
    } else {
      const dx = cur.x + 42 - cur.force.x, dy = cur.y - cur.force.y;
      const d = Math.hypot(dx, dy) || 1;
      cur.force.x += dx / d * dt * 430; cur.force.y += dy / d * dt * 430;
      if (d < 16) cur.force.mode = 'docked';
    }
    if (cur.dist >= 100 && !cur.boss) { cur.boss = 1; cur.bossHp = 60 + cur.stage * 25; cur.msg = '👁️ BIO-CORE! Ram it with the Force, blast with charge shots!'; }
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = Math.max(0.5, 1.05 - cur.stage * 0.08);
      const roll = Math.random();
      const kind: Foe['kind'] = roll < 0.45 ? 'bug' : roll < 0.68 ? 'turret' : roll < 0.86 ? 'spitter' : 'carrier';
      cur.foes.push({ x: 760, y: 80 + Math.random() * 300, hp: kind === 'carrier' ? 6 : kind === 'turret' ? 3 : 1, kind, t: Math.random() * 6 });
    }
    cur.foes.forEach((f) => {
      f.t += dt;
      f.x -= dt * (f.kind === 'turret' ? 62 : f.kind === 'carrier' ? 46 : 118);
      if (f.kind === 'bug') f.y += Math.sin(f.t * 5) * dt * 95;
      if ((f.kind === 'spitter' || f.kind === 'turret') && Math.random() < dt * 0.55 && f.x < 700) {
        const dx = cur.x - f.x, dy = cur.y - f.y; const d = Math.hypot(dx, dy) || 1;
        cur.foeShots.push({ x: f.x - 16, y: f.y, dx: dx / d * 185, dy: dy / d * 185 });
      }
      if (Math.abs(f.x - cur.force.x) < 34 && Math.abs(f.y - cur.force.y) < 34) {
        f.hp -= dt * 7;
        if (f.hp <= 0) { cur.score += 250; }
      }
      if (Math.abs(f.x - cur.x) < 30 && Math.abs(f.y - cur.y) < 26) hurt(cur);
    });
    cur.foes = cur.foes.filter((f) => f.x > -40 && f.hp > 0);
    cur.shots = cur.shots.filter((sh) => {
      sh.x += sh.dx * dt;
      if (sh.x > 740) return false;
      if (cur.boss && sh.x > 600 && Math.abs(sh.y - 230) < 95) {
        cur.bossHp -= sh.big ? 9 : 1; cur.score += sh.big ? 120 : 20;
        if (cur.bossHp <= 0) {
          cur.boss = 0; cur.stage++; cur.dist = 0; cur.score += 3000; cur.lives = Math.min(5, cur.lives + 1);
          cur.msg = `💥 Bio-core destroyed! Stage ${cur.stage} — cavern narrows!`; sfx.win();
        }
        return false;
      }
      const hit = cur.foes.find((f) => Math.abs(f.x - sh.x) < (sh.big ? 44 : 26) && Math.abs(f.y - sh.y) < (sh.big ? 40 : 24));
      if (hit) {
        hit.hp -= sh.big ? 6 : 1;
        if (hit.hp <= 0) { cur.score += hit.kind === 'carrier' ? 500 : 150; cur.foes = cur.foes.filter((f) => f !== hit); sfx.score(); }
        return !sh.big;
      }
      return true;
    });
    cur.foeShots = cur.foeShots.filter((sh) => {
      sh.x += sh.dx * dt; sh.y += sh.dy * dt;
      if (Math.abs(sh.x - cur.force.x) < 26 && Math.abs(sh.y - cur.force.y) < 26) { cur.score += 10; return false; }
      if (Math.abs(sh.x - cur.x) < 20 && Math.abs(sh.y - cur.y) < 18) { hurt(cur); return false; }
      return sh.x > -30 && sh.y > 0 && sh.y < 460;
    });
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current; const W = 720, H = 460;
    g.fillStyle = '#160a24'; g.fillRect(0, 0, W, H);
    const gap = 150 - Math.min(46, cur.stage * 7);
    for (let x = 0; x < W; x += 18) {
      const d = cur.dist + x / 130;
      const mid = 230 + Math.sin(d * 0.55) * 62;
      g.fillStyle = '#4c1d95';
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 18, 0); g.lineTo(x + 18, mid - gap + Math.sin(x * 0.4) * 7); g.lineTo(x, mid - gap); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(x, H); g.lineTo(x + 18, H); g.lineTo(x + 18, mid + gap + Math.cos(x * 0.35) * 7); g.lineTo(x, mid + gap); g.closePath(); g.fill();
      g.fillStyle = '#a78bfa';
      g.beginPath(); g.arc(x + 9, mid - gap, 3, 0, 7); g.arc(x + 9, mid + gap, 3, 0, 7); g.fill();
    }
    g.textAlign = 'center';
    cur.foes.forEach((f) => {
      g.font = f.kind === 'carrier' ? '52px serif' : '36px serif';
      g.fillText(f.kind === 'bug' ? '🦟' : f.kind === 'turret' ? '🌵' : f.kind === 'spitter' ? '🐙' : '🐋', f.x, f.y + 12);
    });
    if (cur.boss) {
      g.font = '130px serif'; g.fillText('👁️', 655, 275);
      g.fillStyle = '#450a0a'; g.fillRect(575, 120, 150, 12);
      g.fillStyle = '#ef4444'; g.fillRect(575, 120, 150 * Math.max(0, cur.bossHp) / (60 + cur.stage * 25), 12);
    }
    cur.shots.forEach((sh) => {
      if (sh.big) { g.fillStyle = '#67e8f9'; g.fillRect(sh.x - 46, sh.y - 9, 62, 18); g.fillStyle = '#fff'; g.fillRect(sh.x - 46, sh.y - 3, 62, 6); }
      else { g.fillStyle = '#fde047'; g.beginPath(); g.arc(sh.x, sh.y, 4, 0, 7); g.fill(); }
    });
    cur.foeShots.forEach((sh) => { g.fillStyle = '#f472b6'; g.beginPath(); g.arc(sh.x, sh.y, 5, 0, 7); g.fill(); });
    // force pod
    const pulse = 1 + Math.sin(performance.now() / 130) * 0.14;
    g.save(); g.translate(cur.force.x, cur.force.y); g.scale(pulse, pulse);
    g.font = '34px serif'; g.fillText('🔮', 0, 12); g.restore();
    if (!(cur.hurtT > 0 && Math.floor(cur.hurtT * 10) % 2 === 0)) {
      g.font = '42px serif'; g.fillText('🚀', cur.x, cur.y + 14);
      if (cur.charging && cur.charge > 0.1) {
        g.strokeStyle = '#67e8f9'; g.lineWidth = 3 + cur.charge * 5;
        g.beginPath(); g.arc(cur.x + 28, cur.y, 8 + cur.charge * 15, 0, 7); g.stroke();
      }
    }
    // charge bar
    g.fillStyle = 'rgba(2,6,23,.8)'; g.fillRect(12, 12, 210, 30);
    g.fillStyle = '#e2e8f0'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left'; g.fillText('CHARGE', 20, 31);
    g.fillStyle = '#334155'; g.fillRect(86, 21, 124, 11);
    g.fillStyle = cur.charge > 0.35 ? '#22d3ee' : '#64748b'; g.fillRect(86, 21, 124 * cur.charge, 11);
  };
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  const tapForce = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    cur.force.mode = cur.force.mode === 'docked' ? 'free' : 'return'; sync();
  };
  return (
    <div data-testid="bio-ship-board" data-phase={s.phase} data-score={s.score} data-dist={Math.round(s.dist)} data-lives={s.lives} data-force={s.force.mode}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['Distance', `${Math.min(100, Math.round(s.dist))}%`], ['Lives', '🚀'.repeat(Math.max(0, s.lives)) || '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Fly again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'over' ? `👁️ The bio-cavern claims another ship — score ${s.score}, stage ${s.stage}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={460} className="w-full rounded-2xl shadow" aria-label="Bio Ship game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🔥 Fire</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" onClick={tapForce}>🔮 Force</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows fly · hold Space to charge, release for beam · X launch/recall Force pod (blocks bullets).</p>
    </div>
  );
}
