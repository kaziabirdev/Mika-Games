import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Super Cobra: helicopter through scrolling caverns — shoot turrets and
// tanks, bomb fuel depots, rescue POWs, reach the goal each stage.
const W = 720, H = 420, STAGE = 3200;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; hp: number; t: number }
interface S { y: number; vy: number; dist: number; fuel: number; score: number; lives: number; stage: number; ents: Ent[]; shots: Ent[]; ebullets: Ent[]; keys: Set<string>; fireCd: number; spawnT: number; msg: string; boom: number; rescued: number }
const ceilAt = (wx: number, stage: number) => 40 + 22 * Math.sin(wx / 340 + stage) + 10 * Math.sin(wx / 130);
const floorAt = (wx: number, stage: number) => H - 46 - 22 * Math.cos(wx / 380 + stage * 2) - 10 * Math.sin(wx / 150);
function fresh(stage: number, score: number, lives: number): S {
  return { y: H / 2, vy: 0, dist: 0, fuel: 100, score, lives, stage, ents: [], shots: [], ebullets: [], keys: new Set(), fireCd: 0, spawnT: 0, boom: 0, rescued: 0,
    msg: `Stage ${stage}: thread the cavern, bomb ⛽ depots for fuel, rescue 🆘 POWs!` };
}
export default function SuperCobra() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, fuel: 100, lives: 3, stage: 1, dist: 0 });
  const { best, submit } = useHighScore('super-cobra');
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
    const speed = 150 + s.stage * 16 + (s.keys.has('arrowright') || s.keys.has('d') ? 80 : 0) - (s.keys.has('arrowleft') || s.keys.has('a') ? 70 : 0);
    s.dist += speed * dt;
    const lift = (s.keys.has('arrowup') || s.keys.has('w')) ? -470 : (s.keys.has('arrowdown') || s.keys.has('s')) ? 350 : 115;
    s.vy = Math.max(-215, Math.min(215, s.vy + lift * dt));
    s.y += s.vy * dt;
    s.fuel -= dt * (2.4 + s.stage * 0.3);
    s.fireCd -= dt; s.boom = Math.max(0, s.boom - dt);
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) {
      s.shots.push({ x: 150, y: s.y + 4, vx: 560, vy: 30, kind: 'shot', hp: 1, t: 0 });
      s.fireCd = 0.18; sfx.click();
    }
    if ((s.keys.has('x') || s.keys.has('b')) && s.fireCd <= 0) {
      s.shots.push({ x: 132, y: s.y + 14, vx: 170, vy: 60, kind: 'bomb', hp: 1, t: 0 });
      s.fireCd = 0.4;
    }
    s.spawnT -= dt;
    if (s.spawnT <= 0) {
      s.spawnT = 0.95;
      const wx = s.dist + W + 60;
      const roll = Math.random();
      const kind = roll < 0.3 ? 'fuel' : roll < 0.48 ? 'pow' : roll < 0.74 ? 'turret' : 'tank';
      const onCeil = kind === 'turret' && Math.random() < 0.4;
      s.ents.push({ x: wx, y: onCeil ? ceilAt(wx, s.stage) + 16 : floorAt(wx, s.stage) - 14, vx: 0, vy: 0, kind, hp: kind === 'tank' ? 2 : 1, t: Math.random() * 2 });
    }
    for (const e of s.ents) {
      e.t += dt;
      if ((e.kind === 'turret' || e.kind === 'tank') && e.x - s.dist < 560 && e.x - s.dist > 60 && Math.random() < dt * (0.32 + s.stage * 0.1)) {
        const dx = 130 - (e.x - s.dist), dy = s.y - e.y, m = Math.hypot(dx, dy) || 1;
        s.ebullets.push({ x: e.x - s.dist, y: e.y, vx: dx / m * 230, vy: dy / m * 230, kind: 'eb', hp: 1, t: 0 });
      }
    }
    const hit = (p: Ent) => {
      for (const e of s.ents) {
        if (Math.abs(e.x - s.dist - p.x) < 26 && Math.abs(e.y - p.y) < 24) {
          if (e.kind === 'pow' && p.kind === 'shot') continue;
          e.hp--; p.hp = 0;
          if (e.hp <= 0) {
            s.score += e.kind === 'fuel' ? 200 : e.kind === 'tank' ? 300 : 150;
            if (e.kind === 'fuel') { s.fuel = Math.min(100, s.fuel + 38); s.msg = '⛽ Depot bombed — refuelled!'; }
            s.boom = 0.25; sfx.score();
          }
          return;
        }
      }
    };
    for (const p of s.shots) { p.x += p.vx * dt; if (p.kind === 'bomb') p.vy += 460 * dt; p.y += p.vy * dt; hit(p); }
    for (const p of s.ebullets) { p.x += p.vx * dt; p.y += p.vy * dt; }
    s.shots = s.shots.filter((p) => p.hp > 0 && p.x < W + 40 && p.y < H);
    s.ebullets = s.ebullets.filter((p) => p.x > -30 && p.y > 0 && p.y < H);
    // rescue POWs by flying over them low
    for (const e of s.ents) {
      if (e.kind === 'pow' && Math.abs(e.x - s.dist - 130) < 34 && Math.abs(e.y - s.y) < 46) {
        e.hp = 0; s.rescued++; s.score += 500; s.msg = `🆘 POW rescued! +500 (${s.rescued} this run)`; sfx.win();
      }
    }
    s.ents = s.ents.filter((e) => e.hp > 0 && e.x - s.dist > -80);
    const wx = s.dist + 130;
    const crashed = s.y - 10 < ceilAt(wx, s.stage) || s.y + 10 > floorAt(wx, s.stage) || s.fuel <= 0 ||
      s.ebullets.some((p) => Math.abs(p.x - 130) < 16 && Math.abs(p.y - s.y) < 12) ||
      s.ents.some((e) => e.kind !== 'pow' && Math.abs(e.x - s.dist - 130) < 24 && Math.abs(e.y - s.y) < 18);
    if (crashed) {
      s.lives--; sfx.hit();
      if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
      else { const k = fresh(s.stage, s.score, s.lives); k.rescued = s.rescued; k.msg = s.fuel <= 0 ? 'Out of fuel! Bomb depots to refuel.' : 'Crashed! Mind the cavern walls.'; sRef.current = k; }
    } else if (s.dist >= STAGE) {
      const bonus = 1000 + Math.round(s.fuel) * 5;
      const k = fresh(s.stage + 1, s.score + bonus, s.lives); k.rescued = s.rescued;
      k.msg = `🎉 Stage ${s.stage} cleared! +${bonus} bonus. Tighter cavern ahead…`;
      sRef.current = k; sfx.win();
    }
    const cur = sRef.current;
    setHud({ score: cur.score, fuel: Math.max(0, Math.round(cur.fuel)), lives: cur.lives, stage: cur.stage, dist: Math.round(cur.dist / STAGE * 100) });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#1c1917'); grad.addColorStop(1, '#44403c');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#78716c';
    g.beginPath(); g.moveTo(0, 0);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, ceilAt(s.dist + x, s.stage));
    g.lineTo(W, 0); g.fill();
    g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, floorAt(s.dist + x, s.stage));
    g.lineTo(W, H); g.fill();
    g.font = '24px serif'; g.textAlign = 'center';
    for (const e of s.ents) g.fillText(e.kind === 'fuel' ? '⛽' : e.kind === 'pow' ? '🆘' : e.kind === 'turret' ? '🗼' : '🛡️', e.x - s.dist, e.y + 8);
    g.fillStyle = '#fde68a';
    for (const p of s.shots) { if (p.kind === 'bomb') { g.font = '15px serif'; g.fillText('💣', p.x, p.y); g.font = '24px serif'; } else g.fillRect(p.x, p.y - 2, 12, 4); }
    g.fillStyle = '#f87171';
    for (const p of s.ebullets) { g.beginPath(); g.arc(p.x, p.y, 4, 0, 7); g.fill(); }
    if (s.boom > 0) { g.font = '34px serif'; g.fillText('💥', 200, s.y); }
    // helicopter
    g.save(); g.translate(130, s.y);
    g.fillStyle = '#65a30d'; g.beginPath(); g.ellipse(0, 0, 26, 12, 0, 0, 7); g.fill();
    g.fillRect(-46, -4, 24, 6);
    g.fillStyle = '#bae6fd'; g.beginPath(); g.ellipse(12, -3, 10, 7, 0, 0, 7); g.fill();
    g.strokeStyle = '#e7e5e4'; g.lineWidth = 3;
    const rx = 34 * Math.cos(performance.now() / 28);
    g.beginPath(); g.moveTo(-rx, -16); g.lineTo(rx, -16); g.stroke();
    g.restore();
    g.fillStyle = '#292524'; g.fillRect(16, 12, 180, 14);
    g.fillStyle = s.fuel < 25 ? '#ef4444' : '#22c55e'; g.fillRect(16, 12, 180 * Math.max(0, s.fuel) / 100, 14);
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'left'; g.fillText('FUEL', 20, 23);
  };
  const press = (k: string, d: boolean) => { if (d) sRef.current.keys.add(k); else sRef.current.keys.delete(k); };
  const btn = (k: string, label: string, primary = false) => (
    <button type="button" className={`${primary ? 'btn-primary' : 'btn-secondary'} min-w-0 !py-3`}
      onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
  );
  return (
    <div data-testid="super-cobra-board" data-score={hud.score} data-fuel={hud.fuel} data-stage={hud.stage} data-dist={hud.dist}>
      <Hud items={[['Score', hud.score], ['Fuel', `${hud.fuel}%`], ['Lives', '🚁'.repeat(Math.max(0, hud.lives))], ['Stage', hud.stage], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Fly again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-stone-100 px-4 py-2 text-sm font-medium dark:bg-stone-900" aria-live="polite">
        {phase === 'over' ? `💥 Mission over — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Super Cobra game canvas" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        {btn('arrowup', '▲ Climb')}{btn('arrowdown', '▼ Dive')}{btn(' ', '🔫 Fire', true)}{btn('x', '💣 Bomb', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">▲▼ climb/dive · ◀▶ speed · Space fire · X bomb. Gravity always pulls — feather the climb!</p>
    </div>
  );
}
