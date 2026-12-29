import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Soccer (NES-style): 5-a-side retro football. Dribble, pass, shoot,
// beat the CPU team over a 90-second match.
const W = 720, H = 440;
interface P { x: number; y: number; homeX: number; homeY: number; team: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; players: P[];
  ball: { x: number; y: number; vx: number; vy: number; owner: number };
  keys: Set<string>; goals: number; cpuGoals: number; shots: number; time: number; msg: string; flash: number;
}
function formation(): P[] {
  const mine: [number, number][] = [[60, 220], [180, 110], [180, 330], [300, 220], [250, 220]];
  const cpu: [number, number][] = [[660, 220], [540, 110], [540, 330], [430, 160], [430, 290]];
  return [...mine.map(([x, y]) => ({ x, y, homeX: x, homeY: y, team: 0 })),
    ...cpu.map(([x, y]) => ({ x, y, homeX: x, homeY: y, team: 1 }))];
}
const fresh = (): S => ({ phase: 'ready', players: formation(),
  ball: { x: 262, y: 220, vx: 0, vy: 0, owner: 4 }, keys: new Set(),
  goals: 0, cpuGoals: 0, shots: 0, time: 90, flash: 0,
  msg: '⚽ Soccer! Arrows/WASD move the ringed player, Space passes, X shoots. Score more than CPU in 90 seconds!' });

