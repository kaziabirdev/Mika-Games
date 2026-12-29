import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Bagman: sneak through the mine, carry money bags one at a time to the
// wheelbarrow, and dodge the guards. A dropped bag slows you less; a
// pickaxe stuns a guard. Clear every bag to open the next level.
const W = 720, H = 440;
const FLOORS = [86, 176, 266, 356];
const LADDERS = [110, 330, 540];
interface Guard { x: number; floor: number; dir: number; stun: number; speed: number }
interface S {
  x: number; floor: number; y: number; climbing: number; score: number; lives: number; level: number;
  bags: { x: number; floor: number; taken: boolean }[]; carrying: boolean; delivered: number;
  guards: Guard[]; keys: Set<string>; hurtT: number; pickaxe: boolean; msg: string; facing: number;
}
function fresh(level: number, score: number, lives: number): S {
  const bagSpots: [number, number][] = [[400, 3], [180, 0], [620, 0], [250, 1], [470, 1], [150, 2], [650, 2], [90, 3]];
  return { x: 640, floor: 3, y: FLOORS[3], climbing: -1, score, lives, level,
    bags: bagSpots.slice(0, 5 + Math.min(3, level)).map(([x, floor]) => ({ x, floor, taken: false })),
    carrying: false, delivered: 0,
    guards: Array.from({ length: Math.min(4, 1 + level) }, (_, i) => ({ x: 140 + i * 170, floor: i % 4, dir: i % 2 ? -1 : 1, stun: 0, speed: 52 + level * 9 + i * 6 })),
    keys: new Set(), hurtT: 0, pickaxe: true, facing: -1,
    msg: `Level ${level}: carry every 💰 bag to the wheelbarrow (bottom right). Guards are patrolling!` };
}
export default function Bagman() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, delivered: 0, total: 6, carrying: 0 });
  const { best, submit } = useHighScore('bagman');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      const s = sRef.current;
      if (!e.repeat && e.key.toLowerCase() === 'x' && phaseRef.current === 'playing') {
        if (s.carrying) { s.carrying = false; s.bags.push({ x: s.x, floor: s.floor, taken: false }); s.msg = 'Dropped the bag — you move faster empty-handed.'; }
        else if (s.pickaxe) {
          const near = s.guards.find((gd) => gd.floor === s.floor && Math.abs(gd.x - s.x) < 70);
          if (near) { near.stun = 3.2; s.pickaxe = false; s.score += 150; s.msg = '⛏️ Guard stunned! +150. Grab another pickaxe (bottom left).'; sfx.score(); }
        }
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
    s.hurtT = Math.max(0, s.hurtT - dt);
    const speed = s.carrying ? 148 : 215;
    if (s.climbing >= 0) {
      const targetY = FLOORS[s.climbing];
      s.y += Math.sign(targetY - s.y) * 190 * dt;
      if (Math.abs(s.y - targetY) < 6) { s.y = targetY; s.floor = s.climbing; s.climbing = -1; }
    } else {
      if (s.keys.has('arrowleft') || s.keys.has('a')) { s.x -= speed * dt; s.facing = -1; }
      if (s.keys.has('arrowright') || s.keys.has('d')) { s.x += speed * dt; s.facing = 1; }
      s.x = Math.max(28, Math.min(W - 28, s.x));
      const nearLadder = LADDERS.some((lx) => Math.abs(s.x - lx) < 26);
      if (nearLadder && (s.keys.has('arrowup') || s.keys.has('w')) && s.floor > 0) s.climbing = s.floor - 1;
      if (nearLadder && (s.keys.has('arrowdown') || s.keys.has('s')) && s.floor < 3) s.climbing = s.floor + 1;
      s.y = FLOORS[s.floor];
    }
    // pick up / deliver
    if (!s.carrying && s.climbing < 0) {
      const bag = s.bags.find((b) => !b.taken && b.floor === s.floor && Math.abs(b.x - s.x) < 30);
      if (bag) { bag.taken = true; s.carrying = true; s.msg = '💰 Got a bag! Carry it to the wheelbarrow — you are slower now.'; sfx.click(); }
    }
    if (s.carrying && s.floor === 3 && s.x > W - 95) {
      s.carrying = false; s.delivered++; s.score += 400; sfx.score();
      const left = s.bags.filter((b) => !b.taken).length;
      s.msg = left ? `🛒 Delivered! +400. ${left} bag${left > 1 ? 's' : ''} to go.` : '🛒 Last bag delivered!';
      if (!left) {
        const next = fresh(s.level + 1, s.score + 1000, s.lives);
        next.msg = `🎉 Level ${s.level} cleared! +1000. More guards below…`;
        sRef.current = next; sfx.win();
        setHud({ score: next.score, lives: next.lives, level: next.level, delivered: 0, total: next.bags.length, carrying: 0 });
        draw(); return;
      }
    }
    if (!s.pickaxe && s.floor === 3 && s.x < 80) { s.pickaxe = true; s.msg = '⛏️ Pickaxe ready — press X near a guard to stun him.'; }
    for (const gd of s.guards) {
      if (gd.stun > 0) { gd.stun -= dt; continue; }
      // patrol, chase when sharing a floor
      if (gd.floor === s.floor && s.climbing < 0) gd.dir = Math.sign(s.x - gd.x) || gd.dir;
      gd.x += gd.dir * gd.speed * (gd.floor === s.floor ? 1.25 : 1) * dt;
      if (gd.x < 36) { gd.x = 36; gd.dir = 1; }
      if (gd.x > W - 36) { gd.x = W - 36; gd.dir = -1; }
      if (Math.random() < dt * 0.12) {
        const ladder = LADDERS[Math.floor(Math.random() * LADDERS.length)];
        if (Math.abs(gd.x - ladder) < 30) gd.floor = Math.max(0, Math.min(3, gd.floor + (Math.random() < 0.5 ? -1 : 1)));
      }
      if (gd.floor === s.floor && s.climbing < 0 && Math.abs(gd.x - s.x) < 30 && s.hurtT <= 0) {
        s.lives--; s.hurtT = 2; sfx.hit();
        if (s.carrying) { s.carrying = false; s.bags.push({ x: s.x, floor: s.floor, taken: false }); }
        s.x = 640; s.floor = 3; s.y = FLOORS[3];
        s.msg = '👮 Caught! Back to the wheelbarrow corner…';
        if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
      }
    }
    setHud({ score: s.score, lives: Math.max(0, s.lives), level: s.level, delivered: s.delivered, total: s.delivered + s.bags.filter((b) => !b.taken).length + (s.carrying ? 1 : 0), carrying: s.carrying ? 1 : 0 });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    g.fillStyle = '#292524'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#44403c';
    for (let i = 0; i < 40; i++) g.fillRect((i * 83) % W, (i * 57) % H, 26, 10);
    for (const fy of FLOORS) { g.fillStyle = '#78716c'; g.fillRect(0, fy + 18, W, 12); g.fillStyle = '#a8a29e'; g.fillRect(0, fy + 18, W, 3); }
    g.strokeStyle = '#d6d3d1'; g.lineWidth = 4;
    for (const lx of LADDERS) {
      g.beginPath(); g.moveTo(lx - 13, FLOORS[0] + 18); g.lineTo(lx - 13, FLOORS[3] + 18);
      g.moveTo(lx + 13, FLOORS[0] + 18); g.lineTo(lx + 13, FLOORS[3] + 18); g.stroke();
      g.lineWidth = 3;
      for (let y = FLOORS[0] + 30; y < FLOORS[3] + 18; y += 22) { g.beginPath(); g.moveTo(lx - 13, y); g.lineTo(lx + 13, y); g.stroke(); }
      g.lineWidth = 4;
    }
    g.font = '34px serif'; g.textAlign = 'center';
    g.fillText('🛒', W - 48, FLOORS[3] + 14);
    if (!s.pickaxe) g.fillText('⛏️', 46, FLOORS[3] + 14);
    for (const b of s.bags) if (!b.taken) g.fillText('💰', b.x, FLOORS[b.floor] + 14);
    for (const gd of s.guards) {
      g.fillText(gd.stun > 0 ? '😵' : '👮', gd.x, FLOORS[gd.floor] + 14);
      if (gd.stun > 0) { g.font = '18px serif'; g.fillText('💫', gd.x, FLOORS[gd.floor] - 22); g.font = '34px serif'; }
    }
    if (!(s.hurtT > 0 && Math.floor(performance.now() / 90) % 2)) {
      g.fillText('🦹', s.x, s.y + 14);
      if (s.carrying) { g.font = '24px serif'; g.fillText('💰', s.x + s.facing * 22, s.y - 16); }
      if (s.pickaxe) { g.font = '20px serif'; g.fillText('⛏️', s.x - s.facing * 20, s.y - 8); }
    }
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
    <div data-testid="bagman-board" data-score={hud.score} data-level={hud.level} data-delivered={hud.delivered} data-carrying={hud.carrying} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Lives', '🦹'.repeat(hud.lives)], ['Level', hud.level], ['Bags', `${hud.delivered}/${hud.total}`], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Sneak again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-stone-100 px-4 py-2 text-sm font-medium dark:bg-stone-800" aria-live="polite">
        {phase === 'over' ? `👮 Busted for good — score ${hud.score}, level ${hud.level}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Bagman game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {btn('ArrowLeft', '◀')}{btn('ArrowRight', '▶')}{btn('ArrowUp', '▲ Ladder')}{btn('ArrowDown', '▼ Ladder')}{btn('x', '⛏️/Drop', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD move and climb · X drops a bag or swings the pickaxe. Carrying slows you down — plan your route!</p>
    </div>
  );
}
