import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Ice Hockey 3v3 + goalies, top-down. You control the highlighted skater
// (switches to whoever is closest to the puck), shoot with Space, body-check
// to steal with Shift/X. Two-minute game, faceoffs after every goal.
const W = 760, H = 460;
const GOAL_W = 92;
interface Skater { x: number; y: number; vx: number; vy: number; team: 0 | 1; home: { x: number; y: number }; phase: number }
interface State {
  skaters: Skater[]; goalies: { x: number; y: number }[];
  puck: { x: number; y: number; vx: number; vy: number; owner: number }; // owner skater index or -1
  score: [number, number]; timeLeft: number; faceoff: number; msg: string;
  controlled: number; shootCd: number; checkCd: number; aiShootCd: number;
  particles: { x: number; y: number; vx: number; vy: number; life: number }[];
}
function formation(): Skater[] {
  const mk = (x: number, y: number, team: 0 | 1): Skater => ({ x, y, vx: 0, vy: 0, team, home: { x, y }, phase: Math.random() * 6 });
  return [
    mk(300, H / 2, 0), mk(215, 120, 0), mk(215, H - 120, 0),
    mk(460, H / 2, 1), mk(545, 120, 1), mk(545, H - 120, 1),
  ];
}
const fresh = (): State => ({
  skaters: formation(),
  goalies: [{ x: 44, y: H / 2 }, { x: W - 44, y: H / 2 }],
  puck: { x: W / 2, y: H / 2, vx: 0, vy: 0, owner: -1 },
  score: [0, 0], timeLeft: 120, faceoff: 1.4, msg: 'Faceoff! Win the puck and attack the right goal →',
  controlled: 0, shootCd: 0, checkCd: 0, aiShootCd: 0, particles: [],
});

