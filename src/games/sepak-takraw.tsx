import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Sepak Takraw: foot-volleyball. Keep the rattan ball up with kicks,
// set yourself, then bicycle-kick spikes over the net. First to 11.
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; vy: number;
  bx: number; by: number; bvx: number; bvy: number; touches: number; serving: boolean;
  cpuX: number; cpuTouches: number; you: number; cpu: number; rally: number; bestRally: number;
  msg: string; pointT: number; kickT: number;
}
const NET_X = 360, NET_TOP = 252, FLOOR = 420;
const fresh = (): S => ({ phase: 'ready', px: 170, py: FLOOR, vy: 0, bx: 170, by: 300, bvx: 0, bvy: 0,
  touches: 0, serving: true, cpuX: 550, cpuTouches: 0, you: 0, cpu: 0, rally: 0, bestRally: 0,
  msg: 'Your serve — press Space to toss-kick it over! Move ◀▶, jump ▲, kick Space.', pointT: 0, kickT: 0 });
export default function SepakTakraw() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('sepak-takraw');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const point = (cur: S, toYou: boolean, why: string) => {
    if (toYou) cur.you++; else cur.cpu++;
    cur.bestRally = Math.max(cur.bestRally, cur.rally);
    cur.msg = `${why} Score ${cur.you}–${cur.cpu}.`;
    if ((cur.you >= 11 || cur.cpu >= 11) && Math.abs(cur.you - cur.cpu) >= 2) {
      cur.phase = 'over';
      submit(cur.you * 100 + cur.bestRally * 15 + (cur.you > cur.cpu ? 400 : 0));
      (cur.you > cur.cpu ? sfx.win : sfx.over)();
      return;
    }
    cur.pointT = 1.15; cur.rally = 0; cur.touches = 0; cur.cpuTouches = 0;
    cur.serving = toYou;
    cur.px = 170; cur.py = FLOOR; cur.cpuX = 550;
    cur.bx = toYou ? 170 : 550; cur.by = 300; cur.bvx = 0; cur.bvy = 0;
    if (!toYou) cur.msg += ' CPU to serve…';
    sfx.score();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.kickT = Math.max(0, cur.kickT - dt);
    if (k.has('arrowleft') || k.has('a')) cur.px = Math.max(36, cur.px - dt * 300);
    if (k.has('arrowright') || k.has('d')) cur.px = Math.min(NET_X - 26, cur.px + dt * 300);
    if ((k.has('arrowup') || k.has('w')) && cur.py >= FLOOR) cur.vy = -560;
    cur.vy += 1450 * dt; cur.py = Math.min(FLOOR, cur.py + cur.vy * dt);
    if (cur.pointT > 0) {
      cur.pointT -= dt;
      if (cur.pointT <= 0 && !cur.serving) {
        cur.bvx = -255 - Math.random() * 60; cur.bvy = -430; cur.serving = false;
        cur.msg = 'CPU serves! Get under the ball and kick it up.';
      }
      draw(); sync(); return;
    }
    if (cur.serving) {
      cur.bx = cur.px; cur.by = 300 + Math.sin(performance.now() / 240) * 7;
      if (k.has(' ') || k.has('z')) {
        cur.serving = false; cur.bvx = 300; cur.bvy = -500; cur.touches = 1;
        cur.msg = 'Serve away! CPU receives…'; sfx.click();
      }
      draw(); sync(); return;
    }
    // ball physics
    cur.bvy += 880 * dt; cur.bx += cur.bvx * dt; cur.by += cur.bvy * dt;
    // net collision
    if (Math.abs(cur.bx - NET_X) < 9 && cur.by > NET_TOP) {
      cur.bvx = -cur.bvx * 0.35; cur.bx = NET_X + (cur.bvx > 0 ? 10 : -10);
      cur.msg = 'Into the net!';
    }
    // player kick
    const nearPlayer = Math.abs(cur.bx - cur.px) < 46 && Math.abs(cur.by - (cur.py - 44)) < 62;
    if (nearPlayer && (k.has(' ') || k.has('z')) && cur.kickT <= 0 && cur.bx < NET_X) {
      cur.kickT = 0.34; cur.rally++;
      const airborne = cur.py < FLOOR - 26;
      if (airborne && cur.by < 300) {
        // bicycle spike
        cur.bvx = 470; cur.bvy = 120; cur.touches = 3;
        cur.msg = '🚲 BICYCLE KICK SPIKE!'; sfx.hit();
      } else if (cur.touches < 2) {
        cur.touches++;
        cur.bvx = (NET_X - 90 - cur.bx) * 0.55; cur.bvy = -520;
        cur.msg = cur.touches === 1 ? 'Nice touch — set it up, then jump + kick to spike!' : 'Set! Jump (▲) and kick (Space) at the top!';
        sfx.click();
      } else {
        cur.touches++;
        cur.bvx = 330; cur.bvy = -455;
        cur.msg = 'Kicked over!'; sfx.click();
      }
    }
    // CPU AI
    if (cur.bx > NET_X) {
      const target = Math.max(NET_X + 40, Math.min(684, cur.bx + cur.bvx * 0.24));
      cur.cpuX += Math.sign(target - cur.cpuX) * Math.min(Math.abs(target - cur.cpuX), dt * 265);
      if (Math.abs(cur.bx - cur.cpuX) < 44 && cur.by > 250 && cur.bvy > 0 && cur.kickT <= 0) {
        cur.kickT = 0.4; cur.cpuTouches++; cur.rally++;
        if (cur.cpuTouches >= 2 || Math.random() < 0.3) {
          cur.bvx = -330 - Math.random() * 90; cur.bvy = -470; cur.cpuTouches = 0; cur.touches = 0;
          cur.msg = 'CPU kicks it back — your ball!';
        } else {
          cur.bvx = (NET_X + 110 - cur.bx) * 0.5; cur.bvy = -520;
        }
        sfx.click();
      }
    }
    // floor / out
    if (cur.by >= FLOOR - 8) {
      if (cur.bx < NET_X) point(cur, false, 'Ball down on your side. CPU point.');
      else point(cur, true, '🎉 Ball down on CPU side — your point!');
    } else if (cur.bx < -30 || cur.bx > 750) {
      point(cur, cur.bx > 750, cur.bx > 750 ? 'CPU shanks it out — your point!' : 'Out! CPU point.');
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current; const W = 720, H = 460;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#0ea5e9'); grad.addColorStop(0.72, '#bae6fd'); grad.addColorStop(0.73, '#d97706'); grad.addColorStop(1, '#92400e');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.85)';
    [[90, 60], [300, 42], [560, 66]].forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y, 52, 17, 0, 0, 7); g.ellipse(x + 34, y + 5, 38, 13, 0, 0, 7); g.fill(); });
    g.strokeStyle = '#fff'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(24, FLOOR + 6); g.lineTo(W - 24, FLOOR + 6); g.stroke();
    // net
    g.strokeStyle = '#f8fafc'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(NET_X, NET_TOP); g.lineTo(NET_X, FLOOR); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.4;
    for (let y = NET_TOP + 12; y < FLOOR; y += 16) { g.beginPath(); g.moveTo(NET_X - 7, y); g.lineTo(NET_X + 7, y); g.stroke(); }
    g.fillStyle = '#dc2626'; g.fillRect(NET_X - 8, NET_TOP - 8, 16, 10);
    g.textAlign = 'center';
    // players
    const air = cur.py < FLOOR - 10;
    g.save(); g.translate(cur.px, cur.py - 6); if (air) g.rotate(-0.7);
    g.font = '52px serif'; g.fillText('🤸', 0, 0); g.restore();
    g.font = '52px serif'; g.fillText('🏃', cur.cpuX, FLOOR - 6);
    g.font = 'bold 13px sans-serif'; g.fillStyle = '#082f49';
    g.fillText('YOU', cur.px, FLOOR + 26); g.fillText('CPU', cur.cpuX, FLOOR + 26);
    // rattan ball
    g.font = '34px serif'; g.fillText('🧶', cur.bx, cur.by + 11);
    g.strokeStyle = 'rgba(146,64,14,.65)'; g.lineWidth = 2;
    g.beginPath(); g.arc(cur.bx, cur.by, 15, 0, 7); g.stroke();
    if (cur.serving && cur.pointT <= 0) {
      g.font = 'bold 15px sans-serif'; g.fillStyle = '#082f49';
      g.fillText('SPACE to serve!', cur.px, 250);
    }
  };
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="sepak-board" data-phase={s.phase} data-you={s.you} data-cpu={s.cpu} data-rally={s.rally} data-bx={Math.round(s.bx)} data-by={Math.round(s.by)} data-px={Math.round(s.px)}>
      <Hud items={[['You', s.you], ['CPU', s.cpu], ['Rally', s.rally], ['Touches', `${s.touches}/3`], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Rematch</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {s.phase === 'over' ? `🏐 Final ${s.you}–${s.cpu} — ${s.you > s.cpu ? '🏆 Sepak champion!' : 'CPU takes the match.'} Best rally ${s.bestRally}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={720} height={460} className="w-full rounded-2xl shadow" aria-label="Sepak Takraw game canvas" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲ Jump</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🦶 Kick</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">First to 11, win by 2 · touch, set, then jump-kick the bicycle spike · no hands!</p>
    </div>
  );
}
