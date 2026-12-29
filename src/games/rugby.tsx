import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Mini rugby: run the ball upfield, pass sideways to beat tacklers, kick for
// territory, score tries (5) and conversions (2) against the CPU defence.
// CPU attacks in return phases. 4-minute match (scaled clock).
const W = 720, H = 460;
interface Runner { x: number; y: number; vx: number; vy: number; role: 'carrier' | 'support' | 'defender' | 'cpuCarrier' }
interface State {
  phase: 'attack' | 'defend' | 'conversion' | 'over';
  carrier: number; players: Runner[]; ballX: number; ballY: number; ballState: 'held' | 'pass' | 'kick' | 'loose';
  passTarget: number; kickT: number; fieldPos: number; // 0 own line .. 100 try line (attacking right)
  scoreYou: number; scoreCpu: number; clock: number; tackleCd: number; message: string;
  convAngle: number; convPower: number; convStage: 'aim' | 'power' | 'flight'; convT: number; convGood: boolean;
  tries: number;
}
function setupPhase(attack: boolean, prev: State): State {
  const players: Runner[] = [];
  if (attack) {
    players.push({ x: 180, y: H / 2, vx: 0, vy: 0, role: 'carrier' });
    for (let i = 0; i < 4; i++) players.push({ x: 130 - i * 8, y: 90 + i * 95, vx: 0, vy: 0, role: 'support' });
    for (let i = 0; i < 6; i++) players.push({ x: 430 + (i % 3) * 90, y: 70 + i * 64, vx: 0, vy: 0, role: 'defender' });
  } else {
    players.push({ x: W - 180, y: H / 2, vx: 0, vy: 0, role: 'cpuCarrier' });
    for (let i = 0; i < 4; i++) players.push({ x: W - 130 + i * 8, y: 90 + i * 95, vx: 0, vy: 0, role: 'support' });
    for (let i = 0; i < 5; i++) players.push({ x: 150 + (i % 3) * 60, y: 80 + i * 76, vx: 0, vy: 0, role: 'defender' });
  }
  return { ...prev, phase: attack ? 'attack' : 'defend', players, carrier: 0, ballState: 'held', fieldPos: attack ? 22 : 78, tackleCd: 1.2, message: attack ? '🏉 Attack! Run right, pass to beat tacklers, cross the line for a try!' : '🛡️ Defend! Move your tackler into the CPU carrier.' };
}
function fresh(): State {
  const base: State = {
    phase: 'attack', carrier: 0, players: [], ballX: 0, ballY: 0, ballState: 'held', passTarget: 0, kickT: 0,
    fieldPos: 22, scoreYou: 0, scoreCpu: 0, clock: 240, tackleCd: 0, message: '', convAngle: 0, convPower: 0,
    convStage: 'aim', convT: 0, convGood: false, tries: 0,
  };
  return setupPhase(true, base);
}

