import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Moon Patrol-style: drive a moon buggy over hills, jump craters and rocks,
// shoot forwards and upwards at UFOs and boulders, reach each checkpoint.
const W = 720, H = 440;
interface Obj { x: number; kind: 'crater' | 'rock' | 'mine'; w: number; hit: boolean }
interface Foe { x: number; y: number; t: number; hp: number }
interface Bullet { x: number; y: number; vx: number; vy: number; foe: boolean }
interface State {
  dist: number; speed: number; py: number; vy: number; grounded: boolean;
  objs: Obj[]; foes: Foe[]; bullets: Bullet[]; score: number; lives: number; level: number;
  fireCd: number; foeT: number; invuln: number; time: number; nextObj: number;
}
const groundY = (worldX: number) => 356 - Math.sin(worldX * 0.004) * 26 - Math.sin(worldX * 0.0013 + 2) * 34;
function fresh(level: number, score: number, lives: number): State {
  return { dist: 0, speed: 210 + level * 22, py: 0, vy: 0, grounded: true, objs: [], foes: [], bullets: [], score, lives, level, fireCd: 0, foeT: 2.5, invuln: 0, time: 0, nextObj: 700 };
}

export default function MoonPatrol() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh(1, 0, 3));
  const keysRef = useRef<Set<string>>(new Set());
  const touchRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, dist: 0 });
  const { best, submit } = useHighScore('moon-patrol');
  const start = () => { stateRef.current = fresh(1, 0, 3); setHud({ score: 0, lives: 3, level: 1, dist: 0 }); setPhase('playing'); };
  useKeys((e) => { keysRef.current.add(e.key.toLowerCase()); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.time += dt; s.fireCd -= dt; s.invuln -= dt;
    const k = new Set([...keysRef.current, ...touchRef.current]);
    const targetSpeed = 210 + s.level * 22 + (k.has('arrowright') || k.has('d') ? 130 : 0) - (k.has('arrowleft') || k.has('a') ? 110 : 0);
    s.speed += (Math.max(90, targetSpeed) - s.speed) * Math.min(1, dt * 3);
    s.dist += s.speed * dt;
    s.score += dt * 6;
    const buggyX = 150;
    const gy = groundY(s.dist + buggyX);
    if ((k.has('arrowup') || k.has('w') || k.has('jump')) && s.grounded) { s.vy = -560; s.grounded = false; sfx.click(); }
    if (!s.grounded) {
      s.vy += 1450 * dt; s.py += s.vy * dt;
      if (s.py >= 0) { s.py = 0; s.vy = 0; s.grounded = true; }
    }
    if ((k.has(' ') || k.has('fire')) && s.fireCd <= 0) {
      s.bullets.push({ x: buggyX + 34, y: gy + s.py - 26, vx: 620, vy: 0, foe: false });
      s.bullets.push({ x: buggyX + 6, y: gy + s.py - 40, vx: 60, vy: -620, foe: false });
      s.fireCd = 0.28; sfx.click();
    }
    // spawn ground hazards ahead
    while (s.nextObj < s.dist + W + 500) {
      const kinds: Obj['kind'][] = ['crater', 'rock', 'crater', 'mine', 'rock'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      s.objs.push({ x: s.nextObj, kind, w: kind === 'crater' ? 74 + Math.random() * 40 : 34, hit: false });
      s.nextObj += 430 + Math.random() * 380 - Math.min(140, s.level * 14);
    }
    s.objs = s.objs.filter((o) => o.x > s.dist - 200);
    // UFOs
    s.foeT -= dt;
    if (s.foeT <= 0) { s.foes.push({ x: W + 60, y: 60 + Math.random() * 90, t: Math.random() * 6, hp: s.level >= 3 ? 2 : 1 }); s.foeT = Math.max(1.6, 4.2 - s.level * 0.35); }
    for (const f of s.foes) {
      f.t += dt; f.x -= (120 + s.level * 12) * dt; f.y += Math.sin(f.t * 3) * 46 * dt;
      if (Math.random() < dt * 0.55 && f.x > buggyX - 40 && f.x < buggyX + 320) {
        s.bullets.push({ x: f.x, y: f.y + 14, vx: (buggyX - f.x) * 0.9, vy: 330, foe: true });
      }
    }
    s.foes = s.foes.filter((f) => f.x > -80);
    for (const b of s.bullets) { b.x += (b.vx - (b.foe ? 0 : s.speed * 0.35)) * dt; b.y += b.vy * dt; }
    s.bullets = s.bullets.filter((b) => b.x > -30 && b.x < W + 60 && b.y > -30 && b.y < H + 30);
    // bullet hits
    for (const b of s.bullets.filter((x) => !x.foe)) {
      const foe = s.foes.find((f) => Math.abs(f.x - b.x) < 34 && Math.abs(f.y - b.y) < 20);
      if (foe) { b.y = -99; foe.hp--; if (foe.hp <= 0) { foe.x = -999; s.score += 200; sfx.eat(); } continue; }
      const obj = s.objs.find((o) => !o.hit && o.kind !== 'crater' && Math.abs((o.x - s.dist) - b.x) < 24 && Math.abs(groundY(o.x) - 16 - b.y) < 30);
      if (obj) { b.y = -99; obj.hit = true; s.score += 100; sfx.eat(); }
    }
    s.foes = s.foes.filter((f) => f.x > -80);
    // crashes
    let crashed = false;
    if (s.grounded && s.invuln <= 0) {
      for (const o of s.objs) {
        const sx = o.x - s.dist;
        if (o.kind === 'crater' && sx > buggyX - o.w / 2 + 12 && sx < buggyX + o.w / 2 - 12) crashed = true;
        if (o.kind !== 'crater' && !o.hit && Math.abs(sx - buggyX) < 30) crashed = true;
      }
    }
    if (s.invuln <= 0 && s.bullets.some((b) => b.foe && Math.abs(b.x - buggyX) < 30 && Math.abs(b.y - (gy + s.py - 24)) < 26)) crashed = true;
    if (crashed) {
      s.lives--; s.invuln = 2.2; sfx.hit();
      // clear nearby hazards so respawn is fair
      s.objs = s.objs.filter((o) => Math.abs(o.x - s.dist - buggyX) > 260);
      s.bullets = s.bullets.filter((b) => !b.foe);
      if (s.lives <= 0) { submit(Math.floor(s.score)); sfx.over(); setPhase('over'); }
    }
    // checkpoint = level up every 4000m
    if (s.dist > s.level * 4000) {
      s.level++; s.score += 500; sfx.score();
    }
    setHud({ score: Math.floor(s.score), lives: s.lives, level: s.level, dist: Math.floor(s.dist / 10) });
    draw();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#050816'); sky.addColorStop(0.7, '#1e1b4b'); sky.addColorStop(1, '#312e81');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f8fafc';
    for (let i = 0; i < 60; i++) { const x = (i * 137 - s.dist * 0.08) % W; ctx.fillRect(x < 0 ? x + W : x, (i * 53) % 220, 2, 2); }
    // Earth + mountains (parallax)
    ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(W - 110, 72, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.ellipse(W - 122, 62, 16, 9, 0.5, 0, Math.PI * 2); ctx.ellipse(W - 96, 84, 12, 7, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#27224d';
    ctx.beginPath(); ctx.moveTo(0, 330);
    for (let x = 0; x <= W; x += 24) ctx.lineTo(x, 300 - Math.abs(Math.sin((x + s.dist * 0.25) * 0.008)) * 74);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
    // lunar ground
    ctx.fillStyle = '#a8a29e'; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 12) ctx.lineTo(x, groundY(s.dist + x));
    ctx.lineTo(W, H); ctx.fill();
    ctx.fillStyle = '#78716c';
    for (let x = 0; x <= W; x += 46) { const wx = Math.floor((s.dist + x) / 46) * 46; ctx.beginPath(); ctx.ellipse(wx - s.dist, groundY(wx) + 16, 12, 4, 0, 0, Math.PI * 2); ctx.fill(); }
    // checkpoint flag
    const cpX = s.level * 4000 - s.dist;
    if (cpX > -40 && cpX < W + 40) {
      const cy = groundY(s.level * 4000);
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cpX, cy); ctx.lineTo(cpX, cy - 74); ctx.stroke();
      ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.moveTo(cpX, cy - 74); ctx.lineTo(cpX + 34, cy - 63); ctx.lineTo(cpX, cy - 52); ctx.fill();
    }
    for (const o of s.objs) {
      const sx = o.x - s.dist; if (sx < -120 || sx > W + 120 || o.hit) continue;
      const oy = groundY(o.x);
      if (o.kind === 'crater') {
        ctx.fillStyle = '#44403c'; ctx.beginPath(); ctx.ellipse(sx, oy + 4, o.w / 2, 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(sx, oy + 2, o.w / 2, 12, 0, Math.PI, Math.PI * 2); ctx.stroke();
      } else if (o.kind === 'rock') {
        ctx.fillStyle = '#57534e'; ctx.beginPath(); ctx.moveTo(sx - 18, oy); ctx.lineTo(sx - 8, oy - 30); ctx.lineTo(sx + 8, oy - 38); ctx.lineTo(sx + 19, oy); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#a8a29e'; ctx.beginPath(); ctx.moveTo(sx - 8, oy - 30); ctx.lineTo(sx + 8, oy - 38); ctx.lineTo(sx + 4, oy - 14); ctx.lineTo(sx - 10, oy - 12); ctx.fill();
      } else {
        ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(sx, oy - 10, 11, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fca5a5'; ctx.lineWidth = 3;
        for (let a = 0; a < 6; a++) { ctx.beginPath(); ctx.moveTo(sx, oy - 10); ctx.lineTo(sx + Math.cos(a) * 17, oy - 10 + Math.sin(a) * 17); ctx.stroke(); }
        if (Math.floor(s.time * 4) % 2) { ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(sx, oy - 10, 4, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    for (const f of s.foes) {
      ctx.save(); ctx.translate(f.x, f.y);
      ctx.fillStyle = '#94a3b8'; ctx.beginPath(); ctx.ellipse(0, 6, 34, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#67e8f9'; ctx.beginPath(); ctx.ellipse(0, -4, 16, 12, 0, Math.PI, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f472b6';
      for (let i = -2; i <= 2; i++) if (Math.floor(s.time * 6 + i) % 2) { ctx.beginPath(); ctx.arc(i * 13, 10, 3.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    for (const b of s.bullets) { ctx.fillStyle = b.foe ? '#fb7185' : '#fde047'; ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, Math.PI * 2); ctx.fill(); }
    // buggy
    const bx = 150, by = groundY(s.dist + bx) + s.py;
    if (!(s.invuln > 0 && Math.floor(s.time * 10) % 2)) {
      ctx.save(); ctx.translate(bx, by);
      ctx.rotate(s.grounded ? Math.atan2(groundY(s.dist + bx + 24) - groundY(s.dist + bx - 24), 48) : Math.max(-0.3, Math.min(0.4, s.vy / 1600)));
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(-34, -34, 62, 20);
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(-16, -52, 34, 20);
      ctx.fillStyle = '#bae6fd'; ctx.fillRect(-10, -48, 22, 13);
      ctx.fillStyle = '#78350f'; ctx.fillRect(24, -30, 16, 6); ctx.fillRect(0, -62, 6, 14);
      for (const wx of [-24, 0, 24]) {
        ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(wx, -8, 13, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 3;
        const a = s.dist / 13;
        ctx.beginPath(); ctx.moveTo(wx - Math.cos(a) * 10, -8 - Math.sin(a) * 10); ctx.lineTo(wx + Math.cos(a) * 10, -8 + Math.sin(a) * 10); ctx.stroke();
      }
      ctx.restore();
    }
  };
  useEffect(() => { draw(); }, []); // eslint-disable-line

  const btn = (name: string, label: string) => (
    <button type="button" aria-label={label} className="btn-secondary flex-1 !py-3 text-lg touch-none select-none"
      onPointerDown={() => touchRef.current.add(name)} onPointerUp={() => touchRef.current.delete(name)} onPointerLeave={() => touchRef.current.delete(name)}>{label}</button>
  );
  return (
    <div data-testid="moon-patrol-board" data-score={hud.score} data-distance={hud.dist} data-status={phase}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, hud.lives))], ['Level', hud.level], ['Distance', `${hud.dist}m`]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPhase(phase === 'playing' ? 'paused' : 'playing')} aria-label={phase === 'playing' ? 'Pause' : 'Resume'}>{phase === 'playing' ? <Pause size={15} /> : <Play size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow-lg" />
        {phase !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-2xl font-black">{phase === 'over' ? 'Buggy Destroyed' : phase === 'paused' ? 'Paused' : '🌙 Moon Patrol'}</p>
              <p className="mt-1 text-sm opacity-80">{phase === 'over' ? `Score ${hud.score} · ${hud.dist}m · Level ${hud.level}` : 'Jump craters, blast rocks and UFOs, reach the green checkpoint flags.'}</p>
              <button type="button" className="btn-primary mt-4" onClick={phase === 'paused' ? () => setPhase('playing') : start}>{phase === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] gap-2 sm:hidden">{btn('arrowleft', '◀')}{btn('jump', '⤒ Jump')}{btn('fire', '🔥 Fire')}{btn('arrowright', '▶')}</div>
      <p className="mt-3 text-center text-sm opacity-70">▲ / W jump · Space fire (forward + up) · ◀ ▶ slow down / speed up</p>
    </div>
  );
}
