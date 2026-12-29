import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Elevator Action: infiltrate the tower, grab the documents behind red
// doors, ride elevators down and escape through the basement garage.
// Enemies shoot; duck their bullets or shoot first. Escalators link floors.
const W = 720, H = 460, FLOORS = 8, FH = 52, TOP = 26;
const floorY = (f: number) => TOP + f * FH + FH - 8;
interface Enemy { x: number; floor: number; dir: number; hp: number; cd: number; t: number }
interface Bullet { x: number; y: number; vx: number; foe: boolean }
interface S {
  x: number; floor: number; y: number; vy: number; dir: number; duck: boolean; onElevator: number;
  elevators: { x: number; y: number; dir: number }[]; enemies: Enemy[]; bullets: Bullet[];
  docs: boolean[]; score: number; lives: number; level: number; msg: string; invuln: number; fireCd: number;
}
function fresh(level: number, score: number, lives: number): S {
  return {
    x: 90, floor: 0, y: floorY(0), vy: 0, dir: 1, duck: false, onElevator: -1,
    elevators: [{ x: 330, y: floorY(0), dir: 1 }, { x: 560, y: floorY(4), dir: -1 }],
    enemies: Array.from({ length: 4 + level }, (_, i) => ({ x: 180 + Math.random() * 440, floor: 1 + (i % (FLOORS - 1)), dir: Math.random() < 0.5 ? -1 : 1, hp: 1, cd: 1 + Math.random() * 2, t: Math.random() * 4 })),
    bullets: [], docs: [false, false, false], score, lives, level, msg: 'Grab the 3 documents behind red doors, then escape at the bottom!', invuln: 0, fireCd: 0,
  };
}
const DOCS = [{ floor: 2, x: 150 }, { floor: 4, x: 620 }, { floor: 6, x: 200 }];
const DOORS = [120, 250, 450, 620];

