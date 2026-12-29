import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// 1942-style "Sky Aces": vertical WWII shooter, loop-the-loop roll (X)
// makes you briefly invincible, formations, POW power-ups, bomber boss.
const W = 560, H = 640;
interface Foe { x: number; y: number; hp: number; kind: 'fighter' | 'weaver' | 'bomber'; t: number; shootT: number; vx: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; foes: Foe[];
  shots: { x: number; y: number; vx: number; vy: number; foe: boolean }[]; pods: { x: number; y: number }[];
  score: number; lives: number; stage: number; power: number; scroll: number; spawnT: number; fireT: number;
  inv: number; rollT: number; rolls: number; rollsUsed: number; kills: number; bossAt: number; msg: string; }
const fresh = (): S => ({ phase: 'ready', px: W / 2, py: H - 90, foes: [], shots: [], pods: [], score: 0, lives: 3,
  stage: 1, power: 1, scroll: 0, spawnT: 0.6, fireT: 0, inv: 0, rollT: 0, rolls: 3, rollsUsed: 0, kills: 0, bossAt: 24,
  msg: '✈️ Sky Aces — hold Space to fire, X to loop-the-loop!' });
export default function SkyAces() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const rollQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('sky-aces');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); if ((e.key === 'x' || e.key === 'X') && !e.repeat) rollQ.current = true; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S) => {
    if (cur.inv > 0 || cur.rollT > 0) return;
    cur.lives--; cur.power = Math.max(1, cur.power - 1); sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💥 Shot down at stage ${cur.stage} — score ${cur.score}.`; sfx.over(); }
    else { cur.inv = 2; cur.px = W / 2; cur.py = H - 90; cur.rolls = Math.max(cur.rolls, 2); cur.msg = `💥 Hit! ${cur.lives} planes left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    cur.rollT = Math.max(0, cur.rollT - dt);
    cur.scroll += dt * (130 + cur.stage * 14);
    if (rollQ.current && cur.rolls > 0 && cur.rollT <= 0) {
      cur.rolls--; cur.rollsUsed++; cur.rollT = 0.85; cur.msg = '🌀 Loop-the-loop — invincible!'; sfx.score();
    }
    rollQ.current = false;
    const sp = 330;
    if (k.has('arrowleft') || k.has('a')) cur.px -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.px += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.py -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.py += sp * dt;
    cur.px = Math.max(26, Math.min(W - 26, cur.px));
    cur.py = Math.max(70, Math.min(H - 40, cur.py));
    cur.fireT -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireT <= 0) {
      cur.fireT = 0.15;
      const offs = cur.power === 1 ? [0] : cur.power === 2 ? [-10, 10] : [-16, 0, 16];
      offs.forEach((o) => cur.shots.push({ x: cur.px + o, y: cur.py - 24, vx: o * 2.4, vy: -580, foe: false }));
      sfx.click();
    }
    const bossAlive = cur.foes.some((f) => f.kind === 'bomber');
    cur.spawnT -= dt;
    if (cur.kills >= cur.bossAt && !bossAlive) {
      cur.foes.push({ x: W / 2, y: 92, hp: 55 + cur.stage * 32, kind: 'bomber', t: 0, shootT: 0.8, vx: 0 });
      cur.msg = '🛩️ Giant bomber! Roll through its spread fire!';
    } else if (cur.spawnT <= 0 && !bossAlive) {
      cur.spawnT = Math.max(0.55, 1.25 - cur.stage * 0.1);
      if (Math.random() < 0.4) { // V formation
        const cx = 90 + Math.random() * (W - 180);
        for (let i = -2; i <= 2; i++) cur.foes.push({ x: cx + i * 44, y: -30 - Math.abs(i) * 34, hp: 1, kind: 'fighter', t: 0, shootT: 2.4, vx: 0 });
      } else {
        const kind = Math.random() < 0.45 ? 'weaver' : 'fighter';
        cur.foes.push({ x: 40 + Math.random() * (W - 80), y: -34, hp: kind === 'weaver' ? 3 : 2, kind, t: Math.random() * 6, shootT: 1.6, vx: 0 });
      }
    }
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'bomber') {
        f.x = W / 2 + Math.sin(f.t * 0.5) * (W / 2 - 120);
        f.y = 92 + Math.sin(f.t * 1.1) * 14;
        f.shootT -= dt;
        if (f.shootT <= 0) {
          f.shootT = 1.05;
          for (const a of [-0.45, -0.22, 0, 0.22, 0.45]) {
            const base = Math.atan2(cur.py - f.y, cur.px - f.x) + a;
            cur.shots.push({ x: f.x, y: f.y + 34, vx: Math.cos(base) * 225, vy: Math.sin(base) * 225, foe: true });
          }
        }
      } else if (f.kind === 'weaver') {
        f.y += 150 * dt; f.x += Math.sin(f.t * 3.1) * 170 * dt;
        f.shootT -= dt;
        if (f.shootT <= 0 && f.y > 10 && f.y < cur.py - 90) {
          f.shootT = 1.9;
          const a = Math.atan2(cur.py - f.y, cur.px - f.x);
          cur.shots.push({ x: f.x, y: f.y + 16, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210, foe: true });
        }
      } else f.y += (165 + cur.stage * 10) * dt;
      if (Math.abs(f.x - cur.px) < 38 && Math.abs(f.y - cur.py) < 38) { f.hp = 0; hurt(cur); }
    }
    for (const sh of cur.shots) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (!sh.foe) {
        for (const f of cur.foes) {
          if (f.hp > 0 && Math.abs(sh.x - f.x) < (f.kind === 'bomber' ? 74 : 36) && Math.abs(sh.y - f.y) < (f.kind === 'bomber' ? 36 : 28)) {
            sh.y = -9999; f.hp--;
            if (f.hp <= 0) {
              cur.kills++;
              cur.score += f.kind === 'bomber' ? 2000 : f.kind === 'weaver' ? 200 : 100;
              if (Math.random() < 0.16) cur.pods.push({ x: f.x, y: f.y });
              sfx.score();
            }
            break;
          }
        }
      } else if (Math.abs(sh.x - cur.px) < 22 && Math.abs(sh.y - cur.py) < 26) { sh.y = 9999; hurt(cur); }
    }
    for (const pod of cur.pods) {
      pod.y += 120 * dt;
      if (Math.abs(pod.x - cur.px) < 36 && Math.abs(pod.y - cur.py) < 36) {
        pod.y = 9999;
        if (cur.power < 3) { cur.power++; cur.msg = `🔫 POW! Guns level ${cur.power}.`; }
        else { cur.rolls = Math.min(5, cur.rolls + 1); cur.score += 300; cur.msg = '🌀 POW! +1 roll, +300.'; }
        sfx.win();
      }
    }
    cur.pods = cur.pods.filter((p) => p.y < H + 30);
    cur.shots = cur.shots.filter((sh) => sh.y > -40 && sh.y < H + 40 && sh.x > -40 && sh.x < W + 40);
    const bossWas = bossAlive;
    cur.foes = cur.foes.filter((f) => f.hp > 0 && f.y < H + 60);
    if (bossWas && !cur.foes.some((f) => f.kind === 'bomber')) {
      cur.stage++; cur.bossAt = cur.kills + 24 + cur.stage * 4; cur.rolls = Math.min(5, cur.rolls + 2);
      cur.msg = `🏅 Stage ${cur.stage}! +2 rolls. Enemy squadrons inbound!`;
      sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#075985'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0ea5e955';
    for (let i = 0; i < 16; i++) { const y = ((i * 97 + cur.scroll) % (H + 80)) - 40; g.beginPath(); g.ellipse((i * 173) % W, y, 58, 17, 0, 0, 7); g.fill(); }
    g.fillStyle = '#166534';
    for (let i = 0; i < 4; i++) { const y = ((i * 260 + cur.scroll * 0.9) % (H + 220)) - 110; g.beginPath(); g.ellipse(i % 2 ? 30 : W - 30, y, 74, 104, 0, 0, 7); g.fill(); }
    for (const pod of cur.pods) { g.font = '26px serif'; g.fillText('⭐', pod.x - 13, pod.y + 9); }
    for (const f of cur.foes) {
      g.font = f.kind === 'bomber' ? '84px serif' : '38px serif';
      g.save(); g.translate(f.x, f.y); g.rotate(Math.PI); g.fillText('✈️', f.kind === 'bomber' ? -42 : -19, f.kind === 'bomber' ? 30 : 14); g.restore();
      if (f.kind === 'bomber') { g.fillStyle = '#00000088'; g.fillRect(f.x - 70, f.y - 56, 140, 8); g.fillStyle = '#ef4444'; g.fillRect(f.x - 70, f.y - 56, 140 * Math.max(0, f.hp / (55 + cur.stage * 32)), 8); }
    }
    for (const sh of cur.shots) { g.fillStyle = sh.foe ? '#f87171' : '#fde047'; g.beginPath(); g.arc(sh.x, sh.y, sh.foe ? 5 : 4, 0, 7); g.fill(); }
    const blink = cur.inv > 0 && Math.floor(cur.inv * 12) % 2 === 0;
    if (!blink) {
      g.save(); g.translate(cur.px, cur.py);
      if (cur.rollT > 0) g.rotate((0.85 - cur.rollT) / 0.85 * Math.PI * 2);
      g.font = '44px serif'; g.fillText('✈️', -22, 16);
      g.restore();
      if (cur.rollT > 0) { g.strokeStyle = '#7dd3fc'; g.lineWidth = 3; g.beginPath(); g.arc(cur.px, cur.py, 36, 0, 7); g.stroke(); }
    }
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif';
    g.fillText(`Stage ${cur.stage} · Kills ${cur.kills}/${cur.bossAt} · Rolls ${'🌀'.repeat(cur.rolls)}`, 14, 26);
  };
  useEffect(draw);
  const hold = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="sky-aces-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-rolls={s.rolls} data-rolls-used={s.rollsUsed}>
      <Hud items={[['Score', s.score], ['✈️ Lives', s.lives], ['Stage', s.stage], ['💥 Kills', s.kills], ['🌀 Rolls', s.rolls], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[560px] rounded-2xl shadow"
        onPointerMove={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); sRef.current.px = (e.clientX - r.left) / r.width * W; sRef.current.py = (e.clientY - r.top) / r.height * H; }}
        onPointerDown={() => hold(' ', true)} onPointerUp={() => hold(' ', false)} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowleft', true)} onPointerUp={() => hold('arrowleft', false)}>⬅</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowright', true)} onPointerUp={() => hold('arrowright', false)}>➡</button>
        <button type="button" className="btn-primary" onPointerDown={() => hold(' ', true)} onPointerUp={() => hold(' ', false)}>🔫 Fire</button>
        <button type="button" className="btn-secondary" onPointerDown={() => { rollQ.current = true; }}>🌀 Roll</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag move · hold Space fire · X loop-the-loop (invincible) · ⭐ POW upgrades guns.</p>
    </div>
  );
}
