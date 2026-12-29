import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const W = 480, H = 560, GROUND = 56, BIRD_X = 110, R = 17;
interface Pipe { x: number; gapY: number; passed: boolean; }

export default function Flappy() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ y: H / 2, vy: 0, pipes: [] as Pipe[], t: 0, clouds: [{ x: 60, y: 70 }, { x: 300, y: 120 }, { x: 430, y: 50 }] });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const { best, submit } = useHighScore('flappy');
  const statusRef = useRef(status); statusRef.current = status;
  const scoreRef = useRef(0);

  const reset = useCallback(() => {
    st.current = { y: H / 2, vy: 0, pipes: [{ x: W + 80, gapY: 240, passed: false }], t: 0, clouds: st.current.clouds };
    scoreRef.current = 0; setScore(0);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#38bdf8'); sky.addColorStop(0.75, '#bae6fd'); sky.addColorStop(1, '#fef9c3');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (const c of s.clouds) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 34, 16, 0, 0, 7); ctx.ellipse(c.x + 24, c.y + 4, 26, 13, 0, 0, 7); ctx.ellipse(c.x - 26, c.y + 5, 24, 12, 0, 0, 7);
      ctx.fill();
    }
    const gap = 152;
    for (const p of s.pipes) {
      ctx.fillStyle = '#16a34a';
      ctx.fillRect(p.x, 0, 72, p.gapY - gap / 2);
      ctx.fillRect(p.x, p.gapY + gap / 2, 72, H - GROUND - (p.gapY + gap / 2));
      ctx.fillStyle = '#15803d';
      ctx.fillRect(p.x - 4, p.gapY - gap / 2 - 26, 80, 26);
      ctx.fillRect(p.x - 4, p.gapY + gap / 2, 80, 26);
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(p.x + 8, 0, 12, p.gapY - gap / 2);
      ctx.fillRect(p.x + 8, p.gapY + gap / 2, 12, H);
    }
    ctx.fillStyle = '#84cc16'; ctx.fillRect(0, H - GROUND, W, GROUND);
    ctx.fillStyle = '#65a30d';
    for (let x = -((s.t * 90) % 36); x < W; x += 36) ctx.fillRect(x, H - GROUND, 18, 10);
    ctx.fillStyle = '#a16207'; ctx.fillRect(0, H - GROUND + 10, W, 4);
    // bird with tilt + wing
    ctx.save(); ctx.translate(BIRD_X, s.y);
    ctx.rotate(Math.max(-0.45, Math.min(1.1, s.vy / 620)));
    ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.ellipse(0, 0, R + 3, R, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f59e0b';
    const wing = Math.sin(s.t * 22) * 5;
    ctx.beginPath(); ctx.ellipse(-6, 4 + wing * 0.4, 11, 7, -0.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(8, -6, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(10, -6, 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.moveTo(16, -2); ctx.lineTo(28, 2); ctx.lineTo(16, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (statusRef.current === 'playing' || statusRef.current === 'over') {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 5;
      ctx.font = '900 52px system-ui'; ctx.textAlign = 'center';
      ctx.strokeText(String(scoreRef.current), W / 2, 76); ctx.fillText(String(scoreRef.current), W / 2, 76);
    }
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current; s.t += dt;
      s.vy += 1550 * dt; s.y += s.vy * dt;
      const speed = 185 + Math.min(90, scoreRef.current * 4);
      for (const c of s.clouds) { c.x -= 22 * dt; if (c.x < -60) { c.x = W + 60; c.y = 40 + Math.random() * 110; } }
      for (const p of s.pipes) {
        p.x -= speed * dt;
        if (!p.passed && p.x + 72 < BIRD_X - R) {
          p.passed = true; scoreRef.current += 1; setScore(scoreRef.current); submit(scoreRef.current); sfx.score();
        }
      }
      if (s.pipes.length && s.pipes[s.pipes.length - 1].x < W - 230) {
        s.pipes.push({ x: W + 20, gapY: 150 + Math.random() * (H - GROUND - 300), passed: false });
      }
      s.pipes = s.pipes.filter((p) => p.x > -90);
      const gap = 152;
      const hitPipe = s.pipes.some((p) => BIRD_X + R - 3 > p.x && BIRD_X - R + 3 < p.x + 72 &&
        (s.y - R + 3 < p.gapY - gap / 2 || s.y + R - 3 > p.gapY + gap / 2));
      if (hitPipe || s.y + R >= H - GROUND || s.y - R <= 0) {
        s.y = Math.min(s.y, H - GROUND - R);
        setStatus('over'); submit(scoreRef.current); sfx.over(); draw(); return;
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, submit]);

  const flap = useCallback(() => {
    if (statusRef.current === 'ready') setStatus('playing');
    if (statusRef.current === 'playing' || statusRef.current === 'ready') { st.current.vy = -520; sfx.click(); }
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') { e.preventDefault(); flap(); }
      if (e.key.toLowerCase() === 'p') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [flap]);

  const start = () => { if (status === 'over') reset(); setStatus('playing'); st.current.vy = -520; };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[480px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full cursor-pointer rounded-2xl shadow-inner" role="img" aria-label="Flappy Flight game board" data-testid="flappy-board"
          onPointerDown={(e) => { e.preventDefault(); flap(); }} />
        {status !== 'playing' && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'over' ? `Score ${score}` : status === 'paused' ? 'Paused' : 'Tap to flap!'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' && score >= best && score > 0 ? '🏆 New high score!' : 'Space, click, or tap'}</p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
