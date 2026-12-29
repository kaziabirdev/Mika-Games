import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Bubble shooter: aim + shoot, match-3 pops, floating bubbles drop, ceiling descends.
const COLS = 11, R = 19, W = COLS * R * 2 + R, H = 560;
const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ec4899'];
const cellX = (r: number, c: number) => c * R * 2 + R + (r % 2 ? R : 0) + 2;
const cellY = (r: number) => r * (R * 1.72) + R + 6;
const neighbors = (r: number, c: number): [number, number][] => {
  const odd = r % 2 === 1;
  return [[r, c - 1], [r, c + 1], [r - 1, odd ? c : c - 1], [r - 1, odd ? c + 1 : c], [r + 1, odd ? c : c - 1], [r + 1, odd ? c + 1 : c]]
    .filter(([nr, nc]) => nr >= 0 && nc >= 0 && nc < COLS) as [number, number][];
};
type Grid = number[][];
const randColor = (max: number) => Math.floor(Math.random() * max);
function initialGrid(): Grid {
  return Array.from({ length: 6 }, (_, r) => Array.from({ length: COLS }, () => (r < 5 || Math.random() < 0.6 ? randColor(5) : -1)));
}

export default function BubbleShooter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [score, setScore] = useState(0);
  const [shots, setShots] = useState(0);
  const { best, submit } = useHighScore('bubble-shooter');
  const st = useRef({
    grid: initialGrid(), aim: -Math.PI / 2, shot: null as { x: number; y: number; vx: number; vy: number; color: number } | null,
    current: randColor(5), next: randColor(5), score: 0, shots: 0, pops: [] as { x: number; y: number; color: string; life: number }[],
  });
  const statusRef = useRef(status); statusRef.current = status;

  const reset = useCallback(() => {
    Object.assign(st.current, { grid: initialGrid(), shot: null, current: randColor(5), next: randColor(5), score: 0, shots: 0, pops: [] });
    setScore(0); setShots(0);
  }, []);

  const drawBubble = (ctx: CanvasRenderingContext2D, x: number, y: number, color: number, r = R - 1.5) => {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.2, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, COLORS[color]); g.addColorStop(1, COLORS[color]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(x - r * 0.38, y - r * 0.42, r * 0.22, 0, 7); ctx.fill();
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(1, '#4a044e');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(244,114,182,0.5)'; ctx.setLineDash([8, 7]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, H - 92); ctx.lineTo(W, H - 92); ctx.stroke(); ctx.setLineDash([]);
    s.grid.forEach((row, r) => row.forEach((color, c) => { if (color >= 0) drawBubble(ctx, cellX(r, c), cellY(r), color); }));
    for (const p of s.pops) {
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const sx = W / 2, sy = H - 42;
    if (!s.shot && statusRef.current === 'playing') {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.setLineDash([3, 9]); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(s.aim) * 130, sy + Math.sin(s.aim) * 130); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏹', sx, sy + 26);
    drawBubble(ctx, sx, sy, s.current, R);
    drawBubble(ctx, sx + 64, sy + 8, s.next, R * 0.72);
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = 'bold 11px system-ui';
    ctx.fillText('NEXT', sx + 64, sy + 32);
    if (s.shot) drawBubble(ctx, s.shot.x, s.shot.y, s.shot.color);
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  const settle = useCallback((x: number, y: number, color: number) => {
    const s = st.current;
    // nearest empty cell
    let bestCell: [number, number] | null = null, bestD = Infinity;
    const maxRow = s.grid.length + 1;
    for (let r = 0; r <= maxRow; r++) for (let c = 0; c < COLS; c++) {
      if (s.grid[r]?.[c] !== undefined && s.grid[r][c] >= 0) continue;
      const d = Math.hypot(cellX(r, c) - x, cellY(r) - y);
      if (d < bestD) { bestD = d; bestCell = [r, c]; }
    }
    if (!bestCell) return;
    const [r, c] = bestCell;
    while (s.grid.length <= r) s.grid.push(Array(COLS).fill(-1));
    s.grid[r][c] = color;
    // match-3 flood fill
    const seen = new Set<string>(); const stack: [number, number][] = [[r, c]]; const group: [number, number][] = [];
    while (stack.length) {
      const [cr, cc] = stack.pop()!;
      const k = `${cr},${cc}`;
      if (seen.has(k) || s.grid[cr]?.[cc] !== color) continue;
      seen.add(k); group.push([cr, cc]);
      neighbors(cr, cc).forEach((nb) => stack.push(nb));
    }
    let gained = 0;
    if (group.length >= 3) {
      group.forEach(([gr, gc]) => { s.pops.push({ x: cellX(gr, gc), y: cellY(gr), color: COLORS[color], life: 0.55 }); s.grid[gr][gc] = -1; });
      gained += group.length * 10;
      // floating bubbles drop
      const anchored = new Set<string>(); const q: [number, number][] = [];
      s.grid[0]?.forEach((v, cc) => { if (v >= 0) q.push([0, cc]); });
      while (q.length) {
        const [cr, cc] = q.pop()!; const k = `${cr},${cc}`;
        if (anchored.has(k) || !(s.grid[cr]?.[cc] >= 0)) continue;
        anchored.add(k); neighbors(cr, cc).forEach((nb) => q.push(nb));
      }
      s.grid.forEach((row, gr) => row.forEach((v, gc) => {
        if (v >= 0 && !anchored.has(`${gr},${gc}`)) { s.pops.push({ x: cellX(gr, gc), y: cellY(gr), color: COLORS[v], life: 0.7 }); row[gc] = -1; gained += 20; }
      }));
      sfx.score();
    } else sfx.click();
    s.score += gained; setScore(s.score);
    while (s.grid.length && s.grid[s.grid.length - 1].every((v) => v < 0)) s.grid.pop();
    if (!s.grid.length) { setStatus('won'); submit(s.score + 500); setScore(s.score + 500); return; }
    s.shots++; setShots(s.shots);
    if (s.shots % 6 === 0) { // ceiling descends: new row on top
      s.grid.unshift(Array.from({ length: COLS }, () => randColor(5)));
      sfx.hit();
    }
    const lowest = Math.max(...s.grid.map((row, gr) => (row.some((v) => v >= 0) ? cellY(gr) : 0)));
    if (lowest > H - 92) { setStatus('over'); submit(s.score); sfx.over(); }
  }, [submit]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.04, (t - last) / 1000); last = t;
      const s = st.current;
      if (s.shot) {
        const sh = s.shot;
        sh.x += sh.vx * dt; sh.y += sh.vy * dt;
        if (sh.x < R) { sh.x = R; sh.vx = Math.abs(sh.vx); }
        if (sh.x > W - R) { sh.x = W - R; sh.vx = -Math.abs(sh.vx); }
        let hit = sh.y <= R + 6;
        if (!hit) {
          outer: for (let r = 0; r < s.grid.length; r++) for (let c = 0; c < COLS; c++) {
            if (s.grid[r][c] >= 0 && Math.hypot(cellX(r, c) - sh.x, cellY(r) - sh.y) < R * 1.82) { hit = true; break outer; }
          }
        }
        if (hit) { const { x, y, color } = sh; s.shot = null; settle(x, y, color); }
      }
      for (const p of s.pops) { p.y += 130 * dt; p.life -= dt; }
      s.pops = s.pops.filter((p) => p.life > 0);
      draw();
      if (statusRef.current === 'playing') raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, settle]);

  const aimAt = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    let a = Math.atan2(y - (H - 42), x - W / 2);
    a = Math.max(-Math.PI + 0.22, Math.min(-0.22, a));
    st.current.aim = a;
    if (statusRef.current === 'playing') draw();
  };
  const shoot = () => {
    const s = st.current;
    if (s.shot || statusRef.current !== 'playing') return;
    const speed = 620;
    s.shot = { x: W / 2, y: H - 42, vx: Math.cos(s.aim) * speed, vy: Math.sin(s.aim) * speed, color: s.current };
    s.current = s.next;
    const present = [...new Set(s.grid.flat().filter((v) => v >= 0))];
    s.next = present.length && Math.random() < 0.85 ? present[Math.floor(Math.random() * present.length)] : randColor(5);
    sfx.click();
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') { st.current.aim = Math.max(-Math.PI + 0.22, st.current.aim - 0.07); draw(); }
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') { st.current.aim = Math.min(-0.22, st.current.aim + 0.07); draw(); }
      if (e.key === ' ') { e.preventDefault(); shoot(); }
      if (e.key.toLowerCase() === 'p') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw]);
  const start = () => { if (status === 'over' || status === 'won') reset(); setStatus('playing'); sfx.click(); };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Shots', shots]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' || status === 'won' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[440px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="bubble-board" role="img" aria-label="Bubble shooter game"
          className="game-canvas w-full cursor-crosshair rounded-2xl shadow-lg"
          onPointerMove={aimAt}
          onPointerDown={(e) => { aimAt(e); if (statusRef.current === 'ready') start(); else shoot(); }} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-2xl font-black">{status === 'won' ? `🎉 Board cleared — ${score} points!` : status === 'over' ? `Bubbles crossed the line — ${score} points` : status === 'paused' ? 'Paused' : 'Pop the bubbles!'}</p>
              <p className="mt-1 text-sm opacity-85">Aim with mouse or touch, click / tap to shoot · match 3+</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' || status === 'won' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
