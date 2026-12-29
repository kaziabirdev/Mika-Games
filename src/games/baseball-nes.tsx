import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Baseball (NES-style): batting vs CPU pitcher over 3 innings.
// Time your swing as the pitch crosses the plate; take balls outside
// the zone. Runners advance, home runs clear the bases!
const W = 720, H = 440;
interface S {
  phase: 'ready' | 'windup' | 'pitch' | 'flight' | 'paused' | 'over';
  inning: number; runs: number; cpuRuns: number; hits: number; outs: number;
  balls: number; strikes: number; bases: boolean[];
  pitch: { t: number; speed: number; curve: number; x: number; kind: string };
  flight: { x: number; y: number; vx: number; vy: number; t: number; label: string };
  timer: number; msg: string;
}
const fresh = (): S => ({ phase: 'ready', inning: 1, runs: 0, cpuRuns: 0, hits: 0, outs: 0,
  balls: 0, strikes: 0, bases: [false, false, false],
  pitch: { t: 0, speed: 1, curve: 0, x: 0, kind: 'fastball' },
  flight: { x: 0, y: 0, vx: 0, vy: 0, t: 0, label: '' }, timer: 0,
  msg: '⚾ Baseball! The CPU pitches — press Space to swing as the ball crosses the plate. Take pitches outside the zone for balls. 3 innings!' });

