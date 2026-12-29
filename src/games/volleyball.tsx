import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Volleyball vs CPU (1v1 beach style): move, jump and hit — bump low balls,
// set high balls to yourself, spike at the net. Up to 3 touches per side,
// rally scoring to 11, win by 2 (cap 15). Three CPU levels.
const W = 760, H = 460, FLOOR = H - 56, NET_X = W / 2, NET_TOP = FLOOR - 168;
interface Player { x: number; y: number; vy: number; onGround: boolean }
interface State {
  you: Player; cpu: Player; ball: { x: number; y: number; vx: number; vy: number };
  phase: 'serve' | 'rally' | 'point'; server: 0 | 1; touches: number; lastSide: 0 | 1;
  score: [number, number]; timer: number; msg: string; hitCd: number; cpuHitCd: number;
}
const fresh = (): State => ({
  you: { x: 190, y: FLOOR, vy: 0, onGround: true },
  cpu: { x: W - 190, y: FLOOR, vy: 0, onGround: true },
  ball: { x: 150, y: FLOOR - 150, vx: 0, vy: 0 },
  phase: 'serve', server: 0, touches: 0, lastSide: 0,
  score: [0, 0], timer: 0, msg: 'Your serve — press Space to serve!', hitCd: 0, cpuHitCd: 0,
});

