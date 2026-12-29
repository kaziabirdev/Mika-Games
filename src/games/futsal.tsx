import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Futsal: 5-a-side indoor football on a small court. You control the player
// nearest the ball — dribble, pass to teammates, shoot past the keeper.
// When defending, press and tackle. Two 60-second halves vs the CPU.
const W = 720, H = 440;
interface Player { x: number; y: number; homeX: number; homeY: number; team: number; role: string }
interface S {
  players: Player[]; ball: { x: number; y: number; vx: number; vy: number; owner: number };
  you: number; cpu: number; time: number; half: number; keys: Set<string>; msg: string;
  kickCd: number; tackleCd: number; goalFlash: number;
}
function formation(team: number): Player[] {
  const dir = team === 0 ? 1 : -1;
  const cx = team === 0 ? 180 : W - 180;
  return [
    { x: team === 0 ? 46 : W - 46, y: H / 2, homeX: team === 0 ? 46 : W - 46, homeY: H / 2, team, role: 'GK' },
    { x: cx - dir * 60, y: 110, homeX: cx - dir * 60, homeY: 110, team, role: 'DF' },
    { x: cx - dir * 60, y: H - 110, homeX: cx - dir * 60, homeY: H - 110, team, role: 'DF' },
    { x: cx + dir * 40, y: H / 2, homeX: cx + dir * 40, homeY: H / 2, team, role: 'MF' },
    { x: cx + dir * 130, y: H / 2, homeX: cx + dir * 130, homeY: H / 2, team, role: 'FW' },
  ];
}
function kickoff(you: number, cpu: number, half: number, time: number, msg: string): S {
  const players = [...formation(0), ...formation(1)];
  return { players, ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, owner: 3 }, you, cpu, time, half,
    keys: new Set(), msg, kickCd: 0, tackleCd: 0, goalFlash: 0 };
}
export default function Futsal() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(kickoff(0, 0, 1, 60, 'Kick-off! WASD dribble · Space pass · X shoot.'));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ you: 0, cpu: 0, time: 60, half: 1 });
  const { best, submit } = useHighScore('futsal');
  const start = () => { sRef.current = kickoff(0, 0, 1, 60, 'Kick-off! WASD dribble · Space pass · X shoot.'); setPhase('playing'); };
  useKeys((e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    sRef.current.keys.add(e.key.toLowerCase());
    if (e.key === ' ' && phaseRef.current === 'ready') start();
  });
  if (typeof window !== 'undefined' && !(window as unknown as { __fu?: boolean }).__fu) {
    (window as unknown as { __fu?: boolean }).__fu = true;
    window.addEventListener('keyup', (e) => sRef.current.keys.delete(e.key.toLowerCase()));
  }
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    s.time -= dt; s.kickCd -= dt; s.tackleCd -= dt; s.goalFlash = Math.max(0, s.goalFlash - dt);
    if (s.time <= 0) {
      if (s.half === 1) { const k = kickoff(s.you, s.cpu, 2, 60, 'Second half — attack the other way in spirit, same goal!'); sRef.current = k; sfx.win(); return; }
      submit(s.you * 100 + Math.max(0, (s.you - s.cpu) * 150));
      setPhase('over'); (s.you > s.cpu ? sfx.win : sfx.over)();
      setHud({ you: s.you, cpu: s.cpu, time: 0, half: 2 }); draw(); return;
    }
    const owner = s.ball.owner >= 0 ? s.players[s.ball.owner] : null;
    // controlled player: owner if ours, else nearest outfield to ball
    let ctrl = 3;
    if (owner && owner.team === 0) ctrl = s.ball.owner;
    else {
      let bd = 1e9;
      s.players.forEach((p, i) => { if (p.team === 0 && p.role !== 'GK') { const d = Math.hypot(p.x - s.ball.x, p.y - s.ball.y); if (d < bd) { bd = d; ctrl = i; } } });
    }
    const me = s.players[ctrl];
    const sp = 235;
    if (s.keys.has('arrowleft') || s.keys.has('a')) me.x -= sp * dt;
    if (s.keys.has('arrowright') || s.keys.has('d')) me.x += sp * dt;
    if (s.keys.has('arrowup') || s.keys.has('w')) me.y -= sp * dt;
    if (s.keys.has('arrowdown') || s.keys.has('s')) me.y += sp * dt;
    me.x = Math.max(24, Math.min(W - 24, me.x)); me.y = Math.max(24, Math.min(H - 24, me.y));
    // actions
    if (owner && owner.team === 0 && s.kickCd <= 0) {
      if (s.keys.has(' ')) { // pass to most open teammate ahead
        const mates = s.players.map((p, i) => ({ p, i })).filter(({ p, i }) => p.team === 0 && i !== ctrl && p.role !== 'GK');
        mates.sort((a, b) => (b.p.x - a.p.x));
        const t = mates[0];
        const ang = Math.atan2(t.p.y - s.ball.y, t.p.x - s.ball.x);
        s.ball.vx = Math.cos(ang) * 430; s.ball.vy = Math.sin(ang) * 430; s.ball.owner = -1; s.kickCd = 0.4; sfx.click();
      } else if (s.keys.has('x')) { // shoot at far corner
        const gy = s.ball.y < H / 2 ? H / 2 + 52 : H / 2 - 52;
        const ang = Math.atan2(gy - s.ball.y, W - 20 - s.ball.x);
        s.ball.vx = Math.cos(ang) * 640; s.ball.vy = Math.sin(ang) * 640; s.ball.owner = -1; s.kickCd = 0.5; sfx.hit();
      }
    }
    if ((!owner || owner.team === 1) && s.tackleCd <= 0 && (s.keys.has(' ') || s.keys.has('x'))) {
      s.tackleCd = 0.7;
      if (owner && Math.hypot(me.x - owner.x, me.y - owner.y) < 44) {
        s.ball.owner = ctrl; s.msg = '💪 Tackle won! Counter-attack!'; sfx.score();
      }
    }
    // AI movement
    s.players.forEach((p, i) => {
      if (i === ctrl) return;
      let tx = p.homeX + (s.ball.x - W / 2) * 0.22, ty = p.homeY + (s.ball.y - H / 2) * 0.3;
      if (p.role === 'GK') { tx = p.team === 0 ? 46 : W - 46; ty = H / 2 + (s.ball.y - H / 2) * 0.55; }
      if (owner && owner.team === 1 && i === s.ball.owner) { tx = 30; ty = H / 2 + Math.sin(s.time * 2 + i) * 60; }
      if (owner && owner.team === 1 && p.team === 1 && p.role === 'FW') { tx = 150; ty = H / 2 - 90; }
      if (owner && owner.team === 0 && p.team === 1 && p.role !== 'GK') {
        // nearest CPU presses
        const pressers = s.players.map((q, j) => ({ q, j })).filter(({ q }) => q.team === 1 && q.role !== 'GK')
          .sort((a, b) => Math.hypot(a.q.x - s.ball.x, a.q.y - s.ball.y) - Math.hypot(b.q.x - s.ball.x, b.q.y - s.ball.y));
        if (pressers[0]?.j === i) { tx = s.ball.x; ty = s.ball.y; }
      }
      const d = Math.hypot(tx - p.x, ty - p.y);
      const aiSpeed = owner && i === s.ball.owner ? 168 : 196;
      if (d > 6) { p.x += ((tx - p.x) / d) * aiSpeed * dt; p.y += ((ty - p.y) / d) * aiSpeed * dt; }
      p.x = Math.max(20, Math.min(W - 20, p.x)); p.y = Math.max(20, Math.min(H - 20, p.y));
    });
    // CPU decisions
    if (owner && owner.team === 1 && s.kickCd <= 0) {
      if (owner.x < 210 && Math.random() < dt * 1.6) {
        const gy = H / 2 + (Math.random() - 0.5) * 110;
        const ang = Math.atan2(gy - s.ball.y, 16 - s.ball.x);
        s.ball.vx = Math.cos(ang) * 560; s.ball.vy = Math.sin(ang) * 560; s.ball.owner = -1; s.kickCd = 0.6;
      } else if (Math.random() < dt * 0.5) {
        const mates = s.players.map((p, i) => ({ p, i })).filter(({ p, i }) => p.team === 1 && i !== s.ball.owner && p.role !== 'GK');
        const t = mates[Math.floor(Math.random() * mates.length)];
        const ang = Math.atan2(t.p.y - s.ball.y, t.p.x - s.ball.x);
        s.ball.vx = Math.cos(ang) * 400; s.ball.vy = Math.sin(ang) * 400; s.ball.owner = -1; s.kickCd = 0.5;
      }
    }
    // CPU tackle
    if (owner && owner.team === 0 && s.tackleCd <= -0.4) {
      const tackler = s.players.find((p) => p.team === 1 && p.role !== 'GK' && Math.hypot(p.x - owner.x, p.y - owner.y) < 30);
      if (tackler && Math.random() < dt * 1.5) { s.ball.owner = s.players.indexOf(tackler); s.msg = 'Tackled! Press Space near the ball to win it back.'; sfx.hit(); }
    }
    // ball physics
    if (s.ball.owner >= 0) {
      const o = s.players[s.ball.owner];
      const dir = o.team === 0 ? 1 : -1;
      s.ball.x = o.x + dir * 18; s.ball.y = o.y + 8; s.ball.vx = 0; s.ball.vy = 0;
    } else {
      s.ball.x += s.ball.vx * dt; s.ball.y += s.ball.vy * dt;
      s.ball.vx *= Math.pow(0.35, dt); s.ball.vy *= Math.pow(0.35, dt);
      if (s.ball.y < 16 || s.ball.y > H - 16) { s.ball.vy *= -0.75; s.ball.y = Math.max(16, Math.min(H - 16, s.ball.y)); }
      // goals
      const inMouth = Math.abs(s.ball.y - H / 2) < 62;
      if (s.ball.x > W - 14 && inMouth) {
        const k = kickoff(s.you + 1, s.cpu, s.half, s.time, '⚽ GOAL! You score! CPU kick-off…');
        k.ball.owner = 8; sRef.current = k; sfx.win(); setHud({ you: k.you, cpu: k.cpu, time: Math.ceil(k.time), half: k.half }); draw(); return;
      }
      if (s.ball.x < 14 && inMouth) {
        const k = kickoff(s.you, s.cpu + 1, s.half, s.time, 'CPU scores. Your kick-off — go again!');
        sRef.current = k; sfx.over(); setHud({ you: k.you, cpu: k.cpu, time: Math.ceil(k.time), half: k.half }); draw(); return;
      }
      if (s.ball.x < 14 || s.ball.x > W - 14) { s.ball.vx *= -0.7; s.ball.x = Math.max(14, Math.min(W - 14, s.ball.x)); }
      // pickup / save
      const speedNow = Math.hypot(s.ball.vx, s.ball.vy);
      for (let i = 0; i < s.players.length; i++) {
        const p = s.players[i];
        if (Math.hypot(p.x - s.ball.x, p.y - s.ball.y) < 26) {
          if (p.role === 'GK' && speedNow > 300) {
            s.ball.vx = (p.team === 0 ? 1 : -1) * 320; s.ball.vy = (Math.random() - 0.5) * 320;
            s.msg = '🧤 Saved by the keeper!'; sfx.score();
          } else if (speedNow < 470) { s.ball.owner = i; }
          break;
        }
      }
      if (speedNow < 26) { // loose ball: nearest collects
        let bi = 3, bd = 1e9;
        s.players.forEach((p, i) => { const d = Math.hypot(p.x - s.ball.x, p.y - s.ball.y); if (d < bd) { bd = d; bi = i; } });
        if (bd < 30) s.ball.owner = bi;
      }
    }
    setHud({ you: s.you, cpu: s.cpu, time: Math.ceil(Math.max(0, s.time)), half: s.half });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    g.fillStyle = '#0e7490'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0891b2'; g.fillRect(14, 14, W - 28, H - 28);
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 3;
    g.strokeRect(14, 14, W - 28, H - 28);
    g.beginPath(); g.moveTo(W / 2, 14); g.lineTo(W / 2, H - 14); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, 62, 0, 7); g.stroke();
    g.strokeRect(14, H / 2 - 110, 92, 220); g.strokeRect(W - 106, H / 2 - 110, 92, 220);
    g.fillStyle = '#f8fafc'; g.fillRect(2, H / 2 - 62, 12, 124); g.fillRect(W - 14, H / 2 - 62, 12, 124);
    g.textAlign = 'center';
    s.players.forEach((p, i) => {
      g.beginPath(); g.arc(p.x, p.y, 17, 0, 7);
      g.fillStyle = p.role === 'GK' ? '#facc15' : p.team === 0 ? '#16a34a' : '#dc2626'; g.fill();
      g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 10px sans-serif'; g.fillText(p.role, p.x, p.y + 3);
      if (s.ball.owner === i && p.team === 0) { g.strokeStyle = '#fde047'; g.beginPath(); g.arc(p.x, p.y, 23, 0, 7); g.stroke(); }
    });
    g.font = '22px serif'; g.fillText('⚽', s.ball.x, s.ball.y + 7);
  };
  const press = (k: string, down: boolean) => { if (down) sRef.current.keys.add(k); else sRef.current.keys.delete(k); };
  return (
    <div data-testid="futsal-board" data-you={hud.you} data-cpu={hud.cpu} data-half={hud.half} data-time={hud.time}>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Half', hud.half], ['Clock', `${hud.time}s`], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Rematch' : 'Kick off'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">
        {phase === 'over' ? `🏁 Full time: You ${hud.you}–${hud.cpu} CPU. ${hud.you > hud.cpu ? '🏆 You win!' : hud.you === hud.cpu ? 'Draw!' : 'CPU wins.'}` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Futsal game canvas" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowleft', true)} onPointerUp={() => press('arrowleft', false)} onPointerLeave={() => press('arrowleft', false)}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-3" onPointerDown={() => press('arrowright', true)} onPointerUp={() => press('arrowright', false)} onPointerLeave={() => press('arrowright', false)}>▶</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)}>Pass/Tackle</button>
        <button type="button" className="btn-primary min-w-0 !py-3" onPointerDown={() => press('x', true)} onPointerUp={() => press('x', false)}>⚽ Shoot</button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-2" onPointerDown={() => press('arrowup', true)} onPointerUp={() => press('arrowup', false)} onPointerLeave={() => press('arrowup', false)}>▲ Up</button>
        <button type="button" className="btn-secondary min-w-0 !py-2" onPointerDown={() => press('arrowdown', true)} onPointerUp={() => press('arrowdown', false)} onPointerLeave={() => press('arrowdown', false)}>▼ Down</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">WASD/arrows move · Space pass or tackle · X shoot. You control the ringed player.</p>
    </div>
  );
}
