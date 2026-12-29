import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Jungle Hunt-style rescue run, 4 scenes per loop: vine swings, croc river,
// boulder hill, cannibal rescue. Jump/duck/swim with timing.
const W = 720, H = 420;
interface Ob { x: number; kind: 'rock' | 'croc' | 'spear' | 'vine'; y: number; t: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; scene: number; dist: number; py: number; vy: number; duck: boolean;
  obs: Ob[]; spawnT: number; score: number; lives: number; inv: number; msg: string; rescues: number; swing: number; }
const SCENES = ['🌿 Vine Forest — jump & grab vines (Space at a vine to swing!)', '🐊 Croc River — swim ↑↓, stab crocs with Space!', '⛰️ Boulder Hill — jump small rocks, duck big ones!', '🔥 Rescue! — jump the spears, reach the captive!'];
const fresh = (): S => ({ phase: 'ready', scene: 0, dist: 0, py: 0, vy: 0, duck: false, obs: [], spawnT: 1, score: 0, lives: 3, inv: 0, rescues: 0, swing: 0,
  msg: '🌴 Jungle Hunt — rescue the captive through 4 scenes!' });
export default function JungleHunt() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('jungle-hunt');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sRef.current.msg = SCENES[0]; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); if (e.key === ' ' && !e.repeat) jumpQ.current = true; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(Math.floor(cur.score)); cur.msg = `💀 ${why} Game over — score ${Math.floor(cur.score)}.`; sfx.over(); }
    else { cur.inv = 1.6; cur.dist = Math.max(0, cur.dist - 12); cur.msg = `💥 ${why} ${cur.lives} lives left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    const speed = 15 + cur.scene * 2 + cur.rescues * 2;
    cur.dist += speed * dt;
    cur.score += dt * 12;
    const groundY = 330;
    const swimming = cur.scene === 1;
    cur.duck = k.has('arrowdown') || k.has('s');
    if (swimming) {
      if (k.has('arrowup') || k.has('w')) cur.py -= 150 * dt;
      if (cur.duck) cur.py += 150 * dt;
      cur.py = Math.max(-120, Math.min(10, cur.py));
      if (jumpQ.current) { // stab
        const croc = cur.obs.find((o) => o.kind === 'croc' && Math.abs(o.x - 150) < 70 && Math.abs(o.y - cur.py) < 46);
        if (croc) { croc.x = -999; cur.score += 200; cur.msg = '🗡️ Croc stabbed! +200'; sfx.score(); }
      }
    } else {
      if (cur.swing > 0) {
        cur.swing -= dt;
        cur.py = -95 + Math.sin((1.1 - cur.swing) * 2.8) * 30;
        if (cur.swing <= 0) { cur.py = -60; cur.vy = 60; cur.score += 100; cur.msg = '🌿 Vine swing! +100'; }
      } else {
        if (jumpQ.current && cur.py >= -1) { cur.vy = -560; sfx.click(); }
        cur.vy += 1500 * dt; cur.py += cur.vy * dt;
        if (cur.py > 0) { cur.py = 0; cur.vy = 0; }
      }
    }
    jumpQ.current = false;
    cur.spawnT -= dt;
    if (cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.75, 1.5 - cur.scene * 0.14 - cur.rescues * 0.1) * (0.8 + Math.random() * 0.5);
      const kind: Ob['kind'] = cur.scene === 0 ? (Math.random() < 0.45 ? 'vine' : 'rock')
        : cur.scene === 1 ? 'croc' : cur.scene === 2 ? 'rock' : 'spear';
      cur.obs.push({ x: W + 50, kind, y: kind === 'croc' ? -20 - Math.random() * 95 : 0, t: Math.random() * 6 });
    }
    const px = 150; void groundY;
    for (const o of cur.obs) {
      o.t += dt; o.x -= (speed * 13 + (o.kind === 'spear' ? 130 : 0)) * dt;
      if (o.kind === 'vine' && Math.abs(o.x - px) < 26 && cur.swing <= 0 && cur.py < -25 && cur.vy < 120) {
        cur.swing = 1.1; o.x = -999; sfx.score();
      }
      if (Math.abs(o.x - px) < 30) {
        if (o.kind === 'rock') {
          const big = o.t > 3; // some rocks are big: must duck
          if (big ? !(cur.duck && cur.py >= -1) : cur.py > -42) hurt(cur, big ? 'Crushed by a big boulder — duck!' : 'Tripped on a rock — jump!');
          else if (o.x > px - 6 && o.x < px + 6) cur.score += 2;
        } else if (o.kind === 'croc' && Math.abs(o.y - cur.py) < 34) hurt(cur, 'Snapped by a croc!');
        else if (o.kind === 'spear' && cur.py > -46) hurt(cur, 'Speared! Jump the spears!');
      }
    }
    cur.obs = cur.obs.filter((o) => o.x > -80);
    if (cur.dist >= 100) {
      cur.dist = 0; cur.obs = []; cur.py = 0; cur.vy = 0; cur.swing = 0;
      if (cur.scene === 3) {
        cur.rescues++; cur.score += 1000; cur.scene = 0; cur.lives = Math.min(5, cur.lives + 1);
        cur.msg = `🎉 Rescued! +1000 and an extra life. Loop ${cur.rescues + 1} — faster!`;
        sfx.win();
      } else { cur.scene++; cur.score += 300; cur.msg = SCENES[cur.scene]; sfx.score(); }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const sky = ['#14532d', '#0c4a6e', '#7c2d12', '#450a0a'][cur.scene];
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.font = '34px serif';
    for (let i = 0; i < 8; i++) { const x = ((i * 120 - cur.dist * 22) % (W + 120) + W + 120) % (W + 120) - 60; g.fillText(cur.scene === 1 ? '🌊' : cur.scene === 2 ? '🌋' : '🌴', x, 90 + (i % 3) * 26); }
    if (cur.scene === 1) { g.fillStyle = '#0369a1'; g.fillRect(0, 215, W, 205); g.fillStyle = '#38bdf8'; for (let i = 0; i < 12; i++) g.fillRect((i * 90 - cur.dist * 30 % 90 + W) % W, 245 + (i % 4) * 38, 42, 4); }
    else { g.fillStyle = cur.scene === 2 ? '#92400e' : '#166534'; g.fillRect(0, 330, W, 90); g.fillStyle = '#00000033'; g.fillRect(0, 330, W, 8); }
    for (const o of cur.obs) {
      g.font = '40px serif';
      if (o.kind === 'vine') { g.strokeStyle = '#4ade80'; g.lineWidth = 5; g.beginPath(); g.moveTo(o.x, 0); g.quadraticCurveTo(o.x + Math.sin(o.t * 2) * 22, 130, o.x + Math.sin(o.t * 2) * 34, 245); g.stroke(); g.fillText('🍃', o.x - 16, 262); }
      else if (o.kind === 'croc') g.fillText('🐊', o.x - 24, 330 + o.y + 14);
      else if (o.kind === 'spear') g.fillText('🗡️', o.x - 14, 322);
      else g.fillText(o.t > 3 ? '🪨' : '🪨', o.x - 20, o.t > 3 ? 318 : 334);
      if (o.kind === 'rock' && o.t > 3) { g.font = 'bold 13px sans-serif'; g.fillStyle = '#fde68a'; g.fillText('DUCK', o.x - 18, 268); }
    }
    if (cur.scene === 3) { g.font = '44px serif'; g.fillText('🛖', W - 110, 330); g.fillText('🧑', W - 72, 330); g.fillText('🔥', W - 140, 334); }
    const blink = cur.inv > 0 && Math.floor(cur.inv * 10) % 2 === 0;
    if (!blink) { g.font = '46px serif'; g.fillText(cur.scene === 1 ? '🏊' : cur.swing > 0 ? '🦸' : cur.duck ? '🧎' : '🏃', 126, 330 + cur.py + 4); }
    g.fillStyle = '#ffffff'; g.font = 'bold 15px sans-serif';
    g.fillText(`Scene ${cur.scene + 1}/4`, 14, 26);
    g.fillStyle = '#ffffff44'; g.fillRect(14, 36, 220, 10);
    g.fillStyle = '#4ade80'; g.fillRect(14, 36, 220 * Math.min(1, cur.dist / 100), 10);
  };
  useEffect(draw);
  const press = (down: boolean) => { if (down) jumpQ.current = true; };
  return (
    <div data-testid="jungle-hunt-board" data-phase={s.phase} data-scene={s.scene} data-score={Math.floor(s.score)} data-dist={Math.round(s.dist)} data-rescues={s.rescues}>
      <Hud items={[['Score', Math.floor(s.score)], ['❤️ Lives', s.lives], ['Scene', `${s.scene + 1}/4`], ['🎉 Rescues', s.rescues], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" onPointerDown={() => press(true)} />
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => keys.current.add('arrowup')} onPointerUp={() => keys.current.delete('arrowup')}>⬆ Swim up</button>
        <button type="button" className="btn-primary" onPointerDown={() => press(true)}>⬆ Jump / Stab</button>
        <button type="button" className="btn-secondary" onPointerDown={() => keys.current.add('arrowdown')} onPointerUp={() => keys.current.delete('arrowdown')}>⬇ Duck / Dive</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Space jump/stab · ↓ duck/dive · ↑ swim up · grab vines mid-jump to swing.</p>
    </div>
  );
}