export default function SoccerNes() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('soccer-nes'); const s = ref.current;

  const resetKickoff = (cur: S, toCpu: boolean) => {
    cur.players = formation();
    cur.ball = { x: toCpu ? 458 : 262, y: 220, vx: 0, vy: 0, owner: toCpu ? 8 : 4 };
  };
  const start = () => { const cur = ref.current; Object.assign(cur, fresh()); cur.phase = 'play'; sfx.click(); sync(); };
  const controlled = (cur: S) => {
    let bi = 1, bd = 1e9;
    cur.players.forEach((p, i) => { if (p.team === 0 && i !== 0) { const d = Math.hypot(p.x - cur.ball.x, p.y - cur.ball.y); if (d < bd) { bd = d; bi = i; } } });
    return bi;
  };
  const kick = (shoot: boolean) => {
    const cur = ref.current; if (cur.phase !== 'play') return;
    const ci = controlled(cur);
    if (cur.ball.owner !== ci && Math.hypot(cur.players[ci].x - cur.ball.x, cur.players[ci].y - cur.ball.y) > 26) return;
    if (shoot) {
      const dy = (Math.random() - 0.5) * 90;
      cur.ball.vx = 520; cur.ball.vy = (220 + dy - cur.ball.y) * 1.4; cur.shots++; sfx.hit();
    } else {
      const mates = cur.players.map((p, i) => ({ p, i })).filter(({ p, i }) => p.team === 0 && i !== ci && i !== 0);
      const t = mates.sort((a, b) => Math.hypot(a.p.x - 720, a.p.y - 220) - Math.hypot(b.p.x - 720, b.p.y - 220))[0];
      const dx = t.p.x - cur.ball.x, dy = t.p.y - cur.ball.y, d = Math.hypot(dx, dy) || 1;
      cur.ball.vx = dx / d * 360; cur.ball.vy = dy / d * 360; sfx.click();
    }
    cur.ball.owner = -1;
  };
  useKeys((e) => {
    const cur = ref.current;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    cur.keys.add(e.key.toLowerCase());
    if (e.key === ' ') { if (cur.phase === 'ready' || cur.phase === 'over') start(); else kick(false); }
    if (e.key.toLowerCase() === 'x') kick(true);
    if (e.key.toLowerCase() === 'p') { cur.phase = cur.phase === 'play' ? 'paused' : cur.phase === 'paused' ? 'play' : cur.phase; sync(); }
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current; if (cur.phase !== 'play') return;
    cur.time -= dt; cur.flash = Math.max(0, cur.flash - dt);
    if (cur.time <= 0) {
      cur.phase = 'over'; cur.time = 0;
      const score = cur.goals * 500 + cur.shots * 10 + (cur.goals > cur.cpuGoals ? 1000 : 0);
      submit(score); if (cur.goals > cur.cpuGoals) sfx.win(); else sfx.over();
      cur.msg = `⏱️ Full time: You ${cur.goals}–${cur.cpuGoals} CPU — ${cur.goals > cur.cpuGoals ? '🏆 You win!' : cur.goals === cur.cpuGoals ? 'Draw!' : 'CPU wins.'} Score ${score}.`;
      sync(); return;
    }
    const ci = controlled(cur); const me = cur.players[ci];
    let mx = 0, my = 0;
    if (cur.keys.has('arrowleft') || cur.keys.has('a')) mx -= 1;
    if (cur.keys.has('arrowright') || cur.keys.has('d')) mx += 1;
    if (cur.keys.has('arrowup') || cur.keys.has('w')) my -= 1;
    if (cur.keys.has('arrowdown') || cur.keys.has('s')) my += 1;
    const ml = Math.hypot(mx, my) || 1;
    me.x = Math.max(16, Math.min(W - 16, me.x + mx / ml * 230 * dt));
    me.y = Math.max(16, Math.min(H - 16, me.y + my / ml * 230 * dt));
    // AI movement
    cur.players.forEach((p, i) => {
      if (i === ci) return;
      let tx = p.homeX + (cur.ball.x - 360) * 0.25, ty = p.homeY + (cur.ball.y - 220) * 0.2;
      const ownerTeam = cur.ball.owner >= 0 ? cur.players[cur.ball.owner].team : -1;
      if (p.team === 1 && i !== 5 && (ownerTeam !== 1 || cur.ball.owner === i)) { tx = cur.ball.x; ty = cur.ball.y; }
      if (p.team === 0 && cur.ball.owner === i) { tx = 680; ty = 220 + Math.sin(cur.time * 2 + i) * 60; }
      if (i === 0 || i === 5) { tx = p.homeX; ty = Math.max(150, Math.min(290, cur.ball.y)); }
      const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
      const sp = i === 0 || i === 5 ? 200 : p.team === 1 ? 150 : 165;
      if (d > 4) { p.x += dx / d * Math.min(sp * dt, d); p.y += dy / d * Math.min(sp * dt, d); }
      // CPU dribble/shoot
      if (cur.ball.owner === i && p.team === 1 && p.x < 190 && Math.random() < dt * 1.6) {
        cur.ball.vx = -480; cur.ball.vy = (220 + (Math.random() - 0.5) * 100 - cur.ball.y) * 1.3; cur.ball.owner = -1; sfx.hit();
      }
      if (cur.ball.owner === i && p.team === 0 && i !== ci && p.x > 560 && Math.random() < dt * 1.2) {
        cur.ball.vx = 500; cur.ball.vy = (220 - cur.ball.y) * 1.2; cur.ball.owner = -1; cur.shots++;
      }
    });
    // ball
    if (cur.ball.owner >= 0) {
      const o = cur.players[cur.ball.owner];
      cur.ball.x = o.x + (o.team === 0 ? 14 : -14); cur.ball.y = o.y + 6;
      // tackle
      cur.players.forEach((p, i) => {
        if (p.team !== o.team && i !== 0 && i !== 5 && Math.hypot(p.x - o.x, p.y - o.y) < 20 && Math.random() < dt * 2.2) cur.ball.owner = i;
      });
    } else {
      cur.ball.x += cur.ball.vx * dt; cur.ball.y += cur.ball.vy * dt;
      cur.ball.vx *= 0.985; cur.ball.vy *= 0.985;
      if (cur.ball.y < 12 || cur.ball.y > H - 12) { cur.ball.vy *= -1; cur.ball.y = Math.max(12, Math.min(H - 12, cur.ball.y)); }
      // goals
      if (cur.ball.x > W - 8 && cur.ball.y > 165 && cur.ball.y < 275) {
        cur.goals++; cur.flash = 1; sfx.win(); cur.msg = `⚽ GOAL! You ${cur.goals}–${cur.cpuGoals} CPU!`;
        resetKickoff(cur, true); sync(); return;
      }
      if (cur.ball.x < 8 && cur.ball.y > 165 && cur.ball.y < 275) {
        cur.cpuGoals++; cur.flash = 1; sfx.over(); cur.msg = `😖 CPU scores. You ${cur.goals}–${cur.cpuGoals} CPU.`;
        resetKickoff(cur, false); sync(); return;
      }
      if (cur.ball.x < 12 || cur.ball.x > W - 12) { cur.ball.vx *= -0.6; cur.ball.x = Math.max(12, Math.min(W - 12, cur.ball.x)); }
      // pickup / keeper save
      cur.players.forEach((p, i) => {
        if (Math.hypot(p.x - cur.ball.x, p.y - cur.ball.y) < 20) {
          if ((i === 0 || i === 5) && Math.hypot(cur.ball.vx, cur.ball.vy) > 260) {
            cur.ball.vx *= -0.55; cur.ball.vy = (Math.random() - 0.5) * 300; cur.msg = '🧤 Saved by the keeper!';
          } else if (Math.hypot(cur.ball.vx, cur.ball.vy) < 420) { cur.ball.owner = i; cur.ball.vx = 0; cur.ball.vy = 0; }
        }
      });
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    ctx.fillStyle = '#15803d'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    for (let i = 0; i < 8; i += 2) ctx.fillRect(i * W / 8, 0, W / 8, H);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, W - 28, H - 28);
    ctx.beginPath(); ctx.moveTo(W / 2, 14); ctx.lineTo(W / 2, H - 14); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 62, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeRect(14, 120, 90, 200); ctx.strokeRect(W - 104, 120, 90, 200);
    ctx.fillStyle = '#fff'; ctx.fillRect(2, 165, 12, 110); ctx.fillRect(W - 14, 165, 12, 110);
    const ci = controlled(cur);
    cur.players.forEach((p, i) => {
      ctx.textAlign = 'center';
      if (i === ci && cur.phase === 'play') { ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, 21, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = p.team === 0 ? '#2563eb' : '#dc2626';
      ctx.beginPath(); ctx.arc(p.x, p.y, 15, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '16px serif'; ctx.fillText(i === 0 || i === 5 ? '🧤' : '🏃', p.x, p.y + 6);
    });
    ctx.font = '20px serif'; ctx.fillText('⚽', cur.ball.x, cur.ball.y + 7);
    if (cur.flash > 0) { ctx.fillStyle = 'rgba(253,224,71,.25)'; ctx.fillRect(0, 0, W, H); }
  };
  useEffect(draw);

  return (
    <div data-testid="soccer-board" data-phase={s.phase} data-goals={s.goals} data-cpu-goals={s.cpuGoals} data-shots={s.shots} data-time={Math.ceil(s.time)}>
      <Hud items={[['You', s.goals], ['CPU', s.cpuGoals], ['⏱', Math.ceil(s.time)], ['Shots', s.shots], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; cur.phase = cur.phase === 'play' ? 'paused' : cur.phase === 'paused' ? 'play' : cur.phase; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={start}><RotateCcw size={15} /> New match</button>
      </Hud>
      <p className="mb-3 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" role="status">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Soccer pitch" className="w-full rounded-2xl shadow-lg"
        onPointerDown={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); const cur = ref.current; const me = cur.players[controlled(cur)]; me.x = (e.clientX - r.left) / r.width * W; me.y = (e.clientY - r.top) / r.height * H; }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>⚽ Kick off!</button>}
        {s.phase === 'play' && <>
          <button type="button" className="btn-secondary !px-6 !py-3" onPointerDown={() => kick(false)}>Pass</button>
          <button type="button" className="btn-primary !px-6 !py-3" onPointerDown={() => kick(true)}>Shoot!</button>
        </>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD move · Space pass · X shoot · tap pitch to move · 90-second match vs CPU</p>
    </div>
  );
}
