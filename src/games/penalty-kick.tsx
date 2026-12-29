import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 720, H = 460;
const GOAL = { x: 150, y: 70, w: 420, h: 190 };
type Result = 'goal' | 'saved' | 'miss' | 'post';

export default function PenaltyKick() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'aiming' | 'shooting' | 'paused' | 'over'>('ready');
  const [round, setRound] = useState(1);
  const [goals, setGoals] = useState(0);
  const [history, setHistory] = useState<Result[]>([]);
  const [message, setMessage] = useState('Click or tap where to place your shot — corners are risky but hard to save!');
  const { best, submit } = useHighScore('penalty-kick');
  const st = useRef({
    aimX: W / 2, aimY: GOAL.y + 70, t: 0,
    ball: { x: W / 2, y: H - 66, scale: 1 },
    keeper: { x: W / 2, y: GOAL.y + GOAL.h - 58, diveX: W / 2, diveY: 0, angle: 0 },
    shot: null as null | { tx: number; ty: number; p: number; result: Result },
    confetti: [] as { x: number; y: number; vx: number; vy: number; color: string; life: number }[],
  });
  const statusRef = useRef(status); statusRef.current = status;
  const goalsRef = useRef(0);
  const roundRef = useRef(1);

  const reset = useCallback(() => {
    goalsRef.current = 0; roundRef.current = 1;
    setGoals(0); setRound(1); setHistory([]);
    st.current.ball = { x: W / 2, y: H - 66, scale: 1 };
    st.current.keeper = { x: W / 2, y: GOAL.y + GOAL.h - 58, diveX: W / 2, diveY: 0, angle: 0 };
    st.current.shot = null; st.current.confetti = [];
    setMessage('Click or tap where to place your shot — corners are risky but hard to save!');
  }, []);
  useEffect(() => { reset(); }, [reset]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // stadium
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0f172a'); sky.addColorStop(0.45, '#1e3a8a'); sky.addColorStop(0.46, '#166534'); sky.addColorStop(1, '#22c55e');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 90; i++) {
      const x = (i * 83) % W; const y = 12 + ((i * 47) % 150);
      ctx.globalAlpha = 0.25 + ((i * 13) % 10) / 18;
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    for (let i = 0; i < 6; i++) ctx.fillRect(0, 292 + i * 30, W, 15);
    // penalty box lines
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
    ctx.strokeRect(90, GOAL.y + GOAL.h, W - 180, 96);
    ctx.beginPath(); ctx.arc(W / 2, GOAL.y + GOAL.h + 96, 74, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(W / 2, H - 66, 5, 0, 7); ctx.fill();
    // goal + net
    ctx.fillStyle = 'rgba(248,250,252,.16)';
    ctx.fillRect(GOAL.x, GOAL.y, GOAL.w, GOAL.h);
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1;
    for (let x = GOAL.x; x <= GOAL.x + GOAL.w; x += 21) { ctx.beginPath(); ctx.moveTo(x, GOAL.y); ctx.lineTo(x, GOAL.y + GOAL.h); ctx.stroke(); }
    for (let y = GOAL.y; y <= GOAL.y + GOAL.h; y += 19) { ctx.beginPath(); ctx.moveTo(GOAL.x, y); ctx.lineTo(GOAL.x + GOAL.w, y); ctx.stroke(); }
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(GOAL.x, GOAL.y + GOAL.h); ctx.lineTo(GOAL.x, GOAL.y);
    ctx.lineTo(GOAL.x + GOAL.w, GOAL.y); ctx.lineTo(GOAL.x + GOAL.w, GOAL.y + GOAL.h);
    ctx.stroke();
    // keeper
    const k = s.keeper;
    ctx.save(); ctx.translate(k.x, k.y); ctx.rotate(k.angle);
    ctx.font = '62px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🧤', -34, -16); ctx.fillText('🧤', 34, -16);
    ctx.font = '54px serif'; ctx.fillText('🧍', 0, 8);
    ctx.restore();
    // aim marker
    if (statusRef.current === 'aiming') {
      const pulse = 13 + Math.sin(s.t * 6) * 3;
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(s.aimX, s.aimY, pulse, 0, 7); ctx.stroke();
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(s.aimX, s.aimY, 3, 0, 7); ctx.fill();
      ctx.setLineDash([5, 7]); ctx.strokeStyle = 'rgba(250,204,21,.55)';
      ctx.beginPath(); ctx.moveTo(W / 2, H - 66); ctx.lineTo(s.aimX, s.aimY); ctx.stroke();
      ctx.setLineDash([]);
    }
    // ball
    const b = s.ball;
    ctx.font = `${Math.round(42 * b.scale)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⚽', b.x, b.y);
    for (const c of s.confetti) {
      ctx.fillStyle = c.color; ctx.globalAlpha = Math.max(0, c.life);
      ctx.fillRect(c.x, c.y, 7, 10);
    }
    ctx.globalAlpha = 1;
    if (statusRef.current === 'ready' || statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(2,6,23,.52)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.font = '900 40px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '⚽ Penalty Kick' : goalsRef.current >= 4 ? '🏆 Penalty hero!' : goalsRef.current >= 3 ? 'Cool from the spot!' : 'The keeper wins this time', W / 2, H / 2 - 22);
      ctx.font = '700 20px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '5 penalties. Beat the keeper!' : `You scored ${goalsRef.current} of ${roundRef.current > 5 ? roundRef.current - 1 : 5}`, W / 2, H / 2 + 22);
    }
  }, []);
  useEffect(() => { draw(); }, [draw, status]);

  const finishShot = useCallback((result: Result) => {
    const scored = result === 'goal';
    if (scored) { goalsRef.current++; setGoals(goalsRef.current); sfx.win(); }
    else sfx.hit();
    setHistory((h) => [...h, result]);
    setMessage(result === 'goal' ? '⚽ GOAL! Top bins!' : result === 'saved' ? '🧤 Saved by the keeper!' : result === 'post' ? '😱 Off the post!' : 'Wide of the goal! 😖');
    if (scored) {
      const colors = ['#facc15', '#ec4899', '#38bdf8', '#4ade80', '#a78bfa'];
      for (let i = 0; i < 46; i++) st.current.confetti.push({
        x: W / 2 + (Math.random() - 0.5) * 320, y: GOAL.y + 40,
        vx: (Math.random() - 0.5) * 260, vy: Math.random() * 180,
        color: colors[i % colors.length], life: 1,
      });
    }
    setTimeout(() => {
      const next = roundRef.current + 1;
      const totalRounds = 5;
      // early finish if perfect/impossible is not needed; sudden death after 5 if tied-ish drama: keep simple 5
      if (next > totalRounds) {
        setStatus('over');
        submit(goalsRef.current * 100);
        return;
      }
      roundRef.current = next; setRound(next);
      st.current.ball = { x: W / 2, y: H - 66, scale: 1 };
      st.current.keeper = { x: W / 2, y: GOAL.y + GOAL.h - 58, diveX: W / 2, diveY: 0, angle: 0 };
      st.current.shot = null;
      setStatus('aiming');
      setMessage(`Penalty ${next} of 5 — place your shot!`);
    }, 1500);
  }, [submit]);

  const shoot = useCallback((tx: number, ty: number) => {
    if (statusRef.current !== 'aiming' || st.current.shot) return;
    const s = st.current;
    // placement risk: extreme corners can miss / hit post
    const edgeX = Math.min(Math.abs(tx - GOAL.x), Math.abs(tx - (GOAL.x + GOAL.w)));
    const edgeY = Math.min(Math.abs(ty - GOAL.y), Math.abs(ty - (GOAL.y + GOAL.h)));
    const inside = tx > GOAL.x && tx < GOAL.x + GOAL.w && ty > GOAL.y && ty < GOAL.y + GOAL.h;
    let result: Result;
    let finalX = tx; let finalY = ty;
    if (!inside) result = 'miss';
    else if (edgeX < 16 || edgeY < 13) {
      const r = Math.random();
      result = r < 0.3 ? 'post' : r < 0.42 ? 'miss' : 'goal';
      if (result === 'miss') finalX = tx < W / 2 ? GOAL.x - 34 : GOAL.x + GOAL.w + 34;
    } else {
      // keeper reads placement: central shots saved often, corners rarely
      const centrality = 1 - Math.min(1, Math.abs(tx - W / 2) / (GOAL.w / 2));
      const saveChance = 0.16 + centrality * 0.55 + (ty > GOAL.y + GOAL.h * 0.55 ? 0.1 : 0);
      result = Math.random() < saveChance ? 'saved' : 'goal';
    }
    if (result === 'post') finalX = tx < W / 2 ? GOAL.x : GOAL.x + GOAL.w;
    // keeper dive: toward ball if saved, guess a side otherwise
    const diveSide = result === 'saved' ? Math.sign(tx - W / 2) || 1 : (Math.random() < 0.5 ? -1 : 1);
    s.keeper.diveX = result === 'saved' ? tx : W / 2 + diveSide * (120 + Math.random() * 70);
    s.keeper.diveY = result === 'saved' ? ty : GOAL.y + 70 + Math.random() * 70;
    s.shot = { tx: finalX, ty: finalY, p: 0, result };
    setStatus('shooting');
    beep(180, 0.14, 'square', 0.05);
  }, []);

  useRaf(status === 'aiming' || status === 'shooting' || status === 'over', (dt) => {
    const s = st.current;
    s.t += dt;
    for (const c of s.confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 420 * dt; c.life -= dt * 0.8; }
    s.confetti = s.confetti.filter((c) => c.life > 0);
    if (status === 'aiming') {
      // keeper shuffles on line
      s.keeper.x = W / 2 + Math.sin(s.t * 2.6) * 46;
      s.keeper.angle = Math.sin(s.t * 2.6) * 0.08;
    }
    if (status === 'shooting' && s.shot) {
      const shot = s.shot;
      shot.p = Math.min(1, shot.p + dt * 2.1);
      const p = shot.p;
      s.ball.x = W / 2 + (shot.tx - W / 2) * p;
      s.ball.y = (H - 66) + (shot.ty - (H - 66)) * p - Math.sin(p * Math.PI) * 18;
      s.ball.scale = 1 - p * 0.45;
      const diveP = Math.min(1, Math.max(0, (p - 0.18) / 0.7));
      s.keeper.x = W / 2 + (s.keeper.diveX - W / 2) * diveP;
      s.keeper.y = (GOAL.y + GOAL.h - 58) + (s.keeper.diveY - (GOAL.y + GOAL.h - 58)) * diveP * 0.72;
      s.keeper.angle = Math.sign(s.keeper.diveX - W / 2) * diveP * 1.15;
      if (shot.p >= 1) {
        const result = shot.result;
        s.shot = null;
        if (result === 'saved' || result === 'post') {
          s.ball.x += (s.ball.x < W / 2 ? -1 : 1) * 60;
          s.ball.y += 46;
        }
        finishShot(result);
      }
    }
    draw();
  });

  const pointerAim = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    st.current.aimX = ((e.clientX - rect.left) / rect.width) * W;
    st.current.aimY = ((e.clientY - rect.top) / rect.height) * H;
  };
  const start = () => { reset(); setStatus('aiming'); sfx.click(); };
  useKeys((e) => {
    const step = 18;
    if (e.key === 'ArrowLeft') st.current.aimX -= step;
    if (e.key === 'ArrowRight') st.current.aimX += step;
    if (e.key === 'ArrowUp') st.current.aimY -= step;
    if (e.key === 'ArrowDown') st.current.aimY += step;
    if (e.code === 'Space') {
      e.preventDefault();
      if (status === 'aiming') shoot(st.current.aimX, st.current.aimY);
      else if (status !== 'shooting') start();
    }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'aiming' ? 'paused' : s === 'paused' ? 'aiming' : s));
  }, [status, shoot]);

  return (
    <div>
      <Hud items={[['Penalty', `${Math.min(round, 5)} / 5`], ['Goals', goals], ['Record', history.map((h) => (h === 'goal' ? '⚽' : h === 'saved' ? '🧤' : '❌')).join(' ') || '—'], ['Best', Math.max(best, goals * 100)]]}>
        {status === 'aiming'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('aiming') : start} disabled={status === 'shooting'}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="penalty-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="penalty-board"
          className="game-canvas h-auto w-full cursor-crosshair rounded-2xl shadow-lg"
          onPointerMove={pointerAim}
          onPointerDown={(e) => { pointerAim(e); if (status === 'aiming') shoot(st.current.aimX, st.current.aimY); }}
          aria-label="Penalty Kick game — click in the goal to shoot" />
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Corners beat the keeper but can hit the post. Central shots get saved. Arrow keys + Space work too.</p>
    </div>
  );
}
