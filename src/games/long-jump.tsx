import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Long Jump: alternate-tap run-up, take off from the board without
// fouling, cycle in the air, and stretch for the landing. Six jumps
// against the CPU's best — longest legal jump wins.
const W = 720, H = 430, GY = 356;
type Phase = 'ready' | 'run' | 'board' | 'flight' | 'judged' | 'paused' | 'over';
interface S {
  phase: Phase; prev: Phase; speed: number; tapSide: number; x: number; y: number; vx: number; vy: number;
  jumps: number; bestJump: number; takeoffSpeed: number; takeoffQ: number; cpuBest: number; msg: string; t: number; foul: boolean; stretch: number; wind: number;
}
const fresh = (): S => ({
  phase: 'run', prev: 'run', speed: 0, tapSide: 0, x: 40, y: 0, vx: 0, vy: 0,
  jumps: 0, bestJump: 0, takeoffSpeed: 0, takeoffQ: 0, cpuBest: 7.55 + Math.random() * 0.55,
  msg: '🏃 Long Jump — alternate ◀ ▶ fast, take off on the board, stretch at landing!',
  t: 0, foul: false, stretch: 0, wind: Math.round((Math.random() * 3 - 1.2) * 10) / 10,
});
const BOARD_X = 430, PIT_X = 470, PX_PER_M = 26;

