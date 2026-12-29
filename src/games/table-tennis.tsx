import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Wind, Zap } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Table Tennis vs CPU (top-down): small paddles, a ball with real height —
// shots must clear the net and bounce on the far side. Paddle speed puts
// spin on the ball so it curves in flight; Space arms a smash, C arms a
// floating chop. First to 11, win by 2; serve alternates every 2 points
// (every point at deuce).
const W = 720, H = 440;
const TABLE = { l: 40, r: 680, t: 52, b: 388 };
const NET_X = W / 2, NET_H = 15;
const PADDLE_H = 64, PADDLE_W = 11, BALL_R = 9;
const PLAYER_X = 72, CPU_X = W - 72;
const GRAV = 620;
const CPU_PARAMS = [
  { speed: 305, error: 58, shot: 405, smashChance: 0.04, label: 'Easy' },
  { speed: 445, error: 31, shot: 465, smashChance: 0.12, label: 'Medium' },
  { speed: 590, error: 15, shot: 535, smashChance: 0.24, label: 'Hard' },
];

type Phase = 'idle' | 'serve' | 'rally' | 'point';
interface Ball { x: number; y: number; vx: number; vy: number; z: number; vz: number; spin: number; floaty: boolean }

export default function TableTennis() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [level, setLevel] = useState(2);
  const [playerScore, setPlayerScore] = useState(0);
  const [cpuScore, setCpuScore] = useState(0);
  const [rally, setRally] = useState(0);
  const [message, setMessage] = useState('First to 11, win by 2. Move with mouse, touch or ↑↓. Space = serve / smash, C = chop.');
  const { best, submit } = useHighScore('table-tennis');
  const statusRef = useRef(status); statusRef.current = status;
  const levelRef = useRef(level); levelRef.current = level;

  const st = useRef({
    phase: 'idle' as Phase, phaseT: 0, server: 'player' as 'player' | 'cpu',
    ball: { x: PLAYER_X + 24, y: H / 2, vx: 0, vy: 0, z: 26, vz: 0, spin: 0, floaty: false } as Ball,
    playerY: H / 2, playerPY: H / 2, cpuY: H / 2, cpuError: 0,
    pScore: 0, cScore: 0, rally: 0, lastHitter: 'player' as 'player' | 'cpu',
    smashArm: 0, chopArm: 0, validBounce: false, oppBounces: 0, keys: new Set<string>(), banner: '', t: 0, trail: [] as { x: number; y: number }[],
  });

  const serverFor = (p: number, c: number): 'player' | 'cpu' => {
    const total = p + c;
    const turn = p >= 10 && c >= 10 ? total : Math.floor(total / 2);
    return turn % 2 === 0 ? 'player' : 'cpu';
  };

  const setupServe = useCallback(() => {
    const s = st.current;
    s.phase = 'serve'; s.phaseT = 0; s.rally = 0; setRally(0);
    s.smashArm = 0; s.chopArm = 0; s.trail = [];
    s.server = serverFor(s.pScore, s.cScore);
    s.ball = {
      x: s.server === 'player' ? PLAYER_X + 26 : CPU_X - 26,
      y: s.server === 'player' ? s.playerY : s.cpuY,
      vx: 0, vy: 0, z: 26, vz: 0, spin: 0, floaty: false,
    };
    setMessage(s.server === 'player' ? 'Your serve — press Space or tap Serve.' : 'CPU to serve… get ready!');
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // Hall floor
    ctx.fillStyle = '#292524'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    for (let x = 0; x < W; x += 72) ctx.fillRect(x, 0, 2, H);
    // Table
    const grad = ctx.createLinearGradient(TABLE.l, 0, TABLE.r, 0);
    grad.addColorStop(0, '#1d4ed8'); grad.addColorStop(0.5, '#2563eb'); grad.addColorStop(1, '#1e40af');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.roundRect(TABLE.l, TABLE.t, TABLE.r - TABLE.l, TABLE.b - TABLE.t, 10); ctx.fill();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(TABLE.l + 3, TABLE.t + 3, TABLE.r - TABLE.l - 6, TABLE.b - TABLE.t - 6, 8); ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(TABLE.l, H / 2); ctx.lineTo(TABLE.r, H / 2); ctx.stroke(); // doubles centre line
    // Big faint scores on each half
    ctx.font = '900 92px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,.13)';
    ctx.fillText(String(s.pScore), W / 4, H / 2 + 34);
    ctx.fillText(String(s.cScore), (3 * W) / 4, H / 2 + 34);
    ctx.font = '800 15px system-ui'; ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillText('YOU', W / 4, TABLE.t + 26);
    ctx.fillText('CPU', (3 * W) / 4, TABLE.t + 26);
    // Net (mesh + top cord + posts)
    ctx.fillStyle = 'rgba(15,23,42,.55)';
    ctx.fillRect(NET_X - 3, TABLE.t - 8, 6, TABLE.b - TABLE.t + 16);
    ctx.strokeStyle = 'rgba(226,232,240,.5)'; ctx.lineWidth = 1;
    for (let y = TABLE.t - 4; y < TABLE.b + 8; y += 11) {
      ctx.beginPath(); ctx.moveTo(NET_X - 3, y); ctx.lineTo(NET_X + 3, y + 5); ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(NET_X - 4, TABLE.t - 10, 8, 5); ctx.fillRect(NET_X - 4, TABLE.b + 5, 8, 5);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(NET_X, TABLE.t - 12, 6, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(NET_X, TABLE.b + 12, 6, 0, 7); ctx.fill();
    // Serve indicator
    if (s.phase === 'serve') {
      ctx.fillStyle = '#facc15'; ctx.font = '900 16px system-ui';
      ctx.fillText(s.server === 'player' ? '● YOUR SERVE' : 'CPU SERVE ●', s.server === 'player' ? W / 4 : (3 * W) / 4, TABLE.b + 30);
    }
    // Ball trail (shows spin curve)
    ctx.fillStyle = 'rgba(251,146,60,.35)';
    s.trail.forEach((p, i) => { ctx.beginPath(); ctx.arc(p.x, p.y, 2 + i * 0.35, 0, 7); ctx.fill(); });
    // Paddles: blade + handle, glow when smash/chop armed
    const paddle = (x: number, y: number, color: string, armed: boolean) => {
      if (armed) {
        ctx.fillStyle = 'rgba(250,204,21,.4)';
        ctx.beginPath(); ctx.ellipse(x, y, 20, PADDLE_H / 2 + 12, 0, 0, 7); ctx.fill();
      }
      ctx.fillStyle = '#d6a05a';
      ctx.fillRect(x - 4, y + PADDLE_H / 2 - 4, 8, 24); // handle
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(x - PADDLE_W / 2, y - PADDLE_H / 2, PADDLE_W, PADDLE_H, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(x - PADDLE_W / 2, y - PADDLE_H / 2, PADDLE_W, PADDLE_H, 6); ctx.stroke();
    };
    paddle(PLAYER_X, s.playerY, '#dc2626', s.smashArm > 0 || s.chopArm > 0);
    paddle(CPU_X, s.cpuY, '#111827', false);
    // Ball with height: shadow stays on table, ball lifts + grows with z
    const b = s.ball;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, BALL_R * 0.9, BALL_R * 0.42, 0, 0, 7); ctx.fill();
    const lift = Math.max(0, b.z) * 0.55;
    const r = BALL_R + Math.max(0, b.z) * 0.045;
    ctx.fillStyle = '#fb923c';
    ctx.beginPath(); ctx.arc(b.x, b.y - lift, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath(); ctx.arc(b.x - r * 0.32, b.y - lift - r * 0.32, r * 0.3, 0, 7); ctx.fill();
    if (Math.abs(b.spin) > 85 && s.phase === 'rally') {
      ctx.fillStyle = '#fde68a'; ctx.font = '900 17px system-ui';
      ctx.fillText(b.spin > 0 ? '↻ spin' : '↺ spin', b.x, b.y - lift - r - 9);
    }
    if (s.phase === 'point' && s.banner) {
      ctx.font = '900 40px system-ui'; ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 7;
      ctx.strokeText(s.banner, W / 2, 96);
      ctx.fillStyle = '#fff'; ctx.fillText(s.banner, W / 2, 96);
    }
  }, []);

  useEffect(() => { draw(); }, [draw, status]);

  const endPoint = useCallback((winner: 'player' | 'cpu', reason: string) => {
    const s = st.current;
    if (winner === 'player') { s.pScore += 1; setPlayerScore(s.pScore); sfx.score(); }
    else { s.cScore += 1; setCpuScore(s.cScore); sfx.hit(); }
    s.banner = winner === 'player' ? 'Point to you!' : 'Point to CPU';
    setMessage(reason);
    const p = s.pScore, c = s.cScore;
    if ((p >= 11 || c >= 11) && Math.abs(p - c) >= 2) {
      s.phase = 'idle';
      setStatus('over');
      submit(p + (p > c ? 20 : 0));
      setMessage(p > c ? `🏆 You win ${p}–${c}! Champion of the table.` : `CPU wins ${c}–${p}. Rematch?`);
      if (p > c) sfx.win(); else sfx.over();
      return;
    }
    if (p >= 10 && c >= 10 && p === c) setMessage(`${reason} Deuce — win by 2!`);
    s.phase = 'point'; s.phaseT = 0;
  }, [submit]);

  const hitBall = useCallback((who: 'player' | 'cpu', paddleY: number, paddleVy: number) => {
    const s = st.current;
    const b = s.ball;
    const dirSign = who === 'player' ? 1 : -1;
    const offset = Math.max(-1, Math.min(1, (b.y - paddleY) / (PADDLE_H / 2)));
    s.rally += 1; setRally(s.rally);
    s.lastHitter = who;
    s.validBounce = false; s.oppBounces = 0;
    let speed: number, vz: number;
    if (who === 'player' && s.smashArm > 0) {
      speed = 815; vz = 188; b.floaty = false;
      setMessage('💥 SMASH!');
      beep(150, 0.1, 'square', 0.06);
    } else if (who === 'player' && s.chopArm > 0) {
      speed = 335; vz = 292; b.floaty = true;
      setMessage('🌀 Chop — heavy backspin, floating over…');
      beep(340, 0.09, 'triangle');
    } else if (who === 'cpu' && Math.random() < CPU_PARAMS[levelRef.current - 1].smashChance && Math.abs(b.vx) < 560) {
      speed = 760; vz = 192; b.floaty = false;
      setMessage('CPU smashes!');
      beep(150, 0.1, 'square', 0.06);
    } else {
      speed = Math.min(640, Math.max(430, Math.abs(b.vx) + 14) + (who === 'cpu' ? CPU_PARAMS[levelRef.current - 1].shot - 445 : 0));
      vz = 228 + Math.max(0, 470 - speed) * 0.55; b.floaty = false;
      beep(who === 'player' ? 620 : 520, 0.05, 'square', 0.035);
    }
    b.vx = dirSign * speed;
    // Aim: edge of paddle angles the ball; CPU aims away from the player.
    let aimVy = offset * 265 + paddleVy * 0.34;
    if (who === 'cpu') {
      const away = s.playerY < H / 2 ? 1 : -1;
      aimVy = away * (90 + Math.random() * 150) * (levelRef.current / 2);
    }
    b.vy = Math.max(-340, Math.min(340, aimVy));
    b.vz = vz;
    b.spin = Math.max(-270, Math.min(270, paddleVy * 0.85 + offset * 60));
    if (who === 'player') { s.smashArm = 0; s.chopArm = 0; }
    // CPU plans its return with an error margin (bigger vs smash/spin/chop).
    if (who === 'player') {
      const params = CPU_PARAMS[levelRef.current - 1];
      const difficultyBoost = (speed > 700 ? 1.9 : 1) * (b.floaty ? 1.5 : 1) * (1 + Math.abs(b.spin) / 320);
      s.cpuError = (Math.random() * 2 - 1) * params.error * difficultyBoost;
    }
  }, []);

  const serve = useCallback(() => {
    const s = st.current;
    if (s.phase !== 'serve') return;
    const dirSign = s.server === 'player' ? 1 : -1;
    s.ball.vx = dirSign * (298 + Math.random() * 20);
    s.ball.vy = (Math.random() * 2 - 1) * 105;
    s.ball.vz = 188;
    s.ball.z = 30;
    s.ball.spin = (Math.random() * 2 - 1) * 70;
    s.ball.floaty = false;
    s.lastHitter = s.server;
    s.validBounce = false; s.oppBounces = 0;
    s.phase = 'rally'; s.phaseT = 0;
    beep(700, 0.05, 'square', 0.03);
    if (s.server === 'player') setMessage('Serve away — watch the spin and get ready!');
  }, []);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    const params = CPU_PARAMS[levelRef.current - 1];
    s.t += dt; s.phaseT += dt;
    if (s.smashArm > 0) s.smashArm -= dt;
    if (s.chopArm > 0) s.chopArm -= dt;

    // Player paddle: keys (mouse/touch set playerY directly)
    const keySpeed = 560;
    if (s.keys.has('ArrowUp') || s.keys.has('w')) s.playerY -= keySpeed * dt;
    if (s.keys.has('ArrowDown') || s.keys.has('s')) s.playerY += keySpeed * dt;
    s.playerY = Math.max(TABLE.t + PADDLE_H / 2 - 14, Math.min(TABLE.b - PADDLE_H / 2 + 14, s.playerY));
    const playerVy = (s.playerY - s.playerPY) / Math.max(dt, 0.001);
    s.playerPY = s.playerY;

    // CPU paddle AI
    let cpuTarget = H / 2;
    if (s.phase === 'rally' && s.ball.vx > 0) {
      const timeToCpu = Math.max(0, (CPU_X - s.ball.x) / s.ball.vx);
      cpuTarget = s.ball.y + s.ball.vy * timeToCpu + 0.5 * s.ball.spin * timeToCpu * timeToCpu + s.cpuError;
    } else if (s.phase === 'serve' && s.server === 'cpu') cpuTarget = H / 2 + Math.sin(s.t * 2.2) * 60;
    const cpuStep = Math.max(-params.speed * dt, Math.min(params.speed * dt, cpuTarget - s.cpuY));
    s.cpuY += cpuStep;
    s.cpuY = Math.max(TABLE.t + PADDLE_H / 2 - 14, Math.min(TABLE.b - PADDLE_H / 2 + 14, s.cpuY));
    const cpuVy = cpuStep / Math.max(dt, 0.001);

    if (s.phase === 'serve') {
      s.ball.y = s.server === 'player' ? s.playerY : s.cpuY;
      s.ball.x = s.server === 'player' ? PLAYER_X + 26 : CPU_X - 26;
      s.ball.z = 26 + Math.abs(Math.sin(s.t * 5)) * 9;
      if (s.server === 'cpu' && s.phaseT > 1.05) serve();
    } else if (s.phase === 'rally') {
      const b = s.ball;
      const prevX = b.x;
      b.vy += b.spin * dt; // Magnus curve from spin
      b.spin *= Math.pow(0.55, dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vz -= GRAV * (b.floaty ? 0.72 : 1) * dt;
      b.z += b.vz * dt;
      s.trail.push({ x: b.x, y: b.y });
      if (s.trail.length > 9) s.trail.shift();
      // Bounce on the table
      const onTable = b.x >= TABLE.l && b.x <= TABLE.r && b.y >= TABLE.t && b.y <= TABLE.b;
      if (b.z <= 0 && b.vz < 0) {
        if (onTable) {
          b.z = 0; b.vz = -b.vz * 0.72; beep(880, 0.035, 'sine', 0.025);
          const onOpponentSide = s.lastHitter === 'player' ? b.x > NET_X : b.x < NET_X;
          if (onOpponentSide) {
            s.validBounce = true; s.oppBounces += 1;
            if (s.oppBounces >= 2) { endPoint(s.lastHitter, 'Double bounce — clean winner!'); draw(); return; }
          }
        } else if (b.z < -26) {
          // Landed off the table: a winner if it bounced on the far side
          // first, otherwise the last hitter put it out.
          if (s.validBounce) endPoint(s.lastHitter, 'Winner — past the paddle!');
          else endPoint(s.lastHitter === 'player' ? 'cpu' : 'player', 'Out! That one missed the table.');
          draw(); return;
        }
      }
      // Net fault
      if ((prevX - NET_X) * (b.x - NET_X) <= 0 && prevX !== b.x && b.z < NET_H && Math.abs(b.vx) > 0) {
        endPoint(s.lastHitter === 'player' ? 'cpu' : 'player', 'Into the net! Too low over the cord.');
        draw(); return;
      }
      // Paddle hits (crossing the paddle plane, ball low enough to reach)
      if (b.vx < 0 && prevX > PLAYER_X + PADDLE_W / 2 && b.x <= PLAYER_X + PADDLE_W / 2) {
        if (Math.abs(b.y - s.playerY) <= PADDLE_H / 2 + BALL_R && b.z < 52) {
          b.x = PLAYER_X + PADDLE_W / 2 + BALL_R;
          hitBall('player', s.playerY, playerVy);
        }
      } else if (b.vx > 0 && prevX < CPU_X - PADDLE_W / 2 && b.x >= CPU_X - PADDLE_W / 2) {
        if (Math.abs(b.y - s.cpuY) <= PADDLE_H / 2 + BALL_R && b.z < 52) {
          b.x = CPU_X - PADDLE_W / 2 - BALL_R;
          hitBall('cpu', s.cpuY, cpuVy);
        }
      }
      // Point decided by passing an end or flying wide
      if (s.phase === 'rally') {
        if (b.x < TABLE.l - 34) {
          if (s.validBounce && s.lastHitter === 'cpu') endPoint('cpu', s.rally <= 1 ? 'Ace! You never touched it.' : 'Past you! CPU takes the point.');
          else endPoint('player', 'CPU put it long — your point!');
        } else if (b.x > TABLE.r + 34) {
          if (s.validBounce && s.lastHitter === 'player') endPoint('player', s.rally <= 1 ? 'Ace! CPU never touched it. 🎉' : 'Winner past the CPU! 🎉');
          else endPoint('cpu', 'Too long — that sailed off the end.');
        } else if (b.y < TABLE.t - 56 || b.y > TABLE.b + 56) {
          if (s.validBounce) endPoint(s.lastHitter, 'Winner — angled away!');
          else endPoint(s.lastHitter === 'player' ? 'cpu' : 'player', 'Wide of the table — out!');
        }
      }
    } else if (s.phase === 'point') {
      // Let the ball settle, then next serve.
      s.ball.x += s.ball.vx * dt * 0.35;
      s.ball.y += s.ball.vy * dt * 0.35;
      if (s.phaseT > 1.15) setupServe();
    }
    draw();
  });

  const start = useCallback(() => {
    const s = st.current;
    s.pScore = 0; s.cScore = 0;
    setPlayerScore(0); setCpuScore(0);
    s.playerY = H / 2; s.cpuY = H / 2; s.banner = '';
    setStatus('playing');
    sfx.click();
    setupServe();
  }, [setupServe]);

  const action = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'ready' || statusRef.current === 'over') { start(); return; }
    if (statusRef.current !== 'playing') return;
    if (s.phase === 'serve' && s.server === 'player') serve();
    else if (s.phase === 'rally') { s.smashArm = 0.75; s.chopArm = 0; sfx.click(); }
  }, [start, serve]);

  const chop = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'playing' && s.phase === 'rally') { s.chopArm = 0.85; s.smashArm = 0; sfx.click(); }
  }, []);

  const togglePause = useCallback(() => {
    setStatus((cur) => (cur === 'playing' ? 'paused' : cur === 'paused' ? 'playing' : cur));
  }, []);

  useKeys((e) => {
    if (['ArrowUp', 'ArrowDown', 'w', 's'].includes(e.key)) { st.current.keys.add(e.key); e.preventDefault(); }
    else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) action(); }
    else if (e.code === 'KeyC') chop();
    else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    else if (e.code === 'Enter' && statusRef.current !== 'playing') start();
  }, [action, chop, togglePause, start]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    st.current.playerY = ((e.clientY - rect.top) / rect.height) * H;
  };

  const deuce = playerScore >= 10 && cpuScore >= 10;
  return (
    <div>
      <Hud items={[
        ['🔴 You', playerScore], ['⚫ CPU', cpuScore],
        ['Rally', rally], ...(deuce ? [['Deuce', 'win by 2'] as [string, string]] : []),
        ['Best', best],
      ]}>
        <select aria-label="Difficulty" value={level} onChange={(e) => setLevel(Number(e.target.value))}
          className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold dark:border-neutral-700 dark:bg-neutral-900">
          {CPU_PARAMS.map((p, i) => <option key={p.label} value={i + 1}>{p.label}</option>)}
        </select>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={togglePause}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? togglePause : start}><Play size={15} /> {status === 'over' ? 'Rematch' : status === 'paused' ? 'Resume' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="table-tennis-message" aria-live="polite">
        {status === 'paused' ? 'Paused. Press P or Resume.' : message}
      </p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="table-tennis-board"
          className="game-canvas h-auto w-full select-none rounded-2xl shadow"
          aria-label="Table tennis table — move mouse or finger up and down to control your paddle"
          onPointerMove={pointer}
          onPointerDown={(e) => { pointer(e); if (st.current.phase === 'serve') action(); }} />
        {(status === 'ready' || status === 'over' || status === 'paused') && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div className="px-4">
              <p className="text-3xl font-black">{status === 'over' ? (playerScore > cpuScore ? `🏆 ${playerScore}–${cpuScore}` : `${playerScore}–${cpuScore}`) : status === 'paused' ? 'Paused' : '🏓 Table Tennis'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? (playerScore > cpuScore ? 'You win the match!' : 'CPU wins — rematch?') : 'First to 11 · win by 2 · spin, smash & chop'}</p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={status === 'paused' ? togglePause : start}>
                <Play size={16} /> {status === 'over' ? 'Rematch' : status === 'paused' ? 'Resume' : 'Play'}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] gap-2">
        <button type="button" className="btn-primary flex-1 !py-3" aria-label="Serve or arm smash"
          onPointerDown={(e) => { e.preventDefault(); action(); }}><Zap size={17} /> Serve / Smash</button>
        <button type="button" className="btn-secondary flex-1 !py-3" aria-label="Arm chop shot"
          onPointerDown={(e) => { e.preventDefault(); chop(); }}><Wind size={17} /> Chop (backspin)</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Flick the paddle as you hit to add curving spin. Arm Smash/Chop just before contact.</p>
    </div>
  );
}
