import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Knight Quest (Ghosts 'n Goblins-style): run, jump and throw lances through
// a haunted graveyard. Two hits strip your armour, the third is fatal —
// grab armour drops to restore it. Rescue the princess at each stage gate.
const W = 720, H = 440, GROUND = 384;
interface Foe { x: number; y: number; vx: number; vy: number; kind: string; hp: number; t: number }
interface S {
  x: number; y: number; vy: number; face: number; armour: number; score: number; lives: number; stage: number;
  cam: number; foes: Foe[]; lances: Foe[]; drops: Foe[]; keys: Set<string>; fireCd: number; hurtCd: number;
  spawnT: number; msg: string; kills: number;
}
const STAGE_LEN = 2400;
function fresh(stage: number, score: number, lives: number): S {
  return { x: 90, y: GROUND, vy: 0, face: 1, armour: 2, score, lives, stage, cam: 0, foes: [], lances: [], drops: [],
    keys: new Set(), fireCd: 0, hurtCd: 0, spawnT: 0.6, kills: 0,
    msg: `Stage ${stage}: fight through the graveyard to the castle gate 👸!` };
}
export default function KnightQuest() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, stage: 1, armour: 2, kills: 0 });
  const { best, submit } = useHighScore('knight-quest');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useKeys((e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    sRef.current.keys.add(e.key.toLowerCase());
    if (e.key === ' ' && phaseRef.current === 'ready') start();
  });
  if (typeof window !== 'undefined' && !(window as unknown as { __kq?: boolean }).__kq) {
    (window as unknown as { __kq?: boolean }).__kq = true;
    window.addEventListener('keyup', (e) => sRef.current.keys.delete(e.key.toLowerCase()));
  }
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const grounded = s.y >= GROUND;
    if (s.keys.has('arrowleft') || s.keys.has('a')) { s.x -= 215 * dt; s.face = -1; }
    if (s.keys.has('arrowright') || s.keys.has('d')) { s.x += 215 * dt; s.face = 1; }
    s.x = Math.max(36, Math.min(W - 60, s.x));
    if ((s.keys.has('arrowup') || s.keys.has('w')) && grounded) { s.vy = -560; sfx.click(); }
    s.vy += 1500 * dt; s.y = Math.min(GROUND, s.y + s.vy * dt);
    if (s.x > W * 0.55) { const shift = (s.x - W * 0.55); s.cam += shift; s.x -= shift; for (const f of [...s.foes, ...s.drops]) f.x -= shift; }
    s.fireCd -= dt; s.hurtCd -= dt; s.spawnT -= dt;
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) {
      s.lances.push({ x: s.x + s.face * 24, y: s.y - 44, vx: s.face * 560, vy: 0, kind: 'lance', hp: 1, t: 0 });
      s.fireCd = 0.34; sfx.click();
    }
    if (s.spawnT <= 0 && s.cam < STAGE_LEN - 300) {
      s.spawnT = Math.max(0.7, 1.7 - s.stage * 0.18);
      const roll = Math.random();
      const kind = roll < 0.45 ? 'zombie' : roll < 0.72 ? 'skeleton' : roll < 0.9 ? 'bat' : 'ogre';
      s.foes.push({ x: W + 40, y: kind === 'bat' ? 150 + Math.random() * 120 : GROUND, vx: 0, vy: 0, kind, hp: kind === 'ogre' ? 5 : kind === 'skeleton' ? 2 : 1, t: Math.random() * 5 });
    }
    for (const f of s.foes) {
      f.t += dt;
      const dir = Math.sign(s.x - f.x) || -1;
      if (f.kind === 'zombie') f.x += dir * (42 + s.stage * 6) * dt;
      if (f.kind === 'skeleton') { f.x += dir * 66 * dt; if (Math.abs(f.x - s.x) < 130 && grounded && Math.random() < dt * 0.8) f.vy = -430; }
      if (f.kind === 'ogre') f.x += dir * 34 * dt;
      if (f.kind === 'bat') { f.x += dir * 105 * dt; f.y += Math.sin(f.t * 5) * 90 * dt + Math.sign(s.y - 50 - f.y) * 26 * dt; }
      if (f.kind !== 'bat') { f.vy += 1500 * dt; f.y = Math.min(GROUND, f.y + f.vy * dt); }
    }
    for (const l of s.lances) {
      l.x += l.vx * dt;
      for (const f of s.foes) {
        if (Math.abs(l.x - f.x) < 46 && Math.abs(l.y - (f.y - 34)) < 52) {
          l.hp = 0; f.hp--;
          if (f.hp <= 0) {
            s.kills++; s.score += f.kind === 'ogre' ? 500 : f.kind === 'bat' ? 200 : 100; sfx.score();
            if (Math.random() < 0.22) s.drops.push({ x: f.x, y: f.y - 20, vx: 0, vy: 0, kind: Math.random() < 0.5 ? 'armour' : 'gem', hp: 1, t: 0 });
          } else sfx.hit();
        }
      }
    }
    s.lances = s.lances.filter((l) => l.hp > 0 && l.x > -30 && l.x < W + 30);
    s.foes = s.foes.filter((f) => f.hp > 0 && f.x > -70);
    for (const d of s.drops) {
      d.t += dt;
      if (Math.abs(d.x - s.x) < 36 && Math.abs(d.y - (s.y - 34)) < 48) {
        d.hp = 0;
        if (d.kind === 'armour') { s.armour = 2; s.msg = '🛡️ Armour restored!'; } else { s.score += 300; s.msg = '💎 +300!'; }
        sfx.score();
      }
    }
    s.drops = s.drops.filter((d) => d.hp > 0 && d.t < 9);
    if (s.hurtCd <= 0 && s.foes.some((f) => Math.abs(f.x - s.x) < 34 && Math.abs(f.y - s.y) < 52)) {
      s.armour--; s.hurtCd = 1.4; sfx.hit();
      if (s.armour < 0) {
        s.lives--;
        if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
        else { const keep = fresh(s.stage, s.score, s.lives); keep.msg = '💀 You fell! Back to the stage start…'; sRef.current = keep; }
      } else s.msg = s.armour === 1 ? 'Armour cracked — one more hit strips it!' : '🩲 Armour gone! Next hit is fatal — find 🛡️!';
    }
    if (s.cam >= STAGE_LEN) {
      s.score += 1000;
      const keep = fresh(s.stage + 1, s.score, Math.min(5, s.lives + 1));
      keep.msg = `👸 Stage ${s.stage} rescued! +1000, extra life. Deeper into the dark…`;
      sRef.current = keep; sfx.win();
    }
    setHud({ score: s.score, lives: Math.max(0, s.lives), stage: s.stage, armour: Math.max(0, s.armour), kills: s.kills });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#111827'); grad.addColorStop(1, '#312e81');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '44px serif'; g.textAlign = 'center'; g.fillText('🌕', 640, 66);
    g.fillStyle = '#1f2937';
    for (let i = 0; i < 8; i++) { const x = ((i * 140 - s.cam * 0.4) % (W + 160) + W + 160) % (W + 160) - 80; g.fillRect(x, 250, 54, 140); }
    g.fillStyle = '#14532d'; g.fillRect(0, GROUND + 8, W, H - GROUND);
    g.font = '30px serif';
    for (let i = 0; i < 7; i++) { const x = ((i * 190 - s.cam) % (W + 200) + W + 200) % (W + 200) - 100; g.fillText(i % 2 ? '🪦' : '🎃', x, GROUND + 4); }
    const gateX = STAGE_LEN - s.cam + W * 0.55;
    if (gateX < W + 120) { g.font = '74px serif'; g.fillText('🏰', gateX, GROUND); g.font = '32px serif'; g.fillText('👸', gateX, GROUND - 76); }
    for (const d of s.drops) { g.font = '28px serif'; g.fillText(d.kind === 'armour' ? '🛡️' : '💎', d.x, d.y + Math.sin(d.t * 4) * 5); }
    for (const f of s.foes) {
      g.font = f.kind === 'ogre' ? '58px serif' : '42px serif';
      g.fillText(f.kind === 'zombie' ? '🧟' : f.kind === 'skeleton' ? '💀' : f.kind === 'bat' ? '🦇' : '👹', f.x, f.y);
    }
    g.strokeStyle = '#e5e7eb'; g.lineWidth = 4;
    for (const l of s.lances) { g.beginPath(); g.moveTo(l.x - Math.sign(l.vx) * 18, l.y); g.lineTo(l.x + Math.sign(l.vx) * 14, l.y); g.stroke(); }
    if (!(s.hurtCd > 0 && Math.floor(s.hurtCd * 10) % 2 === 0)) {
      g.font = '46px serif';
      g.fillText(s.armour >= 2 ? '🛡️' : s.armour === 1 ? '⚔️' : '🩲', s.x, s.y - 38);
      g.font = '40px serif'; g.fillText('🧔', s.x, s.y);
    }
    g.fillStyle = '#ffffffcc'; g.font = 'bold 13px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage progress ${Math.min(100, Math.round(s.cam / STAGE_LEN * 100))}%`, 16, 24);
  };
  const press = (k: string, down: boolean) => { if (down) sRef.current.keys.add(k); else sRef.current.keys.delete(k); };
  return (
    <div data-testid="knight-quest-board" data-score={hud.score} data-kills={hud.kills} data-stage={hud.stage} data-armour={hud.armour}>
      <Hud items={[['Score', hud.score], ['Kills', hud.kills], ['Armour', '🛡️'.repeat(hud.armour) || '🩲'], ['Lives', hud.lives], ['Stage', hud.stage], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Quest again' : 'Start quest'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">
        {phase === 'over' ? `💀 The quest ends — score ${hud.score}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Knight Quest game canvas" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowleft', true)} onPointerUp={() => press('arrowleft', false)} onPointerLeave={() => press('arrowleft', false)}>◀ Run</button>
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowright', true)} onPointerUp={() => press('arrowright', false)} onPointerLeave={() => press('arrowright', false)}>Run ▶</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press('arrowup', true)} onPointerUp={() => press('arrowup', false)}>▲ Jump</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)} onPointerLeave={() => press(' ', false)}>🗡️ Lance</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀▶ run · ▲ jump · Space throw lance. Two hits strip armour, third is fatal!</p>
    </div>
  );
}
