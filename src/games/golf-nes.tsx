import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Golf (NES-style): 9 retro holes. Aim with arrows, hold Space to
// charge power, release to swing. Sand slows, water costs a penalty.
const W = 720, H = 440;
interface Hole { par: number; tee: [number, number]; cup: [number, number]; sand: [number, number, number][]; water: [number, number, number][]; trees: [number, number][] }
const HOLES: Hole[] = [
  { par: 3, tee: [70, 220], cup: [640, 220], sand: [[560, 160, 42]], water: [], trees: [[300, 110], [430, 330]] },
  { par: 4, tee: [70, 360], cup: [650, 90], sand: [[330, 220, 48]], water: [[500, 300, 55]], trees: [[220, 120], [580, 200]] },
  { par: 3, tee: [70, 90], cup: [640, 350], sand: [[590, 280, 40]], water: [[350, 220, 62]], trees: [[200, 320], [480, 110]] },
  { par: 5, tee: [60, 220], cup: [660, 220], sand: [[250, 150, 40], [470, 300, 44]], water: [[360, 220, 50]], trees: [[180, 330], [560, 120]] },
  { par: 4, tee: [70, 220], cup: [630, 130], sand: [[560, 210, 46]], water: [[300, 330, 58]], trees: [[240, 110], [430, 250], [520, 90]] },
  { par: 3, tee: [80, 350], cup: [620, 110], sand: [[540, 180, 38]], water: [[330, 200, 66]], trees: [[180, 150]] },
  { par: 4, tee: [60, 110], cup: [650, 330], sand: [[300, 300, 44], [580, 250, 40]], water: [[450, 140, 52]], trees: [[220, 220], [380, 360]] },
  { par: 5, tee: [60, 330], cup: [660, 110], sand: [[420, 220, 50]], water: [[240, 160, 54], [560, 320, 48]], trees: [[330, 90], [500, 180]] },
  { par: 4, tee: [70, 220], cup: [645, 220], sand: [[570, 150, 42], [570, 295, 42]], water: [[360, 220, 58]], trees: [[210, 110], [210, 330], [480, 220]] },
];
interface S {
  phase: 'ready' | 'aim' | 'charge' | 'roll' | 'paused' | 'hole-over' | 'over';
  hole: number; strokes: number; total: number; scores: number[];
  ball: { x: number; y: number; vx: number; vy: number }; lastX: number; lastY: number;
  angle: number; power: number; pdir: number; msg: string;
}
const fresh = (): S => ({ phase: 'ready', hole: 0, strokes: 0, total: 0, scores: [],
  ball: { x: HOLES[0].tee[0], y: HOLES[0].tee[1], vx: 0, vy: 0 }, lastX: HOLES[0].tee[0], lastY: HOLES[0].tee[1],
  angle: 0, power: 0, pdir: 1,
  msg: '⛳ Golf! ◀ ▶ aim, hold Space to charge power, release to swing. Sink it in as few strokes as you can — 9 holes!' });