export default function Rugby() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const touchRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ you: 0, cpu: 0, clock: 240, msg: '' });
  const { best, submit } = useHighScore('rugby');
  const start = () => { stateRef.current = fresh(); setHud({ you: 0, cpu: 0, clock: 240, msg: stateRef.current.message }); setPhase('playing'); };
  useKeys((e) => { keysRef.current.add(e.key.toLowerCase()); if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); }, []);
  useEffect(() => { const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase()); window.addEventListener('keyup', up); return () => window.removeEventListener('keyup', up); }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const k = new Set([...keysRef.current, ...touchRef.current]);
    if (s.phase !== 'over') s.clock -= dt * 4; // scaled: 4 real minutes in 60s
    if (s.clock <= 0 && s.phase !== 'conversion') {
      s.phase = 'over'; submit(s.scoreYou); sfx.over(); setPhase('over');
      s.message = s.scoreYou > s.scoreCpu ? '🏆 Full time — you win!' : s.scoreYou === s.scoreCpu ? 'Full time — a draw!' : 'Full time — CPU wins.';
    }
    s.tackleCd -= dt;
    const carrier = s.players[s.carrier];

    if (s.phase === 'attack' && carrier) {
      if (s.ballState === 'held') {
        let mx = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
        let my = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
        if (!mx && !my) mx = 0.35; // drift forward
        const l = Math.hypot(mx, my) || 1;
        carrier.x += (mx / l) * 215 * dt; carrier.y += (my / l) * 215 * dt;
        carrier.y = Math.max(36, Math.min(H - 36, carrier.y));
        s.fieldPos += ((carrier.x - 180) / 460) * 26 * dt + (mx > 0 ? 2.4 * dt : 0);
        if ((k.has(' ') || k.has('pass')) && s.tackleCd < 0.4) {
          // pass to the support runner furthest from defenders (backwards/sideways)
          const supports = s.players.map((p, i) => ({ p, i })).filter(({ p }) => p.role === 'support');
          const target = supports.sort((a, b) => Math.abs(a.p.y - carrier.y) - Math.abs(b.p.y - carrier.y))[0];
          if (target) { s.ballState = 'pass'; s.passTarget = target.i; s.ballX = carrier.x; s.ballY = carrier.y; keysRef.current.delete(' '); touchRef.current.delete('pass'); sfx.click(); }
        }
        if (k.has('k') || k.has('kick')) {
          s.ballState = 'kick'; s.kickT = 0; s.ballX = carrier.x; s.ballY = carrier.y;
          keysRef.current.delete('k'); touchRef.current.delete('kick'); sfx.click();
        }
      } else if (s.ballState === 'pass') {
        const t = s.players[s.passTarget];
        const dx = t.x - s.ballX, dy = t.y - s.ballY, d = Math.hypot(dx, dy) || 1;
        s.ballX += (dx / d) * 520 * dt; s.ballY += (dy / d) * 520 * dt;
        // interception chance if a defender is on the passing lane
        const interceptor = s.players.find((p) => p.role === 'defender' && Math.hypot(p.x - s.ballX, p.y - s.ballY) < 24);
        if (interceptor && Math.random() < 0.5) {
          s.message = '😱 Intercepted! CPU ball.';
          Object.assign(s, setupPhase(false, s));
        } else if (d < 22) {
          s.players[s.carrier].role = 'support';
          s.carrier = s.passTarget; s.players[s.carrier].role = 'carrier';
          s.ballState = 'held'; s.tackleCd = Math.max(s.tackleCd, 0.35);
          s.message = 'Pass complete — keep running!';
        }
      } else if (s.ballState === 'kick') {
        s.kickT += dt;
        s.ballX += 340 * dt; s.ballY += Math.sin(s.kickT * 6) * 60 * dt;
        s.fieldPos += 13 * dt;
        if (s.kickT > 1.15) {
          // regather contest
          if (Math.random() < 0.62) { s.ballState = 'held'; carrier.x = Math.min(W - 90, s.ballX); s.message = 'Great chase — you regather the kick!'; sfx.score(); }
          else { s.message = 'CPU gathers your kick.'; Object.assign(s, setupPhase(false, s)); }
        }
      }
      // support runners track the carrier, staying behind the ball
      for (const p of s.players) {
        if (p.role !== 'support') continue;
        const tx = carrier.x - 56, ty = p.y + Math.sign(carrier.y - p.y) * Math.min(Math.abs(carrier.y - p.y), 130 * dt);
        p.x += (tx - p.x) * Math.min(1, dt * 2.4); p.y = Math.max(36, Math.min(H - 36, ty));
      }
      // defenders hunt the carrier
      for (const p of s.players) {
        if (p.role !== 'defender') continue;
        const tx = s.ballState === 'held' ? carrier.x : s.ballX, ty = s.ballState === 'held' ? carrier.y : s.ballY;
        const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
        const speed = 128 + Math.min(46, s.scoreYou * 0.5);
        p.x += (dx / d) * speed * dt; p.y += (dy / d) * speed * dt;
        if (s.ballState === 'held' && d < 27 && s.tackleCd <= 0) {
          // tackle: ruck — sometimes you keep it, sometimes turnover
          if (Math.random() < 0.68) {
            s.tackleCd = 1.5; p.x -= 70; s.fieldPos = Math.max(4, s.fieldPos - 3);
            s.message = 'Tackled! Your forwards win the ruck — play on.';
            sfx.hit();
          } else {
            s.message = 'Turnover at the ruck! CPU ball.';
            Object.assign(s, setupPhase(false, s));
          }
          break;
        }
      }
      if (s.phase === 'attack' && (s.fieldPos >= 100 || carrier.x > W - 52)) {
        s.scoreYou += 5; s.tries++; s.phase = 'conversion'; s.convStage = 'aim'; s.convT = 0;
        s.message = '🏉 TRY! 5 points. Now the conversion: Space to lock angle, Space for power.';
        sfx.win();
      }
      if (s.phase === 'attack' && s.fieldPos <= 2) { s.message = 'Pushed back over your line — CPU scrum.'; Object.assign(s, setupPhase(false, s)); }
    } else if (s.phase === 'defend' && carrier) {
      // CPU carrier runs left, you control the nearest defender (index via keys moves all slightly, lead tackler fast)
      carrier.x -= 168 * dt;
      carrier.y += Math.sin(s.clock * 1.7) * 130 * dt;
      carrier.y = Math.max(40, Math.min(H - 40, carrier.y));
      s.fieldPos -= 6.5 * dt;
      let mx = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
      let my = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
      const defenders = s.players.filter((p) => p.role === 'defender');
      const lead = defenders.sort((a, b) => Math.hypot(a.x - carrier.x, a.y - carrier.y) - Math.hypot(b.x - carrier.x, b.y - carrier.y))[0];
      for (const p of defenders) {
        const speed = p === lead ? 245 : 120;
        const tx = p === lead ? p.x + mx * speed * dt : carrier.x + 60;
        const ty = p === lead ? p.y + my * speed * dt : carrier.y + (defenders.indexOf(p) - 2) * 56;
        p.x += (tx - p.x) * (p === lead ? 1 : Math.min(1, dt * 1.8));
        p.y += (ty - p.y) * (p === lead ? 1 : Math.min(1, dt * 1.8));
        p.x = Math.max(30, Math.min(W - 30, p.x)); p.y = Math.max(30, Math.min(H - 30, p.y));
      }
      if (lead && Math.hypot(lead.x - carrier.x, lead.y - carrier.y) < 30 && s.tackleCd <= 0) {
        if (Math.random() < 0.72) {
          s.message = '💥 Big tackle — turnover! Your ball.';
          sfx.score(); Object.assign(s, setupPhase(true, s));
        } else {
          s.tackleCd = 1.6; lead.x += 60; s.message = 'CPU keeps the ball at the ruck…';
          sfx.hit();
        }
      } else if (carrier.x < 56 || s.fieldPos <= 0) {
        s.scoreCpu += 7; s.message = 'CPU try + conversion (7). Your restart.';
        sfx.over(); Object.assign(s, setupPhase(true, s));
      }
    } else if (s.phase === 'conversion') {
      s.convT += dt;
      if (s.convStage === 'aim') s.convAngle = Math.sin(s.convT * 2.6) * 0.42;
      if (s.convStage === 'power') s.convPower = (Math.sin(s.convT * 4.4) + 1) / 2;
      if ((k.has(' ') || k.has('pass')) && s.convStage !== 'flight') {
        keysRef.current.delete(' '); touchRef.current.delete('pass');
        if (s.convStage === 'aim') { s.convStage = 'power'; s.convT = 0; }
        else {
          s.convStage = 'flight'; s.convT = 0;
          s.convGood = Math.abs(s.convAngle) < 0.16 && s.convPower > 0.45 && s.convPower < 0.92;
          if (s.convGood) { s.scoreYou += 2; sfx.win(); } else sfx.hit();
        }
      }
      if (s.convStage === 'flight' && s.convT > 1.6) {
        s.message = s.convGood ? '✅ Conversion good! +2. CPU restart.' : '❌ Conversion missed. CPU restart.';
        Object.assign(s, setupPhase(false, s));
      }
    }
    setHud({ you: s.scoreYou, cpu: s.scoreCpu, clock: Math.max(0, Math.ceil(s.clock)), msg: s.message });
    draw();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    ctx.fillStyle = '#15803d'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'; ctx.fillRect(i * W / 8, 0, W / 8, H); }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
    for (const x of [52, W / 2, W - 52]) { ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, H - 18); ctx.stroke(); }
    ctx.setLineDash([8, 8]);
    for (const x of [W / 4, W * 3 / 4]) { ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, H - 18); ctx.stroke(); }
    ctx.setLineDash([]);
    // goal posts both ends
    for (const gx of [52, W - 52]) {
      ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(gx, H / 2 - 58); ctx.lineTo(gx, H / 2 + 58); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx, H / 2 - 58); ctx.lineTo(gx, H / 2 - 104); ctx.moveTo(gx, H / 2 + 58); ctx.lineTo(gx, H / 2 + 104); ctx.stroke();
    }
    if (s.phase === 'conversion') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Conversion kick', W / 2, 70);
      // aim arrow + power bar
      const bx = W / 2 - 190, by = H - 90;
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(s.convAngle) * 190, by + Math.sin(s.convAngle) * 190 - 60); ctx.stroke();
      ctx.fillStyle = '#1f2937'; ctx.fillRect(W / 2 - 130, H - 52, 260, 18);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(W / 2 - 130 + 260 * 0.45, H - 52, 260 * 0.47, 18);
      ctx.fillStyle = '#fde047'; ctx.fillRect(W / 2 - 130 + 260 * s.convPower - 3, H - 56, 6, 26);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif';
      ctx.fillText(s.convStage === 'aim' ? 'Space: lock the angle (centre is best)' : s.convStage === 'power' ? 'Space: stop power in the green' : s.convGood ? '✅ It sails through!' : '❌ Wide!', W / 2, H - 70);
      // ball flight
      if (s.convStage === 'flight') {
        const t = Math.min(1, s.convT / 1.3);
        ctx.font = '30px sans-serif';
        ctx.fillText('🏉', bx + t * 380, by - Math.sin(t * Math.PI) * 150 - t * 40 + s.convAngle * 260 * t);
      }
      return;
    }
    for (const [i, p] of s.players.entries()) {
      const mine = s.phase === 'attack' ? p.role !== 'defender' : p.role === 'defender';
      ctx.save(); ctx.translate(p.x, p.y);
      ctx.fillStyle = mine ? '#2563eb' : '#dc2626';
      ctx.beginPath(); ctx.arc(0, 4, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fcd9b8'; ctx.beginPath(); ctx.arc(0, -13, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), 0, 8);
      if (i === s.carrier && s.ballState === 'held') { ctx.font = '19px sans-serif'; ctx.fillText('🏉', 17, 2); }
      ctx.restore();
    }
    if (s.ballState !== 'held') { ctx.font = '22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🏉', s.ballX, s.ballY); }
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(10, 10, 250, 30);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`Field position: ${Math.max(0, Math.min(100, Math.round(s.fieldPos)))}m`, 20, 30);
  };
  useEffect(() => { draw(); }, []); // eslint-disable-line

  const btn = (name: string, label: string) => (
    <button type="button" aria-label={label} className="btn-secondary flex-1 !px-2 !py-3 text-sm touch-none select-none"
      onPointerDown={() => touchRef.current.add(name)} onPointerUp={() => touchRef.current.delete(name)} onPointerLeave={() => touchRef.current.delete(name)}>{label}</button>
  );
  return (
    <div data-testid="rugby-board" data-score={hud.you} data-cpu={hud.cpu} data-status={phase}>
      <Hud items={[['You', hud.you], ['CPU', hud.cpu], ['Best', best], ['Clock', `${Math.floor(hud.clock / 60)}:${String(hud.clock % 60).padStart(2, '0')}`]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPhase(phase === 'playing' ? 'paused' : 'playing')} aria-label={phase === 'playing' ? 'Pause' : 'Resume'}>{phase === 'playing' ? <Pause size={15} /> : <Play size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-semibold dark:bg-violet-900/30" role="status">{phase === 'paused' ? 'Paused.' : hud.msg || 'Run, pass, kick — score tries!'}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow-lg" />
        {phase !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-2xl font-black">{phase === 'over' ? 'Full Time' : phase === 'paused' ? 'Paused' : '🏉 Rugby'}</p>
              <p className="mt-1 text-sm opacity-80">{phase === 'over' ? `You ${hud.you} — ${hud.cpu} CPU` : 'Tries are 5, conversions 2. Beat the defence!'}</p>
              <button type="button" className="btn-primary mt-4" onClick={phase === 'paused' ? () => setPhase('playing') : start}>{phase === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] gap-1.5 sm:hidden">
        {btn('arrowup', '▲')}{btn('arrowdown', '▼')}{btn('arrowleft', '◀')}{btn('arrowright', '▶')}{btn('pass', 'Pass')}{btn('kick', 'Kick')}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Arrows / WASD run · Space pass · K kick ahead · defend by running into the carrier</p>
    </div>
  );
}
