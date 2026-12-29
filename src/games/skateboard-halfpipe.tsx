import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Skateboard Halfpipe: pump the transitions to gain height, launch into the
// air and throw tricks — but finish every trick before you land or you bail.
// 90-second runs, combo multipliers, level targets for bonus time.
const W = 760, H = 520, CX = W / 2, CY = 168, R = 322;
interface Trick { name: string; icon: string; points: number; duration: number; key: string }
const TRICKS: Trick[] = [
  { name: 'Melon Grab', icon: '🍈', points: 150, duration: 0.42, key: 'a' },
  { name: 'Kickflip', icon: '🌀', points: 300, duration: 0.58, key: 's' },
  { name: '360 Spin', icon: '🔄', points: 500, duration: 0.74, key: 'd' },
  { name: 'McTwist', icon: '🌪️', points: 850, duration: 0.92, key: 'f' },
];
interface State {
  mode: 'pipe' | 'air' | 'bail';
  theta: number; omega: number; // pipe pendulum
  x: number; y: number; vx: number; vy: number; // air
  score: number; combo: number; airTricks: number; airPoints: number;
  activeTrick: { trick: Trick; t: number } | null; trickMsg: string; msgTimer: number;
  time: number; level: number; target: number; bailTimer: number; maxHeight: number; bails: number;
}
const fresh = (): State => ({
  mode: 'pipe', theta: -0.55, omega: 0, x: CX, y: CY + R, vx: 0, vy: 0,
  score: 0, combo: 1, airTricks: 0, airPoints: 0, activeTrick: null,
  trickMsg: 'Hold ↓ / Space while dropping in to pump for height!', msgTimer: 3,
  time: 90, level: 1, target: 3000, bailTimer: 0, maxHeight: 0, bails: 0,
});
const pipePos = (theta: number) => ({ x: CX + R * Math.sin(theta), y: CY + R * Math.cos(theta) });

