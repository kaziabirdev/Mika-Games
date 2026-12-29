import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Carrom: drag-back striker, pocket white (10) / black (5) coins, queen
// (50) must be "covered" by pocketing a coin next shot. CPU alternates.
// Striker pocketed = foul (-10, return a coin). First to clear / high score.
const W = 560, H = 560, R = 15, SR = 19;
interface Coin { x: number; y: number; vx: number; vy: number; kind: 'white' | 'black' | 'queen' | 'striker'; gone: boolean; }
interface S { phase: 'ready' | 'aim' | 'rolling' | 'paused' | 'over'; coins: Coin[]; turn: 0 | 1; you: number; cpu: number;
  msg: string; queenBy: -1 | 0 | 1; needCover: boolean; shots: number; aimX: number; aimY: number; dragging: boolean; }
const POCKETS = [[34, 34], [W - 34, 34], [34, H - 34], [W - 34, H - 34]] as const;
function rack(): Coin[] {
  const coins: Coin[] = [{ x: W / 2, y: H / 2, vx: 0, vy: 0, kind: 'queen', gone: false }];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    coins.push({ x: W / 2 + Math.cos(a) * 34, y: H / 2 + Math.sin(a) * 34, vx: 0, vy: 0, kind: i % 2 ? 'black' : 'white', gone: false });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    coins.push({ x: W / 2 + Math.cos(a) * 66, y: H / 2 + Math.sin(a) * 66, vx: 0, vy: 0, kind: i % 2 ? 'white' : 'black', gone: false });
  }
  coins.push({ x: W / 2, y: H - 84, vx: 0, vy: 0, kind: 'striker', gone: false });
  return coins;
}
const fresh = (): S => ({ phase: 'ready', coins: rack(), turn: 0, you: 0, cpu: 0, queenBy: -1, needCover: false, shots: 0,
  aimX: 0, aimY: 0, dragging: false, msg: '🎯 Carrom — drag back from the striker and release to shoot!' });