export default function Volleyball() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [level, setLevel] = useState(1);
  const [hud, setHud] = useState({ you: 0, cpu: 0, msg: '' });
  const { best, submit } = useHighScore('volleyball-wins');
  const winsRef = useRef(best);
  const levelRef = useRef(level);
  levelRef.current = level;

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    keysRef.current.add(k);
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    const cpuSpeed = [235, 300, 365][levelRef.current];
    const cpuError = [46, 28, 14][levelRef.current];
    s.hitCd -= dt; s.cpuHitCd -= dt;

    const movePlayer = (p: Player, dir: number, speed: number, minX: number, maxX: number) => {
      p.x = Math.max(minX, Math.min(maxX, p.x + dir * speed * dt));
    };
    const jumpPhysics = (p: Player) => {
      if (!p.onGround) {
        p.vy += 1500 * dt;
        p.y += p.vy * dt;
        if (p.y >= FLOOR) { p.y = FLOOR; p.vy = 0; p.onGround = true; }
      }
    };

    // Your movement
    if (keys.has('arrowleft') || keys.has('a')) movePlayer(s.you, -1, 340, 36, NET_X - 26);
    if (keys.has('arrowright') || keys.has('d')) movePlayer(s.you, 1, 340, 36, NET_X - 26);
    if ((keys.has('arrowup') || keys.has('w')) && s.you.onGround) { s.you.vy = -720; s.you.onGround = false; }
    jumpPhysics(s.you);
    jumpPhysics(s.cpu);

    const resetForServe = (server: 0 | 1) => {
      s.server = server; s.phase = 'serve'; s.touches = 0; s.lastSide = server;
      s.you.x = server === 0 ? 130 : 210; s.cpu.x = server === 1 ? W - 130 : W - 210;
      s.ball = server === 0
        ? { x: s.you.x + 18, y: FLOOR - 150, vx: 0, vy: 0 }
        : { x: s.cpu.x - 18, y: FLOOR - 150, vx: 0, vy: 0 };
      s.msg = server === 0 ? 'Your serve — press Space to serve!' : 'CPU serving… get ready!';
      s.timer = server === 1 ? 1.1 : 0;
    };

    const awardPoint = (winner: 0 | 1, why: string) => {
      s.score[winner]++;
      s.phase = 'point'; s.timer = 1.5;
      const [a, b] = s.score;
      const matchOver = (a >= 11 || b >= 11) && (Math.abs(a - b) >= 2 || a === 15 || b === 15);
      s.msg = `${why} ${winner === 0 ? 'Point to you!' : 'Point to CPU.'} ${a}–${b}`;
      if (matchOver) {
        if (a > b) { winsRef.current += 1; submit(winsRef.current); sfx.win(); }
        else sfx.over();
        s.msg = a > b ? `🏆 You win ${a}–${b}!` : `CPU wins ${b}–${a}.`;
        setPhase('over');
      } else if (winner === 0) sfx.score(); else sfx.hit();
      s.server = winner;
    };

    // Serve
    if (s.phase === 'serve') {
      if (s.server === 0) {
        s.ball.x = s.you.x + 18; s.ball.y = s.you.y - 150;
        if (keys.has(' ') || keys.has('z')) {
          s.phase = 'rally'; s.touches = 1; s.lastSide = 0;
          const power = 430 + Math.random() * 60;
          s.ball.vx = power; s.ball.vy = -430;
          s.msg = 'Served!'; sfx.click();
        }
      } else {
        s.ball.x = s.cpu.x - 18; s.ball.y = s.cpu.y - 150;
        s.timer -= dt;
        if (s.timer <= 0) {
          s.phase = 'rally'; s.touches = 1; s.lastSide = 1;
          s.ball.vx = -(410 + levelRef.current * 45 + Math.random() * 70);
          s.ball.vy = -420 - Math.random() * 50;
          s.msg = 'CPU serves!';
        }
      }
    } else if (s.phase === 'point') {
      s.timer -= dt;
      if (s.timer <= 0 && phase === 'playing') resetForServe(s.server);
    } else {
      // Rally physics
      s.ball.vy += 880 * dt;
      const prevX = s.ball.x;
      s.ball.x += s.ball.vx * dt;
      s.ball.y += s.ball.vy * dt;
      // Net collision
      if ((prevX - NET_X) * (s.ball.x - NET_X) <= 0 && s.ball.y > NET_TOP - 8 && Math.abs(s.ball.x - NET_X) < 16) {
        s.ball.x = prevX < NET_X ? NET_X - 16 : NET_X + 16;
        s.ball.vx = -s.ball.vx * 0.35;
        s.msg = 'Into the net!';
      }
      // Side tracking / touch reset when crossing
      const side: 0 | 1 = s.ball.x < NET_X ? 0 : 1;
      if (side !== s.lastSide && s.ball.y < NET_TOP) { s.lastSide = side; s.touches = 0; }
      // Floor = point
      if (s.ball.y >= FLOOR - 14) {
        s.ball.y = FLOOR - 14;
        const inCourt = s.ball.x > 24 && s.ball.x < W - 24;
        if (!inCourt) {
          // Out: point to the other side of whoever touched last
          awardPoint(s.lastSide === 0 ? 1 : 0, 'Out!');
        } else {
          awardPoint(side === 0 ? 1 : 0, side === 0 ? 'Ball down on your side.' : 'Ball down on CPU side!');
        }
      }
      // Walls keep ball in play area visually (out judged at floor)
      if (s.ball.x < 12) { s.ball.x = 12; s.ball.vx = Math.abs(s.ball.vx) * 0.6; }
      if (s.ball.x > W - 12) { s.ball.x = W - 12; s.ball.vx = -Math.abs(s.ball.vx) * 0.6; }
      if (s.ball.y < 16) { s.ball.y = 16; s.ball.vy = Math.abs(s.ball.vy) * 0.7; }
    }

    // Your hit
    const tryHit = () => {
      if (s.phase !== 'rally' || s.hitCd > 0) return;
      const handY = s.you.y - 92;
      const dist = Math.hypot(s.ball.x - s.you.x, s.ball.y - handY);
      if (dist > 86 || s.ball.x > NET_X + 6) return;
      if (s.lastSide !== 0) { s.lastSide = 0; s.touches = 0; }
      s.touches++;
      s.hitCd = 0.32;
      if (s.touches > 3) { awardPoint(1, 'Four touches!'); return; }
      const aim = (keys.has('arrowright') || keys.has('d')) ? 1 : (keys.has('arrowleft') || keys.has('a')) ? -1 : 0;
      if (!s.you.onGround && s.ball.y < NET_TOP + 46) {
        // Spike!
        s.ball.vx = 560 + aim * 130;
        s.ball.vy = 240 + Math.random() * 90;
        s.msg = '💥 Spike!';
        sfx.score();
      } else if (s.touches >= 3 || aim === 1) {
        // Send it over
        const targetX = NET_X + 130 + Math.random() * 190;
        const flight = 0.95;
        s.ball.vx = (targetX - s.ball.x) / flight;
        s.ball.vy = -560;
        s.msg = 'Over the net!';
        sfx.click();
      } else {
        // Bump/set to yourself, toward the net
        s.ball.vx = 95 + aim * 60;
        s.ball.vy = -600;
        s.ball.x = s.you.x + 14;
        s.msg = s.touches === 1 ? 'Bump! Set it up…' : 'Set! Spike or send it over!';
        sfx.click();
      }
    };
    if (keys.has(' ') || keys.has('z')) tryHit();

    // CPU AI
    if (s.phase === 'rally') {
      const ballComing = s.ball.x > NET_X - 30 || s.ball.vx > 0;
      let targetX = W - 200;
      if (ballComing) {
        // Predict landing spot
        let bx = s.ball.x, by = s.ball.y, bvx = s.ball.vx, bvy = s.ball.vy;
        for (let t = 0; t < 2.4; t += 0.05) {
          bvy += 880 * 0.05; bx += bvx * 0.05; by += bvy * 0.05;
          if (by >= FLOOR - 60) break;
        }
        targetX = Math.max(NET_X + 34, Math.min(W - 40, bx + (Math.random() - 0.5) * cpuError));
      }
      const dx = targetX - s.cpu.x;
      if (Math.abs(dx) > 8) movePlayer(s.cpu, Math.sign(dx), cpuSpeed, NET_X + 26, W - 36);
      // CPU jump to spike/block near net
      if (s.cpu.onGround && s.ball.x > NET_X && s.ball.x < NET_X + 120 && s.ball.y < NET_TOP + 60 && s.ball.vy > -120 && Math.abs(s.ball.x - s.cpu.x) < 70) {
        s.cpu.vy = -700; s.cpu.onGround = false;
      }
      // CPU hit
      if (s.cpuHitCd <= 0 && s.ball.x > NET_X - 6) {
        const handY = s.cpu.y - 92;
        const dist = Math.hypot(s.ball.x - s.cpu.x, s.ball.y - handY);
        if (dist < 82) {
          if (s.lastSide !== 1) { s.lastSide = 1; s.touches = 0; }
          s.touches++;
          s.cpuHitCd = 0.36;
          if (s.touches > 3) awardPoint(0, 'CPU four touches!');
          else if (!s.cpu.onGround && s.ball.y < NET_TOP + 52) {
            s.ball.vx = -(500 + levelRef.current * 70 + Math.random() * 110);
            s.ball.vy = 230 + Math.random() * 100;
            s.msg = 'CPU spikes! 💥';
            sfx.hit();
          } else if (s.touches >= 3 || Math.random() < 0.42 + levelRef.current * 0.14) {
            const targetX = 90 + Math.random() * (NET_X - 170);
            s.ball.vx = (targetX - s.ball.x) / 0.95;
            s.ball.vy = -545 - Math.random() * 40;
            s.msg = 'CPU sends it over!';
          } else {
            s.ball.vx = -85;
            s.ball.vy = -590;
            s.ball.x = s.cpu.x - 14;
            s.msg = 'CPU sets up…';
          }
        }
      }
    }

    setHud((h) => {
      const next = { you: s.score[0], cpu: s.score[1], msg: s.msg };
      return JSON.stringify(h) !== JSON.stringify(next) ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#38bdf8'); grad.addColorStop(0.7, '#bae6fd'); grad.addColorStop(1, '#fef3c7');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '44px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('☀️', 70, 56); ctx.fillText('🌴', 40, FLOOR - 60); ctx.fillText('🌴', W - 40, FLOOR - 60);
    // sand court
    ctx.fillStyle = '#fde68a'; ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(24, FLOOR + 6); ctx.lineTo(W - 24, FLOOR + 6); ctx.stroke();
    // net
    ctx.fillStyle = '#334155'; ctx.fillRect(NET_X - 4, NET_TOP, 8, FLOOR - NET_TOP);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5;
    for (let y = NET_TOP + 8; y < FLOOR; y += 14) { ctx.beginPath(); ctx.moveTo(NET_X - 3, y); ctx.lineTo(NET_X + 3, y); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.fillRect(NET_X - 6, NET_TOP - 5, 12, 8);
    // shadows
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    for (const p of [s.you, s.cpu]) { ctx.beginPath(); ctx.ellipse(p.x, FLOOR + 12, 30, 8, 0, 0, 7); ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(s.ball.x, FLOOR + 10, 14, 5, 0, 0, 7); ctx.fill();
    // players
    ctx.font = '54px serif';
    ctx.fillText('🏐', s.ball.x, s.ball.y);
    ctx.font = '58px serif';
    ctx.fillText(s.you.onGround ? '🧍' : '🤸', s.you.x, s.you.y - 42);
    ctx.fillText(s.cpu.onGround ? '🧍‍♀️' : '🤸‍♀️', s.cpu.x, s.cpu.y - 42);
    ctx.font = 'bold 14px system-ui';
    ctx.fillStyle = '#1e3a8a'; ctx.fillText('YOU', s.you.x, FLOOR + 34);
    ctx.fillStyle = '#7f1d1d'; ctx.fillText('CPU', s.cpu.x, FLOOR + 34);
    if (s.msg) {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.font = 'bold 17px system-ui';
      const w = ctx.measureText(s.msg).width + 44;
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 12, w, 36, 18); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(s.msg, W / 2, 31);
    }
  };
  useEffect(() => { draw(); }, [phase]);

  const holdBtn = (label: string, key: string, aria: string) => (
    <button type="button" aria-label={aria} className="btn-secondary !px-4 !py-3 text-lg touch-none select-none"
      onPointerDown={(e) => { e.preventDefault(); keysRef.current.add(key); }}
      onPointerUp={() => keysRef.current.delete(key)} onPointerLeave={() => keysRef.current.delete(key)}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Match wins', Math.max(best, winsRef.current)]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        {['Easy', 'Medium', 'Hard'].map((l, i) => (
          <button key={l} type="button" onClick={() => { setLevel(i); start(); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === i ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>{l}</button>
        ))}
      </div>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="volleyball-board" data-score={`${hud.you}-${hud.cpu}`}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Volleyball court. Move, jump and hit the ball over the net." />
        {(phase === 'ready' || phase === 'over') && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? hud.msg : '🏐 Volleyball'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-1">{holdBtn('◀', 'arrowleft', 'Move left')}{holdBtn('▶', 'arrowright', 'Move right')}</div>
        <div className="flex gap-1">{holdBtn('⬆ Jump', 'arrowup', 'Jump')}{holdBtn('🏐 Hit', ' ', 'Hit')}</div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">◀ ▶ move, ↑ jump, Space hits. Bump → set → spike at the net, or hold ▶ while hitting to send it over early. Max 3 touches per side. First to 11, win by 2.</p>
    </div>
  );
}
