import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Snooker vs CPU: 15 reds (1 pt) alternating with colours (yellow 2, green
// 3, brown 4, blue 5, pink 6, black 7 — colours respotted while reds
// remain), then colours in order. Potting the wrong ball, potting the cue
// ball, or hitting nothing is a foul (minimum 4 points to the opponent).
// Drag back from the cue ball to aim, release to strike. Highest score
// when the table clears wins the frame.
const W = 780, H = 440, RAIL = 36, BR = 10.5;
type ColourName = 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';
const VALUES: Record<ColourName, number> = { red: 1, yellow: 2, green: 3, brown: 4, blue: 5, pink: 6, black: 7 };
const FILL: Record<ColourName, string> = { red: '#dc2626', yellow: '#facc15', green: '#16a34a', brown: '#92400e', blue: '#2563eb', pink: '#f9a8d4', black: '#171717' };
const SPOTS: Record<Exclude<ColourName, 'red'>, { x: number; y: number }> = {
  yellow: { x: 190, y: H / 2 + 62 }, green: { x: 190, y: H / 2 - 62 }, brown: { x: 190, y: H / 2 },
  blue: { x: W / 2, y: H / 2 }, pink: { x: 560, y: H / 2 }, black: { x: 688, y: H / 2 },
};
const POCKETS = [
  { x: RAIL, y: RAIL }, { x: W / 2, y: RAIL - 8 }, { x: W - RAIL, y: RAIL },
  { x: RAIL, y: H - RAIL }, { x: W / 2, y: H - RAIL + 8 }, { x: W - RAIL, y: H - RAIL },
];
interface Ball { x: number; y: number; vx: number; vy: number; kind: ColourName | 'cue'; potted: boolean }

function rack(): Ball[] {
  const balls: Ball[] = [{ x: 150, y: H / 2 + 30, vx: 0, vy: 0, kind: 'cue', potted: false }];
  (Object.keys(SPOTS) as Exclude<ColourName, 'red'>[]).forEach((kind) => {
    balls.push({ x: SPOTS[kind].x, y: SPOTS[kind].y, vx: 0, vy: 0, kind, potted: false });
  });
  let n = 0;
  for (let col = 0; col < 5; col++) {
    for (let row = 0; row <= col; row++) {
      balls.push({ x: 596 + col * (BR * 2 + 1), y: H / 2 + (row - col / 2) * (BR * 2 + 1), vx: 0, vy: 0, kind: 'red', potted: false });
      n++;
    }
  }
  void n;
  return balls;
}

export default function Snooker() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    balls: rack(), drag: null as { x: number; y: number } | null, moving: false,
    turn: 0, scores: [0, 0], breakScore: 0, onColour: false, colourOrder: 0,
    firstHit: null as string | null, pottedThisShot: [] as Ball[], cuePotted: false,
    shots: 0, cpuTimer: 0, aimAngle: 0, aimPower: 0.45, keys: new Set<string>(),
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ you: 0, cpu: 0, breakScore: 0, reds: 15, target: 'red' });
  const [level, setLevel] = useState(2);
  const [msg, setMsg] = useState('You break! Drag back from the cue ball, release to strike. Pot a red first.');
  const { best, submit } = useHighScore('snooker-frame-wins');
  const winsRef = useRef(best);
  const statusRef = useRef(status); statusRef.current = status;
  const levelRef = useRef(level); levelRef.current = level;

  const redsLeft = useCallback(() => st.current.balls.filter((b) => b.kind === 'red' && !b.potted).length, []);
  const targetKind = useCallback((): string => {
    const s = st.current;
    if (redsLeft() > 0) return s.onColour ? 'colour' : 'red';
    if (s.onColour) return 'colour';
    const order: ColourName[] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];
    const next = order.find((k) => s.balls.some((b) => b.kind === k && !b.potted));
    return next || 'none';
  }, [redsLeft]);

  const reset = useCallback(() => {
    st.current = {
      balls: rack(), drag: null, moving: false, turn: 0, scores: [0, 0], breakScore: 0,
      onColour: false, colourOrder: 0, firstHit: null, pottedThisShot: [], cuePotted: false,
      shots: 0, cpuTimer: 0, aimAngle: 0, aimPower: 0.45, keys: new Set(),
    };
    setHud({ you: 0, cpu: 0, breakScore: 0, reds: 15, target: 'red' });
    setMsg('You break! Drag back from the cue ball, release to strike. Pot a red first.');
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#451a03'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#166534';
    ctx.beginPath(); ctx.roundRect(RAIL - 14, RAIL - 14, W - (RAIL - 14) * 2, H - (RAIL - 14) * 2, 20); ctx.fill();
    ctx.fillStyle = '#15803d';
    ctx.beginPath(); ctx.roundRect(RAIL, RAIL, W - RAIL * 2, H - RAIL * 2, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(190, RAIL); ctx.lineTo(190, H - RAIL); ctx.stroke();
    ctx.beginPath(); ctx.arc(190, H / 2, 62, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    for (const spot of Object.values(SPOTS)) {
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.arc(spot.x, spot.y, 2.5, 0, 7); ctx.fill();
    }
    for (const p of POCKETS) {
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.arc(p.x, p.y, 19, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 2.5; ctx.stroke();
    }
    const cue = s.balls[0];
    const target = targetKind();
    // highlight legal target balls
    if (!s.moving && statusRef.current === 'playing') {
      for (const b of s.balls) {
        if (b.potted || b.kind === 'cue') continue;
        const legal = target === 'colour' ? b.kind !== 'red' : b.kind === target;
        if (legal) {
          ctx.strokeStyle = 'rgba(253,224,71,.9)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(b.x, b.y, BR + 4 + Math.sin(performance.now() / 200) * 1.5, 0, 7); ctx.stroke();
        }
      }
    }
    // aim guide (drag or keyboard)
    if (!s.moving && cue && !cue.potted && statusRef.current === 'playing' && s.turn === 0) {
      let ux = 0, uy = 0, power = 0;
      if (s.drag) {
        const dx = cue.x - s.drag.x, dy = cue.y - s.drag.y;
        const len = Math.hypot(dx, dy);
        if (len > 8) { ux = dx / len; uy = dy / len; power = Math.min(1, len / 220); }
      } else {
        ux = Math.cos(s.aimAngle); uy = Math.sin(s.aimAngle); power = s.aimPower;
      }
      if (ux || uy) {
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 7]);
        ctx.beginPath();
        ctx.moveTo(cue.x + ux * (BR + 3), cue.y + uy * (BR + 3));
        ctx.lineTo(cue.x + ux * (120 + power * 260), cue.y + uy * (120 + power * 260));
        ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = '#d6a35c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cue.x - ux * (BR + 12 + power * 60), cue.y - uy * (BR + 12 + power * 60));
        ctx.lineTo(cue.x - ux * (BR + 150 + power * 60), cue.y - uy * (BR + 150 + power * 60));
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(cue.x - 42, cue.y - 40, 84, 9);
        ctx.fillStyle = power > 0.8 ? '#ef4444' : power > 0.45 ? '#f59e0b' : '#22c55e';
        ctx.fillRect(cue.x - 42, cue.y - 40, 84 * power, 9);
      }
    }
    for (const b of s.balls) {
      if (b.potted) continue;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(b.x + 2, b.y + 3, BR, BR * 0.8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = b.kind === 'cue' ? '#ffffff' : FILL[b.kind];
      ctx.beginPath(); ctx.arc(b.x, b.y, BR, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath(); ctx.arc(b.x - 3.5, b.y - 3.5, 3, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`You ${s.scores[0]} — ${s.scores[1]} CPU · Break ${s.breakScore}`, 14, 24);
    ctx.textAlign = 'right';
    ctx.fillText(s.turn === 0 ? '🎱 Your turn' : '🤖 CPU turn', W - 14, 24);
    if (statusRef.current === 'ready' || statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(4,20,10,.76)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '900 42px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '🎱 SNOOKER' : s.scores[0] > s.scores[1] ? '🏆 FRAME WON!' : s.scores[0] === s.scores[1] ? '🤝 FRAME TIED' : 'CPU WINS THE FRAME', W / 2, H / 2 - 20);
      ctx.font = '600 20px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? 'Press Play — you break first!' : `You ${s.scores[0]} — ${s.scores[1]} CPU`, W / 2, H / 2 + 22);
    }
  }, [targetKind]);

  const strike = useCallback((ux: number, uy: number, power: number) => {
    const s = st.current;
    const cue = s.balls[0];
    if (s.moving || !cue || cue.potted) return;
    const speed = 180 + power * 780;
    cue.vx = ux * speed; cue.vy = uy * speed;
    s.moving = true; s.firstHit = null; s.pottedThisShot = []; s.cuePotted = false; s.shots++;
    beep(300, 0.06, 'square', 0.04);
  }, []);

  const resolveShot = useCallback(() => {
    const s = st.current;
    const target = targetKind();
    const potted = s.pottedThisShot;
    const legalPots = potted.filter((b) => (target === 'colour' ? b.kind !== 'red' : b.kind === target));
    const illegalPots = potted.filter((b) => !(target === 'colour' ? b.kind !== 'red' : b.kind === target));
    const firstHitLegal = s.firstHit !== null && (target === 'colour' ? s.firstHit !== 'red' : s.firstHit === target);
    let foul = 0;
    let note = '';
    if (s.cuePotted) { foul = Math.max(foul, 4); note = 'Cue ball potted — foul!'; }
    if (!firstHitLegal) { foul = Math.max(foul, 4, s.firstHit && s.firstHit !== 'cue' ? VALUES[s.firstHit as ColourName] || 4 : 4); note = s.firstHit ? `Hit the ${s.firstHit} first — foul!` : 'Hit nothing — foul!'; }
    if (illegalPots.length) { foul = Math.max(foul, ...illegalPots.map((b) => VALUES[b.kind as ColourName])); note = `Potted the ${illegalPots[0].kind} — foul!`; }
    // respotted colours while reds remain (or after a colour in colour phase handling below)
    const respot = (b: Ball) => {
      if (b.kind === 'red' || b.kind === 'cue') return;
      const spot = SPOTS[b.kind as Exclude<ColourName, 'red'>];
      const occupied = s.balls.some((o) => o !== b && !o.potted && Math.hypot(o.x - spot.x, o.y - spot.y) < BR * 2.2);
      b.x = spot.x + (occupied ? 30 : 0); b.y = spot.y; b.vx = 0; b.vy = 0; b.potted = false;
    };
    if (foul > 0) {
      s.scores[1 - s.turn] += foul;
      illegalPots.forEach(respot);
      legalPots.forEach((b) => { if (redsLeft() > 0 || target === 'colour') respot(b); });
      setMsg(`⚠️ ${note} ${foul} points to ${s.turn === 0 ? 'CPU' : 'you'}.`);
      sfx.hit();
      s.breakScore = 0; s.onColour = false; s.turn = 1 - s.turn;
    } else if (legalPots.length) {
      const points = legalPots.reduce((a, b) => a + VALUES[b.kind as ColourName], 0);
      s.scores[s.turn] += points; s.breakScore += points;
      setMsg(`🎯 ${s.turn === 0 ? 'You' : 'CPU'} potted ${legalPots.map((b) => b.kind).join(' + ')} (+${points})${s.breakScore >= 30 ? ` — break of ${s.breakScore}!` : ''}`);
      sfx.score();
      if (target === 'red') s.onColour = true;
      else {
        legalPots.forEach((b) => { if (redsLeft() > 0) respot(b); });
        s.onColour = false;
      }
    } else {
      setMsg(s.turn === 0 ? 'No pot — CPU to play.' : 'CPU missed — your turn.');
      s.breakScore = 0; s.onColour = false; s.turn = 1 - s.turn;
    }
    // cue ball respawn in the D
    const cue = s.balls[0];
    if (cue.potted) { cue.potted = false; cue.x = 150; cue.y = H / 2; cue.vx = 0; cue.vy = 0; }
    // frame end: only cue left (or black potted in final phase)
    const remaining = s.balls.filter((b) => b.kind !== 'cue' && !b.potted);
    if (remaining.length === 0 && statusRef.current === 'playing') {
      setStatus('over');
      if (s.scores[0] > s.scores[1]) { winsRef.current += 1; submit(winsRef.current); sfx.win(); }
      setMsg(`Frame over — You ${s.scores[0]} · CPU ${s.scores[1]}.`);
    }
    s.cpuTimer = 0.9;
    setHud({ you: s.scores[0], cpu: s.scores[1], breakScore: s.breakScore, reds: redsLeft(), target: targetKind() });
  }, [redsLeft, submit, targetKind]);

  const cpuShoot = useCallback(() => {
    const s = st.current;
    const cue = s.balls[0];
    const target = targetKind();
    const candidates = s.balls.filter((b) => !b.potted && b.kind !== 'cue' && (target === 'colour' ? b.kind !== 'red' : b.kind === target));
    if (!candidates.length) { // safety: roll toward baulk
      strike(-1, 0.15, 0.35); return;
    }
    // choose the ball/pocket combo with the best cut angle
    let bestShot: { ux: number; uy: number; power: number; quality: number } | null = null;
    for (const b of candidates) {
      for (const p of POCKETS) {
        const gx = b.x - ((p.x - b.x) / (Math.hypot(p.x - b.x, p.y - b.y) || 1)) * BR * 2;
        const gy = b.y - ((p.y - b.y) / (Math.hypot(p.x - b.x, p.y - b.y) || 1)) * BR * 2;
        const dx = gx - cue.x, dy = gy - cue.y;
        const dist = Math.hypot(dx, dy) || 1;
        const toPocket = Math.hypot(p.x - b.x, p.y - b.y);
        const quality = dist + toPocket * 1.4;
        if (!bestShot || quality < bestShot.quality) {
          bestShot = { ux: dx / dist, uy: dy / dist, power: Math.min(0.92, 0.34 + (dist + toPocket) / 1150), quality };
        }
      }
    }
    if (!bestShot) return;
    const err = (levelRef.current === 1 ? 0.045 : levelRef.current === 2 ? 0.026 : 0.013) * (Math.random() * 2 - 1);
    const a = Math.atan2(bestShot.uy, bestShot.ux) + err;
    strike(Math.cos(a), Math.sin(a), bestShot.power * (0.92 + Math.random() * 0.16));
  }, [strike, targetKind]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    // keyboard aim
    if (!s.moving && s.turn === 0) {
      if (s.keys.has('ArrowLeft')) s.aimAngle -= dt * 1.4;
      if (s.keys.has('ArrowRight')) s.aimAngle += dt * 1.4;
      if (s.keys.has('ArrowUp')) s.aimPower = Math.min(1, s.aimPower + dt * 0.7);
      if (s.keys.has('ArrowDown')) s.aimPower = Math.max(0.08, s.aimPower - dt * 0.7);
    }
    if (!s.moving && s.turn === 1 && statusRef.current === 'playing') {
      s.cpuTimer -= dt;
      if (s.cpuTimer <= 0) cpuShoot();
    }
    if (s.moving) {
      const sub = 3;
      for (let k = 0; k < sub; k++) {
        const h = dt / sub;
        for (const b of s.balls) {
          if (b.potted) continue;
          b.x += b.vx * h; b.y += b.vy * h;
          const sp = Math.hypot(b.vx, b.vy);
          if (sp > 0) {
            const ns = Math.max(0, sp - 150 * h);
            b.vx *= ns / sp; b.vy *= ns / sp;
            if (ns < 7) { b.vx = 0; b.vy = 0; }
          }
          // cushions
          if (b.x < RAIL + BR) { b.x = RAIL + BR; b.vx = Math.abs(b.vx) * 0.82; }
          if (b.x > W - RAIL - BR) { b.x = W - RAIL - BR; b.vx = -Math.abs(b.vx) * 0.82; }
          if (b.y < RAIL + BR) { b.y = RAIL + BR; b.vy = Math.abs(b.vy) * 0.82; }
          if (b.y > H - RAIL - BR) { b.y = H - RAIL - BR; b.vy = -Math.abs(b.vy) * 0.82; }
          for (const p of POCKETS) {
            if (Math.hypot(b.x - p.x, b.y - p.y) < 20) {
              b.potted = true; b.vx = 0; b.vy = 0;
              if (b.kind === 'cue') s.cuePotted = true;
              else s.pottedThisShot.push(b);
              beep(520, 0.09, 'sine', 0.04);
            }
          }
        }
        // ball collisions (elastic, equal mass)
        for (let i = 0; i < s.balls.length; i++) {
          for (let j = i + 1; j < s.balls.length; j++) {
            const a = s.balls[i], b = s.balls[j];
            if (a.potted || b.potted) continue;
            const dx = b.x - a.x, dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d > 0 && d < BR * 2) {
              const nx = dx / d, ny = dy / d;
              const overlap = BR * 2 - d;
              a.x -= nx * overlap / 2; a.y -= ny * overlap / 2;
              b.x += nx * overlap / 2; b.y += ny * overlap / 2;
              const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
              if (rel > 0) {
                a.vx -= rel * nx; a.vy -= rel * ny;
                b.vx += rel * nx; b.vy += rel * ny;
                if (s.firstHit === null) {
                  if (a.kind === 'cue') s.firstHit = b.kind;
                  else if (b.kind === 'cue') s.firstHit = a.kind;
                }
                beep(900, 0.03, 'square', 0.018);
              }
            }
          }
        }
      }
      const anyMoving = s.balls.some((b) => !b.potted && (b.vx !== 0 || b.vy !== 0));
      if (!anyMoving) { s.moving = false; resolveShot(); }
    }
    draw();
  }, [cpuShoot, draw, resolveShot]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);
  useKeys((e) => {
    if (e.key.startsWith('Arrow')) e.preventDefault();
    st.current.keys.add(e.key);
    if (e.key === ' ' && statusRef.current === 'playing' && st.current.turn === 0 && !st.current.moving) {
      e.preventDefault();
      strike(Math.cos(st.current.aimAngle), Math.sin(st.current.aimAngle), st.current.aimPower);
    }
    if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
  }, [strike]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const toGame = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  return (
    <div data-testid="snooker-board" data-you={hud.you} data-cpu={hud.cpu} data-reds={hud.reds} data-target={hud.target}>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Break', hud.breakScore], ['Reds left', hud.reds], ['On', hud.target], ['Frame wins', best]]}>
        {status !== 'playing'
          ? <button type="button" className="btn-primary" onClick={() => { if (status === 'over') reset(); setStatus('playing'); }}><Play size={16} /> Play</button>
          : <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="CPU difficulty">
        {['Easy', 'Medium', 'Hard'].map((name, i) => (
          <button key={name} type="button" aria-pressed={level === i + 1} onClick={() => { setLevel(i + 1); reset(); setStatus('ready'); }} className={`chip ${level === i + 1 ? 'chip-active' : ''}`}>{name} CPU</button>
        ))}
      </div>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl bg-green-950" aria-label="Snooker table"
        onPointerDown={(e) => { if (statusRef.current === 'playing' && st.current.turn === 0 && !st.current.moving) st.current.drag = toGame(e); }}
        onPointerMove={(e) => { if (st.current.drag) st.current.drag = toGame(e); }}
        onPointerUp={(e) => {
          const s = st.current;
          if (!s.drag) return;
          const cue = s.balls[0]; const p = toGame(e);
          const dx = cue.x - p.x, dy = cue.y - p.y;
          const len = Math.hypot(dx, dy);
          s.drag = null;
          if (len > 14 && s.turn === 0) strike(dx / len, dy / len, Math.min(1, len / 220));
        }}
        onPointerLeave={() => { st.current.drag = null; }} />
      <p className="mt-2 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused — press Play to resume.' : msg}</p>
      <p className="mt-1 text-center text-xs opacity-65">Keyboard: ◀ ▶ aim · ▲ ▼ power · Space strike. Red → colour → red… fouls give at least 4 points away.</p>
    </div>
  );
}
