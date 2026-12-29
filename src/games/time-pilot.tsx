import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Time Pilot: your plane stays centre-screen, the sky scrolls. Rotate and
// thrust through eras (1910 biplanes → 2001 jets), shoot the quota to warp,
// rescue parachutists for bonus points.
const W = 720, H = 460;
const ERAS = [
  { name: '1910 · Biplanes', sky: '#bae6fd', foe: '#92400e', speed: 70, quota: 8 },
  { name: '1940 · Fighters', sky: '#a5f3fc', foe: '#365314', speed: 95, quota: 10 },
  { name: '1970 · Helicopters', sky: '#fde68a', foe: '#7c2d12', speed: 85, quota: 10 },
  { name: '1982 · Jets', sky: '#c7d2fe', foe: '#312e81', speed: 130, quota: 12 },
  { name: '2001 · UFOs', sky: '#1e1b4b', foe: '#a3e635', speed: 120, quota: 12 },
];
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; t: number; kind: 'foe' | 'para' | 'boss' }
interface Bullet { x: number; y: number; vx: number; vy: number; foe?: boolean }
interface S { angle: number; speed: number; camX: number; camY: number; foes: Ent[]; bullets: Bullet[]; clouds: { x: number; y: number; s: number }[]; score: number; lives: number; era: number; kills: number; spawn: number; fireCd: number; invuln: number; msg: string }
const fresh = (): S => ({ angle: -Math.PI / 2, speed: 150, camX: 0, camY: 0, foes: [], bullets: [], clouds: Array.from({ length: 26 }, () => ({ x: Math.random() * 1600 - 800, y: Math.random() * 1200 - 600, s: 0.6 + Math.random() })), score: 0, lives: 3, era: 0, kills: 0, spawn: 0, fireCd: 0, invuln: 0, msg: '' });

