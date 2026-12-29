import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Boxing vs CPU: jab for speed, hook for power, block and dodge to survive.
// Stamina limits punching; clean counters hurt extra. Three 45-second
// rounds, knockdowns with a count, judges decide if it goes the distance.
const W = 760, H = 440, FLOOR = H - 84;
type Action = 'idle' | 'jab' | 'hook' | 'block' | 'dodge' | 'hurt' | 'down';
interface Fighter {
  x: number; hp: number; stamina: number; action: Action; t: number;
  landed: boolean; downs: number; flash: number; lean: number;
}
interface State {
  you: Fighter; cpu: Fighter; round: number; timeLeft: number;
  phase: 'fight' | 'between' | 'count'; phaseT: number; count: number;
  roundScore: [number, number][]; msg: string; aiCd: number; crowd: number;
  particles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[];
}
const mkFighter = (x: number): Fighter => ({ x, hp: 100, stamina: 100, action: 'idle', t: 0, landed: false, downs: 0, flash: 0, lean: 0 });
const fresh = (): State => ({
  you: mkFighter(255), cpu: mkFighter(505), round: 1, timeLeft: 45,
  phase: 'fight', phaseT: 0, count: 0, roundScore: [], msg: 'Round 1 — touch gloves and box!',
  aiCd: 1.2, crowd: 0, particles: [],
});
const ACTION_TIME: Record<Action, number> = { idle: 0, jab: 0.34, hook: 0.62, block: 0, dodge: 0.42, hurt: 0.38, down: 0 };

