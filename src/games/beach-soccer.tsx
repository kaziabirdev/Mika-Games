import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Beach Soccer: 4-a-side on sand — dribble, pass, bicycle-kick volleys,
// CPU pressing and keepers, two 60-second halves.
const W = 720, H = 440;
interface P { x: number; y: number; home: [number, number]; team: number; keeper: boolean }
interface S {
  players: P[]; ball: { x: number; y: number; vx: number; vy: number; z: number; vz: number; owner: number };
  you: number; cpu: number; time: number; half: number; keys: Set<string>; msg: string; kickT: number; goalT: number;
}
function kickoff(you: number, cpu: number, time: number, half: number, msg: string): S {
  const mk = (x: number, y: number, team: number, keeper = false): P => ({ x, y, home: [x, y], team, keeper });
  return {
    players: [
      mk(46, H / 2, 0, true), mk(180, 120, 0), mk(180, 320, 0), mk(300, H / 2, 0),
      mk(W - 46, H / 2, 1, true), mk(W - 180, 120, 1), mk(W - 180, 320, 1), mk(W - 300, H / 2, 1),
    ],
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, z: 0, vz: 0, owner: -1 },
    you, cpu, time, half, keys: new Set(), msg, kickT: 0, goalT: 0,
  };
}
export default function BeachSoccer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(kickoff(0, 0, 60, 1, 'Kick off! Dribble right, Space passes, X shoots — volley airborne balls for 🚲 bicycle kicks!'));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ you: 0, cpu: 0, time: 60, half: 1 });
  const { best, submit } = useHighScore('beach-soccer');
  const start = () => { sRef.current = kickoff(0, 0, 60, 1, 'Kick off!'); setPhase('playing'); };
  const controlled = (s: S) => {
    let bestI = 1, bestD = Infinity;
    for (let i = 1; i < 4; i++) {
      const d = Math.hypot(s.players[i].x - s.ball.x, s.players[i].y - s.ball.y);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    return bestI;
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      const s = sRef.current;
      if (phaseRef.current === 'playing' && !e.repeat) {
        const me = controlled(s);
        if (e.key === ' ') {
          if (s.ball.owner === me) {
            // pass to most open teammate
            const mates = [1, 2, 3].filter((i) => i !== me);
            const target = mates.sort((a, b) => s.players[b].x - s.players[a].x)[0];
            const dx = s.players[target].x - s.ball.x, dy = s.players[target].y - s.ball.y, m = Math.hypot(dx, dy) || 1;
            s.ball.vx = dx / m * 380; s.ball.vy = dy / m * 380; s.ball.owner = -1; s.kickT = 0.25; sfx.click();
          } else if (s.ball.owner >= 5) {
            const owner = s.players[s.ball.owner];
            if (Math.hypot(owner.x - s.players[me].x, owner.y - s.players[me].y) < 46 && Math.random() < 0.75) {
              s.ball.owner = me; s.msg = '💪 Tackle won!'; sfx.score();
            }
          }
        }
        if (e.key.toLowerCase() === 'x' && (s.ball.owner === me || (s.ball.owner === -1 && Math.hypot(s.ball.x - s.players[me].x, s.ball.y - s.players[me].y) < 40))) {
          const bicycle = s.ball.z > 14;
          const aimY = H / 2 + (Math.random() - 0.5) * 90;
          const dx = W - 20 - s.ball.x, dy = aimY - s.ball.y, m = Math.hypot(dx, dy) || 1;
          const power = bicycle ? 640 : 540;
          s.ball.vx = dx / m * power; s.ball.vy = dy / m * power;
          s.ball.vz = bicycle ? 60 : 150; s.ball.owner = -1; s.kickT = 0.3;
          s.msg = bicycle ? '🚲 BICYCLE KICK!' : '💥 Shot!';
          sfx.click();
        }
      }
      s.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && phaseRef.current === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    s.time -= dt; s.kickT = Math.max(0, s.kickT - dt);
    if (s.time <= 0) {
      if (s.half === 1) {
        const k = kickoff(s.you, s.cpu, 60, 2, `Half time ${s.you}–${s.cpu}. Second half — attack right again!`);
        k.keys = s.keys; sRef.current = k; sfx.win();
      } else {
        submit(s.you * 300 + Math.max(0, s.you - s.cpu) * 200);
        setPhase('over'); (s.you > s.cpu ? sfx.win : sfx.over)();
      }
      const cur = sRef.current;
      setHud({ you: cur.you, cpu: cur.cpu, time: Math.max(0, Math.ceil(cur.time)), half: cur.half });
      draw(); return;
    }
    const me = controlled(s);
    const p = s.players[me];
    const sp = s.ball.owner === me ? 235 : 265;
    if (s.keys.has('arrowleft') || s.keys.has('a')) p.x -= sp * dt;
    if (s.keys.has('arrowright') || s.keys.has('d')) p.x += sp * dt;
    if (s.keys.has('arrowup') || s.keys.has('w')) p.y -= sp * dt;
    if (s.keys.has('arrowdown') || s.keys.has('s')) p.y += sp * dt;
    p.x = Math.max(24, Math.min(W - 24, p.x)); p.y = Math.max(24, Math.min(H - 24, p.y));
    // teammates drift to home, shifted by ball
    for (let i = 1; i < 8; i++) {
      if (i === me) continue;
      const pl = s.players[i];
      let tx = pl.home[0] + (s.ball.x - W / 2) * 0.22;
      let ty = pl.home[1] + (s.ball.y - H / 2) * 0.18;
      if (pl.team === 1) {
        if (s.ball.owner === i) { tx = 60; ty = H / 2 + Math.sin(performance.now() / 600 + i) * 70; }
        else if (s.ball.owner >= 0 && s.ball.owner < 4 && i === 7) { tx = s.ball.x; ty = s.ball.y; }
        else if (s.ball.owner === -1 && i === 7) { tx = s.ball.x; ty = s.ball.y; }
      }
      const dx = tx - pl.x, dy = ty - pl.y, m = Math.hypot(dx, dy);
      const speed = pl.team === 1 && (s.ball.owner === i || i === 7) ? 215 : 150;
      if (m > 6) { pl.x += dx / m * Math.min(m, speed * dt); pl.y += dy / m * Math.min(m, speed * dt); }
    }
    // keepers track ball y
    for (const ki of [0, 4]) {
      const k = s.players[ki];
      k.y += Math.max(-240 * dt, Math.min(240 * dt, s.ball.y - k.y));
      k.y = Math.max(H / 2 - 78, Math.min(H / 2 + 78, k.y));
    }
    // CPU shooting / passing
    if (s.ball.owner >= 5) {
      const owner = s.players[s.ball.owner];
      if (owner.x < 300 && Math.random() < dt * 1.4) {
        const dx = 16 - s.ball.x, dy = H / 2 + (Math.random() - 0.5) * 110 - s.ball.y, m = Math.hypot(dx, dy) || 1;
        s.ball.vx = dx / m * 500; s.ball.vy = dy / m * 500; s.ball.vz = 130; s.ball.owner = -1; s.kickT = 0.3;
        s.msg = 'CPU shoots!';
      } else if (Math.hypot(owner.x - p.x, owner.y - p.y) < 60 && Math.random() < dt * 1.2) {
        const mates = [5, 6, 7].filter((i) => i !== s.ball.owner);
        const target = mates[Math.floor(Math.random() * mates.length)];
        const dx = s.players[target].x - s.ball.x, dy = s.players[target].y - s.ball.y, m = Math.hypot(dx, dy) || 1;
        s.ball.vx = dx / m * 370; s.ball.vy = dy / m * 370; s.ball.owner = -1; s.kickT = 0.25;
      }
    }
    // ball physics
    const b = s.ball;
    if (b.owner >= 0) {
      const o = s.players[b.owner];
      const dir = o.team === 0 ? 1 : -1;
      b.x = o.x + dir * 18; b.y = o.y + 8; b.z = Math.max(0, b.z - 260 * dt); b.vx = 0; b.vy = 0;
    } else {
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.vx *= (1 - 0.9 * dt); b.vy *= (1 - 0.9 * dt); // sand slows the ball
      b.vz -= 520 * dt; b.z = Math.max(0, b.z + b.vz * dt);
      if (b.z === 0 && b.vz < -120) b.vz = -b.vz * 0.45;
      // pickups / saves
      if (s.kickT <= 0) {
        for (let i = 0; i < 8; i++) {
          const pl = s.players[i];
          const reach = pl.keeper ? 30 : 24;
          if (Math.hypot(pl.x - b.x, pl.y - b.y) < reach && b.z < 46) {
            if (pl.keeper && Math.hypot(b.vx, b.vy) > 330 && Math.random() < 0.55) {
              b.vx = -b.vx * 0.45; b.vy = (Math.random() - 0.5) * 320; b.vz = 170; s.kickT = 0.3;
              s.msg = pl.team === 0 ? '🧤 Your keeper saves!' : '🧤 CPU keeper saves!';
              sfx.hit();
            } else { b.owner = i; b.z = Math.min(b.z, 18); }
            break;
          }
        }
      }
      // goals / bounds
      const inMouth = Math.abs(b.y - H / 2) < 62 && b.z < 58;
      if (b.x > W - 14 && inMouth) {
        const k = kickoff(s.you + 1, s.cpu, s.time, s.half, `⚽ GOAL! You lead ${s.you + 1}–${s.cpu}.`);
        k.keys = s.keys; sRef.current = k; sfx.win();
      } else if (b.x < 14 && inMouth) {
        const k = kickoff(s.you, s.cpu + 1, s.time, s.half, `CPU scores. ${s.you}–${s.cpu + 1}.`);
        k.keys = s.keys; sRef.current = k; sfx.over();
      } else {
        if (b.x < 14 || b.x > W - 14) { b.x = Math.max(14, Math.min(W - 14, b.x)); b.vx *= -0.55; }
        if (b.y < 14 || b.y > H - 14) { b.y = Math.max(14, Math.min(H - 14, b.y)); b.vy *= -0.55; }
      }
    }
    const cur = sRef.current;
    setHud({ you: cur.you, cpu: cur.cpu, time: Math.max(0, Math.ceil(cur.time)), half: cur.half });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    g.fillStyle = '#fde68a'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fcd34d';
    for (let i = 0; i < 70; i++) g.fillRect((i * 97) % W, (i * 61) % H, 4, 3);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3;
    g.strokeRect(18, 18, W - 36, H - 36);
    g.beginPath(); g.moveTo(W / 2, 18); g.lineTo(W / 2, H - 18); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, 62, 0, 7); g.stroke();
    g.fillStyle = '#fff';
    g.fillRect(2, H / 2 - 62, 14, 124); g.fillRect(W - 16, H / 2 - 62, 14, 124);
    g.font = '26px serif'; g.textAlign = 'center';
    const me = controlled(s);
    s.players.forEach((pl, i) => {
      if (i === me && phaseRef.current === 'playing') {
        g.strokeStyle = '#0284c7'; g.lineWidth = 3;
        g.beginPath(); g.arc(pl.x, pl.y, 22, 0, 7); g.stroke();
      }
      g.fillText(pl.keeper ? '🧤' : pl.team === 0 ? '🏃' : '🏃‍♂️', pl.x, pl.y + 9);
      g.fillStyle = pl.team === 0 ? '#0284c7' : '#dc2626';
      g.beginPath(); g.arc(pl.x, pl.y - 18, 5, 0, 7); g.fill();
      g.font = '26px serif';
    });
    const b = s.ball;
    g.fillStyle = '#00000033'; g.beginPath(); g.ellipse(b.x, b.y + 10, 10, 4, 0, 0, 7); g.fill();
    g.font = `${22 + b.z * 0.12}px serif`;
    g.fillText('⚽', b.x, b.y + 8 - b.z);
  };
  const press = (k: string, d: boolean) => {
    if (d) window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    else window.dispatchEvent(new KeyboardEvent('keyup', { key: k }));
  };
  const btn = (k: string, label: string, primary = false) => (
    <button type="button" className={`${primary ? 'btn-primary' : 'btn-secondary'} min-w-0 !py-3`}
      onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
  );
  return (
    <div data-testid="beach-soccer-board" data-you={hud.you} data-cpu={hud.cpu} data-time={hud.time} data-half={hud.half}>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Half', hud.half], ['Time', `${hud.time}s`], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Kick off'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {phase === 'over' ? `🏖️ Full time: You ${hud.you}–${hud.cpu} CPU. ${hud.you > hud.cpu ? '🏆 Champions of the beach!' : hud.you === hud.cpu ? 'Honours shared.' : 'CPU takes the trophy.'}` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Beach Soccer game canvas" />
      <div className="mt-3 grid grid-cols-6 gap-2">
        {btn('ArrowLeft', '◀')}{btn('ArrowRight', '▶')}{btn('ArrowUp', '▲')}{btn('ArrowDown', '▼')}{btn(' ', 'Pass', true)}{btn('x', '⚽ Shoot', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">WASD/arrows move (ringed player) · Space pass/tackle · X shoot. Shoot airborne balls for bicycle kicks — sand slows ground passes!</p>
    </div>
  );
}
