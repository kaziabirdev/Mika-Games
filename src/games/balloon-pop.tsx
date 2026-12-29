import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Balloon Pop: 60 seconds, balloons rise faster over time. Golden = +50,
// bomb balloon = -30 and breaks combo, missed balloon breaks combo.
const W = 640, H = 520;
const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#8b5cf6', '#ec4899'];
interface Balloon { x: number; y: number; r: number; vy: number; sway: number; phase: number; color: string; kind: 'normal' | 'golden' | 'bomb' }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }

export default function BalloonPop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ balloons: [] as Balloon[], parts: [] as Particle[], t: 0, spawn: 0, score: 0, combo: 0, popped: 0 });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [time, setTime] = useState(60);
  const { best, submit } = useHighScore('balloon-pop');
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    st.current = { balloons: [], parts: [], t: 0, spawn: 0, score: 0, combo: 0, popped: 0 };
    setScore(0); setCombo(0); setTime(60);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(0.7, '#e0f2fe'); sky.addColorStop(1, '#fef9c3');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 173 + s.t * 12) % (W + 160)) - 80, cy = 40 + (i % 3) * 46;
      ctx.beginPath(); ctx.ellipse(cx, cy, 42, 17, 0, 0, 7); ctx.ellipse(cx + 30, cy + 5, 30, 13, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#86efac'; ctx.fillRect(0, H - 26, W, 26);
    ctx.fillStyle = '#4ade80';
    for (let x = 0; x < W; x += 26) { ctx.beginPath(); ctx.arc(x + 13, H - 26, 13, Math.PI, 0); ctx.fill(); }
    for (const b of s.balloons) {
      const x = b.x + Math.sin(s.t * 2 + b.phase) * b.sway;
      ctx.strokeStyle = 'rgba(60,60,60,.55)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x, b.y + b.r * 1.18);
      ctx.quadraticCurveTo(x + Math.sin(s.t * 3 + b.phase) * 6, b.y + b.r * 1.18 + 16, x, b.y + b.r * 1.18 + 30); ctx.stroke();
      const grad = ctx.createRadialGradient(x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.15, x, b.y, b.r * 1.25);
      grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.25, b.color); grad.addColorStop(1, b.color);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(x, b.y, b.r * 0.88, b.r * 1.08, 0, 0, 7); ctx.fill();
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.moveTo(x - 5, b.y + b.r * 1.1); ctx.lineTo(x + 5, b.y + b.r * 1.1); ctx.lineTo(x, b.y + b.r * 1.24); ctx.fill();
      ctx.font = `${Math.round(b.r * 0.85)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (b.kind === 'bomb') ctx.fillText('💣', x, b.y);
      else if (b.kind === 'golden') ctx.fillText('⭐', x, b.y);
    }
    for (const p of s.parts) {
      ctx.globalAlpha = Math.max(0, p.life * 2);
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, []);

  useEffect(() => { draw(); }, [draw]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt;
    const left = Math.max(0, 60 - s.t);
    setTime(Math.ceil(left));
    if (left <= 0) { setStatus('over'); submit(s.score); sfx.over(); draw(); return; }
    s.spawn -= dt;
    const interval = Math.max(0.34, 0.85 - s.t * 0.009);
    if (s.spawn <= 0) {
      s.spawn = interval;
      const roll = Math.random();
      const kind = roll < 0.1 ? 'bomb' : roll < 0.18 ? 'golden' : 'normal';
      s.balloons.push({
        x: 50 + Math.random() * (W - 100), y: H + 46, r: 30 + Math.random() * 14,
        vy: 78 + Math.random() * 55 + s.t * 1.7, sway: 6 + Math.random() * 14,
        phase: Math.random() * 7, kind,
        color: kind === 'golden' ? '#f59e0b' : kind === 'bomb' ? '#334155' : COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    }
    for (const b of s.balloons) b.y -= b.vy * dt;
    const escaped = s.balloons.filter((b) => b.y < -60);
    if (escaped.some((b) => b.kind !== 'bomb') && s.combo > 0) { s.combo = 0; setCombo(0); }
    s.balloons = s.balloons.filter((b) => b.y >= -60);
    for (const p of s.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
    s.parts = s.parts.filter((p) => p.life > 0);
    draw();
  });

  const pop = (clientX: number, clientY: number) => {
    if (statusRef.current !== 'playing') return;
    const cv = canvasRef.current; if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const x = (clientX - rect.left) * (W / rect.width), y = (clientY - rect.top) * (H / rect.height);
    const s = st.current;
    for (let i = s.balloons.length - 1; i >= 0; i--) {
      const b = s.balloons[i];
      const bx = b.x + Math.sin(s.t * 2 + b.phase) * b.sway;
      if (((x - bx) / (b.r * 0.95)) ** 2 + ((y - b.y) / (b.r * 1.15)) ** 2 <= 1) {
        s.balloons.splice(i, 1);
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 170;
          s.parts.push({ x: bx, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.55, color: b.color });
        }
        if (b.kind === 'bomb') {
          s.score = Math.max(0, s.score - 30); s.combo = 0; beep(110, 0.25, 'sawtooth', 0.07);
        } else {
          s.combo++; s.popped++;
          s.score += (b.kind === 'golden' ? 50 : 10) + Math.min(20, Math.floor(s.combo / 5) * 5);
          beep(b.kind === 'golden' ? 1320 : 700 + Math.min(500, s.combo * 24), 0.07, 'triangle', 0.06);
        }
        setScore(s.score); setCombo(s.combo);
        draw();
        return;
      }
    }
  };

  const start = () => { if (status === 'over' || status === 'ready') reset(); setStatus('playing'); sfx.click(); };
  useKeys((e) => {
    if (e.code === 'Space') { e.preventDefault(); if (statusRef.current === 'playing') setStatus('paused'); else start(); }
  }, [status]);

  return (
    <div>
      <Hud items={[['Score', score], ['Best', best], ['Combo', combo ? `🔥${combo}` : 0], ['Time', `${time}s`]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[640px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="balloon-board"
          className="w-full cursor-crosshair touch-none rounded-2xl shadow"
          onPointerDown={(e) => pop(e.clientX, e.clientY)} aria-label="Balloon Pop game board" />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'over' ? `Score ${score}` : status === 'paused' ? 'Paused' : 'Pop the balloons!'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, score)} · ⭐ +50 · 💣 −30` : '60 seconds · ⭐ golden +50 · avoid 💣 bombs'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
