import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Vanguard: pilot through scrolling combat zones, firing in four
// directions. Energy drains constantly — blast fuel pods to top up.
// Every third zone ends in a boss gate guardian.
const W = 720, H = 440;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number; shootT: number }
interface S {
  x: number; y: number; score: number; lives: number; zone: number; energy: number;
  dist: number; foes: Ent[]; shots: Ent[]; ebullets: Ent[]; pods: Ent[]; keys: Set<string>;
  fireCd: number; spawnT: number; hurtT: number; boss: Ent | null; msg: string; kills: number;
}
function fresh(zone: number, score: number, lives: number): S {
  return { x: 110, y: H / 2, score, lives, zone, energy: 100, dist: 0, foes: [], shots: [], ebullets: [], pods: [],
    keys: new Set(), fireCd: 0, spawnT: 0.4, hurtT: 0, boss: null, kills: 0,
    msg: zone % 3 === 0 ? `⚠️ Zone ${zone}: a gate guardian blocks the way!` : `Zone ${zone}: fly right, shoot with arrow keys, grab ⛽ energy pods!` };
}
export default function Vanguard() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, zone: 1, energy: 100, dist: 0 });
  const { best, submit } = useHighScore('vanguard');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      sRef.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && phaseRef.current === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const sp = 265;
    if (s.keys.has('a')) s.x -= sp * dt;
    if (s.keys.has('d')) s.x += sp * dt;
    if (s.keys.has('w')) s.y -= sp * dt;
    if (s.keys.has('s')) s.y += sp * dt;
    s.x = Math.max(26, Math.min(W - 26, s.x)); s.y = Math.max(30, Math.min(H - 30, s.y));
    s.dist += dt * (s.boss ? 0 : 4.2);
    s.energy -= dt * 2.1;
    s.fireCd -= dt; s.hurtT = Math.max(0, s.hurtT - dt);
    const fireDirs: [string, number, number][] = [['arrowright', 560, 0], ['arrowleft', -560, 0], ['arrowup', 0, -560], ['arrowdown', 0, 560], [' ', 560, 0]];
    if (s.fireCd <= 0) {
      for (const [k, vx, vy] of fireDirs) {
        if (s.keys.has(k)) { s.shots.push({ x: s.x + vx * 0.04, y: s.y + vy * 0.04, vx, vy, hp: 1, kind: 'shot', t: 0, shootT: 0 }); s.fireCd = 0.17; sfx.click(); break; }
      }
    }
    // boss gate every third zone
    if (s.zone % 3 === 0 && !s.boss && s.dist > 55) {
      s.boss = { x: W - 90, y: H / 2, vx: 0, vy: 0, hp: 42 + s.zone * 4, kind: 'boss', t: 0, shootT: 1 };
      s.msg = '🛡️ Gate guardian! Dodge the spread shots and pour fire into it!';
    }
    s.spawnT -= dt;
    if (s.spawnT <= 0 && !s.boss) {
      s.spawnT = Math.max(0.42, 1.05 - s.zone * 0.06);
      const kind = Math.random() < 0.3 ? 'weaver' : Math.random() < 0.5 ? 'turret' : 'drone';
      s.foes.push({ x: W + 30, y: 50 + Math.random() * (H - 100), vx: -(95 + s.zone * 9), vy: 0, hp: kind === 'turret' ? 4 : 2, kind, t: Math.random() * 4, shootT: 1 + Math.random() });
      if (Math.random() < 0.34) s.pods.push({ x: W + 30, y: 50 + Math.random() * (H - 100), vx: -80, vy: 0, hp: 1, kind: 'pod', t: 0, shootT: 0 });
    }
    const hurt = (why: string) => {
      if (s.hurtT > 0) return;
      s.lives--; s.hurtT = 1.6; s.energy = Math.max(s.energy, 45); sfx.hit();
      s.msg = why;
      if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
    };
    if (s.energy <= 0) { s.energy = 0; hurt('⛽ Out of energy! Blast fuel pods to stay alive!'); s.energy = 35; }
    for (const f of s.foes) {
      f.t += dt; f.x += f.vx * dt;
      if (f.kind === 'weaver') f.y += Math.sin(f.t * 3.1) * 150 * dt;
      if (f.kind === 'drone') f.y += Math.sign(s.y - f.y) * 42 * dt;
      f.shootT -= dt;
      if (f.shootT <= 0 && f.x < W - 30 && f.x > s.x) {
        f.shootT = Math.max(0.9, 1.9 - s.zone * 0.1);
        const dx = s.x - f.x, dy = s.y - f.y, m = Math.hypot(dx, dy) || 1;
        s.ebullets.push({ x: f.x - 14, y: f.y, vx: dx / m * 215, vy: dy / m * 215, hp: 1, kind: 'eb', t: 0, shootT: 0 });
      }
      if (Math.abs(f.x - s.x) < 30 && Math.abs(f.y - s.y) < 28) { f.hp = 0; hurt('💥 Collision! Watch the weaving drones.'); }
    }
    if (s.boss) {
      const b = s.boss; b.t += dt; b.y = H / 2 + Math.sin(b.t * 0.9) * 130;
      b.shootT -= dt;
      if (b.shootT <= 0) {
        b.shootT = 1.05;
        for (const a of [-0.45, -0.22, 0, 0.22, 0.45]) {
          const dx = s.x - b.x, dy = s.y - b.y, m = Math.hypot(dx, dy) || 1;
          const ca = Math.cos(a), sa = Math.sin(a);
          s.ebullets.push({ x: b.x - 34, y: b.y, vx: (dx / m * ca - dy / m * sa) * 235, vy: (dx / m * sa + dy / m * ca) * 235, hp: 1, kind: 'eb', t: 0, shootT: 0 });
        }
      }
    }
    for (const p of s.shots) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      for (const f of s.foes) {
        if (Math.abs(f.x - p.x) < 24 && Math.abs(f.y - p.y) < 24) {
          p.hp = 0; f.hp--;
          if (f.hp <= 0) { s.kills++; s.score += f.kind === 'turret' ? 200 : 100; sfx.score(); }
          break;
        }
      }
      if (p.hp > 0 && s.boss && Math.abs(s.boss.x - p.x) < 46 && Math.abs(s.boss.y - p.y) < 52) {
        p.hp = 0; s.boss.hp--; s.score += 25;
        if (s.boss.hp <= 0) {
          s.score += 2000; s.kills++;
          const next = fresh(s.zone + 1, s.score, s.lives);
          next.msg = `🎉 Guardian destroyed! +2000. Zone ${s.zone + 1} ahead…`;
          sRef.current = next; sfx.win();
          setHud({ score: next.score, lives: next.lives, zone: next.zone, energy: 100, dist: 0 });
          draw(); return;
        }
      }
    }
    s.shots = s.shots.filter((p) => p.hp > 0 && p.x > -20 && p.x < W + 20 && p.y > -20 && p.y < H + 20);
    s.foes = s.foes.filter((f) => f.hp > 0 && f.x > -50);
    for (const pod of s.pods) {
      pod.x += pod.vx * dt;
      if (Math.abs(pod.x - s.x) < 34 && Math.abs(pod.y - s.y) < 34) {
        pod.hp = 0; s.energy = Math.min(100, s.energy + 38); s.score += 50;
        s.msg = '⛽ Energy +38!'; sfx.score();
      }
    }
    s.pods = s.pods.filter((p) => p.hp > 0 && p.x > -40);
    for (const b of s.ebullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.abs(b.x - s.x) < 20 && Math.abs(b.y - s.y) < 20) { b.hp = 0; hurt('💥 Hit! Keep moving and return fire.'); }
    }
    s.ebullets = s.ebullets.filter((b) => b.hp > 0 && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20);
    if (s.dist >= 100 && !s.boss && phaseRef.current === 'playing') {
      const next = fresh(s.zone + 1, s.score + 500, s.lives);
      next.msg = `🎉 Zone ${s.zone} cleared! +500. Zone ${s.zone + 1} is faster…`;
      sRef.current = next; sfx.win();
    }
    const cur = sRef.current;
    setHud({ score: cur.score, lives: Math.max(0, cur.lives), zone: cur.zone, energy: Math.round(cur.energy), dist: Math.min(100, Math.round(cur.dist)) });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(1, '#701a75');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff66';
    for (let i = 0; i < 60; i++) g.fillRect((i * 97 - performance.now() / 9) % W, (i * 61) % H, 2, 2);
    g.fillStyle = '#312e81';
    for (let i = 0; i < 8; i++) { const x = ((i * 140 - performance.now() / 22) % (W + 140) + W + 140) % (W + 140) - 70; g.beginPath(); g.moveTo(x, H); g.lineTo(x + 55, H - 70 - (i % 3) * 26); g.lineTo(x + 110, H); g.fill(); }
    g.font = '30px serif'; g.textAlign = 'center';
    for (const pod of s.pods) g.fillText('⛽', pod.x, pod.y + 10);
    for (const f of s.foes) g.fillText(f.kind === 'turret' ? '🗼' : f.kind === 'weaver' ? '🦇' : '🛸', f.x, f.y + 11);
    if (s.boss) {
      g.font = '84px serif'; g.fillText('🛡️', s.boss.x, s.boss.y + 30);
      g.fillStyle = '#3f3f46'; g.fillRect(W - 260, 14, 240, 13);
      g.fillStyle = '#ef4444'; g.fillRect(W - 260, 14, 240 * Math.max(0, s.boss.hp) / (42 + s.zone * 4), 13);
      g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.fillText('GUARDIAN', W - 140, 24);
    }
    g.fillStyle = '#fde68a';
    for (const p of s.shots) { g.beginPath(); g.arc(p.x, p.y, 4, 0, 7); g.fill(); }
    g.fillStyle = '#f472b6';
    for (const b of s.ebullets) { g.beginPath(); g.arc(b.x, b.y, 5, 0, 7); g.fill(); }
    if (!(s.hurtT > 0 && Math.floor(performance.now() / 90) % 2)) {
      g.font = '38px serif'; g.fillText('🚀', s.x, s.y + 13);
    }
    g.fillStyle = '#3f3f46'; g.fillRect(16, 14, 210, 13);
    g.fillStyle = s.energy < 25 ? '#ef4444' : '#22c55e'; g.fillRect(16, 14, 210 * Math.max(0, s.energy) / 100, 13);
    g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.textAlign = 'left'; g.fillText('ENERGY', 20, 24);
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
    <div data-testid="vanguard-board" data-score={hud.score} data-zone={hud.zone} data-energy={hud.energy} data-dist={hud.dist} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Lives', '🚀'.repeat(hud.lives)], ['Zone', hud.zone], ['Progress', `${hud.dist}%`], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Fly again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-fuchsia-50 px-4 py-2 text-sm font-medium dark:bg-fuchsia-950/40" aria-live="polite">
        {phase === 'over' ? `💥 Ship lost in zone ${hud.zone} — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Vanguard game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {btn('w', '▲ Move')}{btn('s', '▼ Move')}{btn('a', '◀ Move')}{btn('d', 'Move ▶')}{btn(' ', '🔫 Fire', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">WASD flies · arrow keys fire in four directions · energy drains — collect ⛽ pods. Guardian every 3rd zone!</p>
    </div>
  );
}
