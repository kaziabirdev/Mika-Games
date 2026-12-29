import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Badminton rally vs CPU: move, jump, and time your swing — clear, drop or
// smash depending on contact height and keys held. Shuttle drag makes it
// float and dive like the real thing. Rally scoring to 11, win by 2 (cap 15).
const W = 760, H = 420, FLOOR = H - 42, NET_X = W / 2, NET_TOP = FLOOR - 118;
interface Player { x: number; y: number; vy: number; swing: number; face: 1 | -1 }
interface State {
  you: Player; cpu: Player;
  shuttle: { x: number; y: number; vx: number; vy: number };
  server: 0 | 1; state: 'serve' | 'rally' | 'point';
  pointT: number; lastHitter: 0 | 1 | -1; message: string;
}
function fresh(server: 0 | 1 = 0): State {
  return {
    you: { x: 170, y: FLOOR, vy: 0, swing: 0, face: 1 },
    cpu: { x: W - 170, y: FLOOR, vy: 0, swing: 0, face: -1 },
    shuttle: { x: server === 0 ? 190 : W - 190, y: FLOOR - 95, vx: 0, vy: 0 },
    server, state: 'serve', pointT: 0, lastHitter: -1,
    message: server === 0 ? 'Your serve — press Space / tap Hit' : 'CPU to serve…',
  };
}