export default function GolfNes() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('golf-nes'); const s = ref.current;
  const hole = HOLES[s.hole];
  const vsPar = s.scores.reduce((a, sc, i) => a + sc - HOLES[i].par, 0);

  const setupHole = (cur: S, h: number) => {
    cur.hole = h; cur.strokes = 0;
    cur.ball = { x: HOLES[h].tee[0], y: HOLES[h].tee[1], vx: 0, vy: 0 };
    cur.lastX = HOLES[h].tee[0]; cur.lastY = HOLES[h].tee[1];
    cur.angle = Math.atan2(HOLES[h].cup[1] - HOLES[h].tee[1], HOLES[h].cup[0] - HOLES[h].tee[0]);
    cur.power = 0; cur.phase = 'aim';
    cur.msg = `⛳ Hole ${h + 1} — par ${HOLES[h].par}. Aim ◀ ▶, hold Space for power!`;
  };
  const start = () => { const cur = ref.current; Object.assign(cur, fresh()); setupHole(cur, 0); sfx.click(); sync(); };
  const swing = () => {
    const cur = ref.current;
    if (cur.phase !== 'charge') return;
    const sp = 90 + cur.power * 560;
    cur.lastX = cur.ball.x; cur.lastY = cur.ball.y;
    cur.ball.vx = Math.cos(cur.angle) * sp; cur.ball.vy = Math.sin(cur.angle) * sp;
    cur.strokes++; cur.phase = 'roll'; cur.power = 0; sfx.hit(); sync();
  };
  const finishHole = (cur: S) => {
    cur.scores.push(cur.strokes); cur.total += cur.strokes;
    const diff = cur.strokes - HOLES[cur.hole].par;
    const name = cur.strokes === 1 ? '🏆 HOLE IN ONE!' : diff <= -2 ? '🦅 Eagle!' : diff === -1 ? '🐦 Birdie!' : diff === 0 ? 'Par!' : diff === 1 ? 'Bogey.' : `+${diff}.`;
    if (cur.hole >= 8) {
      cur.phase = 'over';
      const totalPar = HOLES.reduce((a, h) => a + h.par, 0);
      const score = Math.max(0, 3000 - (cur.total - totalPar) * 200);
      submit(score); sfx.win();
      cur.msg = `${name} Round complete: ${cur.total} strokes (par ${totalPar}, ${cur.total - totalPar >= 0 ? '+' : ''}${cur.total - totalPar}). Score ${score}. Cards: ${cur.scores.join(' · ')}`;
    } else {
      cur.phase = 'hole-over';
      cur.msg = `${name} Hole ${cur.hole + 1} done in ${cur.strokes} (par ${HOLES[cur.hole].par}). Total ${cur.total}.`;
      sfx.score();
    }
    sync();
  };

  useRaf(s.phase === 'charge' || s.phase === 'roll', (dt) => {
    const cur = ref.current; const h = HOLES[cur.hole];
    if (cur.phase === 'charge') {
      cur.power += cur.pdir * dt * 0.9;
      if (cur.power >= 1) { cur.power = 1; cur.pdir = -1; }
      if (cur.power <= 0) { cur.power = 0; cur.pdir = 1; }
      draw(); sync(); return;
    }
    const b = cur.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const inSand = h.sand.some(([x, y, r]) => Math.hypot(b.x - x, b.y - y) < r);
    const fric = inSand ? 0.90 : 0.985;
    b.vx *= Math.pow(fric, dt * 60); b.vy *= Math.pow(fric, dt * 60);
    if (b.x < 14 || b.x > W - 14) { b.vx *= -0.6; b.x = Math.max(14, Math.min(W - 14, b.x)); }
    if (b.y < 14 || b.y > H - 14) { b.vy *= -0.6; b.y = Math.max(14, Math.min(H - 14, b.y)); }
    for (const [tx, ty] of h.trees) {
      if (Math.hypot(b.x - tx, b.y - ty) < 24) { b.vx *= -0.55; b.vy *= -0.55; b.x += b.vx * dt * 3; b.y += b.vy * dt * 3; cur.msg = '🌲 Off the tree!'; }
    }
    if (h.water.some(([x, y, r]) => Math.hypot(b.x - x, b.y - y) < r)) {
      cur.strokes++; b.x = cur.lastX; b.y = cur.lastY; b.vx = 0; b.vy = 0;
      cur.phase = 'aim'; cur.power = 0;
      cur.msg = `💦 Splash! Water penalty — back to your last spot, stroke ${cur.strokes + 1} next.`;
      sfx.over(); draw(); sync(); return;
    }
    const speed = Math.hypot(b.vx, b.vy);
    const cupDist = Math.hypot(b.x - h.cup[0], b.y - h.cup[1]);
    if (cupDist < 13 && speed < 230) { b.x = h.cup[0]; b.y = h.cup[1]; b.vx = 0; b.vy = 0; draw(); finishHole(cur); return; }
    if (speed < 9) {
      b.vx = 0; b.vy = 0; cur.phase = 'aim'; cur.power = 0;
      cur.angle = Math.atan2(h.cup[1] - b.y, h.cup[0] - b.x);
      cur.msg = inSand ? `🏖️ In the sand! Stroke ${cur.strokes + 1} — power through it.` : `Stroke ${cur.strokes + 1} — ${Math.round(cupDist / 6)} yards to the pin.`;
    }
    draw(); sync();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current; const h = HOLES[cur.hole];
    ctx.fillStyle = '#16a34a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    for (let i = 0; i < 9; i += 2) ctx.fillRect(i * W / 9, 0, W / 9, H);
    ctx.fillStyle = '#22c55e'; ctx.beginPath(); ctx.ellipse(h.cup[0], h.cup[1], 74, 54, 0, 0, Math.PI * 2); ctx.fill();
    for (const [x, y, r] of h.water) { ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, 0, 0, Math.PI * 2); ctx.fill(); ctx.font = '22px serif'; ctx.textAlign = 'center'; ctx.fillText('💧', x, y + 7); }
    for (const [x, y, r] of h.sand) { ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.font = '38px serif'; ctx.textAlign = 'center';
    for (const [x, y] of h.trees) ctx.fillText('🌲', x, y + 13);
    ctx.fillStyle = '#fff'; ctx.fillRect(h.tee[0] - 16, h.tee[1] - 3, 32, 6);
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(h.cup[0], h.cup[1], 8, 0, Math.PI * 2); ctx.fill();
    ctx.font = '34px serif'; ctx.fillText('⛳', h.cup[0] + 14, h.cup[1] - 8);
    if (cur.phase === 'aim' || cur.phase === 'charge') {
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3; ctx.setLineDash([8, 7]);
      ctx.beginPath(); ctx.moveTo(cur.ball.x, cur.ball.y);
      ctx.lineTo(cur.ball.x + Math.cos(cur.angle) * (60 + cur.power * 190), cur.ball.y + Math.sin(cur.angle) * (60 + cur.power * 190));
      ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '30px serif'; ctx.fillText('🏌️', cur.ball.x - 24, cur.ball.y + 10);
    }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cur.ball.x, cur.ball.y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // power bar
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(210, H - 34, 300, 20);
    ctx.fillStyle = cur.power > 0.85 ? '#ef4444' : cur.power > 0.55 ? '#f59e0b' : '#22c55e';
    ctx.fillRect(213, H - 31, 294 * cur.power, 14);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui';
    ctx.fillText(cur.phase === 'charge' ? 'RELEASE TO SWING!' : 'POWER — hold Space', W / 2, H - 40);
    ctx.textAlign = 'left'; ctx.font = 'bold 17px system-ui';
    ctx.fillText(`Hole ${cur.hole + 1}/9 · Par ${h.par} · Strokes ${cur.strokes}`, 14, 26);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    const cur = ref.current;
    if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (e.key === 'ArrowLeft' && cur.phase === 'aim') { cur.angle -= 0.045; draw(); sync(); }
    if (e.key === 'ArrowRight' && cur.phase === 'aim') { cur.angle += 0.045; draw(); sync(); }
    if (e.key === ' ' && !e.repeat) {
      if (cur.phase === 'ready' || cur.phase === 'over') start();
      else if (cur.phase === 'hole-over') { setupHole(cur, cur.hole + 1); sync(); }
      else if (cur.phase === 'aim') { cur.phase = 'charge'; cur.power = 0; cur.pdir = 1; sync(); }
    }
    if (e.key.toLowerCase() === 'p') { cur.phase = cur.phase === 'paused' ? 'aim' : 'paused'; sync(); }
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => { if (e.key === ' ') swing(); };
    window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up);
  }); // eslint-disable-line

  return (
    <div data-testid="golf-board" data-phase={s.phase} data-hole={s.hole + 1} data-strokes={s.strokes} data-total={s.total} data-power={Math.round(s.power * 100)}>
      <Hud items={[['Hole', `${s.hole + 1}/9`], ['Par', hole.par], ['Strokes', s.strokes], ['Total', s.total], ['Vs par', vsPar >= 0 ? `+${vsPar}` : vsPar], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'aim' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={start}><RotateCcw size={15} /> New round</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Golf hole" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>⛳ Tee off!</button>}
        {s.phase === 'hole-over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { setupHole(ref.current, ref.current.hole + 1); sync(); }}>Next hole ▶</button>}
        {(s.phase === 'aim' || s.phase === 'charge') && <>
          <button type="button" aria-label="Aim left" className="btn-secondary !px-6 !py-3" onPointerDown={() => { ref.current.angle -= 0.09; draw(); sync(); }}>◀ Aim</button>
          <button type="button" className="btn-primary !px-8 !py-3"
            onPointerDown={() => { const cur = ref.current; if (cur.phase === 'aim') { cur.phase = 'charge'; cur.power = 0; cur.pdir = 1; sync(); } }}
            onPointerUp={swing} onPointerLeave={swing}>🏌️ Hold &amp; release</button>
          <button type="button" aria-label="Aim right" className="btn-secondary !px-6 !py-3" onPointerDown={() => { ref.current.angle += 0.09; draw(); sync(); }}>Aim ▶</button>
        </>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ aim · hold Space to charge, release to swing · sand slows the ball · water = penalty stroke · 9 holes</p>
    </div>
  );
}