export default function TimePilot() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const touch = useRef<{ x: number; y: number; fire: boolean } | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, era: ERAS[0].name, kills: 0, quota: ERAS[0].quota });
  const { best, submit } = useHighScore('time-pilot');
  useKeys((e) => { keys.current.add(e.key.toLowerCase()); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);
  const start = () => { sRef.current = fresh(); setHud({ score: 0, lives: 3, era: ERAS[0].name, kills: 0, quota: ERAS[0].quota }); setPhase('playing'); };

  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current; const era = ERAS[s.era];
    const turn = (keys.current.has('arrowleft') || keys.current.has('a') ? -1 : 0) + (keys.current.has('arrowright') || keys.current.has('d') ? 1 : 0);
    s.angle += turn * 3.1 * dt;
    if (touch.current) {
      const dx = touch.current.x - W / 2, dy = touch.current.y - H / 2;
      if (Math.hypot(dx, dy) > 24) {
        let diff = Math.atan2(dy, dx) - s.angle;
        while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        s.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, diff));
      }
    }
    const boost = keys.current.has('arrowup') || keys.current.has('w') || touch.current?.fire;
    s.speed += ((boost ? 265 : 155) - s.speed) * Math.min(1, dt * 2.2);
    const pvx = Math.cos(s.angle) * s.speed, pvy = Math.sin(s.angle) * s.speed;
    s.camX += pvx * dt; s.camY += pvy * dt;
    s.invuln = Math.max(0, s.invuln - dt); s.fireCd -= dt;
    const firing = keys.current.has(' ') || keys.current.has('z') || touch.current?.fire;
    if (firing && s.fireCd <= 0) {
      s.fireCd = 0.16;
      s.bullets.push({ x: s.camX + Math.cos(s.angle) * 22, y: s.camY + Math.sin(s.angle) * 22, vx: pvx + Math.cos(s.angle) * 520, vy: pvy + Math.sin(s.angle) * 520 });
      sfx.click();
    }
    s.spawn -= dt;
    if (s.spawn <= 0 && s.foes.filter((f) => f.kind === 'foe').length < 7) {
      s.spawn = 0.9;
      const a = Math.random() * Math.PI * 2;
      s.foes.push({ x: s.camX + Math.cos(a) * 560, y: s.camY + Math.sin(a) * 430, vx: 0, vy: 0, hp: s.era >= 3 ? 2 : 1, t: Math.random() * 6, kind: 'foe' });
      if (Math.random() < 0.16) s.foes.push({ x: s.camX + (Math.random() - 0.5) * 700, y: s.camY - 320, vx: 0, vy: 42, hp: 1, t: 0, kind: 'para' });
    }
    for (const f of s.foes) {
      f.t += dt;
      if (f.kind === 'para') { f.y += 42 * dt; f.x += Math.sin(f.t * 2) * 18 * dt; continue; }
      const dx = s.camX - f.x, dy = s.camY - f.y, d = Math.hypot(dx, dy) || 1;
      const weave = Math.sin(f.t * 2.4) * 55;
      f.vx = (dx / d) * era.speed + (-dy / d) * weave;
      f.vy = (dy / d) * era.speed + (dx / d) * weave;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (s.era >= 1 && d < 380 && Math.random() < dt * 0.35) s.bullets.push({ x: f.x, y: f.y, vx: (dx / d) * 300, vy: (dy / d) * 300, foe: true });
      if (d < 30 && s.invuln <= 0) {
        f.hp = 0; s.lives--; s.invuln = 2; sfx.hit();
        if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
      }
    }
    for (const b of s.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.foe) {
        if (Math.hypot(b.x - s.camX, b.y - s.camY) < 18 && s.invuln <= 0) {
          b.x = 1e9; s.lives--; s.invuln = 2; sfx.hit();
          if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
        }
      } else {
        for (const f of s.foes) {
          if (f.hp > 0 && f.kind === 'foe' && Math.hypot(b.x - f.x, b.y - f.y) < 24) {
            b.x = 1e9; f.hp--;
            if (f.hp <= 0) { s.score += 100 + s.era * 50; s.kills++; sfx.score(); }
          }
        }
      }
    }
    for (const f of s.foes) if (f.kind === 'para' && Math.hypot(f.x - s.camX, f.y - s.camY) < 34) { f.hp = 0; s.score += 500; s.msg = '🪂 Rescued! +500'; sfx.win(); }
    s.foes = s.foes.filter((f) => f.hp > 0 && Math.hypot(f.x - s.camX, f.y - s.camY) < 1100);
    s.bullets = s.bullets.filter((b) => Math.abs(b.x) < 1e8 && Math.hypot(b.x - s.camX, b.y - s.camY) < 800);
    if (s.kills >= era.quota) {
      s.kills = 0; s.era = (s.era + 1) % ERAS.length; s.foes = []; s.score += 1000; s.invuln = 2;
      s.msg = `⏰ Time warp → ${ERAS[s.era].name}! +1000`;
      sfx.win();
    }
    setHud({ score: s.score, lives: Math.max(0, s.lives), era: ERAS[s.era].name, kills: s.kills, quota: ERAS[s.era].quota });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = sRef.current; const era = ERAS[s.era];
    ctx.fillStyle = era.sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = s.era === 4 ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.85)';
    for (const c of s.clouds) {
      let x = ((c.x - s.camX * 0.55) % 1100 + 1100) % 1100 - 190;
      let y = ((c.y - s.camY * 0.55) % 760 + 760) % 760 - 150;
      ctx.beginPath(); ctx.ellipse(x, y, 42 * c.s, 15 * c.s, 0, 0, Math.PI * 2); ctx.ellipse(x + 26 * c.s, y + 4, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2); ctx.fill();
    }
    const toScreen = (x: number, y: number) => [W / 2 + (x - s.camX), H / 2 + (y - s.camY)] as const;
    for (const f of s.foes) {
      const [x, y] = toScreen(f.x, f.y);
      if (f.kind === 'para') { ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.fillText('🪂', x, y); continue; }
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(f.vy, f.vx));
      ctx.fillStyle = era.foe;
      ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-14, -7); ctx.lineTo(-9, 0); ctx.lineTo(-14, 7); ctx.closePath(); ctx.fill();
      ctx.fillRect(-4, -17, 7, 34);
      ctx.restore();
    }
    ctx.fillStyle = '#facc15';
    for (const b of s.bullets) { const [x, y] = toScreen(b.x, b.y); ctx.fillStyle = b.foe ? '#ef4444' : '#facc15'; ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill(); }
    // player plane centre
    if (s.invuln <= 0 || Math.floor(performance.now() / 130) % 2 === 0) {
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(s.angle);
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(-16, -8); ctx.lineTo(-11, 0); ctx.lineTo(-16, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#991b1b'; ctx.fillRect(-5, -22, 8, 44);
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(6, 0, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    if (s.msg) { ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(W / 2 - 190, 14, 380, 34); ctx.fillStyle = '#fff'; ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s.msg, W / 2, 37); }
  };
  useEffect(() => { draw(); });
  const pointer = (e: React.PointerEvent, fire: boolean) => {
    const r = canvasRef.current!.getBoundingClientRect();
    touch.current = { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height), fire };
  };
  return (
    <div data-testid="time-pilot-board" data-score={hud.score} data-era={hud.era} data-status={phase}>
      <Hud items={[['Score', hud.score], ['Lives', '❤️'.repeat(hud.lives)], ['Era', hud.era], ['Kills', `${hud.kills}/${hud.quota}`], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Play'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl shadow" aria-label="Time Pilot game canvas"
        onPointerDown={(e) => pointer(e, true)} onPointerMove={(e) => touch.current && pointer(e, true)} onPointerUp={() => { touch.current = null; }} onPointerLeave={() => { touch.current = null; }} />
      <p className="mt-2 text-xs opacity-60">◀ ▶ rotate · ▲ boost · hold Space to fire. Touch: drag to steer + fire. Shoot the quota to time-warp; rescue 🪂 for +500.</p>
    </div>
  );
}
