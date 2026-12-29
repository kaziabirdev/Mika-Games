import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Scramble: side-scrolling jet over scrolling terrain and through caves.
// Fuel constantly drains — bomb fuel tanks to refuel. Missiles fly forward,
// bombs arc down. Reach the enemy base at the end of each sector.
const W = 720, H = 440;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; hp: number; t: number }
interface S {
  x: number; y: number; fuel: number; score: number; lives: number; sector: number; dist: number;
  terrain: number[]; ceil: number[]; ents: Ent[]; shots: Ent[]; bombs: Ent[]; keys: Set<string>;
  fireCd: number; bombCd: number; msg: string; boom: number; spawnT: number;
}
const SECTOR_LEN = 2600;
function fresh(sector: number, score: number, lives: number): S {
  const terrain: number[] = [], ceil: number[] = [];
  let h = 330, c = 40;
  for (let i = 0; i < 200; i++) {
    const cave = i > 60 && i < 150;
    h = Math.max(cave ? 300 : 250, Math.min(400, h + (Math.random() - 0.5) * 46));
    c = cave ? Math.max(70, Math.min(190, c + (Math.random() - 0.5) * 40)) : Math.max(0, c - 8);
    terrain.push(h); ceil.push(c);
  }
  return { x: 120, y: 200, fuel: 100, score, lives, sector, dist: 0, terrain, ceil, ents: [], shots: [], bombs: [],
    keys: new Set(), fireCd: 0, bombCd: 0, boom: 0, spawnT: 0,
    msg: `Sector ${sector}: bomb ⛽ fuel tanks to refuel, reach the base at the end!` };
}
const groundAt = (s: S, wx: number) => s.terrain[Math.min(199, Math.max(0, Math.floor(wx / 40)))] ?? 340;
const ceilAt = (s: S, wx: number) => s.ceil[Math.min(199, Math.max(0, Math.floor(wx / 40)))] ?? 0;

