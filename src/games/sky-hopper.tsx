import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 440, H = 600;
interface Platform { x: number; y: number; w: number; kind: 'normal' | 'moving' | 'break' | 'spring'; dir: number; broken: boolean; }
interface Star { x: number; y: number; taken: boolean; }

export default function SkyHopper() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    x: W / 2, y: H - 140, vy: -820, camY: 0, maxY: H - 140,
    platforms: [] as Platform[], stars: [] as Star[], keys: new Set<string>(), pointerX: -1, squash: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [height, setHeight] = useState(0);
  const { best, submit } = useHighScore('sky-hopper');
  const statusRef = useRef(status); statusRef.current = status;
  const scoreRef = useRef(0);

  const genPlatform = useCallback((y: number, difficulty: number): Platform => {
    const roll = Math.random();
    const kind: Platform['kind'] = roll < 0.1 + difficulty * 0.08 ? 'break'
      : roll < 0.24 + difficulty * 0.1 ? 'moving' : roll < 0.32 ? 'spring' : 'normal';
    return { x: 10 + Math.random() * (W - 90), y, w: Math.max(52, 78 - difficulty * 18), kind, dir: Math.random() < 0.5 ? -1 : 1, broken: false };
  }, []);

  const reset = useCallback(() => {
    const platforms: Platform[] = [{ x: W / 2 - 45, y: H - 80, w: 90, kind: 'normal', dir: 1, broken: false }];
    for (let y = H - 170; y > -400; y -= 78 + Math.random() * 26) platforms.push(genPlatform(y, 0));
    st.current = { x: W / 2, y: H - 140, vy: -820, camY: 0, maxY: H - 140, platforms, stars: [], keys: new Set(), pointerX: -1, squash: 0 };
    scoreRef.current = 0; setScore(0); setHeight(0);
  }, [genPlatform]);
  useEffect(() => { reset(); }, [reset]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    const depth = Math.min(1, s.camY / 9000);
    sky.addColorStop(0, depth > 0.5 ? '#312e81' : '#7dd3fc');
    sky.addColorStop(1, depth > 0.5 ? '#7c3aed' : '#e0f2fe');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 7; i++) {
      const cx = (i * 137 + 40) % W;
      const cy = ((i * 211 + s.camY * 0.35) % (H + 80)) - 40;
      ctx.beginPath(); ctx.ellipse(cx, cy, 30, 13, 0, 0, 7); ctx.ellipse(cx + 20, cy + 3, 20, 10, 0, 0, 7); ctx.fill();
    }
    const toScreen = (y: number) => y + s.camY;
    for (const star of s.stars) {
      if (star.taken) continue;
      const y = toScreen(star.y);
      if (y < -30 || y > H + 30) continue;
      ctx.font = '22px serif'; ctx.textAlign = 'center';
      ctx.fillText('⭐', star.x, y);
    }
    for (const p of s.platforms) {
      const y = toScreen(p.y);
      if (y < -30 || y > H + 30 || p.broken) continue;
      ctx.fillStyle = p.kind === 'break' ? '#b45309' : p.kind === 'moving' ? '#0ea5e9' : p.kind === 'spring' ? '#ec4899' : '#22c55e';
      ctx.beginPath(); ctx.roundRect(p.x, y, p.w, 14, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath(); ctx.roundRect(p.x + 3, y + 2, p.w - 6, 5, 3); ctx.fill();
      if (p.kind === 'spring') { ctx.font = '15px serif'; ctx.textAlign = 'center'; ctx.fillText('🌀', p.x + p.w / 2, y - 2); }
      if (p.kind === 'break') { ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.moveTo(p.x + p.w * 0.3, y + 2); ctx.lineTo(p.x + p.w * 0.5, y + 12); ctx.lineTo(p.x + p.w * 0.7, y + 3); ctx.stroke(); }
    }
    // hopper bunny
    const hy = toScreen(s.y);
    const squash = s.squash > 0 ? 0.78 : 1;
    ctx.save(); ctx.translate(s.x, hy); ctx.scale(2 - squash > 1.22 ? 1.22 : 1 / squash, squash);
    ctx.font = '40px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🐰', 0, 0);
    ctx.restore();
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(15,23,42,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.font = '900 34px system-ui'; ctx.fillText('Sky Hopper', W / 2, H / 2 - 40);
      ctx.font = '600 17px system-ui'; ctx.fillText('Bounce higher and higher!', W / 2, H / 2);
      ctx.font = '500 15px system-ui'; ctx.fillText('◀ ▶ / mouse / touch to steer', W / 2, H / 2 + 34);
    }
    if (statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(15,23,42,.55)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.font = '900 36px system-ui'; ctx.fillText('You fell! 🐰', W / 2, H / 2 - 30);
      ctx.font = '700 20px system-ui'; ctx.fillText(`Score ${scoreRef.current}`, W / 2, H / 2 + 12);
    }
  }, []);

  useEffect(() => { draw(); }, [draw, status]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    const difficulty = Math.min(1, s.camY / 8000);
    let vx = 0;
    if (s.keys.has('ArrowLeft') || s.keys.has('a')) vx -= 340;
    if (s.keys.has('ArrowRight') || s.keys.has('d')) vx += 340;
    if (s.pointerX >= 0) vx = Math.max(-420, Math.min(420, (s.pointerX - s.x) * 7));
    s.x += vx * dt;
    if (s.x < -20) s.x = W + 20;
    if (s.x > W + 20) s.x = -20;
    s.vy += 1750 * dt;
    const prevBottom = s.y + 20;
    s.y += s.vy * dt;
    if (s.squash > 0) s.squash -= dt;
    for (const p of s.platforms) {
      if (p.kind === 'moving' && !p.broken) {
        p.x += p.dir * (55 + difficulty * 70) * dt;
        if (p.x < 4 || p.x + p.w > W - 4) p.dir *= -1;
      }
      if (s.vy > 0 && !p.broken && prevBottom <= p.y + 6 && s.y + 20 >= p.y && s.x > p.x - 14 && s.x < p.x + p.w + 14) {
        if (p.kind === 'break') { p.broken = true; sfx.hit(); }
        else {
          s.y = p.y - 20;
          s.vy = p.kind === 'spring' ? -1350 : -860;
          s.squash = 0.14;
          beep(p.kind === 'spring' ? 980 : 520, 0.06, 'sine', 0.035);
        }
      }
    }
    for (const star of s.stars) {
      if (!star.taken && Math.abs(star.x - s.x) < 30 && Math.abs(star.y - s.y) < 34) {
        star.taken = true; scoreRef.current += 50; setScore(scoreRef.current); sfx.score();
      }
    }
    if (s.y < s.maxY) {
      s.maxY = s.y;
      const h = Math.floor((H - 140 - s.maxY) / 10);
      setHeight(h);
      scoreRef.current = Math.max(scoreRef.current, h + s.stars.filter((x) => x.taken).length * 50);
      setScore(scoreRef.current);
    }
    const targetCam = Math.max(0, H * 0.42 - s.y);
    if (targetCam > s.camY) s.camY = targetCam;
    // generate above, prune below
    let topY = Math.min(...s.platforms.map((p) => p.y));
    while (topY > -s.camY - 300) {
      topY -= 74 + Math.random() * (30 + difficulty * 26);
      s.platforms.push(genPlatform(topY, difficulty));
      if (Math.random() < 0.16) s.stars.push({ x: 30 + Math.random() * (W - 60), y: topY - 46, taken: false });
    }
    s.platforms = s.platforms.filter((p) => p.y + s.camY < H + 120);
    s.stars = s.stars.filter((x) => x.y + s.camY < H + 120);
    if (s.y + s.camY > H + 50) {
      setStatus('over'); submit(scoreRef.current); sfx.over();
    }
    draw();
  });

  const start = () => { reset(); setStatus('playing'); sfx.click(); };
  useKeys((e) => {
    if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key)) { st.current.keys.add(e.key); e.preventDefault(); }
    if (e.code === 'Space') { e.preventDefault(); if (status !== 'playing') start(); }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [status]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    st.current.pointerX = ((e.clientX - rect.left) / rect.width) * W;
  };

  return (
    <div>
      <Hud items={[['Score', score], ['Height', `${height} m`], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[440px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="sky-hopper-board"
          className="game-canvas h-auto w-full rounded-2xl shadow-lg"
          onPointerMove={pointer} onPointerDown={pointer}
          onPointerLeave={() => { st.current.pointerX = -1; }}
          aria-label="Sky Hopper game board" />
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Steer with ◀ ▶, mouse or touch. Wrap around the edges! 🌀 springs launch you, brown platforms break, ⭐ = +50.</p>
    </div>
  );
}
