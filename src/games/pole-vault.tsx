import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Pole Vault: alternate-tap run-up speed, plant the pole in the box
// (Space in the green), then swing timing at the top. Bar rises each
// round; 3 misses total and you're out. Beat the CPU's best height.
const W = 720, H = 420, GY = 350;
type Phase = 'ready' | 'run' | 'plant' | 'flight' | 'judged' | 'paused' | 'over';
interface S { phase: Phase; prevPhase: Phase; speed: number; tapSide: number; x: number; y: number; vx: number; vy: number;
  bar: number; misses: number; bestH: number; cpuBest: number; msg: string; attempts: number; plantQ: number; swingQ: number; t: number; cleared: boolean; }
const fresh = (): S => ({ phase: 'ready', prevPhase: 'run', speed: 0, tapSide: 0, x: 60, y: 0, vx: 0, vy: 0,
  bar: 4.6, misses: 0, bestH: 0, cpuBest: 5.4 + Math.random() * 0.5, msg: '🏃 Pole Vault — alternate ◀ ▶ fast, plant in the green, swing at the top!',
  attempts: 0, plantQ: 0, swingQ: 0, t: 0, cleared: false });
export default function PoleVault() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const actionQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('pole-vault');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'run'; sync(); };
  const newAttempt = (cur: S) => {
    cur.phase = 'run'; cur.speed = 0; cur.x = 60; cur.y = 0; cur.vx = 0; cur.vy = 0;
    cur.plantQ = 0; cur.swingQ = 0; cur.t = 0; cur.cleared = false;
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      const cur = sRef.current;
      if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      if (e.key === ' ') actionQ.current = true;
      if (cur.phase === 'run' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'a' || e.key === 'd')) {
        const side = e.key === 'ArrowLeft' || e.key === 'a' ? -1 : 1;
        if (side !== cur.tapSide) { cur.tapSide = side; cur.speed = Math.min(100, cur.speed + 7.5); }
        else cur.speed = Math.max(0, cur.speed - 2);
      }
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  const judge = (cur: S) => {
    cur.phase = 'judged'; cur.attempts++;
    if (cur.cleared) {
      cur.bestH = Math.max(cur.bestH, cur.bar);
      cur.msg = `🎉 Cleared ${cur.bar.toFixed(2)}m! Bar rises to ${(cur.bar + 0.15).toFixed(2)}m.`;
      cur.bar = Math.round((cur.bar + 0.15) * 100) / 100;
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
      cur.x += (60 + cur.speed * 3.4) * dt;
      if (cur.x >= 500) { cur.phase = 'plant'; cur.t = 0; cur.msg = '🎯 Plant! Press Space when the marker is in the green!'; }
    } else if (cur.phase === 'plant') {
      // marker sweeps; auto-plant late if too slow
      if (actionQ.current || cur.t > 1.15) {
        const marker = Math.min(1, cur.t / 1.15); // 0..1, green centre 0.62
        cur.plantQ = Math.max(0, 1 - Math.abs(marker - 0.62) / 0.38);
        cur.phase = 'flight'; cur.t = 0;
        cur.vx = 120 + cur.speed * 1.5;
        cur.vy = -(330 + cur.speed * 2.6) * (0.55 + cur.plantQ * 0.6);
        cur.msg = cur.plantQ > 0.8 ? '🌟 Perfect plant! Swing with Space at the top!' : cur.plantQ > 0.45 ? 'Good plant — swing at the top!' : '⚠️ Poor plant — low launch!';
        sfx.click();
      }
    } else if (cur.phase === 'flight') {
      if (actionQ.current && cur.swingQ === 0) {
        // best swing near apex (vy close to 0, going up->down)
        cur.swingQ = Math.max(0, 1 - Math.abs(cur.vy) / 320);
        cur.vy -= 150 * cur.swingQ;
        cur.vx += 40 * cur.swingQ;
        cur.msg = cur.swingQ > 0.75 ? '🌟 Perfect swing!' : 'Swing!';
        sfx.score();
      }
      cur.vy += 620 * dt;
      cur.x += cur.vx * dt;
      cur.y += cur.vy * dt;
      const barY = GY - cur.bar * 44;
      const apexY = GY + cur.y - 58;
      if (cur.x > 540 && cur.x < 640 && apexY < barY - 2) cur.cleared = true;
      if (cur.y >= 0 && cur.t > 0.4) { cur.y = 0; judge(cur); }
      if (cur.x > W - 30) judge(cur);
    }
    actionQ.current = false;
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c4a6e'); grad.addColorStop(0.75, '#0369a1'); grad.addColorStop(1, '#164e63');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif';
    for (let i = 0; i < 10; i++) g.fillText('👥', 20 + i * 72, 58 + (i % 2) * 30);
    g.fillStyle = '#b45309'; g.fillRect(0, GY, W, H - GY);
    g.fillStyle = '#f8fafc'; g.fillRect(0, GY, W, 4);
    g.fillStyle = '#e2e8f0'; g.fillRect(60, GY + 16, 450, 5);
    // landing mat + box + uprights + bar
    g.fillStyle = '#2563eb'; g.beginPath(); g.roundRect(566, GY - 34, 132, 34, 8); g.fill();
    g.fillStyle = '#1d4ed8'; g.beginPath(); g.roundRect(566, GY - 34, 132, 12, 8); g.fill();
    g.fillStyle = '#334155'; g.fillRect(512, GY - 8, 26, 8);
    const barY = GY - cur.bar * 44;
    g.strokeStyle = '#e2e8f0'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(576, GY); g.lineTo(576, barY - 16); g.stroke();
    g.beginPath(); g.moveTo(688, GY); g.lineTo(688, barY - 16); g.stroke();
    g.strokeStyle = cur.phase === 'judged' && !cur.cleared ? '#ef4444' : '#f8fafc'; g.lineWidth = 6;
    g.beginPath();
    if (cur.phase === 'judged' && !cur.cleared) { g.moveTo(576, barY + 26); g.lineTo(688, barY + 40); }
    else { g.moveTo(566, barY); g.lineTo(698, barY); }
    g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif';
    g.fillText(`${cur.bar.toFixed(2)}m`, 600, barY - 12);
    // pole
    if (cur.phase === 'run' || cur.phase === 'plant' || cur.phase === 'flight') {
      g.strokeStyle = '#f59e0b'; g.lineWidth = 5; g.beginPath();
      if (cur.phase === 'flight') { g.moveTo(525, GY - 4); g.quadraticCurveTo(cur.x - 30, GY + cur.y - 70, cur.x + 6, GY + cur.y - 44); }
      else { g.moveTo(cur.x + 14, GY + cur.y - 52); g.lineTo(cur.x + 150, GY + cur.y - 96); }
      g.stroke();
    }
    g.font = '48px serif';
    g.fillText(cur.phase === 'flight' ? '🤸' : '🏃', cur.x - 24, GY + cur.y - 2);
    // meters
    g.fillStyle = '#ffffff'; g.font = 'bold 14px sans-serif';
    g.fillText('Speed', 16, H - 44);
    g.fillStyle = '#ffffff44'; g.fillRect(70, H - 56, 220, 14);
    g.fillStyle = cur.speed > 75 ? '#4ade80' : '#facc15'; g.fillRect(70, H - 56, 220 * cur.speed / 100, 14);
    if (cur.phase === 'plant') {
      g.fillStyle = '#fff'; g.fillText('Plant', 330, H - 44);
      g.fillStyle = '#ffffff44'; g.fillRect(384, H - 56, 220, 14);
      g.fillStyle = '#4ade80'; g.fillRect(384 + 220 * 0.47, H - 56, 220 * 0.3, 14);
      const m = Math.min(1, cur.t / 1.15);
      g.fillStyle = '#ef4444'; g.fillRect(384 + 220 * m - 3, H - 62, 6, 26);
    }
    if (cur.phase === 'flight' && cur.swingQ === 0) {
      g.fillStyle = '#fde68a'; g.font = 'bold 17px sans-serif';
      g.fillText('SPACE at the top to swing!', 250, 110);
    }
  };
  useEffect(draw);
  const tapSide = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'run') return;
    if (side !== cur.tapSide) { cur.tapSide = side; cur.speed = Math.min(100, cur.speed + 7.5); }
    else cur.speed = Math.max(0, cur.speed - 2);
  };
  return (
    <div data-testid="pole-vault-board" data-phase={s.phase} data-bar={s.bar.toFixed(2)} data-best={s.bestH.toFixed(2)} data-attempts={s.attempts} data-misses={s.misses}>
      <Hud items={[['Bar', `${s.bar.toFixed(2)}m`], ['🏆 Your best', s.bestH ? `${s.bestH.toFixed(2)}m` : '—'], ['🤖 CPU best', `${s.cpuBest.toFixed(2)}m`], ['Misses', `${s.misses}/3`], ['Best score', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; if (cur.phase === 'paused') cur.phase = cur.prevPhase; else { cur.prevPhase = cur.phase; cur.phase = 'paused'; } sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" onPointerDown={() => { actionQ.current = true; }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(-1)}>◀ Run</button>
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(1)}>Run ▶</button>
        <button type="button" className="btn-primary" onPointerDown={() => { actionQ.current = true; }}>🎯 Plant / Swing</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ for speed · Space to plant in the green · Space again at the top to swing over the bar.</p>
    </div>
  );
}