export default function BaseballNes() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('baseball-nes'); const s = ref.current;

  const newPitch = (cur: S) => {
    const kinds = ['fastball', 'curveball', 'slider', 'changeup'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    cur.pitch = { t: 0, kind,
      speed: kind === 'fastball' ? 1.55 : kind === 'changeup' ? 0.95 : 1.25,
      curve: kind === 'curveball' ? (Math.random() < 0.5 ? -1 : 1) * 46 : kind === 'slider' ? (Math.random() < 0.5 ? -1 : 1) * 26 : 0,
      x: (Math.random() - 0.5) * 92 };
    cur.phase = 'windup'; cur.timer = 0.85;
  };
  const start = () => { const cur = ref.current; Object.assign(cur, fresh()); newPitch(cur); cur.msg = '⚾ Play ball! Inning 1 — watch the pitch, swing with Space!'; sfx.click(); sync(); };
  const endInning = (cur: S) => {
    const cpuScored = Math.floor(Math.random() * 3);
    cur.cpuRuns += cpuScored;
    if (cur.inning >= 3) {
      cur.phase = 'over';
      const score = cur.runs * 300 + cur.hits * 100 + (cur.runs > cur.cpuRuns ? 1000 : 0);
      submit(score);
      cur.msg = `🏁 Final: You ${cur.runs} – ${cur.cpuRuns} CPU (${cur.hits} hits). ${cur.runs > cur.cpuRuns ? '🏆 You win!' : cur.runs === cur.cpuRuns ? 'Draw!' : 'CPU wins.'} Score ${score}.`;
      if (cur.runs > cur.cpuRuns) sfx.win(); else sfx.over();
    } else {
      cur.inning++; cur.outs = 0; cur.balls = 0; cur.strikes = 0; cur.bases = [false, false, false];
      cur.msg = `Inning over. CPU scored ${cpuScored} in their half — You ${cur.runs}–${cur.cpuRuns} CPU. Inning ${cur.inning}, batter up!`;
      newPitch(cur);
    }
  };
  const advance = (cur: S, basesHit: number) => {
    let scored = 0;
    const nb = [false, false, false];
    for (let i = 2; i >= 0; i--) {
      if (!cur.bases[i]) continue;
      const dest = i + basesHit;
      if (dest >= 3) scored++; else nb[dest] = true;
    }
    if (basesHit >= 4) scored++; else nb[basesHit - 1] = true;
    cur.bases = nb; cur.runs += scored;
    return scored;
  };
  const out = (cur: S, why: string) => {
    cur.outs++; cur.balls = 0; cur.strikes = 0;
    cur.msg = `${why} Out ${cur.outs} of 3.`;
    sfx.hit();
    if (cur.outs >= 3) endInning(cur); else newPitch(cur);
  };
  const swing = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase !== 'pitch') return;
    const t = cur.pitch.t;
    const quality = 1 - Math.abs(t - 1) * 2.6; // 1 = perfect at plate
    const inZone = Math.abs(cur.pitch.x + cur.pitch.curve) < 34;
    if (quality < 0.25) {
      cur.strikes++;
      cur.msg = `💨 Swing and a miss on the ${cur.pitch.kind}! Strike ${cur.strikes}.`;
      sfx.hit();
      if (cur.strikes >= 3) out(cur, 'Strikeout!'); else newPitch(cur);
      sync(); return;
    }
    if (!inZone && quality < 0.75) {
      cur.strikes++;
      cur.msg = `🎣 Chased one outside the zone! Strike ${cur.strikes}.`;
      if (cur.strikes >= 3) out(cur, 'Strikeout!'); else newPitch(cur);
      sync(); return;
    }
    // contact!
    const basesHit = quality > 0.92 ? 4 : quality > 0.78 ? 3 : quality > 0.58 ? 2 : 1;
    const label = basesHit === 4 ? '💥 HOME RUN!' : basesHit === 3 ? '🔥 Triple!' : basesHit === 2 ? '💪 Double!' : '✅ Base hit!';
    cur.hits++;
    const scored = advance(cur, basesHit);
    cur.balls = 0; cur.strikes = 0;
    cur.phase = 'flight';
    cur.flight = { x: W / 2, y: 392, vx: (Math.random() - 0.5) * 260, vy: -(260 + basesHit * 90), t: 0, label: `${label}${scored ? ` ${scored} run${scored > 1 ? 's' : ''} score!` : ''} You ${cur.runs}–${cur.cpuRuns} CPU.` };
    cur.msg = cur.flight.label;
    if (basesHit === 4) sfx.win(); else sfx.score();
    sync();
  };

  useRaf(s.phase === 'windup' || s.phase === 'pitch' || s.phase === 'flight', (dt) => {
    const cur = ref.current;
    if (cur.phase === 'windup') {
      cur.timer -= dt;
      if (cur.timer <= 0) cur.phase = 'pitch';
    } else if (cur.phase === 'pitch') {
      cur.pitch.t += dt * cur.pitch.speed;
      if (cur.pitch.t > 1.28) {
        const inZone = Math.abs(cur.pitch.x + cur.pitch.curve) < 34;
        if (inZone) {
          cur.strikes++;
          cur.msg = `👀 Called strike on the ${cur.pitch.kind}! Strike ${cur.strikes}.`;
          if (cur.strikes >= 3) out(cur, 'Called strike three!');
          else newPitch(cur);
        } else {
          cur.balls++;
          cur.msg = `Ball ${cur.balls} — outside the zone, good eye!`;
          sfx.click();
          if (cur.balls >= 4) {
            const scored = advance(cur, 1);
            cur.balls = 0; cur.strikes = 0;
            cur.msg = `🚶 Walk! Take your base.${scored ? ' A run scores!' : ''}`;
            sfx.score();
          }
          newPitch(cur);
        }
      }
    } else if (cur.phase === 'flight') {
      const f = cur.flight; f.t += dt;
      f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 420 * dt;
      if (f.t > 1.15) newPitch(cur);
    }
    draw(); sync();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    ctx.fillStyle = '#15803d'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    for (let i = 0; i < 8; i += 2) ctx.fillRect(i * W / 8, 0, W / 8, H);
    // diamond
    const home: [number, number] = [W / 2, 392], first: [number, number] = [W / 2 + 150, 272],
      second: [number, number] = [W / 2, 152], third: [number, number] = [W / 2 - 150, 272];
    ctx.fillStyle = '#d6a860';
    ctx.beginPath(); ctx.moveTo(...home); ctx.lineTo(...first); ctx.lineTo(...second); ctx.lineTo(...third); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.moveTo(W / 2, 362); ctx.lineTo(W / 2 + 112, 272); ctx.lineTo(W / 2, 182); ctx.lineTo(W / 2 - 112, 272); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(...home); ctx.lineTo(W / 2 - 320, 60); ctx.moveTo(...home); ctx.lineTo(W / 2 + 320, 60); ctx.stroke();
    const basesPos = [first, second, third];
    basesPos.forEach(([x, y], i) => {
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 9, y - 9, 18, 18);
      if (cur.bases[i]) { ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.fillText('🏃', x, y - 12); }
    });
    ctx.fillStyle = '#fff'; ctx.fillRect(home[0] - 12, home[1] - 6, 24, 12);
    // mound + pitcher
    ctx.fillStyle = '#d6a860'; ctx.beginPath(); ctx.ellipse(W / 2, 272, 34, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.font = '40px serif'; ctx.textAlign = 'center';
    ctx.fillText(cur.phase === 'windup' ? '🧢' : '⚾🧢', W / 2, 262);
    // batter
    ctx.font = '44px serif'; ctx.fillText('🏏', home[0] - 44, home[1] + 8);
    // strike zone
    ctx.strokeStyle = 'rgba(253,224,71,.85)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(W / 2 - 34, 356, 68, 62);
    // pitch ball
    if (cur.phase === 'pitch') {
      const t = Math.min(1.28, cur.pitch.t);
      const y = 258 + t * 128;
      const x = W / 2 + (cur.pitch.x + cur.pitch.curve * t * t) * t;
      const r = 4 + t * 8;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#dc2626';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    if (cur.phase === 'flight') {
      ctx.font = '26px serif'; ctx.fillText('⚾', cur.flight.x, cur.flight.y);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 26px system-ui';
      ctx.fillText(cur.flight.label.split('.')[0], W / 2, 52);
    }
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Inning ${cur.inning}/3 · You ${cur.runs} – ${cur.cpuRuns} CPU · Outs ${cur.outs} · Count ${cur.balls}-${cur.strikes}`, 14, 26);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) swing(); }
    if (e.key.toLowerCase() === 'p') { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'windup' : 'paused'; sync(); }
  }, []); // eslint-disable-line

  return (
    <div data-testid="baseball-nes-board" data-phase={s.phase} data-runs={s.runs} data-cpu-runs={s.cpuRuns}
      data-hits={s.hits} data-outs={s.outs} data-inning={s.inning} data-strikes={s.strikes} data-balls={s.balls}>
      <Hud items={[['Inning', `${s.inning}/3`], ['You', s.runs], ['CPU', s.cpuRuns], ['Hits', s.hits], ['Outs', s.outs], ['Count', `${s.balls}-${s.strikes}`], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'windup' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={start}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Baseball diamond" className="w-full rounded-2xl shadow-lg" onPointerDown={swing} />
      <div className="mt-3 flex justify-center gap-2">
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>⚾ Play ball!</button>}
        {(s.phase === 'windup' || s.phase === 'pitch') && <button type="button" className="btn-primary !px-10 !py-3 text-lg" onPointerDown={swing}>🏏 Swing!</button>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Space / tap to swing as the pitch crosses the yellow zone · take outside pitches for balls · 4 balls = walk · 3 innings</p>
    </div>
  );
}
