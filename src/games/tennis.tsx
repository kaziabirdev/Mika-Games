import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Tennis vs CPU — top-down court, real tennis scoring (15/30/40, deuce,
// advantage, games). Move into position, time your swing, aim with the
// direction keys, and don't hit it out. Short match: first to 3 games.
const W = 560, H = 640;
const COURT = { left: 90, right: W - 90, top: 56, bottom: H - 56, netY: H / 2 };
interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; lastHit: 'you' | 'cpu' | null; bounces: number; targetX: number; targetY: number; live: boolean }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export default function Tennis() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    you: { x: W / 2, y: H - 96 }, cpu: { x: W / 2, y: 96 },
    ball: { x: W / 2, y: H - 110, z: 0, vx: 0, vy: 0, vz: 0, lastHit: null, bounces: 0, targetX: W / 2, targetY: 120, live: false } as Ball,
    keys: new Set<string>(), phase: 'serve' as 'serve' | 'rally' | 'point', server: 'you' as 'you' | 'cpu',
    pointT: 0, swingT: 0, cpuSwingT: 0, difficulty: 2, drag: null as { x: number; y: number } | null,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [points, setPoints] = useState<[number, number]>([0, 0]);
  const [games, setGames] = useState<[number, number]>([0, 0]);
  const [message, setMessage] = useState('Your serve — press Space / HIT to serve!');
  const [difficulty, setDifficulty] = useState(2);
  const { best, submit } = useHighScore('tennis-wins');
  const winsRef = useRef(best);
  const scoreRef = useRef({ points, games });
  scoreRef.current = { points, games };

  const pointLabel = (p: [number, number], who: 0 | 1) => {
    const labels = ['0', '15', '30', '40'];
    if (p[0] >= 3 && p[1] >= 3) {
      if (p[0] === p[1]) return '40';
      return p[who] > p[1 - who] ? 'AD' : '40';
    }
    return labels[Math.min(3, p[who])];
  };

  const setupServe = useCallback(() => {
    const s = st.current;
    s.phase = 'serve';
    s.you = { x: W / 2 - 40, y: H - 96 };
    s.cpu = { x: W / 2 + 40, y: 96 };
    const serverPos = s.server === 'you' ? s.you : s.cpu;
    s.ball = { x: serverPos.x, y: serverPos.y + (s.server === 'you' ? -16 : 16), z: 26, vx: 0, vy: 0, vz: 0, lastHit: null, bounces: 0, targetX: W / 2, targetY: 120, live: false };
    setMessage(s.server === 'you' ? 'Your serve — Space / HIT to serve!' : 'CPU to serve — get ready…');
    if (s.server === 'cpu') s.pointT = 1.1;
  }, []);

  const hitBall = useCallback((who: 'you' | 'cpu', tx: number, ty: number, speed: number, loft: number) => {
    const s = st.current; const b = s.ball;
    const dx = tx - b.x, dy = ty - b.y;
    const dist = Math.hypot(dx, dy) || 1;
    const t = dist / speed;
    b.vx = dx / t; b.vy = dy / t;
    b.vz = (0 - b.z) / t + 0.5 * 900 * t + loft;
    b.lastHit = who; b.bounces = 0; b.targetX = tx; b.targetY = ty; b.live = true;
    s.phase = 'rally';
    if (who === 'you') s.swingT = 0.25; else s.cpuSwingT = 0.25;
    sfx.click();
  }, []);

  const endPoint = useCallback((winner: 'you' | 'cpu', why: string) => {
    const s = st.current;
    if (s.phase === 'point') return;
    s.phase = 'point';
    s.ball.live = false;
    const { points: p, games: g } = scoreRef.current;
    const nextP: [number, number] = [...p] as [number, number];
    nextP[winner === 'you' ? 0 : 1] += 1;
    const gameWon = (nextP[0] >= 4 || nextP[1] >= 4) && Math.abs(nextP[0] - nextP[1]) >= 2;
    if (winner === 'you') sfx.score(); else sfx.hit();
    if (gameWon) {
      const nextG: [number, number] = [...g] as [number, number];
      nextG[nextP[0] > nextP[1] ? 0 : 1] += 1;
      setGames(nextG);
      setPoints([0, 0]);
      s.server = s.server === 'you' ? 'cpu' : 'you';
      if (nextG[0] >= 3 || nextG[1] >= 3) {
        setStatus('over');
        if (nextG[0] > nextG[1]) { winsRef.current += 1; submit(winsRef.current); sfx.win(); setMessage(`🏆 You win the match ${nextG[0]}–${nextG[1]} in games!`); }
        else { sfx.over(); setMessage(`CPU wins the match ${nextG[1]}–${nextG[0]} in games.`); }
        return;
      }
      setMessage(`${why} Game ${nextP[0] > nextP[1] ? 'to you' : 'to CPU'}! Games ${nextG[0]}–${nextG[1]}.`);
    } else {
      setPoints(nextP);
      const deuce = nextP[0] >= 3 && nextP[1] >= 3;
      setMessage(`${why} ${deuce ? (nextP[0] === nextP[1] ? 'Deuce!' : `Advantage ${nextP[0] > nextP[1] ? 'you' : 'CPU'}!`) : ''}`);
    }
    s.pointT = 1.6;
  }, [submit]);

  const serve = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'serve' || status !== 'playing') return;
    if (s.server === 'you') {
      const aimX = s.keys.has('left') ? COURT.left + 46 : s.keys.has('right') ? COURT.right - 46 : W / 2 + (Math.random() * 70 - 35);
      hitBall('you', aimX, COURT.top + 92 + Math.random() * 40, 560, 60);
      setMessage('Serve away!');
    } else {
      const err = (3 - s.difficulty) * 26;
      const tx = W / 2 + (Math.random() * 2 - 1) * (120 + err);
      hitBall('cpu', tx, COURT.bottom - 92 - Math.random() * 40, 500 + s.difficulty * 45, 60);
    }
  }, [hitBall, status]);

  const swing = useCallback(() => {
    const s = st.current;
    if (status !== 'playing') return;
    if (s.phase === 'serve' && s.server === 'you') { serve(); return; }
    if (s.phase !== 'rally') return;
    const b = s.ball;
    s.swingT = 0.25;
    const dist = Math.hypot(b.x - s.you.x, b.y - s.you.y);
    if (b.lastHit === 'cpu' && dist < 62 && b.z < 64 && b.y > COURT.netY - 30) {
      // Aim: held direction picks corner/depth; timing quality sets error.
      let tx = s.keys.has('left') ? COURT.left + 34 : s.keys.has('right') ? COURT.right - 34 : W / 2 + (s.cpu.x > W / 2 ? -110 : 110);
      let ty = s.keys.has('up') ? COURT.top + 34 : s.keys.has('down') ? COURT.top + 150 : COURT.top + 74;
      const quality = 1 - dist / 62;
      const err = (1 - quality) * 90;
      tx += (Math.random() * 2 - 1) * err;
      ty += (Math.random() * 2 - 1) * err * 0.7;
      hitBall('you', tx, ty, 520 + quality * 130, quality > 0.45 ? 30 : 95);
      setMessage(quality > 0.7 ? '🎯 Clean strike!' : 'You return it…');
    } else {
      sfx.hit();
    }
  }, [serve, hitBall, status]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#14532d'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1d6fb8'; ctx.fillRect(COURT.left - 34, COURT.top - 34, COURT.right - COURT.left + 68, COURT.bottom - COURT.top + 68);
    ctx.fillStyle = '#2563eb'; ctx.fillRect(COURT.left, COURT.top, COURT.right - COURT.left, COURT.bottom - COURT.top);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.strokeRect(COURT.left, COURT.top, COURT.right - COURT.left, COURT.bottom - COURT.top);
    ctx.beginPath();
    ctx.moveTo(COURT.left, COURT.top + 120); ctx.lineTo(COURT.right, COURT.top + 120);
    ctx.moveTo(COURT.left, COURT.bottom - 120); ctx.lineTo(COURT.right, COURT.bottom - 120);
    ctx.moveTo(W / 2, COURT.top + 120); ctx.lineTo(W / 2, COURT.bottom - 120);
    ctx.stroke();
    // net
    ctx.fillStyle = 'rgba(15,23,42,.85)'; ctx.fillRect(COURT.left - 16, COURT.netY - 5, COURT.right - COURT.left + 32, 10);
    ctx.fillStyle = '#fff'; ctx.fillRect(COURT.left - 16, COURT.netY - 6, COURT.right - COURT.left + 32, 3);
    // target marker while ball travels
    if (s.ball.live && s.ball.bounces === 0) {
      ctx.strokeStyle = 'rgba(250,204,21,.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.ball.targetX, s.ball.targetY, 13, 0, 7); ctx.stroke();
    }
    const player = (x: number, y: number, emoji: string, swingT: number, label: string) => {
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(x, y + 20, 18, 6, 0, 0, 7); ctx.fill();
      ctx.font = '36px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(emoji, x, y + 12);
      ctx.font = '20px sans-serif';
      ctx.fillText('🎾', x + (swingT > 0 ? 24 : 17), y - 6);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText(label, x, y + 36);
    };
    player(s.cpu.x, s.cpu.y, '🤖', s.cpuSwingT, 'CPU');
    player(s.you.x, s.you.y, '🧑', s.swingT, 'YOU');
    // ball + shadow
    const b = s.ball;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(b.x, b.y, 8, 3.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#d9f99d';
    ctx.beginPath(); ctx.arc(b.x, b.y - b.z, 8, 0, 7); ctx.fill();
    ctx.strokeStyle = '#65a30d'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(b.x, b.y - b.z, 8, 0.4, 2.2); ctx.stroke();
  }, []);

  const restart = useCallback(() => {
    const s = st.current;
    s.server = 'you'; s.difficulty = difficulty;
    setPoints([0, 0]); setGames([0, 0]); setStatus('ready');
    setupServe(); draw();
  }, [difficulty, setupServe, draw]);

  useEffect(() => { setupServe(); draw(); }, [setupServe, draw]);
  useEffect(() => { st.current.difficulty = difficulty; }, [difficulty]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current; const b = s.ball;
      s.swingT = Math.max(0, s.swingT - dt);
      s.cpuSwingT = Math.max(0, s.cpuSwingT - dt);
      // player movement
      const SPEED = 330;
      if (s.drag) {
        s.you.x += clamp(s.drag.x - s.you.x, -SPEED * dt, SPEED * dt);
        s.you.y += clamp(s.drag.y - s.you.y, -SPEED * dt, SPEED * dt);
      } else {
        if (s.keys.has('left')) s.you.x -= SPEED * dt;
        if (s.keys.has('right')) s.you.x += SPEED * dt;
        if (s.keys.has('up')) s.you.y -= SPEED * dt;
        if (s.keys.has('down')) s.you.y += SPEED * dt;
      }
      s.you.x = clamp(s.you.x, 34, W - 34);
      s.you.y = clamp(s.you.y, COURT.netY + 26, H - 30);
      // CPU movement: track predicted landing when ball comes its way
      const cpuSpeed = 235 + s.difficulty * 55;
      let cpuTarget = { x: W / 2, y: 96 };
      if (b.live && b.lastHit === 'you') cpuTarget = { x: clamp(b.targetX, 40, W - 40), y: clamp(b.targetY - 26, 40, COURT.netY - 40) };
      else if (s.phase === 'serve' && s.server === 'you') cpuTarget = { x: W / 2, y: 110 };
      const cdx = cpuTarget.x - s.cpu.x, cdy = cpuTarget.y - s.cpu.y;
      const cd = Math.hypot(cdx, cdy);
      if (cd > 4) {
        s.cpu.x += (cdx / cd) * Math.min(cd, cpuSpeed * dt);
        s.cpu.y += (cdy / cd) * Math.min(cd, cpuSpeed * dt);
      }
      if (s.phase === 'serve' && s.server === 'cpu') {
        s.pointT -= dt;
        if (s.pointT <= 0) serve();
      }
      if (s.phase === 'point') {
        s.pointT -= dt;
        if (s.pointT <= 0) setupServe();
      }
      if (b.live) {
        const prevY = b.y;
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.vz -= 900 * dt; b.z += b.vz * dt;
        // net fault: crossing the net too low
        if ((prevY - COURT.netY) * (b.y - COURT.netY) < 0 && b.z < 15) {
          endPoint(b.lastHit === 'you' ? 'cpu' : 'you', 'Into the net!');
        } else if (b.z <= 0 && b.vz < 0) {
          b.z = 0; b.vz = -b.vz * 0.62; b.vx *= 0.92; b.vy *= 0.92;
          b.bounces += 1;
          sfx.click();
          const inCourt = b.x >= COURT.left && b.x <= COURT.right && b.y >= COURT.top && b.y <= COURT.bottom;
          const correctSide = b.lastHit === 'you' ? b.y < COURT.netY : b.y > COURT.netY;
          if (b.bounces === 1 && (!inCourt || !correctSide)) {
            endPoint(b.lastHit === 'you' ? 'cpu' : 'you', b.lastHit === 'you' ? 'Out! Your shot misses.' : 'Out! CPU misses.');
          } else if (b.bounces >= 2) {
            endPoint(b.lastHit === 'you' ? 'you' : 'cpu', b.lastHit === 'you' ? 'Winner! 🎾' : 'CPU winner.');
          }
        }
        if (b.live && (b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40)) {
          endPoint(b.lastHit === 'you' ? 'cpu' : 'you', 'Out!');
        }
        // CPU return
        if (b.live && b.lastHit === 'you' && b.y < COURT.netY + 24) {
          const dist = Math.hypot(b.x - s.cpu.x, b.y - s.cpu.y);
          const reach = 44 + s.difficulty * 9;
          if (dist < reach && b.z < 62) {
            const err = (3 - s.difficulty) * 46 + Math.max(0, dist - 30) * 1.6;
            const tx = (s.you.x > W / 2 ? COURT.left + 52 : COURT.right - 52) + (Math.random() * 2 - 1) * err;
            const ty = COURT.bottom - 60 - Math.random() * 90 + (Math.random() * 2 - 1) * err * 0.5;
            hitBall('cpu', tx, ty, 470 + s.difficulty * 55, 40);
          }
        }
      } else if (s.phase === 'serve') {
        const serverPos = s.server === 'you' ? s.you : s.cpu;
        b.x = serverPos.x + 14; b.y = serverPos.y - 10; b.z = 30 + Math.sin(t / 180) * 7;
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, serve, setupServe, endPoint, hitBall]);

  useEffect(() => {
    const map: Record<string, string> = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' };
    const down = (e: KeyboardEvent) => {
      const k = map[e.key] ?? map[e.key.toLowerCase()];
      if (k) { st.current.keys.add(k); e.preventDefault(); }
      if (e.key === ' ') { if (!e.repeat) swing(); e.preventDefault(); }
      if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
    };
    const up = (e: KeyboardEvent) => {
      const k = map[e.key] ?? map[e.key.toLowerCase()];
      if (k) st.current.keys.delete(k);
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [swing]);

  const start = () => { if (status === 'over') restart(); setStatus('playing'); sfx.click(); };
  const pointerPos = (clientX: number, clientY: number) => {
    const cv = canvasRef.current; if (!cv) return;
    const rect = cv.getBoundingClientRect();
    st.current.drag = { x: ((clientX - rect.left) / rect.width) * W, y: ((clientY - rect.top) / rect.height) * H };
  };

  return (
    <div>
      <Hud items={[['Points', `${pointLabel(points, 0)}–${pointLabel(points, 1)}`], ['Games', `${games[0]}–${games[1]}`], ['Match wins', Math.max(best, winsRef.current)]]}>
        {[1, 2, 3].map((d) => (
          <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}
            className={`btn-secondary !px-3 !py-2 ${difficulty === d ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>
            {['Easy', 'Medium', 'Hard'][d - 1]}
          </button>
        ))}
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[560px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full touch-none rounded-2xl shadow-inner" role="img" aria-label="Tennis game board"
          data-testid="tennis-board" data-points={`${points[0]}-${points[1]}`} data-games={`${games[0]}-${games[1]}`}
          onPointerDown={(e) => pointerPos(e.clientX, e.clientY)}
          onPointerMove={(e) => { if (e.buttons) pointerPos(e.clientX, e.clientY); }}
          onPointerUp={() => { st.current.drag = null; }}
          onPointerCancel={() => { st.current.drag = null; }} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div className="px-4">
              <p className="text-2xl font-black">{status === 'over' ? message : status === 'paused' ? 'Paused' : 'Tennis'}</p>
              <p className="mt-1 text-sm opacity-85">Move to the yellow target, swing with Space. Aim corners with ◀ ▶. First to 3 games!</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <p data-testid="tennis-message" className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">{message}</p>
      <div className="mt-1 text-center sm:hidden">
        <button type="button" className="btn-primary !px-8 !py-3 text-lg" onClick={swing}>🎾 HIT</button>
        <p className="mt-1 text-xs opacity-70">Drag on the court to move</p>
      </div>
      <p className="mt-2 text-center text-sm opacity-70">Arrows/WASD move, Space swings. The yellow ring shows where the ball will bounce — get there early for a clean, accurate strike; stretch and you may spray it out. Real scoring: 15/30/40, deuce, advantage; serve alternates each game.</p>
    </div>
  );
}