export default function SkateboardHalfpipe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, time: 90, level: 1, target: 3000, combo: 1, height: 0, mode: 'pipe' });
  const { best, submit } = useHighScore('skateboard-halfpipe');

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };

  const startTrick = (t: Trick) => {
    const s = stateRef.current;
    if (phase !== 'playing' || s.mode !== 'air' || s.activeTrick) return;
    s.activeTrick = { trick: t, t: 0 };
    s.trickMsg = `${t.icon} ${t.name}…`;
    s.msgTimer = 1.2;
    sfx.click();
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    keysRef.current.add(k);
    const trick = TRICKS.find((t) => t.key === k) ?? TRICKS[['1', '2', '3', '4'].indexOf(k)];
    if (trick) startTrick(trick);
  }, [phase]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    s.msgTimer = Math.max(0, s.msgTimer - dt);
    s.time -= dt;
    if (s.time <= 0) {
      s.time = 0;
      submit(s.score);
      sfx.over();
      setPhase('over');
    }
    const pumping = keys.has('arrowdown') || keys.has(' ') || keys.has('arrowleft') || keys.has('arrowright');

    if (s.mode === 'bail') {
      s.bailTimer -= dt;
      if (s.bailTimer <= 0) {
        s.mode = 'pipe'; s.theta = -0.5; s.omega = 0.6;
        s.trickMsg = 'Back on the board — pump!';
        s.msgTimer = 1.4;
      }
    } else if (s.mode === 'pipe') {
      // Pendulum physics + pumping on the way down adds energy
      const gravity = 2.55;
      let accel = -gravity * Math.sin(s.theta);
      const descending = Math.sign(s.omega) !== Math.sign(s.theta) || s.theta === 0;
      if (pumping && descending) accel += Math.sign(s.omega || -s.theta) * 1.8;
      if (pumping && !descending) accel -= Math.sign(s.theta) * 0.25; // crouch at top, slight cost
      s.omega += accel * dt;
      s.omega *= 0.999;
      s.theta += s.omega * dt;
      const pos = pipePos(s.theta);
      s.x = pos.x; s.y = pos.y;
      // Launch off the lip
      if (Math.abs(s.theta) > 1.22 && Math.abs(s.omega) > 0.55) {
        s.mode = 'air';
        s.vx = R * Math.cos(s.theta) * s.omega;
        s.vy = R * -Math.sin(s.theta) * s.omega;
        s.airTricks = 0; s.airPoints = 0;
        const airBonus = Math.round(Math.abs(s.omega) * 60);
        s.airPoints += airBonus;
        s.trickMsg = 'Air! Throw a trick — A / S / D / F';
        s.msgTimer = 1.1;
        sfx.click();
      } else if (Math.abs(s.theta) > 1.38) {
        // Rolled over the deck without speed: drop back in
        s.theta = Math.sign(s.theta) * 1.38;
        s.omega = -Math.sign(s.theta) * 0.4;
      }
    } else {
      // Air physics
      s.vy += 920 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const heightM = Math.max(0, (CY + R - 250 - s.y) / 46);
      s.maxHeight = Math.max(s.maxHeight, heightM);
      if (s.activeTrick) {
        s.activeTrick.t += dt;
        if (s.activeTrick.t >= s.activeTrick.trick.duration) {
          const pts = s.activeTrick.trick.points;
          s.airPoints += pts;
          s.airTricks++;
          s.trickMsg = `${s.activeTrick.trick.icon} ${s.activeTrick.trick.name} +${pts}!`;
          s.msgTimer = 1.2;
          s.activeTrick = null;
          sfx.score();
        }
      }
      // Landing: back on the pipe surface
      const dx = s.x - CX, dy = s.y - CY;
      const dist = Math.hypot(dx, dy);
      if (s.vy > 0 && dist >= R - 4 && s.y > CY + 40) {
        const theta = Math.atan2(dx, dy);
        if (s.activeTrick && s.activeTrick.t / s.activeTrick.trick.duration >= 0.7) {
          // Nearly finished: count the trick, then land normally below.
          s.airPoints += s.activeTrick.trick.points;
          s.airTricks++;
          s.activeTrick = null;
        }
        if (s.activeTrick) {
          // Bailed mid-trick
          s.mode = 'bail'; s.bailTimer = 1.5; s.bails++;
          s.combo = 1; s.activeTrick = null;
          s.trickMsg = '💥 Bail! Finish the trick before landing.';
          s.msgTimer = 2;
          sfx.hit();
        } else {
          const landed = Math.round(s.airPoints * s.combo);
          if (s.airTricks > 0) {
            s.score += landed;
            s.trickMsg = `Clean landing! +${landed} (×${s.combo} combo)`;
            s.combo = Math.min(8, s.combo + 1);
          } else {
            s.score += landed;
            s.combo = 1;
          }
          s.msgTimer = 1.6;
          s.mode = 'pipe';
          s.theta = Math.max(-1.3, Math.min(1.3, theta));
          // Tangential velocity → angular velocity
          const tx = Math.cos(s.theta), ty = -Math.sin(s.theta);
          s.omega = (s.vx * tx + s.vy * ty) / R;
          const pos = pipePos(s.theta);
          s.x = pos.x; s.y = pos.y;
          // Level target reached?
          if (s.score >= s.target) {
            s.level++;
            s.target = Math.round(s.target * 1.9);
            s.time += 25;
            s.trickMsg = `⭐ Level ${s.level}! +25s — target ${s.target.toLocaleString()}`;
            s.msgTimer = 2.4;
            sfx.win();
          }
        }
      }
      if (s.x < 16) { s.x = 16; s.vx = Math.abs(s.vx) * 0.5; }
      if (s.x > W - 16) { s.x = W - 16; s.vx = -Math.abs(s.vx) * 0.5; }
    }

    setHud((h) => {
      const next = {
        score: s.score, time: Math.ceil(s.time), level: s.level, target: s.target,
        combo: s.combo, height: Math.round(s.maxHeight * 10) / 10, mode: s.mode,
      };
      return JSON.stringify(h) !== JSON.stringify(next) ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#312e81'); grad.addColorStop(0.6, '#6d28d9'); grad.addColorStop(1, '#db2777');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '40px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🌆', 60, 60); ctx.fillText('🌇', W - 60, 60);
    // Halfpipe surface (thick arc)
    ctx.beginPath();
    for (let a = -1.42; a <= 1.42; a += 0.03) {
      const p = pipePos(a);
      if (a === -1.42) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath();
    for (let a = -1.42; a <= 1.42; a += 0.03) {
      const p = pipePos(a);
      if (a === -1.42) ctx.moveTo(p.x, p.y + 14); else ctx.lineTo(p.x, p.y + 14);
    }
    ctx.strokeStyle = '#475569'; ctx.lineWidth = 26; ctx.stroke();
    // decks
    ctx.fillStyle = '#334155';
    const leftDeck = pipePos(-1.42), rightDeck = pipePos(1.42);
    ctx.fillRect(0, leftDeck.y - 8, leftDeck.x + 6, 14);
    ctx.fillRect(rightDeck.x - 6, rightDeck.y - 8, W - rightDeck.x + 6, 14);
    ctx.font = '26px serif';
    ctx.fillText('📣', 44, leftDeck.y - 30); ctx.fillText('📣', W - 44, rightDeck.y - 30);
    // skater
    const angle = s.mode === 'pipe' ? -s.theta : s.activeTrick ? (s.activeTrick.t / s.activeTrick.trick.duration) * Math.PI * 2 : Math.max(-0.7, Math.min(0.7, s.vx / 700));
    ctx.save();
    ctx.translate(s.x, s.y - 26);
    if (s.mode === 'bail') ctx.rotate(1.4);
    else ctx.rotate(angle * 0.55);
    ctx.font = '46px serif';
    ctx.fillText(s.mode === 'bail' ? '😵' : '🛹', 0, 16);
    ctx.fillText('🧑', 0, -22);
    ctx.restore();
    if (s.activeTrick) {
      const pct = Math.min(1, s.activeTrick.t / s.activeTrick.trick.duration);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(s.x - 42, s.y - 92, 84, 10);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(s.x - 40, s.y - 90, 80 * pct, 6);
    }
    if (s.msgTimer > 0 && s.trickMsg) {
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.font = 'bold 17px system-ui';
      const w = ctx.measureText(s.trickMsg).width + 44;
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 14, w, 36, 18); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(s.trickMsg, W / 2, 33);
    }
  };
  useEffect(() => { draw(); }, [phase]);

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Time', `${hud.time}s`], ['Level', hud.level], ['Target', hud.target.toLocaleString()], ['Combo', `×${hud.combo}`], ['Best air', `${hud.height}m`], ['Best', best]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="skateboard-halfpipe-board" data-score={hud.score} data-time={hud.time} data-mode={hud.mode}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Skateboard halfpipe. Pump for height, do tricks in the air." />
        {(phase === 'ready' || phase === 'over') && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Time! Final score ${hud.score.toLocaleString()}` : '🛹 Skateboard Halfpipe'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Pump" className="btn-primary !px-5 !py-3 touch-none select-none"
          onPointerDown={(e) => { e.preventDefault(); keysRef.current.add(' '); }}
          onPointerUp={() => keysRef.current.delete(' ')} onPointerLeave={() => keysRef.current.delete(' ')}>⬇ Pump (hold)</button>
        {TRICKS.map((t) => (
          <button key={t.name} type="button" aria-label={`Trick ${t.name}`} className="btn-secondary !px-3 !py-3 touch-none select-none"
            onPointerDown={(e) => { e.preventDefault(); startTrick(t); }}>
            {t.icon} {t.name} <span className="opacity-60">({t.key.toUpperCase()})</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Hold ↓/Space while dropping in to pump higher. In the air press A/S/D/F for tricks — bigger tricks take longer, and landing mid-trick is a bail. Clean trick airs raise your combo multiplier. Hit the target for +25s!</p>
    </div>
  );
}
