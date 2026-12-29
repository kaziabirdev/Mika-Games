import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Star Viper (Gradius-style): horizontal shooter with the classic power
// meter — collect capsules to advance the meter, press X to buy the lit
// upgrade: Speed, Missile, Double, Laser, Option, Shield. Terrain and a
// core boss per stage.
const W = 720, H = 420;
const POWER = ['SPEED', 'MISSILE', 'DOUBLE', 'LASER', 'OPTION', 'SHIELD'];
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number; shootT: number }
interface S {
  x: number; y: number; score: number; lives: number; stage: number; dist: number;
  foes: Ent[]; shots: Ent[]; ebullets: Ent[]; capsules: Ent[]; keys: Set<string>;
  fireCd: number; spawnT: number; hurtT: number; meter: number; speedLv: number;
  missile: boolean; double: boolean; laser: boolean; options: number; shield: number;
  trail: { x: number; y: number }[]; boss: Ent | null; msg: string; kills: number;
}
function fresh(stage: number, score: number, lives: number, keep?: Partial<S>): S {
  return { x: 90, y: H / 2, score, lives, stage, dist: 0, foes: [], shots: [], ebullets: [], capsules: [],
    keys: new Set(), fireCd: 0, spawnT: 0.5, hurtT: 0, meter: 0, speedLv: keep?.speedLv ?? 0,
    missile: keep?.missile ?? false, double: keep?.double ?? false, laser: keep?.laser ?? false,
    options: keep?.options ?? 0, shield: keep?.shield ?? 0, trail: [], boss: null, kills: 0,
    msg: `Stage ${stage}: collect 🔴 capsules, press X to buy the lit power-up!` };
}
export default function StarViper() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, stage: 1, meter: 0, dist: 0 });
  const { best, submit } = useHighScore('star-viper');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      const s = sRef.current;
      if (!e.repeat && e.key.toLowerCase() === 'x' && phaseRef.current === 'playing' && s.meter > 0) {
        const item = POWER[s.meter - 1];
        if (item === 'SPEED') s.speedLv = Math.min(4, s.speedLv + 1);
        if (item === 'MISSILE') s.missile = true;
        if (item === 'DOUBLE') s.double = true;
        if (item === 'LASER') s.laser = true;
        if (item === 'OPTION') s.options = Math.min(2, s.options + 1);
        if (item === 'SHIELD') s.shield = 3;
        s.msg = `⚡ ${item} equipped!`;
        s.meter = 0; sfx.win();
      }
      s.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && phaseRef.current === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const sp = 235 + s.speedLv * 42;
    if (s.keys.has('arrowleft') || s.keys.has('a')) s.x -= sp * dt;
    if (s.keys.has('arrowright') || s.keys.has('d')) s.x += sp * dt;
    if (s.keys.has('arrowup') || s.keys.has('w')) s.y -= sp * dt;
    if (s.keys.has('arrowdown') || s.keys.has('s')) s.y += sp * dt;
    s.x = Math.max(30, Math.min(W - 120, s.x)); s.y = Math.max(36, Math.min(H - 52, s.y));
    s.trail.unshift({ x: s.x, y: s.y });
    if (s.trail.length > 90) s.trail.pop();
    s.dist += dt * (s.boss ? 0 : 3.6);
    s.fireCd -= dt; s.hurtT = Math.max(0, s.hurtT - dt);
    const optionPos = (i: number) => s.trail[Math.min(s.trail.length - 1, 26 + i * 26)] ?? { x: s.x - 40, y: s.y };
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) {
      const shooters = [{ x: s.x, y: s.y }, ...Array.from({ length: s.options }, (_, i) => optionPos(i))];
      for (const sh of shooters) {
        s.shots.push({ x: sh.x + 24, y: sh.y, vx: s.laser ? 900 : 620, vy: 0, hp: s.laser ? 3 : 1, kind: s.laser ? 'laser' : 'shot', t: 0, shootT: 0 });
        if (s.double) s.shots.push({ x: sh.x + 16, y: sh.y - 8, vx: 480, vy: -300, hp: 1, kind: 'shot', t: 0, shootT: 0 });
        if (s.missile && sh.x === s.x) s.shots.push({ x: sh.x + 6, y: sh.y + 14, vx: 330, vy: 190, hp: 1, kind: 'missile', t: 0, shootT: 0 });
      }
      s.fireCd = s.laser ? 0.24 : 0.17; sfx.click();
    }
    if (!s.boss && s.dist > 82) {
      s.boss = { x: W - 84, y: H / 2, vx: 0, vy: 0, hp: 55 + s.stage * 12, kind: 'boss', t: 0, shootT: 1 };
      s.msg = '⚠️ Core guardian! Its core is the weak point — keep firing!';
    }
    s.spawnT -= dt;
    if (s.spawnT <= 0 && !s.boss) {
      s.spawnT = Math.max(0.5, 1.15 - s.stage * 0.09);
      const roll = Math.random();
      const kind = roll < 0.34 ? 'sine' : roll < 0.62 ? 'turret' : roll < 0.85 ? 'diver' : 'carrier';
      s.foes.push({ x: W + 30, y: kind === 'turret' ? H - 46 : 50 + Math.random() * (H - 130), vx: -(105 + s.stage * 11), vy: 0, hp: kind === 'carrier' ? 8 : kind === 'turret' ? 4 : 2, kind, t: Math.random() * 4, shootT: 1 + Math.random() });
    }
    const hurt = (why: string) => {
      if (s.hurtT > 0) return;
      if (s.shield > 0) { s.shield--; s.hurtT = 1; s.msg = `🛡️ Shield absorbed it! ${s.shield} left.`; sfx.hit(); return; }
      s.lives--; s.hurtT = 1.8; sfx.hit();
      s.missile = false; s.double = false; s.laser = false; s.options = Math.max(0, s.options - 1);
      s.msg = why;
      if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
    };
    // terrain: jagged ceiling/floor
    const ceil = 26 + Math.sin(s.dist * 0.7) * 10;
    const floor = H - 34 + Math.cos(s.dist * 0.6) * 10;
    if (s.y < ceil + 16 || s.y > floor - 16) hurt('💥 Terrain scrape! Stay in the corridor.');
    for (const f of s.foes) {
      f.t += dt; f.x += f.vx * dt;
      if (f.kind === 'sine') f.y += Math.sin(f.t * 3.4) * 170 * dt;
      if (f.kind === 'diver') f.y += Math.sign(s.y - f.y) * 95 * dt;
      f.shootT -= dt;
      if (f.shootT <= 0 && f.x < W - 20 && f.x > s.x + 40) {
        f.shootT = Math.max(1, 2.1 - s.stage * 0.14);
        const dx = s.x - f.x, dy = s.y - f.y, m = Math.hypot(dx, dy) || 1;
        s.ebullets.push({ x: f.x - 14, y: f.y, vx: dx / m * 225, vy: dy / m * 225, hp: 1, kind: 'eb', t: 0, shootT: 0 });
      }
      if (Math.abs(f.x - s.x) < 32 && Math.abs(f.y - s.y) < 30) { f.hp = 0; hurt('💥 Collision!'); }
    }
    if (s.boss) {
      const b = s.boss; b.t += dt; b.y = H / 2 + Math.sin(b.t * 0.75) * 105;
      b.shootT -= dt;
      if (b.shootT <= 0) {
        b.shootT = 0.95;
        for (const a of [-0.32, 0, 0.32]) {
          const dx = s.x - b.x, dy = s.y - b.y, m = Math.hypot(dx, dy) || 1;
          const ca = Math.cos(a), sa = Math.sin(a);
          s.ebullets.push({ x: b.x - 40, y: b.y, vx: (dx / m * ca - dy / m * sa) * 245, vy: (dx / m * sa + dy / m * ca) * 245, hp: 1, kind: 'eb', t: 0, shootT: 0 });
        }
      }
    }
    for (const p of s.shots) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'missile' && p.y > floor - 14) { p.y = floor - 14; p.vy = 0; }
      for (const f of s.foes) {
        if (Math.abs(f.x - p.x) < 26 && Math.abs(f.y - p.y) < 26) {
          if (p.kind !== 'laser') p.hp = 0; else p.hp--;
          f.hp -= p.kind === 'laser' ? 2 : 1;
          if (f.hp <= 0) {
            s.kills++; s.score += f.kind === 'carrier' ? 500 : 100; sfx.score();
            if (f.kind === 'carrier' || Math.random() < 0.24) s.capsules.push({ x: f.x, y: f.y, vx: -95, vy: 0, hp: 1, kind: 'capsule', t: 0, shootT: 0 });
          }
          break;
        }
      }
      if (p.hp > 0 && s.boss && Math.abs(s.boss.x - p.x) < 50 && Math.abs(s.boss.y - p.y) < 58) {
        if (p.kind !== 'laser') p.hp = 0; else p.hp--;
        s.boss.hp -= p.kind === 'laser' ? 2 : 1; s.score += 20;
        if (s.boss.hp <= 0) {
          const next = fresh(s.stage + 1, s.score + 2500, s.lives, s);
          next.msg = `🎉 Core destroyed! +2500. Stage ${s.stage + 1} — power-ups kept!`;
          sRef.current = next; sfx.win();
          setHud({ score: next.score, lives: next.lives, stage: next.stage, meter: 0, dist: 0 });
          draw(); return;
        }
      }
    }
    s.shots = s.shots.filter((p) => p.hp > 0 && p.x < W + 30 && p.y > -20 && p.y < H + 20);
    s.foes = s.foes.filter((f) => f.hp > 0 && f.x > -50);
    for (const c of s.capsules) {
      c.x += c.vx * dt;
      if (Math.abs(c.x - s.x) < 36 && Math.abs(c.y - s.y) < 36) {
        c.hp = 0; s.meter = Math.min(6, s.meter + 1); s.score += 30;
        s.msg = `🔴 Capsule! Meter lights ${POWER[s.meter - 1]} — press X to buy, or collect more.`;
        sfx.score();
      }
    }
    s.capsules = s.capsules.filter((c) => c.hp > 0 && c.x > -40);
    for (const b of s.ebullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.abs(b.x - s.x) < 20 && Math.abs(b.y - s.y) < 20) { b.hp = 0; hurt('💥 Hit! Weapons lost — rebuild with capsules.'); }
    }
    s.ebullets = s.ebullets.filter((b) => b.hp > 0 && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20);
    setHud({ score: s.score, lives: Math.max(0, s.lives), stage: s.stage, meter: s.meter, dist: Math.min(100, Math.round(s.dist)) });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    g.fillStyle = '#020617'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff55';
    for (let i = 0; i < 70; i++) g.fillRect(((i * 83 - performance.now() / 8) % W + W) % W, (i * 47) % H, 2, 2);
    g.fillStyle = '#713f12';
    g.beginPath(); g.moveTo(0, 0);
    for (let x = 0; x <= W; x += 36) g.lineTo(x, 26 + Math.sin((s.dist + x / 90) * 0.7) * 10);
    g.lineTo(W, 0); g.fill();
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 36) g.lineTo(x, H - 34 + Math.cos((s.dist + x / 90) * 0.6) * 10);
    g.lineTo(W, H); g.fill();
    g.font = '30px serif'; g.textAlign = 'center';
    for (const c of s.capsules) g.fillText('🔴', c.x, c.y + 10);
    for (const f of s.foes) g.fillText(f.kind === 'turret' ? '🗼' : f.kind === 'carrier' ? '🛸' : f.kind === 'diver' ? '🦅' : '👾', f.x, f.y + 11);
    if (s.boss) {
      g.font = '92px serif'; g.fillText('🦑', s.boss.x, s.boss.y + 32);
      g.font = '30px serif'; g.fillText('🔴', s.boss.x - 18, s.boss.y + 10);
      g.fillStyle = '#3f3f46'; g.fillRect(W - 260, 42, 240, 12);
      g.fillStyle = '#ef4444'; g.fillRect(W - 260, 42, 240 * Math.max(0, s.boss.hp) / (55 + s.stage * 12), 12);
    }
    for (const p of s.shots) {
      g.fillStyle = p.kind === 'laser' ? '#67e8f9' : p.kind === 'missile' ? '#fbbf24' : '#fde68a';
      g.fillRect(p.x - (p.kind === 'laser' ? 16 : 6), p.y - 2, p.kind === 'laser' ? 32 : 12, 4);
    }
    g.fillStyle = '#f472b6';
    for (const b of s.ebullets) { g.beginPath(); g.arc(b.x, b.y, 5, 0, 7); g.fill(); }
    const optionPos = (i: number) => s.trail[Math.min(s.trail.length - 1, 26 + i * 26)] ?? { x: s.x - 40, y: s.y };
    g.font = '22px serif';
    for (let i = 0; i < s.options; i++) { const o = optionPos(i); g.fillText('🔮', o.x, o.y + 8); }
    if (!(s.hurtT > 0 && Math.floor(performance.now() / 90) % 2)) {
      g.font = '38px serif'; g.fillText('🚀', s.x, s.y + 13);
      if (s.shield > 0) { g.strokeStyle = '#38bdf8'; g.lineWidth = 3; g.beginPath(); g.arc(s.x, s.y, 30, 0, 7); g.stroke(); }
    }
    // power meter
    POWER.forEach((name, i) => {
      const x = 16 + i * 116;
      g.fillStyle = s.meter === i + 1 ? '#dc2626' : '#1e293b';
      g.fillRect(x, H - 30, 108, 20);
      g.fillStyle = s.meter === i + 1 ? '#fff' : '#94a3b8';
      g.font = 'bold 11px sans-serif'; g.fillText(name, x + 54, H - 16);
    });
  };
  const press = (k: string, d: boolean) => {
    if (d) window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    else window.dispatchEvent(new KeyboardEvent('keyup', { key: k }));
  };
  const btn = (k: string, label: string, primary = false) => (
    <button type="button" className={`${primary ? 'btn-primary' : 'btn-secondary'} min-w-0 !py-3`}
      onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
  );
  return (
    <div data-testid="star-viper-board" data-score={hud.score} data-stage={hud.stage} data-meter={hud.meter} data-dist={hud.dist} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Lives', '🚀'.repeat(hud.lives)], ['Stage', hud.stage], ['Meter', hud.meter ? POWER[hud.meter - 1] : '—'], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Fly again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-red-50 px-4 py-2 text-sm font-medium dark:bg-red-950/40" aria-live="polite">
        {phase === 'over' ? `💥 Viper destroyed on stage ${hud.stage} — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Star Viper game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {btn('ArrowUp', '▲')}{btn('ArrowDown', '▼')}{btn('ArrowLeft', '◀')}{btn(' ', '🔫 Fire', true)}{btn('x', '⚡ Power', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · hold Space fire · capsules advance the meter · X buys the lit upgrade. Getting hit strips your weapons!</p>
    </div>
  );
}