export default function Carrom() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const pocketedThisShot = useRef<Coin[]>([]);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('carrom');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'aim'; sync(); };
  const striker = (cur: S) => cur.coins[cur.coins.length - 1];
  const resetStriker = (cur: S) => {
    const st = striker(cur);
    st.gone = false; st.vx = 0; st.vy = 0;
    st.x = W / 2; st.y = cur.turn === 0 ? H - 84 : 84;
  };
  const settle = (cur: S) => {
    const got = pocketedThisShot.current;
    pocketedThisShot.current = [];
    const st = striker(cur);
    const foul = st.gone;
    let pts = 0; let queenNow = false; let coinNow = false;
    for (const c of got) {
      if (c.kind === 'white') { pts += 10; coinNow = true; }
      if (c.kind === 'black') { pts += 5; coinNow = true; }
      if (c.kind === 'queen') queenNow = true;
    }
    if (cur.turn === 0) cur.you += pts; else cur.cpu += pts;
    if (foul) {
      if (cur.turn === 0) cur.you = Math.max(0, cur.you - 10); else cur.cpu = Math.max(0, cur.cpu - 10);
      cur.msg = `⚠️ Foul! Striker pocketed — -10.`;
      sfx.hit();
    }
    if (queenNow && !foul) {
      cur.queenBy = cur.turn; cur.needCover = true;
      cur.msg = `👑 Queen pocketed by ${cur.turn === 0 ? 'you' : 'CPU'}! Cover her with a coin next shot for +50!`;
      sfx.win();
    } else if (cur.needCover && cur.queenBy === cur.turn) {
      if (coinNow && !foul) {
        if (cur.turn === 0) cur.you += 50; else cur.cpu += 50;
        cur.msg = `👑 Queen covered! +50 to ${cur.turn === 0 ? 'you' : 'CPU'}.`;
        cur.needCover = false; sfx.win();
      } else {
        // queen returns to centre
        const q = cur.coins.find((c) => c.kind === 'queen')!;
        q.gone = false; q.x = W / 2; q.y = H / 2; q.vx = 0; q.vy = 0;
        cur.queenBy = -1; cur.needCover = false;
        cur.msg = '👑 Queen not covered — she returns to the centre!';
      }
    } else if (pts > 0 && !foul) {
      cur.msg = `${cur.turn === 0 ? '✅ You' : '🤖 CPU'} pocketed for ${pts} — shoot again!`;
      sfx.score();
    } else if (!foul) cur.msg = cur.turn === 0 ? 'No pocket — CPU turn.' : 'CPU missed — your turn!';
    const left = cur.coins.filter((c) => c.kind !== 'striker' && !c.gone).length;
    if (left === 0 || (left === 1 && cur.queenBy !== -1 && !cur.needCover)) {
      cur.phase = 'over';
      if (cur.queenBy !== -1 && !cur.needCover) { /* queen already paid */ }
      submit(cur.you);
      cur.msg = cur.you > cur.cpu ? `🏆 You win ${cur.you}–${cur.cpu}!` : cur.you === cur.cpu ? `🤝 Draw ${cur.you}–${cur.cpu}!` : `🤖 CPU wins ${cur.cpu}–${cur.you}.`;
      (cur.you >= cur.cpu ? sfx.win : sfx.over)();
      sync(); return;
    }
    if (!(pts > 0 || queenNow) || foul) cur.turn = cur.turn === 0 ? 1 : 0;
    resetStriker(cur);
    cur.phase = 'aim';
    sync();
    if (cur.turn === 1) setTimeout(cpuShoot, 900);
  };
  const shoot = (vx: number, vy: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'aim') return;
    const st = striker(cur);
    st.vx = vx; st.vy = vy;
    cur.phase = 'rolling'; cur.shots++; cur.dragging = false;
    pocketedThisShot.current = [];
    sfx.click(); sync();
  };
  const cpuShoot = () => {
    const cur = sRef.current;
    if (cur.phase !== 'aim' || cur.turn !== 1) return;
    const st = striker(cur);
    const targets = cur.coins.filter((c) => c.kind !== 'striker' && !c.gone)
      .sort((a, b) => (a.kind === 'queen' ? -1 : 0) - (b.kind === 'queen' ? -1 : 0));
    const t = targets[Math.floor(Math.random() * Math.min(4, targets.length))];
    if (!t) return;
    // aim coin toward nearest pocket, striker at ghost position
    const pocket = [...POCKETS].sort((a, b) => Math.hypot(a[0] - t.x, a[1] - t.y) - Math.hypot(b[0] - t.x, b[1] - t.y))[0];
    const ang = Math.atan2(pocket[1] - t.y, pocket[0] - t.x);
    const gx = t.x - Math.cos(ang) * (R + SR), gy = t.y - Math.sin(ang) * (R + SR);
    const err = (Math.random() - 0.5) * 0.09;
    const a2 = Math.atan2(gy - st.y, gx - st.x) + err;
    const power = 620 + Math.random() * 220;
    shoot(Math.cos(a2) * power, Math.sin(a2) * power);
  };
  useRaf(s.phase === 'rolling', (dt) => {
    const cur = sRef.current;
    let moving = false;
    for (const c of cur.coins) {
      if (c.gone) continue;
      c.x += c.vx * dt; c.y += c.vy * dt;
      c.vx *= Math.pow(0.32, dt); c.vy *= Math.pow(0.32, dt);
      if (Math.hypot(c.vx, c.vy) < 9) { c.vx = 0; c.vy = 0; } else moving = true;
      const r = c.kind === 'striker' ? SR : R;
      if (c.x < 26 + r) { c.x = 26 + r; c.vx = Math.abs(c.vx) * 0.82; }
      if (c.x > W - 26 - r) { c.x = W - 26 - r; c.vx = -Math.abs(c.vx) * 0.82; }
      if (c.y < 26 + r) { c.y = 26 + r; c.vy = Math.abs(c.vy) * 0.82; }
      if (c.y > H - 26 - r) { c.y = H - 26 - r; c.vy = -Math.abs(c.vy) * 0.82; }
      for (const [px, py] of POCKETS) {
        if (Math.hypot(c.x - px, c.y - py) < 30) {
          c.gone = true; c.vx = 0; c.vy = 0;
          if (c.kind !== 'striker') pocketedThisShot.current.push(c);
          sfx.score();
        }
      }
    }
    // collisions
    const alive = cur.coins.filter((c) => !c.gone);
    for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i], b = alive[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy), min = (a.kind === 'striker' ? SR : R) + (b.kind === 'striker' ? SR : R);
      if (d > 0 && d < min) {
        const nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
        const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const imp = -vn * 0.92;
          a.vx -= imp * nx; a.vy -= imp * ny; b.vx += imp * nx; b.vy += imp * ny;
          moving = true;
        }
      }
    }
    draw();
    if (!moving) settle(cur);
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#92400e'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#f5deb3'; g.beginPath(); g.roundRect(18, 18, W - 36, H - 36, 18); g.fill();
    g.strokeStyle = '#b45309'; g.lineWidth = 3;
    g.beginPath(); g.arc(W / 2, H / 2, 92, 0, 7); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, 30, 0, 7); g.stroke();
    g.strokeRect(84, 62, W - 168, 44); g.strokeRect(84, H - 106, W - 168, 44);
    for (const [px, py] of POCKETS) { g.fillStyle = '#1c0a00'; g.beginPath(); g.arc(px, py, 27, 0, 7); g.fill(); g.strokeStyle = '#f59e0b'; g.stroke(); }
    const st = striker(cur);
    if (cur.phase === 'aim' && cur.turn === 0 && cur.dragging) {
      g.strokeStyle = '#dc2626'; g.lineWidth = 3; g.setLineDash([7, 6]);
      g.beginPath(); g.moveTo(st.x, st.y);
      g.lineTo(st.x + (st.x - cur.aimX) * 1.6, st.y + (st.y - cur.aimY) * 1.6); g.stroke(); g.setLineDash([]);
    }
    for (const c of cur.coins) {
      if (c.gone) continue;
      const r = c.kind === 'striker' ? SR : R;
      g.beginPath(); g.arc(c.x, c.y, r, 0, 7);
      g.fillStyle = c.kind === 'queen' ? '#dc2626' : c.kind === 'white' ? '#fef3c7' : c.kind === 'black' ? '#292524' : '#f8fafc';
      g.fill(); g.strokeStyle = c.kind === 'striker' ? '#0284c7' : '#92400e'; g.lineWidth = c.kind === 'striker' ? 4 : 2; g.stroke();
      g.fillStyle = c.kind === 'black' ? '#fbbf24' : '#92400e';
      g.beginPath(); g.arc(c.x, c.y, r * 0.42, 0, 7); g.fill();
      if (c.kind === 'queen') { g.font = '15px serif'; g.fillText('👑', c.x - 8, c.y + 5); }
    }
  };
  useEffect(draw);
  const pos = (e: React.PointerEvent) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  };
  const left = s.coins.filter((c) => c.kind !== 'striker' && !c.gone).length;
  return (
    <div data-testid="carrom-board" data-phase={s.phase} data-you={s.you} data-cpu={s.cpu} data-left={left} data-shots={s.shots} data-turn={s.turn}>
      <Hud items={[['🟡 You', s.you], ['🤖 CPU', s.cpu], ['Coins left', left], ['Shots', s.shots], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { const cur = sRef.current; cur.phase = cur.phase === 'paused' ? 'aim' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[560px] touch-none rounded-2xl shadow"
        onPointerDown={(e) => { const cur = sRef.current; if (cur.phase === 'aim' && cur.turn === 0) { (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId); const p = pos(e); cur.dragging = true; cur.aimX = p.x; cur.aimY = p.y; draw(); } }}
        onPointerMove={(e) => { const cur = sRef.current; if (cur.dragging) { const p = pos(e); cur.aimX = p.x; cur.aimY = p.y; draw(); } }}
        onPointerUp={(e) => {
          const cur = sRef.current;
          if (!cur.dragging || cur.phase !== 'aim' || cur.turn !== 0) return;
          const p = pos(e); const st = striker(cur);
          const dx = st.x - p.x, dy = st.y - p.y;
          const power = Math.min(3.4, Math.hypot(dx, dy) / 62);
          if (power > 0.25) shoot(dx * power * 2.1, dy * power * 2.1);
          else { cur.dragging = false; draw(); }
        }} />
      <p className="mt-2 text-center text-xs opacity-60">Drag back from anywhere & release · white 10 · black 5 · 👑 queen 50 if covered next shot · striker in pocket = foul -10.</p>
    </div>
  );
}
