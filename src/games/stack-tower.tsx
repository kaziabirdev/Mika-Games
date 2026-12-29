import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 520, H = 560, BH = 26;
interface Block { x: number; w: number; hue: number }
interface Falling { x: number; y: number; w: number; hue: number; vy: number; rot: number }

export default function StackTower() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [perfects, setPerfects] = useState(0);
  const { best, submit } = useHighScore('stack-tower');
  const g = useRef({
    blocks: [] as Block[], moving: { x: 0, w: 240, dir: 1, hue: 320 },
    falling: [] as Falling[], camera: 0, flash: 0, perfectText: 0,
  });

  const reset = useCallback(() => {
    const s = g.current;
    s.blocks = [{ x: W / 2 - 130, w: 260, hue: 265 }];
    s.moving = { x: 0, w: 260, dir: 1, hue: 320 };
    s.falling = []; s.camera = 0; s.flash = 0;
  }, []);
  useEffect(() => { reset(); draw(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { submit(score); }, [score, submit]);

  const start = () => { if (state === 'over') { setScore(0); setPerfects(0); reset(); } setState('playing'); sfx.click(); };
  const restart = () => { setScore(0); setPerfects(0); reset(); setState('playing'); };

  const drop = useCallback(() => {
    if (state === 'ready' || state === 'over') { start(); return; }
    if (state !== 'playing') return;
    const s = g.current;
    const top = s.blocks[s.blocks.length - 1];
    const m = s.moving;
    const left = Math.max(m.x, top.x);
    const right = Math.min(m.x + m.w, top.x + top.w);
    const overlap = right - left;
    if (overlap <= 0) {
      s.falling.push({ x: m.x, y: H - (s.blocks.length + 1) * BH + s.camera, w: m.w, hue: m.hue, vy: 60, rot: 0 });
      setState('over'); sfx.over();
      return;
    }
    const perfect = Math.abs(m.x - top.x) <= 5;
    let placed: Block;
    if (perfect) {
      placed = { x: top.x, w: Math.min(top.w + 6, 280), hue: m.hue };
      setPerfects((p) => p + 1);
      setScore((v) => v + 25);
      s.flash = 0.35; s.perfectText = 1;
      sfx.score();
    } else {
      placed = { x: left, w: overlap, hue: m.hue };
      const cutW = m.w - overlap;
      const cutX = m.x < top.x ? m.x : right;
      s.falling.push({ x: cutX, y: H - (s.blocks.length + 1) * BH + s.camera, w: cutW, hue: m.hue, vy: 40, rot: 0 });
      beep(300 + s.blocks.length * 12, 0.07, 'triangle', 0.05);
      setScore((v) => v + 10);
    }
    s.blocks.push(placed);
    const speed = Math.min(430, 175 + s.blocks.length * 13);
    s.moving = {
      x: s.blocks.length % 2 ? W - placed.w : 0,
      w: placed.w,
      dir: s.blocks.length % 2 ? -1 : 1,
      hue: (m.hue + 14) % 360,
    };
    void speed;
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  useKeys((e) => {
    if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); drop(); }
    if (e.key === 'p' || e.key === 'P') setState((s) => (s === 'playing' ? 'paused' : s));
  }, [drop]);

  const update = (dt: number) => {
    const s = g.current;
    const speed = Math.min(430, 175 + s.blocks.length * 13);
    s.moving.x += s.moving.dir * speed * dt;
    if (s.moving.x < 0) { s.moving.x = 0; s.moving.dir = 1; }
    if (s.moving.x + s.moving.w > W) { s.moving.x = W - s.moving.w; s.moving.dir = -1; }
    for (const f of s.falling) { f.vy += 900 * dt; f.y += f.vy * dt; f.rot += dt * 1.4; }
    s.falling = s.falling.filter((f) => f.y < H + 80);
    if (s.flash > 0) s.flash -= dt;
    if (s.perfectText > 0) s.perfectText -= dt;
    const targetCam = Math.max(0, (s.blocks.length - 12) * BH);
    s.camera += (targetCam - s.camera) * Math.min(1, dt * 6);
    draw();
  };
  useRaf(state === 'playing' || state === 'over', update);
  useEffect(() => { draw(); /* eslint-disable-next-line */ }, [state, score]);

  function drawBlock(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, hue: number, alpha = 1) {
    ctx.globalAlpha = alpha;
    const grad = ctx.createLinearGradient(x, y, x, y + BH);
    grad.addColorStop(0, `hsl(${hue} 85% 66%)`);
    grad.addColorStop(1, `hsl(${hue} 80% 46%)`);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(x, y + 1.5, w, BH - 3, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3.5, Math.max(0, w - 6), 5, 3); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function draw() {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = g.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(0.55, '#4c1d95'); grad.addColorStop(1, '#831843');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 60; i++) {
      const sx = (i * 97) % W, sy = ((i * 61) + s.camera * 0.35) % H;
      ctx.fillRect(sx, sy, 2, 2);
    }
    // ground glow
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, H - 4, W, 4);
    s.blocks.forEach((b, i) => {
      const y = H - (i + 1) * BH + s.camera;
      if (y > -BH && y < H) drawBlock(ctx, b.x, y, b.w, b.hue);
    });
    for (const f of s.falling) {
      ctx.save(); ctx.translate(f.x + f.w / 2, f.y + BH / 2); ctx.rotate(f.rot);
      drawBlock(ctx, -f.w / 2, -BH / 2, f.w, f.hue, 0.9);
      ctx.restore();
    }
    if (state === 'playing' || state === 'paused' || state === 'ready') {
      const y = H - (s.blocks.length + 1) * BH + s.camera;
      if (s.flash > 0) { ctx.fillStyle = `rgba(250,204,21,${s.flash})`; ctx.fillRect(0, y - 4, W, BH + 8); }
      drawBlock(ctx, s.moving.x, y, s.moving.w, s.moving.hue);
      // guide lines
      const top = s.blocks[s.blocks.length - 1];
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(top.x, y); ctx.lineTo(top.x, y + BH); ctx.moveTo(top.x + top.w, y); ctx.lineTo(top.x + top.w, y + BH); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (s.perfectText > 0) {
      ctx.fillStyle = '#fde047'; ctx.textAlign = 'center'; ctx.font = 'bold 30px system-ui';
      ctx.globalAlpha = Math.min(1, s.perfectText * 1.6);
      ctx.fillText('✨ PERFECT +25', W / 2, 90);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.textAlign = 'left'; ctx.font = 'bold 17px system-ui';
    ctx.fillText(`Height: ${s.blocks.length - 1}`, 16, 30);
    if (state !== 'playing') {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 34px system-ui';
      ctx.fillText(state === 'over' ? 'Tower Down!' : state === 'paused' ? 'Paused' : '🏗️ Stack Tower', W / 2, H / 2 - 12);
      ctx.font = '16px system-ui';
      ctx.fillText(state === 'over' ? `Score ${score} · Height ${s.blocks.length - 1} — press Play` : 'Tap / Space to drop the block', W / 2, H / 2 + 26);
    }
  }

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Height', Math.max(0, g.current.blocks.length - 1)], ['Perfects', perfects]]}>
        {state === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setState('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={start}><Play size={15} /> Play</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[520px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="stack-board" onPointerDown={(e) => { e.preventDefault(); drop(); }}
          className="game-canvas h-auto w-full cursor-pointer rounded-2xl shadow-lg ring-1 ring-violet-500/40" aria-label="Stack Tower game board — tap to drop" />
      </div>
      <button type="button" className="btn-primary mx-auto mt-4 flex !px-10 !py-3.5 !text-base" onClick={drop}>⬇ Drop block</button>
      <p className="mt-3 text-center text-sm opacity-70">Overhang gets sliced off. A perfect drop grows the block back a little and scores +25.</p>
    </div>
  );
}
