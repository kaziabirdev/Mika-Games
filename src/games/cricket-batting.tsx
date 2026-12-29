import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Cricket Batting: face 2 overs (12 balls), 3 wickets. Each delivery has a
// speed, line and length. Aim leg-side / straight / off-side with ◀ ▶, then
// swing (Space / tap) as the ball reaches the crease — timing decides
// everything from a bowled wicket to a six. Chase mode sets a target.
const W = 720, H = 460, CX = 360;
type Line = 'leg' | 'middle' | 'off' | 'wide';
type Length = 'yorker' | 'good' | 'short';
type Phase = 'idle' | 'runup' | 'ball' | 'outcome';
interface Delivery { speed: number; line: Line; length: Length; swing: number; duration: number }
interface Outcome { runs: number; wicket: boolean; wide: boolean; text: string; timing: string }

const LINE_X: Record<Line, number> = { leg: -30, middle: 0, off: 30, wide: 60 };
const LINE_SIDE: Record<Line, number> = { leg: -1, middle: 0, off: 1, wide: 1 };
const CONTACT_Y: Record<Length, number> = { yorker: 394, good: 370, short: 340 };
const BOUNCE_Y: Record<Length, number> = { yorker: 386, good: 322, short: 252 };
const SHOT: Record<number, string> = { [-1]: 'flicked off the pads', 0: 'driven straight', 1: 'carved through the covers' };

function makeDelivery(ballNumber: number): Delivery {
  const over = ballNumber >= 6 ? 1 : 0;
  const speed = Math.round(104 + over * 10 + Math.random() * 34);
  const lines: Line[] = ['leg', 'middle', 'middle', 'off', 'off', 'off', 'wide'];
  const lengths: Length[] = ['yorker', 'good', 'good', 'good', 'short', 'short'];
  return {
    speed,
    line: lines[Math.floor(Math.random() * lines.length)],
    length: lengths[Math.floor(Math.random() * lengths.length)],
    swing: (Math.random() * 2 - 1) * 16,
    duration: 2.2 - speed * 0.009,
  };
}

function resolve(d: Delivery, aim: number, errorMs: number | null): Outcome {
  // No swing at all.
  if (errorMs === null) {
    if (d.line === 'wide') return { runs: 1, wicket: false, wide: true, timing: 'Left alone', text: 'Wide called — extra run, ball to be re-bowled.' };
    if (d.line === 'middle' || (d.line === 'leg' && d.length !== 'short'))
      return { runs: 0, wicket: true, wide: false, timing: 'No shot', text: 'No shot offered… BOWLED! The stumps are shattered.' };
    return { runs: 0, wicket: false, wide: false, timing: 'Beaten', text: 'Beaten! The ball whistles past the edge. Dot ball.' };
  }
  const abs = Math.abs(errorMs);
  const timing = abs < 50 ? 'Perfect timing!' : errorMs < 0 ? (abs < 130 ? 'Slightly early' : 'Too early') : (abs < 130 ? 'Slightly late' : 'Too late');
  const side = LINE_SIDE[d.line];
  const mismatch = side !== 0 && aim === -side;
  const r = Math.random();
  if (d.line === 'wide' && abs >= 130)
    return { runs: 1, wicket: false, wide: true, timing, text: 'Chased a wide one and missed — wide called, re-bowl.' };
  if (abs < 50) {
    const six = !mismatch && r < 0.55;
    return { runs: six ? 6 : 4, wicket: false, wide: false, timing, text: six ? `SIX! ${SHOT[aim][0].toUpperCase()}${SHOT[aim].slice(1)} and launched over the rope!` : `FOUR! Beautifully ${SHOT[aim]}, racing to the boundary.` };
  }
  if (abs < 130) {
    if (mismatch && r < 0.14) return { runs: 0, wicket: true, wide: false, timing, text: 'Skied it against the line… CAUGHT in the deep!' };
    const runs = r < 0.42 ? 4 : r < 0.57 ? 3 : r < 0.87 ? 2 : 1;
    return { runs, wicket: false, wide: false, timing, text: runs === 4 ? `FOUR! ${SHOT[aim][0].toUpperCase()}${SHOT[aim].slice(1)} into the gap.` : `${runs} run${runs === 1 ? '' : 's'} — ${SHOT[aim]}, well run.` };
  }
  if (abs < 210) {
    if (mismatch && r < 0.2) return { runs: 0, wicket: true, wide: false, timing, text: 'Reached for it and sliced it… CAUGHT at point!' };
    const runs = r < 0.45 ? 1 : r < 0.75 ? 2 : 0;
    return { runs, wicket: false, wide: false, timing, text: runs === 0 ? 'Mistimed — straight to a fielder. Dot ball.' : `${runs} run${runs === 1 ? '' : 's'} off a mistimed shot.` };
  }
  // Poor timing.
  if (r < 0.45) {
    return d.length === 'yorker' || d.line === 'middle'
      ? { runs: 0, wicket: true, wide: false, timing, text: 'Through the gate… BOWLED!' }
      : { runs: 0, wicket: true, wide: false, timing, text: 'Top edge… CAUGHT behind!' };
  }
  const runs = r < 0.8 ? 0 : 1;
  return { runs, wicket: false, wide: false, timing, text: runs === 0 ? 'Swing and a miss — lucky to survive. Dot ball.' : 'Inside edge squirts away for a single.' };
}

