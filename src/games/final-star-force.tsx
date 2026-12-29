import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Final Star Force: vertical shooter with a chargeable Final Buster.
// Tap fire for rapid shots, hold to charge a piercing beam. Grab P
// pods to widen the cannon; clear each sector's quota, then the core.
const W = 720, H = 460;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number;
  foes: Ent[]; shots: Ent[]; ebullets: Ent[]; pods: Ent[];
  score: number; lives: number; power: number; charge: number; stage: number; kills: number; quota: number;
  msg: string; invuln: number; fireCd: number; spawnT: number; boss: Ent | null; scroll: number;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function fresh(stage = 1, score = 0, lives = 3): S {
  return {
    phase: 'play', x: W / 2, y: H - 70, foes: [], shots: [], ebullets: [], pods: [],
    score, lives, power: 1, charge: 0, stage, kills: 0, quota: 14 + stage * 4,
    invuln: 1.5, fireCd: 0, spawnT: 0.3, boss: null, scroll: 0,
    msg: `Sector ${stage}: destroy ${14 + stage * 4} craft. Hold Space to charge the Final Buster!`,
  };
}
export default function FinalStarForce() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef<Set<string>>(new Set());
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('final-star-force');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      keys.current.add(e.key.toLowerCase());
      if (e.key === ' ' && sRef.current.phase !== 'play') start();
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.key.toLowerCase());
      if (e.key === ' ') {
        const cur = sRef.current;
        if (cur.phase === 'play' && cur.charge > 0.35) {
          cur.shots.push({ x: cur.x, y: cur.y - 30, vx: 0, vy: -620, hp: Math.round(cur.charge * 6), kind: 'buster', t: 0 });
          sfx.hit();
          cur.msg = `💥 Final Buster unleashed — piercing power ${Math.round(cur.charge * 6)}!`;
        }
        cur.charge = 0;
      }
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    const ax = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    const ay = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
    cur.x = Math.max(30, Math.min(W - 30, cur.x + ax * 340 * dt));
    cur.y = Math.max(120, Math.min(H - 36, cur.y + ay * 300 * dt));
    cur.scroll += 130 * dt;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireCd -= dt;
    if (k.has(' ') || k.has('z')) {
      cur.charge = Math.min(1, cur.charge + dt * 0.85);
      if (cur.fireCd <= 0 && cur.charge < 0.35) {
        cur.fireCd = 0.15;
        const spreads = cur.power === 1 ? [0] : cur.power === 2 ? [-40, 40] : cur.power === 3 ? [-90, 0, 90] : [-140, -45, 45, 140];
        for (const vx of spreads) cur.shots.push({ x: cur.x, y: cur.y - 26, vx, vy: -520, hp: 1, kind: 'shot', t: 0 });
        sfx.click();
      }
    }
    if (!cur.boss && cur.kills >= cur.quota) {
      cur.boss = { x: W / 2, y: 84, vx: 90, vy: 0, hp: 26 + cur.stage * 10, kind: 'core', t: 0 };
      cur.msg = '🛸 Sector CORE online! Charge the Final Buster and pierce it!';
      sfx.over();
    }
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = rnd(0.55, 1.05) / (1 + cur.stage * 0.1);
      const kinds = ['fighter', 'weaver', 'carrier', 'fighter'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const bx = rnd(60, W - 60);
      const n = kind === 'fighter' ? 3 : 1;
      for (let i = 0; i < n; i++) cur.foes.push({ x: bx + (i - 1) * 52, y: -36 - i * 8, vx: 0, vy: rnd(95, 135), hp: kind === 'carrier' ? 4 : 1, kind, t: rnd(0, 6) });
    }
    const hurt = () => {
      if (cur.invuln > 0) return;
      cur.lives--; cur.invuln = 2; cur.power = Math.max(1, cur.power - 1); sfx.hit();
      cur.msg = cur.lives > 0 ? `💥 Ship hit! ${cur.lives} lives left, cannon powered down.` : '💀 Final Star Force falls.';
      if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); }
    };
    for (const f of cur.foes) {
      f.t += dt; f.y += f.vy * dt;
      if (f.kind === 'weaver') f.x += Math.sin(f.t * 4.2) * 150 * dt;
      if (Math.random() < dt * (0.25 + cur.stage * 0.05)) {
        const dx = cur.x - f.x, dy = cur.y - f.y, d = Math.hypot(dx, dy) || 1;
        cur.ebullets.push({ x: f.x, y: f.y + 16, vx: (dx / d) * 175, vy: (dy / d) * 175, hp: 1, kind: 'eb', t: 0 });
      }
      if (Math.hypot(f.x - cur.x, f.y - cur.y) < 36) { f.hp = 0; hurt(); }
    }
    if (cur.boss) {
      const b = cur.boss; b.t += dt;
      b.x += b.vx * dt; if (b.x < 110 || b.x > W - 110) b.vx *= -1;
      if (Math.random() < dt * 2.2) {
        for (const vx of [-120, -40, 40, 120]) cur.ebullets.push({ x: b.x, y: b.y + 34, vx, vy: 215, hp: 1, kind: 'eb', t: 0 });
      }
    }
    cur.shots.forEach((sh) => { sh.x += sh.vx * dt; sh.y += sh.vy * dt; });
    cur.ebullets.forEach((b) => { b.x += b.vx * dt; b.y += b.vy * dt; });
    cur.pods.forEach((p) => { p.y += 95 * dt; });
    for (const sh of cur.shots) {
      const pierce = sh.kind === 'buster';
      for (const f of cur.foes) if (f.hp > 0 && Math.hypot(sh.x - f.x, sh.y - f.y) < (pierce ? 44 : 28)) {
        f.hp -= pierce ? 3 : 1;
        if (!pierce) sh.hp = 0;
        if (f.hp <= 0) {
          cur.kills++; cur.score += f.kind === 'carrier' ? 400 : 150; sfx.hit();
          if (f.kind === 'carrier') cur.pods.push({ x: f.x, y: f.y, vx: 0, vy: 0, hp: 1, kind: 'pod', t: 0 });
        } else sfx.hit();
        if (!pierce) break;
      }
      if (cur.boss && sh.hp > 0 && Math.abs(sh.x - cur.boss.x) < (pierce ? 70 : 62) && Math.abs(sh.y - cur.boss.y) < 48) {
        cur.boss.hp -= pierce ? sh.hp : 1;
        sh.hp = 0; sfx.hit();
        if (cur.boss.hp <= 0) {
          cur.score += 3000; const ns = cur.stage + 1;
          sRef.current = fresh(ns, cur.score, Math.min(5, cur.lives + 1));
          sRef.current.msg = `🎉 Core destroyed! Sector ${ns} — bonus life, faster squadrons.`;
          sfx.win(); draw(); sync(); return;
        }
      }
    }
    for (const b of cur.ebullets) if (Math.hypot(b.x - cur.x, b.y - cur.y) < 24) { b.hp = 0; hurt(); }
    for (const p of cur.pods) if (Math.hypot(p.x - cur.x, p.y - cur.y) < 38) {
      p.hp = 0; cur.power = Math.min(4, cur.power + 1); cur.score += 200; sfx.score();
      cur.msg = `⚡ Cannon power ${cur.power}/4!`;
    }
    cur.foes = cur.foes.filter((f) => f.hp > 0 && f.y < H + 50);
    cur.shots = cur.shots.filter((sh) => sh.hp > 0 && sh.y > -60);
    cur.ebullets = cur.ebullets.filter((b) => b.hp > 0 && b.y < H + 30 && b.x > -30 && b.x < W + 30);
    cur.pods = cur.pods.filter((p) => p.hp > 0 && p.y < H + 30);
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#0b1026'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c7d2fe';
    for (let i = 0; i < 80; i++) g.fillRect((i * 113) % W, (i * 71 + cur.scroll * (0.5 + (i % 3) * 0.4)) % H, 2, 2);
    g.textAlign = 'center';
    for (const f of cur.foes) { g.font = '40px serif'; g.fillText(f.kind === 'carrier' ? '🛸' : f.kind === 'weaver' ? '👾' : '🛩️', f.x, f.y + 13); }
    for (const p of cur.pods) { g.font = '30px serif'; g.fillText('⚡', p.x, p.y + 10); }
    g.fillStyle = '#f472b6';
    for (const b of cur.ebullets) { g.beginPath(); g.arc(b.x, b.y, 5, 0, 7); g.fill(); }
    for (const sh of cur.shots) {
      if (sh.kind === 'buster') { g.font = '44px serif'; g.fillText('☄️', sh.x, sh.y); }
      else { g.fillStyle = '#fde047'; g.fillRect(sh.x - 3, sh.y - 12, 6, 16); }
    }
    if (cur.boss) {
      g.font = '110px serif'; g.fillText('🛸', cur.boss.x, cur.boss.y + 36);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(cur.boss.x - 80, cur.boss.y - 58, 160, 12);
      g.fillStyle = '#ef4444'; g.fillRect(cur.boss.x - 80, cur.boss.y - 58, 160 * Math.max(0, cur.boss.hp / (26 + cur.stage * 10)), 12);
    }
    if (cur.invuln <= 0 || Math.floor(cur.invuln * 8) % 2 === 0) {
      g.font = '52px serif'; g.fillText('🚀', cur.x, cur.y + 17);
      if (cur.charge > 0.05) {
        g.strokeStyle = cur.charge > 0.35 ? '#facc15' : '#38bdf8'; g.lineWidth = 4;
        g.beginPath(); g.arc(cur.x, cur.y, 26 + cur.charge * 26, 0, Math.PI * 2 * cur.charge); g.stroke();
      }
    }
    g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.textAlign = 'left';
    g.fillText(cur.boss ? 'CORE!' : `Kills ${cur.kills}/${cur.quota}`, 14, 26);
    g.textAlign = 'right'; g.fillText(`⚡ Power ${cur.power}/4`, W - 14, 26);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const touch = (key: string, down: boolean) => {
    if (down) keys.current.add(key);
    else {
      keys.current.delete(key);
      if (key === ' ') window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    }
  };
  return (
    <div data-testid="final-star-force-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-power={s.power} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Lives', s.lives], ['⚡ Power', `${s.power}/4`], ['Sector', s.stage], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Final Star Force game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Launch</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Fly again</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {[['arrowleft', '◀'], ['arrowup', '▲'], ['arrowdown', '▼'], ['arrowright', '▶']].map(([key, label]) => (
          <button key={key} type="button" className="btn-secondary !px-5 !py-3" aria-label={`Move ${label}`}
            onPointerDown={() => touch(key, true)} onPointerUp={() => touch(key, false)} onPointerLeave={() => touch(key, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary !px-7 !py-3" aria-label="Fire hold to charge"
          onPointerDown={() => touch(' ', true)} onPointerUp={() => touch(' ', false)} onPointerLeave={() => touch(' ', false)}>🔫 Fire / hold = Buster</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows fly · tap Space rapid fire · HOLD Space then release for the piercing Final Buster ☄️</p>
    </div>
  );
}
