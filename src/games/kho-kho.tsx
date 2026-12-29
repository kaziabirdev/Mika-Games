import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Kho Kho: you are the active chaser. Seated teammates face alternate
// ways — run behind one and press Space for a "kho" handoff boost in
// their facing direction. Tag the runner before the turn timer ends.
const W = 760, H = 440;
interface S { phase: 'ready'|'play'|'paused'|'over'; px: number; py: number; rx: number; ry: number; rvx: number; rvy: number;
  face: number; score: number; tags: number; turn: number; time: number; boost: number; msg: string; round: number; }
const fresh = (): S => ({ phase: 'ready', px: 120, py: H / 2, rx: 620, ry: H / 2, rvx: 0, rvy: 120, face: 1,
  score: 0, tags: 0, turn: 1, time: 35, boost: 0, round: 1,
  msg: '🏃 Chase the runner! Space behind a seated teammate = kho boost.' });
const SEATS = Array.from({ length: 8 }, (_, i) => ({ x: 150 + i * 66, face: i % 2 ? -1 : 1 }));
export default function KhoKho() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('kho-kho');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.delete(e.key.toLowerCase()); };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const newRunner = (cur: S) => {
    cur.rx = 90 + Math.random() * (W - 180);
    cur.ry = Math.random() < 0.5 ? 70 : H - 70;
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.time -= dt; cur.boost = Math.max(0, cur.boost - dt);
    if (cur.time <= 0) {
      if (cur.turn >= 4) {
        cur.phase = 'over'; submit(cur.score); sfx.over();
      } else {
        cur.turn++; cur.time = 35; cur.px = 120; cur.py = H / 2; newRunner(cur);
        cur.msg = `⏱️ Turn ${cur.turn} of 4 — fresh runner, chase!`;
      }
      draw(); sync(); return;
    }
    // kho handoff: behind a seated teammate, boost in facing direction
    if (k.has(' ') && cur.boost <= 0) {
      const seat = SEATS.find((st) => Math.abs(st.x - cur.px) < 42 && Math.abs(H / 2 - cur.py) < 46);
      if (seat) {
        cur.boost = 0.85; cur.face = seat.face;
        cur.msg = `🤝 "Kho!" Teammate sends you ${seat.face > 0 ? 'right ▶' : '◀ left'} at full speed!`;
        sfx.score();
      }
    }
    const sp = cur.boost > 0 ? 450 : 305;
    let mx = 0, my = 0;
    if (k.has('arrowleft') || k.has('a')) mx -= 1;
    if (k.has('arrowright') || k.has('d')) mx += 1;
    if (k.has('arrowup') || k.has('w')) my -= 1;
    if (k.has('arrowdown') || k.has('s')) my += 1;
    if (cur.boost > 0) { mx = cur.face; my *= 0.45; }
    const ml = Math.hypot(mx, my) || 1;
    cur.px = Math.max(24, Math.min(W - 24, cur.px + mx / ml * sp * dt));
    cur.py = Math.max(30, Math.min(H - 30, cur.py + my / ml * sp * dt));
    if (mx) cur.face = mx > 0 ? 1 : -1;
    // runner evades: flee chaser, hug the poles, dodge across the lane
    const dx = cur.rx - cur.px, dy = cur.ry - cur.py;
    const d = Math.hypot(dx, dy) || 1;
    const rsp = 202 + cur.turn * 12;
    let ax = dx / d, ay = dy / d;
    // pole turns: when near an end, swing around it
    if (cur.rx < 90) ax += 0.9; if (cur.rx > W - 90) ax -= 0.9;
    if (cur.ry < 70) ay += 0.55; if (cur.ry > H - 70) ay -= 0.55;
    // crossing the central lane is risky for the runner — it hesitates
    const lanePenalty = Math.abs(cur.ry - H / 2) < 26 ? 0.72 : 1;
    const al = Math.hypot(ax, ay) || 1;
    cur.rvx = ax / al * rsp * lanePenalty; cur.rvy = ay / al * rsp * lanePenalty;
    cur.rx = Math.max(26, Math.min(W - 26, cur.rx + cur.rvx * dt));
    cur.ry = Math.max(32, Math.min(H - 32, cur.ry + cur.rvy * dt));
    if (Math.hypot(cur.rx - cur.px, cur.ry - cur.py) < 46) {
      cur.tags++; cur.score += 250 + Math.round(cur.time) * 5;
      cur.msg = `✋ TAG! +${250 + Math.round(cur.time) * 5} — next runner in!`;
      sfx.win(); newRunner(cur);
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#b45309'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#92400e';
    for (let i = 0; i < 10; i++) g.fillRect(0, i * 46, W, 22);
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 4;
    g.strokeRect(26, 26, W - 52, H - 52);
    g.beginPath(); g.moveTo(60, H / 2); g.lineTo(W - 60, H / 2); g.stroke();
    g.font = '40px serif'; g.textAlign = 'center';
    g.fillText('🚩', 60, H / 2 + 14); g.fillText('🚩', W - 60, H / 2 + 14);
    SEATS.forEach((st) => {
      g.font = '34px serif';
      g.fillText('🧎', st.x, H / 2 + 12);
      g.font = '18px serif';
      g.fillText(st.face > 0 ? '▶' : '◀', st.x + st.face * 26, H / 2 - 22);
    });
    g.font = '44px serif';
    g.fillText('🏃', cur.rx, cur.ry + 15);
    g.fillText(cur.boost > 0 ? '💨' : '🤾', cur.px, cur.py + 15);
    // timer bar
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(16, 10, W - 32, 10);
    g.fillStyle = cur.time < 8 ? '#ef4444' : '#facc15';
    g.fillRect(16, 10, (W - 32) * Math.max(0, cur.time / 35), 10);
  };
  useEffect(draw, []);
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="kho-kho-board" data-phase={s.phase} data-score={s.score} data-tags={s.tags} data-turn={s.turn} data-time={Math.ceil(s.time)} data-px={Math.round(s.px)} data-py={Math.round(s.py)} data-rx={Math.round(s.rx)} data-ry={Math.round(s.ry)}>
      <Hud items={[['Score', s.score], ['✋ Tags', s.tags], ['Turn', `${s.turn}/4`], ['⏱️', `${Math.max(0, Math.ceil(s.time))}s`], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Play again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {s.phase === 'over' ? `🏁 Full time — ${s.tags} tags, score ${s.score}!` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Kho Kho game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🤝 Kho!</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows chase · Space beside a seated teammate for a kho boost in their facing direction · 4 turns × 35s.</p>
    </div>
  );
}