export default function CricketBatting() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [mode, setMode] = useState<'chase' | 'free'>('chase');
  const [runs, setRuns] = useState(0);
  const [wickets, setWickets] = useState(0);
  const [balls, setBalls] = useState(0);
  const [target, setTarget] = useState(0);
  const [aim, setAimState] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [commentary, setCommentary] = useState('Pick a mode and press Play. Aim with ◀ ▶, swing with Space or tap as the ball arrives!');
  const { best, submit } = useHighScore('cricket-batting');
  const statusRef = useRef(status); statusRef.current = status;

  const st = useRef({
    phase: 'idle' as Phase, phaseT: 0, delivery: makeDelivery(0), ballT: 0,
    aim: 0, swung: false, swingAnim: 0, outcome: null as Outcome | null,
    outBall: { x: CX, y: 370, vx: 0, vy: 0 }, runs: 0, wickets: 0, balls: 0, target: 0, t: 0,
  });

  const setAim = useCallback((a: number) => {
    st.current.aim = Math.max(-1, Math.min(1, a));
    setAimState(st.current.aim);
    sfx.click();
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // Outfield with mowing stripes
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#15803d' : '#16a34a';
      ctx.fillRect(0, 56 + i * 52, W, 52);
    }
    // Stands + crowd
    ctx.fillStyle = '#1e3a8a'; ctx.fillRect(0, 0, W, 58);
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = ['#fca5a5', '#fde68a', '#93c5fd', '#f9a8d4', '#e5e7eb'][(i * 7) % 5];
      ctx.fillRect((i * 53) % W, 6 + ((i * 29) % 46), 4, 4);
    }
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = '900 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('🏏 MIKA CRICKET GROUND', CX, 24);
    // Boundary rope
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(CX, 268, 338, 182, 0, 0, 7); ctx.stroke();
    // Aim sector
    ctx.fillStyle = 'rgba(250,204,21,.16)';
    ctx.beginPath(); ctx.moveTo(CX, 386);
    const a0 = s.aim === -1 ? Math.PI * 1.08 : s.aim === 1 ? -Math.PI * 0.32 : -Math.PI * 0.68;
    ctx.arc(CX, 386, 300, a0, a0 + Math.PI * 0.24); ctx.closePath(); ctx.fill();
    // Pitch
    ctx.fillStyle = '#e7c98a';
    ctx.beginPath();
    ctx.moveTo(CX - 34, 92); ctx.lineTo(CX + 34, 92); ctx.lineTo(CX + 62, 428); ctx.lineTo(CX - 62, 428);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(CX - 52, 398); ctx.lineTo(CX + 52, 398); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX - 40, 118); ctx.lineTo(CX + 40, 118); ctx.stroke();
    // Fielders
    ctx.fillStyle = '#1d4ed8';
    for (const [fx, fy] of [[120, 180], [600, 180], [180, 330], [545, 330], [CX, 120]] as const) {
      ctx.beginPath(); ctx.arc(fx, fy, 9, 0, 7); ctx.fill();
      ctx.fillStyle = '#fcd9b8'; ctx.beginPath(); ctx.arc(fx, fy - 12, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#1d4ed8';
    }
    // Stumps (both ends)
    const stumps = (x: number, y: number, scale: number, broken: boolean) => {
      ctx.fillStyle = '#f59e0b';
      for (let i = -1; i <= 1; i++) {
        ctx.save(); ctx.translate(x + i * 9 * scale, y);
        if (broken && i === 0) ctx.rotate(0.9);
        ctx.fillRect(-2.4 * scale, -26 * scale, 4.8 * scale, 26 * scale);
        ctx.restore();
      }
    };
    const bowled = s.phase === 'outcome' && !!s.outcome?.wicket && s.outcome.text.includes('BOWLED');
    stumps(CX, 122, 0.72, false);
    stumps(CX + 8, 404, 1.15, bowled);
    // Bowler (run-up then delivery stride)
    const runF = s.phase === 'runup' ? Math.min(1, s.phaseT / 0.75) : 1;
    const bowlerY = 66 + runF * 42;
    const armA = s.phase === 'ball' && s.ballT < 0.18 ? -2.4 + s.ballT * 9 : -0.7 + Math.sin(s.t * 9) * 0.5 * (s.phase === 'runup' ? 1 : 0.15);
    ctx.strokeStyle = '#1d4ed8'; ctx.lineCap = 'round'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(CX - 16, bowlerY + 16); ctx.lineTo(CX - 16, bowlerY + 38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX - 16, bowlerY + 38); ctx.lineTo(CX - 26, bowlerY + 56); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX - 16, bowlerY + 38); ctx.lineTo(CX - 4, bowlerY + 56); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(CX - 16, bowlerY + 20);
    ctx.lineTo(CX - 16 + Math.cos(armA) * 24, bowlerY + 20 + Math.sin(armA) * 24); ctx.stroke();
    ctx.fillStyle = '#fcd9b8'; ctx.beginPath(); ctx.arc(CX - 16, bowlerY + 6, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#1e40af'; ctx.beginPath(); ctx.arc(CX - 16, bowlerY + 2, 9, Math.PI, 7); ctx.fill();
    // Batsman (left of stumps, bat swings on swingAnim)
    const batX = CX - 44, batY = 404;
    ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(batX, batY - 44); ctx.lineTo(batX + 4, batY - 72); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(batX, batY - 44); ctx.lineTo(batX - 12, batY - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(batX, batY - 44); ctx.lineTo(batX + 16, batY - 2); ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(batX - 18, batY - 26, 11, 26); ctx.fillRect(batX + 10, batY - 26, 11, 26); // pads
    ctx.fillStyle = '#fcd9b8'; ctx.beginPath(); ctx.arc(batX + 6, batY - 84, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#b91c1c'; ctx.beginPath(); ctx.arc(batX + 6, batY - 88, 12, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.fillRect(batX - 6, batY - 90, 26, 5); // helmet peak
    const swing = s.swingAnim > 0 ? Math.sin(Math.min(1, s.swingAnim) * Math.PI) : 0;
    const batAngle = 0.5 - swing * (1.5 + Math.abs(s.aim) * 0.5) + s.aim * swing * 0.45;
    ctx.strokeStyle = '#b91c1c'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(batX + 4, batY - 66); ctx.lineTo(batX + 22, batY - 50 + swing * -8); ctx.stroke();
    ctx.save(); ctx.translate(batX + 22, batY - 50 + swing * -8); ctx.rotate(batAngle);
    ctx.fillStyle = '#e7c98a'; ctx.fillRect(-5, 0, 11, 52);
    ctx.fillStyle = '#92400e'; ctx.fillRect(-2.5, -14, 5, 14);
    ctx.restore();
    // Ball
    const ball = (x: number, y: number, r: number) => {
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ctx.beginPath(); ctx.ellipse(x, y + r + 5, r * 0.9, r * 0.35, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x, y, r * 0.72, -0.7, 0.7); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, r * 0.72, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke();
    };
    if (s.phase === 'ball') {
      const d = s.delivery;
      const f = Math.min(1.12, s.ballT / d.duration);
      const y = 118 + (CONTACT_Y[d.length] - 118) * Math.min(1, f);
      const x = CX + LINE_X[d.line] * Math.min(1, f) + Math.sin(Math.min(1, f) * Math.PI) * d.swing;
      // bounce marker
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(CX + LINE_X[d.line] * 0.8, BOUNCE_Y[d.length], 13, 4, 0, 0, 7); ctx.stroke();
      ball(x, y, 5 + Math.min(1, f) * 6.5);
      // arrival ring at contact point
      ctx.strokeStyle = 'rgba(250,204,21,.8)';
      ctx.beginPath(); ctx.arc(CX + LINE_X[d.line], CONTACT_Y[d.length], 15 + Math.sin(s.t * 10) * 2.5, 0, 7); ctx.stroke();
    } else if (s.phase === 'outcome') {
      ball(s.outBall.x, s.outBall.y, 10);
      if (s.outcome) {
        ctx.font = '900 46px system-ui'; ctx.textAlign = 'center';
        ctx.fillStyle = s.outcome.wicket ? '#fecaca' : s.outcome.runs >= 4 ? '#fde68a' : '#ffffff';
        ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 6;
        const label = s.outcome.wicket ? 'WICKET!' : s.outcome.wide ? 'WIDE' : s.outcome.runs === 6 ? 'SIX! 🎉' : s.outcome.runs === 4 ? 'FOUR!' : s.outcome.runs === 0 ? 'DOT BALL' : `${s.outcome.runs} RUN${s.outcome.runs === 1 ? '' : 'S'}`;
        ctx.strokeText(label, CX, 210); ctx.fillText(label, CX, 210);
        ctx.font = '800 19px system-ui'; ctx.fillStyle = '#fff';
        ctx.strokeText(s.outcome.timing, CX, 240); ctx.fillText(s.outcome.timing, CX, 240);
      }
    }
    // Aim label
    ctx.font = '800 15px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillText(s.aim === -1 ? '◀ LEG SIDE' : s.aim === 1 ? 'OFF SIDE ▶' : '▲ STRAIGHT', CX, H - 12);
  }, []);

  useEffect(() => { draw(); }, [draw, status, aim]);

  const finishInnings = useCallback(() => {
    const s = st.current;
    s.phase = 'idle';
    setStatus('over');
    const chased = s.target > 0 && s.runs >= s.target;
    submit(s.runs + (chased ? 10 : 0));
    if (s.target > 0) {
      if (chased) { setCommentary(`🎉 Target chased! ${s.runs}/${s.wickets} — you win with ${12 - s.balls} balls to spare!`); sfx.win(); }
      else if (s.runs === s.target - 1) { setCommentary(`Match tied! ${s.runs}/${s.wickets} chasing ${s.target}. So close!`); sfx.score(); }
      else { setCommentary(`Innings over: ${s.runs}/${s.wickets} chasing ${s.target} — short by ${s.target - s.runs}.`); sfx.over(); }
    } else {
      setCommentary(`Innings complete: ${s.runs} runs for ${s.wickets} wicket${s.wickets === 1 ? '' : 's'} off ${s.balls} balls.`);
      if (s.runs >= 30) sfx.win(); else sfx.over();
    }
  }, [submit]);

  const nextBall = useCallback(() => {
    const s = st.current;
    s.delivery = makeDelivery(s.balls);
    s.phase = 'runup'; s.phaseT = 0; s.ballT = 0; s.swung = false; s.swingAnim = 0; s.outcome = null;
    const d = s.delivery;
    setCommentary(`Ball ${s.balls + 1}: ${d.speed} km/h, ${d.length} length, ${d.line === 'wide' ? 'wide outside off' : `${d.line} stump`}${Math.abs(d.swing) > 9 ? (d.swing > 0 ? ', swinging away' : ', swinging in') : ''}. Get ready…`);
  }, []);

  const applyOutcome = useCallback((o: Outcome) => {
    const s = st.current;
    s.outcome = o;
    s.phase = 'outcome'; s.phaseT = 0;
    s.runs += o.runs;
    if (o.wicket) s.wickets += 1;
    if (!o.wide) s.balls += 1;
    setRuns(s.runs); setWickets(s.wickets); setBalls(s.balls);
    setHistory((h) => [...h, o.wide ? 'wd' : o.wicket ? 'W' : String(o.runs)]);
    setCommentary(o.text);
    // Outgoing ball flight
    const cx = CX + LINE_X[s.delivery.line], cy = CONTACT_Y[s.delivery.length];
    s.outBall = { x: cx, y: cy, vx: 0, vy: 0 };
    if (o.wicket && o.text.includes('BOWLED')) { s.outBall.vx = 26; s.outBall.vy = 90; }
    else if (o.wicket) { s.outBall.vx = s.aim * 150 + 60; s.outBall.vy = -230; }
    else if (o.runs > 0 && !o.wide) {
      const power = 130 + o.runs * 62;
      s.outBall.vx = s.aim * power * 0.85;
      s.outBall.vy = -power * (o.runs >= 6 ? 0.95 : 0.62);
    } else { s.outBall.vx = 40; s.outBall.vy = 120; }
    if (o.wicket) sfx.over();
    else if (o.runs >= 4) sfx.score();
    else if (o.runs > 0) sfx.eat();
    else sfx.hit();
  }, []);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt;
    s.phaseT += dt;
    if (s.swingAnim > 0) s.swingAnim = Math.max(0, s.swingAnim - dt * 3.2);
    if (s.phase === 'runup' && s.phaseT >= 0.78) {
      s.phase = 'ball'; s.phaseT = 0; s.ballT = 0;
    } else if (s.phase === 'ball') {
      s.ballT += dt;
      if (!s.swung && s.ballT > s.delivery.duration + 0.32) {
        applyOutcome(resolve(s.delivery, s.aim, null));
      }
    } else if (s.phase === 'outcome') {
      s.outBall.x += s.outBall.vx * dt;
      s.outBall.y += s.outBall.vy * dt;
      s.outBall.vy += (s.outcome && s.outcome.runs >= 6 ? 300 : 520) * dt;
      if (s.phaseT >= 1.75) {
        const done = s.balls >= 12 || s.wickets >= 3 || (s.target > 0 && s.runs >= s.target);
        if (done) finishInnings();
        else nextBall();
      }
    }
    draw();
  });

  const start = useCallback(() => {
    const s = st.current;
    s.runs = 0; s.wickets = 0; s.balls = 0;
    s.target = mode === 'chase' ? 26 + Math.floor(Math.random() * 13) : 0;
    setRuns(0); setWickets(0); setBalls(0); setHistory([]); setTarget(s.target);
    setStatus('playing');
    sfx.click();
    nextBall();
    if (s.target > 0) setCommentary(`Target: ${s.target} runs off 12 balls, 3 wickets in hand. Aim ◀ ▶, swing with Space/tap!`);
  }, [mode, nextBall]);

  const swing = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'ready' || statusRef.current === 'over') { start(); return; }
    if (statusRef.current !== 'playing' || s.phase !== 'ball' || s.swung) return;
    s.swung = true;
    s.swingAnim = 1;
    const errorMs = (s.ballT - s.delivery.duration) * 1000;
    applyOutcome(resolve(s.delivery, s.aim, errorMs));
  }, [start, applyOutcome]);

  const togglePause = useCallback(() => {
    setStatus((cur) => (cur === 'playing' ? 'paused' : cur === 'paused' ? 'playing' : cur));
  }, []);

  useKeys((e) => {
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) swing(); }
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); setAim(st.current.aim - 1); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); setAim(st.current.aim + 1); }
    else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
    else if (e.code === 'Enter' && statusRef.current !== 'playing') start();
  }, [swing, setAim, togglePause, start]);

  const overs = `${Math.floor(balls / 6)}.${balls % 6}`;
  const needed = target > 0 && status !== 'ready' ? Math.max(0, target - runs) : 0;

  return (
    <div>
      <Hud items={[
        ['Score', `${runs}/${wickets}`],
        ['Overs', `${overs} / 2`],
        ...(target > 0 ? [['Target', target] as [string, number], ['Need', `${needed} off ${12 - balls}`] as [string, string]] : []),
        ['Best', best],
      ]}>
        <select aria-label="Mode" value={mode} disabled={status === 'playing'}
          onChange={(e) => setMode(e.target.value as 'chase' | 'free')}
          className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900">
          <option value="chase">Chase a target</option>
          <option value="free">Free scoring</option>
        </select>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={togglePause}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? togglePause : start}><Play size={15} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-2 text-sm font-medium opacity-80" data-testid="cricket-message" aria-live="polite">
        {status === 'paused' ? 'Paused. Press P or Resume.' : commentary}
      </p>
      {history.length > 0 && (
        <p className="mb-3 flex flex-wrap gap-1" aria-label="Ball by ball">
          {history.map((h, i) => (
            <span key={i} className={`grid h-7 min-w-7 place-items-center rounded-full px-1 text-xs font-black text-white ${
              h === 'W' ? 'bg-red-600' : h === '4' || h === '6' ? 'bg-emerald-600' : h === 'wd' ? 'bg-amber-500' : 'bg-neutral-500'
            }`}>{h}</span>
          ))}
        </p>
      )}
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="cricket-board"
          className="game-canvas h-auto w-full select-none rounded-2xl shadow"
          aria-label="Cricket batting game — tap to swing"
          onPointerDown={(e) => { e.preventDefault(); swing(); }} />
        {(status === 'ready' || status === 'over' || status === 'paused') && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-black/35 text-center text-white">
            <div className="px-4">
              <p className="text-3xl font-black">{status === 'over' ? `🏏 ${runs}/${wickets}` : status === 'paused' ? 'Paused' : '🏏 Cricket Batting'}</p>
              <p className="mt-1 text-sm opacity-90">
                {status === 'over' ? (target > 0 ? `Target was ${target}` : `Best ${Math.max(best, runs)}`) : '12 balls · 3 wickets · time your swing!'}
              </p>
              <button type="button" className="btn-primary pointer-events-auto mt-4" onClick={status === 'paused' ? togglePause : start}>
                <Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Play'}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] items-stretch gap-2">
        <button type="button" className={`min-w-0 flex-1 !px-1 !py-3 text-sm ${aim === -1 ? 'btn-primary' : 'btn-secondary'}`} aria-label="Aim leg side"
          onClick={() => setAim(-1)}><ChevronLeft size={18} /> Leg side</button>
        <button type="button" className={`min-w-0 flex-1 !px-1 !py-3 text-sm ${aim === 0 ? 'btn-primary' : 'btn-secondary'}`} aria-label="Aim straight"
          onClick={() => setAim(0)}>Straight</button>
        <button type="button" className="btn-primary min-w-0 flex-[1.4] !px-1 !py-3 text-base" aria-label="Swing bat"
          onPointerDown={(e) => { e.preventDefault(); swing(); }}>🏏 SWING</button>
        <button type="button" className={`min-w-0 flex-1 !px-1 !py-3 text-sm ${aim === 1 ? 'btn-primary' : 'btn-secondary'}`} aria-label="Aim off side"
          onClick={() => setAim(1)}>Off side <ChevronRight size={18} /></button>
      </div>
    </div>
  );
}
