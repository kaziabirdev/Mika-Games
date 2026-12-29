import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Ski jumping: time the takeoff at the lip, lean into the flight to ride the
// air, then telemark the landing. Distance + style points over 3 jumps,
// hills get bigger and wind trickier each round.
const W = 720, H = 460;
type Stage = 'inrun' | 'flight' | 'landed' | 'done';
interface State {
  stage: Stage; t: number; x: number; y: number; vx: number; vy: number;
  lean: number; leanVel: number; wind: number; jump: number; scores: number[];
  distance: number; style: number; message: string; takeoffQuality: number; wobble: number;
}
const hill = (jump: number) => ({ kPoint: 90 + jump * 15, lipX: 300, lipY: 168 });
function fresh(jump: number, scores: number[]): State {
  return {
    stage: 'inrun', t: 0, x: 60, y: 52, vx: 0, vy: 0, lean: 0.5, leanVel: 0,
    wind: (Math.random() * 2 - 1) * (1 + jump * 0.7), jump, scores,
    distance: 0, style: 0, message: 'Hold your nerve… press Space / tap right at the lip!', takeoffQuality: 0, wobble: 0,
  };
}
// inrun track curve: from top-left down to the lip
const trackY = (x: number) => {
  const t = Math.max(0, Math.min(1, (x - 40) / 260));
  return 46 + t * t * 122;
};
// landing slope
const slopeY = (x: number) => 168 + Math.max(0, x - 300) * 0.52 + Math.max(0, x - 620) * 0.4;

