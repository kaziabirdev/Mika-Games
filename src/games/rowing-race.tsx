import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Rowing race: alternate ◀ ▶ (or tap left/right) in rhythm to stroke.
// A timing ring shows the perfect catch moment; mashing wastes stamina,
// clean rhythm builds speed. 500m against three CPU crews.
const W = 720, H = 440, DIST = 500;
interface Boat { dist: number; speed: number; name: string; color: string; pace: number; phase: number }
interface S {
  boats: Boat[]; stamina: number; lastSide: number; strokeT: number; combo: number; time: number;
  msg: string; finished: number; splashes: { x: number; y: number; t: number }[];
}
function fresh(level: number): S {
  return {
    boats: [
      { dist: 0, speed: 0, name: 'You', color: '#16a34a', pace: 0, phase: 0 },
      { dist: 0, speed: 0, name: 'Oxford', color: '#2563eb', pace: 5.55 + level * 0.14, phase: 0 },
      { dist: 0, speed: 0, name: 'Cambridge', color: '#06b6d4', pace: 5.7 + level * 0.14, phase: 2 },
      { dist: 0, speed: 0, name: 'Harvard', color: '#dc2626', pace: 5.42 + level * 0.14, phase: 4 },
    ],
    stamina: 100, lastSide: 0, strokeT: 0, combo: 0, time: 0, msg: 'Alternate ◀ ▶ in rhythm — stroke when the ring closes!', finished: 0, splashes: [],
  };
}

