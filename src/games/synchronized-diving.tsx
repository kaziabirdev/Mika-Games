import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Synchronized Diving: springboard + platform rounds with your
// pair — somersaults, twists and entries in perfect unison on the
// timing needle. Green is clean, gold centre is perfect synchronisation.
const ELEMENTS = ['👯 Forward Somersault Pair', '🌀 Back Twist Pair', '🦵 Pike Pair', '👯 Reverse Somersault Pair', '🌀 Inward Twist Pair', '👣 Armstand Pair', '🦢 Swan Pair', '💦 Rip Entry Pair'];
interface S {
  phase: 'ready' | 'play' | 'paused' | 'between' | 'over'; program: number;
  element: number; needle: number; dir: number; speed: number;
  score: number; splashes: number; clean: number; msg: string; flash: string;
  rivals: number[];
}
const fresh = (): S => ({ phase: 'ready', program: 1, element: 0, needle: 0, dir: 1, speed: 0.85,
  score: 0, splashes: 0, clean: 0, flash: '', rivals: [0, 0, 0],
  msg: '👯 Springboard round: 8 synchronized dives with your partner. Press Space in the green — gold centre is perfect synchronisation!' });

export default function SynchronizedDiving() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('synchronized-diving'); const s = ref.current;

  const perform = () => {
    const cur = ref.current;
    if (cur.phase === 'ready') { cur.phase = 'play'; sync(); return; }
    if (cur.phase !== 'play') return;
    const dist = Math.abs(cur.needle - 0.5);
    const name = ELEMENTS[cur.element % ELEMENTS.length];
    let pts = 0;
    if (dist < 0.045) { pts = 14 + cur.program * 2; cur.clean++; cur.flash = '✨ PERFECT SYNCHRONISATION!'; sfx.win(); }
    else if (dist < 0.13) { pts = 10 + cur.program; cur.clean++; cur.flash = '✅ Clean!'; sfx.score(); }
    else if (dist < 0.24) { pts = 5; cur.flash = '〰️ Slightly out of sync'; sfx.click(); }
    else { pts = 1; cur.splashes++; cur.flash = '💥 FALL! −1 deduction'; sfx.hit(); }
    cur.score += pts;
    cur.element++;
    cur.needle = Math.random() * 0.3; cur.dir = 1;
    cur.speed = 0.85 + cur.element * 0.07 + (cur.program - 1) * 0.35;
    if (cur.element >= 8) {
      if (cur.program === 1) {
        cur.phase = 'between';
        cur.rivals = cur.rivals.map(() => 62 + Math.round(Math.random() * 26));
        cur.msg = `🎵 Springboard round done: ${cur.score} pts (${cur.clean} clean, ${cur.splashes} splashes). Rivals scored ${cur.rivals.join(', ')}. Platform round next — faster needle!`;
      } else {
        cur.phase = 'over';
        cur.rivals = cur.rivals.map((r) => r + 78 + Math.round(Math.random() * 34));
        const place = 1 + cur.rivals.filter((r) => r > cur.score).length;
        const medal = place === 1 ? '🥇 GOLD!' : place === 2 ? '🥈 Silver!' : place === 3 ? '🥉 Bronze!' : '4th place';
        submit(cur.score); if (place === 1) sfx.win(); else sfx.over();
        cur.msg = `🏆 Final: you ${cur.score} vs rival pairs ${cur.rivals.join(', ')} — ${medal} (${cur.clean} clean dives, ${cur.splashes} splashes)`;
      }
    } else {
      cur.msg = `${cur.flash} ${name} +${pts}. Next: ${ELEMENTS[cur.element % ELEMENTS.length]}`;
    }
    submit(cur.score); sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.needle += cur.dir * cur.speed * dt;
    if (cur.needle > 1) { cur.needle = 1; cur.dir = -1; }
    if (cur.needle < 0) { cur.needle = 0; cur.dir = 1; }
    draw();
  });
  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current; const W = 720, H = 340;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0ea5e9'); grad.addColorStop(0.55, '#e0f2fe'); grad.addColorStop(1, '#f0f9ff');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.ellipse(W / 2, 215, 330, 92, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(W / 2, 215, 330, 92, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(W / 2, 215, 210, 54, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.font = '30px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 9; i++) ctx.fillText(['👏', '📸', '🎌', '👏'][i % 4], 60 + i * 76, 44);
    const ang = cur.element * 1.1 + cur.needle * 2.4;
    const sx = W / 2 + Math.cos(ang) * 230, sy = 215 + Math.sin(ang) * 62;
    ctx.font = '64px system-ui';
    ctx.fillText(cur.flash.includes('FALL') ? '🤕' : '🤸‍♀️🤸‍♀️', sx, sy);
    ctx.font = 'bold 24px system-ui'; ctx.fillStyle = '#075985';
    ctx.fillText(cur.phase === 'play' ? ELEMENTS[cur.element % ELEMENTS.length] : cur.phase === 'between' ? '🎵 Platform round awaits' : '👯 Synchronized Diving', W / 2, 96);
    // timing bar
    const bx = 110, bw = W - 220, by = H - 44;
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(bx, by, bw, 22);
    ctx.fillStyle = '#fbbf24'; ctx.fillRect(bx + bw * 0.26, by, bw * 0.48, 22);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(bx + bw * 0.37, by, bw * 0.26, 22);
    ctx.fillStyle = '#f59e0b'; ctx.fillRect(bx + bw * 0.455, by, bw * 0.09, 22);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(bx + bw * cur.needle - 3, by - 6, 6, 34);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, 22);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      const cur = ref.current;
      if (cur.phase === 'between') { cur.program = 2; cur.element = 0; cur.needle = 0; cur.speed = 1.2; cur.phase = 'play'; cur.msg = '🎵 Platform round! 8 elements, faster needle, bigger points!'; sync(); }
      else if (cur.phase === 'over') { ref.current = fresh(); sync(); }
      else perform();
    }
  }, []); // eslint-disable-line

  return (
    <div data-testid="sync-diving-board" data-phase={s.phase} data-score={s.score} data-element={s.element}
      data-program={s.program} data-splashes={s.splashes} data-clean={s.clean}>
      <Hud items={[['Round', s.program === 1 ? 'Springboard' : 'Platform'], ['Element', `${Math.min(8, s.element + (s.phase === 'play' ? 1 : 0))}/8`], ['Score', s.score], ['Clean', s.clean], ['Splashes', s.splashes], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={720} height={340} aria-label="Synchronized diving pool" className="w-full rounded-2xl shadow-lg"
        onPointerDown={perform} />
      <div className="mt-3 flex justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={perform}>👯 Start springboard round</button>}
        {s.phase === 'play' && <button type="button" className="btn-primary !px-10 !py-3 text-lg" onPointerDown={perform}>✨ Dive together!</button>}
        {s.phase === 'between' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; cur.program = 2; cur.element = 0; cur.needle = 0; cur.speed = 1.2; cur.phase = 'play'; cur.msg = '🎵 Platform round! 8 elements, faster needle, bigger points!'; sync(); }}>🎵 Start platform round</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Dive again ▶</button>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Space / tap in the green · gold centre = perfect entry · outside = fall · springboard + platform round vs three pairs</p>
    </div>
  );
}
