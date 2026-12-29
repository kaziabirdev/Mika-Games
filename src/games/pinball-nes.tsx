import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Pinball NES: retro pinball table — plunger launch, two flippers,
// pop bumpers, rollover lanes, drop targets and a spinner. Three
// balls, extra ball at 30,000. Nudge with care (tilt warning!).
const W = 520, H = 640;
interface Seg { x1: number; y1: number; x2: number; y2: number; bounce: number }
const WALLS: Seg[] = [
  { x1: 30, y1: 620, x2: 30, y2: 90, bounce: 0.55 },
  { x1: 30, y1: 90, x2: 110, y2: 30, bounce: 0.55 },
  { x1: 110, y1: 30, x2: 410, y2: 30, bounce: 0.55 },
  { x1: 410, y1: 30, x2: 490, y2: 90, bounce: 0.55 },
  { x1: 490, y1: 90, x2: 490, y2: 620, bounce: 0.55 },
  { x1: 452, y1: 150, x2: 452, y2: 560, bounce: 0.55 }, // shooter lane wall
  { x1: 30, y1: 470, x2: 150, y2: 560, bounce: 0.5 }, // left inlane guide
  { x1: 452, y1: 470, x2: 370, y2: 560, bounce: 0.5 }, // right inlane guide
  { x1: 96, y1: 420, x2: 150, y2: 560, bounce: 0.5 },
  { x1: 424, y1: 420, x2: 370, y2: 560, bounce: 0.5 },
];
const BUMPERS = [
  { x: 150, y: 170, r: 30, pts: 500, col: '#ef4444' },
  { x: 260, y: 130, r: 30, pts: 500, col: '#f59e0b' },
  { x: 370, y: 170, r: 30, pts: 500, col: '#3b82f6' },
  { x: 205, y: 270, r: 24, pts: 300, col: '#a855f7' },
  { x: 315, y: 270, r: 24, pts: 300, col: '#22c55e' },
];
const LANES = [110, 190, 270, 350]; // rollover lane x positions (top)
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over';
  ball: { x: number; y: number; vx: number; vy: number };
  launched: boolean; charge: number; charging: boolean;
  flipL: number; flipR: number; // 0 rest .. 1 up
  keys: Set<string>;
  score: number; balls: number; ballNo: number; mult: number;
  lanesLit: boolean[]; targets: boolean[]; bumperHits: number;
  tiltWarn: number; msg: string; flash: number;
}
const fresh = (): S => ({
  phase: 'ready', ball: { x: 471, y: 590, vx: 0, vy: 0 },
  launched: false, charge: 0, charging: false, flipL: 0, flipR: 0,
  keys: new Set(), score: 0, balls: 3, ballNo: 1, mult: 1,
  lanesLit: [false, false, false, false], targets: [true, true, true],
  bumperHits: 0, tiltWarn: 0, flash: 0,
  msg: '🎰 Pinball! Hold Space to charge the plunger, release to launch. ◀ ▶ or Z / flip!',
});
const FLIP_LEN = 62;
function flipperSeg(side: 0 | 1, t: number): Seg {
  const px = side === 0 ? 168 : 352, py = 578;
  const rest = side === 0 ? 0.5 : Math.PI - 0.5;
  const up = side === 0 ? -0.55 : Math.PI + 0.55;
  const a = rest + (up - rest) * t;
  return { x1: px, y1: py, x2: px + Math.cos(a) * FLIP_LEN, y2: py + Math.sin(a) * FLIP_LEN, bounce: 0.4 };
}