export default function Scramble() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, fuel: 100, lives: 3, sector: 1, dist: 0 });
  const { best, submit } = useHighScore('scramble');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useKeys((e) => {
    const s = sRef.current;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    s.keys.add(e.key.toLowerCase());
    if (e.key === ' ' && phaseRef.current === 'ready') start();
  });
  // keyup listener
  if (typeof window !== 'undefined' && !(window as unknown as { __scr?: boolean }).__scr) {
    (window as unknown as { __scr?: boolean }).__scr = true;
    window.addEventListener('keyup', (e) => sRef.current.keys.delete(e.key.toLowerCase()));
  }

  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const speed = 130 + s.sector * 14 + (s.keys.has('arrowright') || s.keys.has('d') ? 70 : 0) - (s.keys.has('arrowleft') || s.keys.has('a') ? 55 : 0);
    s.dist += speed * dt;
    if (s.keys.has('arrowup') || s.keys.has('w')) s.y -= 210 * dt;
    if (s.keys.has('arrowdown') || s.keys.has('s')) s.y += 210 * dt;
    s.y = Math.max(24, Math.min(H - 24, s.y));
    s.fuel -= dt * (2.6 + s.sector * 0.35);
    s.fireCd -= dt; s.bombCd -= dt; s.boom = Math.max(0, s.boom - dt);
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) { s.shots.push({ x: s.x + 22, y: s.y, vx: 520, vy: 0, kind: 'shot', hp: 1, t: 0 }); s.fireCd = 0.22; sfx.click(); }
    if ((s.keys.has('x') || s.keys.has('b')) && s.bombCd <= 0) { s.bombs.push({ x: s.x + 8, y: s.y + 10, vx: 150, vy: 40, kind: 'bomb', hp: 1, t: 0 }); s.bombCd = 0.55; }
    // spawn ground targets + rockets
    s.spawnT -= dt;
    if (s.spawnT <= 0) {
      s.spawnT = 0.85;
      const wx = s.dist + W + 60;
      const kind = Math.random() < 0.42 ? 'fuel' : Math.random() < 0.55 ? 'rocket' : 'base';
      s.ents.push({ x: wx, y: groundAt(s, wx) - 14, vx: 0, vy: 0, kind, hp: kind === 'base' ? 2 : 1, t: Math.random() * 2 });
    }
    for (const e of s.ents) {
      e.t += dt;
      if (e.kind === 'rocket' && e.x - s.dist < 520 && e.y > groundAt(s, e.x) - 190) e.y -= 150 * dt;
      if (e.kind === 'ufo') { e.x -= 60 * dt; e.y += Math.sin(e.t * 4) * 60 * dt; }
    }
    if (Math.random() < dt * 0.25) s.ents.push({ x: s.dist + W + 40, y: 60 + Math.random() * 140, vx: 0, vy: 0, kind: 'ufo', hp: 1, t: 0 });
    const hit = (p: Ent) => {
      for (const e of s.ents) {
        if (Math.abs(e.x - s.dist - p.x) < 24 && Math.abs(e.y - p.y) < 22) {
          e.hp--; p.hp = 0;
          if (e.hp <= 0) {
            s.score += e.kind === 'fuel' ? 150 : e.kind === 'base' ? 300 : e.kind === 'ufo' ? 200 : 100;
            if (e.kind === 'fuel') { s.fuel = Math.min(100, s.fuel + 34); s.msg = '⛽ Refuelled!'; }
            s.boom = 0.25; sfx.score();
          }
          return;
        }
      }
    };
    for (const p of s.shots) { p.x += p.vx * dt; hit(p); }
    for (const p of s.bombs) { p.x += p.vx * dt; p.vy += 420 * dt; p.y += p.vy * dt; hit(p); if (p.y > groundAt(s, s.dist + p.x)) p.hp = 0; }
    s.shots = s.shots.filter((p) => p.hp > 0 && p.x < W + 40);
    s.bombs = s.bombs.filter((p) => p.hp > 0 && p.y < H + 20);
    s.ents = s.ents.filter((e) => e.hp > 0 && e.x - s.dist > -80);
    // crash checks
    const wx = s.dist + s.x;
    const crashed = s.y + 12 > groundAt(s, wx) || s.y - 12 < ceilAt(s, wx) || s.fuel <= 0 ||
      s.ents.some((e) => Math.abs(e.x - s.dist - s.x) < 24 && Math.abs(e.y - s.y) < 20);
    if (crashed) {
      s.lives--; sfx.hit();
      if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
      else { const keep = fresh(s.sector, s.score, s.lives); keep.msg = s.fuel <= 0 ? 'Out of fuel! Bomb tanks to refuel.' : 'Crashed! Watch the terrain.'; sRef.current = keep; }
    } else if (s.dist >= SECTOR_LEN) {
      s.score += 1000 + Math.round(s.fuel) * 5;
      const keep = fresh(s.sector + 1, s.score, s.lives);
      keep.msg = `🎉 Sector ${s.sector} cleared! +${1000 + Math.round(s.fuel) * 5} bonus. Faster now…`;
      sRef.current = keep; sfx.win();
    }
    setHud({ score: s.score, fuel: Math.max(0, Math.round(s.fuel)), lives: s.lives, sector: s.sector, dist: Math.round((s.dist / SECTOR_LEN) * 100) });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#0f172a'); grad.addColorStop(1, '#1e3a5f');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff88';
    for (let i = 0; i < 40; i++) g.fillRect((i * 173 - s.dist * 0.3) % W, (i * 97) % 260, 2, 2);
    // terrain + ceiling
    g.fillStyle = '#b45309';
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 20) g.lineTo(x, groundAt(s, s.dist + x));
    g.lineTo(W, H); g.fill();
    g.fillStyle = '#92400e';
    g.beginPath(); g.moveTo(0, 0);
    for (let x = 0; x <= W; x += 20) g.lineTo(x, ceilAt(s, s.dist + x));
    g.lineTo(W, 0); g.fill();
    g.font = '24px serif'; g.textAlign = 'center';
    for (const e of s.ents) g.fillText(e.kind === 'fuel' ? '⛽' : e.kind === 'rocket' ? '🚀' : e.kind === 'ufo' ? '🛸' : '🏭', e.x - s.dist, e.y + 8);
    g.fillStyle = '#fde68a';
    for (const p of s.shots) g.fillRect(p.x, p.y - 2, 12, 4);
    g.font = '16px serif';
    for (const p of s.bombs) g.fillText('💣', p.x, p.y);
    if (s.boom > 0) { g.font = '34px serif'; g.fillText('💥', s.x + 60, s.y); }
    g.save(); g.translate(s.x, s.y);
    g.fillStyle = '#e2e8f0'; g.beginPath(); g.moveTo(24, 0); g.lineTo(-16, -9); g.lineTo(-10, 0); g.lineTo(-16, 9); g.closePath(); g.fill();
    g.fillStyle = '#38bdf8'; g.beginPath(); g.arc(6, -3, 5, 0, 7); g.fill();
    g.fillStyle = '#f97316'; g.beginPath(); g.moveTo(-16, 0); g.lineTo(-28 - Math.random() * 8, 3); g.lineTo(-16, 6); g.fill();
    g.restore();
    // fuel bar
    g.fillStyle = '#334155'; g.fillRect(16, 14, 180, 14);
    g.fillStyle = s.fuel < 25 ? '#ef4444' : '#22c55e'; g.fillRect(16, 14, 180 * Math.max(0, s.fuel) / 100, 14);
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left'; g.fillText('FUEL', 20, 25);
  };
  const press = (k: string, down: boolean) => { if (down) sRef.current.keys.add(k); else sRef.current.keys.delete(k); };
  return (
    <div data-testid="scramble-board" data-score={hud.score} data-fuel={hud.fuel} data-sector={hud.sector} data-dist={hud.dist}>
      <Hud items={[['Score', hud.score], ['Fuel', `${hud.fuel}%`], ['Lives', '✈️'.repeat(Math.max(0, hud.lives))], ['Sector', hud.sector], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Fly again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {phase === 'over' ? `💥 Mission over — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Scramble game canvas" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowup', true)} onPointerUp={() => press('arrowup', false)} onPointerLeave={() => press('arrowup', false)}>▲ Up</button>
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowdown', true)} onPointerUp={() => press('arrowdown', false)} onPointerLeave={() => press('arrowdown', false)}>▼ Down</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)} onPointerLeave={() => press(' ', false)}>🔫 Fire</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press('x', true)} onPointerUp={() => press('x', false)} onPointerLeave={() => press('x', false)}>💣 Bomb</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">▲▼ steer · ◀▶ speed · Space missile · X bomb. Fuel drains constantly — bomb ⛽ tanks!</p>
    </div>
  );
}
