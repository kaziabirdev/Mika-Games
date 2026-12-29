import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

const W = 680, H = 500;
const FRUITS = [
  { emoji: '🍉', color: '#22c55e', juice: '#ef4444' },
  { emoji: '🍊', color: '#f97316', juice: '#fdba74' },
  { emoji: '🍎', color: '#ef4444', juice: '#fca5a5' },
  { emoji: '🍋', color: '#eab308', juice: '#fde047' },
  { emoji: '🍓', color: '#e11d48', juice: '#fb7185' },
  { emoji: '🥝', color: '#65a30d', juice: '#a3e635' },
  { emoji: '🍍', color: '#ca8a04', juice: '#facc15' },
  { emoji: '🍑', color: '#fb923c', juice: '#fed7aa' },
];
interface Item { x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; fruit: number; bomb: boolean; sliced: boolean }
interface Half { x: number; y: number; vx: number; vy: number; rot: number; vr: number; fruit: number; side: number }
interface Drop { x: number; y: number; vx: number; vy: number; life: number; color: string }
interface Trail { x: number; y: number; t: number }

export default function FruitSlice() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const { best, submit } = useHighScore('fruit-slice');
  const g = useRef({
    items: [] as Item[], halves: [] as Half[], drops: [] as Drop[], trail: [] as Trail[],
    spawnT: 0.15, elapsed: 0, swipeCount: 0, lastSliceAt: 0, pointer: null as { x: number; y: number } | null,
  });

  useEffect(() => { draw(); /* eslint-disable-next-line */ }, []);
  useEffect(() => { submit(score); }, [score, submit]);

  const start = () => {
    if (state === 'over') { setScore(0); setLives(3); setCombo(0); g.current = { items: [], halves: [], drops: [], trail: [], spawnT: 0.15, elapsed: 0, swipeCount: 0, lastSliceAt: 0, pointer: null }; }
    setState('playing'); sfx.click();
  };
  const restart = () => { setScore(0); setLives(3); setCombo(0); g.current.items = []; g.current.halves = []; g.current.elapsed = 0; setState('playing'); };

  const spawn = useCallback(() => {
    const s = g.current;
    const count = 1 + Math.floor(Math.random() * (s.elapsed > 45 ? 4 : s.elapsed > 20 ? 3 : 2));
    for (let i = 0; i < count; i++) {
      const x = 70 + Math.random() * (W - 140);
      const bomb = Math.random() < Math.min(0.15, 0.04 + s.elapsed * 0.0011);
      s.items.push({
        x, y: H + 40, vx: (W / 2 - x) * (0.25 + Math.random() * 0.35),
        vy: -(645 + Math.random() * 140), r: bomb ? 26 : 30 + Math.random() * 8,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 3,
        fruit: Math.floor(Math.random() * FRUITS.length), bomb, sliced: false,
      });
    }
  }, []);

  const sliceAt = (x: number, y: number, px: number, py: number) => {
    const s = g.current;
    // distance from segment to point
    const segDist = (cx: number, cy: number) => {
      const dx = x - px, dy = y - py;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((cx - px) * dx + (cy - py) * dy) / len2));
      return Math.hypot(cx - (px + t * dx), cy - (py + t * dy));
    };
    for (const it of s.items) {
      if (it.sliced || segDist(it.x, it.y) > it.r + 12) continue;
      it.sliced = true;
      if (it.bomb) {
        sfx.over(); beep(90, 0.35, 'sawtooth', 0.07);
        for (let i = 0; i < 30; i++) s.drops.push({ x: it.x, y: it.y, vx: (Math.random() - 0.5) * 420, vy: (Math.random() - 0.5) * 420, life: 0.7, color: '#f97316' });
        setLives((l) => { if (l <= 1) setState('over'); return Math.max(0, l - 1); });
        setCombo(0);
      } else {
        const now = s.elapsed;
        s.swipeCount = now - s.lastSliceAt < 0.45 ? s.swipeCount + 1 : 1;
        s.lastSliceAt = now;
        const bonus = s.swipeCount >= 3 ? s.swipeCount : 0;
        setScore((v) => v + 10 + bonus * 5);
        setCombo(s.swipeCount);
        beep(500 + s.swipeCount * 90, 0.07, 'triangle', 0.05);
        for (const side of [-1, 1]) s.halves.push({ x: it.x, y: it.y, vx: it.vx + side * 130, vy: it.vy * 0.55, rot: it.rot, vr: side * 5, fruit: it.fruit, side });
        for (let i = 0; i < 14; i++) s.drops.push({ x: it.x, y: it.y, vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 300, life: 0.55, color: FRUITS[it.fruit].juice });
      }
    }
    s.items = s.items.filter((i) => !i.sliced);
  };

  const pos = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * (W / rect.width), y: (e.clientY - rect.top) * (H / rect.height) };
  };
  const onDown = (e: React.PointerEvent) => { const p = pos(e); g.current.pointer = p; g.current.trail = [{ ...p, t: performance.now() }]; if (state === 'ready') start(); };
  const onMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (!s.pointer) return;
    const p = pos(e);
    if (state === 'playing') sliceAt(p.x, p.y, s.pointer.x, s.pointer.y);
    s.pointer = p;
    s.trail.push({ ...p, t: performance.now() });
    if (s.trail.length > 22) s.trail.shift();
  };
  const onUp = () => { g.current.pointer = null; };

  const update = (dt: number) => {
    const s = g.current;
    s.elapsed += dt;
    s.spawnT -= dt;
    if (s.spawnT <= 0) { spawn(); s.spawnT = Math.max(0.8, 1.95 - s.elapsed * 0.014) * (0.75 + Math.random() * 0.5); }
    const G = 760;
    for (const it of [...s.items]) {
      it.vy += G * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.rot += it.vr * dt;
      if (it.y > H + 60 && it.vy > 0) {
        s.items = s.items.filter((i) => i !== it);
        if (!it.bomb) {
          sfx.hit(); setCombo(0);
          setLives((l) => { if (l <= 1) setState('over'); return Math.max(0, l - 1); });
        }
      }
    }
    for (const h of s.halves) { h.vy += G * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.vr * dt; }
    s.halves = s.halves.filter((h) => h.y < H + 70);
    for (const d of s.drops) { d.vy += G * 0.7 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; }
    s.drops = s.drops.filter((d) => d.life > 0);
    const now = performance.now();
    s.trail = s.trail.filter((t) => now - t.t < 130);
    draw();
  };
  useRaf(state === 'playing', update);
  useEffect(() => { draw(); /* eslint-disable-next-line */ }, [state, score]);

  function draw() {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = g.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#451a03'); grad.addColorStop(0.6, '#78350f'); grad.addColorStop(1, '#451a03');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 26;
    for (let x = 40; x < W; x += 86) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (const d of s.drops) { ctx.globalAlpha = Math.max(0, d.life * 1.6); ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(d.x, d.y, 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const h of s.halves) {
      ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.rot);
      ctx.beginPath(); ctx.rect(h.side < 0 ? -34 : 0, -34, 34, 68); ctx.clip();
      ctx.font = '58px serif'; ctx.fillText(FRUITS[h.fruit].emoji, 0, 2);
      ctx.restore();
    }
    for (const it of s.items) {
      ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot);
      if (it.bomb) {
        ctx.fillStyle = '#18181b'; ctx.beginPath(); ctx.arc(0, 0, it.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#52525b'; ctx.lineWidth = 3; ctx.stroke();
        ctx.strokeStyle = '#a16207'; ctx.beginPath(); ctx.moveTo(0, -it.r); ctx.quadraticCurveTo(10, -it.r - 14, 18, -it.r - 10); ctx.stroke();
        ctx.font = '20px serif'; ctx.fillText('💥', 17, -it.r - 12);
        ctx.fillStyle = '#ef4444'; ctx.font = 'bold 22px system-ui'; ctx.fillText('✕', 0, 1);
      } else {
        ctx.font = `${it.r * 2}px serif`;
        ctx.fillText(FRUITS[it.fruit].emoji, 0, 2);
      }
      ctx.restore();
    }
    // Blade trail
    if (s.trail.length > 1) {
      for (let i = 1; i < s.trail.length; i++) {
        const a = i / s.trail.length;
        ctx.strokeStyle = `rgba(224,242,254,${a * 0.9})`;
        ctx.lineWidth = 1 + a * 6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y); ctx.lineTo(s.trail[i].x, s.trail[i].y); ctx.stroke();
      }
    }
    if (state !== 'playing') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 34px system-ui';
      ctx.fillText(state === 'over' ? 'Game Over' : state === 'paused' ? 'Paused' : '🍉 Fruit Slice', W / 2, H / 2 - 12);
      ctx.font = '16px system-ui';
      ctx.fillText(state === 'over' ? `Score ${score} — press Play to retry` : 'Swipe to slice fruit — avoid the bombs!', W / 2, H / 2 + 26);
    }
  }

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', '❤️'.repeat(Math.max(0, lives)) || '0'], ['Combo', combo >= 2 ? `×${combo}` : '—']]}>
        {state === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setState('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={start}><Play size={15} /> Play</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[680px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="fruit-board"
          className="game-canvas h-auto w-full cursor-crosshair rounded-2xl shadow-lg ring-1 ring-amber-600/40" aria-label="Fruit Slice game board"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} />
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Slice 3+ fruit in one swipe for combo bonuses. Missing fruit or hitting a bomb costs a life.</p>
    </div>
  );
}
