import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Volleyball NES: retro indoor 2v2. You control the highlighted
// player (auto-switches to whoever is nearest the ball), your CPU
// teammate covers the back court. Bump, set and spike with up to
// 3 touches per side. Rally scoring to 15, win by 2, best of 3 sets.
const W = 760, H = 460, FLOOR = H - 52, NET_X = W / 2, NET_TOP = FLOOR - 172;
interface P { x: number; y: number; vy: number; home: number; cpu: boolean }
interface S {
  phase: 'ready' | 'serve' | 'rally' | 'point' | 'paused' | 'over';
  players: P[]; // 0,1 = your team (left), 2,3 = CPU (right)
  ball: { x: number; y: number; vx: number; vy: number };
  server: number; touches: number; lastSide: number;
  score: [number, number]; sets: [number, number];
  timer: number; hitCd: number; rallies: number; spikes: number;
  msg: string; keys: Set<string>;
}
const mkPlayers = (): P[] => [
  { x: 250, y: FLOOR, vy: 0, home: 250, cpu: false },
  { x: 120, y: FLOOR, vy: 0, home: 120, cpu: true },
  { x: W - 250, y: FLOOR, vy: 0, home: W - 250, cpu: true },
  { x: W - 120, y: FLOOR, vy: 0, home: W - 120, cpu: true },
];
const fresh = (): S => ({
  phase: 'ready', players: mkPlayers(),
  ball: { x: 250, y: FLOOR - 150, vx: 0, vy: 0 },
  server: 0, touches: 0, lastSide: 0, score: [0, 0], sets: [0, 0],
  timer: 0, hitCd: 0, rallies: 0, spikes: 0, keys: new Set(),
  msg: '🏐 Volleyball NES! 2v2 indoor — Space to serve, ◀ ▶ move, ▲ jump, Space hit. First to 15, best of 3 sets!',
});
const sideOf = (i: number) => (i < 2 ? 0 : 1);

