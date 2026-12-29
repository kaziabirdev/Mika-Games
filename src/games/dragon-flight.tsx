import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Dragon Flight (Space Harrier-style pseudo-3D): steer your dragon over a
// checkerboard plain, blast incoming monsters and weave between pillars.
// Everything scales up as it rushes toward you. Boss dragon every stage.
const W = 720, H = 440, HORIZON = 150;
interface Ent { x: number; y: number; z: number; kind: string; hp: number; t: number; vx: number }
interface S {
  px: number; py: number; score: number; lives: number; stage: number; kills: number; quota: number;
  ents: Ent[]; shots: Ent[]; keys: Set<string>; fireCd: number; hurtCd: number; spawnT: number;
  scroll: number; msg: string; boss: boolean;
}
function fresh(stage: number, score: number, lives: number): S {
  return { px: 0, py: 0.45, score, lives, stage, kills: 0, quota: 14 + stage * 4, ents: [], shots: [],
    keys: new Set(), fireCd: 0, hurtCd: 0, spawnT: 0.5, scroll: 0, boss: false,
    msg: `Stage ${stage}: blast ${14 + stage * 4} monsters, dodge the pillars!` };
}
const proj = (x: number, y: number, z: number) => {
  const scale = 260 / (z + 60);
  return { sx: W / 2 + x * scale * 2.2, sy: HORIZON + (y + 0.55) * scale * 1.55, scale };
};
export default function DragonFlight() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, stage: 1, kills: 0, quota: 18 });
  const { best, submit } = useHighScore('dragon-flight');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useKeys((e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    sRef.current.keys.add(e.key.toLowerCase());
    if (e.key === ' ' && phaseRef.current === 'ready') start();
  });
  if (typeof window !== 'undefined' && !(window as unknown as { __df?: boolean }).__df) {
    (window as unknown as { __df?: boolean }).__df = true;
    window.addEventListener('keyup', (e) => sRef.current.keys.delete(e.key.toLowerCase()));
  }
  const steer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    sRef.current.px = ((e.clientX - r.left) / r.width - 0.5) * 2.4;
    sRef.current.py = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  };
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const speed = 300 + s.stage * 34;
    s.scroll += speed * dt;
    if (s.keys.has('arrowleft') || s.keys.has('a')) s.px -= 2.1 * dt;
    if (s.keys.has('arrowright') || s.keys.has('d')) s.px += 2.1 * dt;
    if (s.keys.has('arrowup') || s.keys.has('w')) s.py -= 1.5 * dt;
    if (s.keys.has('arrowdown') || s.keys.has('s')) s.py += 1.5 * dt;
    s.px = Math.max(-1.25, Math.min(1.25, s.px));
    s.py = Math.max(0, Math.min(1, s.py));
    s.fireCd -= dt; s.hurtCd -= dt; s.spawnT -= dt;
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) {
      s.shots.push({ x: s.px, y: s.py, z: 30, kind: 'shot', hp: 1, t: 0, vx: 0 });
      s.fireCd = 0.24; sfx.click();
    }
    if (!s.boss && s.spawnT <= 0) {
      s.spawnT = Math.max(0.42, 1.05 - s.stage * 0.09);
      const roll = Math.random();
      const kind = roll < 0.34 ? 'pillar' : roll < 0.62 ? 'mushroom' : roll < 0.85 ? 'bat' : 'wyvern';
      s.ents.push({ x: (Math.random() - 0.5) * 2.3, y: kind === 'bat' || kind === 'wyvern' ? Math.random() * 0.75 : 1, z: 900, kind, hp: kind === 'wyvern' ? 3 : kind === 'pillar' ? 99 : 1, t: Math.random() * 5, vx: (Math.random() - 0.5) * 0.25 });
    }
    if (!s.boss && s.kills >= s.quota) {
      s.boss = true;
      s.ents.push({ x: 0, y: 0.35, z: 620, kind: 'boss', hp: 16 + s.stage * 5, t: 0, vx: 0.5 });
      s.msg = '🐲 BOSS DRAGON! Keep firing — dodge its charge!';
      sfx.hit();
    }
    for (const e of s.ents) {
      e.t += dt;
      e.z -= (e.kind === 'boss' ? 26 : speed) * dt;
      if (e.kind === 'bat') e.x += Math.sin(e.t * 4) * 0.55 * dt;
      if (e.kind === 'wyvern') e.x += e.vx * dt;
      if (e.kind === 'boss') { e.x += e.vx * dt; if (Math.abs(e.x) > 0.85) e.vx *= -1; e.y = 0.35 + Math.sin(e.t * 2.2) * 0.22; e.z = Math.max(330, e.z); }
    }
    for (const sh of s.shots) {
      sh.z += 950 * dt;
      for (const e of s.ents) {
        if (e.kind !== 'pillar' && Math.abs(sh.z - e.z) < 130 && Math.abs(sh.x - e.x) < 0.4 && Math.abs(sh.y - e.y) < 0.42) {
          sh.hp = 0; e.hp--;
          if (e.hp <= 0) {
            if (e.kind === 'boss') {
              s.score += 2000;
              const keep = fresh(s.stage + 1, s.score, Math.min(5, s.lives + 1));
              keep.msg = `🎉 Boss defeated! Stage ${s.stage + 1} — faster and fiercer!`;
              sRef.current = keep; sfx.win();
            } else { s.kills++; s.score += e.kind === 'wyvern' ? 300 : 150; sfx.score(); }
          } else sfx.hit();
        }
      }
    }
    s.shots = s.shots.filter((sh) => sh.hp > 0 && sh.z < 980);
    // collisions when entities pass the dragon plane
    for (const e of s.ents) {
      if (e.hp > 0 && e.z < 46 && e.z > 0) {
        const hitGround = (e.kind === 'pillar' || e.kind === 'mushroom') && s.py > 0.55 && Math.abs(e.x - s.px) < 0.3;
        const hitFlyer = (e.kind === 'bat' || e.kind === 'wyvern') && Math.abs(e.x - s.px) < 0.3 && Math.abs(e.y - s.py) < 0.3;
        if ((hitGround || hitFlyer) && s.hurtCd <= 0) {
          e.hp = 0; s.lives--; s.hurtCd = 1.6; sfx.hit();
          s.msg = `💥 Hit! ${Math.max(0, s.lives)} lives left.`;
          if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
        }
      }
    }
    s.ents = s.ents.filter((e) => e.hp > 0 && e.z > -30);
    setHud({ score: s.score, lives: Math.max(0, s.lives), stage: s.stage, kills: s.kills, quota: s.quota });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const sky = g.createLinearGradient(0, 0, 0, HORIZON); sky.addColorStop(0, '#38bdf8'); sky.addColorStop(1, '#bae6fd');
    g.fillStyle = sky; g.fillRect(0, 0, W, HORIZON);
    g.font = '54px serif'; g.textAlign = 'center'; g.fillText('☀️', 96, 70);
    g.fillStyle = '#166534';
    g.beginPath(); g.moveTo(0, HORIZON); g.lineTo(180, 96); g.lineTo(360, HORIZON); g.fill();
    g.beginPath(); g.moveTo(330, HORIZON); g.lineTo(540, 82); g.lineTo(W, HORIZON); g.fill();
    // checkerboard ground
    g.fillStyle = '#15803d'; g.fillRect(0, HORIZON, W, H - HORIZON);
    const gy = (z: number) => HORIZON + 34800 / (z + 120);
    const gx = (col: number, z: number) => W / 2 + col * 95 * (260 / (z + 120));
    for (let row = 0; row < 14; row++) {
      const z0 = row * 80 + (s.scroll % 80), z1 = z0 + 80;
      for (let col = -7; col < 7; col++) {
        if ((row + col) % 2 === 0) continue;
        g.fillStyle = '#22c55e';
        g.beginPath(); g.moveTo(gx(col, z0), gy(z0)); g.lineTo(gx(col + 1, z0), gy(z0)); g.lineTo(gx(col + 1, z1), gy(z1)); g.lineTo(gx(col, z1), gy(z1)); g.fill();
      }
    }
    g.fillStyle = '#15803d'; g.fillRect(0, H - 8, W, 8);
    const sorted = [...s.ents].sort((a, b) => b.z - a.z);
    for (const e of sorted) {
      const { sx, sy, scale } = proj(e.x, e.y, e.z);
      const size = Math.max(10, scale * (e.kind === 'boss' ? 1.5 : 0.62));
      g.font = `${size}px serif`;
      g.fillText(e.kind === 'pillar' ? '🗿' : e.kind === 'mushroom' ? '🍄' : e.kind === 'bat' ? '🦇' : e.kind === 'wyvern' ? '🦎' : '🐲', sx, sy);
      if (e.kind === 'boss') { g.fillStyle = '#7f1d1d'; g.fillRect(sx - 70, sy - size - 16, 140, 10); g.fillStyle = '#ef4444'; g.fillRect(sx - 70, sy - size - 16, 140 * Math.max(0, e.hp) / (16 + s.stage * 5), 10); }
    }
    g.fillStyle = '#fde047';
    for (const sh of s.shots) { const { sx, sy, scale } = proj(sh.x, sh.y, sh.z); g.beginPath(); g.arc(sx, sy, Math.max(2, scale * 0.05), 0, 7); g.fill(); }
    const px = W / 2 + s.px * 250, py = 170 + s.py * 220;
    if (!(s.hurtCd > 0 && Math.floor(s.hurtCd * 10) % 2 === 0)) {
      g.font = '64px serif'; g.fillText('🐉', px, py);
      g.font = '30px serif'; g.fillText('🧙', px - 6, py - 44);
    }
  };
  const press = (k: string, down: boolean) => { if (down) sRef.current.keys.add(k); else sRef.current.keys.delete(k); };
  return (
    <div data-testid="dragon-flight-board" data-score={hud.score} data-kills={hud.kills} data-stage={hud.stage}>
      <Hud items={[['Score', hud.score], ['Kills', `${hud.kills}/${hud.quota}`], ['Lives', '🐉'.repeat(hud.lives)], ['Stage', hud.stage], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Fly again' : 'Take off'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">
        {phase === 'over' ? `💥 Shot down — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl shadow" aria-label="Dragon Flight game canvas" onPointerMove={steer} onPointerDown={steer} />
      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowleft', true)} onPointerUp={() => press('arrowleft', false)} onPointerLeave={() => press('arrowleft', false)}>◀ Steer</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)} onPointerLeave={() => press(' ', false)}>🔥 Fire</button>
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowright', true)} onPointerUp={() => press('arrowright', false)} onPointerLeave={() => press('arrowright', false)}>Steer ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows / drag to steer · hold Space to fire. Fly high over pillars, low under bats!</p>
    </div>
  );
}
