import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Triple Jump: alternate-tap run-up, then hop, step and jump — press Space
// on the board and at each landing to keep your rhythm, stretch at the end.
// Six attempts against the CPU's best; over the red line is a foul.
const W = 720, H = 430, GY = 356, BOARD_X = 300, PIT_X = 560;
type Phase = 'ready' | 'run' | 'board' | 'hop' | 'step' | 'jump' | 'judged' | 'paused' | 'over';
interface S {
  phase: Phase; prev: Phase; speed: number; tapSide: number; x: number; y: number; vx: number; vy: number;
  attempts: number; bestJump: number; cpuBest: number; msg: string; t: number; foul: boolean;
  quality: number[]; stretch: number; wind: number; landMarks: number[];
}
const fresh = (): S => ({
  phase: 'run', prev: 'run', speed: 0, tapSide: 0, x: 36, y: 0, vx: 0, vy: 0,
  attempts: 0, bestJump: 0, cpuBest: 16.1 + Math.random() * 1.1,
  msg: '🦘 Triple Jump — alternate ◀ ▶ fast, then Space: hop… step… jump!',
  t: 0, foul: false, quality: [], stretch: 0, wind: Math.round((Math.random() * 3 - 1.2) * 10) / 10, landMarks: [],
});

export default function TripleJump() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const actionQ = useRef(false);
  const actionAt = useRef(0);
  const press = () => { actionQ.current = true; actionAt.current = performance.now(); };
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('triple-jump');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const score = Math.round(s.bestJump * 50) + (s.phase === 'over' && s.bestJump > s.cpuBest ? 300 : 0);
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
      if (e.key === ' ') press();
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') tapSide(-1);
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') tapSide(1);
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);
  const judge = (cur: S) => {
    cur.attempts++;
    const q = cur.quality.length ? cur.quality.reduce((a, b) => a + b, 0) / cur.quality.length : 0.4;
    const distance = Math.round((9.4 + cur.speed * 0.052 + q * 2.1 + cur.stretch * 0.35 + cur.wind * 0.06) * 100) / 100;
    if (cur.foul) {
      cur.msg = `🚩 FOUL — toe over the board! Attempt ${cur.attempts}/6 wasted.`;
      sfx.hit();
    } else {
      cur.bestJump = Math.max(cur.bestJump, distance);
      cur.msg = `📏 ${distance.toFixed(2)}m! ${distance > 17 ? 'World-class! 🌟' : distance > 16 ? 'Great series!' : 'Keep the rhythm through hop-step-jump.'} (${cur.attempts}/6)`;
      sfx.score();
    }
    if (cur.attempts >= 6) {
      cur.phase = 'over';
      const won = cur.bestJump > cur.cpuBest;
      cur.msg = `🏁 Final: your best ${cur.bestJump ? cur.bestJump.toFixed(2) + 'm' : 'no legal jump'} vs CPU ${cur.cpuBest.toFixed(2)}m — ${won ? '🏆 You win!' : 'CPU wins.'}`;
      submit(Math.round(cur.bestJump * 50) + (won ? 300 : 0));
      (won ? sfx.win : sfx.over)();
      sync(); return;
    }
    cur.phase = 'judged';
    sync();
    setTimeout(() => {
      const c = sRef.current;
      if (c.phase !== 'judged') return;
      c.phase = 'run'; c.speed = 0; c.x = 36; c.y = 0; c.vx = 0; c.vy = 0; c.t = 0;
      c.foul = false; c.quality = []; c.stretch = 0; c.landMarks = [];
      c.wind = Math.round((Math.random() * 3 - 1.2) * 10) / 10;
      c.msg = `Attempt ${c.attempts + 1}/6 — wind ${c.wind >= 0 ? '+' : ''}${c.wind.toFixed(1)} m/s. Run!`;
      sync();
    }, 1800);
  };
  const launch = (cur: S, next: Phase, power: number) => {
    cur.phase = next; cur.t = 0;
    cur.vx = 150 + cur.speed * 1.15;
    cur.vy = -(215 + cur.speed * 1.25) * power;
  };
  useRaf(['run', 'board', 'hop', 'step', 'jump'].includes(s.phase), (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    if (cur.phase === 'run') {
      cur.speed = Math.max(0, cur.speed - dt * 9);
      cur.x += (55 + cur.speed * 3.1) * dt;
      if (cur.x >= BOARD_X - 76) { cur.phase = 'board'; cur.t = 0; cur.msg = '🎯 HOP! Space on the board — past the red line is a foul!'; }
    } else if (cur.phase === 'board') {
      cur.x += (150 + cur.speed * 1.6) * dt;
      if (actionQ.current) {
        const over = cur.x - BOARD_X;
        cur.foul = over > 46;
        const q = Math.max(0.35, 1 - Math.abs(over + 4) / 58);
        cur.quality.push(q);
        cur.msg = cur.foul ? '🚩 Over the line…' : q > 0.85 ? '🌟 Perfect hop! Space at landing for the STEP!' : 'Hop! Space at landing for the step!';
        launch(cur, 'hop', 0.62 + q * 0.3);
        sfx.click();
      } else if (cur.x > BOARD_X + 62) {
        cur.foul = true; cur.quality.push(0.35);
        cur.msg = '🚩 Ran through the board — foul!';
        launch(cur, 'hop', 0.7);
      }
    } else if (cur.phase === 'hop' || cur.phase === 'step' || cur.phase === 'jump') {
      // stretch timing on final jump
      if (cur.phase === 'jump' && actionQ.current && cur.stretch === 0 && cur.vy > 60) {
        cur.stretch = Math.max(0.2, 1 - Math.abs(cur.y) / 150);
        cur.msg = cur.stretch > 0.75 ? '🌟 Perfect stretch!' : 'Stretch!';
        sfx.score();
      }
      cur.vy += 640 * dt;
      cur.x += (cur.vx + cur.wind * 6) * dt;
      cur.y += cur.vy * dt;
      if (cur.y >= 0 && cur.t > 0.4) {
        cur.y = 0;
        cur.landMarks.push(cur.x);
        if (cur.phase === 'jump') {
          judge(cur);
        } else {
          // landing quality: did they press Space right at touchdown?
          const pressed = actionQ.current || performance.now() - actionAt.current < 320;
          const q = pressed ? 0.95 : 0.45;
          cur.quality.push(q);
          if (cur.phase === 'hop') {
            cur.msg = pressed ? '🌟 Crisp step! Space at landing for the JUMP!' : 'Step… press Space right at each landing!';
            launch(cur, 'step', 0.6 + q * 0.32);
          } else {
            cur.msg = pressed ? '🌟 Huge jump! Space again to stretch!' : 'Jump! Space to stretch before the pit!';
            launch(cur, 'jump', 0.78 + q * 0.34);
          }
          sfx.click();
        }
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
    grad.addColorStop(0, '#581c87'); grad.addColorStop(0.72, '#7e22ce'); grad.addColorStop(1, '#6b21a8');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    for (let i = 0; i < 10; i++) g.fillText('👥', 36 + i * 72, 52 + (i % 2) * 28);
    g.fillStyle = '#9a3412'; g.fillRect(0, GY, PIT_X, H - GY);
    g.fillStyle = '#f8fafc'; g.fillRect(0, GY, PIT_X, 4); g.fillRect(0, GY + 34, PIT_X, 3);
    g.fillStyle = '#fef3c7'; g.fillRect(BOARD_X - 26, GY - 3, 56, 9);
    g.fillStyle = '#dc2626'; g.fillRect(BOARD_X + 30, GY - 5, 5, 13);
    g.fillStyle = '#fde68a'; g.fillRect(PIT_X, GY, W - PIT_X, H - GY);
    g.fillStyle = '#b45309'; g.font = 'bold 13px sans-serif';
    for (let m = 15; m <= 18; m++) {
      const x = PIT_X + (m - 14.6) * 34;
      if (x < W - 8) { g.fillRect(x, GY, 2, H - GY); g.fillText(`${m}m`, x + 14, GY + 22); }
    }
    if (cur.bestJump > 0) { g.font = '22px serif'; g.fillText('🚩', PIT_X + (cur.bestJump - 14.6) * 34, GY + 4); }
    // hop/step landing marks
    g.font = 'bold 12px sans-serif'; g.fillStyle = '#fff';
    cur.landMarks.forEach((x, i) => { g.fillText(['HOP', 'STEP', 'JUMP'][i] ?? '', x, GY - 10); g.fillRect(x - 1, GY - 6, 3, 8); });
    g.font = '50px serif';
    g.save(); g.translate(cur.x, GY + cur.y);
    if (cur.phase === 'jump') g.rotate(cur.stretch ? 0.45 : -0.12);
    g.fillText(['hop', 'step', 'jump'].includes(cur.phase) ? '🦘' : '🏃', 0, -2);
    g.restore();
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText('Speed', 16, H - 16);
    g.fillStyle = '#ffffff44'; g.fillRect(70, H - 28, 220, 14);
    g.fillStyle = cur.speed > 75 ? '#4ade80' : '#facc15'; g.fillRect(70, H - 28, 220 * cur.speed / 100, 14);
    g.fillStyle = '#fff';
    g.fillText(`Wind ${cur.wind >= 0 ? '+' : ''}${cur.wind.toFixed(1)} m/s`, 330, H - 16);
    const cue = cur.phase === 'board' ? 'SPACE — HOP!' : cur.phase === 'hop' ? 'SPACE at landing — STEP!' : cur.phase === 'step' ? 'SPACE at landing — JUMP!' : cur.phase === 'jump' && !cur.stretch ? 'SPACE to stretch!' : '';
    if (cue) { g.fillStyle = '#fde68a'; g.font = 'bold 19px sans-serif'; g.fillText(cue, 240, 116); }
  };
  useEffect(draw);
  return (
    <div data-testid="triple-jump-board" data-phase={s.phase} data-attempts={s.attempts} data-best={s.bestJump.toFixed(2)} data-score={score}>
      <Hud items={[['Score', score], ['Best', best], ['Your best', s.bestJump ? `${s.bestJump.toFixed(2)}m` : '—'], ['🤖 CPU best', `${s.cpuBest.toFixed(2)}m`], ['Attempt', `${Math.min(s.attempts + (s.phase === 'over' ? 0 : 1), 6)}/6`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; if (cur.phase === 'paused') cur.phase = cur.prev; else { cur.prev = cur.phase; cur.phase = 'paused'; } sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-purple-50 px-4 py-2 text-sm font-medium dark:bg-purple-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" onPointerDown={press} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(-1)}>◀ Run</button>
        <button type="button" className="btn-secondary" onPointerDown={() => tapSide(1)}>Run ▶</button>
        <button type="button" className="btn-primary" onPointerDown={press}>🦘 Hop / Step / Jump</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ for speed · Space on the board, at the hop landing, at the step landing, then to stretch. Six attempts.</p>
    </div>
  );
}
