import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 720, H = 500;
const LANE = { x: 210, w: 300, top: 46, bottom: 452 };
// pin positions (triangle), index 0 = head pin
const PIN_POS: [number, number][] = [
  [360, 150],
  [338, 122], [382, 122],
  [316, 94], [360, 94], [404, 94],
  [294, 66], [338, 66], [382, 66], [426, 66],
];
type Phase = 'aim' | 'power' | 'spin' | 'rolling' | 'paused' | 'over' | 'ready';

function frameScores(rolls: number[]): (number | null)[] {
  const out: (number | null)[] = Array(10).fill(null);
  let i = 0; let total = 0;
  for (let f = 0; f < 9; f++) {
    if (rolls[i] === undefined) break;
    if (rolls[i] === 10) {
      if (rolls[i + 1] === undefined || rolls[i + 2] === undefined) break;
      total += 10 + rolls[i + 1] + rolls[i + 2]; out[f] = total; i += 1;
    } else if (rolls[i + 1] === undefined) break;
    else if (rolls[i] + rolls[i + 1] === 10) {
      if (rolls[i + 2] === undefined) break;
      total += 10 + rolls[i + 2]; out[f] = total; i += 2;
    } else { total += rolls[i] + rolls[i + 1]; out[f] = total; i += 2; }
  }
  // 10th frame
  const rest = rolls.slice(i);
  const done10 = rest.length >= 3 || (rest.length === 2 && rest[0] !== 10 && rest[0] + rest[1] < 10);
  if (done10 && out[8] !== null) out[9] = out[8] + rest.reduce((a, b) => a + b, 0);
  else if (done10 && i === 0) out[9] = rest.reduce((a, b) => a + b, 0);
  return out;
}
function gameDone(rolls: number[]): boolean {
  let i = 0;
  for (let f = 0; f < 9; f++) { if (rolls[i] === 10) i += 1; else i += 2; }
  const rest = rolls.slice(i);
  return rest.length >= 3 || (rest.length === 2 && rest[0] !== 10 && rest[0] + rest[1] < 10);
}
function rollLabel(rolls: number[]): string[][] {
  const frames: string[][] = [];
  let i = 0;
  for (let f = 0; f < 9; f++) {
    if (rolls[i] === 10) { frames.push(['', 'X']); i += 1; }
    else {
      const a = rolls[i]; const b = rolls[i + 1];
      frames.push([
        a === undefined ? '' : a === 0 ? '–' : String(a),
        b === undefined ? '' : a + b === 10 ? '/' : b === 0 ? '–' : String(b),
      ]);
      i += 2;
    }
  }
  const rest = rolls.slice(i);
  frames.push([0, 1, 2].map((k) => {
    const v = rest[k];
    if (v === undefined) return '';
    if (v === 10) return 'X';
    if (k === 1 && rest[0] !== 10 && rest[0] + v === 10) return '/';
    if (k === 2 && rest[0] === 10 && rest[1] !== 10 && rest[1] + v === 10) return '/';
    return v === 0 ? '–' : String(v);
  }));
  return frames;
}

