import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Handball: alternate possessions. Attack — dribble past defenders and
// shoot before the passive-play clock runs out (jump shots from the 9m
// line score double style points). Defend — guard your goal as keeper.
const W = 720, H = 440;
interface S {
  mode: 'attack' | 'shot' | 'defend' | 'cpuShot' | 'pauseMsg';
  x: number; y: number; ball: { x: number; y: number; vx: number; vy: number } | null;
  defenders: { x: number; y: number; t: number }[]; gkY: number; cpuX: number; cpuY: number;
  you: number; cpu: number; clock: number; shotClock: number; msg: string; t: number; level: number;
}
function fresh(level: number): S {
  return {
    mode: 'attack', x: 150, y: H / 2, ball: null,
    defenders: [0, 1, 2].map((i) => ({ x: 470 + i * 55, y: 120 + i * 100, t: i * 1.7 })),
    gkY: H / 2, cpuX: W - 150, cpuY: H / 2, you: 0, cpu: 0, clock: 120, shotClock: 14, msg: 'Attack! Dribble right and click / Space to shoot at the goal.', t: 0, level,
  };
}

export default function Handball() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1));
  const keys = useRef<Set<string>>(new Set());
  const aim = useRef({ x: W - 40, y: H / 2 });
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ you: 0, cpu: 0, clock: 120, shot: 14, mode: 'attack' });
  const { best, submit } = useHighScore('handball');
  useKeys((e) => { keys.current.add(e.key.toLowerCase()); if (['arrowup', 'arrowdown', ' '].includes(e.key.toLowerCase())) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);
  const start = (level = 1) => { sRef.current = fresh(level); setHud({ you: 0, cpu: 0, clock: 120, shot: 14, mode: 'attack' }); setPhase('playing'); };

  const shoot = () => {
    const s = sRef.current;
    if (phase !== 'playing' || s.mode !== 'attack') return;
    const tx = W - 34, ty = Math.max(130, Math.min(H - 130, aim.current.y));
    const d = Math.hypot(tx - s.x, ty - s.y);
    const jumpShot = s.x < W - 250;
    s.ball = { x: s.x + 14, y: s.y - 10, vx: ((tx - s.x) / d) * 620, vy: ((ty - s.y) / d) * 620 };
    s.mode = 'shot'; s.msg = jumpShot ? '🚀 Jump shot from distance!' : 'Shot on goal!';
    sfx.click();
  };
  const nextPossession = (s: S, defend: boolean, msg: string) => {
    s.ball = null; s.shotClock = 14; s.msg = msg;
    if (defend) { s.mode = 'defend'; s.cpuX = W - 160; s.cpuY = 120 + Math.random() * (H - 240); s.gkY = H / 2; s.t = 0; }
    else {
      s.mode = 'attack'; s.x = 150; s.y = H / 2;
      s.defenders = [0, 1, 2].map((i) => ({ x: 470 + i * 55, y: 110 + Math.random() * (H - 220), t: i * 1.7 }));
    }
  };

  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    s.clock -= dt;
    if (s.clock <= 0) {
      submit(s.you * 100 + Math.max(0, s.you - s.cpu) * 50);
      setPhase('over');
      s.msg = s.you > s.cpu ? `🏆 Full time: you win ${s.you}–${s.cpu}!` : s.you === s.cpu ? `Draw ${s.you}–${s.cpu}.` : `Full time: CPU wins ${s.cpu}–${s.you}.`;
      if (s.you > s.cpu) sfx.win(); else sfx.over();
      setHud({ you: s.you, cpu: s.cpu, clock: 0, shot: 0, mode: s.mode });
      draw(); return;
    }
    if (s.mode === 'attack') {
      s.shotClock -= dt;
      const mx = (keys.current.has('a') || keys.current.has('arrowleft') ? -1 : 0) + (keys.current.has('d') || keys.current.has('arrowright') ? 1 : 0);
      const my = (keys.current.has('w') || keys.current.has('arrowup') ? -1 : 0) + (keys.current.has('s') || keys.current.has('arrowdown') ? 1 : 0);
      const len = Math.hypot(mx, my) || 1;
      s.x = Math.max(50, Math.min(W - 105, s.x + (mx / len) * 250 * dt));
      s.y = Math.max(46, Math.min(H - 46, s.y + (my / len) * 250 * dt));
      if (keys.current.has(' ')) shoot();
      for (const d of s.defenders) {
        d.t += dt;
        const dx = s.x - d.x, dy = s.y - d.y, dist = Math.hypot(dx, dy);
        if (dist < 230) { d.x += (dx / dist) * (86 + s.level * 9) * dt; d.y += (dy / dist) * (86 + s.level * 9) * dt; }
        else d.y += Math.sin(d.t * 2) * 36 * dt;
        d.x = Math.max(330, Math.min(W - 95, d.x)); d.y = Math.max(50, Math.min(H - 50, d.y));
        if (dist < 30) { sfx.hit(); nextPossession(s, true, '🤾 Tackled! Turnover — now defend your goal (move ▲▼).'); break; }
      }
      s.gkY += Math.max(-190 * dt, Math.min(190 * dt, (s.y - s.gkY) * dt * 2.4));
      if (s.mode === 'attack' && s.shotClock <= 0) nextPossession(s, true, '⏱️ Passive play! Turnover — defend!');
    } else if (s.mode === 'shot' && s.ball) {
      s.ball.x += s.ball.vx * dt; s.ball.y += s.ball.vy * dt;
      s.gkY += Math.max(-330 * dt, Math.min(330 * dt, (s.ball.y - s.gkY) * dt * 5));
      if (Math.hypot(s.ball.x - (W - 52), s.ball.y - s.gkY) < 30) { sfx.hit(); nextPossession(s, true, '🧤 Saved by the keeper! Defend now.'); }
      else if (s.ball.x >= W - 34) {
        if (s.ball.y > 126 && s.ball.y < H - 126) { s.you++; sfx.win(); nextPossession(s, true, `⚽ GOAL! You ${s.you}–${s.cpu} CPU. Defend!`); }
        else nextPossession(s, true, 'Wide of the post! Defend now.');
      }
    } else if (s.mode === 'defend') {
      s.t += dt; s.shotClock -= dt;
      const my = (keys.current.has('w') || keys.current.has('arrowup') ? -1 : 0) + (keys.current.has('s') || keys.current.has('arrowdown') ? 1 : 0);
      s.gkY = Math.max(116, Math.min(H - 116, s.gkY + my * 330 * dt));
      // CPU attacker dribbles toward goal with feints
      s.cpuX -= (88 + s.level * 8) * dt;
      s.cpuY += Math.sin(s.t * 2.6) * 130 * dt;
      s.cpuY = Math.max(70, Math.min(H - 70, s.cpuY));
      if (s.cpuX < 300 || s.shotClock < 6) {
        const ty = 140 + Math.random() * (H - 280);
        const d = Math.hypot(34 - s.cpuX, ty - s.cpuY);
        s.ball = { x: s.cpuX - 14, y: s.cpuY - 10, vx: ((34 - s.cpuX) / d) * (560 + s.level * 30), vy: ((ty - s.cpuY) / d) * (560 + s.level * 30) };
        s.mode = 'cpuShot'; s.msg = '🧤 Shot incoming — move to save!';
      }
    } else if (s.mode === 'cpuShot' && s.ball) {
      const my = (keys.current.has('w') || keys.current.has('arrowup') ? -1 : 0) + (keys.current.has('s') || keys.current.has('arrowdown') ? 1 : 0);
      s.gkY = Math.max(116, Math.min(H - 116, s.gkY + my * 380 * dt));
      s.ball.x += s.ball.vx * dt; s.ball.y += s.ball.vy * dt;
      if (Math.hypot(s.ball.x - 52, s.ball.y - s.gkY) < 34) { sfx.score(); nextPossession(s, false, '🧤 SAVED! Your ball — attack!'); }
      else if (s.ball.x <= 34) {
        if (s.ball.y > 126 && s.ball.y < H - 126) { s.cpu++; sfx.hit(); nextPossession(s, false, `CPU scores. You ${s.you}–${s.cpu} CPU — attack!`); }
        else nextPossession(s, false, 'CPU shoots wide! Attack!');
      }
    }
    setHud({ you: s.you, cpu: s.cpu, clock: Math.max(0, Math.ceil(s.clock)), shot: Math.max(0, Math.ceil(s.shotClock)), mode: s.mode });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = sRef.current;
    ctx.fillStyle = '#b45309'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#d97706'; ctx.fillRect(24, 24, W - 48, H - 48);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.beginPath(); ctx.moveTo(W / 2, 24); ctx.lineTo(W / 2, H - 24); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 62, 0, Math.PI * 2); ctx.stroke();
    for (const gx of [24, W - 24]) {
      ctx.beginPath(); ctx.arc(gx, H / 2, 118, gx === 24 ? -Math.PI / 2 : Math.PI / 2, gx === 24 ? Math.PI / 2 : Math.PI * 1.5); ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(gx === 24 ? 10 : W - 24, 126, 14, H - 252);
      ctx.strokeStyle = '#dc2626'; ctx.strokeRect(gx === 24 ? 10 : W - 24, 126, 14, H - 252);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    }
    const person = (x: number, y: number, emoji: string, ring: string) => {
      ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(x, y, 19, 0, Math.PI * 2); ctx.fill();
      ctx.font = '27px serif'; ctx.textAlign = 'center'; ctx.fillText(emoji, x, y + 9);
    };
    if (s.mode === 'attack' || s.mode === 'shot') {
      for (const d of s.defenders) person(d.x, d.y, '🛡️', 'rgba(220,38,38,0.75)');
      person(W - 52, s.gkY, '🧤', 'rgba(124,58,237,0.8)');
      person(s.x, s.y, '🤾', 'rgba(22,163,74,0.85)');
      if (!s.ball) { ctx.font = '17px serif'; ctx.fillText('🏐', s.x + 17, s.y - 12); }
      // aim marker
      ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(W - 34, Math.max(130, Math.min(H - 130, aim.current.y)), 9, 0, Math.PI * 2); ctx.stroke();
    } else {
      person(s.cpuX, s.cpuY, '🤾', 'rgba(220,38,38,0.8)');
      person(52, s.gkY, '🧤', 'rgba(22,163,74,0.9)');
      if (!s.ball) { ctx.font = '17px serif'; ctx.fillText('🏐', s.cpuX - 17, s.cpuY - 12); }
    }
    if (s.ball) { ctx.font = '19px serif'; ctx.textAlign = 'center'; ctx.fillText('🏐', s.ball.x, s.ball.y + 6); }
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(70, 4, W - 140, 30);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(s.msg, W / 2, 24);
  };
  useEffect(() => { draw(); });
  const setAim = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    aim.current = { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
    const s = sRef.current;
    if (e.pointerType === 'touch' && s.mode === 'defend') s.gkY = Math.max(116, Math.min(H - 116, aim.current.y));
  };
  return (
    <div data-testid="handball-board" data-you={hud.you} data-cpu={hud.cpu} data-mode={hud.mode} data-status={phase}>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Clock', `${Math.floor(hud.clock / 60)}:${String(hud.clock % 60).padStart(2, '0')}`], ['Shot clock', hud.shot], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={() => start()}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Play'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={() => start()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl shadow" aria-label="Handball game canvas"
        onPointerMove={setAim} onPointerDown={(e) => { setAim(e); shoot(); }} />
      <div className="mt-2 flex gap-2">
        {[['◀', 'a'], ['▶', 'd'], ['▲', 'w'], ['▼', 's']].map(([label, k]) => (
          <button key={k} type="button" className="btn-secondary flex-1" onPointerDown={() => keys.current.add(k)} onPointerUp={() => keys.current.delete(k)} onPointerLeave={() => keys.current.delete(k)}>{label}</button>
        ))}
        <button type="button" className="btn-primary flex-1" onClick={shoot}>🏐 Shoot</button>
      </div>
      <p className="mt-2 text-xs opacity-60">Attack: WASD/arrows dribble, aim with mouse, click/Space to shoot before the shot clock ends. Defend: ▲▼ move your keeper.</p>
    </div>
  );
}
