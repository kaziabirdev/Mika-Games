import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Balloon Defense (Pooyan-style): wolves float down on balloons toward your
// cliff-top piglets. Ride the elevator, shoot arrows — pop the balloon and
// the wolf falls. Drop meat to lure wolves sideways. Don't let them land!
const W = 720, H = 440;
interface Wolf { x: number; y: number; vy: number; hp: number; meat: number; wob: number }
interface S {
  liftY: number; wolves: Wolf[]; arrows: { x: number; y: number }[]; meats: { x: number; y: number }[];
  score: number; lives: number; level: number; quota: number; popped: number; keys: Set<string>;
  fireCd: number; meatCd: number; spawnT: number; msg: string;
}
function fresh(level: number, score: number, lives: number): S {
  return { liftY: 220, wolves: [], arrows: [], meats: [], score, lives, level, quota: 12 + level * 4, popped: 0,
    keys: new Set(), fireCd: 0, meatCd: 0, spawnT: 0.4, msg: `Level ${level}: pop ${12 + level * 4} balloons before wolves reach the piglets!` };
}
export default function BalloonDefense() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, popped: 0, quota: 16 });
  const { best, submit } = useHighScore('balloon-defense');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useKeys((e) => {
    if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
    sRef.current.keys.add(e.key.toLowerCase());
    if (e.key === ' ' && phaseRef.current === 'ready') start();
  });
  if (typeof window !== 'undefined' && !(window as unknown as { __bd?: boolean }).__bd) {
    (window as unknown as { __bd?: boolean }).__bd = true;
    window.addEventListener('keyup', (e) => sRef.current.keys.delete(e.key.toLowerCase()));
  }
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    if (s.keys.has('arrowup') || s.keys.has('w')) s.liftY -= 260 * dt;
    if (s.keys.has('arrowdown') || s.keys.has('s')) s.liftY += 260 * dt;
    s.liftY = Math.max(60, Math.min(H - 70, s.liftY));
    s.fireCd -= dt; s.meatCd -= dt; s.spawnT -= dt;
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) { s.arrows.push({ x: 108, y: s.liftY - 6 }); s.fireCd = 0.34; sfx.click(); }
    if ((s.keys.has('x') || s.keys.has('m')) && s.meatCd <= 0) { s.meats.push({ x: 108, y: s.liftY + 16 }); s.meatCd = 2.2; s.msg = '🍖 Meat dropped — wolves drift toward it!'; }
    if (s.spawnT <= 0 && s.popped + s.wolves.length < s.quota) {
      s.spawnT = Math.max(0.55, 1.5 - s.level * 0.13);
      s.wolves.push({ x: 330 + Math.random() * 340, y: -30, vy: 26 + s.level * 5 + Math.random() * 16, hp: Math.random() < 0.18 + s.level * 0.03 ? 2 : 1, meat: 0, wob: Math.random() * 6 });
    }
    for (const m of s.meats) m.y += 130 * dt;
    s.meats = s.meats.filter((m) => m.y < H - 26);
    for (const w of s.wolves) {
      w.wob += dt * 2;
      const lure = s.meats.find((m) => Math.abs(m.y - w.y) < 130);
      if (lure) { w.x += Math.sign(lure.x + 160 - w.x) * 46 * dt; w.meat = 1; }
      else w.x += Math.sin(w.wob) * 22 * dt - 7 * dt;
      w.y += w.vy * dt;
    }
    for (const a of s.arrows) {
      a.x += 560 * dt;
      for (const w of s.wolves) {
        if (Math.abs(a.x - w.x) < 42 && Math.abs(a.y - (w.y - 26)) < 44) {
          a.x = 9999; w.hp--;
          if (w.hp <= 0) { s.popped++; s.score += 100; sfx.score(); s.msg = `🎈 Popped! ${s.popped}/${s.quota}`; }
          else { s.score += 25; sfx.hit(); }
        }
      }
    }
    s.arrows = s.arrows.filter((a) => a.x < W + 20);
    const landed = s.wolves.filter((w) => w.hp > 0 && w.y > H - 52);
    s.wolves = s.wolves.filter((w) => w.hp > 0 && w.y <= H - 52);
    if (landed.length) {
      s.lives -= landed.length; sfx.hit();
      s.msg = `🐺 A wolf reached the piglets! ${Math.max(0, s.lives)} lives left.`;
      if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
    }
    if (s.popped >= s.quota && s.lives > 0) {
      s.score += 500;
      const keep = fresh(s.level + 1, s.score, Math.min(5, s.lives + 1));
      keep.msg = `🎉 Level ${s.level} clear! +500 and an extra life. Faster wolves…`;
      sRef.current = keep; sfx.win();
    }
    setHud({ score: s.score, lives: Math.max(0, s.lives), level: s.level, popped: s.popped, quota: s.quota });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#7dd3fc'); grad.addColorStop(1, '#e0f2fe');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif';
    for (let i = 0; i < 5; i++) g.fillText('☁️', 180 + i * 130, 44 + (i % 2) * 26);
    // cliff + tree + piglets
    g.fillStyle = '#a16207'; g.fillRect(0, 0, 74, H);
    g.fillStyle = '#65a30d'; g.fillRect(0, H - 34, W, 34);
    g.font = '40px serif'; g.textAlign = 'center'; g.fillText('🌳', 40, 58);
    g.font = '26px serif'; g.fillText('🐷🐷🐷', 120, H - 38);
    // elevator rope + platform + pig archer
    g.strokeStyle = '#713f12'; g.lineWidth = 3; g.beginPath(); g.moveTo(88, 40); g.lineTo(88, s.liftY + 14); g.stroke();
    g.fillStyle = '#92400e'; g.fillRect(66, s.liftY + 12, 52, 9);
    g.font = '34px serif'; g.fillText('🐷', 88, s.liftY + 8);
    g.font = '20px serif'; g.fillText('🏹', 112, s.liftY);
    for (const m of s.meats) { g.font = '24px serif'; g.fillText('🍖', m.x, m.y); }
    for (const w of s.wolves) {
      g.font = '38px serif'; g.fillText(w.hp > 1 ? '🎈' : '🎈', w.x, w.y - 22);
      g.font = '30px serif'; g.fillText('🐺', w.x, w.y + 16);
      if (w.hp > 1) { g.font = 'bold 13px sans-serif'; g.fillStyle = '#b91c1c'; g.fillText('×2', w.x + 24, w.y - 30); }
    }
    g.strokeStyle = '#78350f'; g.lineWidth = 3;
    for (const a of s.arrows) { g.beginPath(); g.moveTo(a.x - 16, a.y); g.lineTo(a.x + 8, a.y); g.stroke(); g.fillStyle = '#dc2626'; g.fillRect(a.x + 6, a.y - 3, 6, 6); }
  };
  const press = (k: string, down: boolean) => { if (down) sRef.current.keys.add(k); else sRef.current.keys.delete(k); };
  return (
    <div data-testid="balloon-defense-board" data-score={hud.score} data-popped={hud.popped} data-level={hud.level}>
      <Hud items={[['Score', hud.score], ['Popped', `${hud.popped}/${hud.quota}`], ['Lives', '🐷'.repeat(hud.lives)], ['Level', hud.level], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Defend again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">
        {phase === 'over' ? `🐺 The wolves got the piglets — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Balloon Defense game canvas" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowup', true)} onPointerUp={() => press('arrowup', false)} onPointerLeave={() => press('arrowup', false)}>▲ Lift</button>
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowdown', true)} onPointerUp={() => press('arrowdown', false)} onPointerLeave={() => press('arrowdown', false)}>▼ Lift</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)} onPointerLeave={() => press(' ', false)}>🏹 Shoot</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press('x', true)} onPointerUp={() => press('x', false)} onPointerLeave={() => press('x', false)}>🍖 Meat</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">▲▼ elevator · Space arrow · X drop meat lure. Aim at the 🎈 balloon, not the wolf!</p>
    </div>
  );
}