export default function PinballNes() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('pinball-nes'); const s = ref.current;

  const start = () => { ref.current = fresh(); ref.current.phase = 'play'; ref.current.msg = '🎰 Hold Space to charge, release to launch!'; sync(); };
  const drain = (cur: S) => {
    cur.balls--; cur.ballNo++;
    if (cur.balls <= 0) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `🏁 Game over! Final score ${cur.score.toLocaleString()}.`;
    } else {
      cur.ball = { x: 471, y: 590, vx: 0, vy: 0 };
      cur.launched = false; cur.mult = 1; cur.lanesLit = [false, false, false, false];
      cur.msg = `💧 Drained! Ball ${cur.ballNo} — ${cur.balls} left. Hold Space to launch.`;
      sfx.over();
    }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.flash = Math.max(0, cur.flash - dt);
    const leftHeld = cur.keys.has('arrowleft') || cur.keys.has('z');
    const rightHeld = cur.keys.has('arrowright') || cur.keys.has('/');
    const prevL = cur.flipL, prevR = cur.flipR;
    cur.flipL = Math.max(0, Math.min(1, cur.flipL + (leftHeld ? dt * 14 : -dt * 10)));
    cur.flipR = Math.max(0, Math.min(1, cur.flipR + (rightHeld ? dt * 14 : -dt * 10)));
    if (cur.charging && !cur.launched) cur.charge = Math.min(1, cur.charge + dt * 1.4);
    const b = cur.ball;
    if (cur.launched) {
      b.vy += 900 * dt;
      b.vx *= 0.999; b.vy *= 0.999;
      const steps = 3;
      for (let st = 0; st < steps; st++) {
        b.x += (b.vx * dt) / steps; b.y += (b.vy * dt) / steps;
        const segs = [...WALLS, flipperSeg(0, cur.flipL), flipperSeg(1, cur.flipR)];
        for (let si = 0; si < segs.length; si++) {
          const sg = segs[si];
          const dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1;
          const len2 = dx * dx + dy * dy;
          let t = ((b.x - sg.x1) * dx + (b.y - sg.y1) * dy) / len2;
          t = Math.max(0, Math.min(1, t));
          const cx = sg.x1 + dx * t, cy = sg.y1 + dy * t;
          let nx = b.x - cx, ny = b.y - cy;
          const dist = Math.hypot(nx, ny);
          const R = 11;
          if (dist < R && dist > 0.001) {
            nx /= dist; ny /= dist;
            b.x = cx + nx * R; b.y = cy + ny * R;
            const dot = b.vx * nx + b.vy * ny;
            if (dot < 0) {
              b.vx -= (1 + sg.bounce) * dot * nx;
              b.vy -= (1 + sg.bounce) * dot * ny;
              // flipper kick
              if (si >= WALLS.length) {
                const rising = si === WALLS.length ? cur.flipL > prevL : cur.flipR > prevR;
                if (rising) {
                  b.vy = Math.min(b.vy, -620);
                  b.vx += (si === WALLS.length ? 1 : -1) * 130;
                  sfx.click();
                }
              }
            }
          }
        }
        for (const bp of BUMPERS) {
          const dx = b.x - bp.x, dy = b.y - bp.y;
          const dist = Math.hypot(dx, dy);
          if (dist < bp.r + 11 && dist > 0.001) {
            const nx = dx / dist, ny = dy / dist;
            b.x = bp.x + nx * (bp.r + 11); b.y = bp.y + ny * (bp.r + 11);
            const sp = Math.max(430, Math.hypot(b.vx, b.vy));
            b.vx = nx * sp; b.vy = ny * sp;
            cur.score += bp.pts * cur.mult; cur.bumperHits++; cur.flash = 0.15;
            sfx.hit();
          }
        }
        // drop targets on the left wall
        for (let i = 0; i < 3; i++) {
          if (!cur.targets[i]) continue;
          const tx = 58, ty = 250 + i * 56;
          if (Math.abs(b.x - tx) < 24 && Math.abs(b.y - ty) < 24) {
            cur.targets[i] = false; cur.score += 1000 * cur.mult; sfx.score();
            cur.msg = `🎯 Drop target down! +${1000 * cur.mult}`;
            b.vx = Math.abs(b.vx) + 180;
            if (cur.targets.every((t) => !t)) {
              cur.score += 5000; cur.mult = Math.min(5, cur.mult + 1);
              cur.targets = [true, true, true];
              cur.msg = `⭐ All targets! +5,000 and multiplier ×${cur.mult}!`;
              sfx.win();
            }
          }
        }
        // rollover lanes
        if (b.y < 96 && b.y > 44) {
          for (let i = 0; i < 4; i++) {
            if (Math.abs(b.x - LANES[i]) < 26 && !cur.lanesLit[i]) {
              cur.lanesLit[i] = true; cur.score += 750 * cur.mult; sfx.eat();
              if (cur.lanesLit.every(Boolean)) {
                cur.score += 3000; cur.mult = Math.min(5, cur.mult + 1);
                cur.lanesLit = [false, false, false, false];
                cur.msg = `💡 All lanes lit! +3,000, multiplier ×${cur.mult}!`;
                sfx.win();
              }
            }
          }
        }
      }
      if (cur.score >= 30000 && cur.balls < 4 && !cur.msg.includes('Extra ball')) {
        cur.balls++; cur.msg = '🎁 Extra ball at 30,000!'; sfx.win();
      }
      if (b.x > 452 && b.y > 596 && b.vy > 0) {
        // fell back into the shooter lane: free relaunch, no drain
        cur.ball = { x: 471, y: 590, vx: 0, vy: 0 };
        cur.launched = false; cur.charge = 0;
        cur.msg = '🎰 Back in the shooter lane — hold Space and launch again!';
      } else if (b.y > H + 20) drain(cur);
      submit(cur.score);
    }
    draw(); sync();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(1, '#312e81');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const sg of WALLS) { ctx.beginPath(); ctx.moveTo(sg.x1, sg.y1); ctx.lineTo(sg.x2, sg.y2); ctx.stroke(); }
    // lanes
    LANES.forEach((x, i) => {
      ctx.fillStyle = cur.lanesLit[i] ? '#fde047' : '#4338ca';
      ctx.beginPath(); ctx.arc(x, 70, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('PINB'[i], x, 75);
    });
    for (const bp of BUMPERS) {
      ctx.fillStyle = bp.col;
      ctx.beginPath(); ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(bp.x, bp.y, bp.r * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.font = '20px system-ui'; ctx.fillText('⭐', bp.x, bp.y + 7);
    }
    cur.targets.forEach((up, i) => {
      if (!up) return;
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(46, 232 + i * 56, 24, 36);
      ctx.fillStyle = '#083344'; ctx.font = 'bold 16px system-ui';
      ctx.fillText(String(i + 1), 58, 256 + i * 56);
    });
    // flippers
    for (const side of [0, 1] as const) {
      const sg = flipperSeg(side, side === 0 ? cur.flipL : cur.flipR);
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.moveTo(sg.x1, sg.y1); ctx.lineTo(sg.x2, sg.y2); ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(sg.x1, sg.y1, 10, 0, Math.PI * 2); ctx.fill();
    }
    // plunger
    if (!cur.launched) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(462, 606 + cur.charge * 18, 18, 26);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui';
      ctx.fillText('PULL', 471, 600);
    }
    // ball
    const b = cur.ball;
    const bg = ctx.createRadialGradient(b.x - 4, b.y - 4, 2, b.x, b.y, 12);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#94a3b8');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(b.x, b.y, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${cur.score.toLocaleString()}  ×${cur.mult}`, 42, 622);
    ctx.textAlign = 'right';
    ctx.fillText(`BALL ${cur.ballNo}`, 446, 622);
  };
  useEffect(() => { draw(); }); // eslint-disable-line

  const launch = () => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.launched) return;
    cur.launched = true; cur.charging = false;
    cur.ball.vy = -(950 + cur.charge * 750);
    cur.ball.vx = -30;
    cur.charge = 0;
    cur.msg = '🚀 Launched! ◀ ▶ flippers — light PINB lanes, drop the targets!';
    sfx.score(); sync();
  };
  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === ' ' && !e.repeat) {
      if (cur.phase === 'ready' || cur.phase === 'over') start();
      else if (!cur.launched) { cur.charging = true; }
    }
    if (k === 'n' && cur.launched) { // nudge
      cur.tiltWarn++;
      if (cur.tiltWarn >= 3) { cur.msg = '🚨 TILT! Ball lost.'; drain(cur); cur.tiltWarn = 0; }
      else { cur.ball.vx += (Math.random() < 0.5 ? -1 : 1) * 160; cur.msg = `⚠️ Nudge! Tilt warning ${cur.tiltWarn}/3.`; }
      sync();
    }
    cur.keys.add(k);
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => {
      const cur = ref.current;
      cur.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' && cur.charging) launch();
    };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }); // eslint-disable-line
  const hold = (k: string, down: boolean) => {
    const cur = ref.current;
    if (k === ' ') {
      if (down && cur.phase === 'play' && !cur.launched) cur.charging = true;
      if (!down && cur.charging) launch();
    }
    if (down) cur.keys.add(k); else cur.keys.delete(k);
    sync();
  };

  return (
    <div data-testid="pinball-board" data-phase={s.phase} data-score={s.score} data-balls={s.balls}
      data-launched={s.launched ? 1 : 0} data-bumper-hits={s.bumperHits} data-mult={s.mult}>
      <Hud items={[['Score', s.score.toLocaleString()], ['Multiplier', `×${s.mult}`], ['Ball', s.ballNo], ['Balls left', s.balls], ['Best', best.toLocaleString()]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Pinball table" className="mx-auto block w-full max-w-[520px] rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {(s.phase === 'ready' || s.phase === 'over') && (
          <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>🎰 {s.phase === 'over' ? 'Play again' : 'Start pinball'} ▶</button>
        )}
        <button type="button" aria-label="Left flipper" className="btn-secondary !px-6 !py-3"
          onPointerDown={() => hold('arrowleft', true)} onPointerUp={() => hold('arrowleft', false)} onPointerLeave={() => hold('arrowleft', false)}>◀ Flipper</button>
        <button type="button" aria-label="Plunger" className="btn-primary !px-6 !py-3"
          onPointerDown={() => hold(' ', true)} onPointerUp={() => hold(' ', false)} onPointerLeave={() => hold(' ', false)}>🚀 Plunger (hold)</button>
        <button type="button" aria-label="Right flipper" className="btn-secondary !px-6 !py-3"
          onPointerDown={() => hold('arrowright', true)} onPointerUp={() => hold('arrowright', false)} onPointerLeave={() => hold('arrowright', false)}>Flipper ▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Hold Space = plunger · ◀ ▶ / Z / = flippers · N = nudge (3 = tilt!) · extra ball at 30,000</p>
    </div>
  );
}
