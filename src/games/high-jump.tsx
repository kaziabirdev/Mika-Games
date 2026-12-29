import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// High Jump: alternate-tap curved run-up, plant the take-off foot in
// the green, then arch (Fosbury flop) over the bar at the top. Bar
// rises each round; three misses and you're out. Beat the CPU best.
const W = 720, H = 430, GY = 362;
type Phase = 'ready' | 'run' | 'plant' | 'flight' | 'judged' | 'paused' | 'over';
interface S { phase: Phase; prevPhase: Phase; speed: number; tapSide: number; x: number; y: number; vx: number; vy: number;
  bar: number; misses: number; bestH: number; cpuBest: number; msg: string; attempts: number;
  plantQ: number; archQ: number; t: number; cleared: boolean; }
const fresh = (): S => ({ phase: 'ready', prevPhase: 'run', speed: 0, tapSide: 0, x: 50, y: 0, vx: 0, vy: 0,
  bar: 1.72, misses: 0, bestH: 0, cpuBest: 2.02 + Math.random() * 0.14,
  msg: '🤾 High Jump — alternate ◀ ▶ fast, take off in the green, arch at the top!',
  attempts: 0, plantQ: 0, archQ: 0, t: 0, cleared: false });
export default function HighJump() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const actionQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('high-jump');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'run'; sync(); };
  const newAttempt = (cur: S) => {
    cur.phase = 'run'; cur.speed = 0; cur.x = 50; cur.y = 0; cur.vx = 0; cur.vy = 0;
    cur.plantQ = 0; cur.archQ = 0; cur.t = 0; cur.cleared = false;
  };
  const tapSide = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'run') return;
    if (side !== cur.tapSide) { cur.tapSide = side; cur.speed = Math.min(100, cur.speed + 7.5); }
    else cur.speed = Math.max(0, cur.speed - 2);
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      if (e.key === ' ') actionQ.current = true;
      if (e.key === 'ArrowLeft' || e.key === 'a') tapSide(-1);
      if (e.key === 'ArrowRight' || e.key === 'd') tapSide(1);
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  const judge = (cur: S) => {
    cur.phase = 'judged'; cur.attempts++;
    if (cur.cleared) {
      cur.bestH = Math.max(cur.bestH, cur.bar);
      cur.msg = `🎉 Cleared ${cur.bar.toFixed(2)}m! Bar rises to ${(cur.bar + 0.05).toFixed(2)}m.`;
      cur.bar = Math.round((cur.bar + 0.05) * 100) / 100;
      cur.misses = 0;
      sfx.win();
    } else {
      cur.misses++;
      cur.msg = cur.misses >= 3
        ? `🏁 Three misses — competition over. Best ${cur.bestH ? cur.bestH.toFixed(2) + 'm' : 'no height'} vs CPU ${cur.cpuBest.toFixed(2)}m. ${cur.bestH > cur.cpuBest ? '🏆 You win!' : 'CPU wins.'}`
        : `❌ Bar down at ${cur.bar.toFixed(2)}m — miss ${cur.misses}/3. Again!`;
      sfx.hit();
      if (cur.misses >= 3) {
        cur.phase = 'over';
        submit(Math.round(cur.bestH * 100) + (cur.bestH > cur.cpuBest ? 300 : 0));
        (cur.bestH > cur.cpuBest ? sfx.win : sfx.over)();
        sync(); return;
      }
    }
    sync();
    setTimeout(() => { if (sRef.current.phase === 'judged') { newAttempt(sRef.current); sync(); } }, 1700);
  };
  useRaf(s.phase === 'run' || s.phase === 'plant' || s.phase === 'flight', (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    if (cur.phase === 'run') {
      cur.speed = Math.max(0, cur.speed - dt * 9);
      cur.x += (55 + cur.speed * 3.1) * dt;
      if (cur.x >= 452) { cur.phase = 'plant'; cur.t = 0; cur.msg = '🎯 Take off! Press Space when the marker is in the green!'; }
    } else if (cur.phase === 'plant') {
      if (actionQ.current || cur.t > 1.1) {
        const marker = Math.min(1, cur.t / 1.1); // green centre 0.6
        cur.plantQ = Math.max(0, 1 - Math.abs(marker - 0.6) / 0.4);
        cur.phase = 'flight'; cur.t = 0;
        cur.vx = 105 + cur.speed * 0.9;
        cur.vy = -(300 + cur.speed * 2.5) * (0.58 + cur.plantQ * 0.55);
        cur.msg = cur.plantQ > 0.8 ? '🌟 Perfect take-off! Arch with Space at the top!' : cur.plantQ > 0.45 ? 'Good take-off — arch at the top!' : '⚠️ Poor take-off — low jump!';
        sfx.click();
      }
    } else if (cur.phase === 'flight') {
      if (actionQ.current && cur.archQ === 0) {
        cur.archQ = Math.max(0, 1 - Math.abs(cur.vy) / 300);
        cur.vy -= 95 * cur.archQ;
        cur.msg = cur.archQ > 0.75 ? '🌟 Perfect Fosbury arch!' : 'Arch!';
        sfx.score();
      }
      cur.vy += 600 * dt;
      cur.x += cur.vx * dt;
      cur.y += cur.vy * dt;
      const barY = GY - cur.bar * 118;
      const hipY = GY + cur.y - 52;
      if (cur.x > 520 && cur.x < 620 && hipY < barY - 2) cur.cleared = true;
      if (cur.y >= 0 && cur.t > 0.4) { cur.y = 0; judge(cur); }
      else if (cur.x > W - 26) judge(cur);
    }
    actionQ.current = false;
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#164e63'); grad.addColorStop(0.75, '#0e7490'); grad.addColorStop(1, '#155e75');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif';
    for (let i = 0; i < 10; i++) g.fillText('👥', 20 + i * 72, 56 + (i % 2) * 30);
    g.fillStyle = '#9a3412'; g.fillRect(0, GY, W, H - GY);
    g.fillStyle = '#f8fafc'; g.fillRect(0, GY, W, 4);
    // curved run-up arc
    g.strokeStyle = '#fde68a'; g.lineWidth = 4; g.setLineDash([10, 8]);
    g.beginPath(); g.arc(452, GY + 130, 210, Math.PI * 1.15, Math.PI * 1.52); g.stroke(); g.setLineDash([]);
    // landing mat + uprights + bar
    g.fillStyle = '#2563eb'; g.beginPath(); g.roundRect(528, GY - 40, 150, 40, 9); g.fill();
    g.fillStyle = '#1d4ed8'; g.beginPath(); g.roundRect(528, GY - 40, 150, 13, 9); g.fill();
    const barY = GY - cur.bar * 118;
    g.strokeStyle = '#e2e8f0'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(540, GY); g.lineTo(540, barY - 14); g.stroke();
    g.beginPath(); g.moveTo(666, GY); g.lineTo(666, barY - 14); g.stroke();
    g.strokeStyle = cur.phase === 'judged' && !cur.cleared ? '#ef4444' : '#f8fafc'; g.lineWidth = 6;
    g.beginPath();
    if (cur.phase === 'judged' && !cur.cleared) { g.moveTo(540, barY + 30); g.lineTo(666, barY + 44); }
    else { g.moveTo(530, barY); g.lineTo(676, barY); }
    g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif';
    g.fillText(`${cur.bar.toFixed(2)}m`, 578, barY - 12);
    g.font = '48px serif';
    g.save(); g.translate(cur.x, GY + cur.y);
    if (cur.phase === 'flight') g.rotate(-0.7 - cur.archQ * 0.7);
    g.fillText(cur.phase === 'flight' ? '🤸' : '🏃', -24, -2);
    g.restore();
    g.fillStyle = '#ffffff'; g.font = 'bold 14px sans-serif';
    g.fillText('Speed', 16, H - 42);
    g.fillStyle = '#ffffff44'; g.fillRect(70, H - 54, 220, 14);
    g.fillStyle = cur.speed > 75 ? '#4ade80' : '#facc15'; g.fillRect(70, H - 54, 220 * cur.speed / 100, 14);
    if (cur.phase === 'plant') {
      g.fillStyle = '#fff'; g.fillText('Take-off', 322, H - 42);
      g.fillStyle = '#ffffff44'; g.fillRect(392, H - 54, 220, 14);
      g.fillStyle = '#4ade80'; g.fillRect(392 + 220 * 0.45, H - 54, 220 * 0.3, 14);
      const m = Math.min(1, cur.t / 1.1);
      g.fillStyle = '#ef4444'; g.fillRect(392 + 220 * m - 3, H - 60, 6, 26);
    }
    if (cur.phase === 'flight' && cur.archQ === 0) {
      g.fillStyle = '#fde68a'; g.font = 'bold 17px sans-serif';
      g.fillText('SPACE at the top to arch!', 258, 112);
    }
  };
  useEffect(draw);
  return (
    <div data-testid="high-jump-board" data-phase={s.phase} data-bar={s.bar.toFixed(2)} data-best={s.bestH.toFixed(2)} data-attempts={s.attempts} data-misses={s.misses}>
      <Hud items={[['Bar', `${s.bar.toFixed(2)}m`], ['🏆 Your best', s.bestH ? `${s.bestH.toFixed(2)}m` : '—'], ['🤖 CPU best', `${s.cpuBest.toFixed(2)}m`], ['Misses', `${s.misses}/3`], ['Best score', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; if (cur.phase === 'paused') cur.phase = cur.prevPhase; else { cur.prevPhase = cur.phase; cur.phase = 'paused'; } sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" onPointerDown={() => { actionQ.current = true; }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(-1)}>◀ Run</button>
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(1)}>Run ▶</button>
        <button type="button" className="btn-primary" onPointerDown={() => { actionQ.current = true; }}>🎯 Take off / Arch</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ for speed · Space to take off in the green · Space again at the top for the Fosbury arch.</p>
    </div>
  );
}
