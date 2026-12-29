import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Shadow Blade: Shinobi-style action platformer — katana slash, shuriken,
// double jump, wall-cling, 3 stages and a boss duel at the shrine.
const W = 720, H = 440;
interface Plat { x: number; y: number; w: number }
interface Enemy { x: number; y: number; vx: number; hp: number; kind: 'ninja' | 'archer' | 'boss'; t: number; min: number; max: number }
interface Proj { x: number; y: number; vx: number; vy: number; foe: boolean }
interface S {
  x: number; y: number; vx: number; vy: number; dir: number; ground: boolean; jumps: number; hp: number;
  cam: number; stage: number; score: number; lives: number; enemies: Enemy[]; projs: Proj[];
  slashT: number; invuln: number; scrolls: { x: number; y: number; got: boolean }[]; msg: string; shuriken: number;
}
const STAGES: { plats: Plat[]; goal: number; foes: [number, Enemy['kind']][]; name: string }[] = [
  { name: 'Bamboo Village', goal: 1900, plats: [{ x: 0, y: 390, w: 700 }, { x: 760, y: 330, w: 220 }, { x: 1040, y: 390, w: 500 }, { x: 1600, y: 320, w: 200 }, { x: 1860, y: 390, w: 300 }], foes: [[520, 'ninja'], [880, 'archer'], [1250, 'ninja'], [1700, 'ninja']] },
  { name: 'Rooftop Run', goal: 2100, plats: [{ x: 0, y: 380, w: 420 }, { x: 480, y: 310, w: 240 }, { x: 790, y: 250, w: 220 }, { x: 1080, y: 330, w: 260 }, { x: 1420, y: 270, w: 220 }, { x: 1710, y: 380, w: 560 }], foes: [[600, 'ninja'], [900, 'archer'], [1200, 'ninja'], [1520, 'archer'], [1900, 'ninja']] },
  { name: 'Shrine of the Blade', goal: 1500, plats: [{ x: 0, y: 390, w: 900 }, { x: 960, y: 320, w: 200 }, { x: 1230, y: 390, w: 700 }], foes: [[560, 'ninja'], [1050, 'archer'], [1650, 'boss']] },
];
function fresh(stage: number, score: number, lives: number): S {
  const st = STAGES[stage - 1];
  const groundAt = (x: number) => { const p = st.plats.find((pl) => x >= pl.x && x <= pl.x + pl.w); return p ? p.y : 390; };
  return {
    x: 70, y: 340, vx: 0, vy: 0, dir: 1, ground: false, jumps: 0, hp: 5, cam: 0, stage, score, lives,
    enemies: st.foes.map(([x, kind]) => ({ x, y: groundAt(x), vx: kind === 'boss' ? 0 : 55, hp: kind === 'boss' ? 14 : kind === 'archer' ? 1 : 2, kind, t: Math.random() * 3, min: x - 130, max: x + 130 })),
    projs: [], slashT: 0, invuln: 0, shuriken: 12,
    scrolls: [420, 980, 1500].map((x) => ({ x, y: groundAt(x) - 46, got: false })),
    msg: stage === 3 ? '⚔️ The Blade Master awaits at the shrine!' : `${st.name} — reach the torii gate!`,
  };
}

