import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Curling — slide stones down the ice into the house. Aim with ◀ ▶, set curl
// with Q/E, hold Space to charge power and release to throw; hold S (or the
// Sweep button) while your stone slides to make it travel farther and
// straighter. Four stones each per end, four ends; closest stones score.
// Simplified: no free-guard-zone rule (labelled in the UI).
const W = 520, H = 640;
const HOUSE = { x: W / 2, y: 150 };
const HACK_Y = 566;
const STONE_R = 19;
interface Stone { x: number; y: number; vx: number; vy: number; team: 0 | 1; spin: number; touched: boolean; id: number; thrown: boolean }
type Phase = 'ready' | 'aim' | 'sliding' | 'cpu-wait' | 'paused' | 'over';

export default function Curling() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    stones: [] as Stone[], end: 1, thrown: [0, 0] as [number, number], score: [0, 0] as [number, number],
    turn: 0 as 0 | 1, hammer: 1 as 0 | 1, aim: 0, curl: 0, power: 58, charging: false, chargeDir: 1,
    sweeping: false, difficulty: 2, idSeq: 1, frame: 0, msg: '', msgT: 0, settleT: 0,
  });
  const [phase, setPhase] = useState<Phase>('ready');
  const [hud, setHud] = useState({ you: 0, cpu: 0, end: 1, thrownYou: 0, thrownCpu: 0, power: 58, aim: 0, curl: 0 });
  const [msg, setMsg] = useState('Aim ◀ ▶ · curl Q/E · hold Space for power, release to throw. Closest stone scores!');
  const { best, submit } = useHighScore('curling-points');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const prevPhase = useRef<Phase>('aim');

  const sync = useCallback(() => {
    const s = st.current;
    setHud({ you: s.score[0], cpu: s.score[1], end: s.end, thrownYou: s.thrown[0], thrownCpu: s.thrown[1], power: Math.round(s.power), aim: Math.round(s.aim * 10) / 10, curl: s.curl });
  }, []);

  const reset = useCallback((difficulty: number) => {
    const s = st.current;
    s.stones = []; s.end = 1; s.thrown = [0, 0]; s.score = [0, 0];
    s.turn = 0; s.hammer = 1; s.aim = 0; s.curl = 0; s.power = 58;
    s.charging = false; s.sweeping = false; s.difficulty = difficulty; s.settleT = 0;
    setPhase('ready');
    setMsg('End 1: you throw first, CPU has the hammer (last stone). Aim for the button!');
    sync();
  }, [sync]);

  const scoreEnd = useCallback(() => {
    const s = st.current;
    const inHouse = s.stones
      .map((stone) => ({ stone, dist: Math.hypot(stone.x - HOUSE.x, stone.y - HOUSE.y) }))
      .filter(({ dist }) => dist <= 96 + STONE_R)
      .sort((a, b) => a.dist - b.dist);
    let text = '';
    if (!inHouse.length) {
      text = `End ${s.end}: blank end — no stones in the house. Hammer stays.`;
    } else {
      const winner = inHouse[0].stone.team;
      const bestOther = inHouse.find(({ stone }) => stone.team !== winner)?.dist ?? Infinity;
      const points = inHouse.filter(({ stone, dist }) => stone.team === winner && dist < bestOther).length;
      s.score[winner] += points;
      s.hammer = winner === 0 ? 1 : 0;
      text = `End ${s.end}: ${winner === 0 ? 'You score' : 'CPU scores'} ${points}! (${s.score[0]}–${s.score[1]})`;
      if (winner === 0) sfx.score(); else sfx.hit();
    }
    if (s.end >= 4) {
      submit(s.score[0]);
      if (s.score[0] > s.score[1]) sfx.win(); else sfx.over();
      setMsg(`${text} Final: ${s.score[0] > s.score[1] ? '🏆 You win the match!' : s.score[0] < s.score[1] ? 'CPU wins the match. Rematch?' : 'A tied match!'}`);
      setPhase('over');
    } else {
      s.end += 1;
      s.stones = [];
      s.thrown = [0, 0];
      s.turn = s.hammer === 0 ? 1 : 0; // non-hammer throws first
      s.aim = 0; s.curl = 0; s.power = 58;
      setMsg(`${text} End ${s.end}: ${s.turn === 0 ? 'you throw first.' : 'CPU throws first.'}`);
      setPhase(s.turn === 0 ? 'aim' : 'cpu-wait');
    }
    sync();
  }, [submit, sync]);

  const throwStone = useCallback((team: 0 | 1, aimDeg: number, power: number, curl: number) => {
    const s = st.current;
    const speed = 172 + power * 3.3;
    const ang = (aimDeg * Math.PI) / 180;
    s.stones.push({
      x: W / 2, y: HACK_Y,
      vx: Math.sin(ang) * speed, vy: -Math.cos(ang) * speed,
      team, spin: curl, touched: false, id: s.idSeq++, thrown: true,
    });
    s.thrown[team] += 1;
    s.settleT = 0;
    beep(420, 0.09, 'triangle', 0.04);
    setPhase('sliding');
    sync();
  }, [sync]);

  const playerThrow = useCallback(() => {
    const s = st.current;
    if (phaseRef.current === 'ready') setPhase('aim');
    if (phaseRef.current !== 'aim' && phaseRef.current !== 'ready') return;
    if (s.turn !== 0) return;
    throwStone(0, s.aim, s.power, s.curl);
    setMsg('Stone away! Hold S / Sweep to make it run farther and straighter 🧹');
  }, [throwStone]);

  const cpuThrow = useCallback(() => {
    const s = st.current;
    if (phaseRef.current !== 'cpu-wait') return;
    const err = s.difficulty === 1 ? 1 : s.difficulty === 2 ? 0.62 : 0.36;
    // Target: take out your best stone if it is counting, else draw to button.
    const mine = s.stones.filter((stone) => stone.team === 0)
      .sort((a, b) => Math.hypot(a.x - HOUSE.x, a.y - HOUSE.y) - Math.hypot(b.x - HOUSE.x, b.y - HOUSE.y))[0];
    const cpuBest = s.stones.filter((stone) => stone.team === 1)
      .sort((a, b) => Math.hypot(a.x - HOUSE.x, a.y - HOUSE.y) - Math.hypot(b.x - HOUSE.x, b.y - HOUSE.y))[0];
    const myDist = mine ? Math.hypot(mine.x - HOUSE.x, mine.y - HOUSE.y) : Infinity;
    const cpuDist = cpuBest ? Math.hypot(cpuBest.x - HOUSE.x, cpuBest.y - HOUSE.y) : Infinity;
    let targetX = HOUSE.x + (Math.random() - 0.5) * 26 * err;
    let targetY = HOUSE.y + (Math.random() - 0.5) * 30 * err;
    let powerBoost = 0;
    if (mine && myDist < cpuDist && myDist < 110 && Math.random() < 0.72) {
      targetX = mine.x + (Math.random() - 0.5) * 18 * err;
      targetY = mine.y + (Math.random() - 0.5) * 14 * err;
      powerBoost = 13;
      setMsg('CPU goes for the takeout! 🥌');
    } else {
      setMsg('CPU draws toward the button…');
    }
    const dx = targetX - W / 2;
    const dist = HACK_Y - targetY;
    // speed needed: v = sqrt(2 * friction * distance); friction 145
    const neededSpeed = Math.sqrt(2 * 145 * Math.max(120, dist));
    const power = Math.max(28, Math.min(96, (neededSpeed - 172) / 3.3 + powerBoost + (Math.random() - 0.5) * 7 * err));
    const aim = (Math.atan2(dx, dist) * 180) / Math.PI + (Math.random() - 0.5) * 2.4 * err;
    const curl = Math.round((Math.random() - 0.5) * 2);
    throwStone(1, aim, power, curl);
  }, [throwStone]);

  useEffect(() => { reset(2); }, [reset]);
  useEffect(() => {
    if (phase !== 'cpu-wait') return;
    const t = setTimeout(cpuThrow, 950);
    return () => clearTimeout(t);
  }, [phase, cpuThrow, hud.thrownCpu]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // ice
    const ice = ctx.createLinearGradient(0, 0, 0, H);
    ice.addColorStop(0, '#e0f2fe'); ice.addColorStop(0.5, '#f0f9ff'); ice.addColorStop(1, '#dbeafe');
    ctx.fillStyle = ice; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(56,189,248,0.20)'; ctx.lineWidth = 1;
    for (let x = 26; x < W; x += 26) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    // side lines + centre line
    ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(42, 18); ctx.lineTo(42, H - 18); ctx.moveTo(W - 42, 18); ctx.lineTo(W - 42, H - 18); ctx.stroke();
    ctx.strokeStyle = 'rgba(3,105,161,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 2, 18); ctx.lineTo(W / 2, H - 18); ctx.stroke();
    // hog lines + back line + tee line
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(42, 292); ctx.lineTo(W - 42, 292); ctx.stroke();
    ctx.strokeStyle = 'rgba(3,105,161,0.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(42, HOUSE.y); ctx.lineTo(W - 42, HOUSE.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(42, 42); ctx.lineTo(W - 42, 42); ctx.stroke();
    ctx.fillStyle = '#0369a1'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('HOG LINE', 48, 284);
    // house rings
    const rings: [number, string][] = [[96, '#2563eb'], [72, '#f8fafc'], [48, '#dc2626'], [24, '#f8fafc']];
    for (const [r, color] of rings) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 5, 0, 7); ctx.fill();
    // hack
    ctx.fillStyle = '#334155';
    ctx.fillRect(W / 2 - 34, HACK_Y + 14, 68, 10);
    ctx.fillStyle = '#0369a1'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('HACK', W / 2, HACK_Y + 44);
    // aim guide (simulated path with curl, no collisions)
    if ((phaseRef.current === 'aim' || phaseRef.current === 'ready') && s.turn === 0) {
      let x = W / 2, y = HACK_Y;
      const speed = 172 + s.power * 3.3;
      const ang = (s.aim * Math.PI) / 180;
      let vx = Math.sin(ang) * speed, vy = -Math.cos(ang) * speed;
      ctx.fillStyle = 'rgba(124,58,237,0.75)';
      for (let i = 0; i < 90; i++) {
        const dt = 0.045;
        const sp = Math.hypot(vx, vy);
        if (sp < 8) break;
        vx += s.curl * 17 * (sp / 320) * dt;
        const decel = 145 * dt;
        const scale = Math.max(0, sp - decel) / sp;
        vx *= scale; vy *= scale;
        x += vx * dt; y += vy * dt;
        if (i % 3 === 0) { ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill(); }
      }
      ctx.strokeStyle = 'rgba(124,58,237,0.8)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, STONE_R, 0, 7); ctx.stroke();
    }
    // stones
    const sorted = [...s.stones].sort((a, b) => a.y - b.y);
    for (const stone of sorted) {
      ctx.save(); ctx.translate(stone.x, stone.y);
      ctx.fillStyle = 'rgba(15,23,42,0.25)';
      ctx.beginPath(); ctx.ellipse(3, 5, STONE_R, STONE_R * 0.82, 0, 0, 7); ctx.fill();
      const grad = ctx.createRadialGradient(-6, -7, 3, 0, 0, STONE_R + 3);
      grad.addColorStop(0, '#f8fafc'); grad.addColorStop(0.55, '#cbd5e1'); grad.addColorStop(1, '#64748b');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, STONE_R, 0, 7); ctx.fill();
      ctx.strokeStyle = '#475569'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = stone.team === 0 ? '#dc2626' : '#eab308';
      ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(8, -2); ctx.stroke();
      ctx.restore();
    }
    // counting highlight
    const inHouse = s.stones
      .map((stone) => ({ stone, dist: Math.hypot(stone.x - HOUSE.x, stone.y - HOUSE.y) }))
      .filter(({ dist }) => dist <= 96 + STONE_R)
      .sort((a, b) => a.dist - b.dist);
    if (inHouse.length) {
      const winner = inHouse[0].stone.team;
      const bestOther = inHouse.find(({ stone }) => stone.team !== winner)?.dist ?? Infinity;
      ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3;
      for (const { stone, dist } of inHouse) {
        if (stone.team === winner && dist < bestOther) {
          ctx.beginPath(); ctx.arc(stone.x, stone.y, STONE_R + 5, 0, 7); ctx.stroke();
        }
      }
    }
    // sweeping indicator
    const moving = s.stones.some((stone) => Math.hypot(stone.vx, stone.vy) > 4);
    if (s.sweeping && moving) {
      ctx.font = '34px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('🧹', W / 2 + 64, HACK_Y - 120 + Math.sin(s.frame * 0.7) * 10);
      ctx.fillStyle = '#0369a1'; ctx.font = 'bold 17px system-ui';
      ctx.fillText('SWEEPING!', W / 2, H - 18);
    }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(2,6,23,0.78)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 225, 12, 450, 40, 20); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.msg, W / 2, 38);
    }
  }, []);

  const step = useCallback((dt: number) => {
    const s = st.current;
    s.msgT = Math.max(0, s.msgT - dt);
    if (phaseRef.current === 'aim' && s.charging) {
      s.power += s.chargeDir * dt * 62;
      if (s.power > 100) { s.power = 100; s.chargeDir = -1; }
      if (s.power < 18) { s.power = 18; s.chargeDir = 1; }
      sync();
    }
    if (phaseRef.current === 'sliding') {
      // physics substeps for stable collisions
      const sub = 3;
      const sdt = dt / sub;
      for (let k = 0; k < sub; k++) {
        for (const stone of s.stones) {
          const speed = Math.hypot(stone.vx, stone.vy);
          if (speed < 0.01) continue;
          const isPlayerStone = stone.team === 0 && stone === s.stones[s.stones.length - 1];
          const sweeping = isPlayerStone && s.sweeping;
          stone.vx += stone.spin * (sweeping ? 5 : 17) * (speed / 320) * sdt;
          const friction = sweeping ? 92 : 145;
          const newSpeed = Math.max(0, speed - friction * sdt);
          const scale = speed > 0 ? newSpeed / speed : 0;
          stone.vx *= scale; stone.vy *= scale;
          stone.x += stone.vx * sdt;
          stone.y += stone.vy * sdt;
          if (stone.x < 42 + STONE_R * 0.4 || stone.x > W - 42 - STONE_R * 0.4 || stone.y < 30) {
            stone.vx = 0; stone.vy = 0; stone.y = Math.min(stone.y, H + 80);
            stone.x = stone.x < W / 2 ? -80 : W + 80; // out of play
          }
        }
        // collisions (equal mass elastic)
        for (let i = 0; i < s.stones.length; i++) {
          for (let j = i + 1; j < s.stones.length; j++) {
            const a = s.stones[i], b = s.stones[j];
            const dx = b.x - a.x, dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.01 && dist < STONE_R * 2) {
              const nx = dx / dist, ny = dy / dist;
              const overlap = STONE_R * 2 - dist;
              a.x -= nx * overlap / 2; a.y -= ny * overlap / 2;
              b.x += nx * overlap / 2; b.y += ny * overlap / 2;
              const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
              const rel = rvx * nx + rvy * ny;
              if (rel < 0) {
                const impulse = -(1 + 0.92) * rel / 2;
                a.vx -= impulse * nx; a.vy -= impulse * ny;
                b.vx += impulse * nx; b.vy += impulse * ny;
                a.touched = true; b.touched = true;
                if (Math.abs(rel) > 42) beep(980, 0.05, 'sine', 0.035);
              }
            }
          }
        }
      }
      s.stones = s.stones.filter((stone) => stone.x > -60 && stone.x < W + 60 && stone.y > -60);
      const moving = s.stones.some((stone) => Math.hypot(stone.vx, stone.vy) > 5);
      if (!moving) {
        s.settleT += dt;
        if (s.settleT > 0.45) {
          // remove stones that never crossed the hog line untouched
          s.stones = s.stones.filter((stone) => stone.touched || stone.y < 292);
          s.sweeping = false;
          const totalThrown = s.thrown[0] + s.thrown[1];
          if (totalThrown >= 8) {
            scoreEnd();
          } else {
            s.turn = s.turn === 0 ? 1 : 0;
            s.aim = 0; s.curl = 0; s.power = 58;
            setMsg(s.turn === 0 ? `Your stone (${s.thrown[0] + 1} of 4). Green rings = counting stones.` : 'CPU to throw…');
            setPhase(s.turn === 0 ? 'aim' : 'cpu-wait');
          }
          sync();
        }
      } else s.settleT = 0;
    }
    s.frame += 1;
    draw();
  }, [draw, scoreEnd, sync]);

  useRaf(phase === 'aim' || phase === 'sliding' || phase === 'cpu-wait' || phase === 'ready', step);
  useEffect(() => { draw(); }, [draw, phase, hud]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const s = st.current;
      if (e.key.startsWith('Arrow') || k === ' ') e.preventDefault();
      if (phaseRef.current === 'aim' || phaseRef.current === 'ready') {
        if (e.key === 'ArrowLeft') s.aim = Math.max(-13, s.aim - 0.7);
        if (e.key === 'ArrowRight') s.aim = Math.min(13, s.aim + 0.7);
        if (k === 'q') s.curl = Math.max(-2, s.curl - 1);
        if (k === 'e') s.curl = Math.min(2, s.curl + 1);
        if (k === ' ' && !e.repeat) {
          if (phaseRef.current === 'ready') setPhase('aim');
          s.charging = true; s.chargeDir = 1;
        }
        sync(); draw();
      }
      if (k === 's') s.sweeping = true;
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const s = st.current;
      if (k === ' ' && s.charging) {
        s.charging = false;
        playerThrow();
      }
      if (k === 's') s.sweeping = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [draw, playerThrow, sync]);

  const adjust = (fn: () => void) => { fn(); sync(); draw(); };
  const togglePause = () => {
    if (phase === 'paused') setPhase(prevPhase.current);
    else if (phase === 'aim' || phase === 'sliding' || phase === 'cpu-wait') {
      prevPhase.current = phase;
      setPhase('paused');
    }
  };

  return (
    <div data-testid="curling-board" data-you={hud.you} data-cpu={hud.cpu} data-end={hud.end}
      data-thrown-you={hud.thrownYou} data-thrown-cpu={hud.thrownCpu} data-power={hud.power} data-phase={phase} data-stones={hud.thrownYou + hud.thrownCpu}>
      <Hud items={[['You 🔴', hud.you], ['CPU 🟡', hud.cpu], ['End', `${hud.end}/4`], ['Stones', `${hud.thrownYou}–${hud.thrownCpu}`], ['Power', hud.power], ['Aim', `${hud.aim}°`], ['Curl', hud.curl], ['Best pts', best]]}>
        {[1, 2, 3].map((d) => (
          <button key={d} type="button" className="btn-secondary !px-3 !py-2" onClick={() => { reset(d); setPhase('aim'); }}>
            {d === 1 ? 'Easy' : d === 2 ? 'Medium' : 'Hard'}
          </button>
        ))}
        <button type="button" className="btn-secondary" onClick={togglePause}>
          {phase === 'paused' ? <Play size={16} /> : <Pause size={16} />} {phase === 'paused' ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(st.current.difficulty); setPhase('aim'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-6 text-center text-sm font-semibold" role="status" aria-live="polite">
        {phase === 'paused' ? '⏸ Paused' : msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H}
        className="mx-auto block h-auto w-full max-w-[520px] touch-none rounded-2xl shadow"
        aria-label="Curling game canvas"
        onPointerDown={(e) => {
          if (phase !== 'aim' && phase !== 'ready') return;
          const rect = canvasRef.current!.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * W;
          adjust(() => { st.current.aim = Math.max(-13, Math.min(13, ((x - W / 2) / 190) * 13)); });
          if (phase === 'ready') setPhase('aim');
        }} />
      <div className="mx-auto mt-3 max-w-[520px]">
        <div className="relative h-5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-label={`Power ${hud.power}`}>
          <div className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-[width] duration-75" style={{ width: `${hud.power}%` }} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" aria-label="Aim left" className="btn-secondary !px-4 !py-3" onClick={() => adjust(() => { st.current.aim = Math.max(-13, st.current.aim - 0.7); })}>◀ Aim</button>
        <button type="button" aria-label="Aim right" className="btn-secondary !px-4 !py-3" onClick={() => adjust(() => { st.current.aim = Math.min(13, st.current.aim + 0.7); })}>Aim ▶</button>
        <button type="button" aria-label="Curl left" className="btn-secondary !px-4 !py-3" onClick={() => adjust(() => { st.current.curl = Math.max(-2, st.current.curl - 1); })}>↩ Curl</button>
        <button type="button" aria-label="Curl right" className="btn-secondary !px-4 !py-3" onClick={() => adjust(() => { st.current.curl = Math.min(2, st.current.curl + 1); })}>Curl ↪</button>
        <button type="button" aria-label="Less power" className="btn-secondary !px-4 !py-3" onClick={() => adjust(() => { st.current.power = Math.max(18, st.current.power - 4); })}>− Power</button>
        <button type="button" aria-label="More power" className="btn-secondary !px-4 !py-3" onClick={() => adjust(() => { st.current.power = Math.min(100, st.current.power + 4); })}>+ Power</button>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary !px-6 !py-3"
          onPointerDown={(e) => { e.preventDefault(); if (phase === 'ready') setPhase('aim'); st.current.charging = true; st.current.chargeDir = 1; }}
          onPointerUp={() => { if (st.current.charging) { st.current.charging = false; playerThrow(); } }}
          onPointerLeave={() => { st.current.charging = false; }}>
          🥌 Hold for power, release to throw
        </button>
        <button type="button" className="btn-secondary !px-5 !py-3"
          onPointerDown={(e) => { e.preventDefault(); st.current.sweeping = true; }}
          onPointerUp={() => { st.current.sweeping = false; }}
          onPointerLeave={() => { st.current.sweeping = false; }}>
          🧹 Hold to sweep (S)
        </button>
        {phase === 'over' && (
          <button type="button" className="btn-primary !px-6 !py-3" onClick={() => { reset(st.current.difficulty); setPhase('aim'); }}>Play again</button>
        )}
      </div>
      <p className="mt-2 text-center text-xs opacity-65">
        Purple dots preview your line and stopping point. Stones that stop before the hog line untouched are removed.
        Takeouts count — knock the CPU's counting stones out! Simplified rules: no free-guard-zone protection.
      </p>
    </div>
  );
}
