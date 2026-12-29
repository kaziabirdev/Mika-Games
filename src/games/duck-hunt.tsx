import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Duck Hunt: ducks burst from the grass — 3 shots per duck, click/tap
// to fire (crosshair follows mouse, arrows + Space work too). Bag
// enough of each round's 10 ducks or the dog laughs and it's over.
const W = 720, H = 440;
interface Duck { x: number; y: number; vx: number; vy: number; t: number; state: 'fly' | 'hit' | 'gone'; color: string; points: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; round: number; duck: Duck | null; shots: number;
  bagged: number; seen: number; score: number; hits: number; cross: { x: number; y: number };
  msg: string; dog: string; wait: number; results: boolean[];
}
const fresh = (): S => ({ phase: 'ready', round: 1, duck: null, shots: 3, bagged: 0, seen: 0, score: 0,
  hits: 0, cross: { x: W / 2, y: H / 2 }, dog: '🐕', wait: 0, results: [],
  msg: '🦆 10 ducks per round, 3 shots each. Bag at least 6 to advance — the dog is watching!' });
const COLORS = [['#22c55e', 500], ['#3b82f6', 800], ['#ef4444', 1200]] as const;

export default function DuckHunt() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('duck-hunt'); const s = ref.current;

  const spawn = (cur: S) => {
    const [color, points] = COLORS[Math.min(2, Math.floor(Math.random() * (1 + cur.round * 0.4)))];
    const dir = Math.random() < 0.5 ? 1 : -1;
    cur.duck = { x: W / 2 + (Math.random() - 0.5) * 300, y: H - 110, vx: dir * (90 + cur.round * 22 + Math.random() * 60),
      vy: -(150 + Math.random() * 90), t: 0, state: 'fly', color, points };
    cur.shots = 3; cur.seen++; cur.dog = '🐕';
  };
  const start = () => { const cur = fresh(); cur.phase = 'play'; spawn(cur); cur.msg = '🦆 Round 1 — fire!'; ref.current = cur; sync(); };
  const resolve = (cur: S, got: boolean) => {
    cur.results.push(got);
    if (cur.seen >= 10) {
      const need = Math.min(9, 5 + cur.round);
      if (cur.bagged >= need) {
        cur.round++; cur.seen = 0; cur.bagged = 0; cur.results = []; cur.wait = 1.2; cur.duck = null;
        cur.dog = '🐕🏆'; cur.msg = `🎉 Round clear! Round ${cur.round} — faster ducks, bag ${Math.min(9, 5 + cur.round)}/10!`;
        sfx.win();
      } else {
        cur.phase = 'over'; submit(cur.score); cur.dog = '🐕😂';
        cur.msg = `🐕😂 The dog laughs… ${cur.bagged}/10 bagged in round ${cur.round}. Final score ${cur.score}.`;
        sfx.over();
      }
    } else { cur.wait = got ? 0.7 : 0.5; cur.duck = null; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    if (cur.wait > 0) { cur.wait -= dt; if (cur.wait <= 0 && cur.phase === 'play') spawn(cur); draw(); sync(); return; }
    const d = cur.duck;
    if (d) {
      d.t += dt;
      if (d.state === 'fly') {
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.vy += Math.sin(d.t * 5) * 160 * dt;
        if (d.x < 30 || d.x > W - 30) d.vx *= -1;
        if (d.y < 50) d.vy = Math.abs(d.vy) * 0.7;
        if (d.t > 6.5) { d.state = 'gone'; cur.dog = '🐕😂'; cur.msg = '🦆 It escaped! The dog chuckles…'; resolve(cur, false); }
      } else if (d.state === 'hit') {
        d.y += 320 * dt;
        if (d.y > H - 95) { cur.dog = '🐕🦆'; resolve(cur, true); }
      }
    }
    draw(); sync();
  });
  const shoot = (x: number, y: number) => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase !== 'play' || !cur.duck || cur.duck.state !== 'fly' || cur.shots <= 0) return;
    cur.cross = { x, y }; cur.shots--; sfx.hit();
    const d = cur.duck;
    if (Math.hypot(d.x - x, d.y - y) < 46) {
      d.state = 'hit'; cur.bagged++; cur.hits++; cur.score += d.points + cur.shots * 100;
      cur.msg = `💥 Got it! +${d.points + cur.shots * 100} (shot bonus included) · ${cur.bagged} bagged`;
      sfx.score();
    } else if (cur.shots <= 0) {
      cur.msg = '🦆 Out of shots — it flies away…';
      d.state = 'gone'; cur.dog = '🐕😂'; resolve(cur, false);
    } else cur.msg = `Missed! ${cur.shots} shot${cur.shots > 1 ? 's' : ''} left…`;
    draw(); sync();
  };
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#38bdf8'); sky.addColorStop(0.7, '#bae6fd'); sky.addColorStop(0.71, '#4ade80'); sky.addColorStop(1, '#16a34a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '40px serif'; ctx.fillText('☁️', 80, 70); ctx.fillText('☁️', 520, 55); ctx.fillText('🌳', 24, H - 105); ctx.fillText('🌳', W - 76, H - 105);
    ctx.font = '26px serif';
    for (let x = 6; x < W; x += 42) ctx.fillText('🌿', x, H - 18);
    const d = cur.duck;
    if (d && d.state !== 'gone') {
      ctx.save(); ctx.translate(d.x, d.y); if (d.vx < 0) ctx.scale(-1, 1);
      ctx.font = '52px serif'; ctx.textAlign = 'center';
      ctx.fillText(d.state === 'hit' ? '💫' : '🦆', 0, 16);
      ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(0, 24, 7, 0, Math.PI * 2); ctx.fill();
      ctx.restore(); ctx.textAlign = 'left';
    }
    ctx.font = '46px serif'; ctx.fillText(cur.dog, 40, H - 52);
    // crosshair
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cur.cross.x, cur.cross.y, 20, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cur.cross.x - 28, cur.cross.y); ctx.lineTo(cur.cross.x - 8, cur.cross.y);
    ctx.moveTo(cur.cross.x + 8, cur.cross.y); ctx.lineTo(cur.cross.x + 28, cur.cross.y);
    ctx.moveTo(cur.cross.x, cur.cross.y - 28); ctx.lineTo(cur.cross.x, cur.cross.y - 8);
    ctx.moveTo(cur.cross.x, cur.cross.y + 8); ctx.lineTo(cur.cross.x, cur.cross.y + 28);
    ctx.stroke();
    ctx.font = '22px serif';
    ctx.fillText('🔫 ' + '●'.repeat(cur.shots) + '○'.repeat(3 - cur.shots), W - 130, 34);
    if (cur.phase === 'ready') { ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = 'bold 36px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🦆 DUCK HUNT', W / 2, H / 2 - 8); ctx.font = '17px sans-serif'; ctx.fillText('3 shots per duck — bag 6 of 10!', W / 2, H / 2 + 26); ctx.textAlign = 'left'; }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      const cur = ref.current; const step = 26;
      if (e.key.startsWith('Arrow')) e.preventDefault();
      if (e.key === 'ArrowLeft') cur.cross.x = Math.max(0, cur.cross.x - step);
      else if (e.key === 'ArrowRight') cur.cross.x = Math.min(W, cur.cross.x + step);
      else if (e.key === 'ArrowUp') cur.cross.y = Math.max(0, cur.cross.y - step);
      else if (e.key === 'ArrowDown') cur.cross.y = Math.min(H, cur.cross.y + step);
      else if (e.key === ' ') { e.preventDefault(); shoot(cur.cross.x, cur.cross.y); return; }
      else return;
      draw(); sync();
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }); // eslint-disable-line
  const toLocal = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  };
  return (
    <div data-testid="duck-hunt-board" data-phase={s.phase} data-score={s.score} data-round={s.round}
      data-bagged={s.bagged} data-seen={s.seen} data-hits={s.hits} data-shots={s.shots}
      data-duck-x={s.duck ? Math.round(s.duck.x) : -1} data-duck-y={s.duck ? Math.round(s.duck.y) : -1}>
      <Hud items={[['Score', s.score], ['Round', s.round], ['Bagged', `${s.bagged}/10`], ['Shots', s.shots], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="overflow-hidden rounded-2xl shadow-lg">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full cursor-crosshair touch-none" aria-label="Duck Hunt field — click to shoot"
          onPointerMove={(e) => { ref.current.cross = toLocal(e); draw(); }}
          onPointerDown={(e) => { const p = toLocal(e); shoot(p.x, p.y); }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {s.phase !== 'play' && s.phase !== 'paused'
          ? <button type="button" className="btn-primary flex-1 !py-3" onClick={start}>🦆 Start hunt</button>
          : <span className="text-sm opacity-80">Ducks: {s.results.map((r) => (r ? '🦆' : '✘')).join(' ') || '—'} · need {Math.min(9, 5 + s.round)}/10 this round</span>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Click / tap to shoot · arrows + Space also work · green 500 · blue 800 · red 1200 · unused shots add bonus</p>
    </div>
  );
}