export default function SkiJump() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh(1, []));
  const keysRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ total: 0, jump: 1, msg: '', last: 0 });
  const { best, submit } = useHighScore('ski-jump');
  const start = () => { stateRef.current = fresh(1, []); setHud({ total: 0, jump: 1, msg: stateRef.current.message, last: 0 }); setPhase('playing'); };
  useKeys((e) => { keysRef.current.add(e.key.toLowerCase()); if (['arrowup', 'arrowdown', ' '].includes(e.key.toLowerCase())) e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);

  const action = () => {
    const s = stateRef.current;
    if (phase !== 'playing') return;
    if (s.stage === 'inrun') {
      // takeoff quality by distance to the lip (x=300)
      const err = Math.abs(s.x - 300);
      s.takeoffQuality = Math.max(0, 1 - err / 90);
      s.stage = 'flight'; s.t = 0;
      s.vx = 235 + s.takeoffQuality * 55;
      s.vy = -118 * s.takeoffQuality - 18;
      s.lean = 0.55;
      s.message = err < 14 ? '🚀 Perfect takeoff!' : s.x < 300 ? 'Early takeoff — you lose speed…' : 'Late off the lip!';
      sfx.score();
    } else if (s.stage === 'flight') {
      // landing preparation: telemark if timed near the slope
      const heightAbove = slopeY(s.x) - s.y;
      if (heightAbove < 64) {
        land(s, heightAbove > 18);
      } else {
        s.message = 'Too early to land — keep flying!';
      }
    } else if (s.stage === 'landed') {
      nextJump(s);
    }
  };
  const land = (s: State, telemark: boolean) => {
    const metres = Math.max(18, (s.x - 300) * 0.42 + 34);
    s.distance = Math.round(metres * 2) / 2;
    const leanPenalty = Math.abs(s.lean - 0.62) * 26 + s.wobble * 6;
    s.style = Math.max(6, Math.min(20, 13 + s.takeoffQuality * 5 + (telemark ? 2.5 : -2) - leanPenalty));
    const distPts = Math.max(0, 60 + (s.distance - hill(s.jump).kPoint) * 1.8);
    const total = Math.round((distPts + s.style * 3) * 10) / 10;
    s.scores = [...s.scores, total];
    s.stage = 'landed'; s.t = 0;
    s.y = slopeY(s.x) - 16;
    s.message = telemark ? `🎿 Telemark landing! ${s.distance}m · style ${s.style.toFixed(1)} · ${total} pts. Tap for next jump.`
      : `Two-foot landing. ${s.distance}m · style ${s.style.toFixed(1)} · ${total} pts. Tap for next jump.`;
    sfx.win();
    setHud({ total: Math.round(s.scores.reduce((a, b) => a + b, 0) * 10) / 10, jump: s.jump, msg: s.message, last: total });
  };
  const nextJump = (s: State) => {
    if (s.jump >= 3) {
      s.stage = 'done';
      const total = s.scores.reduce((a, b) => a + b, 0);
      submit(Math.round(total));
      s.message = `🏆 Final total ${total.toFixed(1)} pts (${s.scores.map((x) => x.toFixed(1)).join(' + ')})`;
      setPhase('over');
    } else {
      const keep = s.scores;
      Object.assign(s, fresh(s.jump + 1, keep));
      s.message = `Jump ${s.jump} — bigger hill (K-${hill(s.jump).kPoint}), wind ${s.wind > 0.3 ? 'helping ➡' : s.wind < -0.3 ? 'against you ⬅' : 'calm'}. Time the lip!`;
    }
    setHud({ total: Math.round(s.scores.reduce((a, b) => a + b, 0) * 10) / 10, jump: s.jump, msg: s.message, last: hud.last });
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.t += dt;
    const k = keysRef.current;
    if (s.stage === 'inrun') {
      s.vx += 300 * dt;
      s.x += s.vx * dt;
      s.y = trackY(s.x) - 16;
      if (s.x >= 316) { // rolled off without jumping
        s.takeoffQuality = 0.25; s.stage = 'flight'; s.t = 0;
        s.vx = 225; s.vy = 6; s.lean = 0.5;
        s.message = 'You rolled off the lip — no jump! Lean to salvage distance.';
      }
    } else if (s.stage === 'flight') {
      // lean control: ▲ lean forward (more lift, risky), ▼ sit back (stable, less lift)
      if (k.has('arrowup') || k.has('w')) s.leanVel += 2.6 * dt;
      if (k.has('arrowdown') || k.has('s')) s.leanVel -= 2.6 * dt;
      s.leanVel += (0.55 - s.lean) * 1.1 * dt; // air pushes you back to neutral
      s.leanVel *= Math.pow(0.35, dt);
      s.lean = Math.max(0.05, Math.min(1.05, s.lean + s.leanVel * dt));
      if (s.lean > 0.92 || s.lean < 0.16) s.wobble += dt; // unstable posture costs style
      const lift = Math.max(0, 1 - Math.abs(s.lean - 0.62) * 1.7);
      s.vy += (330 - lift * 265) * dt; // gravity minus lift
      s.vx += (s.wind * 14 - 6) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y >= slopeY(s.x) - 16) land(s, false); // crashed into slope without telemark
      if (s.x > W - 26) land(s, false);
    } else if (s.stage === 'landed') {
      s.x += Math.max(0, 130 - s.t * 90) * dt;
      s.y = slopeY(Math.min(s.x, W - 30)) - 16;
    }
    if (s.stage !== 'landed') setHud((h) => ({ ...h, msg: s.message, jump: s.jump }));
    draw();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(1, '#e0f2fe');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(656, 54, 28, 0, Math.PI * 2); ctx.fill();
    // distant peaks + pines
    ctx.fillStyle = '#bae6fd';
    for (const [px, ph] of [[90, 130], [250, 170], [470, 140], [640, 180]] as const) {
      ctx.beginPath(); ctx.moveTo(px - 90, 300); ctx.lineTo(px, 300 - ph); ctx.lineTo(px + 90, 300); ctx.fill();
      ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.moveTo(px - 22, 300 - ph + 42); ctx.lineTo(px, 300 - ph); ctx.lineTo(px + 22, 300 - ph + 42); ctx.fill();
      ctx.fillStyle = '#bae6fd';
    }
    // inrun tower + track
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(70, 60); ctx.lineTo(70, 300); ctx.moveTo(190, 118); ctx.lineTo(190, 330); ctx.moveTo(296, 176); ctx.lineTo(296, 360); ctx.stroke();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = 40; x <= 304; x += 8) { const y = trackY(x); if (x === 40) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 40; x <= 304; x += 8) { const y = trackY(x) - 6; if (x === 40) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    // landing slope with distance lines
    ctx.fillStyle = '#f1f5f9'; ctx.beginPath(); ctx.moveTo(296, 168);
    for (let x = 300; x <= W; x += 12) ctx.lineTo(x, slopeY(x));
    ctx.lineTo(W, H); ctx.lineTo(296, H); ctx.fill();
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    for (const m of [60, 80, 100, 120, 140]) {
      const x = 300 + (m - 34) / 0.42;
      if (x > W - 16) continue;
      const isK = m === hill(s.jump).kPoint || Math.abs(m - hill(s.jump).kPoint) < 10;
      ctx.strokeStyle = isK ? '#dc2626' : '#94a3b8'; ctx.lineWidth = isK ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(x, slopeY(x) - 4); ctx.lineTo(x + 14, slopeY(x) + 24); ctx.stroke();
      ctx.fillStyle = isK ? '#dc2626' : '#64748b';
      ctx.fillText(isK ? `K-${hill(s.jump).kPoint}` : `${m}`, x + 4, slopeY(x) + 40);
    }
    // crowd dots at the outrun
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = ['#ef4444', '#3b82f6', '#f59e0b', '#22c55e'][i % 4];
      ctx.beginPath(); ctx.arc(560 + (i % 13) * 12, 428 - Math.floor(i / 13) * 14 + Math.sin(s.t * 6 + i) * 2, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    // wind flag
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(330, 150); ctx.lineTo(330, 104); ctx.stroke();
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.moveTo(330, 104); ctx.lineTo(330 + s.wind * 22, 112); ctx.lineTo(330, 120); ctx.fill();
    // jumper
    ctx.save(); ctx.translate(s.x, s.y);
    const bodyAngle = s.stage === 'inrun' ? 0.72 : s.stage === 'flight' ? s.lean * 0.85 : 0.35;
    ctx.rotate(bodyAngle);
    ctx.strokeStyle = '#1e3a8a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-16, 14); ctx.lineTo(22, 14); ctx.stroke(); // skis
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-6, 12); ctx.lineTo(4, -6); ctx.stroke(); // legs
    ctx.beginPath(); ctx.moveTo(4, -6); ctx.lineTo(16, -22); ctx.stroke(); // torso leaning
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(10, -16); ctx.lineTo(s.stage === 'flight' ? -12 : 2, -2); ctx.stroke(); // arm
    ctx.fillStyle = '#fcd9b8'; ctx.beginPath(); ctx.arc(19, -26, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d4ed8'; ctx.beginPath(); ctx.arc(19, -28, 7.5, Math.PI, Math.PI * 2); ctx.fill();
    ctx.restore();
    // lean meter in flight
    if (s.stage === 'flight') {
      ctx.fillStyle = 'rgba(15,23,42,0.55)'; ctx.fillRect(W / 2 - 110, 16, 220, 34);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(W / 2 - 110 + 220 * 0.47, 22, 220 * 0.3, 10);
      ctx.fillStyle = '#fde047'; ctx.fillRect(W / 2 - 110 + 220 * s.lean - 3, 19, 6, 16);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText('LEAN — keep the marker in the green', W / 2, 46);
    }
  };
  useEffect(() => { draw(); }, []); // eslint-disable-line
  useKeys((e) => { if (e.key === ' ') { e.preventDefault(); action(); } }, [phase, hud]);

  return (
    <div data-testid="ski-jump-board" data-jump={hud.jump} data-total={hud.total} data-status={phase}>
      <Hud items={[['Total', hud.total], ['Best', best], ['Jump', `${hud.jump}/3`], ['Hill', `K-${hill(hud.jump).kPoint}`]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPhase(phase === 'playing' ? 'paused' : 'playing')} aria-label={phase === 'playing' ? 'Pause' : 'Resume'}>{phase === 'playing' ? <Pause size={15} /> : <Play size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-semibold dark:bg-violet-900/30" role="status">{phase === 'paused' ? 'Paused.' : hud.msg}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl shadow-lg"
          onPointerDown={() => action()} />
        {phase !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-2xl font-black">{phase === 'over' ? '🏆 Competition Over' : phase === 'paused' ? 'Paused' : '🎿 Ski Jump'}</p>
              <p className="mt-1 text-sm opacity-80">{phase === 'over' ? hud.msg : '3 jumps · time the takeoff, lean in flight, telemark the landing.'}</p>
              <button type="button" className="btn-primary mt-4" onClick={phase === 'paused' ? () => setPhase('playing') : start}>{phase === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] gap-2">
        <button type="button" aria-label="Lean back" className="btn-secondary flex-1 !py-3 touch-none select-none"
          onPointerDown={() => keysRef.current.add('arrowdown')} onPointerUp={() => keysRef.current.delete('arrowdown')} onPointerLeave={() => keysRef.current.delete('arrowdown')}>▼ Sit back</button>
        <button type="button" className="btn-primary flex-[2] !py-3" onClick={action}>🚀 Jump / Land</button>
        <button type="button" aria-label="Lean forward" className="btn-secondary flex-1 !py-3 touch-none select-none"
          onPointerDown={() => keysRef.current.add('arrowup')} onPointerUp={() => keysRef.current.delete('arrowup')} onPointerLeave={() => keysRef.current.delete('arrowup')}>▲ Lean in</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Space / tap: takeoff at the lip, then telemark near the slope · ▲▼ lean in flight</p>
    </div>
  );
}
