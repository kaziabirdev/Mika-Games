import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Steel Titans: mech arena combat — WASD drive, mouse aim, twin cannons
// build heat, Shift dashes, missiles on right-click/Space. Waves of enemy
// mechs with classes (scout, brute, sniper) and repair pickups.
const W = 720, H = 460;
interface Mech { x: number; y: number; vx: number; vy: number; hp: number; max: number; kind: 'scout' | 'brute' | 'sniper'; cd: number; t: number }
interface Shell { x: number; y: number; vx: number; vy: number; foe: boolean; missile?: boolean }
interface S { x: number; y: number; hp: number; heat: number; overheated: boolean; aim: number; mechs: Mech[]; shells: Shell[]; score: number; wave: number; kills: number; dashCd: number; missileCd: number; pickups: { x: number; y: number; kind: 'repair' | 'cool' }[]; msg: string; fireCd: number }
function spawnWave(wave: number): Mech[] {
  const n = 3 + wave;
  return Array.from({ length: n }, (_, i) => {
    const kind: Mech['kind'] = i % 5 === 4 ? 'brute' : i % 3 === 2 ? 'sniper' : 'scout';
    const a = (i / n) * Math.PI * 2;
    return { x: W / 2 + Math.cos(a) * 330, y: H / 2 + Math.sin(a) * 200, vx: 0, vy: 0, hp: kind === 'brute' ? 16 : kind === 'sniper' ? 5 : 7, max: kind === 'brute' ? 16 : kind === 'sniper' ? 5 : 7, kind, cd: 1 + Math.random(), t: Math.random() * 4 };
  });
}
const fresh = (): S => ({ x: W / 2, y: H / 2, hp: 100, heat: 0, overheated: false, aim: 0, mechs: spawnWave(1), shells: [], score: 0, wave: 1, kills: 0, dashCd: 0, missileCd: 0, pickups: [], msg: 'Wave 1 — watch your heat gauge!', fireCd: 0 });

