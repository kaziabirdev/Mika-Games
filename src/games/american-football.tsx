import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// American Football (mini) — call plays, time the throw/run meter, and drive
// the field over four 2-minute quarters. Run / short pass / deep pass on
// offence; run defence / pass defence / blitz when the CPU has the ball.
// Real downs, distance, field position, field goals, punts, turnovers and
// overtime (first score wins). Three CPU strengths.
const W = 760, H = 430;
type Phase = 'ready' | 'offense' | 'meter' | 'anim' | 'defense' | 'paused' | 'over';
type PlayKind = 'run' | 'short' | 'deep' | 'kick';
interface Anim { t: number; dur: number; from: number; to: number; kind: string; apply: () => void }

export default function AmericanFootball() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    you: 0, cpu: 0, quarter: 1, clock: 120, yard: 25, down: 1, dist: 10,
    possession: 0 as 0 | 1, play: 'run' as PlayKind, meter: 0, meterDir: 1,
    anim: null as Anim | null, difficulty: 2, overtime: false, plays: 0,
    lastGain: 0, flash: '',
  });
  const [phase, setPhase] = useState<Phase>('ready');
  const [hud, setHud] = useState({ you: 0, cpu: 0, quarter: 1, clock: '2:00', yard: 25, down: 1, dist: 10, possession: 0 });
  const [msg, setMsg] = useState('You receive the kickoff at your 25. Call a play!');
  const [meterPos, setMeterPos] = useState(0);
  const { best, submit } = useHighScore('american-football-points');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const prevPhase = useRef<Phase>('offense');

  const sync = useCallback(() => {
    const s = st.current;
    setHud({
      you: s.you, cpu: s.cpu, quarter: s.quarter,
      clock: `${Math.floor(Math.max(0, s.clock) / 60)}:${String(Math.floor(Math.max(0, s.clock) % 60)).padStart(2, '0')}`,
      yard: Math.round(s.yard), down: s.down, dist: Math.max(1, Math.round(s.dist)), possession: s.possession,
    });
  }, []);

  const reset = useCallback((difficulty: number) => {
    const s = st.current;
    s.you = 0; s.cpu = 0; s.quarter = 1; s.clock = 120; s.yard = 25;
    s.down = 1; s.dist = 10; s.possession = 0; s.anim = null;
    s.difficulty = difficulty; s.overtime = false; s.plays = 0; s.lastGain = 0;
    setPhase('ready');
    setMsg('You receive the kickoff at your 25. Call a play!');
    sync();
  }, [sync]);

  const endGame = useCallback(() => {
    const s = st.current;
    submit(s.you);
    if (s.you > s.cpu) sfx.win(); else sfx.over();
    setMsg(s.you > s.cpu
      ? `🏆 You win ${s.you}–${s.cpu}! Champions of the mini gridiron.`
      : s.you < s.cpu
        ? `Final: CPU wins ${s.cpu}–${s.you}. Run it back?`
        : `Final: ${s.you}–${s.cpu} draw.`);
    setPhase('over');
    sync();
  }, [submit, sync]);

  const tickClock = useCallback((seconds: number) => {
    const s = st.current;
    s.clock -= seconds;
    if (s.clock > 0) return false;
    if (s.quarter < 4) {
      s.quarter += 1;
      s.clock = 120;
      setMsg(`⏱️ Quarter ${s.quarter} begins. ${s.possession === 0 ? 'Your ball.' : 'CPU ball — call your defence.'}`);
      return false;
    }
    if (s.you === s.cpu && !s.overtime) {
      s.overtime = true;
      s.quarter = 5;
      s.clock = 120;
      s.possession = 0; s.yard = 25; s.down = 1; s.dist = 10;
      setMsg('⏱️ Overtime! First score wins. Your ball at the 25.');
      return false;
    }
    endGame();
    return true;
  }, [endGame]);

  const scorePlay = useCallback((team: 0 | 1, points: number, text: string) => {
    const s = st.current;
    if (team === 0) s.you += points; else s.cpu += points;
    s.flash = text;
    if (s.overtime) { endGame(); return; }
    // kickoff to the other team
    s.possession = team === 0 ? 1 : 0;
    s.yard = 25; s.down = 1; s.dist = 10;
    setMsg(`${text} ${s.possession === 0 ? 'You receive the kickoff at your 25.' : 'CPU receives at their 25 — call your defence.'}`);
    if (!tickClock(8)) setPhase(s.possession === 0 ? 'offense' : 'defense');
    sync();
  }, [endGame, sync, tickClock]);

  const applyGain = useCallback((gain: number, text: string, turnover = false) => {
    const s = st.current;
    const team = s.possession;
    s.lastGain = gain;
    s.yard += gain;
    if (!turnover && s.yard >= 100) {
      scorePlay(team, 7, `🏈 TOUCHDOWN ${team === 0 ? 'YOU' : 'CPU'}! ${text}`);
      return;
    }
    if (!turnover && s.yard <= 0) {
      scorePlay(team === 0 ? 1 : 0, 2, `Safety! ${text}`);
      return;
    }
    if (turnover) {
      s.possession = team === 0 ? 1 : 0;
      s.yard = Math.max(2, Math.min(98, 100 - s.yard));
      s.down = 1; s.dist = Math.min(10, 100 - s.yard);
      setMsg(`${text} ${s.possession === 0 ? 'Your ball!' : 'CPU ball — defend!'}`);
    } else if (gain >= s.dist) {
      s.down = 1;
      s.dist = Math.min(10, 100 - s.yard);
      setMsg(`${text} First down!`);
    } else {
      s.down += 1;
      s.dist -= gain;
      if (s.down > 4) {
        s.possession = team === 0 ? 1 : 0;
        s.yard = Math.max(2, Math.min(98, 100 - s.yard));
        s.down = 1; s.dist = Math.min(10, 100 - s.yard);
        setMsg(`${text} Turnover on downs! ${s.possession === 0 ? 'Your ball.' : 'CPU ball.'}`);
      } else {
        setMsg(`${text} ${['', '1st', '2nd', '3rd', '4th'][s.down]} & ${Math.max(1, Math.round(s.dist))}.`);
      }
    }
    if (!tickClock(16 + Math.random() * 16)) setPhase(s.possession === 0 ? 'offense' : 'defense');
    sync();
  }, [scorePlay, sync, tickClock]);

  const callPlay = (play: PlayKind) => {
    const s = st.current;
    if (phaseRef.current === 'ready') setPhase('offense');
    if (phaseRef.current !== 'offense' && phaseRef.current !== 'ready') return;
    s.play = play;
    s.meter = 0; s.meterDir = 1;
    setPhase('meter');
    setMsg(play === 'kick'
      ? (s.yard >= 55 ? `Field goal try from ${Math.round(100 - s.yard + 17)} yards — stop the needle in the green!` : 'Punt it away — stop the needle in the green for a booming punt!')
      : 'Stop the needle in the green zone for a perfect play!');
  };

  const resolveOffense = useCallback(() => {
    const s = st.current;
    const quality = 1 - Math.abs(s.meter - 0.5) * 2; // 1 = perfect centre
    const cpuDef = Math.random() < 0.5 ? 'run' : 'pass';
    const diff = s.difficulty; // 1..3
    let gain = 0;
    let text = '';
    let turnover = false;
    if (s.play === 'kick') {
      if (s.yard >= 55) {
        const dist = 100 - s.yard + 17;
        const chance = Math.max(0.15, Math.min(0.97, 1.08 - dist / 78 + (quality - 0.5) * 0.55));
        const from = s.yard;
        s.anim = {
          t: 0, dur: 1.1, from, to: 104, kind: 'kick',
          apply: () => {
            if (Math.random() < chance) scorePlay(0, 3, `🦵 ${Math.round(dist)}-yard field goal is GOOD!`);
            else {
              s.possession = 1; s.yard = Math.max(20, 100 - from); s.down = 1; s.dist = 10;
              setMsg('❌ Field goal missed! CPU ball.');
              if (!tickClock(10)) setPhase('defense');
              sync();
            }
          },
        };
        setPhase('anim');
        return;
      }
      const punt = Math.round(34 + quality * 22);
      const from = s.yard;
      s.anim = {
        t: 0, dur: 1.1, from, to: Math.min(99, from + punt), kind: 'kick',
        apply: () => {
          s.possession = 1;
          s.yard = Math.max(2, 100 - (from + punt));
          if (from + punt >= 100) s.yard = 20;
          s.down = 1; s.dist = 10;
          setMsg(`🦵 Punt of ${punt} yards. CPU ball at their ${Math.round(s.yard)} — defend!`);
          if (!tickClock(10)) setPhase('defense');
          sync();
        },
      };
      setPhase('anim');
      return;
    }
    const matched = (s.play === 'run' && cpuDef === 'run') || (s.play !== 'run' && cpuDef === 'pass');
    const base = s.play === 'run' ? 4.2 : s.play === 'short' ? 6.4 : 13;
    const spread = s.play === 'run' ? 4.5 : s.play === 'short' ? 6 : 15;
    gain = Math.round(base + (Math.random() - 0.42) * spread + quality * (s.play === 'deep' ? 13 : 6) - (matched ? 3.4 : 0) - (diff - 2) * 1.1);
    const turnoverChance = (s.play === 'deep' ? 0.10 : s.play === 'short' ? 0.055 : 0.03) + (1 - quality) * 0.10 + (matched ? 0.035 : 0);
    if (Math.random() < turnoverChance) {
      turnover = true;
      gain = s.play === 'run' ? Math.max(0, gain) : Math.round(6 + Math.random() * 16);
      text = s.play === 'run' ? '💥 Fumble! The CPU recovers.' : '🙌 Intercepted by the CPU!';
      sfx.hit();
    } else if (gain <= -3) {
      text = s.play === 'run' ? `🧱 Stuffed at the line (${gain}).` : `💥 Sacked for ${gain}!`;
    } else if (gain <= 0) {
      text = s.play === 'run' ? 'No gain — the defence read it.' : 'Incomplete pass.';
      gain = Math.min(0, gain);
    } else if (gain >= 22) {
      text = `🚀 Huge play! +${gain} yards!`;
      sfx.score();
    } else {
      text = `${s.play === 'run' ? '🏃 Run' : s.play === 'short' ? '🎯 Short pass' : '🌠 Deep ball'} for +${gain}.`;
      beep(760, 0.07);
    }
    const from = s.yard;
    s.plays += 1;
    s.anim = { t: 0, dur: 1.15, from, to: Math.max(0, Math.min(104, from + gain)), kind: s.play, apply: () => applyGain(gain, text, turnover) };
    setPhase('anim');
  }, [applyGain, scorePlay, sync, tickClock]);

  const callDefense = (call: 'run' | 'pass' | 'blitz') => {
    const s = st.current;
    if (phaseRef.current !== 'defense') return;
    const diff = s.difficulty;
    // CPU decides: 4th down logic
    if (s.down === 4) {
      if (s.yard >= 62) {
        const dist = 100 - s.yard + 17;
        const chance = Math.max(0.2, Math.min(0.95, 1.05 - dist / 80));
        const from = s.yard;
        s.anim = {
          t: 0, dur: 1.1, from, to: 104, kind: 'kick',
          apply: () => {
            if (Math.random() < chance) scorePlay(1, 3, `🦵 CPU ${Math.round(dist)}-yard field goal is good.`);
            else {
              s.possession = 0; s.yard = Math.max(20, 100 - from); s.down = 1; s.dist = 10;
              setMsg('❌ CPU field goal missed! Your ball.');
              if (!tickClock(10)) setPhase('offense');
              sync();
            }
          },
        };
        setPhase('anim');
        return;
      }
      if (s.yard < 45 && s.dist > 2) {
        const punt = Math.round(38 + Math.random() * 12);
        const from = s.yard;
        s.anim = {
          t: 0, dur: 1.1, from, to: Math.min(99, from + punt), kind: 'kick',
          apply: () => {
            s.possession = 0;
            s.yard = from + punt >= 100 ? 20 : Math.max(2, 100 - (from + punt));
            s.down = 1; s.dist = 10;
            setMsg(`🦵 CPU punts ${punt} yards. Your ball at your ${Math.round(s.yard)}.`);
            if (!tickClock(10)) setPhase('offense');
            sync();
          },
        };
        setPhase('anim');
        return;
      }
    }
    const cpuPlay = Math.random() < 0.44 ? 'run' : Math.random() < 0.68 ? 'short' : 'deep';
    const matched = (cpuPlay === 'run' && call === 'run') || (cpuPlay !== 'run' && call === 'pass');
    const base = cpuPlay === 'run' ? 4.4 : cpuPlay === 'short' ? 6.6 : 13.5;
    const spread = cpuPlay === 'run' ? 4.6 : cpuPlay === 'short' ? 6.2 : 15;
    let gain = Math.round(base + (Math.random() - 0.42) * spread - (matched ? 4.2 : 0) - (call === 'blitz' ? 1.6 : 0) + (diff - 2) * 1.5);
    let turnover = false;
    let text = '';
    const turnoverChance = (call === 'blitz' ? 0.11 : matched ? 0.085 : 0.04) + (cpuPlay === 'deep' ? 0.04 : 0);
    if (Math.random() < turnoverChance) {
      turnover = true;
      gain = Math.max(0, Math.round(gain / 2));
      text = cpuPlay === 'run' ? '💥 FUMBLE! You recover!' : '🙌 INTERCEPTED by your defence!';
      sfx.score();
    } else if (gain <= -3) {
      text = call === 'blitz' ? `🔥 Blitz sack! CPU loses ${-gain}.` : `🧱 Defence stuffs it (${gain}).`;
    } else if (gain <= 0) {
      text = cpuPlay === 'run' ? 'No gain — wall of defenders.' : 'Incomplete — well covered.';
      gain = Math.min(0, gain);
    } else if (gain >= 22) {
      text = `😬 CPU breaks a huge play +${gain}.`;
    } else {
      text = `CPU ${cpuPlay === 'run' ? 'runs' : cpuPlay === 'short' ? 'short pass' : 'deep ball'} for +${gain}.`;
    }
    const from = s.yard;
    s.anim = { t: 0, dur: 1.15, from, to: Math.max(0, Math.min(104, from + gain)), kind: cpuPlay, apply: () => applyGain(gain, text, turnover) };
    setPhase('anim');
  };

  const step = useCallback((dt: number) => {
    const s = st.current;
    if (phaseRef.current === 'meter') {
      s.meter += s.meterDir * dt * 1.45;
      if (s.meter > 1) { s.meter = 1; s.meterDir = -1; }
      if (s.meter < 0) { s.meter = 0; s.meterDir = 1; }
      setMeterPos(s.meter);
    }
    if (phaseRef.current === 'anim' && s.anim) {
      s.anim.t += dt;
      if (s.anim.t >= s.anim.dur) {
        const apply = s.anim.apply;
        s.anim = null;
        apply();
      }
    }
    draw();
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // Field: x maps yard -10..110 (endzones included). CPU drives left→right
    // on screen when they have the ball? Keep one orientation: offence always
    // attacks the right endzone, so flip coordinates on CPU possession.
    const flip = s.possession === 1;
    const X = (yard: number) => {
      const y = flip ? 100 - yard : yard;
      return 58 + ((y + 10) / 120) * (W - 116);
    };
    ctx.fillStyle = '#166534'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
      const x0 = 58 + (i / 12) * (W - 116);
      ctx.fillRect(x0, 34, (W - 116) / 12, H - 68);
    }
    // endzones
    ctx.fillStyle = flip ? '#1d4ed8' : '#7c3aed';
    ctx.fillRect(58, 34, (W - 116) / 12, H - 68);
    ctx.fillStyle = flip ? '#7c3aed' : '#b91c1c';
    ctx.fillRect(W - 58 - (W - 116) / 12, 34, (W - 116) / 12, H - 68);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'black 19px system-ui'; ctx.textAlign = 'center';
    ctx.translate(58 + (W - 116) / 24, H / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText(flip ? 'YOU' : 'Mika', 0, 6);
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'black 19px system-ui'; ctx.textAlign = 'center';
    ctx.translate(W - 58 - (W - 116) / 24, H / 2); ctx.rotate(Math.PI / 2);
    ctx.fillText(flip ? 'Mika' : 'CPU', 0, 6);
    ctx.restore();
    // yard lines + numbers
    ctx.strokeStyle = 'rgba(248,250,252,0.85)'; ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(248,250,252,0.9)';
    ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
    for (let yard = 0; yard <= 100; yard += 10) {
      const x = X(flip ? 100 - yard : yard);
      ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, H - 34); ctx.stroke();
      const label = yard <= 50 ? yard : 100 - yard;
      if (yard > 0 && yard < 100) {
        ctx.fillText(String(label), x, 62);
        ctx.fillText(String(label), x, H - 48);
      }
    }
    // hash marks
    ctx.strokeStyle = 'rgba(248,250,252,0.7)'; ctx.lineWidth = 2;
    for (let yard = 0; yard <= 100; yard += 2) {
      const x = X(yard);
      ctx.beginPath();
      ctx.moveTo(x, H / 2 - 52); ctx.lineTo(x, H / 2 - 40);
      ctx.moveTo(x, H / 2 + 40); ctx.lineTo(x, H / 2 + 52);
      ctx.stroke();
    }
    // line of scrimmage + line to gain
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(X(s.yard), 34); ctx.lineTo(X(s.yard), H - 34); ctx.stroke();
    const gainYard = Math.min(100, s.yard + s.dist);
    ctx.strokeStyle = '#facc15';
    ctx.beginPath(); ctx.moveTo(X(gainYard), 34); ctx.lineTo(X(gainYard), H - 34); ctx.stroke();
    // formation dots
    const anim = s.anim;
    const ballYard = anim ? anim.from + (anim.to - anim.from) * Math.min(1, anim.t / anim.dur) : s.yard;
    const dirSign = flip ? -1 : 1;
    const offColor = s.possession === 0 ? '#2563eb' : '#dc2626';
    const defColor = s.possession === 0 ? '#dc2626' : '#2563eb';
    const formation: [number, number][] = [[0, 0], [-0.4, -34], [-0.4, 34], [-1.2, -62], [-1.2, 62], [0.6, -92], [0.6, 92], [-2.6, 0]];
    for (const [dy, oy] of formation) {
      const x = X(s.yard + dy * dirSign * (flip ? -1 : 1));
      ctx.fillStyle = offColor;
      ctx.beginPath(); ctx.arc(x, H / 2 + oy, 11, 0, 7); ctx.fill();
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2; ctx.stroke();
    }
    const defence: [number, number][] = [[2.2, -30], [2.2, 30], [3.4, -70], [3.4, 70], [5.5, 0], [8, -105], [8, 105]];
    for (const [dy, oy] of defence) {
      const x = X(s.yard + dy);
      ctx.fillStyle = defColor;
      ctx.beginPath(); ctx.arc(x, H / 2 + oy, 11, 0, 7); ctx.fill();
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2; ctx.stroke();
    }
    // ball (arc for passes/kicks)
    const bx = X(ballYard);
    let by = H / 2;
    if (anim && (anim.kind === 'short' || anim.kind === 'deep' || anim.kind === 'kick')) {
      const p = Math.min(1, anim.t / anim.dur);
      by = H / 2 - Math.sin(p * Math.PI) * (anim.kind === 'deep' || anim.kind === 'kick' ? 120 : 64);
      ctx.strokeStyle = 'rgba(254,240,138,0.75)'; ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      ctx.moveTo(X(anim.from), H / 2);
      ctx.quadraticCurveTo((X(anim.from) + X(anim.to)) / 2, H / 2 - (anim.kind === 'short' ? 128 : 240), X(anim.to), H / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(0.7);
    ctx.fillStyle = '#92400e';
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 9.5, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.stroke();
    ctx.restore();
    // score bug
    ctx.fillStyle = 'rgba(2,6,23,0.78)';
    ctx.beginPath(); ctx.roundRect(14, 10, 330, 42, 12); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 19px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`YOU ${s.you} — ${s.cpu} CPU`, 28, 38);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(s.overtime ? 'OT' : `Q${s.quarter}`, 218, 38);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${Math.floor(Math.max(0, s.clock) / 60)}:${String(Math.floor(Math.max(0, s.clock) % 60)).padStart(2, '0')}`, 262, 38);
    ctx.fillStyle = 'rgba(2,6,23,0.78)';
    ctx.beginPath(); ctx.roundRect(W - 250, 10, 236, 42, 12); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`${s.possession === 0 ? '🏈 Your ball' : '🛡️ CPU ball'} · ${['', '1st', '2nd', '3rd', '4th'][s.down]} & ${Math.max(1, Math.round(s.dist))}`, W - 132, 38);
  }, []);

  useRaf(phase === 'meter' || phase === 'anim', step);
  useEffect(() => { draw(); }, [draw, phase, hud]);

  useKeys((e) => {
    const k = e.key;
    if (phaseRef.current === 'offense' || phaseRef.current === 'ready') {
      if (k === '1') callPlay('run');
      if (k === '2') callPlay('short');
      if (k === '3') callPlay('deep');
      if (k === '4') callPlay('kick');
    } else if (phaseRef.current === 'defense') {
      if (k === '1') callDefense('run');
      if (k === '2') callDefense('pass');
      if (k === '3') callDefense('blitz');
    } else if (phaseRef.current === 'meter' && k === ' ') {
      e.preventDefault();
      resolveOffense();
    }
  }, [resolveOffense, phase]);

  const togglePause = () => {
    if (phase === 'paused') setPhase(prevPhase.current);
    else if (phase === 'meter' || phase === 'anim' || phase === 'offense' || phase === 'defense') {
      prevPhase.current = phase;
      setPhase('paused');
    }
  };

  return (
    <div data-testid="american-football-board" data-you={hud.you} data-cpu={hud.cpu} data-yard={hud.yard}
      data-down={hud.down} data-quarter={hud.quarter} data-possession={hud.possession} data-phase={phase}>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Quarter', hud.quarter > 4 ? 'OT' : hud.quarter], ['Clock', hud.clock], ['Ball on', hud.yard], ['Down', `${hud.down} & ${hud.dist}`], ['Best pts', best]]}>
        {[1, 2, 3].map((d) => (
          <button key={d} type="button" className="btn-secondary !px-3 !py-2" onClick={() => { reset(d); setPhase('offense'); }}>
            {d === 1 ? 'Rookie' : d === 2 ? 'Pro' : 'All-Pro'}
          </button>
        ))}
        <button type="button" className="btn-secondary" onClick={togglePause}>
          {phase === 'paused' ? <Play size={16} /> : <Pause size={16} />} {phase === 'paused' ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(st.current.difficulty); setPhase('offense'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-6 text-center text-sm font-semibold" role="status" aria-live="polite">
        {phase === 'paused' ? '⏸ Paused' : msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="American Football game canvas" />

      {phase === 'meter' && (
        <div className="mx-auto mt-4 max-w-xl">
          <div className="relative h-7 overflow-hidden rounded-full bg-gradient-to-r from-red-500 via-amber-300 to-red-500">
            <div className="absolute left-[42%] top-0 h-full w-[16%] bg-emerald-500/90" />
            <div className="absolute top-0 h-full w-1.5 bg-neutral-950 shadow" style={{ left: `calc(${(meterPos * 100).toFixed(1)}% - 3px)` }} />
          </div>
          <button type="button" className="btn-primary mt-3 w-full !py-3 text-base" onClick={resolveOffense}>🏈 Snap it! (Space)</button>
        </div>
      )}
      {(phase === 'offense' || phase === 'ready') && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary !px-4 !py-3" onClick={() => callPlay('run')}>🏃 Run (1)</button>
          <button type="button" className="btn-primary !px-4 !py-3" onClick={() => callPlay('short')}>🎯 Short pass (2)</button>
          <button type="button" className="btn-primary !px-4 !py-3" onClick={() => callPlay('deep')}>🌠 Deep pass (3)</button>
          <button type="button" className="btn-secondary !px-4 !py-3" onClick={() => callPlay('kick')}>
            🦵 {hud.yard >= 55 ? `Field goal ${Math.round(100 - hud.yard + 17)}yd` : 'Punt'} (4)
          </button>
        </div>
      )}
      {phase === 'defense' && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-primary !px-4 !py-3" onClick={() => callDefense('run')}>🧱 Run defence (1)</button>
          <button type="button" className="btn-primary !px-4 !py-3" onClick={() => callDefense('pass')}>🙌 Pass defence (2)</button>
          <button type="button" className="btn-secondary !px-4 !py-3" onClick={() => callDefense('blitz')}>🔥 Blitz (3)</button>
        </div>
      )}
      {phase === 'over' && (
        <div className="mt-3 text-center">
          <button type="button" className="btn-primary !px-6 !py-3" onClick={() => { reset(st.current.difficulty); setPhase('offense'); }}>Play again</button>
        </div>
      )}
      <p className="mt-2 text-center text-xs opacity-65">
        Blue line = line of scrimmage, yellow = first-down marker. Perfect meter stops break big plays;
        deep balls risk interceptions. Touchdown 7 · field goal 3 · safety 2.
      </p>
    </div>
  );
}
