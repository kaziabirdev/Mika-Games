import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Tennis (NES-style): top-down retro tennis vs CPU. Move to the ball,
// time your swing, aim with direction keys. First to 4 points wins a
// game (win by 2), first to 2 games wins the match.
const W = 560, H = 520;
interface S {
  phase: 'ready' | 'play' | 'paused' | 'point' | 'over';
  px: number; py: number; cx: number; cy: number;
  ball: { x: number; y: number; vx: number; vy: number; z: number; vz: number; lastHit: number; bounces: number };
  keys: Set<string>; pts: number; cpuPts: number; games: number; cpuGames: number;
  rally: number; bestRally: number; server: number; wait: number; msg: string;
}
const PT = ['0', '15', '30', '40'];
const fresh = (): S => ({ phase: 'ready', px: 280, py: 460, cx: 280, cy: 70,
  ball: { x: 280, y: 440, vx: 0, vy: 0, z: 0, vz: 0, lastHit: 0, bounces: 0 },
  keys: new Set(), pts: 0, cpuPts: 0, games: 0, cpuGames: 0, rally: 0, bestRally: 0, server: 0, wait: 0,
  msg: '🎾 Tennis! Move with arrows/WASD, swing with Space when the ball is close. Aim with ◀ ▶. First to 2 games!' });