export default function Badminton() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const touchRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const [level, setLevel] = useState(2);
  const [message, setMessage] = useState('First to 11, win by 2.');
  const { best, submit } = useHighScore('badminton-wins');
  const winsRef = useRef(0);
  const scoreRef = useRef(score); scoreRef.current = score;
  const levelRef = useRef(level); levelRef.current = level;

  const start = (lv = level) => {
    setLevel(lv); levelRef.current = lv;
    stateRef.current = fresh(0); setScore([0, 0]); scoreRef.current = [0, 0];
    setMessage('Your serve — press Space / tap Hit'); setPhase('playing');
  };

  const hit = (who: 0 | 1) => {
    const s = stateRef.current;
    const p = who === 0 ? s.you : s.cpu;
    p.swing = 0.28;
    if (s.state === 'serve') {
      if (s.server !== who) return;
      const dir = who === 0 ? 1 : -1;
      s.shuttle.vx = dir * (300 + Math.random() * 40);
      s.shuttle.vy = -330;
      s.state = 'rally'; s.lastHitter = who;
      sfx.click();
      return;
    }
    if (s.state !== 'rally') return;
    const handX = p.x + p.face * 16, handY = p.y - 78;
    const dist = Math.hypot(s.shuttle.x - handX, s.shuttle.y - handY);
    if (dist > 62) return;
    // must be on own side (or just at net)
    if (who === 0 && s.shuttle.x > NET_X + 6) return;
    if (who === 1 && s.shuttle.x < NET_X - 6) return;
    const dir = who === 0 ? 1 : -1;
    const airborne = p.y < FLOOR - 26;
    const wantDrop = who === 0 && (keysRef.current.has('arrowdown') || keysRef.current.has('s'));
    const wantClear = who === 0 && (keysRef.current.has('arrowup') || keysRef.current.has('w'));
    if (airborne && s.shuttle.y < NET_TOP + 26) {
      // smash!
      const targetX = who === 0 ? NET_X + 90 + Math.random() * 210 : NET_X - 90 - Math.random() * 210;
      const t = 0.34;
      s.shuttle.vx = (targetX - s.shuttle.x) / t;
      s.shuttle.vy = (FLOOR - s.shuttle.y) / t - 120;
      s.message = who === 0 ? '💥 Smash!' : 'CPU smashes!';
      sfx.hit();
    } else if (wantDrop || (who === 1 && Math.random() < 0.22 && s.shuttle.y < NET_TOP + 60)) {
      const targetX = NET_X + dir * (34 + Math.random() * 40);
      const t = 0.85;
      s.shuttle.vx = (targetX - s.shuttle.x) / t;
      s.shuttle.vy = -210;
      s.message = who === 0 ? 'Drop shot…' : 'CPU drops it short!';
      sfx.click();
    } else {
      // clear / drive: aim deep, arc over net
      const deep = wantClear || Math.random() < 0.7;
      const targetX = who === 0
        ? (deep ? W - 70 - Math.random() * 120 : NET_X + 130 + Math.random() * 140)
        : (deep ? 70 + Math.random() * 120 : NET_X - 130 - Math.random() * 140);
      const t = deep ? 1.25 : 0.8;
      s.shuttle.vx = (targetX - s.shuttle.x) / t;
      // choose vy so shuttle clears net: simple arc
      s.shuttle.vy = deep ? -520 : -330;
      s.message = '';
      sfx.click();
    }
    s.lastHitter = who;
    setMessage(s.message);
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    keysRef.current.add(k);
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    if (k === ' ' || k === 'x') hit(0);
    if ((k === 'arrowup' || k === 'w') && phase === 'playing') {
      const s = stateRef.current;
      if (s.you.y >= FLOOR - 1) s.you.vy = -620;
    }
  }, [phase]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const awardPoint = (winner: 0 | 1, why: string) => {
    const next: [number, number] = winner === 0 ? [scoreRef.current[0] + 1, scoreRef.current[1]] : [scoreRef.current[0], scoreRef.current[1] + 1];
    setScore(next); scoreRef.current = next;
    const [a, b] = next;
    const matchOver = (a >= 11 || b >= 11) && (Math.abs(a - b) >= 2 || a === 15 || b === 15);
    setMessage(`${why} ${a}–${b}`);
    if (matchOver) {
      if (a > b) { winsRef.current += 1; submit(winsRef.current); sfx.win(); setMessage(`🏆 You win ${a}–${b}!`); }
      else { sfx.over(); setMessage(`CPU wins ${b}–${a}.`); }
      setPhase('over');
      return;
    }
    sfx.score();
    const s = fresh(winner);
    s.state = 'serve';
    stateRef.current = s;
    setMessage(`${why} ${a}–${b}. ${winner === 0 ? 'Your serve — Space / Hit' : 'CPU to serve…'}`);
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const lv = levelRef.current;
    // player movement
    const speed = 340;
    if (keysRef.current.has('arrowleft') || keysRef.current.has('a') || touchRef.current.left) s.you.x -= speed * dt;
    if (keysRef.current.has('arrowright') || keysRef.current.has('d') || touchRef.current.right) s.you.x += speed * dt;
    s.you.x = Math.max(36, Math.min(NET_X - 24, s.you.x));
    // gravity for jumps
    for (const p of [s.you, s.cpu]) {
      if (p.y < FLOOR || p.vy < 0) { p.vy += 1650 * dt; p.y += p.vy * dt; if (p.y >= FLOOR) { p.y = FLOOR; p.vy = 0; } }
      p.swing = Math.max(0, p.swing - dt);
    }
    // CPU AI: track predicted landing, return home otherwise
    const cpuSpeed = [215, 275, 345][lv - 1];
    let cpuTarget = W - 180;
    if (s.state === 'rally' && s.shuttle.vx > -40 && s.lastHitter === 0) {
      // predict where shuttle crosses hittable height
      let { x, y, vx, vy } = s.shuttle;
      for (let i = 0; i < 90; i++) {
        vy += 780 * 0.016; vx *= 0.992; vy *= 0.996;
        x += vx * 0.016; y += vy * 0.016;
        if (y > FLOOR - 80 && vy > 0) break;
        if (y >= FLOOR) break;
      }
      cpuTarget = Math.max(NET_X + 30, Math.min(W - 36, x + 14));
    }
    const dx = cpuTarget - s.cpu.x;
    s.cpu.x += Math.sign(dx) * Math.min(Math.abs(dx), cpuSpeed * dt);
    s.cpu.x = Math.max(NET_X + 24, Math.min(W - 36, s.cpu.x));
    // CPU serve / hit
    if (s.state === 'serve' && s.server === 1) {
      s.pointT += dt;
      if (s.pointT > 0.9) { s.pointT = 0; hit(1); }
    }
    if (s.state === 'rally' && s.lastHitter === 0 && s.shuttle.x > NET_X) {
      const handX = s.cpu.x - 16, handY = s.cpu.y - 78;
      const dist = Math.hypot(s.shuttle.x - handX, s.shuttle.y - handY);
      const reach = [46, 56, 64][lv - 1];
      if (dist < reach) {
        if (s.shuttle.y < NET_TOP + 20 && s.cpu.y >= FLOOR - 1 && Math.random() < 0.5) s.cpu.vy = -600;
        hit(1);
      }
    }
    // shuttle physics with drag
    if (s.state === 'rally') {
      const sh = s.shuttle;
      sh.vy += 780 * dt;
      const drag = Math.exp(-0.55 * dt);
      sh.vx *= drag; sh.vy *= Math.exp(-0.18 * dt);
      const prevX = sh.x;
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      // net collision
      if ((prevX - NET_X) * (sh.x - NET_X) <= 0 && Math.abs(sh.x - NET_X) < 14 && sh.y > NET_TOP) {
        sh.x = NET_X + (prevX < NET_X ? -8 : 8);
        sh.vx = -sh.vx * 0.18; sh.vy = Math.max(sh.vy, 60);
        sfx.hit();
      }
      if (sh.y >= FLOOR - 4) {
        sh.y = FLOOR - 4;
        if (sh.x < NET_X) awardPoint(1, sh.x < 26 ? 'Out! Point CPU.' : 'Point CPU.');
        else awardPoint(0, sh.x > W - 26 ? 'CPU hits out! Point you.' : 'Point you!');
      } else if (sh.x < -30 || sh.x > W + 30) {
        awardPoint(sh.x < 0 ? 1 : 0, 'Out!');
      }
    } else if (s.state === 'serve') {
      const p = s.server === 0 ? s.you : s.cpu;
      s.shuttle.x = p.x + p.face * 22;
      s.shuttle.y = p.y - 92;
    }
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#082f49'); grad.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // court
    ctx.fillStyle = '#166534'; ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(26, FLOOR + 4); ctx.lineTo(W - 26, FLOOR + 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(26, FLOOR); ctx.lineTo(26, H); ctx.moveTo(W - 26, FLOOR); ctx.lineTo(W - 26, H); ctx.stroke();
    // net
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
    ctx.strokeRect(NET_X - 3, NET_TOP, 6, FLOOR - NET_TOP);
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1;
    for (let y = NET_TOP + 10; y < FLOOR; y += 12) { ctx.beginPath(); ctx.moveTo(NET_X - 3, y); ctx.lineTo(NET_X + 3, y); ctx.stroke(); }
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(NET_X - 4, NET_TOP - 4, 8, 6);
    // players
    const drawPlayer = (p: Player, emoji: string) => {
      ctx.font = '42px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.face < 0) ctx.scale(-1, 1);
      ctx.fillText(emoji, 0, 4);
      // racket
      const swingA = p.swing > 0 ? -1.9 + (0.28 - p.swing) * 7 : -0.7;
      const hx = 17, hy = -72;
      const rx = hx + Math.cos(swingA) * 34, ry = hy + Math.sin(swingA) * 34;
      ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(rx, ry); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(rx + Math.cos(swingA) * 11, ry + Math.sin(swingA) * 11, 13, 17, swingA, 0, 7); ctx.stroke();
      ctx.restore();
    };
    drawPlayer(s.you, '🧑');
    drawPlayer(s.cpu, '🤖');
    // shuttle
    ctx.font = '24px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏸', s.shuttle.x, s.shuttle.y);
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`You ${scoreRef.current[0]}`, 16, 26);
    ctx.textAlign = 'right';
    ctx.fillText(`${scoreRef.current[1]} CPU`, W - 16, 26);
  };
  useEffect(() => { draw(); }, [phase, score]);

  const holdBtn = (side: 'left' | 'right', label: string) => (
    <button type="button" aria-label={`Move ${label}`} className="btn-secondary !px-4 !py-2.5 text-lg select-none"
      onPointerDown={(e) => { e.preventDefault(); touchRef.current[side] = true; }}
      onPointerUp={() => { touchRef.current[side] = false; }}
      onPointerLeave={() => { touchRef.current[side] = false; }}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['You', score[0]], ['CPU', score[1]], ['Wins', Math.max(best, winsRef.current)]]}>
        {[1, 2, 3].map((l) => (
          <button key={l} type="button" className={`${level === l ? 'btn-primary' : 'btn-secondary'} !px-3 !py-2`} onClick={() => start(l)}>{['Easy', 'Medium', 'Hard'][l - 1]}</button>
        ))}
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => start()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p data-testid="badminton-message" className="mb-3 min-h-6 text-center font-semibold" aria-live="polite">{phase === 'paused' ? 'Paused' : message}</p>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="badminton-board" data-score={`${score[0]}-${score[1]}`}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Badminton court"
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width;
            if (x < 0.33) touchRef.current.left = true;
            else if (x > 0.66) touchRef.current.right = true;
            else hit(0);
          }}
          onPointerUp={() => { touchRef.current = { left: false, right: false }; }}
          onPointerLeave={() => { touchRef.current = { left: false, right: false }; }} />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? message : '🏸 Badminton'}</p>
              <button type="button" className="btn-primary" onClick={() => start()}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        {holdBtn('left', '◀')}
        {holdBtn('right', '▶')}
        <button type="button" className="btn-secondary !px-4 !py-2.5" onClick={() => { const s = stateRef.current; if (s.you.y >= FLOOR - 1) s.you.vy = -620; }}>Jump</button>
        <button type="button" className="btn-primary !px-5 !py-2.5" onClick={() => hit(0)}>🏸 Hit</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">◀ ▶ / A D move · ↑ jump · Space hit. Jump and hit high to smash; hold ↓ while hitting for a drop shot, ↑ for a deep clear. First to 11, win by 2.</p>
    </div>
  );
}