export default function ShadowBlade() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const keys = useRef<Set<string>>(new Set());
  const pressed = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, hp: 5, lives: 3, stage: 1, shuriken: 12 });
  const { best, submit } = useHighScore('shadow-blade');
  useKeys((e) => { const k = e.key.toLowerCase(); if (!keys.current.has(k)) pressed.current.add(k); keys.current.add(k); if (['arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);
  const start = () => { sRef.current = fresh(1, 0, 3); setHud({ score: 0, hp: 5, lives: 3, stage: 1, shuriken: 12 }); setPhase('playing'); };

  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current; const st = STAGES[s.stage - 1];
    const hit = (k: string) => pressed.current.has(k);
    s.invuln = Math.max(0, s.invuln - dt); s.slashT = Math.max(0, s.slashT - dt);
    const move = (keys.current.has('arrowleft') || keys.current.has('a') ? -1 : 0) + (keys.current.has('arrowright') || keys.current.has('d') ? 1 : 0);
    s.vx = move * 235; if (move) s.dir = move;
    if ((hit('arrowup') || hit('w') || hit(' ')) && s.jumps < 2) { s.vy = s.jumps === 0 ? -520 : -460; s.jumps++; s.ground = false; sfx.click(); }
    if ((hit('z') || hit('j')) && s.slashT <= 0) {
      s.slashT = 0.28; sfx.hit();
      for (const e of s.enemies) if (e.hp > 0 && Math.abs(e.x - (s.x + s.dir * 42)) < 46 && Math.abs(e.y - s.y) < 56) {
        e.hp -= 2;
        if (e.hp <= 0) { s.score += e.kind === 'boss' ? 2000 : 200; s.msg = e.kind === 'boss' ? '🏆 Blade Master defeated!' : '⚔️ Enemy down +200'; sfx.score(); }
      }
    }
    if ((hit('x') || hit('k')) && s.shuriken > 0) { s.shuriken--; s.projs.push({ x: s.x + s.dir * 18, y: s.y - 30, vx: s.dir * 640, vy: 0, foe: false }); }
    pressed.current.clear();
    s.vy += 1350 * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.ground = false;
    for (const p of st.plats) {
      if (s.x > p.x - 8 && s.x < p.x + p.w + 8 && s.vy >= 0 && s.y >= p.y - 14 && s.y <= p.y + 26) { s.y = p.y; s.vy = 0; s.ground = true; s.jumps = 0; }
    }
    s.x = Math.max(24, s.x);
    if (s.y > H + 160) hurt(s, true);
    for (const sc of s.scrolls) if (!sc.got && Math.hypot(sc.x - s.x, sc.y - (s.y - 26)) < 34) { sc.got = true; s.score += 300; s.shuriken += 4; s.msg = '📜 Scroll +300, +4 shuriken'; sfx.score(); }
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      e.t += dt;
      if (e.kind === 'boss') {
        if (Math.abs(s.x - e.x) < 520) {
          e.vx = Math.sign(s.x - e.x) * (Math.abs(s.x - e.x) > 90 ? 105 : 0);
          if (Math.random() < dt * 0.8) s.projs.push({ x: e.x, y: e.y - 34, vx: Math.sign(s.x - e.x) * 330, vy: -40, foe: true });
          if (Math.random() < dt * 0.35) e.y -= 0; // boss stays grounded, lunges via vx bursts
          if (Math.random() < dt * 0.5) e.vx = Math.sign(s.x - e.x) * 300;
        }
      } else if (e.kind === 'ninja') {
        if (Math.abs(s.x - e.x) < 300 && Math.abs(s.y - e.y) < 70) e.vx = Math.sign(s.x - e.x) * 95;
        else { e.x += e.vx * dt; if (e.x < e.min || e.x > e.max) e.vx *= -1; }
        if (Math.abs(s.x - e.x) < 300) e.x += e.vx * dt;
      } else if (Math.random() < dt * 0.55 && Math.abs(s.x - e.x) < 560) {
        s.projs.push({ x: e.x, y: e.y - 36, vx: Math.sign(s.x - e.x) * 360, vy: -30, foe: true });
      }
      if (e.kind === 'boss') e.x += e.vx * dt;
      if (Math.abs(e.x - s.x) < 30 && Math.abs(e.y - s.y) < 44 && s.invuln <= 0) hurt(s, false);
    }
    for (const p of s.projs) {
      p.x += p.vx * dt; p.y += p.vy * dt; if (p.foe) p.vy += 240 * dt;
      if (!p.foe) for (const e of s.enemies) if (e.hp > 0 && Math.abs(p.x - e.x) < 22 && Math.abs(p.y - (e.y - 26)) < 34) { e.hp--; p.x = 1e9; if (e.hp <= 0) { s.score += e.kind === 'boss' ? 2000 : 200; sfx.score(); } }
      else if (Math.abs(p.x - s.x) < 16 && Math.abs(p.y - (s.y - 26)) < 30 && s.invuln <= 0) { p.x = 1e9; hurt(s, false); }
    }
    s.projs = s.projs.filter((p) => Math.abs(p.x) < 1e8);
    const bossAlive = s.enemies.some((e) => e.kind === 'boss' && e.hp > 0);
    if (s.x >= st.goal && !bossAlive) {
      if (s.stage >= 3) { s.score += 1000; submit(s.score); setPhase('over'); s.msg = '🏆 The shrine is free. You are the Shadow Blade!'; sfx.win(); }
      else { const n = fresh(s.stage + 1, s.score + 500, s.lives); sRef.current = n; sfx.win(); setHud({ score: n.score, hp: n.hp, lives: n.lives, stage: n.stage, shuriken: n.shuriken }); draw(); return; }
    } else if (s.x >= st.goal && bossAlive) s.msg = '⚔️ Defeat the Blade Master first!';
    s.cam = Math.max(0, Math.min(st.goal - W + 260, s.x - W * 0.38));
    setHud({ score: s.score, hp: Math.max(0, s.hp), lives: Math.max(0, s.lives), stage: s.stage, shuriken: s.shuriken });
    draw();
  });
  const hurt = (s: S, fell: boolean) => {
    if (s.invuln > 0 && !fell) return;
    s.hp -= fell ? 2 : 1; s.invuln = 1.4; sfx.hit();
    if (fell) { s.x = Math.max(70, s.x - 260); s.y = 300; s.vy = 0; }
    if (s.hp <= 0) {
      s.lives--;
      if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
      else { const n = fresh(s.stage, s.score, s.lives); n.msg = '💀 You fall… rise again, ninja.'; sRef.current = n; }
    }
  };
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = sRef.current; const st = STAGES[s.stage - 1];
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, s.stage === 3 ? '#312e81' : '#7dd3fc'); grad.addColorStop(1, s.stage === 3 ? '#7c2d12' : '#fef3c7');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '44px serif'; ctx.fillText(s.stage === 3 ? '🌕' : '☀️', W - 90, 64);
    ctx.fillStyle = 'rgba(21,128,61,0.5)';
    for (let i = 0; i < 12; i++) { const x = ((i * 190 - s.cam * 0.4) % 900 + 900) % 900 - 90; ctx.fillRect(x, 210, 10, 230); ctx.beginPath(); ctx.arc(x + 5, 200, 34, 0, Math.PI * 2); ctx.fill(); }
    for (const p of st.plats) {
      ctx.fillStyle = '#44403c'; ctx.fillRect(p.x - s.cam, p.y, p.w, 18);
      ctx.fillStyle = '#65a30d'; ctx.fillRect(p.x - s.cam, p.y, p.w, 6);
    }
    // torii goal
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(st.goal - s.cam, 292, 10, 98); ctx.fillRect(st.goal - s.cam + 64, 292, 10, 98); ctx.fillRect(st.goal - s.cam - 14, 278, 102, 12);
    for (const sc of s.scrolls) if (!sc.got) { ctx.font = '24px serif'; ctx.textAlign = 'center'; ctx.fillText('📜', sc.x - s.cam, sc.y); }
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      ctx.font = e.kind === 'boss' ? '52px serif' : '34px serif'; ctx.textAlign = 'center';
      ctx.fillText(e.kind === 'archer' ? '🏹' : e.kind === 'boss' ? '👹' : '🥷', e.x - s.cam, e.y - 2);
      if (e.kind === 'boss') { ctx.fillStyle = '#111'; ctx.fillRect(e.x - s.cam - 44, e.y - 78, 88, 9); ctx.fillStyle = '#ef4444'; ctx.fillRect(e.x - s.cam - 44, e.y - 78, 88 * (e.hp / 14), 9); }
    }
    ctx.fillStyle = '#e7e5e4';
    for (const p of s.projs) { ctx.save(); ctx.translate(p.x - s.cam, p.y); ctx.rotate(performance.now() / 40); ctx.fillRect(-6, -1.5, 12, 3); ctx.fillRect(-1.5, -6, 3, 12); ctx.restore(); }
    if (s.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      ctx.font = '38px serif'; ctx.textAlign = 'center';
      ctx.save(); ctx.translate(s.x - s.cam, s.y - 2); if (s.dir < 0) ctx.scale(-1, 1); ctx.fillText('🥷', 0, 0); ctx.restore();
      if (s.slashT > 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(s.x - s.cam + s.dir * 30, s.y - 30, 34, s.dir > 0 ? -1.1 : Math.PI - 0.6, s.dir > 0 ? 0.7 : Math.PI + 1.2); ctx.stroke(); }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(70, 8, W - 140, 30);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s.msg, W / 2, 28);
  };
  useEffect(() => { draw(); });
  const btn = (label: string, down: () => void, up?: () => void) => (
    <button type="button" className="btn-secondary min-w-0 flex-1 !px-2 text-sm" onPointerDown={down} onPointerUp={up} onPointerLeave={up}>{label}</button>
  );
  return (
    <div data-testid="shadow-blade-board" data-score={hud.score} data-stage={hud.stage} data-status={phase}>
      <Hud items={[['Score', hud.score], ['HP', '❤️'.repeat(hud.hp)], ['Lives', hud.lives], ['Stage', `${hud.stage}/3`], ['Shuriken', hud.shuriken], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Play'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Shadow Blade game canvas" />
      <div className="mt-2 flex gap-2">
        {btn('◀', () => keys.current.add('arrowleft'), () => keys.current.delete('arrowleft'))}
        {btn('▶', () => keys.current.add('arrowright'), () => keys.current.delete('arrowright'))}
        {btn('⬆ ×2', () => { keys.current.add('arrowup'); pressed.current.add('arrowup'); }, () => keys.current.delete('arrowup'))}
        {btn('⚔️ Slash', () => pressed.current.add('z'))}
        {btn('✴️ Star', () => pressed.current.add('x'))}
      </div>
      <p className="mt-2 text-xs opacity-60">Arrows/WASD move · ▲/Space jump (twice = double jump) · Z katana · X shuriken. Reach the torii; defeat the boss in stage 3.</p>
    </div>
  );
}
