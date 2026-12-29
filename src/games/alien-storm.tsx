import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Twin-stick arena: WASD move, mouse/arrows aim+fire (dual touch sticks on
// mobile). Waves of chasers, spitters and splitters; a boss every 5 waves;
// pickups for spread shot, shield and health.
const W = 720, H = 520;
interface Foe { x: number; y: number; hp: number; kind: 'chaser' | 'spitter' | 'splitter' | 'mini' | 'boss'; t: number; spitT: number }
interface Bullet { x: number; y: number; vx: number; vy: number; foe: boolean }
interface Pickup { x: number; y: number; kind: 'spread' | 'shield' | 'health'; t: number }
interface State {
  px: number; py: number; aim: number; foes: Foe[]; bullets: Bullet[]; pickups: Pickup[];
  score: number; hp: number; wave: number; toSpawn: number; spawnT: number; fireCd: number;
  spreadT: number; shieldT: number; invuln: number; time: number; kills: number;
}
function fresh(wave: number, score: number, hp: number): State {
  return { px: W / 2, py: H / 2, aim: 0, foes: [], bullets: [], pickups: [], score, hp, wave, toSpawn: wave % 5 === 0 ? 1 : 6 + wave * 3, spawnT: 0.4, fireCd: 0, spreadT: 0, shieldT: 0, invuln: 0, time: 0, kills: 0 };
}
const FOE_HP = { chaser: 2, spitter: 3, splitter: 4, mini: 1, boss: 90 };
const FOE_PTS = { chaser: 50, spitter: 80, splitter: 90, mini: 30, boss: 1500 };

export default function AlienStorm() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh(1, 0, 100));
  const keysRef = useRef<Set<string>>(new Set());
  const mouseRef = useRef<{ x: number; y: number; down: boolean } | null>(null);
  const sticksRef = useRef<{ move: { id: number; x: number; y: number; dx: number; dy: number } | null; aim: { id: number; x: number; y: number; dx: number; dy: number } | null }>({ move: null, aim: null });
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, hp: 100, wave: 1, foes: 0 });
  const { best, submit } = useHighScore('alien-storm');
  const start = () => { stateRef.current = fresh(1, 0, 100); setHud({ score: 0, hp: 100, wave: 1, foes: 0 }); setPhase('playing'); };
  useKeys((e) => { keysRef.current.add(e.key.toLowerCase()); if (e.key.startsWith('Arrow')) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.time += dt; s.fireCd -= dt; s.spreadT -= dt; s.shieldT -= dt; s.invuln -= dt;
    const k = keysRef.current;
    let mx = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
    let my = (k.has('s') ? 1 : 0) - (k.has('w') ? 1 : 0);
    if (sticksRef.current.move) { mx = sticksRef.current.move.dx; my = sticksRef.current.move.dy; }
    const ml = Math.hypot(mx, my) || 1;
    if (mx || my) { s.px += (mx / ml) * 265 * dt; s.py += (my / ml) * 265 * dt; }
    s.px = Math.max(20, Math.min(W - 20, s.px)); s.py = Math.max(20, Math.min(H - 20, s.py));
    // aim: mouse, arrow keys, or right stick
    let firing = false;
    if (mouseRef.current) { s.aim = Math.atan2(mouseRef.current.y - s.py, mouseRef.current.x - s.px); firing = mouseRef.current.down; }
    const ax = (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0);
    const ay = (k.has('arrowdown') ? 1 : 0) - (k.has('arrowup') ? 1 : 0);
    if (ax || ay) { s.aim = Math.atan2(ay, ax); firing = true; }
    if (sticksRef.current.aim && Math.hypot(sticksRef.current.aim.dx, sticksRef.current.aim.dy) > 0.25) {
      s.aim = Math.atan2(sticksRef.current.aim.dy, sticksRef.current.aim.dx); firing = true;
    }
    if (firing && s.fireCd <= 0) {
      const angles = s.spreadT > 0 ? [-0.18, 0, 0.18] : [0];
      for (const off of angles) s.bullets.push({ x: s.px + Math.cos(s.aim + off) * 20, y: s.py + Math.sin(s.aim + off) * 20, vx: Math.cos(s.aim + off) * 620, vy: Math.sin(s.aim + off) * 620, foe: false });
      s.fireCd = 0.16; sfx.click();
    }
    // spawning
    s.spawnT -= dt;
    if (s.toSpawn > 0 && s.spawnT <= 0) {
      s.spawnT = Math.max(0.35, 1.1 - s.wave * 0.05);
      const edge = Math.floor(Math.random() * 4);
      const x = edge === 0 ? -30 : edge === 1 ? W + 30 : Math.random() * W;
      const y = edge === 2 ? -30 : edge === 3 ? H + 30 : Math.random() * H;
      const kind: Foe['kind'] = s.wave % 5 === 0 && s.toSpawn === 1 && !s.foes.some((f) => f.kind === 'boss') ? 'boss'
        : Math.random() < 0.22 && s.wave >= 2 ? 'spitter' : Math.random() < 0.3 && s.wave >= 3 ? 'splitter' : 'chaser';
      s.foes.push({ x, y, hp: FOE_HP[kind] + Math.floor(s.wave / 4), kind, t: Math.random() * 6, spitT: 1 + Math.random() * 2 });
      s.toSpawn--;
    }
    for (const f of s.foes) {
      f.t += dt;
      const dx = s.px - f.x, dy = s.py - f.y, d = Math.hypot(dx, dy) || 1;
      const speed = f.kind === 'boss' ? 52 : f.kind === 'mini' ? 168 : f.kind === 'spitter' ? 86 : 118 + s.wave * 4;
      const keepAway = f.kind === 'spitter' && d < 230;
      f.x += (dx / d) * speed * dt * (keepAway ? -0.7 : 1) + Math.sin(f.t * 3) * 22 * dt;
      f.y += (dy / d) * speed * dt * (keepAway ? -0.7 : 1) + Math.cos(f.t * 2.6) * 22 * dt;
      if ((f.kind === 'spitter' || f.kind === 'boss') && d < 460) {
        f.spitT -= dt;
        if (f.spitT <= 0) {
          f.spitT = f.kind === 'boss' ? 1.1 : 2.2;
          const shots = f.kind === 'boss' ? [-0.3, 0, 0.3] : [0];
          for (const off of shots) {
            const a = Math.atan2(dy, dx) + off;
            s.bullets.push({ x: f.x, y: f.y, vx: Math.cos(a) * 270, vy: Math.sin(a) * 270, foe: true });
          }
        }
      }
      // contact damage
      if (d < (f.kind === 'boss' ? 58 : 30) && s.invuln <= 0) {
        if (s.shieldT > 0) { s.shieldT = 0; s.invuln = 1.2; f.hp -= 3; }
        else { s.hp -= f.kind === 'boss' ? 26 : 12; s.invuln = 0.9; sfx.hit(); }
        f.x -= (dx / d) * 46; f.y -= (dy / d) * 46;
      }
    }
    for (const b of s.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    s.bullets = s.bullets.filter((b) => b.x > -30 && b.x < W + 30 && b.y > -30 && b.y < H + 30);
    for (const b of s.bullets.filter((x) => !x.foe)) {
      const hit = s.foes.find((f) => Math.hypot(f.x - b.x, f.y - b.y) < (f.kind === 'boss' ? 52 : 24));
      if (hit) { b.x = -99; hit.hp--; if (hit.hp <= 0) killFoe(s, hit); else sfx.hit(); }
    }
    for (const b of s.bullets.filter((x) => x.foe)) {
      if (Math.hypot(b.x - s.px, b.y - s.py) < 20 && s.invuln <= 0) {
        b.x = -99;
        if (s.shieldT > 0) { s.shieldT = 0; s.invuln = 1; }
        else { s.hp -= 10; s.invuln = 0.7; sfx.hit(); }
      }
    }
    s.foes = s.foes.filter((f) => f.hp > 0);
    for (const p of s.pickups) {
      p.t -= dt;
      if (Math.hypot(p.x - s.px, p.y - s.py) < 30) {
        p.t = 0;
        if (p.kind === 'spread') s.spreadT = 12;
        if (p.kind === 'shield') s.shieldT = 20;
        if (p.kind === 'health') s.hp = Math.min(100, s.hp + 30);
        sfx.score();
      }
    }
    s.pickups = s.pickups.filter((p) => p.t > 0);
    if (s.hp <= 0) { submit(s.score); sfx.over(); setPhase('over'); }
    else if (s.toSpawn === 0 && s.foes.length === 0) {
      const next = fresh(s.wave + 1, s.score + 300, Math.min(100, s.hp + 15));
      next.px = s.px; next.py = s.py; next.kills = s.kills; next.spreadT = s.spreadT; next.shieldT = s.shieldT;
      stateRef.current = next; sfx.score();
    }
    setHud({ score: stateRef.current.score, hp: Math.max(0, Math.ceil(stateRef.current.hp)), wave: stateRef.current.wave, foes: stateRef.current.foes.length + stateRef.current.toSpawn });
    draw();
  });

  function killFoe(s: State, f: Foe) {
    s.score += FOE_PTS[f.kind]; s.kills++; sfx.eat();
    if (f.kind === 'splitter') for (let i = 0; i < 3; i++) s.foes.push({ x: f.x + (i - 1) * 22, y: f.y + (i % 2) * 18 - 9, hp: 1, kind: 'mini', t: i, spitT: 9 });
    if (Math.random() < 0.14 || f.kind === 'boss') {
      const kinds: Pickup['kind'][] = ['spread', 'shield', 'health'];
      s.pickups.push({ x: f.x, y: f.y, kind: kinds[Math.floor(Math.random() * 3)], t: 12 });
    }
  }

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const grad = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 520);
    grad.addColorStop(0, '#172554'); grad.addColorStop(1, '#020617');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(56,189,248,0.14)'; ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    for (const p of s.pickups) {
      ctx.save(); ctx.translate(p.x, p.y + Math.sin(s.time * 4) * 4);
      ctx.fillStyle = p.kind === 'spread' ? '#f59e0b' : p.kind === 'shield' ? '#38bdf8' : '#22c55e';
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
      ctx.font = '15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.kind === 'spread' ? '🔱' : p.kind === 'shield' ? '🛡️' : '❤️', 0, 1);
      ctx.restore();
    }
    for (const f of s.foes) {
      ctx.save(); ctx.translate(f.x, f.y);
      const r = f.kind === 'boss' ? 48 : f.kind === 'mini' ? 13 : 21;
      const body = f.kind === 'boss' ? '#dc2626' : f.kind === 'spitter' ? '#a855f7' : f.kind === 'splitter' ? '#f97316' : '#22c55e';
      ctx.fillStyle = body;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + f.t;
        const rr = r * (i % 2 ? 0.78 : 1.08);
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.arc(r * 0.32, -r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.12, r * 0.1, 0, Math.PI * 2); ctx.arc(r * 0.32, -r * 0.12, r * 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, r * 0.42, r * 0.34, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      if (f.kind === 'boss') { ctx.fillStyle = '#450a0a'; ctx.fillRect(-46, -66, 92, 9); ctx.fillStyle = '#ef4444'; ctx.fillRect(-46, -66, 92 * Math.max(0, f.hp / 90), 9); }
      ctx.restore();
    }
    for (const b of s.bullets) { ctx.fillStyle = b.foe ? '#e879f9' : '#fde047'; ctx.beginPath(); ctx.arc(b.x, b.y, b.foe ? 6 : 4, 0, Math.PI * 2); ctx.fill(); }
    // player
    if (!(s.invuln > 0 && Math.floor(s.time * 12) % 2)) {
      ctx.save(); ctx.translate(s.px, s.py); ctx.rotate(s.aim);
      ctx.fillStyle = '#e2e8f0'; ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-14, -13); ctx.lineTo(-8, 0); ctx.lineTo(-14, 13); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8b5cf6'; ctx.beginPath(); ctx.arc(2, 0, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#334155'; ctx.fillRect(14, -3, 16, 6);
      ctx.restore();
      if (s.shieldT > 0) { ctx.strokeStyle = 'rgba(56,189,248,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s.px, s.py, 30 + Math.sin(s.time * 5) * 3, 0, Math.PI * 2); ctx.stroke(); }
    }
    // touch sticks
    for (const stick of [sticksRef.current.move, sticksRef.current.aim]) {
      if (!stick) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(stick.x, stick.y, 42, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(stick.x + stick.dx * 34, stick.y + stick.dy * 34, 17, 0, Math.PI * 2); ctx.fill();
    }
  };
  useEffect(() => { draw(); }, []); // eslint-disable-line

  const local = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width * W, y: (e.clientY - rect.top) / rect.height * H };
  };
  return (
    <div data-testid="alien-storm-board" data-score={hud.score} data-wave={hud.wave} data-status={phase}>
      <Hud items={[['Score', hud.score], ['Best', best], ['HP', hud.hp], ['Wave', hud.wave], ['Aliens left', hud.foes]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPhase(phase === 'playing' ? 'paused' : 'playing')} aria-label={phase === 'playing' ? 'Pause' : 'Resume'}>{phase === 'playing' ? <Pause size={15} /> : <Play size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl shadow-lg"
          onPointerDown={(e) => {
            const p = local(e);
            if (e.pointerType === 'touch') {
              const side = p.x < W / 2 ? 'move' : 'aim';
              sticksRef.current[side] = { id: e.pointerId, x: p.x, y: p.y, dx: 0, dy: 0 };
            } else mouseRef.current = { ...p, down: true };
          }}
          onPointerMove={(e) => {
            const p = local(e);
            if (e.pointerType === 'touch') {
              for (const side of ['move', 'aim'] as const) {
                const st = sticksRef.current[side];
                if (st && st.id === e.pointerId) {
                  const dx = (p.x - st.x) / 42, dy = (p.y - st.y) / 42;
                  const l = Math.hypot(dx, dy);
                  st.dx = l > 1 ? dx / l : dx; st.dy = l > 1 ? dy / l : dy;
                }
              }
            } else if (mouseRef.current) mouseRef.current = { ...p, down: mouseRef.current.down };
            else mouseRef.current = { ...p, down: false };
          }}
          onPointerUp={(e) => {
            if (e.pointerType === 'touch') {
              for (const side of ['move', 'aim'] as const) if (sticksRef.current[side]?.id === e.pointerId) sticksRef.current[side] = null;
            } else if (mouseRef.current) mouseRef.current.down = false;
          }}
          onPointerLeave={() => { if (mouseRef.current) mouseRef.current.down = false; }} />
        {phase !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-2xl font-black">{phase === 'over' ? 'Ship Destroyed' : phase === 'paused' ? 'Paused' : '👽 Alien Storm'}</p>
              <p className="mt-1 text-sm opacity-80">{phase === 'over' ? `Score ${hud.score} · Wave ${hud.wave}` : 'Survive the waves — a boss arrives every 5th wave.'}</p>
              <button type="button" className="btn-primary mt-4" onClick={phase === 'paused' ? () => setPhase('playing') : start}>{phase === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">WASD move · mouse aim + hold to fire (or arrow keys) · touch: left stick move, right stick aim</p>
    </div>
  );
}