export default function IceHockey() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const pressedRef = useRef<Set<string>>(new Set());
  const stickRef = useRef<{ id: number; ox: number; oy: number; dx: number; dy: number } | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [level, setLevel] = useState(1);
  const [hud, setHud] = useState({ you: 0, cpu: 0, time: '2:00', msg: '' });
  const { best, submit } = useHighScore('ice-hockey-wins');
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
  const onPointer = (e: React.PointerEvent, kind: 'down' | 'move' | 'up') => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    if (kind === 'down' && e.pointerType === 'touch') stickRef.current = { id: e.pointerId, ox: x, oy: y, dx: 0, dy: 0 };
    if (kind === 'move' && stickRef.current?.id === e.pointerId) {
      const dx = x - stickRef.current.ox, dy = y - stickRef.current.oy;
      const d = Math.hypot(dx, dy);
      stickRef.current.dx = d > 6 ? dx / Math.max(d, 50) : 0;
      stickRef.current.dy = d > 6 ? dy / Math.max(d, 50) : 0;
    }
    if (kind === 'up' && stickRef.current?.id === e.pointerId) stickRef.current = null;
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    const pressed = pressedRef.current;
    const cpuSpeed = [196, 232, 268][levelRef.current];
    const cpuSkill = [0.55, 0.75, 0.95][levelRef.current];
    s.shootCd -= dt; s.checkCd -= dt; s.aiShootCd -= dt;

    const goal = (team: 0 | 1) => {
      s.score[team]++;
      for (let i = 0; i < 46; i++) {
        const a = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 190;
        s.particles.push({ x: team === 0 ? W - 30 : 30, y: H / 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9 });
      }
      if (team === 0) { sfx.win(); s.msg = `🚨 GOAL! You lead ${s.score[0]}–${s.score[1]}.`; }
      else { sfx.over(); s.msg = `CPU scores. ${s.score[0]}–${s.score[1]}.`; }
      s.skaters = formation();
      s.puck = { x: W / 2, y: H / 2, vx: 0, vy: 0, owner: -1 };
      s.faceoff = 1.6;
    };

    if (s.faceoff > 0) {
      s.faceoff -= dt;
      if (s.faceoff <= 0) {
        s.puck.vx = (Math.random() < 0.5 ? -1 : 1) * 90;
        s.puck.vy = (Math.random() - 0.5) * 130;
        s.msg = 'Puck dropped!';
      }
    } else {
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) {
        s.timeLeft = 0;
        if (s.score[0] > s.score[1]) { winsRef.current += 1; submit(winsRef.current); sfx.win(); }
        else sfx.over();
        s.msg = s.score[0] > s.score[1] ? `🏆 You win ${s.score[0]}–${s.score[1]}!` : s.score[0] === s.score[1] ? `Draw ${s.score[0]}–${s.score[1]}.` : `CPU wins ${s.score[1]}–${s.score[0]}.`;
        setPhase('over');
      }
    }

    // Who you control: puck carrier if yours, else closest to puck
    const owner = s.puck.owner;
    if (owner >= 0 && s.skaters[owner].team === 0) s.controlled = owner;
    else {
      let bestD = Infinity;
      s.skaters.forEach((sk, i) => {
        if (sk.team !== 0) return;
        const d = Math.hypot(sk.x - s.puck.x, sk.y - s.puck.y);
        if (d < bestD) { bestD = d; s.controlled = i; }
      });
    }

    // Player input
    let mx = 0, my = 0;
    if (keys.has('arrowleft') || keys.has('a')) mx -= 1;
    if (keys.has('arrowright') || keys.has('d')) mx += 1;
    if (keys.has('arrowup') || keys.has('w')) my -= 1;
    if (keys.has('arrowdown') || keys.has('s')) my += 1;
    if (stickRef.current) { mx += stickRef.current.dx; my += stickRef.current.dy; }
    const md = Math.hypot(mx, my);

    const moveSkater = (sk: Skater, tx: number, ty: number, speed: number, accel = 900) => {
      const dx = tx - sk.x, dy = ty - sk.y, d = Math.hypot(dx, dy);
      if (d > 6) {
        sk.vx += (dx / d) * accel * dt;
        sk.vy += (dy / d) * accel * dt;
      }
      sk.vx *= Math.pow(0.012, dt); sk.vy *= Math.pow(0.012, dt);
      const sp = Math.hypot(sk.vx, sk.vy);
      if (sp > speed) { sk.vx = (sk.vx / sp) * speed; sk.vy = (sk.vy / sp) * speed; }
      sk.x = Math.max(24, Math.min(W - 24, sk.x + sk.vx * dt));
      sk.y = Math.max(24, Math.min(H - 24, sk.y + sk.vy * dt));
      sk.phase += dt * (4 + sp * 0.03);
    };

    s.skaters.forEach((sk, i) => {
      if (i === s.controlled) {
        if (md > 0.1) moveSkater(sk, sk.x + (mx / md) * 120, sk.y + (my / md) * 120, 292, 1250);
        else moveSkater(sk, sk.x, sk.y, 292);
        return;
      }
      const attacking = owner >= 0 && s.skaters[owner].team === sk.team;
      const defending = owner >= 0 && s.skaters[owner].team !== sk.team;
      const goalX = sk.team === 0 ? W - 30 : 30;
      if (owner === i) {
        // AI carrier: skate at goal, shoot in range
        moveSkater(sk, goalX, H / 2 + Math.sin(sk.phase * 0.7) * 70, cpuSpeed + 26);
        const distGoal = Math.abs(goalX - sk.x);
        if (distGoal < 235 && s.aiShootCd <= 0 && s.faceoff <= 0) {
          s.aiShootCd = 1.2;
          const aimY = H / 2 + (Math.random() - 0.5) * GOAL_W * (1.25 - cpuSkill * 0.55);
          const dx = goalX - sk.x, dy = aimY - sk.y, d = Math.hypot(dx, dy);
          s.puck.owner = -1;
          s.puck.vx = (dx / d) * (560 + cpuSkill * 190);
          s.puck.vy = (dy / d) * (560 + cpuSkill * 190);
          beep(520, 0.06, 'square', 0.035);
        }
      } else if (defending) {
        // Closest defender pressures, others guard home
        const mates = s.skaters.filter((o) => o.team === sk.team && o !== sk);
        const iAmClosest = mates.every((o) => Math.hypot(o.x - s.puck.x, o.y - s.puck.y) >= Math.hypot(sk.x - s.puck.x, sk.y - s.puck.y));
        if (iAmClosest) {
          moveSkater(sk, s.puck.x, s.puck.y, sk.team === 1 ? cpuSpeed + 18 : 252);
          if (sk.team === 1 && Math.hypot(sk.x - s.puck.x, sk.y - s.puck.y) < 34 && Math.random() < dt * cpuSkill * 2.4) {
            s.puck.owner = i;
            s.msg = 'CPU steals the puck!';
            beep(200, 0.09, 'square', 0.04);
          }
        } else moveSkater(sk, sk.home.x, sk.home.y + (s.puck.y - H / 2) * 0.35, sk.team === 1 ? cpuSpeed : 238);
      } else if (attacking) {
        // Get open ahead of the carrier
        const dir = sk.team === 0 ? 1 : -1;
        moveSkater(sk, Math.max(60, Math.min(W - 60, s.puck.x + dir * 150)), sk.home.y, sk.team === 1 ? cpuSpeed : 248);
      } else {
        moveSkater(sk, s.puck.x, s.puck.y, sk.team === 1 ? cpuSpeed : 252);
      }
    });

    // Shoot / pass / check
    const me = s.skaters[s.controlled];
    if ((pressed.has(' ') || pressed.has('z')) && s.faceoff <= 0) {
      if (owner === s.controlled && s.shootCd <= 0) {
        s.shootCd = 0.5;
        const aimY = H / 2 + my * 38;
        const dx = W - 18 - s.puck.x, dy = aimY - s.puck.y, d = Math.hypot(dx, dy);
        s.puck.owner = -1;
        s.puck.vx = (dx / d) * 780;
        s.puck.vy = (dy / d) * 780;
        beep(640, 0.07, 'square', 0.045);
        s.msg = 'Shot on goal!';
      }
    }
    if ((pressed.has('shift') || pressed.has('x')) && s.checkCd <= 0 && s.faceoff <= 0) {
      s.checkCd = 0.65;
      me.vx += (mx || Math.sign(s.puck.x - me.x)) * 190;
      me.vy += my * 190;
      if (owner >= 0 && s.skaters[owner].team === 1 && Math.hypot(me.x - s.puck.x, me.y - s.puck.y) < 52) {
        s.puck.owner = s.controlled;
        s.msg = '💥 Big check — puck stolen!';
        beep(150, 0.14, 'sawtooth', 0.06);
      } else beep(260, 0.05, 'triangle', 0.03);
    }
    pressed.clear();

    // Puck
    if (s.puck.owner >= 0) {
      const carrier = s.skaters[s.puck.owner];
      const dir = carrier.team === 0 ? 1 : -1;
      const wobble = Math.sin(carrier.phase * 2.2) * 7;
      s.puck.x = carrier.x + dir * 21;
      s.puck.y = carrier.y + 12 + wobble * 0.4;
      s.puck.vx = carrier.vx; s.puck.vy = carrier.vy;
    } else if (s.faceoff <= 0) {
      s.puck.x += s.puck.vx * dt;
      s.puck.y += s.puck.vy * dt;
      s.puck.vx *= Math.pow(0.35, dt); s.puck.vy *= Math.pow(0.35, dt);
      // Boards
      if (s.puck.y < 14) { s.puck.y = 14; s.puck.vy = Math.abs(s.puck.vy) * 0.82; }
      if (s.puck.y > H - 14) { s.puck.y = H - 14; s.puck.vy = -Math.abs(s.puck.vy) * 0.82; }
      const inMouth = Math.abs(s.puck.y - H / 2) < GOAL_W / 2;
      if (s.puck.x < 16) {
        if (inMouth) goal(1);
        else { s.puck.x = 16; s.puck.vx = Math.abs(s.puck.vx) * 0.82; }
      } else if (s.puck.x > W - 16) {
        if (inMouth) goal(0);
        else { s.puck.x = W - 16; s.puck.vx = -Math.abs(s.puck.vx) * 0.82; }
      }
      // Goalie saves
      s.goalies.forEach((g, gi) => {
        if (Math.hypot(g.x - s.puck.x, g.y - s.puck.y) < 30 && Math.abs(s.puck.vx) > 60) {
          const away = gi === 0 ? 1 : -1;
          s.puck.vx = away * (190 + Math.random() * 150);
          s.puck.vy = (Math.random() - 0.5) * 340;
          s.puck.x = g.x + away * 32;
          s.msg = gi === 1 ? '🧤 Saved by the CPU goalie!' : '🧤 Your goalie saves it!';
          beep(340, 0.09, 'triangle', 0.05);
        }
      });
      // Pickup loose puck (not right after a shot by same team at full speed)
      const puckSpeed = Math.hypot(s.puck.vx, s.puck.vy);
      if (puckSpeed < 430) {
        let bestI = -1, bestD = 30;
        s.skaters.forEach((sk, i) => {
          const d = Math.hypot(sk.x - s.puck.x, sk.y - s.puck.y);
          if (d < bestD) { bestD = d; bestI = i; }
        });
        if (bestI >= 0) {
          s.puck.owner = bestI;
          if (s.skaters[bestI].team === 0) s.msg = 'You have the puck — Space to shoot!';
        }
      }
    }

    // Goalies track puck
    s.goalies.forEach((g, gi) => {
      const threat = gi === 0 ? s.puck.x < W * 0.55 : s.puck.x > W * 0.45;
      const targetY = threat ? H / 2 + (s.puck.y - H / 2) * 0.72 : H / 2;
      const speed = gi === 1 ? 150 + cpuSkill * 130 : 235;
      g.y += Math.max(-speed * dt, Math.min(speed * dt, targetY - g.y));
      g.y = Math.max(H / 2 - GOAL_W / 2 + 8, Math.min(H / 2 + GOAL_W / 2 - 8, g.y));
    });

    s.particles = s.particles.filter((p) => (p.life -= dt) > 0);
    s.particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.95; p.vy *= 0.95; });

    const t = Math.max(0, Math.ceil(s.timeLeft));
    setHud({ you: s.score[0], cpu: s.score[1], time: `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, msg: s.msg });
    draw();
  });

  const draw = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    // Ice
    const ice = ctx.createLinearGradient(0, 0, 0, H);
    ice.addColorStop(0, '#e0f2fe'); ice.addColorStop(1, '#bae6fd');
    ctx.fillStyle = ice; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.moveTo((i * 173) % W, (i * 97) % H);
      ctx.lineTo(((i * 173) % W) + 46, ((i * 97) % H) + 8);
      ctx.stroke();
    }
    // Rink markings
    ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 12;
    for (const fx of [0.28, 0.72]) { ctx.beginPath(); ctx.moveTo(W * fx, 0); ctx.lineTo(W * fx, H); ctx.stroke(); }
    ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 56, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#2563eb'; ctx.beginPath(); ctx.arc(W / 2, H / 2, 7, 0, Math.PI * 2); ctx.fill();
    for (const [cx, cy] of [[150, 105], [150, H - 105], [W - 150, 105], [W - 150, H - 105]] as const) {
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(cx, cy, 42, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
    }
    // Creases + goals
    for (const side of [0, 1] as const) {
      const gx = side === 0 ? 16 : W - 16;
      ctx.fillStyle = 'rgba(125,211,252,0.65)';
      ctx.beginPath(); ctx.arc(gx, H / 2, 52, side === 0 ? -Math.PI / 2 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI * 1.5); ctx.fill();
      ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 5;
      ctx.strokeRect(side === 0 ? 2 : W - 26, H / 2 - GOAL_W / 2, 24, GOAL_W);
      ctx.strokeStyle = 'rgba(100,116,139,0.7)'; ctx.lineWidth = 1.2;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(side === 0 ? 2 + i * 6 : W - 26 + i * 6, H / 2 - GOAL_W / 2);
        ctx.lineTo(side === 0 ? 2 + i * 6 : W - 26 + i * 6, H / 2 + GOAL_W / 2);
        ctx.stroke();
      }
    }
    // Particles
    for (const p of s.particles) {
      ctx.fillStyle = '#f59e0b'; ctx.globalAlpha = Math.min(1, p.life);
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const skaterDraw = (x: number, y: number, team: 0 | 1, phase: number, controlled: boolean, goalie = false) => {
      const jersey = team === 0 ? '#2563eb' : '#dc2626';
      if (controlled) {
        ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(x, y + 17, 21, 8, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.moveTo(x, y - 34); ctx.lineTo(x - 7, y - 45); ctx.lineTo(x + 7, y - 45); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(15,23,42,0.18)';
      ctx.beginPath(); ctx.ellipse(x, y + 18, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
      // Legs/skates
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      const swing = Math.sin(phase) * 8;
      ctx.beginPath();
      ctx.moveTo(x - 4, y + 6); ctx.lineTo(x - 6 + swing, y + 17);
      ctx.moveTo(x + 4, y + 6); ctx.lineTo(x + 6 - swing, y + 17);
      ctx.stroke();
      // Body
      ctx.fillStyle = jersey;
      ctx.beginPath(); ctx.ellipse(x, y - 2, goalie ? 16 : 13, goalie ? 18 : 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillRect(x - 12, y + 2, 24, 4);
      // Head + helmet
      ctx.fillStyle = '#fcd9b8'; ctx.beginPath(); ctx.arc(x, y - 21, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = team === 0 ? '#1d4ed8' : '#991b1b';
      ctx.beginPath(); ctx.arc(x, y - 23, 8.4, Math.PI, Math.PI * 2); ctx.fill();
      // Stick
      const dir = team === 0 ? 1 : -1;
      ctx.strokeStyle = '#92400e'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(x + dir * 8, y - 6); ctx.lineTo(x + dir * 23, y + 15); ctx.lineTo(x + dir * 31, y + 15); ctx.stroke();
    };
    s.goalies.forEach((g, gi) => skaterDraw(g.x, g.y, gi as 0 | 1, 0, false, true));
    s.skaters.forEach((sk, i) => skaterDraw(sk.x, sk.y, sk.team, sk.phase, i === s.controlled));
    // Puck
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.ellipse(s.puck.x, s.puck.y, 7.5, 5.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(s.puck.x - 2, s.puck.y - 1.6, 2.6, 1.6, 0, 0, Math.PI * 2); ctx.fill();
    if (stickRef.current) {
      const st = stickRef.current;
      ctx.strokeStyle = 'rgba(30,41,59,0.4)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(st.ox, st.oy, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(30,41,59,0.45)';
      ctx.beginPath(); ctx.arc(st.ox + st.dx * 42, st.oy + st.dy * 42, 17, 0, Math.PI * 2); ctx.fill();
    }
  };
  useEffect(() => { draw(); });

  return (
    <div data-testid="ice-hockey-board" data-you={hud.you} data-cpu={hud.cpu} data-time={hud.time}>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Clock', hud.time], ['Wins', Math.max(best, winsRef.current)]]}>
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
        <canvas ref={canvasRef} width={W} height={H} aria-label="Ice Hockey rink — arrow keys or WASD to skate, Space to shoot"
          className="w-full touch-none rounded-2xl shadow-lg"
          onPointerDown={(e) => onPointer(e, 'down')} onPointerMove={(e) => onPointer(e, 'move')}
          onPointerUp={(e) => onPointer(e, 'up')} onPointerCancel={(e) => onPointer(e, 'up')} />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45">
            <div className="text-center text-white">
              <div className="text-5xl">🏒</div>
              <p className="mt-2 max-w-sm px-4 font-semibold">{phase === 'over' ? hud.msg : '3v3 ice hockey vs the computer. Skate with WASD/arrows, shoot with Space, body-check with Shift. Two minutes on the clock!'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {phase === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
        {phase === 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/40">
            <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={16} /> Resume</button>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center justify-center gap-3 sm:hidden">
        <button type="button" aria-label="Body check" className="btn-secondary !px-6 !py-3" {...hold('x')}>💥 Check</button>
        <button type="button" aria-label="Shoot" className="btn-primary !px-8 !py-3" {...hold(' ')}>🏒 Shoot</button>
      </div>
      <p className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">{phase === 'playing' ? hud.msg : ''}</p>
      <p className="text-center text-sm opacity-70">You attack the right goal. The ▼ marker is your skater — control switches to whoever is closest to the puck. Hold ▲/▼ while shooting to aim for the corners. Touch: drag on the rink to skate.</p>
    </div>
  );
}