export default function ElevatorAction() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const keys = useRef<Set<string>>(new Set());
  const touchDir = useRef(0);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, docs: 0, level: 1, floor: 1 });
  const { best, submit } = useHighScore('elevator-action');
  useKeys((e) => { keys.current.add(e.key.toLowerCase()); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);
  const start = () => { sRef.current = fresh(1, 0, 3); setHud({ score: 0, lives: 3, docs: 0, level: 1, floor: 1 }); setPhase('playing'); };

  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    s.invuln = Math.max(0, s.invuln - dt); s.fireCd -= dt;
    const left = keys.current.has('arrowleft') || keys.current.has('a') || touchDir.current < 0;
    const right = keys.current.has('arrowright') || keys.current.has('d') || touchDir.current > 0;
    const up = keys.current.has('arrowup') || keys.current.has('w');
    const down = keys.current.has('arrowdown') || keys.current.has('s');
    s.duck = down && s.onElevator < 0;
    // elevators move; reverse at ends, pause at floors briefly via slow zones
    for (const el of s.elevators) {
      el.y += el.dir * 62 * dt;
      if (el.y > floorY(FLOORS - 1)) { el.y = floorY(FLOORS - 1); el.dir = -1; }
      if (el.y < floorY(0)) { el.y = floorY(0); el.dir = 1; }
    }
    if (s.onElevator >= 0) {
      const el = s.elevators[s.onElevator];
      s.y = el.y; s.x = el.x;
      s.floor = Math.round((s.y - TOP - FH + 8) / FH);
      if ((left || right) && Math.abs(el.y - floorY(Math.max(0, Math.min(FLOORS - 1, s.floor)))) < 7) {
        s.onElevator = -1; s.floor = Math.max(0, Math.min(FLOORS - 1, s.floor)); s.y = floorY(s.floor);
        s.x += left ? -34 : 34;
      }
    } else {
      if (left) { s.x -= 190 * dt; s.dir = -1; }
      if (right) { s.x += 190 * dt; s.dir = 1; }
      s.x = Math.max(34, Math.min(W - 34, s.x));
      // jump
      if (up && s.y >= floorY(s.floor) - 1) { s.vy = -330; }
      if (s.y < floorY(s.floor) || s.vy < 0) { s.vy += 950 * dt; s.y += s.vy * dt; if (s.y > floorY(s.floor)) { s.y = floorY(s.floor); s.vy = 0; } }
      // board elevator
      s.elevators.forEach((el, i) => {
        if (Math.abs(s.x - el.x) < 26 && Math.abs(el.y - floorY(s.floor)) < 8 && (up || down)) { s.onElevator = i; s.msg = '🛗 Riding — ◀ ▶ to step off at a floor.'; }
      });
      // escalators at x=70 (down) and x=665 (up) between floors
      if (down && s.x < 92 && s.floor < FLOORS - 1 && s.y >= floorY(s.floor) - 1) { s.floor++; s.y = floorY(s.floor); s.x = 110; s.msg = 'Escalator down.'; }
      if (up && s.x > W - 92 && s.floor > 0 && s.y >= floorY(s.floor) - 1) { s.floor--; s.y = floorY(s.floor); s.x = W - 110; s.msg = 'Escalator up.'; }
      // documents behind red doors: press up at door
      DOCS.forEach((d, i) => {
        if (!s.docs[i] && s.floor === d.floor && Math.abs(s.x - d.x) < 30 && up) {
          s.docs[i] = true; s.score += 500; s.msg = `📄 Document ${s.docs.filter(Boolean).length}/3 secured! +500`; sfx.score();
        }
      });
      // escape
      if (s.floor === FLOORS - 1 && s.x > W - 120 && s.docs.every(Boolean)) {
        s.score += 1000;
        const next = fresh(s.level + 1, s.score, s.lives);
        next.msg = `🚗 Escaped! Building ${next.level} — more guards!`;
        sRef.current = next; sfx.win(); submit(next.score);
        setHud({ score: next.score, lives: next.lives, docs: 0, level: next.level, floor: 1 });
        draw(); return;
      }
    }
    if ((keys.current.has(' ') || keys.current.has('z')) && s.fireCd <= 0 && s.onElevator < 0) {
      s.fireCd = 0.32;
      s.bullets.push({ x: s.x + s.dir * 16, y: s.y - (s.duck ? 14 : 26), vx: s.dir * 560, foe: false });
      sfx.click();
    }
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      e.t += dt; e.cd -= dt;
      const sameFloor = e.floor === s.floor && s.onElevator < 0;
      if (sameFloor && Math.abs(e.x - s.x) > 90) e.dir = e.x < s.x ? 1 : -1;
      else if (Math.random() < dt * 0.25) e.dir *= -1;
      e.x += e.dir * (44 + s.level * 5) * dt;
      if (e.x < 60) { e.x = 60; e.dir = 1; } if (e.x > W - 60) { e.x = W - 60; e.dir = -1; }
      if (sameFloor && e.cd <= 0 && Math.abs(e.x - s.x) < 430) {
        e.cd = 1.5 + Math.random();
        e.dir = e.x < s.x ? 1 : -1;
        s.bullets.push({ x: e.x + e.dir * 14, y: floorY(e.floor) - 26, vx: e.dir * 380, foe: true });
      }
    }
    for (const b of s.bullets) {
      b.x += b.vx * dt;
      if (!b.foe) {
        for (const e of s.enemies) if (e.hp > 0 && Math.abs(b.y - (floorY(e.floor) - 22)) < 24 && Math.abs(b.x - e.x) < 15) { e.hp = 0; b.x = 1e9; s.score += 200; sfx.score(); }
      } else if (s.onElevator < 0 && Math.abs(b.x - s.x) < 13 && Math.abs(b.y - (s.y - (s.duck ? 12 : 24))) < (s.duck ? 10 : 22) && s.invuln <= 0) {
        b.x = 1e9; s.lives--; s.invuln = 2; sfx.hit();
        s.msg = s.lives > 0 ? '💥 Hit! Duck (▼) under their shots.' : 'Captured!';
        if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
        else { s.x = 90; s.floor = 0; s.y = floorY(0); }
      }
    }
    s.bullets = s.bullets.filter((b) => Math.abs(b.x) < 1e8 && b.x > 10 && b.x < W - 10);
    setHud({ score: s.score, lives: Math.max(0, s.lives), docs: s.docs.filter(Boolean).length, level: s.level, floor: s.floor + 1 });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = sRef.current;
    ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, W, H);
    for (let f = 0; f < FLOORS; f++) {
      const y = TOP + f * FH;
      ctx.fillStyle = f % 2 ? '#1f2937' : '#243044'; ctx.fillRect(24, y, W - 48, FH - 4);
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(24, y + FH - 8, W - 48, 4);
      for (const dx of DOORS) {
        const isDoc = DOCS.some((d, i) => d.floor === f && d.x === dx && !s.docs[i]);
        ctx.fillStyle = isDoc ? '#dc2626' : '#475569';
        ctx.fillRect(dx - 15, y + 8, 30, FH - 16);
        ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(dx + 9, y + FH / 2, 2.6, 0, Math.PI * 2); ctx.fill();
        if (isDoc) { ctx.font = '13px serif'; ctx.textAlign = 'center'; ctx.fillText('📄', dx, y + 20); }
      }
      ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(`F${FLOORS - f}`, 30, y + 15);
    }
    // escalators + garage
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(52, floorY(0)); ctx.lineTo(84, floorY(1)); ctx.stroke();
    ctx.fillStyle = s.docs.every(Boolean) ? '#22c55e' : '#334155';
    ctx.fillRect(W - 118, floorY(FLOORS - 1) - 34, 88, 34);
    ctx.font = '22px serif'; ctx.textAlign = 'center'; ctx.fillText('🚗', W - 74, floorY(FLOORS - 1) - 8);
    for (const el of s.elevators) {
      ctx.fillStyle = 'rgba(56,189,248,0.25)'; ctx.fillRect(el.x - 26, TOP, 52, FLOORS * FH - 4);
      ctx.fillStyle = '#0ea5e9'; ctx.fillRect(el.x - 26, el.y - 40, 52, 40);
      ctx.fillStyle = '#e0f2fe'; ctx.fillRect(el.x - 20, el.y - 34, 40, 30);
    }
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const y = floorY(e.floor);
      ctx.font = '26px serif'; ctx.textAlign = 'center'; ctx.fillText('🕴️', e.x, y - 2);
    }
    ctx.fillStyle = '#facc15';
    for (const b of s.bullets) { ctx.fillStyle = b.foe ? '#f87171' : '#facc15'; ctx.fillRect(b.x - 4, b.y - 1.5, 8, 3); }
    if (s.invuln <= 0 || Math.floor(performance.now() / 130) % 2 === 0) {
      ctx.font = s.duck ? '20px serif' : '28px serif'; ctx.textAlign = 'center';
      ctx.fillText('🕵️', s.x, s.y - (s.duck ? 0 : 2));
    }
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(60, 2, W - 120, 22);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s.msg, W / 2, 17);
  };
  useEffect(() => { draw(); });
  return (
    <div data-testid="elevator-board" data-score={hud.score} data-docs={hud.docs} data-floor={hud.floor} data-status={phase}>
      <Hud items={[['Score', hud.score], ['Lives', '❤️'.repeat(hud.lives)], ['Documents', `${hud.docs}/3`], ['Building', hud.level], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Play'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Elevator Action game canvas" />
      <div className="mt-2 flex flex-wrap gap-2">
        {[['◀', () => { touchDir.current = -1; }], ['▶', () => { touchDir.current = 1; }]].map(([label, fn]) => (
          <button key={label as string} type="button" className="btn-secondary flex-1" onPointerDown={fn as () => void} onPointerUp={() => { touchDir.current = 0; }} onPointerLeave={() => { touchDir.current = 0; }}>{label as string}</button>
        ))}
        <button type="button" className="btn-secondary flex-1" onPointerDown={() => keys.current.add('arrowup')} onPointerUp={() => keys.current.delete('arrowup')}>▲ Door / Lift</button>
        <button type="button" className="btn-secondary flex-1" onPointerDown={() => keys.current.add('arrowdown')} onPointerUp={() => keys.current.delete('arrowdown')}>▼ Duck</button>
        <button type="button" className="btn-primary flex-1" onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')}>🔫 Fire</button>
      </div>
      <p className="mt-2 text-xs opacity-60">◀ ▶ run · ▲ jump / open red door / board lift · ▼ duck / escalator down · Space shoot. Get 3 📄 then reach the 🚗.</p>
    </div>
  );
}
