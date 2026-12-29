import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Baseball: 3-inning game, you bat in the top half and pitch in the bottom.
// Batting — read pitch type/speed/break, swing (Space/click) with timing
// and aim height (mouse / ▲▼); take balls, protect the plate with 2 strikes.
// Pitching — pick Fastball/Curve/Changeup (1/2/3), click a target in or out
// of the zone, and outsmart the CPU hitter. Real count, walks, bases,
// runs and outs.
const W = 760, H = 480;
type PitchKind = 'fast' | 'curve' | 'change';
const PITCHES: Record<PitchKind, { name: string; speed: number; flight: number; breakY: number }> = {
  fast: { name: 'Fastball', speed: 94, flight: 0.62, breakY: 6 },
  curve: { name: 'Curveball', speed: 78, flight: 0.85, breakY: 58 },
  change: { name: 'Changeup', speed: 82, flight: 0.95, breakY: 22 },
};
interface Pitch { kind: PitchKind; t: number; dur: number; zoneX: number; zoneY: number; swung: boolean; resolved: boolean }

export default function Baseball() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    inning: 1, half: 'top' as 'top' | 'bottom', outs: 0, balls: 0, strikes: 0,
    bases: [false, false, false], runs: [0, 0], hits: [0, 0],
    pitch: null as Pitch | null, waitT: 1.2, phase: 'wait' as 'wait' | 'pitch' | 'result' | 'aim',
    resultT: 0, aimY: 0.5, mouseY: 0.5, myPitch: 'fast' as PitchKind, target: { x: 0.5, y: 0.5 },
    msg: '', msgT: 0, swingT: 0, ballFx: null as null | { x: number; y: number; vx: number; vy: number; t: number },
    lastPitch: '', time: 0, cpuSkill: 0.52,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ inning: 1, half: 'Top', outs: 0, balls: 0, strikes: 0, you: 0, cpu: 0, bases: '○○○' });
  const [msg, setMsg] = useState('Top 1st — you bat! Swing with Space/click, aim height with mouse or ▲▼. Take balls!');
  const { best, submit } = useHighScore('baseball-wins');
  const winsRef = useRef(best);
  const statusRef = useRef(status); statusRef.current = status;

  const syncHud = useCallback(() => {
    const s = st.current;
    setHud({
      inning: s.inning, half: s.half === 'top' ? 'Top' : 'Bottom', outs: s.outs,
      balls: s.balls, strikes: s.strikes, you: s.runs[0], cpu: s.runs[1],
      bases: s.bases.map((b) => (b ? '●' : '○')).join(''),
    });
  }, []);

  const reset = useCallback(() => {
    const s = st.current;
    s.inning = 1; s.half = 'top'; s.outs = 0; s.balls = 0; s.strikes = 0;
    s.bases = [false, false, false]; s.runs = [0, 0]; s.hits = [0, 0];
    s.pitch = null; s.phase = 'wait'; s.waitT = 1.4; s.ballFx = null; s.lastPitch = '';
    setMsg('Top 1st — you bat! Swing with Space/click, aim height with mouse or ▲▼. Take balls!');
    syncHud();
  }, [syncHud]);

  const battingSide = () => (st.current.half === 'top' ? 0 : 1); // 0 you, 1 cpu

  const advanceRunners = useCallback((basesHit: number) => {
    const s = st.current;
    const side = battingSide();
    let scored = 0;
    const nb = [false, false, false];
    for (let i = 2; i >= 0; i--) {
      if (!s.bases[i]) continue;
      const dest = i + basesHit;
      if (dest >= 3) scored++; else nb[dest] = true;
    }
    if (basesHit >= 4) scored++;
    else nb[basesHit - 1] = true;
    s.bases = nb;
    s.runs[side] += scored;
    return scored;
  }, []);

  const walk = useCallback(() => {
    const s = st.current;
    const side = battingSide();
    let scored = 0;
    if (s.bases[0] && s.bases[1] && s.bases[2]) scored = 1;
    if (s.bases[0] && s.bases[1]) s.bases[2] = true;
    if (s.bases[0]) s.bases[1] = true;
    s.bases[0] = true;
    s.runs[side] += scored;
    return scored;
  }, []);

  const endHalf = useCallback(() => {
    const s = st.current;
    s.outs = 0; s.balls = 0; s.strikes = 0; s.bases = [false, false, false];
    if (s.half === 'top') {
      s.half = 'bottom';
      s.phase = 'aim';
      setMsg(`Bottom ${s.inning} — you pitch! Pick 1/2/3, click a target in the zone.`);
    } else {
      if (s.inning >= 3) {
        // walk-off / final check (extra innings if tied)
        if (s.runs[0] === s.runs[1]) {
          s.inning++;
          s.half = 'top'; s.phase = 'wait'; s.waitT = 1.6;
          setMsg(`Tied ${s.runs[0]}–${s.runs[1]} — extra innings! Top ${s.inning}, you bat.`);
        } else {
          setStatus('over');
          const won = s.runs[0] > s.runs[1];
          if (won) { winsRef.current += 1; submit(winsRef.current); sfx.win(); } else sfx.over();
          setMsg(won ? `🏆 You win ${s.runs[0]}–${s.runs[1]}!` : `CPU wins ${s.runs[1]}–${s.runs[0]}. Rematch?`);
          syncHud();
          return;
        }
      } else {
        s.inning++;
        s.half = 'top'; s.phase = 'wait'; s.waitT = 1.6;
        setMsg(`Top ${s.inning} — you bat. Score: you ${s.runs[0]}, CPU ${s.runs[1]}.`);
      }
    }
    syncHud();
  }, [submit, syncHud]);

  const recordOut = useCallback((label: string) => {
    const s = st.current;
    s.outs++; s.balls = 0; s.strikes = 0;
    sfx.hit();
    if (s.outs >= 3) {
      s.msg = `${label} — 3 outs, sides switch!`; s.msgT = 2.2;
      s.phase = 'result'; s.resultT = 1.6;
      // endHalf after result pause via flag in step
      (s as { pendingHalf?: boolean }).pendingHalf = true;
    } else {
      s.msg = `${label} — ${s.outs} out${s.outs > 1 ? 's' : ''}.`;
      s.msgT = 2;
      s.phase = 'result'; s.resultT = 1.3;
    }
    syncHud();
  }, [syncHud]);

  const newBatter = useCallback((label: string) => {
    const s = st.current;
    s.balls = 0; s.strikes = 0;
    s.msg = label; s.msgT = 2.2;
    s.phase = 'result'; s.resultT = 1.4;
    syncHud();
  }, [syncHud]);

  const resolvePitch = useCallback((swung: boolean, timingErr: number, aimErr: number) => {
    const s = st.current;
    const p = s.pitch!;
    p.resolved = true;
    const inZone = p.zoneX > 0.12 && p.zoneX < 0.88 && p.zoneY > 0.12 && p.zoneY < 0.88;
    const youBatting = s.half === 'top';
    s.lastPitch = `${PITCHES[p.kind].name} ${PITCHES[p.kind].speed + Math.round(Math.random() * 4 - 2)} mph`;
    if (!swung) {
      if (inZone) {
        s.strikes++;
        if (s.strikes >= 3) recordOut(youBatting ? '😵 Called strike three!' : '🎯 Strike three looking!');
        else { s.msg = `Called strike ${s.strikes}. ${s.lastPitch}.`; s.msgT = 1.6; s.phase = 'result'; s.resultT = 1.0; syncHud(); }
      } else {
        s.balls++;
        if (s.balls >= 4) {
          const scored = walk();
          newBatter(youBatting ? `🚶 Ball four — walk!${scored ? ' Run scores!' : ''}` : `Ball four — CPU walks.${scored ? ' Run scores.' : ''}`);
        } else { s.msg = `Ball ${s.balls}. ${s.lastPitch} missed the zone.`; s.msgT = 1.6; s.phase = 'result'; s.resultT = 1.0; syncHud(); }
      }
      return;
    }
    // swung: quality from timing + aim
    const quality = 1 - Math.min(1, Math.abs(timingErr) * 2.6 + aimErr * 1.5);
    const r = Math.random();
    if (quality < 0.32) {
      s.strikes++;
      if (s.strikes >= 3) recordOut(youBatting ? '💨 Swing and a miss — strikeout!' : '💨 CPU whiffs — strikeout!');
      else { s.msg = `Swing and a miss! Strike ${s.strikes}.`; s.msgT = 1.6; s.phase = 'result'; s.resultT = 1.0; syncHud(); }
      return;
    }
    if (quality < 0.48 && r < 0.55) {
      if (s.strikes < 2) s.strikes++;
      s.msg = 'Fouled off.'; s.msgT = 1.4; s.phase = 'result'; s.resultT = 0.95; syncHud();
      beep(900, 0.05, 'square', 0.03);
      return;
    }
    // ball in play
    const power = quality + (r - 0.5) * 0.22;
    s.ballFx = { x: 612, y: 300, vx: -(260 + power * 420), vy: -(120 + power * 330), t: 0 };
    beep(1150, 0.07, 'square', 0.05);
    const side = battingSide();
    if (power > 0.86) {
      const scored = advanceRunners(4);
      s.hits[side]++;
      newBatter(youBatting ? `🚀 HOME RUN! ${scored} run${scored > 1 ? 's' : ''} score!` : `CPU homers. ${scored} score.`);
      sfx.win();
    } else if (power > 0.74) {
      const scored = advanceRunners(3); s.hits[side]++;
      newBatter(`${youBatting ? '💥 Triple!' : 'CPU triples.'}${scored ? ` ${scored} score.` : ''}`);
    } else if (power > 0.62) {
      const scored = advanceRunners(2); s.hits[side]++;
      newBatter(`${youBatting ? '🔥 Double!' : 'CPU doubles.'}${scored ? ` ${scored} score.` : ''}`);
    } else if (power > 0.5) {
      const scored = advanceRunners(1); s.hits[side]++;
      newBatter(`${youBatting ? '✅ Base hit!' : 'CPU singles.'}${scored ? ` ${scored} score.` : ''}`);
    } else {
      recordOut(r < 0.5 ? '🧤 Grounded out' : '🧤 Flied out');
    }
  }, [advanceRunners, walk, newBatter, recordOut, syncHud]);

  const throwCpuPitch = useCallback(() => {
    const s = st.current;
    const kinds: PitchKind[] = ['fast', 'fast', 'curve', 'change'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    // CPU pitcher aims for zone edges; sometimes misses
    const miss = Math.random() < 0.34;
    const zoneX = miss ? (Math.random() < 0.5 ? Math.random() * 0.14 : 0.86 + Math.random() * 0.14) : 0.18 + Math.random() * 0.64;
    const zoneY = miss && Math.random() < 0.5 ? (Math.random() < 0.5 ? Math.random() * 0.14 : 0.86 + Math.random() * 0.14) : 0.18 + Math.random() * 0.64;
    s.pitch = { kind, t: 0, dur: PITCHES[kind].flight * (0.94 + Math.random() * 0.12), zoneX, zoneY, swung: false, resolved: false };
    s.phase = 'pitch';
  }, []);

  const throwMyPitch = useCallback(() => {
    const s = st.current;
    const kind = s.myPitch;
    // execution error: curve/change harder to locate
    const err = kind === 'fast' ? 0.07 : kind === 'change' ? 0.11 : 0.15;
    const zoneX = Math.max(-0.1, Math.min(1.1, s.target.x + (Math.random() - 0.5) * 2 * err));
    const zoneY = Math.max(-0.1, Math.min(1.1, s.target.y + (Math.random() - 0.5) * 2 * err));
    s.pitch = { kind, t: 0, dur: PITCHES[kind].flight, zoneX, zoneY, swung: false, resolved: false };
    s.phase = 'pitch';
    beep(500, 0.06, 'triangle', 0.03);
  }, []);

  const swing = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'ready') { setStatus('playing'); return; }
    if (statusRef.current !== 'playing' || s.half !== 'top') return;
    s.swingT = 0.28;
    if (s.phase === 'pitch' && s.pitch && !s.pitch.resolved) {
      const p = s.pitch;
      const timingErr = p.t / p.dur - 1; // 0 = perfect contact point
      if (timingErr < -0.42) { s.msg = 'Way early — wait for the ball!'; s.msgT = 1.2; return; }
      const aimErr = Math.abs(s.aimY - p.zoneY);
      p.swung = true;
      resolvePitch(true, timingErr, aimErr);
    }
  }, [resolvePitch]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); if (!e.repeat) swing(); }
      if (k === 'arrowup') { e.preventDefault(); st.current.aimY = Math.max(0, st.current.aimY - 0.14); }
      if (k === 'arrowdown') { e.preventDefault(); st.current.aimY = Math.min(1, st.current.aimY + 0.14); }
      if (k === '1') st.current.myPitch = 'fast';
      if (k === '2') st.current.myPitch = 'curve';
      if (k === '3') st.current.myPitch = 'change';
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [swing]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // stadium
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0c4a6e'); sky.addColorStop(0.55, '#0369a1'); sky.addColorStop(0.56, '#166534'); sky.addColorStop(1, '#14532d');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 90; i++) ctx.fillRect((i * 83) % W, 18 + ((i * 37) % 120), 3, 3);
    ctx.fillStyle = '#fef08a';
    for (const fx of [70, W - 70]) { ctx.beginPath(); ctx.arc(fx, 42, 15, 0, 7); ctx.fill(); }
    // grass stripes
    for (let i = 0; i < 8; i++) if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(i * 95, 268, 95, H - 268); }
    // dirt mound + home
    ctx.fillStyle = '#b45309';
    ctx.beginPath(); ctx.ellipse(190, 392, 74, 20, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(618, 398, 66, 18, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(176, 380, 28, 6);
    ctx.beginPath();
    ctx.moveTo(604, 392); ctx.lineTo(632, 392); ctx.lineTo(632, 404); ctx.lineTo(618, 412); ctx.lineTo(604, 404);
    ctx.closePath(); ctx.fill();
    // bases mini-diamond (top-left inset)
    ctx.save(); ctx.translate(66, 92);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(-46, -46, 92, 92);
    const basePos = [[26, 0], [0, -26], [-26, 0]];
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.beginPath();
    ctx.moveTo(0, 26); ctx.lineTo(26, 0); ctx.lineTo(0, -26); ctx.lineTo(-26, 0); ctx.closePath(); ctx.stroke();
    basePos.forEach(([bx, by], i) => {
      ctx.fillStyle = s.bases[i] ? '#fde047' : '#e5e7eb';
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.PI / 4); ctx.fillRect(-6, -6, 12, 12); ctx.restore();
    });
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('BASES', 0, 42);
    ctx.restore();
    // strike zone
    const zx = 648, zy = 238, zw = 66, zh = 118;
    ctx.strokeStyle = 'rgba(253,224,71,.9)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(zx, zy, zw, zh);
    ctx.strokeStyle = 'rgba(253,224,71,.35)'; ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(zx + (zw / 3) * i, zy); ctx.lineTo(zx + (zw / 3) * i, zy + zh); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zx, zy + (zh / 3) * i); ctx.lineTo(zx + zw, zy + (zh / 3) * i); ctx.stroke();
    }
    if (s.half === 'bottom' && s.phase === 'aim') {
      ctx.fillStyle = '#f472b6';
      ctx.beginPath(); ctx.arc(zx + s.target.x * zw, zy + s.target.y * zh, 7, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    if (s.half === 'top') {
      // aim marker
      ctx.fillStyle = '#38bdf8';
      const ay = zy + s.aimY * zh;
      ctx.beginPath(); ctx.moveTo(zx - 16, ay); ctx.lineTo(zx - 4, ay - 7); ctx.lineTo(zx - 4, ay + 7); ctx.closePath(); ctx.fill();
    }
    // pitcher + batter
    ctx.font = '54px system-ui'; ctx.textAlign = 'center';
    const windup = s.phase === 'wait' && s.half === 'top' ? Math.sin(s.time * 6) * 4 : 0;
    ctx.fillText(s.half === 'top' ? '🧢' : '🦸', 190, 372 + windup * 0.4);
    ctx.font = '30px system-ui';
    ctx.fillText('⚾', 216, 330 + windup);
    ctx.font = '54px system-ui';
    ctx.save();
    ctx.translate(596, 372);
    if (s.swingT > 0) ctx.rotate(-0.5 + (0.28 - s.swingT) * 3.2);
    ctx.fillText(s.half === 'top' ? '🦸' : '🧢', 0, 0);
    ctx.restore();
    ctx.font = '34px system-ui';
    ctx.save(); ctx.translate(622, 322);
    ctx.rotate(s.swingT > 0 ? -1.9 + (0.28 - s.swingT) * 7 : -0.7);
    ctx.fillText('🏏', 0, 0);
    ctx.restore();
    ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText(s.half === 'top' ? 'CPU pitcher' : 'YOU pitch', 190, 428);
    ctx.fillText(s.half === 'top' ? 'YOU bat' : 'CPU batter', 596, 428);
    // pitch ball
    if (s.phase === 'pitch' && s.pitch) {
      const p = s.pitch;
      const t = Math.min(1, p.t / p.dur);
      const bx = 222 + (zx + p.zoneX * zw - 222) * t;
      const by = 330 + (zy + p.zoneY * zh - 330) * t + Math.sin(t * Math.PI) * -14 + PITCHES[p.kind].breakY * t * t * 0.55;
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(bx, 404, 9, 3.5, 0, 0, 7); ctx.fill();
      ctx.font = `${15 + t * 13}px system-ui`;
      ctx.fillText('⚾', bx, by);
    }
    if (s.ballFx) {
      ctx.font = '24px system-ui';
      ctx.fillText('⚾', s.ballFx.x, s.ballFx.y);
    }
    if (s.lastPitch) {
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(W - 252, 16, 236, 34);
      ctx.fillStyle = '#fde68a'; ctx.font = 'bold 16px system-ui';
      ctx.fillText(s.lastPitch, W - 134, 38);
    }
    if (s.half === 'bottom') {
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(W / 2 - 190, 16, 380, 34);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui';
      ctx.fillText(`Pitch: ${PITCHES[s.myPitch].name} (1 fast · 2 curve · 3 change) — click zone to throw`, W / 2, 38);
    }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W / 2 - 260, H - 58, 520, 42);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 19px system-ui';
      ctx.fillText(s.msg, W / 2, H - 31);
    }
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui';
      ctx.fillText('⚾ Baseball', W / 2, H / 2 - 16);
      ctx.font = '16px system-ui';
      ctx.fillText('3 innings — bat the top, pitch the bottom. Click / Space to start!', W / 2, H / 2 + 20);
    }
  }, []);

  useEffect(() => { draw(); }, [draw, status]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    s.time += dt;
    if (s.msgT > 0) s.msgT -= dt;
    if (s.swingT > 0) s.swingT -= dt;
    if (s.ballFx) {
      s.ballFx.t += dt;
      s.ballFx.vy += 520 * dt;
      s.ballFx.x += s.ballFx.vx * dt;
      s.ballFx.y += s.ballFx.vy * dt;
      if (s.ballFx.t > 1.3) s.ballFx = null;
    }
    if (s.phase === 'wait') {
      s.waitT -= dt;
      if (s.waitT <= 0 && s.half === 'top') throwCpuPitch();
    } else if (s.phase === 'result') {
      s.resultT -= dt;
      if (s.resultT <= 0) {
        if ((s as { pendingHalf?: boolean }).pendingHalf) {
          (s as { pendingHalf?: boolean }).pendingHalf = false;
          endHalf();
        } else if (s.half === 'top') { s.phase = 'wait'; s.waitT = 0.9; }
        else s.phase = 'aim';
      }
    } else if (s.phase === 'pitch' && s.pitch && !s.pitch.resolved) {
      s.pitch.t += dt;
      const p = s.pitch;
      if (s.half === 'bottom' && p.t / p.dur >= 0.97) {
        // CPU batter decides
        const inZone = p.zoneX > 0.12 && p.zoneX < 0.88 && p.zoneY > 0.12 && p.zoneY < 0.88;
        const chase = inZone ? 0.86 : s.strikes === 2 ? 0.42 : 0.22;
        if (Math.random() < chase) {
          s.swingT = 0.28;
          const edge = Math.min(p.zoneX, 1 - p.zoneX, p.zoneY, 1 - p.zoneY);
          const difficulty = (p.kind === 'curve' ? 0.16 : p.kind === 'change' ? 0.1 : 0) + Math.max(0, 0.2 - edge) * 0.9;
          const timingErr = (Math.random() - 0.5) * (0.34 + difficulty) + (p.kind === 'change' ? -0.07 : 0);
          const aimErr = Math.abs((Math.random() - 0.5) * (0.5 + difficulty * 1.6));
          resolvePitch(true, timingErr, aimErr);
        } else resolvePitch(false, 0, 0);
      } else if (s.half === 'top' && p.t > p.dur * 1.22) {
        resolvePitch(false, 0, 0); // took the pitch
      }
    }
    draw();
  }, [draw, throwCpuPitch, resolvePitch, endHalf]);

  useRaf(status === 'playing', step);

  const onPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    const s = st.current;
    s.mouseY = Math.max(0, Math.min(1, (y - 238) / 118));
    if (e.type === 'pointermove') { if (s.half === 'top') s.aimY = s.mouseY; return; }
    e.preventDefault();
    if (status === 'ready') { setStatus('playing'); return; }
    if (status !== 'playing') return;
    if (s.half === 'top') { s.aimY = s.mouseY; swing(); }
    else if (s.phase === 'aim') {
      s.target = {
        x: Math.max(-0.25, Math.min(1.25, (x - 648) / 66)),
        y: Math.max(-0.25, Math.min(1.25, (y - 238) / 118)),
      };
      throwMyPitch();
    }
  };

  return (
    <div data-testid="baseball-board" data-inning={hud.inning} data-half={hud.half} data-outs={hud.outs}
      data-balls={hud.balls} data-strikes={hud.strikes} data-you={hud.you} data-cpu={hud.cpu} data-status={status}>
      <Hud items={[['Inning', `${hud.half} ${hud.inning}`], ['You', hud.you], ['CPU', hud.cpu], ['Outs', hud.outs], ['Count', `${hud.balls}-${hud.strikes}`], ['Bases', hud.bases], ['Wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : msg}</p>
      <canvas ref={canvasRef} width={W} height={H}
        onPointerDown={onPointer} onPointerMove={onPointer}
        className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Baseball game canvas" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="btn-primary !px-7 !py-3" onPointerDown={(e) => { e.preventDefault(); swing(); }}>🏏 Swing (Space)</button>
        <button type="button" className="chip" onClick={() => { st.current.myPitch = 'fast'; }}>1 Fastball</button>
        <button type="button" className="chip" onClick={() => { st.current.myPitch = 'curve'; }}>2 Curveball</button>
        <button type="button" className="chip" onClick={() => { st.current.myPitch = 'change'; }}>3 Changeup</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">Curveballs break down late — aim low. Changeups look like fastballs but arrive late. Pitching: corners are hardest to hit, but missing the zone walks batters.</p>
    </div>
  );
}
