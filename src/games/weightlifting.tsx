import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Weightlifting: snatch then clean & jerk, 3 attempts each, weights rise.
// Each lift is three timing stops — pull, catch, stand — stop the needle in
// the green. Total of your best snatch + best clean & jerk vs CPU lifters.
const W = 720, H = 440;
type LiftKind = 'snatch' | 'clean';
interface S {
  kind: LiftKind; attempt: number; weight: number; bestSnatch: number; bestClean: number;
  stage: number; needle: number; dir: number; speed: number; quality: number[]; keys: Set<string>;
  msg: string; result: string; cpuTotal: number; liftT: number;
}
const STAGES = ['1️⃣ Pull', '2️⃣ Catch', '3️⃣ Stand'];
function fresh(): S {
  return { kind: 'snatch', attempt: 1, weight: 90, bestSnatch: 0, bestClean: 0, stage: 0, needle: 0, dir: 1,
    speed: 0.85, quality: [], keys: new Set(), msg: 'Snatch 90kg — stop the needle in the green three times!', result: '',
    cpuTotal: 225 + Math.floor(Math.random() * 25), liftT: 0 };
}
export default function Weightlifting() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over' | 'between'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ kind: 'snatch', attempt: 1, weight: 90, total: 0, cpu: 0, stage: 0 });
  const { best, submit } = useHighScore('weightlifting');
  const start = () => { sRef.current = fresh(); setPhase('playing'); };
  const syncHud = () => {
    const s = sRef.current;
    setHud({ kind: s.kind, attempt: s.attempt, weight: s.weight, total: s.bestSnatch + s.bestClean, cpu: s.cpuTotal, stage: s.stage });
  };
  const stopNeedle = () => {
    const s = sRef.current;
    if (phaseRef.current !== 'playing') return;
    const q = 1 - Math.min(1, Math.abs(s.needle - 0.5) * 2); // 1 = perfect centre
    s.quality.push(q);
    sfx[q > 0.72 ? 'score' : q > 0.42 ? 'click' : 'hit']();
    if (s.stage < 2) {
      s.stage++; s.needle = 0; s.dir = 1;
      s.speed = 0.85 + s.stage * 0.38 + (s.weight - 90) / 160;
      s.msg = `${STAGES[s.stage - 1]} ${q > 0.72 ? 'perfect! 🟢' : q > 0.42 ? 'okay 🟡' : 'shaky 🔴'} — now ${STAGES[s.stage]}!`;
      syncHud(); draw(); return;
    }
    const avg = s.quality.reduce((a, b) => a + b, 0) / 3;
    const need = 0.4 + (s.weight - 90) / 320;
    const made = avg >= need && s.quality.every((x) => x > 0.16);
    s.result = made ? '✅ GOOD LIFT!' : '❌ NO LIFT';
    if (made) {
      if (s.kind === 'snatch') s.bestSnatch = Math.max(s.bestSnatch, s.weight);
      else s.bestClean = Math.max(s.bestClean, s.weight);
      sfx.win();
    } else sfx.over();
    s.msg = `${s.result} ${s.kind === 'snatch' ? 'Snatch' : 'Clean & Jerk'} ${s.weight}kg ${made ? 'made' : 'missed'} (quality ${Math.round(avg * 100)}%, needed ${Math.round(need * 100)}%).`;
    setPhase('between'); syncHud(); draw();
  };
  const nextAttempt = () => {
    const s = sRef.current;
    const made = s.result.startsWith('✅');
    if (s.attempt < 3) {
      s.attempt++; s.weight += made ? 7 : 2;
    } else if (s.kind === 'snatch') {
      s.kind = 'clean'; s.attempt = 1; s.weight = (s.bestSnatch || 88) + 24;
      s.msg = `Snatch done (best ${s.bestSnatch}kg). Clean & Jerk starts at ${s.weight}kg!`;
    } else {
      const total = s.bestSnatch + s.bestClean;
      submit(total);
      setPhase('over'); syncHud(); draw(); return;
    }
    s.stage = 0; s.quality = []; s.needle = 0; s.dir = 1; s.speed = 0.85 + (s.weight - 90) / 160; s.result = '';
    if (s.attempt > 1 || s.kind === 'clean') s.msg = `${s.kind === 'snatch' ? 'Snatch' : 'Clean & Jerk'} attempt ${s.attempt}: ${s.weight}kg on the bar!`;
    setPhase('playing'); syncHud();
  };
  useKeys((e) => {
    if (e.key === ' ') {
      e.preventDefault();
      if (phaseRef.current === 'ready') start();
      else if (phaseRef.current === 'playing') stopNeedle();
      else if (phaseRef.current === 'between') nextAttempt();
    }
  });
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    s.liftT += dt;
    s.needle += s.dir * s.speed * dt;
    if (s.needle > 1) { s.needle = 1; s.dir = -1; }
    if (s.needle < 0) { s.needle = 0; s.dir = 1; }
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#1e293b'); grad.addColorStop(1, '#0f172a');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    g.fillText('🏟️', 70, 60); g.fillText('📸', 650, 60);
    g.fillStyle = '#f8fafc'; g.font = 'bold 24px sans-serif';
    g.fillText(`${s.kind === 'snatch' ? 'SNATCH' : 'CLEAN & JERK'} — ${s.weight} kg`, W / 2, 52);
    g.font = 'bold 15px sans-serif'; g.fillStyle = '#94a3b8';
    g.fillText(`Attempt ${s.attempt}/3 · Best snatch ${s.bestSnatch} · Best C&J ${s.bestClean} · CPU total ${s.cpuTotal}`, W / 2, 78);
    // platform
    g.fillStyle = '#b45309'; g.fillRect(190, 356, 340, 22);
    g.fillStyle = '#92400e'; g.fillRect(190, 378, 340, 10);
    // lifter pose by stage/quality
    const lift = phase === 'between' ? (s.result.startsWith('✅') ? 1 : 0.25) : s.stage / 3 + (s.quality.length ? 0.18 : 0);
    const barY = 340 - lift * 190;
    const plates = Math.max(2, Math.round((s.weight - 60) / 18));
    g.strokeStyle = '#cbd5e1'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(238, barY); g.lineTo(482, barY); g.stroke();
    for (let i = 0; i < plates; i++) {
      g.fillStyle = ['#dc2626', '#2563eb', '#eab308', '#16a34a'][i % 4];
      g.beginPath(); g.arc(252 + i * 13, barY, 34 - i * 2, 0, 7); g.fill();
      g.beginPath(); g.arc(468 - i * 13, barY, 34 - i * 2, 0, 7); g.fill();
    }
    g.font = '72px serif';
    g.fillText(lift > 0.8 ? '🏋️' : lift > 0.35 ? '🧎' : '🏋️', W / 2, 356);
    if (phase === 'between') {
      g.font = 'bold 34px sans-serif';
      g.fillStyle = s.result.startsWith('✅') ? '#4ade80' : '#f87171';
      g.fillText(s.result, W / 2, 150);
    }
    // timing meter
    const mx = 130, mw = 460, my = 404;
    g.fillStyle = '#334155'; g.fillRect(mx, my, mw, 20);
    g.fillStyle = '#eab308'; g.fillRect(mx + mw * 0.32, my, mw * 0.36, 20);
    g.fillStyle = '#22c55e'; g.fillRect(mx + mw * 0.42, my, mw * 0.16, 20);
    g.fillStyle = '#fff'; g.fillRect(mx + s.needle * mw - 3, my - 5, 6, 30);
    g.font = 'bold 14px sans-serif'; g.fillStyle = '#e2e8f0';
    g.fillText(STAGES[s.stage] ?? '', W / 2, my - 12);
    s.quality.forEach((q, i) => {
      g.font = '18px serif';
      g.fillText(q > 0.72 ? '🟢' : q > 0.42 ? '🟡' : '🔴', W / 2 - 40 + i * 40, 116);
    });
  };
  return (
    <div data-testid="weightlifting-board" data-total={hud.total} data-weight={hud.weight} data-kind={hud.kind} data-attempt={hud.attempt}>
      <Hud items={[['Lift', hud.kind === 'snatch' ? 'Snatch' : 'Clean & Jerk'], ['Attempt', `${hud.attempt}/3`], ['Bar', `${hud.weight}kg`], ['Your total', `${hud.total}kg`], ['CPU', `${hud.cpu}kg`], ['Best', best]]}>
        {phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start lifting</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        {phase === 'between' && <button type="button" className="btn-primary" onClick={nextAttempt}>Next attempt ▶</button>}
        {phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Lift again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-slate-100 px-4 py-2 text-sm font-medium dark:bg-slate-800" aria-live="polite">
        {phase === 'over' ? `🏁 Total ${hud.total}kg vs CPU ${hud.cpu}kg — ${hud.total > hud.cpu ? '🏆 GOLD MEDAL!' : hud.total === hud.cpu ? 'Tied total!' : 'Silver today. Add kilos and retry!'}` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Weightlifting game canvas" />
      <button type="button" className="btn-primary mt-3 w-full !py-4 text-lg" onPointerDown={() => { if (phase === 'playing') stopNeedle(); else if (phase === 'between') nextAttempt(); else if (phase === 'ready') start(); }}>
        🏋️ {phase === 'between' ? 'Next attempt' : `STOP — ${STAGES[hud.stage] ?? 'Pull'}`}
      </button>
      <p className="mt-2 text-center text-xs opacity-60">Space / tap to stop the needle in the green — pull, catch, stand. Heavier bar = faster needle, higher quality needed.</p>
    </div>
  );
}
