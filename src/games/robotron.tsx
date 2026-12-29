import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Robotron: twin-stick arena. WASD moves, arrow keys fire (8-way).
// Rescue the last human family (Mommy, Daddy, Mikey) for escalating
// 1000..5000 bonuses. Grunts swarm, hulks are indestructible and kill
// family, spheroids spawn enforcers, brains prog family into progs,
// tanks fire bouncing shells, electrodes are lethal litter.
const W = 720, H = 500;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; hp: number; t: number; name?: string }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const FAMILY = [['👩', 'Mommy'], ['👨', 'Daddy'], ['🧒', 'Mikey']] as const;

export default function Robotron() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef({
    phase: 'ready' as 'ready' | 'play' | 'paused' | 'over',
    px: W / 2, py: H / 2, bots: [] as Ent[], family: [] as Ent[], bullets: [] as Ent[], shells: [] as Ent[],
    score: 0, lives: 3, wave: 1, rescued: 0, rescueChain: 0, kills: 0, fireT: 0, invuln: 0,
    keys: new Set<string>(), moveTouch: null as { x: number; y: number } | null, fireTouch: null as { x: number; y: number } | null,
    msg: 'WASD move · Arrow keys fire. Save the last human family!',
  });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('robotron');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const startWave = (wave: number) => {
    const cur = sRef.current;
    cur.wave = wave; cur.bullets = []; cur.shells = []; cur.invuln = 1.6; cur.rescueChain = 0;
    cur.px = W / 2; cur.py = H / 2;
    const far = () => { let x = 0, y = 0; do { x = rnd(36, W - 36); y = rnd(36, H - 36); } while (Math.hypot(x - cur.px, y - cur.py) < 180); return { x, y }; };
    cur.bots = [];
    for (let i = 0; i < 8 + wave * 3; i++) cur.bots.push({ ...far(), vx: 0, vy: 0, kind: 'grunt', hp: 1, t: rnd(0, 2) });
    for (let i = 0; i < Math.min(2 + wave, 8); i++) cur.bots.push({ ...far(), vx: 0, vy: 0, kind: 'electrode', hp: 1, t: 0 });
    for (let i = 0; i < Math.min(1 + Math.floor(wave / 2), 5); i++) cur.bots.push({ ...far(), vx: 0, vy: 0, kind: 'hulk', hp: 999, t: 0 });
    if (wave >= 2) for (let i = 0; i < Math.min(wave, 5); i++) cur.bots.push({ ...far(), vx: rnd(-60, 60), vy: rnd(-60, 60), kind: 'spheroid', hp: 1, t: rnd(1, 2.4) });
    if (wave >= 3) for (let i = 0; i < Math.min(wave - 1, 5); i++) cur.bots.push({ ...far(), vx: 0, vy: 0, kind: 'brain', hp: 2, t: rnd(1, 2) });
    if (wave >= 4) for (let i = 0; i < Math.min(wave - 2, 5); i++) cur.bots.push({ ...far(), vx: 0, vy: 0, kind: 'tank', hp: 2, t: rnd(1.2, 2.4) });
    cur.family = Array.from({ length: 3 + Math.min(4, wave) }, (_, i) => ({ ...far(), vx: 0, vy: 0, kind: 'family', hp: 1, t: rnd(0, 3), name: FAMILY[i % 3][1] }));
    cur.msg = `Wave ${wave} — destroy every robot, rescue ${cur.family.length} family members!`;
  };
  const start = () => {
    const cur = sRef.current;
    cur.score = 0; cur.lives = 3; cur.rescued = 0; cur.kills = 0; cur.keys.clear();
    startWave(1); cur.phase = 'play'; sync();
  };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      if (e.key === ' ' && (sRef.current.phase === 'ready' || sRef.current.phase === 'over')) start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireT -= dt;
    let mx = (cur.keys.has('d') ? 1 : 0) - (cur.keys.has('a') ? 1 : 0);
    let my = (cur.keys.has('s') ? 1 : 0) - (cur.keys.has('w') ? 1 : 0);
    if (cur.moveTouch) { mx = cur.moveTouch.x; my = cur.moveTouch.y; }
    const ml = Math.hypot(mx, my);
    if (ml > 0.1) { cur.px += (mx / Math.max(1, ml)) * 275 * dt; cur.py += (my / Math.max(1, ml)) * 275 * dt; }
    cur.px = Math.max(20, Math.min(W - 20, cur.px)); cur.py = Math.max(20, Math.min(H - 20, cur.py));
    let fx = (cur.keys.has('ArrowRight') ? 1 : 0) - (cur.keys.has('ArrowLeft') ? 1 : 0);
    let fy = (cur.keys.has('ArrowDown') ? 1 : 0) - (cur.keys.has('ArrowUp') ? 1 : 0);
    if (cur.fireTouch && Math.hypot(cur.fireTouch.x, cur.fireTouch.y) > 0.3) { fx = cur.fireTouch.x; fy = cur.fireTouch.y; }
    const fl = Math.hypot(fx, fy);
    if (fl > 0.1 && cur.fireT <= 0) {
      cur.bullets.push({ x: cur.px + (fx / fl) * 18, y: cur.py + (fy / fl) * 18, vx: (fx / fl) * 600, vy: (fy / fl) * 600, kind: 'b', hp: 1, t: 0 });
      cur.fireT = 0.12; beep(880, 0.03, 'square', 0.018);
    }
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    cur.bullets = cur.bullets.filter((b) => b.x > 6 && b.x < W - 6 && b.y > 6 && b.y < H - 6);
    for (const sh of cur.shells) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (sh.x < 16 || sh.x > W - 16) sh.vx *= -1;
      if (sh.y < 16 || sh.y > H - 16) sh.vy *= -1;
      sh.x = Math.max(14, Math.min(W - 14, sh.x)); sh.y = Math.max(14, Math.min(H - 14, sh.y));
    }
    const chase = (e: Ent, tx: number, ty: number, speed: number, wob = 0) => {
      const dx = tx - e.x, dy = ty - e.y; const l = Math.hypot(dx, dy) || 1;
      const w = Math.sin(performance.now() / 280 + e.x * 0.05) * wob;
      e.x += ((dx / l) + (-dy / l) * w) * speed * dt;
      e.y += ((dy / l) + (dx / l) * w) * speed * dt;
    };
    // family wander; progs chase you
    for (const f of cur.family) {
      f.t -= dt;
      if (f.kind === 'prog') chase(f, cur.px, cur.py, 95, 0.3);
      else {
        if (f.t <= 0) { f.t = rnd(0.7, 1.8); const a = rnd(0, Math.PI * 2); f.vx = Math.cos(a) * 42; f.vy = Math.sin(a) * 42; }
        f.x += f.vx * dt; f.y += f.vy * dt;
        if (f.x < 24 || f.x > W - 24) f.vx *= -1;
        if (f.y < 24 || f.y > H - 24) f.vy *= -1;
        f.x = Math.max(22, Math.min(W - 22, f.x)); f.y = Math.max(22, Math.min(H - 22, f.y));
      }
    }
    const spawned: Ent[] = [];
    for (const r of cur.bots) {
      if (r.kind === 'grunt') chase(r, cur.px, cur.py, 52 + cur.wave * 4, 0.22);
      else if (r.kind === 'enforcer') chase(r, cur.px, cur.py, 96 + cur.wave * 4, 0.65);
      else if (r.kind === 'hulk') {
        const target = cur.family.find((f) => f.kind === 'family');
        if (target) chase(r, target.x, target.y, 50); else chase(r, cur.px, cur.py, 50);
      } else if (r.kind === 'spheroid') {
        r.x += r.vx * dt; r.y += r.vy * dt;
        if (r.x < 30 || r.x > W - 30) r.vx *= -1;
        if (r.y < 30 || r.y > H - 30) r.vy *= -1;
        r.t -= dt;
        if (r.t <= 0) { r.t = rnd(1.6, 2.8); spawned.push({ x: r.x, y: r.y, vx: 0, vy: 0, kind: 'enforcer', hp: 1, t: 0 }); }
      } else if (r.kind === 'brain') {
        const target = cur.family.find((f) => f.kind === 'family');
        if (target) chase(r, target.x, target.y, 82, 0.25); else chase(r, cur.px, cur.py, 82, 0.25);
        r.t -= dt;
        if (r.t <= 0) { r.t = rnd(2.2, 3.4); spawned.push({ x: r.x, y: r.y, vx: 0, vy: 0, kind: 'cruise', hp: 1, t: 0 }); }
      } else if (r.kind === 'cruise') chase(r, cur.px, cur.py, 128, 0.5);
      else if (r.kind === 'tank') {
        chase(r, cur.px, cur.py, 42, 0.15);
        r.t -= dt;
        if (r.t <= 0) {
          r.t = rnd(2.4, 3.6);
          const dx = cur.px - r.x, dy = cur.py - r.y; const l = Math.hypot(dx, dy) || 1;
          cur.shells.push({ x: r.x, y: r.y, vx: (dx / l) * 165, vy: (dy / l) * 165, kind: 'shell', hp: 1, t: 0 });
          beep(220, 0.09, 'square', 0.03);
        }
      }
      r.x = Math.max(18, Math.min(W - 18, r.x)); r.y = Math.max(18, Math.min(H - 18, r.y));
    }
    cur.bots.push(...spawned);
    // bullets vs bots / family (friendly fire kills family!)
    const deadBots = new Set<Ent>(); const deadBullets = new Set<Ent>(); const deadFamily = new Set<Ent>();
    for (const b of cur.bullets) {
      for (const r of cur.bots) {
        if (deadBots.has(r)) continue;
        if (Math.hypot(b.x - r.x, b.y - r.y) < 17) {
          deadBullets.add(b);
          if (r.kind === 'hulk') { beep(160, 0.05, 'square', 0.025); break; }
          r.hp--;
          if (r.hp <= 0) {
            deadBots.add(r); cur.kills++;
            cur.score += r.kind === 'grunt' ? 100 : r.kind === 'electrode' ? 25 : r.kind === 'spheroid' ? 1000 : r.kind === 'brain' ? 500 : r.kind === 'tank' ? 500 : 200;
            sfx.eat();
          }
          break;
        }
      }
      if (deadBullets.has(b)) continue;
      for (const f of cur.family) {
        if (f.kind === 'family' && Math.hypot(b.x - f.x, b.y - f.y) < 15) {
          deadBullets.add(b); deadFamily.add(f);
          cur.msg = `💥 You shot ${f.name}! Watch your fire!`; sfx.hit(); break;
        }
      }
    }
    cur.bullets = cur.bullets.filter((b) => !deadBullets.has(b));
    cur.bots = cur.bots.filter((r) => !deadBots.has(r));
    cur.family = cur.family.filter((f) => !deadFamily.has(f));
    // hulks kill family, brains prog them
    for (const r of cur.bots) {
      for (const f of cur.family) {
        if (f.kind !== 'family') continue;
        if (r.kind === 'hulk' && Math.hypot(r.x - f.x, r.y - f.y) < 22) {
          deadFamily.add(f); cur.msg = `🦍 A hulk crushed ${f.name}!`; sfx.hit();
        } else if (r.kind === 'brain' && Math.hypot(r.x - f.x, r.y - f.y) < 22) {
          f.kind = 'prog'; cur.msg = `🧠 ${f.name} was progged — now it hunts you!`; sfx.hit();
        }
      }
    }
    cur.family = cur.family.filter((f) => !deadFamily.has(f));
    // rescue / prog touch
    for (const f of [...cur.family]) {
      if (Math.hypot(cur.px - f.x, cur.py - f.y) < 26) {
        if (f.kind === 'family') {
          cur.family = cur.family.filter((x) => x !== f);
          cur.rescued++; cur.rescueChain++;
          const bonus = Math.min(5000, cur.rescueChain * 1000);
          cur.score += bonus;
          cur.msg = `❤️ ${f.name} rescued! +${bonus}`; sfx.score();
        }
      }
    }
    // player death
    const hitBy = cur.invuln <= 0 && (
      cur.bots.some((r) => Math.hypot(cur.px - r.x, cur.py - r.y) < 24) ||
      cur.shells.some((sh) => Math.hypot(cur.px - sh.x, cur.py - sh.y) < 18) ||
      cur.family.some((f) => f.kind === 'prog' && Math.hypot(cur.px - f.x, cur.py - f.y) < 24));
    if (hitBy) {
      cur.lives--; sfx.over();
      if (cur.lives <= 0) {
        cur.phase = 'over'; submit(cur.score);
        cur.msg = `💀 The robots win. Score ${cur.score}, wave ${cur.wave}, rescued ${cur.rescued}.`;
      } else {
        cur.px = W / 2; cur.py = H / 2; cur.invuln = 2; cur.rescueChain = 0; cur.shells = [];
        cur.msg = `💥 Destroyed! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`;
      }
    } else if (!cur.bots.some((r) => r.kind !== 'hulk')) {
      cur.score += 500;
      if (cur.wave % 3 === 0) { cur.lives++; cur.msg = 'Wave clear! Bonus life!'; }
      startWave(cur.wave + 1); sfx.win();
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#111827'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(244,114,182,0.16)';
    for (let x = 0; x <= W; x += 36) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += 36) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.strokeStyle = '#ec4899'; g.lineWidth = 5; g.strokeRect(4, 4, W - 8, H - 8);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const f of cur.family) {
      g.font = '26px serif';
      g.fillText(f.kind === 'prog' ? '🧟' : f.name === 'Mommy' ? '👩' : f.name === 'Daddy' ? '👨' : '🧒', f.x, f.y);
    }
    for (const r of cur.bots) {
      g.font = r.kind === 'hulk' ? '36px serif' : '27px serif';
      g.fillText(r.kind === 'grunt' ? '🤖' : r.kind === 'hulk' ? '🦍' : r.kind === 'electrode' ? '⚡' : r.kind === 'spheroid' ? '🔮' : r.kind === 'brain' ? '🧠' : r.kind === 'tank' ? '🛡️' : r.kind === 'cruise' ? '🚀' : '👾', r.x, r.y);
    }
    g.fillStyle = '#fde68a';
    for (const b of cur.bullets) { g.beginPath(); g.arc(b.x, b.y, 4, 0, 7); g.fill(); }
    g.fillStyle = '#f87171';
    for (const sh of cur.shells) { g.beginPath(); g.arc(sh.x, sh.y, 7, 0, 7); g.fill(); }
    if (cur.phase === 'play' && (cur.invuln <= 0 || Math.floor(performance.now() / 110) % 2 === 0)) {
      g.font = '32px serif'; g.fillText('🦸', cur.px, cur.py);
    }
    if (cur.phase === 'ready' || cur.phase === 'over') {
      g.fillStyle = 'rgba(0,0,0,0.62)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = '900 40px sans-serif';
      g.fillText(cur.phase === 'ready' ? '🤖 ROBOTRON' : 'GAME OVER', W / 2, H / 2 - 26);
      g.font = '600 18px sans-serif';
      g.fillText(cur.phase === 'ready' ? 'Save the last human family!' : `Score ${cur.score} · Wave ${cur.wave} · Rescued ${cur.rescued}`, W / 2, H / 2 + 16);
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (label: string, set: (v: { x: number; y: number } | null) => void, v: { x: number; y: number }) => (
    <button type="button" aria-label={label} className="btn-secondary !px-3 !py-2.5"
      onPointerDown={(e) => { e.preventDefault(); set(v); }}
      onPointerUp={() => set(null)} onPointerLeave={() => set(null)} onPointerCancel={() => set(null)}>{label}</button>
  );
  return (
    <div data-testid="robotron-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-wave={s.wave} data-rescued={s.rescued} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['Wave', s.wave], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Rescued', s.rescued], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-pink-50 px-4 py-2 text-sm font-medium dark:bg-pink-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Robotron arena" />
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary absolute left-1/2 top-[62%] -translate-x-1/2 !px-8 !py-3" onClick={start}>{s.phase === 'ready' ? '▶ Save the family' : 'Play again ▶'}</button>}
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="text-center">
          <div className="mb-1 text-xs font-bold opacity-60">MOVE</div>
          <div className="flex gap-1">
            {pad('◀', (v) => { sRef.current.moveTouch = v; }, { x: -1, y: 0 })}
            <div className="flex flex-col gap-1">
              {pad('▲', (v) => { sRef.current.moveTouch = v; }, { x: 0, y: -1 })}
              {pad('▼', (v) => { sRef.current.moveTouch = v; }, { x: 0, y: 1 })}
            </div>
            {pad('▶', (v) => { sRef.current.moveTouch = v; }, { x: 1, y: 0 })}
          </div>
        </div>
        <div className="text-center">
          <div className="mb-1 text-xs font-bold opacity-60">FIRE</div>
          <div className="flex gap-1">
            {pad('◀', (v) => { sRef.current.fireTouch = v; }, { x: -1, y: 0 })}
            <div className="flex flex-col gap-1">
              {pad('▲', (v) => { sRef.current.fireTouch = v; }, { x: 0, y: -1 })}
              {pad('▼', (v) => { sRef.current.fireTouch = v; }, { x: 0, y: 1 })}
            </div>
            {pad('▶', (v) => { sRef.current.fireTouch = v; }, { x: 1, y: 0 })}
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">WASD move · arrows fire. Family rescues chain 1000→5000. Hulks cannot be shot — and your bullets can kill family, so aim carefully!</p>
    </div>
  );
}