export default function TennisNes() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('tennis-nes'); const s = ref.current;

  const serve = (cur: S) => {
    cur.px = 280; cur.py = 460; cur.cx = 280; cur.cy = 70; cur.rally = 0;
    if (cur.server === 0) cur.ball = { x: cur.px, y: cur.py - 24, vx: (Math.random() - 0.5) * 120, vy: -430, z: 30, vz: 130, lastHit: 0, bounces: 0 };
    else cur.ball = { x: cur.cx, y: cur.cy + 24, vx: (Math.random() - 0.5) * 140, vy: 400, z: 30, vz: 130, lastHit: 1, bounces: 0 };
    cur.phase = 'play';
  };
  const start = () => { const cur = ref.current; Object.assign(cur, fresh()); serve(cur); cur.msg = '🎾 Your serve — rally!'; sfx.click(); sync(); };
  const point = (cur: S, toPlayer: boolean, why: string) => {
    if (toPlayer) cur.pts++; else cur.cpuPts++;
    cur.bestRally = Math.max(cur.bestRally, cur.rally);
    sfx[toPlayer ? 'score' : 'over']();
    const gameWon = (cur.pts >= 4 || cur.cpuPts >= 4) && Math.abs(cur.pts - cur.cpuPts) >= 2;
    if (gameWon) {
      if (cur.pts > cur.cpuPts) cur.games++; else cur.cpuGames++;
      cur.pts = 0; cur.cpuPts = 0; cur.server = 1 - cur.server;
      if (cur.games >= 2 || cur.cpuGames >= 2) {
        cur.phase = 'over';
        const score = cur.games * 1000 + cur.bestRally * 50 + (cur.games > cur.cpuGames ? 1000 : 0);
        submit(score);
        cur.msg = `🏆 Match over: games ${cur.games}–${cur.cpuGames}. ${cur.games > cur.cpuGames ? 'You win the trophy!' : 'CPU takes it.'} Score ${score}.`;
        sync(); return;
      }
      cur.msg = `${why} Game! Games ${cur.games}–${cur.cpuGames}. ${cur.server === 0 ? 'Your' : 'CPU'} serve next.`;
    } else {
      cur.msg = `${why} Points ${PT[Math.min(3, cur.pts)]}–${PT[Math.min(3, cur.cpuPts)]}${cur.pts >= 3 && cur.cpuPts >= 3 ? (cur.pts === cur.cpuPts ? ' (deuce)' : ' (advantage)') : ''}.`;
    }
    cur.phase = 'point'; cur.wait = 1.1; sync();
  };
  const swing = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase !== 'play') return;
    const d = Math.hypot(cur.px - cur.ball.x, cur.py - cur.ball.y);
    if (d < 64 && cur.ball.y > H / 2 - 30) {
      let aim = 0;
      if (cur.keys.has('arrowleft') || cur.keys.has('a')) aim = -190;
      if (cur.keys.has('arrowright') || cur.keys.has('d')) aim = 190;
      const quality = 1 - d / 90;
      cur.ball.vx = aim + (cur.ball.x - cur.px) * 2.2;
      cur.ball.vy = -(400 + quality * 130);
      cur.ball.z = Math.max(cur.ball.z, 18); cur.ball.vz = 150;
      cur.ball.lastHit = 0; cur.ball.bounces = 0; cur.rally++;
      sfx.hit(); cur.msg = `🎾 Rally ${cur.rally}!`;
    } else { sfx.click(); cur.msg = '💨 Swing and a miss — get closer to the ball!'; }
    sync();
  };
  useKeys((e) => {
    const cur = ref.current;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    cur.keys.add(e.key.toLowerCase());
    if (e.key === ' ') swing();
    if (e.key.toLowerCase() === 'p') { cur.phase = cur.phase === 'play' ? 'paused' : cur.phase === 'paused' ? 'play' : cur.phase; sync(); }
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(s.phase === 'play' || s.phase === 'point', (dt) => {
    const cur = ref.current;
    if (cur.phase === 'point') { cur.wait -= dt; if (cur.wait <= 0) serve(cur); draw(); sync(); return; }
    if (cur.phase !== 'play') return;
    let mx = 0, my = 0;
    if (cur.keys.has('arrowleft') || cur.keys.has('a')) mx -= 1;
    if (cur.keys.has('arrowright') || cur.keys.has('d')) mx += 1;
    if (cur.keys.has('arrowup') || cur.keys.has('w')) my -= 1;
    if (cur.keys.has('arrowdown') || cur.keys.has('s')) my += 1;
    const ml = Math.hypot(mx, my) || 1;
    cur.px = Math.max(50, Math.min(W - 50, cur.px + mx / ml * 300 * dt));
    cur.py = Math.max(H / 2 + 24, Math.min(H - 30, cur.py + my / ml * 300 * dt));
    // CPU tracks ball when it comes over
    const tx = cur.ball.vy < 0 ? cur.ball.x + cur.ball.vx * 0.35 : 280;
    const ty = cur.ball.vy < 0 ? Math.max(56, Math.min(H / 2 - 40, cur.ball.y - 26)) : 80;
    const dx = tx - cur.cx, dy = ty - cur.cy, dd = Math.hypot(dx, dy);
    const cpuSpeed = 235 + cur.games * 12 + cur.rally * 4;
    if (dd > 3) { cur.cx += dx / dd * Math.min(cpuSpeed * dt, dd); cur.cy += dy / dd * Math.min(cpuSpeed * dt, dd); }
    if (cur.ball.vy < 0 && cur.ball.y < H / 2 && Math.hypot(cur.cx - cur.ball.x, cur.cy - cur.ball.y) < 52 && Math.random() < 0.92) {
      const targetX = cur.px < W / 2 ? W - 110 - Math.random() * 60 : 110 + Math.random() * 60;
      cur.ball.vx = (targetX - cur.ball.x) * 1.15;
      cur.ball.vy = 395 + Math.random() * 70;
      cur.ball.z = Math.max(cur.ball.z, 18); cur.ball.vz = 150;
      cur.ball.lastHit = 1; cur.ball.bounces = 0; cur.rally++; sfx.hit();
    }
    // ball physics
    const b = cur.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.z += b.vz * dt; b.vz -= 620 * dt;
    if (b.z <= 0) {
      b.z = 0; b.vz = Math.abs(b.vz) * 0.62; b.bounces++;
      const inCourt = b.x > 60 && b.x < W - 60;
      if (!inCourt) { point(cur, b.lastHit === 1, b.lastHit === 0 ? '😖 Out!' : '🎉 CPU hits out!'); draw(); return; }
      if (b.bounces >= 2) {
        const onPlayerSide = b.y > H / 2;
        point(cur, !onPlayerSide, onPlayerSide ? '😖 Double bounce on your side.' : '🎉 Winner! CPU cannot reach it.');
        draw(); return;
      }
    }
    if (b.y < -30) { point(cur, true, '🎉 Past the CPU!'); draw(); return; }
    if (b.y > H + 30) { point(cur, false, '😖 Past you!'); draw(); return; }
    if (b.x < -30 || b.x > W + 30) { point(cur, b.lastHit === 1, b.lastHit === 0 ? '😖 Wide!' : '🎉 CPU goes wide!'); draw(); return; }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    ctx.fillStyle = '#166534'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#15803d'; ctx.fillRect(60, 40, W - 120, H - 80);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.strokeRect(60, 40, W - 120, H - 80);
    ctx.beginPath(); ctx.moveTo(60, H / 2); ctx.lineTo(W - 60, H / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(130, 130); ctx.lineTo(W - 130, 130); ctx.moveTo(130, H - 130); ctx.lineTo(W - 130, H - 130); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W / 2, 130); ctx.lineTo(W / 2, H - 130); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(46, H / 2 - 5, W - 92, 10);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('CPU', W / 2, 28); ctx.fillText('YOU', W / 2, H - 12);
    ctx.font = '46px serif';
    ctx.fillText('🧑', cur.cx, cur.cy + 12);
    ctx.fillText('🏃', cur.px, cur.py + 12);
    ctx.font = '18px serif';
    ctx.fillText('🎾', cur.ball.x, cur.ball.y - cur.ball.z * 0.5);
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(cur.ball.x, cur.ball.y + 8, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
  };
  useEffect(draw);

  return (
    <div data-testid="tennis-nes-board" data-phase={s.phase} data-pts={s.pts} data-cpu-pts={s.cpuPts} data-games={s.games} data-cpu-games={s.cpuGames} data-rally={s.rally}>
      <Hud items={[['Points', `${PT[Math.min(3, s.pts)]}–${PT[Math.min(3, s.cpuPts)]}`], ['Games', `${s.games}–${s.cpuGames}`], ['Rally', s.rally], ['Best rally', s.bestRally], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; cur.phase = cur.phase === 'play' ? 'paused' : cur.phase === 'paused' ? 'play' : cur.phase; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={start}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-3 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" role="status">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Tennis court" className="mx-auto w-full max-w-[560px] rounded-2xl shadow-lg"
        onPointerMove={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); const cur = ref.current; cur.px = Math.max(50, Math.min(W - 50, (e.clientX - r.left) / r.width * W)); cur.py = Math.max(H / 2 + 24, Math.min(H - 30, (e.clientY - r.top) / r.height * H)); }}
        onPointerDown={swing} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>🎾 Start match!</button>}
        {s.phase === 'play' && <button type="button" className="btn-primary !px-10 !py-3 text-lg" onPointerDown={swing}>🎾 Swing!</button>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag to move · Space/tap swing · hold ◀ ▶ to aim · first to 2 games</p>
    </div>
  );
}
