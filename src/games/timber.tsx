import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Timber: the lumberjack arcade game. Chop the tree from the left
// or right — every chop drops the trunk one notch and refills your
// timer a little. If a branch lands on your side, you are squashed!
// The timer drains faster the higher your score climbs.
const W = 720, H = 460, SEG = 46;
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; side: number; // -1 left, 1 right
  branches: number[]; // per segment above ground: -1, 0, 1
  score: number; chops: number; time: number; level: number; msg: string; flash: number;
}
function genBranches(n: number, level: number): number[] {
  const out: number[] = [];
  let last = 0;
  for (let i = 0; i < n; i++) {
    const density = Math.min(0.62, 0.34 + level * 0.035);
    let b = 0;
    if (i > 1 && Math.random() < density) b = Math.random() < 0.5 ? -1 : 1;
    if (b !== 0 && b === last && Math.random() < 0.6) b = 0; // avoid impossible walls
    out.push(b); last = b;
  }
  return out;
}
const fresh = (): S => ({
  phase: 'play', side: -1, branches: genBranches(14, 1), score: 0, chops: 0,
  time: 6, level: 1, flash: 0, msg: '🪓 Chop with ◀ ▶ (or tap a side) — dodge the branches!',
});
export default function Timber() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('timber');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  const chop = (side: number) => {
    const cur = sRef.current;
    if (cur.phase === 'ready') { start(); return; }
    if (cur.phase !== 'play') return;
    cur.side = side;
    cur.branches.shift();
    cur.branches.push(genBranches(1, cur.level)[0]);
    // ensure the incoming segment two-up is not a forced death with next
    cur.chops++; cur.score += 10; cur.flash = 0.12;
    cur.time = Math.min(8, cur.time + Math.max(0.16, 0.42 - cur.level * 0.02));
    const newLevel = 1 + Math.floor(cur.chops / 25);
    if (newLevel > cur.level) { cur.level = newLevel; cur.msg = `🌲 Level ${cur.level} — branches thicken, timer drains faster!`; sfx.score(); }
    else sfx.hit();
    if (cur.branches[0] === side) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `💥 Squashed by a branch! Score ${cur.score} after ${cur.chops} chops.`;
    }
    draw(); sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') { e.preventDefault(); chop(-1); }
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') { e.preventDefault(); chop(1); }
      if (e.key === ' ' && sRef.current.phase !== 'play') { e.preventDefault(); start(); }
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.time -= dt * (0.72 + cur.level * 0.09);
    cur.flash = Math.max(0, cur.flash - dt);
    if (cur.time <= 0) {
      cur.time = 0; cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `⏰ Time up! Score ${cur.score} after ${cur.chops} chops.`;
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#bae6fd'); grad.addColorStop(1, '#dcfce7');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#86efac'; g.fillRect(0, H - 54, W, 54);
    g.fillStyle = '#65a30d'; g.fillRect(0, H - 54, W, 8);
    // background pines
    g.font = '54px serif'; g.textAlign = 'center';
    for (const x of [70, 170, 560, 650]) g.fillText('🌲', x, H - 48);
    const cx = W / 2, groundY = H - 54;
    // trunk segments
    for (let i = 0; i < 8; i++) {
      const y = groundY - (i + 1) * SEG;
      g.fillStyle = i % 2 ? '#92400e' : '#a16207';
      g.fillRect(cx - 34, y, 68, SEG - 2);
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(cx - 34, y + SEG - 8, 68, 4);
      const b = cur.branches[i];
      if (b !== 0) {
        g.strokeStyle = '#78350f'; g.lineWidth = 13; g.lineCap = 'round';
        g.beginPath(); g.moveTo(cx + b * 30, y + SEG / 2); g.lineTo(cx + b * 118, y + SEG / 2 - 16); g.stroke();
        g.font = '40px serif'; g.fillText('🌿', cx + b * 132, y + SEG / 2 + 2);
      }
    }
    // canopy
    g.font = '92px serif'; g.fillText('🌳', cx, groundY - 8 * SEG - 2);
    // lumberjack
    const jx = cx + cur.side * 108, jy = groundY;
    g.font = '62px serif';
    g.fillText('🧔', jx, jy - 44);
    g.font = '40px serif';
    g.save(); g.translate(jx - cur.side * 34, jy - 62); g.rotate(cur.side * (cur.flash > 0 ? -0.9 : -0.25)); g.fillText('🪓', 0, 0); g.restore();
    g.fillStyle = '#b91c1c'; g.fillRect(jx - 20, jy - 44, 40, 34);
    g.fillStyle = '#1e3a8a'; g.fillRect(jx - 18, jy - 12, 15, 12); g.fillRect(jx + 4, jy - 12, 15, 12);
    // timer bar
    const tw = 360, frac = Math.max(0, Math.min(1, cur.time / 8));
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(cx - tw / 2, 16, tw, 18);
    g.fillStyle = frac < 0.25 ? '#ef4444' : '#22c55e'; g.fillRect(cx - tw / 2 + 2, 18, (tw - 4) * frac, 14);
    g.fillStyle = '#111827'; g.font = 'bold 13px sans-serif'; g.fillText('TIME', cx, 52);
    if (cur.phase === 'over') { g.font = '72px serif'; g.fillText('💫', jx, jy - 110); }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  return (
    <div data-testid="timber-board" data-phase={s.phase} data-score={s.score} data-chops={s.chops} data-level={s.level} data-next-branch={s.branches[1] ?? 0}>
      <Hud items={[['Score', s.score], ['Chops', s.chops], ['Level', s.level], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Timber game area"
          onPointerDown={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); chop(e.clientX - r.left < r.width / 2 ? -1 : 1); }} />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Start chopping</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Chop again</button>}
      </div>
      <div className="mt-3 flex justify-center gap-3">
        <button type="button" className="btn-primary !px-8 !py-3" onClick={() => chop(-1)}>🪓 Chop left ◀</button>
        <button type="button" className="btn-primary !px-8 !py-3" onClick={() => chop(1)}>Chop right ▶ 🪓</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Every chop: +10 and a sip of time. Branch on your side after a chop = squashed. How long can you last?</p>
    </div>
  );
}