export default function Boxing() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const pressedRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [level, setLevel] = useState(1);
  const [hud, setHud] = useState({ youHp: 100, cpuHp: 100, round: 1, time: '0:45', msg: '' });
  const { best, submit } = useHighScore('boxing-wins');
  const winsRef = useRef(best);
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const levelRef = useRef(level); levelRef.current = level;

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    if (!keysRef.current.has(k)) pressedRef.current.add(k);
    keysRef.current.add(k);
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); if (!keysRef.current.has(k)) pressedRef.current.add(k); keysRef.current.add(k); },
    onPointerUp: () => keysRef.current.delete(k),
    onPointerLeave: () => keysRef.current.delete(k),
    onPointerCancel: () => keysRef.current.delete(k),
  });

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    const pressed = pressedRef.current;
    const cpuAggro = [0.75, 1, 1.3][levelRef.current];
    const cpuGuard = [0.18, 0.34, 0.5][levelRef.current];
    s.crowd = Math.max(0, s.crowd - dt * 0.5);

    const burst = (x: number, y: number, color: string, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 170;
        s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50, life: 0.4 + Math.random() * 0.4, color });
      }
    };
    const endMatch = (winner: 0 | 1 | -1, how: string) => {
      if (winner === 0) { winsRef.current += 1; submit(winsRef.current); sfx.win(); }
      else sfx.over();
      s.msg = winner === -1 ? `🤝 Draw — ${how}` : winner === 0 ? `🏆 You win — ${how}` : `CPU wins — ${how}`;
      setPhase('over');
    };
    const knockdown = (loser: Fighter, winnerIsYou: boolean) => {
      loser.downs++;
      loser.action = 'down'; loser.t = 0;
      s.phase = 'count'; s.phaseT = 0; s.count = 0;
      s.crowd = 1;
      burst(loser.x, FLOOR - 90, '#fde68a', 34);
      beep(90, 0.5, 'sawtooth', 0.09);
      s.msg = loser.downs >= 3
        ? '💥 Third knockdown!'
        : winnerIsYou ? `💥 CPU is down! Count… (${loser.downs} knockdown${loser.downs > 1 ? 's' : ''})` : `💥 You are down! Count… (${loser.downs} knockdown${loser.downs > 1 ? 's' : ''})`;
    };

    // Phase handling
    if (s.phase === 'between') {
      s.phaseT -= dt;
      if (s.phaseT <= 0) {
        s.round++;
        s.timeLeft = 45;
        s.you.x = 255; s.cpu.x = 505;
        s.you.action = 'idle'; s.cpu.action = 'idle';
        s.you.stamina = Math.min(100, s.you.stamina + 45);
        s.cpu.stamina = Math.min(100, s.cpu.stamina + 45);
        s.you.hp = Math.min(100, s.you.hp + 8);
        s.cpu.hp = Math.min(100, s.cpu.hp + 8);
        s.phase = 'fight';
        s.msg = `Round ${s.round} — box!`;
        beep(880, 0.25, 'sine', 0.07);
      }
    } else if (s.phase === 'count') {
      s.phaseT += dt;
      const newCount = Math.floor(s.phaseT / 0.62);
      if (newCount !== s.count && newCount <= 10) {
        s.count = newCount;
        if (newCount > 0) beep(660, 0.09, 'sine', 0.05);
      }
      const downFighter = s.you.action === 'down' ? s.you : s.cpu;
      const getsUpAt = downFighter.downs >= 3 ? 11 : 5 + downFighter.downs * 2;
      if (s.count >= getsUpAt) {
        if (downFighter.downs >= 3 || getsUpAt > 10) {
          endMatch(downFighter === s.cpu ? 0 : 1, `knockout in round ${s.round}!`);
        } else {
          downFighter.hp = 34;
          downFighter.stamina = Math.max(30, downFighter.stamina);
          downFighter.action = 'idle';
          s.phase = 'fight';
          s.msg = downFighter === s.cpu ? 'CPU beats the count — finish the job!' : 'You beat the count — guard up!';
        }
      }
    } else {
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) {
        // 10-9 to the healthier fighter; knockdowns adjust the final total.
        const y = (s.you.hp >= s.cpu.hp ? 10 : 9);
        const c = (s.cpu.hp > s.you.hp ? 10 : 9);
        s.roundScore.push([y, c]);
        beep(520, 0.4, 'sine', 0.08);
        if (s.round >= 3) {
          const totals = s.roundScore.reduce((a, r) => [a[0] + r[0], a[1] + r[1]], [0, 0]);
          // Knockdowns break ties
          const adj: [number, number] = [totals[0] + s.cpu.downs, totals[1] + s.you.downs];
          if (adj[0] === adj[1]) endMatch(-1, `judges score it ${adj[0]}–${adj[1]}.`);
          else endMatch(adj[0] > adj[1] ? 0 : 1, `judges' decision ${Math.max(adj[0], adj[1])}–${Math.min(adj[0], adj[1])}.`);
        } else {
          s.phase = 'between'; s.phaseT = 3;
          s.msg = `🔔 End of round ${s.round}. Judges: You ${y} – ${c} CPU. Rest…`;
        }
      }
    }

    const dist = Math.abs(s.cpu.x - s.you.x);
    const inRange = dist < 148;

    const tryPunch = (f: Fighter, kind: 'jab' | 'hook') => {
      if (f.action !== 'idle' && f.action !== 'block') return;
      const cost = kind === 'jab' ? 7 : 16;
      if (f.stamina < cost) {
        if (f === s.you) s.msg = '😮‍💨 Too tired — block or back off to recover stamina.';
        return;
      }
      f.stamina -= cost;
      f.action = kind; f.t = 0; f.landed = false;
      beep(kind === 'jab' ? 500 : 380, 0.05, 'triangle', 0.025);
    };

    const resolveHit = (attacker: Fighter, defender: Fighter, kind: 'jab' | 'hook') => {
      if (!inRange) return;
      if (defender.action === 'dodge') {
        s.msg = defender === s.you ? '💨 You slipped the punch — counter now!' : '💨 CPU dodged!';
        beep(900, 0.06, 'sine', 0.03);
        return;
      }
      let dmg = kind === 'jab' ? 4.5 + Math.random() * 2 : 10 + Math.random() * 5;
      const counter = defender.action === 'hook' || defender.action === 'jab';
      if (counter) dmg *= 1.45;
      if (defender.action === 'block') {
        dmg *= 0.22;
        defender.stamina = Math.max(0, defender.stamina - 6);
        beep(180, 0.08, 'square', 0.04);
        s.msg = defender === s.you ? '🛡️ Blocked!' : '🛡️ CPU blocks.';
      } else {
        defender.action = 'hurt'; defender.t = 0;
        defender.flash = 0.25;
        s.crowd = Math.min(1, s.crowd + (kind === 'hook' ? 0.55 : 0.25));
        burst(defender.x + (defender === s.cpu ? -14 : 14), FLOOR - 128, '#fca5a5', kind === 'hook' ? 18 : 9);
        beep(kind === 'hook' ? 130 : 210, 0.12, 'sawtooth', 0.06);
        if (counter) s.msg = attacker === s.you ? '⚡ Clean counter!' : '⚡ CPU counters you!';
        else if (kind === 'hook') s.msg = attacker === s.you ? '🥊 Big hook lands!' : '🥊 CPU hook lands!';
      }
      defender.hp -= dmg;
      defender.x += (defender === s.cpu ? 1 : -1) * (kind === 'hook' ? 16 : 7);
      defender.x = Math.max(105, Math.min(W - 105, defender.x));
      if (defender.hp <= 0) {
        defender.hp = 0;
        knockdown(defender, attacker === s.you);
      }
    };

    if (s.phase === 'fight') {
      // Player
      const you = s.you;
      if (you.action === 'idle' || you.action === 'block') {
        const move = (keys.has('arrowleft') || keys.has('a') ? -1 : 0) + (keys.has('arrowright') || keys.has('d') ? 1 : 0);
        you.x = Math.max(105, Math.min(s.cpu.x - 62, you.x + move * 215 * dt));
        you.action = keys.has('arrowdown') || keys.has('s') ? 'block' : 'idle';
        if (pressed.has('j') || pressed.has('z')) tryPunch(you, 'jab');
        if (pressed.has('k') || pressed.has('x')) tryPunch(you, 'hook');
        if ((pressed.has('w') || pressed.has('arrowup')) && you.stamina >= 5) {
          you.stamina -= 5; you.action = 'dodge'; you.t = 0;
        }
      }
      // CPU AI
      const cpu = s.cpu;
      s.aiCd -= dt;
      if (cpu.action === 'idle' || cpu.action === 'block') {
        const wantDist = cpu.stamina < 22 ? 205 : 118;
        if (dist > wantDist + 14) cpu.x -= 185 * dt;
        else if (dist < wantDist - 26) cpu.x = Math.min(W - 105, cpu.x + 165 * dt);
        cpu.action = 'idle';
        // React to player punches
        if ((you.action === 'jab' || you.action === 'hook') && inRange && Math.random() < cpuGuard * dt * 14) {
          cpu.action = Math.random() < 0.55 ? 'block' : 'dodge';
          cpu.t = 0;
        } else if (s.aiCd <= 0) {
          s.aiCd = (0.55 + Math.random() * 0.85) / cpuAggro;
          if (inRange && cpu.stamina >= 8) {
            tryPunch(cpu, Math.random() < 0.34 && cpu.stamina >= 18 ? 'hook' : 'jab');
          } else if (Math.random() < 0.3) {
            cpu.action = 'block'; cpu.t = 0;
            s.aiCd = 0.5;
          }
        }
        if (cpu.action === 'block' && s.aiCd <= 0) cpu.action = 'idle';
      }
    }
    pressed.clear();

    // Advance actions, resolve strikes at the impact moment
    for (const [f, opp] of [[s.you, s.cpu], [s.cpu, s.you]] as [Fighter, Fighter][]) {
      f.flash = Math.max(0, f.flash - dt);
      if (f.action === 'jab' || f.action === 'hook') {
        f.t += dt;
        const impactAt = f.action === 'jab' ? 0.15 : 0.34;
        if (!f.landed && f.t >= impactAt) {
          f.landed = true;
          if (s.phase === 'fight') resolveHit(f, opp, f.action);
        }
        if (f.t >= ACTION_TIME[f.action]) f.action = 'idle';
      } else if (f.action === 'dodge' || f.action === 'hurt') {
        f.t += dt;
        if (f.t >= ACTION_TIME[f.action]) f.action = 'idle';
      }
      // Stamina regen (faster when blocking / idle)
      const regen = f.action === 'block' ? 15 : f.action === 'idle' ? 10 : 3.5;
      f.stamina = Math.min(100, f.stamina + regen * dt);
      f.lean += ((f.action === 'dodge' ? -0.34 : f.action === 'hurt' ? 0.22 : 0) - f.lean) * Math.min(1, dt * 14);
    }
    // Keep fighters apart
    if (s.cpu.x - s.you.x < 62) {
      const push = (62 - (s.cpu.x - s.you.x)) / 2;
      s.you.x -= push; s.cpu.x += push;
    }

    s.particles = s.particles.filter((p) => (p.life -= dt) > 0);
    s.particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; });

    const t = Math.max(0, Math.ceil(s.timeLeft));
    setHud({
      youHp: Math.round(s.you.hp), cpuHp: Math.round(s.cpu.hp), round: s.round,
      time: `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, msg: s.msg,
    });
    draw();
  });

  const draw = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    // Arena crowd
    ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, W, H);
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i < 44; i++) {
        const x = 12 + i * 17 + (row % 2) * 8;
        const bounce = Math.sin(performance.now() / 190 + i * 1.7 + row) * (1.5 + s.crowd * 5);
        const y = 26 + row * 21 + bounce;
        ctx.fillStyle = ['#fca5a5', '#93c5fd', '#fde68a', '#a7f3d0', '#e9d5ff'][(i + row * 2) % 5];
        ctx.globalAlpha = 0.5;
        ctx.beginPath(); ctx.arc(x, y, 5.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // Spotlights
    for (const sx of [170, 590]) {
      const g = ctx.createLinearGradient(sx, 0, W / 2, FLOOR);
      g.addColorStop(0, 'rgba(254,249,195,0.30)'); g.addColorStop(1, 'rgba(254,249,195,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(sx - 16, 0); ctx.lineTo(sx + 16, 0); ctx.lineTo(W / 2 + 190, FLOOR); ctx.lineTo(W / 2 - 190, FLOOR); ctx.closePath(); ctx.fill();
    }
    // Ring
    ctx.fillStyle = '#d6c7a8'; ctx.fillRect(56, FLOOR, W - 112, 46);
    ctx.fillStyle = '#b8a67f'; ctx.fillRect(56, FLOOR + 40, W - 112, 8);
    ctx.fillStyle = '#8b1e3f'; ctx.fillRect(56, FLOOR + 46, W - 112, 30);
    ctx.font = '900 19px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('🥊 MIKA BOXING 🥊', W / 2, FLOOR + 67);
    // Ropes + posts
    for (const px of [62, W - 62]) {
      ctx.fillStyle = px < W / 2 ? '#2563eb' : '#dc2626';
      ctx.fillRect(px - 6, FLOOR - 128, 12, 132);
    }
    const ropeColors = ['#dc2626', '#f8fafc', '#2563eb'];
    ropeColors.forEach((color, i) => {
      ctx.strokeStyle = color; ctx.lineWidth = 4.4;
      const y = FLOOR - 118 + i * 30;
      ctx.beginPath(); ctx.moveTo(62, y);
      ctx.quadraticCurveTo(W / 2, y + 7, W - 62, y);
      ctx.stroke();
    });

    const fighter = (f: Fighter, dir: 1 | -1, skin: string, shorts: string, glove: string) => {
      const down = f.action === 'down';
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(f.x, FLOOR + 6, down ? 62 : 34, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.translate(f.x, FLOOR);
      if (down) {
        ctx.rotate(dir * 1.42);
        ctx.translate(0, -8);
      } else {
        ctx.rotate(f.lean * dir);
        ctx.translate(0, Math.sin(performance.now() / 210 + (dir > 0 ? 0 : 2)) * 2.4);
      }
      const flash = f.flash > 0;
      // Legs + boots
      ctx.strokeStyle = skin; ctx.lineWidth = 10; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, -52); ctx.lineTo(-13, -6);
      ctx.moveTo(8, -52); ctx.lineTo(17, -6);
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-21, -9, 19, 8); ctx.fillRect(9, -9, 19, 8);
      // Shorts
      ctx.fillStyle = shorts;
      ctx.beginPath();
      ctx.moveTo(-16, -84); ctx.lineTo(17, -84); ctx.lineTo(15, -46); ctx.lineTo(3, -46); ctx.lineTo(0, -62); ctx.lineTo(-4, -46); ctx.lineTo(-16, -46);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-16, -86, 33, 6);
      // Torso
      ctx.fillStyle = flash ? '#fecaca' : skin;
      ctx.beginPath();
      ctx.moveTo(-14, -84); ctx.lineTo(-11, -126); ctx.quadraticCurveTo(0, -134, 12, -126); ctx.lineTo(15, -84);
      ctx.closePath(); ctx.fill();
      // Head
      ctx.beginPath(); ctx.arc(dir * 3, -140, 13.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1f2937';
      ctx.beginPath(); ctx.arc(dir * 1, -146, 13, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
      if (f.action === 'hurt' || down) {
        ctx.font = '15px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('💫', dir * 16, -152);
      }
      // Arms / gloves
      const shoulderY = -118;
      let leadX = dir * 24, leadY = -112, rearX = dir * 13, rearY = -104;
      if (f.action === 'jab') {
        const ext = Math.sin(Math.min(1, f.t / ACTION_TIME.jab) * Math.PI);
        leadX = dir * (24 + ext * 52); leadY = -124;
      } else if (f.action === 'hook') {
        const p = Math.min(1, f.t / ACTION_TIME.hook);
        const swing = Math.sin(p * Math.PI);
        rearX = dir * (13 + swing * 58); rearY = -118 - swing * 8;
        leadX = dir * 18; leadY = -108;
      } else if (f.action === 'block') {
        leadX = dir * 17; leadY = -128; rearX = dir * 9; rearY = -120;
      } else if (f.action === 'dodge') {
        leadX = dir * 14; leadY = -104; rearX = dir * 4; rearY = -98;
      }
      ctx.strokeStyle = flash ? '#fecaca' : skin; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(dir * 8, shoulderY); ctx.lineTo(rearX, rearY); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(dir * 10, shoulderY + 4); ctx.lineTo(leadX, leadY); ctx.stroke();
      ctx.fillStyle = glove;
      ctx.beginPath(); ctx.arc(rearX, rearY, 10.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(leadX, leadY, 11.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(leadX - 3, leadY - 4, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    fighter(s.cpu, -1, '#8d5524', '#dc2626', '#991b1b');
    fighter(s.you, 1, '#f1c27d', '#2563eb', '#1d4ed8');

    // Particles
    for (const p of s.particles) {
      ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, p.life * 1.7);
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Health / stamina bars
    const bar = (x: number, w: number, frac: number, color: string, flip = false) => {
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x, 0, w, 0); // noop keep order
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(flip ? x - w : x, 12, w, 13);
      ctx.fillStyle = color;
      const fw = Math.max(0, Math.min(1, frac)) * w;
      ctx.fillRect(flip ? x - fw : x, 12, fw, 13);
    };
    bar(18, 270, s.you.hp / 100, s.you.hp > 30 ? '#4ade80' : '#ef4444');
    bar(W - 18, 270, s.cpu.hp / 100, s.cpu.hp > 30 ? '#4ade80' : '#ef4444', true);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(18, 29, 270, 7);
    ctx.fillStyle = '#facc15'; ctx.fillRect(18, 29, 270 * (s.you.stamina / 100), 7);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(W - 288, 29, 270, 7);
    ctx.fillStyle = '#facc15'; ctx.fillRect(W - 18 - 270 * (s.cpu.stamina / 100), 29, 270 * (s.cpu.stamina / 100), 7);
    ctx.font = '900 15px system-ui'; ctx.fillStyle = '#fff';
    ctx.textAlign = 'left'; ctx.fillText(`YOU ${'●'.repeat(s.cpu.downs)}`, 18, 56);
    ctx.textAlign = 'right'; ctx.fillText(`${'●'.repeat(s.you.downs)} CPU`, W - 18, 56);
    ctx.textAlign = 'center';
    ctx.font = '900 24px system-ui';
    const t = Math.max(0, Math.ceil(s.timeLeft));
    ctx.fillText(s.phase === 'count' && s.count > 0 ? String(Math.min(10, s.count)) : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W / 2, 38);
    ctx.font = '800 13px system-ui'; ctx.fillStyle = '#fde68a';
    ctx.fillText(`ROUND ${s.round} / 3`, W / 2, 58);
  };
  useEffect(() => { draw(); });

  return (
    <div data-testid="boxing-board" data-you-hp={hud.youHp} data-cpu-hp={hud.cpuHp} data-round={hud.round}>
      <Hud items={[['Your HP', hud.youHp], ['CPU HP', hud.cpuHp], ['Round', `${hud.round}/3`], ['Clock', hud.time], ['Wins', Math.max(best, winsRef.current)]]}>
        {phase === 'playing' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {['Easy', 'Medium', 'Hard'].map((l, i) => (
          <button key={l} type="button" onClick={() => { setLevel(i); start(); }} className={`rounded-full px-4 py-1.5 text-sm font-bold ${level === i ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>{l}</button>
        ))}
      </div>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} aria-label="Boxing ring — A/D move, J jab, K hook, S block, W dodge" className="w-full rounded-2xl shadow-lg" />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55">
            <div className="text-center text-white">
              <div className="text-5xl">🥊</div>
              <p className="mt-2 max-w-sm px-4 font-semibold">{phase === 'over' ? hud.msg : 'Three rounds vs the CPU. Jab fast, hook hard, block and dodge — watch your stamina!'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {phase === 'over' ? 'Rematch' : 'Play'}</button>
            </div>
          </div>
        )}
        {phase === 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45">
            <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={16} /> Resume</button>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-2">
          <button type="button" aria-label="Move left" className="btn-secondary !px-4 !py-3" {...hold('a')}>◀</button>
          <button type="button" aria-label="Move right" className="btn-secondary !px-4 !py-3" {...hold('d')}>▶</button>
          <button type="button" aria-label="Block" className="btn-secondary !px-4 !py-3" {...hold('s')}>🛡️</button>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="Dodge" className="btn-secondary !px-4 !py-3" {...hold('w')}>💨</button>
          <button type="button" aria-label="Jab" className="btn-secondary !px-4 !py-3" {...hold('j')}>👊</button>
          <button type="button" aria-label="Hook" className="btn-primary !px-4 !py-3" {...hold('k')}>🥊</button>
        </div>
      </div>
      <p className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">{phase === 'playing' ? hud.msg : ''}</p>
      <p className="text-center text-sm opacity-70">A/D or ◀ ▶ move · J jab · K hook · hold S/▼ block · W/▲ dodge. Counters (hitting mid-punch) hurt 45% more. Three knockdowns or failing the count ends it; otherwise judges decide.</p>
    </div>
  );
}
