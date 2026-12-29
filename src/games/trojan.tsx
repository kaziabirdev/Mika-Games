import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Trojan-style sword & shield platformer: slash with Space, raise shield
// with ↑ to block arrows/spears, crouch-slash low, boss each stage.
const W = 720, H = 420, GY = 340;
interface Foe { x: number; hp: number; kind: 'soldier' | 'archer' | 'brute' | 'boss'; t: number; shootT: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; vy: number; face: 1 | -1; shield: boolean; crouch: boolean;
  slashT: number; foes: Foe[]; arrows: { x: number; y: number; vx: number }[]; spawnT: number; kills: number; stage: number;
  hp: number; lives: number; inv: number; score: number; msg: string; bossAt: number; progress: number; }
const fresh = (): S => ({ phase: 'ready', px: 120, py: 0, vy: 0, face: 1, shield: false, crouch: false, slashT: 0, foes: [], arrows: [],
  spawnT: 0.8, kills: 0, stage: 1, hp: 5, lives: 3, inv: 0, score: 0, bossAt: 10, progress: 0,
  msg: '⚔️ Trojan — slash the legion, shield-block their arrows!' });
export default function Trojan() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const slashQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('trojan');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); if (e.key === ' ' && !e.repeat) slashQ.current = true; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.hp--; cur.inv = 0.9; sfx.hit();
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💀 ${why} Fallen at stage ${cur.stage} — score ${cur.score}.`; sfx.over(); }
      else { cur.hp = 5; cur.px = 120; cur.foes = []; cur.arrows = []; cur.msg = `💥 ${why} ${cur.lives} lives left, HP restored.`; }
    } else cur.msg = `💥 ${why} HP ${cur.hp}/5 — shield up (↑)!`;
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    cur.shield = k.has('arrowup') || k.has('w');
    cur.crouch = k.has('arrowdown') || k.has('s');
    const sp = cur.shield || cur.crouch ? 0 : 265;
    if (k.has('arrowleft') || k.has('a')) { cur.px -= sp * dt; cur.face = -1; }
    if (k.has('arrowright') || k.has('d')) { cur.px += sp * dt; cur.face = 1; cur.progress = Math.min(100, cur.progress + dt * 2.2); }
    cur.px = Math.max(34, Math.min(W - 34, cur.px));
    if ((k.has('z')) && cur.py >= -1) cur.vy = -540;
    cur.vy += 1500 * dt; cur.py += cur.vy * dt;
    if (cur.py > 0) { cur.py = 0; cur.vy = 0; }
    cur.slashT = Math.max(0, cur.slashT - dt);
    if (slashQ.current && cur.slashT <= 0 && !cur.shield) {
      cur.slashT = 0.34; sfx.click();
      const reachX = cur.px + cur.face * 52;
      for (const f of cur.foes) {
        if (Math.abs(f.x - reachX) < 46) {
          f.hp--; cur.score += 50;
          if (f.hp <= 0) { cur.kills++; cur.score += f.kind === 'boss' ? 1500 : f.kind === 'brute' ? 300 : 150; cur.msg = f.kind === 'boss' ? '🏆 Boss slain!' : `⚔️ ${f.kind} down!`; sfx.score(); }
        }
      }
      // slash arrows out of the air too
      cur.arrows = cur.arrows.filter((a) => Math.abs(a.x - reachX) > 44 || Math.abs(a.y - (GY + cur.py - 52)) > 44);
    }
    slashQ.current = false;
    const bossAlive = cur.foes.some((f) => f.kind === 'boss');
    cur.spawnT -= dt;
    if (cur.kills >= cur.bossAt && !bossAlive) {
      cur.foes.push({ x: W - 90, hp: 14 + cur.stage * 6, kind: 'boss', t: 0, shootT: 1.4 });
      cur.msg = '👹 Stage boss — the Warlord! Shield his spears, slash between throws!';
    } else if (cur.spawnT <= 0 && !bossAlive && cur.foes.length < 4) {
      cur.spawnT = Math.max(0.9, 1.9 - cur.stage * 0.18);
      const roll = Math.random();
      const kind: Foe['kind'] = roll < 0.5 ? 'soldier' : roll < 0.8 ? 'archer' : 'brute';
      cur.foes.push({ x: Math.random() < 0.75 ? W + 40 : -40, hp: kind === 'brute' ? 4 : kind === 'archer' ? 2 : 2, kind, t: Math.random() * 6, shootT: 1.4 });
    }
    for (const f of cur.foes) {
      f.t += dt;
      const dir = Math.sign(cur.px - f.x) || 1;
      const range = f.kind === 'archer' ? 300 : f.kind === 'boss' ? 260 : 44;
      if (Math.abs(cur.px - f.x) > range) f.x += dir * (f.kind === 'brute' ? 62 : f.kind === 'boss' ? 55 : 105 + cur.stage * 7) * dt;
      f.shootT -= dt;
      if ((f.kind === 'archer' || f.kind === 'boss') && f.shootT <= 0 && Math.abs(cur.px - f.x) < 430) {
        f.shootT = f.kind === 'boss' ? 1.5 : 2.1;
        cur.arrows.push({ x: f.x, y: GY - 58, vx: dir * (f.kind === 'boss' ? 340 : 285) });
      }
      if (Math.abs(f.x - cur.px) < 40 && cur.py > -50) {
        if (cur.shield && Math.sign(f.x - cur.px) === cur.face) { /* blocked melee */ }
        else hurt(cur, f.kind === 'boss' ? 'Warlord struck you!' : 'Struck in melee!');
      }
    }
    for (const a of cur.arrows) {
      a.x += a.vx * dt;
      if (Math.abs(a.x - cur.px) < 26 && Math.abs(a.y - (GY + cur.py - 52)) < 46) {
        a.x = -9999;
        if (cur.shield && Math.sign(a.vx) !== cur.face) { cur.score += 25; cur.msg = '🛡️ Arrow blocked! +25'; sfx.click(); }
        else if (cur.crouch && a.y < GY - 40) { cur.msg = '🦆 Ducked under the arrow!'; }
        else hurt(cur, 'Arrow hit!');
      }
    }
    cur.arrows = cur.arrows.filter((a) => a.x > -60 && a.x < W + 60);
    const bossWas = bossAlive;
    cur.foes = cur.foes.filter((f) => f.hp > 0);
    if (bossWas && !cur.foes.some((f) => f.kind === 'boss')) {
      cur.stage++; cur.bossAt = cur.kills + 10 + cur.stage * 2; cur.hp = Math.min(5, cur.hp + 2); cur.progress = 0;
      cur.msg = `🏛️ Stage ${cur.stage}! HP +2. The legion grows stronger…`;
      sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(0.7, '#7c2d12'); grad.addColorStop(1, '#431407');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '52px serif';
    for (let i = 0; i < 5; i++) g.fillText('🏛️', 30 + i * 150 - (cur.progress * 2 % 150), GY - 6);
    g.fillStyle = '#78350f'; g.fillRect(0, GY, W, H - GY);
    g.fillStyle = '#92400e'; for (let i = 0; i < 14; i++) g.fillRect(i * 56 - (cur.progress * 4 % 56), GY + 14 + (i % 3) * 18, 34, 5);
    for (const f of cur.foes) {
      g.font = f.kind === 'boss' ? '74px serif' : '48px serif';
      g.fillText(f.kind === 'boss' ? '👹' : f.kind === 'brute' ? '🦍' : f.kind === 'archer' ? '🏹' : '💂', f.x - 26, GY - 2);
      g.fillStyle = '#00000088'; g.fillRect(f.x - 24, GY - (f.kind === 'boss' ? 92 : 66), 48, 6);
      g.fillStyle = '#ef4444'; g.fillRect(f.x - 24, GY - (f.kind === 'boss' ? 92 : 66), 48 * Math.max(0, f.hp / (f.kind === 'boss' ? 14 + cur.stage * 6 : 4)), 6);
    }
    g.strokeStyle = '#fde68a'; g.lineWidth = 3;
    for (const a of cur.arrows) { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(a.x - Math.sign(a.vx) * 20, a.y); g.stroke(); }
    const blink = cur.inv > 0 && Math.floor(cur.inv * 12) % 2 === 0;
    if (!blink) {
      g.font = '52px serif';
      g.fillText(cur.crouch ? '🧎' : '🦸', cur.px - 26, GY + cur.py - 2);
      if (cur.shield) { g.font = '40px serif'; g.fillText('🛡️', cur.px + cur.face * 26 - 20, GY + cur.py - 34); }
      if (cur.slashT > 0.16) {
        g.strokeStyle = '#e0f2fe'; g.lineWidth = 5; g.beginPath();
        g.arc(cur.px + cur.face * 30, GY + cur.py - 48, 42, cur.face > 0 ? -1.1 : Math.PI - 0.6, cur.face > 0 ? 0.7 : Math.PI + 1.2, cur.face < 0);
        g.stroke();
      }
    }
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif';
    g.fillText(`Stage ${cur.stage} · Kills ${cur.kills}/${cur.bossAt}`, 14, 26);
    g.fillText('❤️'.repeat(Math.max(0, cur.hp)), 14, 50);
  };
  useEffect(draw);
  const hold = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="trojan-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-progress={Math.round(s.progress)}>
      <Hud items={[['Score', s.score], ['❤️ HP', `${s.hp}/5`], ['Lives', s.lives], ['Stage', s.stage], ['⚔️ Kills', s.kills], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowleft', true)} onPointerUp={() => hold('arrowleft', false)}>⬅</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowright', true)} onPointerUp={() => hold('arrowright', false)}>➡</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowup', true)} onPointerUp={() => hold('arrowup', false)}>🛡️ Shield</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowdown', true)} onPointerUp={() => hold('arrowdown', false)}>⬇ Crouch</button>
        <button type="button" className="btn-primary" onPointerDown={() => { slashQ.current = true; }}>⚔️ Slash</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">←→ move · Space slash (cuts arrows too) · ↑ shield-block facing the shot · ↓ crouch · Z jump.</p>
    </div>
  );
}