export default function LongJump() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const actionQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('long-jump');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const score = Math.round(s.bestJump * 100) + (s.phase === 'over' && s.bestJump > s.cpuBest ? 300 : 0);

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
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') tapSide(-1);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') tapSide(1);
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);

  const judge = (cur: S, distance: number) => {
    cur.phase = 'judged'; cur.jumps++;
    if (cur.foul) {
      cur.msg = `🚩 FOUL — toe over the board! Jump ${cur.jumps}/6 wasted.`;
      sfx.hit();
    } else {
      cur.bestJump = Math.max(cur.bestJump, distance);
      cur.msg = `📏 ${distance.toFixed(2)}m! ${distance > 8 ? 'World-class leap! 🌟' : distance > 7.4 ? 'Great jump!' : 'Keep building speed.'} (${cur.jumps}/6)`;
      sfx.score();
    }
    if (cur.jumps >= 6) {
      cur.phase = 'over';
      const won = cur.bestJump > cur.cpuBest;
      cur.msg = `🏁 Final: your best ${cur.bestJump ? cur.bestJump.toFixed(2) + 'm' : 'no legal jump'} vs CPU ${cur.cpuBest.toFixed(2)}m — ${won ? '🏆 You win!' : 'CPU wins.'}`;
      submit(Math.round(cur.bestJump * 100) + (won ? 300 : 0));
      (won ? sfx.win : sfx.over)();
      sync(); return;
    }
    sync();
    setTimeout(() => {
      const c = sRef.current;
      if (c.phase !== 'judged') return;
      c.phase = 'run'; c.speed = 0; c.x = 40; c.y = 0; c.vx = 0; c.vy = 0; c.t = 0; c.foul = false; c.stretch = 0;
      c.wind = Math.round((Math.random() * 3 - 1.2) * 10) / 10;
      c.msg = `Jump ${c.jumps + 1}/6 — wind ${c.wind >= 0 ? '+' : ''}${c.wind.toFixed(1)} m/s. Run!`;
      sync();
    }, 1800);
  };

  useRaf(s.phase === 'run' || s.phase === 'board' || s.phase === 'flight', (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    if (cur.phase === 'run') {
      cur.speed = Math.max(0, cur.speed - dt * 9);
      cur.x += (55 + cur.speed * 3.2) * dt;
      if (cur.x >= BOARD_X - 74) { cur.phase = 'board'; cur.t = 0; cur.msg = '🎯 Take off! Space on the board — past the red line is a foul!'; }
    } else if (cur.phase === 'board') {
      cur.x += (150 + cur.speed * 1.6) * dt;
      if (actionQ.current) {
        const over = cur.x - BOARD_X;
        cur.foul = over > 30;
        const quality = Math.max(0.35, 1 - Math.abs(over + 6) / 46);
        cur.phase = 'flight'; cur.t = 0; cur.takeoffSpeed = cur.speed; cur.takeoffQ = quality;
        cur.vx = 125 + cur.speed * 0.95;
        cur.vy = -(250 + cur.speed * 1.5) * (0.55 + quality * 0.5);
        cur.msg = cur.foul ? '🚩 Over the line…' : quality > 0.85 ? '🌟 Perfect board! Stretch with Space before landing!' : 'Airborne — stretch before landing!';
        sfx.click();
      } else if (cur.x > BOARD_X + 44) {
        cur.foul = true; cur.phase = 'flight'; cur.t = 0;
        cur.vx = 170; cur.vy = -260;
        cur.msg = '🚩 Ran through the board — foul!';
      }
    } else if (cur.phase === 'flight') {
      if (actionQ.current && cur.stretch === 0 && cur.vy > 60) {
        cur.stretch = Math.max(0.2, 1 - Math.abs(cur.y) / 150);
        cur.vx += 34 * cur.stretch;
        cur.msg = cur.stretch > 0.75 ? '🌟 Perfect stretch!' : 'Stretch!';
        sfx.score();
      }
      cur.vy += 640 * dt;
      cur.x += (cur.vx + cur.wind * 7) * dt;
      cur.y += cur.vy * dt;
      if (cur.y >= 0 && cur.t > 0.45) {
        cur.y = 0;
        const distance = 4.1 + cur.takeoffSpeed * 0.034 + cur.takeoffQ * 0.95 + cur.stretch * 0.24 + cur.wind * 0.05;
        judge(cur, Math.round(distance * 100) / 100);
      }
    }
    actionQ.current = false;
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c4a6e'); grad.addColorStop(0.72, '#0369a1'); grad.addColorStop(1, '#075985');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    for (let i = 0; i < 10; i++) g.fillText('👥', 36 + i * 72, 52 + (i % 2) * 28);
    // runway
    g.fillStyle = '#9a3412'; g.fillRect(0, GY, PIT_X, H - GY);
    g.fillStyle = '#f8fafc'; g.fillRect(0, GY, PIT_X, 4);
    g.fillRect(0, GY + 34, PIT_X, 3);
    // take-off board + foul line
    g.fillStyle = '#fef3c7'; g.fillRect(BOARD_X - 26, GY - 3, 56, 9);
    g.fillStyle = '#dc2626'; g.fillRect(BOARD_X + 30, GY - 5, 5, 13);
    // sand pit with distance markers
    g.fillStyle = '#fde68a'; g.fillRect(PIT_X, GY, W - PIT_X, H - GY);
    g.fillStyle = '#b45309'; g.font = 'bold 13px sans-serif';
    for (let m = 6; m <= 9; m++) {
      const x = PIT_X + (m - 5.9) * PX_PER_M;
      if (x < W - 8) { g.fillRect(x, GY, 2, H - GY); g.fillText(`${m}m`, x + 12, GY + 22); }
    }
    if (cur.bestJump > 0) {
      const x = PIT_X + (cur.bestJump - 5.9) * PX_PER_M;
      g.font = '22px serif'; g.fillText('🚩', x, GY + 4);
    }
    g.font = '50px serif';
    g.save(); g.translate(cur.x, GY + cur.y);
    if (cur.phase === 'flight') g.rotate(cur.stretch ? 0.45 : -0.15);
    g.fillText(cur.phase === 'flight' ? '🤸' : '🏃', 0, -2);
    g.restore();
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText('Speed', 16, H - 16);
    g.fillStyle = '#ffffff44'; g.fillRect(70, H - 28, 220, 14);
    g.fillStyle = cur.speed > 75 ? '#4ade80' : '#facc15'; g.fillRect(70, H - 28, 220 * cur.speed / 100, 14);
    g.fillStyle = '#fff';
    g.fillText(`Wind ${cur.wind >= 0 ? '+' : ''}${cur.wind.toFixed(1)} m/s`, 330, H - 16);
    if (cur.phase === 'board') { g.fillStyle = '#fde68a'; g.font = 'bold 18px sans-serif'; g.fillText('SPACE on the board!', 268, 116); }
    if (cur.phase === 'flight' && cur.stretch === 0) { g.fillStyle = '#fde68a'; g.font = 'bold 18px sans-serif'; g.fillText('SPACE to stretch!', 288, 116); }
  };
  useEffect(draw);

  return (
    <div data-testid="long-jump-board" data-phase={s.phase} data-jumps={s.jumps} data-best={s.bestJump.toFixed(2)} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['Your best', s.bestJump ? `${s.bestJump.toFixed(2)}m` : '—'], ['🤖 CPU best', `${s.cpuBest.toFixed(2)}m`], ['Jump', `${Math.min(s.jumps + (s.phase === 'over' ? 0 : 1), 6)}/6`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; if (cur.phase === 'paused') cur.phase = cur.prev; else { cur.prev = cur.phase; cur.phase = 'paused'; } sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" onPointerDown={() => { actionQ.current = true; }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(-1)}>◀ Run</button>
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(1)}>Run ▶</button>
        <button type="button" className="btn-primary" onPointerDown={() => { actionQ.current = true; }}>🎯 Take off / Stretch</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ for speed · Space on the board (red line = foul) · Space again to stretch. Six jumps.</p>
    </div>
  );
}