export default function Bowling() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [rolls, setRolls] = useState<number[]>([]);
  const [pins, setPins] = useState<boolean[]>(Array(10).fill(true));
  const [message, setMessage] = useState('Press Play, then tap to lock aim, power and spin!');
  const { best, submit } = useHighScore('bowling');
  const st = useRef({
    t: 0, aim: 0, power: 0, spin: 0,
    ball: { x: 360, y: 430, vx: 0, vy: 0, r: 17 },
    falling: [] as { i: number; t: number; dx: number }[], chainTried: new Set<number>(),
  });
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const rollsRef = useRef<number[]>([]);
  const pinsRef = useRef<boolean[]>(Array(10).fill(true));
  const scores = frameScores(rolls);
  const total = [...scores].reverse().find((s) => s !== null) ?? 0;
  const frameNum = (() => {
    let i = 0;
    for (let f = 0; f < 9; f++) { if (rolls[i] === undefined) return f + 1; i += rolls[i] === 10 ? 1 : 2; }
    return 10;
  })();

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // surroundings
    ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1f2937'; ctx.fillRect(0, 0, LANE.x - 26, H); ctx.fillRect(LANE.x + LANE.w + 26, 0, W, H);
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🎳', 84, 70); ctx.fillText('🏆', 636, 70);
    // lane boards
    const grad = ctx.createLinearGradient(0, LANE.top, 0, LANE.bottom);
    grad.addColorStop(0, '#d6a860'); grad.addColorStop(1, '#f3d29a');
    ctx.fillStyle = grad; ctx.fillRect(LANE.x, LANE.top, LANE.w, LANE.bottom - LANE.top);
    ctx.strokeStyle = 'rgba(146,64,14,.35)'; ctx.lineWidth = 2;
    for (let i = 1; i < 10; i++) {
      ctx.beginPath(); ctx.moveTo(LANE.x + (LANE.w / 10) * i, LANE.top); ctx.lineTo(LANE.x + (LANE.w / 10) * i, LANE.bottom); ctx.stroke();
    }
    // arrows
    ctx.fillStyle = 'rgba(146,64,14,.55)';
    for (const fx of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const x = LANE.x + LANE.w * fx;
      ctx.beginPath(); ctx.moveTo(x, 300); ctx.lineTo(x - 7, 322); ctx.lineTo(x + 7, 322); ctx.closePath(); ctx.fill();
    }
    // gutters
    ctx.fillStyle = '#374151';
    ctx.fillRect(LANE.x - 26, LANE.top, 26, LANE.bottom - LANE.top);
    ctx.fillRect(LANE.x + LANE.w, LANE.top, 26, LANE.bottom - LANE.top);
    // pin deck
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(LANE.x, LANE.top, LANE.w, 132);
    // aim guide
    if (phaseRef.current === 'aim' || phaseRef.current === 'power' || phaseRef.current === 'spin') {
      const aimX = 360 + s.aim * 130;
      ctx.strokeStyle = 'rgba(236,72,153,.85)'; ctx.lineWidth = 3; ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.moveTo(360, 430); ctx.lineTo(aimX, 150); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ec4899';
      ctx.beginPath(); ctx.arc(aimX, 150, 8, 0, 7); ctx.fill();
    }
    // pins
    PIN_POS.forEach(([x, y], i) => {
      const fall = s.falling.find((f) => f.i === i);
      if (!pinsRef.current[i] && !fall) return;
      ctx.save(); ctx.translate(x + (fall ? fall.dx * fall.t * 46 : 0), y + (fall ? fall.t * 12 : 0));
      if (fall) ctx.rotate(fall.dx * fall.t * 1.5);
      ctx.globalAlpha = fall ? Math.max(0, 1 - fall.t) : 1;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(-8, 16); ctx.quadraticCurveTo(-11, -2, -5, -12);
      ctx.quadraticCurveTo(-4, -20, 0, -20); ctx.quadraticCurveTo(4, -20, 5, -12);
      ctx.quadraticCurveTo(11, -2, 8, 16); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#dc2626'; ctx.fillRect(-5.5, -13, 11, 3.5); ctx.fillRect(-6.5, -8, 13, 3.5);
      ctx.restore(); ctx.globalAlpha = 1;
    });
    // ball
    const b = s.ball;
    const bg = ctx.createRadialGradient(b.x - 6, b.y - 7, 3, b.x, b.y, b.r);
    bg.addColorStop(0, '#c084fc'); bg.addColorStop(0.55, '#7c3aed'); bg.addColorStop(1, '#3b0764');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    for (const [dx, dy] of [[-4, -5], [4, -3], [0, 4]]) { ctx.beginPath(); ctx.arc(b.x + dx, b.y + dy, 2.6, 0, 7); ctx.fill(); }
    // meters
    const meter = (x: number, label: string, value: number, active: boolean, color: string) => {
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.beginPath(); ctx.roundRect(x, 190, 26, 220, 12); ctx.fill();
      ctx.fillStyle = color;
      const h = Math.abs(value) * 220;
      ctx.beginPath(); ctx.roundRect(x, value >= 0 ? 410 - h : 410, 26, Math.max(4, h), 10); ctx.fill();
      ctx.strokeStyle = active ? '#facc15' : 'transparent'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(x, 190, 26, 220, 12); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '900 13px system-ui';
      ctx.fillText(label, x + 13, 432);
    };
    meter(120, 'POWER', phaseRef.current === 'power' ? (Math.sin(s.t * 5.2) * 0.5 + 0.5) : s.power, phaseRef.current === 'power', '#ec4899');
    meter(574, 'SPIN', phaseRef.current === 'spin' ? Math.sin(s.t * 6.4) : s.spin, phaseRef.current === 'spin', '#38bdf8');
    if (phaseRef.current === 'aim') {
      ctx.fillStyle = '#fff'; ctx.font = '900 17px system-ui';
      ctx.fillText('🎯 Tap to lock AIM', W / 2, 478);
    }
  }, []);
  useEffect(() => { draw(); }, [draw, phase, pins]);

  const finishRoll = useCallback((knocked: number) => {
    const newRolls = [...rollsRef.current, knocked];
    rollsRef.current = newRolls; setRolls(newRolls);
    const standing = pinsRef.current.filter(Boolean).length;
    if (gameDone(newRolls)) {
      const final = frameScores(newRolls)[9] ?? 0;
      setPhase('over'); submit(final); sfx.win();
      setMessage(final >= 200 ? `🏆 ${final}! Professional level!` : final >= 120 ? `🎳 Great game — ${final} points!` : `🎳 Final score ${final}. Play again to beat it!`);
      return;
    }
    // decide next rack: fresh pins if frame ended or strike/spare in 10th
    let i = 0; let fresh = false;
    for (let f = 0; f < 9; f++) {
      if (newRolls[i] === undefined) break;
      if (f === 8) { /* handled below */ }
      i += newRolls[i] === 10 ? 1 : 2;
    }
    const inTenth = (() => { let j = 0; for (let f = 0; f < 9; f++) { if (newRolls[j] === undefined) return false; j += newRolls[j] === 10 ? 1 : 2; } return true; })();
    if (!inTenth) {
      // frame just ended if this was ball 2 or a strike
      let j = 0; let ended = false;
      for (let f = 0; f < 9; f++) {
        if (newRolls[j] === 10) { if (j === newRolls.length - 1) ended = true; j += 1; }
        else { if (j + 1 === newRolls.length - 1) ended = true; j += 2; }
      }
      fresh = ended;
    } else {
      let j = 0; for (let f = 0; f < 9; f++) j += newRolls[j] === 10 ? 1 : 2;
      const tenth = newRolls.slice(j);
      fresh = standing === 0 || (tenth.length === 2 && tenth[0] === 10 && tenth[1] === 10);
    }
    if (fresh || standing === 0) { pinsRef.current = Array(10).fill(true); setPins(pinsRef.current); }
    st.current.ball = { x: 360, y: 430, vx: 0, vy: 0, r: 17 };
    st.current.falling = [];
    setPhase('aim');
    setMessage(knocked === 10 ? '🎳 STRIKE!!!' : knocked === 0 ? '😬 Gutter ball…' : `Knocked ${knocked}! ${standing} standing. Aim again.`);
    if (knocked === 10) sfx.win(); else if (knocked > 0) sfx.score();
  }, [submit]);

  useRaf(phase === 'aim' || phase === 'power' || phase === 'spin' || phase === 'rolling', (dt) => {
    const s = st.current; s.t += dt;
    if (phase === 'aim') s.aim = Math.sin(s.t * 2.4);
    if (phase === 'rolling') {
      const b = s.ball;
      b.vx += s.spin * 130 * dt; // hook
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.r = Math.max(11, 17 - (430 - b.y) * 0.014);
      // pin collisions with chain reaction
      let changed = true;
      while (changed) {
        changed = false;
        PIN_POS.forEach(([px, py], i) => {
          if (!pinsRef.current[i]) return;
          const hitByBall = Math.hypot(px - b.x, py - b.y) < 27;
          let hitByPin = false;
          if (!hitByBall && !s.chainTried.has(i) && s.falling.some((f) => Math.hypot(PIN_POS[f.i][0] - px, PIN_POS[f.i][1] - py) < 40)) {
            s.chainTried.add(i);
            hitByPin = Math.random() < 0.52 + s.power * 0.42;
          }
          if (hitByBall || hitByPin) {
            pinsRef.current[i] = false;
            s.falling.push({ i, t: 0, dx: px >= b.x ? 1 : -1 });
            changed = true;
            beep(240 + Math.random() * 160, 0.07, 'triangle', 0.05);
          }
        });
      }
      for (const f of s.falling) f.t = Math.min(1, f.t + dt * 2.6);
      if (b.y < 30 || b.x < LANE.x - 30 || b.x > LANE.x + LANE.w + 30) {
        const knocked = 10 - pinsRef.current.filter(Boolean).length - (10 - (pinsBeforeRoll.current));
        setPins([...pinsRef.current]);
        finishRoll(Math.max(0, knocked));
        return;
      }
    }
    draw();
  });
  const pinsBeforeRoll = useRef(10);

  const lock = () => {
    const s = st.current;
    if (phase === 'aim') { setPhase('power'); s.t = 0; beep(660, 0.06); setMessage('💪 Tap to lock POWER!'); }
    else if (phase === 'power') {
      s.power = Math.sin(s.t * 5.2) * 0.5 + 0.5;
      setPhase('spin'); s.t = 0; beep(760, 0.06); setMessage('🌀 Tap to lock SPIN (centre = straight)!');
    } else if (phase === 'spin') {
      s.spin = Math.sin(s.t * 6.4);
      pinsBeforeRoll.current = pinsRef.current.filter(Boolean).length;
      const speed = 330 + s.power * 330;
      s.ball = { x: 360, y: 430, vx: s.aim * 118, vy: -speed, r: 17 };
      s.falling = []; s.chainTried = new Set();
      setPhase('rolling');
      beep(180, 0.16, 'square', 0.05);
      setMessage('🎳 Rolling…');
    }
  };
  const reset = useCallback(() => {
    rollsRef.current = []; setRolls([]);
    pinsRef.current = Array(10).fill(true); setPins(pinsRef.current);
    st.current.ball = { x: 360, y: 430, vx: 0, vy: 0, r: 17 };
    st.current.falling = []; st.current.aim = 0; st.current.power = 0; st.current.spin = 0;
    setMessage('Tap to lock aim, power and spin!');
  }, []);
  const start = () => { reset(); setPhase('aim'); sfx.click(); };
  useEffect(() => { reset(); setPhase('ready'); }, [reset]);
  useKeys((e) => {
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      if (phase === 'aim' || phase === 'power' || phase === 'spin') lock();
      else if (phase !== 'rolling') start();
    }
    if (e.key === 'p' || e.key === 'Escape') setPhase((p) => (p === 'aim' ? 'paused' : p === 'paused' ? 'aim' : p));
  }, [phase]);

  const labels = rollLabel(rolls);
  return (
    <div>
      <Hud items={[['Frame', `${Math.min(frameNum, 10)} / 10`], ['Score', total], ['Pins', pins.filter(Boolean).length], ['Best', Math.max(best, total)]]}>
        {phase === 'aim'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={phase === 'paused' ? () => setPhase('aim') : start} disabled={phase === 'rolling'}>
              <Play size={15} /> {phase === 'paused' ? 'Resume' : phase === 'over' ? 'Play again' : 'Play'}
            </button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="bowl-message" aria-live="polite">{phase === 'paused' ? '⏸ Paused' : message}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="bowling-board"
          className="game-canvas h-auto w-full cursor-pointer rounded-2xl shadow-lg"
          onPointerDown={() => { if (phase === 'aim' || phase === 'power' || phase === 'spin') lock(); }}
          aria-label="Bowling game — tap to lock aim, power and spin" />
        {(phase === 'ready' || phase === 'over' || phase === 'paused') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">{phase === 'ready' ? '🎳 Bowling' : phase === 'paused' ? '⏸ Paused' : `🏆 Final: ${total}`}</p>
              <p className="mt-1 font-semibold">{phase === 'ready' ? '10 frames. Strikes, spares and spin!' : phase === 'over' ? (total >= 200 ? 'Professional level!' : 'Play again to beat it!') : ''}</p>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 grid max-w-[720px] grid-cols-10 overflow-hidden rounded-xl border border-neutral-200 text-center dark:border-neutral-800" aria-label="Scorecard">
        {labels.map((boxes, f) => (
          <div key={f} className={`border-r border-neutral-200 last:border-r-0 dark:border-neutral-800 ${f + 1 === frameNum && phase !== 'over' ? 'bg-violet-100 dark:bg-violet-900/40' : 'bg-white dark:bg-neutral-900'}`}>
            <div className="flex justify-center gap-0.5 border-b border-neutral-200 py-1 text-xs font-black dark:border-neutral-800">
              {boxes.map((b, i) => <span key={i} className="min-w-4">{b || '·'}</span>)}
            </div>
            <div className="py-1 text-sm font-bold">{scores[f] ?? '—'}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-sm opacity-70">Space or tap three times: aim → power → spin. Pocket hits (between head pin and next) strike most!</p>
    </div>
  );
}