export default function SteelTitans() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const mouse = useRef({ x: W / 2 + 100, y: H / 2, down: false });
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, hp: 100, heat: 0, wave: 1, foes: 4 });
  const { best, submit } = useHighScore('steel-titans');
  useKeys((e) => { keys.current.add(e.key.toLowerCase()); if (['arrowup', 'arrowdown', ' '].includes(e.key.toLowerCase())) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);
  const start = () => { sRef.current = fresh(); setHud({ score: 0, hp: 100, heat: 0, wave: 1, foes: 4 }); setPhase('playing'); };

  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const mx = (keys.current.has('a') || keys.current.has('arrowleft') ? -1 : 0) + (keys.current.has('d') || keys.current.has('arrowright') ? 1 : 0);
    const my = (keys.current.has('w') || keys.current.has('arrowup') ? -1 : 0) + (keys.current.has('s') || keys.current.has('arrowdown') ? 1 : 0);
    s.dashCd -= dt; s.missileCd -= dt; s.fireCd -= dt;
    const dashing = (keys.current.has('shift')) && s.dashCd <= 0 && (mx || my);
    if (dashing) { s.dashCd = 1.6; s.heat = Math.min(100, s.heat + 12); sfx.click(); }
    const speed = dashing ? 620 : 205;
    const len = Math.hypot(mx, my) || 1;
    s.x = Math.max(28, Math.min(W - 28, s.x + (mx / len) * speed * dt));
    s.y = Math.max(28, Math.min(H - 28, s.y + (my / len) * speed * dt));
    if (touch.current) {
      s.aim = Math.atan2(touch.current.y - s.y, touch.current.x - s.x);
      const d = Math.hypot(touch.current.x - s.x, touch.current.y - s.y);
      if (d > 70) { s.x += Math.cos(s.aim) * 170 * dt; s.y += Math.sin(s.aim) * 170 * dt; }
    } else s.aim = Math.atan2(mouse.current.y - s.y, mouse.current.x - s.x);
    const firing = (mouse.current.down || keys.current.has('z') || touch.current) && !s.overheated;
    if (firing && s.fireCd <= 0) {
      s.fireCd = 0.13; s.heat += 7;
      const side = Math.random() < 0.5 ? -10 : 10;
      s.shells.push({ x: s.x + Math.cos(s.aim) * 24 - Math.sin(s.aim) * side, y: s.y + Math.sin(s.aim) * 24 + Math.cos(s.aim) * side, vx: Math.cos(s.aim) * 620, vy: Math.sin(s.aim) * 620, foe: false });
      if (s.heat >= 100) { s.overheated = true; s.msg = '🔥 OVERHEATED! Venting…'; sfx.hit(); }
    }
    s.heat = Math.max(0, s.heat - (s.overheated ? 34 : 22) * dt);
    if (s.overheated && s.heat <= 25) { s.overheated = false; s.msg = 'Cannons back online.'; }
    if (keys.current.has(' ') && s.missileCd <= 0) {
      s.missileCd = 2.4; s.heat = Math.min(100, s.heat + 16);
      for (const off of [-0.35, 0, 0.35]) s.shells.push({ x: s.x, y: s.y, vx: Math.cos(s.aim + off) * 340, vy: Math.sin(s.aim + off) * 340, foe: false, missile: true });
      sfx.score();
    }
    for (const m of s.mechs) {
      if (m.hp <= 0) continue;
      m.t += dt; m.cd -= dt;
      const dx = s.x - m.x, dy = s.y - m.y, d = Math.hypot(dx, dy) || 1;
      const want = m.kind === 'sniper' ? 300 : m.kind === 'brute' ? 90 : 170;
      const spd = m.kind === 'brute' ? 62 : m.kind === 'sniper' ? 92 : 138;
      const radial = d > want + 24 ? 1 : d < want - 24 ? -0.7 : 0;
      m.x += ((dx / d) * radial + (-dy / d) * Math.sin(m.t * 1.7) * 0.55) * spd * dt;
      m.y += ((dy / d) * radial + (dx / d) * Math.sin(m.t * 1.7) * 0.55) * spd * dt;
      m.x = Math.max(26, Math.min(W - 26, m.x)); m.y = Math.max(26, Math.min(H - 26, m.y));
      if (m.cd <= 0 && d < 470) {
        m.cd = m.kind === 'sniper' ? 2.1 : m.kind === 'brute' ? 1.5 : 1.15;
        const shots = m.kind === 'brute' ? [-0.14, 0, 0.14] : [0];
        for (const off of shots) {
          const a = Math.atan2(dy, dx) + off + (Math.random() - 0.5) * 0.07;
          const v = m.kind === 'sniper' ? 560 : 380;
          s.shells.push({ x: m.x, y: m.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, foe: true });
        }
      }
    }
    for (const sh of s.shells) {
      if (sh.missile) {
        const target = s.mechs.filter((m) => m.hp > 0).sort((a, b) => Math.hypot(a.x - sh.x, a.y - sh.y) - Math.hypot(b.x - sh.x, b.y - sh.y))[0];
        if (target) {
          const cur = Math.atan2(sh.vy, sh.vx); let diff = Math.atan2(target.y - sh.y, target.x - sh.x) - cur;
          while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
          const na = cur + Math.max(-3.2 * dt, Math.min(3.2 * dt, diff));
          const v = Math.min(520, Math.hypot(sh.vx, sh.vy) + 500 * dt);
          sh.vx = Math.cos(na) * v; sh.vy = Math.sin(na) * v;
        }
      }
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (!sh.foe) {
        for (const m of s.mechs) if (m.hp > 0 && Math.hypot(sh.x - m.x, sh.y - m.y) < (m.kind === 'brute' ? 30 : 23)) {
          sh.x = 1e9; m.hp -= sh.missile ? 5 : 2;
          if (m.hp <= 0) {
            s.kills++; s.score += m.kind === 'brute' ? 500 : m.kind === 'sniper' ? 300 : 200; sfx.score();
            if (Math.random() < 0.4) s.pickups.push({ x: m.x, y: m.y, kind: Math.random() < 0.6 ? 'repair' : 'cool' });
          }
        }
      } else if (Math.hypot(sh.x - s.x, sh.y - s.y) < 22) {
        sh.x = 1e9; s.hp -= 7; sfx.hit();
        if (s.hp <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
      }
    }
    s.shells = s.shells.filter((sh) => Math.abs(sh.x) < 1e8 && sh.x > -20 && sh.x < W + 20 && sh.y > -20 && sh.y < H + 20);
    for (const p of s.pickups) if (Math.hypot(p.x - s.x, p.y - s.y) < 30) {
      p.x = 1e9;
      if (p.kind === 'repair') { s.hp = Math.min(100, s.hp + 26); s.msg = '🔧 Repaired +26'; } else { s.heat = 0; s.overheated = false; s.msg = '❄️ Coolant — heat cleared'; }
      sfx.score();
    }
    s.pickups = s.pickups.filter((p) => Math.abs(p.x) < 1e8);
    if (s.mechs.every((m) => m.hp <= 0)) {
      s.wave++; s.score += 400; s.mechs = spawnWave(s.wave); s.msg = `⚙️ Wave ${s.wave} inbound! +400`; sfx.win();
    }
    setHud({ score: s.score, hp: Math.max(0, Math.round(s.hp)), heat: Math.round(s.heat), wave: s.wave, foes: s.mechs.filter((m) => m.hp > 0).length });
    draw();
  });
  const drawMech = (ctx: CanvasRenderingContext2D, x: number, y: number, aim: number, color: string, size: number, emoji: string) => {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#1f2937'; ctx.fillRect(-size, -size * 0.72, size * 0.42, size * 1.44); ctx.fillRect(size * 0.58, -size * 0.72, size * 0.42, size * 1.44);
    ctx.rotate(aim);
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, size * 0.78, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(size * 0.4, -size * 0.42, size * 1.05, size * 0.26); ctx.fillRect(size * 0.4, size * 0.16, size * 1.05, size * 0.26);
    ctx.restore();
    ctx.font = `${size}px serif`; ctx.textAlign = 'center'; ctx.fillText(emoji, x, y + size * 0.36);
  };
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = sRef.current;
    ctx.fillStyle = '#292524'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, W - 16, H - 16);
    for (const p of s.pickups) { ctx.font = '24px serif'; ctx.textAlign = 'center'; ctx.fillText(p.kind === 'repair' ? '🔧' : '❄️', p.x, p.y + 8); }
    for (const m of s.mechs) {
      if (m.hp <= 0) continue;
      drawMech(ctx, m.x, m.y, Math.atan2(s.y - m.y, s.x - m.x), m.kind === 'brute' ? '#7f1d1d' : m.kind === 'sniper' ? '#581c87' : '#9a3412', m.kind === 'brute' ? 27 : 20, m.kind === 'brute' ? '🦾' : m.kind === 'sniper' ? '🎯' : '🤖');
      ctx.fillStyle = '#111'; ctx.fillRect(m.x - 22, m.y - 38, 44, 6);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(m.x - 22, m.y - 38, 44 * (m.hp / m.max), 6);
    }
    for (const sh of s.shells) { ctx.fillStyle = sh.foe ? '#f87171' : sh.missile ? '#fb923c' : '#fde047'; ctx.beginPath(); ctx.arc(sh.x, sh.y, sh.missile ? 5 : 3.2, 0, Math.PI * 2); ctx.fill(); }
    drawMech(ctx, s.x, s.y, s.aim, '#065f46', 24, '🦿');
    // heat bar
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(W / 2 - 130, H - 30, 260, 18);
    ctx.fillStyle = s.overheated ? '#ef4444' : s.heat > 70 ? '#f97316' : '#facc15';
    ctx.fillRect(W / 2 - 126, H - 26, 252 * (s.heat / 100), 10);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s.overheated ? 'OVERHEATED' : 'HEAT', W / 2, H - 17);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(90, 8, W - 180, 28);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.fillText(s.msg, W / 2, 27);
  };
  useEffect(() => { draw(); });
  const setMouse = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    mouse.current.x = (e.clientX - r.left) * (W / r.width);
    mouse.current.y = (e.clientY - r.top) * (H / r.height);
    if (e.pointerType === 'touch') touch.current = { x: mouse.current.x, y: mouse.current.y };
  };
  return (
    <div data-testid="steel-titans-board" data-score={hud.score} data-wave={hud.wave} data-status={phase}>
      <Hud items={[['Score', hud.score], ['Hull', hud.hp], ['Heat', `${hud.heat}%`], ['Wave', hud.wave], ['Enemies', hud.foes], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Play'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl shadow" aria-label="Steel Titans game canvas"
        onPointerMove={setMouse} onPointerDown={(e) => { setMouse(e); mouse.current.down = true; }}
        onPointerUp={() => { mouse.current.down = false; touch.current = null; }} onPointerLeave={() => { mouse.current.down = false; touch.current = null; }}
        onContextMenu={(e) => e.preventDefault()} />
      <p className="mt-2 text-xs opacity-60">WASD drive · mouse aim · hold click twin cannons (heat!) · Space homing missiles · Shift dash. Touch: drag to move + fire.</p>
    </div>
  );
}