export default function RowingRace() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [level, setLevel] = useState(1);
  const [hud, setHud] = useState({ dist: 0, pos: 4, stamina: 100, time: 0, combo: 0 });
  const { best, submit } = useHighScore('rowing-race');
  const start = (lv = level) => { sRef.current = fresh(lv); setHud({ dist: 0, pos: 4, stamina: 100, time: 0, combo: 0 }); setPhase('playing'); };

  const stroke = (side: number) => {
    const s = sRef.current;
    if (phase !== 'playing') return;
    const you = s.boats[0];
    if (side === s.lastSide) {
      s.combo = 0; s.stamina = Math.max(0, s.stamina - 5);
      s.msg = '⚠️ Same side twice — alternate ◀ ▶!';
      sfx.hit();
      return;
    }
    s.lastSide = side;
    // ideal stroke interval ~0.85s; quality by timing error
    const err = Math.abs(s.strokeT - 0.85);
    const quality = Math.max(0.25, 1 - err * 1.5);
    const tired = s.stamina < 25 ? 0.55 : 1;
    you.speed += (2.1 * quality * tired);
    s.stamina = Math.max(0, s.stamina - (err < 0.16 ? 2.2 : 5.5));
    s.combo = err < 0.16 ? s.combo + 1 : 0;
    if (s.combo > 0 && s.combo % 6 === 0) { s.stamina = Math.min(100, s.stamina + 14); s.msg = `🔥 Rhythm ×${s.combo} — second wind!`; }
    else s.msg = err < 0.16 ? '✨ Perfect catch!' : err < 0.35 ? 'Good stroke.' : 'Ragged stroke — find the rhythm.';
    s.strokeT = 0;
    s.splashes.push({ x: 150, y: 92, t: 0 });
    sfx.click();
  };
  useKeys((e) => {
    if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') { stroke(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') { stroke(1); e.preventDefault(); }
  }, [phase]);

  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    s.time += dt; s.strokeT += dt;
    const you = s.boats[0];
    you.speed = Math.max(0, you.speed - you.speed * 0.32 * dt - 0.12 * dt);
    you.dist += you.speed * dt;
    s.stamina = Math.min(100, s.stamina + 3.2 * dt);
    for (let i = 1; i < 4; i++) {
      const b = s.boats[i];
      b.phase += dt;
      const target = b.pace + Math.sin(b.phase * 0.7) * 0.35 + (b.dist < you.dist - 25 ? 0.35 : 0);
      b.speed += (target - b.speed) * Math.min(1, dt * 0.8);
      b.dist += b.speed * dt;
    }
    for (const sp of s.splashes) sp.t += dt;
    s.splashes = s.splashes.filter((sp) => sp.t < 0.7);
    const pos = 1 + s.boats.slice(1).filter((b) => b.dist > you.dist).length;
    if (you.dist >= DIST || s.boats.some((b) => b.dist >= DIST)) {
      const finalPos = 1 + s.boats.slice(1).filter((b) => b.dist > you.dist).length;
      const score = Math.max(0, Math.round(1600 - s.time * 9 + (4 - finalPos) * 300));
      submit(score);
      s.msg = finalPos === 1 ? `🏆 You win in ${s.time.toFixed(1)}s! Score ${score}` : `Finished ${['', '1st', '2nd', '3rd', '4th'][finalPos]} in ${s.time.toFixed(1)}s. Score ${score}`;
      setPhase('over');
      if (finalPos === 1) sfx.win(); else sfx.over();
    }
    setHud({ dist: Math.min(DIST, Math.round(you.dist)), pos, stamina: Math.round(s.stamina), time: Math.round(s.time * 10) / 10, combo: s.combo });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = sRef.current;
    const cam = Math.max(0, s.boats[0].dist - 90);
    ctx.fillStyle = '#0369a1'; ctx.fillRect(0, 0, W, H);
    // water streaks
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const x = ((i * 137 - cam * 14) % (W + 120) + W + 120) % (W + 120) - 60;
      const y = 36 + ((i * 53) % (H - 80));
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 42, y); ctx.stroke();
    }
    // distance markers
    ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
    for (let d = 0; d <= DIST; d += 100) {
      const x = 120 + (d - cam) * 3.2;
      if (x < -40 || x > W + 40) continue;
      ctx.strokeStyle = d === DIST ? '#facc15' : 'rgba(255,255,255,0.5)';
      ctx.lineWidth = d === DIST ? 5 : 2;
      ctx.beginPath(); ctx.moveTo(x, 30); ctx.lineTo(x, H - 46); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(d === DIST ? '🏁 500m' : `${d}m`, x, 24);
    }
    s.boats.forEach((b, i) => {
      const y = 92 + i * 82;
      const x = 120 + (b.dist - cam) * 3.2;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([7, 7]);
      ctx.beginPath(); ctx.moveTo(0, y + 30); ctx.lineTo(W, y + 30); ctx.stroke(); ctx.setLineDash([]);
      // hull
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.moveTo(x - 62, y); ctx.lineTo(x + 72, y - 3); ctx.lineTo(x + 52, y + 11); ctx.lineTo(x - 44, y + 11); ctx.closePath(); ctx.fill();
      ctx.font = '25px serif'; ctx.textAlign = 'center';
      const bob = Math.sin(s.time * 5 + i * 2) * 2;
      ctx.fillText('🚣', x - 18, y - 4 + bob);
      ctx.fillText('🚣', x + 16, y - 4 - bob);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`${b.name} · ${Math.min(DIST, Math.round(b.dist))}m`, Math.max(8, x - 62), y - 24);
      // wake
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.moveTo(x - 62, y + 8); ctx.lineTo(x - 62 - b.speed * 13, y + 14); ctx.stroke();
    });
    for (const sp of s.splashes) { ctx.font = '20px serif'; ctx.fillText('💦', sp.x + (Math.random() - 0.5) * 30, sp.y + 12); }
    // rhythm ring
    const ringR = 44 - Math.min(1, s.strokeT / 0.85) * 30;
    ctx.strokeStyle = Math.abs(s.strokeT - 0.85) < 0.16 ? '#4ade80' : '#facc15';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(W - 72, 66, Math.max(12, ringR), 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W - 72, 66, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('STROKE', W - 72, 118);
    // stamina
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(90, H - 34, W - 180, 20);
    ctx.fillStyle = s.stamina < 25 ? '#ef4444' : '#22c55e';
    ctx.fillRect(94, H - 30, (W - 188) * (s.stamina / 100), 12);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.fillText(`STAMINA ${Math.round(s.stamina)}%`, W / 2, H - 20);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(80, 4, W - 160, 28);
    ctx.font = 'bold 14px sans-serif'; ctx.fillText(s.msg, W / 2, 23);
  };
  useEffect(() => { draw(); });
  return (
    <div data-testid="rowing-board" data-dist={hud.dist} data-pos={hud.pos} data-status={phase}>
      <Hud items={[['Distance', `${hud.dist}/500m`], ['Position', `${hud.pos}/4`], ['Time', `${hud.time}s`], ['Combo', hud.combo], ['Best', best]]}>
        {[1, 2, 3].map((lv) => <button key={lv} type="button" className={level === lv ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(lv); start(lv); }}>Regatta {lv}</button>)}
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={() => start()}><Play size={15} /> {phase === 'over' ? 'Race again' : 'Start race'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={() => start()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Rowing race game canvas" />
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn-primary flex-1 !py-4 text-lg" onPointerDown={() => stroke(-1)}>◀ Stroke</button>
        <button type="button" className="btn-primary flex-1 !py-4 text-lg" onPointerDown={() => stroke(1)}>Stroke ▶</button>
      </div>
      <p className="mt-2 text-xs opacity-60">Alternate ◀ ▶ (or A/D, or the big buttons) about every 0.85s — stroke as the yellow ring meets the circle. Clean rhythm saves stamina.</p>
    </div>
  );
}
