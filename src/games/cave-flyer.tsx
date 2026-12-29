import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Cave Flyer: hold to climb, release to dive. The cave narrows and speeds up;
// stalactite pillars block the middle. Score = metres flown.
const W = 720, H = 460, SEG = 24, HELI_X = 150;
interface Pillar { x: number; top: number; h: number; passed: boolean }

export default function CaveFlyer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    y: H / 2, vy: 0, dist: 0, t: 0, held: false,
    ceil: [] as number[], floor: [] as number[], pillars: [] as Pillar[], nextPillar: 900,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const { best, submit } = useHighScore('cave-flyer');
  const statusRef = useRef(status); statusRef.current = status;

  const genCave = useCallback((dist: number) => {
    // Deterministic-ish smooth cave from layered sines; gap shrinks with distance.
    const gap = Math.max(190, 320 - dist * 0.012);
    const ceil: number[] = [], floor: number[] = [];
    for (let i = 0; i <= W / SEG + 1; i++) {
      const wx = dist + i * SEG;
      const mid = H / 2 + Math.sin(wx * 0.004) * 78 + Math.sin(wx * 0.011 + 2) * 34;
      const rough = Math.sin(wx * 0.05) * 7;
      ceil.push(mid - gap / 2 + rough);
      floor.push(mid + gap / 2 - rough);
    }
    return { ceil, floor };
  }, []);

  const reset = useCallback(() => {
    const { ceil, floor } = genCave(0);
    st.current = { y: H / 2, vy: 0, dist: 0, t: 0, held: false, ceil, floor, pillars: [], nextPillar: 950 };
    setScore(0);
  }, [genCave]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1e1b4b'); bg.addColorStop(0.5, '#312e81'); bg.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    for (let i = 0; i < 40; i++) {
      const x = (i * 197 - s.dist * 0.3) % W, y = (i * 89) % H;
      ctx.fillRect(x < 0 ? x + W : x, y, 2, 2);
    }
    const rock = (pts: number[], top: boolean) => {
      ctx.beginPath();
      ctx.moveTo(0, top ? 0 : H);
      pts.forEach((y, i) => ctx.lineTo(i * SEG, y));
      ctx.lineTo(W, top ? 0 : H); ctx.closePath();
      const gr = ctx.createLinearGradient(0, top ? 0 : H, 0, top ? 190 : H - 190);
      gr.addColorStop(0, '#44403c'); gr.addColorStop(1, '#78716c');
      ctx.fillStyle = gr; ctx.fill();
      ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 2;
      ctx.beginPath(); pts.forEach((y, i) => (i ? ctx.lineTo(i * SEG, y) : ctx.moveTo(0, y))); ctx.stroke();
    };
    rock(s.ceil, true); rock(s.floor, false);
    for (const p of s.pillars) {
      const x = p.x - s.dist;
      if (x < -60 || x > W + 60) continue;
      ctx.fillStyle = '#57534e';
      ctx.beginPath();
      ctx.moveTo(x - 22, p.top); ctx.lineTo(x + 22, p.top); ctx.lineTo(x + 12, p.top + p.h); ctx.lineTo(x - 12, p.top + p.h);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(x - 22, p.top, 44, 5);
    }
    // helicopter
    ctx.save(); ctx.translate(HELI_X, s.y);
    ctx.rotate(Math.max(-0.28, Math.min(0.34, s.vy / 900)));
    ctx.fillStyle = '#f97316';
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 17, 0, 0, 7); ctx.fill();
    ctx.fillRect(-52, -4, 26, 7);
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath(); ctx.ellipse(12, -4, 13, 10, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 3.4;
    const blur = Math.sin(s.t * 70) * 34;
    ctx.beginPath(); ctx.moveTo(-38, -22); ctx.lineTo(38, -22); ctx.stroke();
    ctx.strokeStyle = 'rgba(231,229,228,.45)';
    ctx.beginPath(); ctx.moveTo(blur - 30, -22); ctx.lineTo(blur + 30, -22); ctx.stroke();
    ctx.fillStyle = '#292524'; ctx.fillRect(-4, -20, 8, 6);
    ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-52, -14); ctx.lineTo(-52, 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-18, 20); ctx.lineTo(20, 20); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.font = '900 26px system-ui'; ctx.textAlign = 'right';
    ctx.fillText(`${Math.floor(s.dist / 12)} m`, W - 16, 36);
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt;
    const speed = 235 + Math.min(190, s.dist * 0.008);
    s.dist += speed * dt;
    s.vy += (s.held ? -1150 : 880) * dt;
    s.vy = Math.max(-330, Math.min(380, s.vy));
    s.y += s.vy * dt;
    const { ceil, floor } = genCave(s.dist);
    s.ceil = ceil; s.floor = floor;
    if (s.dist + W > s.nextPillar) {
      const gap = Math.max(190, 320 - s.nextPillar * 0.012);
      const mid = H / 2 + Math.sin(s.nextPillar * 0.004) * 78 + Math.sin(s.nextPillar * 0.011 + 2) * 34;
      const fromTop = Math.random() < 0.5;
      const h = gap * (0.34 + Math.random() * 0.2);
      s.pillars.push({ x: s.nextPillar + W, top: fromTop ? mid - gap / 2 : mid + gap / 2 - h, h, passed: false });
      s.nextPillar += 520 + Math.random() * 380;
    }
    s.pillars = s.pillars.filter((p) => p.x - s.dist > -80);
    const metres = Math.floor(s.dist / 12);
    setScore(metres);
    // collision: cave walls at heli x, pillars
    const idx = HELI_X / SEG, i0 = Math.floor(idx), fr = idx - i0;
    const ceilY = s.ceil[i0] * (1 - fr) + s.ceil[i0 + 1] * fr;
    const floorY = s.floor[i0] * (1 - fr) + s.floor[i0 + 1] * fr;
    let crashed = s.y - 15 < ceilY || s.y + 16 > floorY;
    for (const p of s.pillars) {
      const x = p.x - s.dist;
      if (Math.abs(x - HELI_X) < 42 && s.y + 13 > p.top && s.y - 13 < p.top + p.h) crashed = true;
      if (!p.passed && x < HELI_X - 46) { p.passed = true; sfx.eat(); }
    }
    if (crashed) { setStatus('over'); submit(metres); sfx.over(); }
    draw();
  });

  const start = () => { if (status === 'over' || status === 'ready') reset(); setStatus('playing'); sfx.click(); };
  const press = (down: boolean) => {
    st.current.held = down;
    if (down && statusRef.current !== 'playing' && statusRef.current !== 'paused') start();
  };
  useKeys((e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (!e.repeat) press(true);
    }
    if (e.code === 'KeyP' && statusRef.current === 'playing') setStatus('paused');
  }, [status]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => { if (e.code === 'Space' || e.code === 'ArrowUp') st.current.held = false; };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  return (
    <div>
      <Hud items={[['Distance', `${score} m`], ['Best', `${best} m`]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Fly again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="cave-board"
          className="w-full touch-none select-none rounded-2xl shadow"
          onPointerDown={(e) => { e.preventDefault(); press(true); }}
          onPointerUp={() => press(false)} onPointerLeave={() => press(false)} onPointerCancel={() => press(false)}
          aria-label="Cave Flyer game board" />
        {status !== 'playing' && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'over' ? `💥 ${score} m` : status === 'paused' ? 'Paused' : 'Hold to climb!'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, score)} m` : 'Hold Space / press and hold — release to dive'}</p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Fly again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