export default function VolleyballNes() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('volleyball-nes'); const s = ref.current;

  const resetRally = (cur: S) => {
    cur.players = mkPlayers();
    const srv = cur.players[cur.server];
    cur.ball = { x: srv.x, y: FLOOR - 150, vx: 0, vy: 0 };
    cur.touches = 0; cur.lastSide = sideOf(cur.server);
    cur.phase = 'serve'; cur.timer = sideOf(cur.server) === 1 ? 1.1 : 0;
    cur.msg = sideOf(cur.server) === 0 ? '🏐 Your serve — press Space!' : '🏐 CPU to serve… get ready!';
  };
  const start = () => { const cur = fresh(); ref.current = cur; resetRally(cur); sync(); };

  const hitBall = (cur: S, idx: number) => {
    const p = cur.players[idx]; const b = cur.ball;
    const side = sideOf(idx);
    if (side !== cur.lastSide) { cur.touches = 0; cur.lastSide = side; }
    cur.touches++; cur.hitCd = 0.32;
    const dir = side === 0 ? 1 : -1;
    const airborne = p.y < FLOOR - 30;
    const nearNet = Math.abs(p.x - NET_X) < 130;
    if (cur.touches >= 3 || (airborne && nearNet)) {
      // spike / send over
      b.vx = dir * (airborne ? 520 : 380);
      b.vy = airborne ? 120 : -430;
      if (airborne) { cur.spikes++; cur.msg = side === 0 ? '💥 SPIKE!' : '💥 CPU spikes — dig it!'; }
      sfx.hit();
    } else if (cur.touches === 1) {
      // bump toward teammate / up
      const mate = cur.players[side === 0 ? 1 - idx : 5 - idx];
      b.vx = (mate.x - b.x) * 1.1;
      b.vy = -560;
      sfx.click();
    } else {
      // set high near the net
      b.vx = dir * 90;
      b.vy = -640;
      sfx.click();
    }
  };

  useRaf(s.phase === 'serve' || s.phase === 'rally' || s.phase === 'point', (dt) => {
    const cur = ref.current;
    cur.hitCd -= dt;
    if (cur.phase === 'point') {
      cur.timer -= dt;
      if (cur.timer <= 0) resetRally(cur);
      draw(); sync(); return;
    }
    if (cur.phase === 'serve') {
      const srv = cur.players[cur.server];
      cur.ball.x = srv.x; cur.ball.y = FLOOR - 150 + Math.sin(performance.now() / 300) * 5;
      if (sideOf(cur.server) === 1) {
        cur.timer -= dt;
        if (cur.timer <= 0) {
          cur.ball.vx = -(400 + Math.random() * 90);
          cur.ball.vy = -520;
          cur.phase = 'rally'; cur.rallies++;
          cur.msg = '🏐 CPU serves!';
          sfx.click();
        }
      }
      draw(); sync(); return;
    }
    // rally
    const b = cur.ball;
    // controlled player = your nearest to the ball
    const controlled = Math.abs(cur.players[0].x - b.x) <= Math.abs(cur.players[1].x - b.x) ? 0 : 1;
    for (let i = 0; i < 4; i++) {
      const p = cur.players[i];
      const side = sideOf(i);
      const minX = side === 0 ? 36 : NET_X + 24;
      const maxX = side === 0 ? NET_X - 24 : W - 36;
      if (i === controlled) {
        const vx = ((cur.keys.has('arrowright') || cur.keys.has('d')) ? 1 : 0) - ((cur.keys.has('arrowleft') || cur.keys.has('a')) ? 1 : 0);
        p.x = Math.max(minX, Math.min(maxX, p.x + vx * 330 * dt));
        if ((cur.keys.has('arrowup') || cur.keys.has('w')) && p.y >= FLOOR) p.vy = -780;
      } else {
        // CPU / teammate AI: chase predicted landing on own side
        const incoming = side === 0 ? b.x < NET_X : b.x > NET_X;
        const target = incoming ? Math.max(minX, Math.min(maxX, b.x + b.vx * 0.35)) : p.home;
        const speed = i === 1 ? 240 : 265;
        p.x += Math.max(-speed * dt, Math.min(speed * dt, target - p.x));
        if (incoming && Math.abs(b.x - p.x) < 60 && b.y < FLOOR - 190 && b.vy > -100 && p.y >= FLOOR && Math.random() < 0.05) p.vy = -740;
      }
      if (p.vy !== 0 || p.y < FLOOR) {
        p.vy += 1900 * dt; p.y += p.vy * dt;
        if (p.y >= FLOOR) { p.y = FLOOR; p.vy = 0; }
      }
      // contact
      if (cur.hitCd <= 0 && Math.abs(b.x - p.x) < 42 && b.y > p.y - 118 && b.y < p.y - 6 && b.vy > -260) {
        const wantHit = i === controlled ? (cur.keys.has(' ') || b.y > p.y - 52) : true;
        if (wantHit) hitBall(cur, i);
      }
    }
    b.vy += 980 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    // net collision
    if (Math.abs(b.x - NET_X) < 12 && b.y > NET_TOP) {
      b.x = NET_X + (b.vx > 0 ? -13 : 13);
      b.vx = -b.vx * 0.35;
      sfx.hit();
    }
    if (b.x < 16) { b.x = 16; b.vx = Math.abs(b.vx) * 0.6; }
    if (b.x > W - 16) { b.x = W - 16; b.vx = -Math.abs(b.vx) * 0.6; }
    if (b.y < 18) { b.y = 18; b.vy = Math.abs(b.vy) * 0.6; }
    if (b.y >= FLOOR - 8) {
      const winnerSide = b.x < NET_X ? 1 : 0;
      cur.score[winnerSide]++;
      cur.server = winnerSide === 0 ? 0 : 2;
      cur.msg = winnerSide === 0 ? `✅ Point to you! ${cur.score[0]}–${cur.score[1]}` : `🤖 CPU point. ${cur.score[0]}–${cur.score[1]}`;
      if (winnerSide === 0) sfx.score(); else sfx.hit();
      const [a, c] = cur.score;
      if ((a >= 15 || c >= 15) && Math.abs(a - c) >= 2) {
        cur.sets[a > c ? 0 : 1]++;
        cur.score = [0, 0];
        cur.msg += ` Set to ${a > c ? 'YOU' : 'CPU'}! Sets ${cur.sets[0]}–${cur.sets[1]}.`;
        if (cur.sets[0] >= 2 || cur.sets[1] >= 2) {
          cur.phase = 'over';
          submit(cur.sets[0] * 1000 + cur.spikes * 10);
          cur.msg = cur.sets[0] >= 2 ? `🏆 MATCH WON ${cur.sets[0]}–${cur.sets[1]}! Champions!` : `🤖 CPU takes the match ${cur.sets[1]}–${cur.sets[0]}. Rematch?`;
          if (cur.sets[0] >= 2) sfx.win(); else sfx.over();
          draw(); sync(); return;
        }
      }
      cur.phase = 'point'; cur.timer = 1.4;
    }
    draw(); sync();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7c2d12'); grad.addColorStop(0.7, '#9a3412'); grad.addColorStop(1, '#431407');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '30px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 10; i++) ctx.fillText(i % 2 ? '🎉' : '👏', 50 + i * 74, 44);
    // court
    ctx.fillStyle = '#d97706'; ctx.fillRect(0, FLOOR + 6, W, H - FLOOR);
    ctx.fillStyle = '#fbbf24'; ctx.fillRect(0, FLOOR + 6, W, 5);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(30, FLOOR + 34); ctx.lineTo(W - 30, FLOOR + 34); ctx.stroke();
    // net
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(NET_X - 3, NET_TOP, 6, FLOOR - NET_TOP);
    ctx.strokeStyle = 'rgba(248,250,252,0.55)'; ctx.lineWidth = 1;
    for (let y = NET_TOP + 10; y < FLOOR; y += 14) { ctx.beginPath(); ctx.moveTo(NET_X - 3, y); ctx.lineTo(NET_X + 3, y); ctx.stroke(); }
    ctx.fillStyle = '#ef4444'; ctx.fillRect(NET_X - 5, NET_TOP - 8, 10, 10);
    const controlled = Math.abs(cur.players[0].x - cur.ball.x) <= Math.abs(cur.players[1].x - cur.ball.x) ? 0 : 1;
    const faces = ['🧑', '👩', '🤖', '👾'];
    cur.players.forEach((p, i) => {
      if (i === controlled && cur.phase === 'rally') {
        ctx.fillStyle = 'rgba(250,204,21,0.5)';
        ctx.beginPath(); ctx.ellipse(p.x, FLOOR + 16, 30, 8, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.font = '46px system-ui';
      ctx.fillText(faces[i], p.x, p.y - 34);
      ctx.font = '24px system-ui';
      ctx.fillText(i < 2 ? '🔵' : '🔴', p.x, p.y + 4);
    });
    ctx.font = '34px system-ui';
    ctx.fillText('🏐', cur.ball.x, cur.ball.y);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui';
    ctx.fillText(`YOU ${cur.score[0]}  ·  Sets ${cur.sets[0]}–${cur.sets[1]}  ·  ${cur.score[1]} CPU`, W / 2, 78);
    ctx.font = 'bold 13px system-ui';
    ctx.fillText(`Touches ${cur.touches}/3`, W / 2, 100);
  };
  useEffect(() => { draw(); }); // eslint-disable-line

  const press = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'serve' && sideOf(cur.server) === 0) {
      cur.ball.vx = 430 + Math.random() * 80;
      cur.ball.vy = -540;
      cur.phase = 'rally'; cur.rallies++;
      cur.msg = '🏐 Served! Bump, set, spike!';
      sfx.score(); sync();
    }
  };
  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', ' '].includes(k)) e.preventDefault();
    if (k === ' ' && !e.repeat) press();
    if (k === 'p') { cur.phase = cur.phase === 'paused' ? 'rally' : 'paused'; sync(); }
    cur.keys.add(k);
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const hold = (k: string, down: boolean) => {
    if (down && k === ' ') press();
    if (down) ref.current.keys.add(k); else ref.current.keys.delete(k);
  };

  return (
    <div data-testid="volleyball-nes-board" data-phase={s.phase} data-score={s.score[0]} data-cpu-score={s.score[1]}
      data-sets={s.sets[0]} data-rallies={s.rallies} data-spikes={s.spikes} data-touches={s.touches}>
      <Hud items={[['You', s.score[0]], ['CPU', s.score[1]], ['Sets', `${s.sets[0]}–${s.sets[1]}`], ['Spikes', s.spikes], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'rally'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'rally') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Volleyball NES court" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {(s.phase === 'ready' || s.phase === 'over') && (
          <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>🏐 {s.phase === 'over' ? 'Rematch' : 'Start match'} ▶</button>
        )}
        {[['◀', 'arrowleft'], ['▶', 'arrowright'], ['▲ Jump', 'arrowup'], ['🏐 Hit / Serve', ' ']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => hold(k, true)} onPointerUp={() => hold(k, false)} onPointerLeave={() => hold(k, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Yellow ring = player you control (auto-switches) · bump → set → jump + Space to spike · 3 touches max · first to 15, best of 3 sets</p>
    </div>
  );
}
