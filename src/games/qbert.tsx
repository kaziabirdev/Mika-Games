import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Q*bert-style pyramid hopping: change every cube to the target colour
// while Coily the snake and bouncing balls hunt you. Hop off the side
// onto a flying disc to escape back to the top (and lure Coily off!).
const W = 720, H = 500, ROWS = 7;
type Phase = 'ready' | 'play' | 'paused' | 'over';
interface S {
  phase: Phase; r: number; c: number; cubes: number[]; level: number;
  score: number; lives: number; hops: number; t: number;
  coily: { r: number; c: number; t: number } | null;
  balls: { r: number; c: number; t: number }[];
  msg: string; flash: number;
}
const fresh = (level = 1, score = 0, lives = 3): S => ({
  phase: 'play', r: 0, c: 0, cubes: Array(28).fill(0), level, score, lives,
  hops: 0, t: 0, coily: null, balls: [], flash: 0,
  msg: `Level ${level}: hop on every cube to turn it ${level % 2 ? 'gold' : 'teal'}! Watch for Coily 🐍`,
});
const idx = (r: number, c: number) => (r * (r + 1)) / 2 + c;
const pos = (r: number, c: number) => ({ x: W / 2 + (c - r / 2) * 78, y: 78 + r * 56 });

export default function Qbert() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('qbert');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const colored = s.cubes.filter((v) => v === 1).length;

  const die = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `${why} Game over — score ${cur.score}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.r = 0; cur.c = 0; cur.coily = null; cur.balls = [];
      cur.msg = `${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — back to the top!`;
    }
    sync();
  };

  const hop = (dr: number, dc: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    const nr = cur.r + dr, nc = cur.c + dc;
    // Flying discs hover beside rows 3-5: hop off the edge to ride one.
    if ((nc < 0 || nc > nr) && nr >= 3 && nr <= 5 && dr === 1) {
      cur.score += 100; cur.hops++;
      if (cur.coily) { cur.score += 500; cur.msg = '🛸 Disc ride! Coily leapt after you and fell — +500!'; cur.coily = null; }
      else cur.msg = '🛸 Disc ride back to the top! +100';
      cur.r = 0; cur.c = 0; sfx.score(); sync(); return;
    }
    if (nr < 0 || nr >= ROWS || nc < 0 || nc > nr) { die(cur, 'You hopped off the pyramid!'); return; }
    cur.r = nr; cur.c = nc; cur.hops++; sfx.click();
    const i = idx(nr, nc);
    if (cur.cubes[i] === 0) { cur.cubes[i] = 1; cur.score += 25; }
    else if (cur.level >= 3) { cur.cubes[i] = 0; cur.score = Math.max(0, cur.score - 10); cur.msg = 'Level 3+: cubes flip back! Plan your route.'; }
    if (cur.coily && cur.coily.r === nr && cur.coily.c === nc) { die(cur, '🐍 Coily got you!'); return; }
    if (cur.balls.some((b) => b.r === nr && b.c === nc)) { die(cur, '🔴 A bouncing ball flattened you!'); return; }
    if (cur.cubes.every((v) => v === 1)) {
      cur.score += 1000;
      const next = fresh(cur.level + 1, cur.score, cur.lives);
      next.msg = `🎉 Pyramid complete! +1000. Level ${next.level} — faster Coily${next.level >= 3 ? ', cubes flip back' : ''}!`;
      sRef.current = next; sfx.win();
    }
    sync();
  };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      const map: Record<string, [number, number]> = {
        ArrowUp: [-1, 0], ArrowLeft: [-1, -1], ArrowDown: [1, 0], ArrowRight: [1, 1],
        w: [-1, 0], a: [-1, -1], s: [1, 0], d: [1, 1],
      };
      const m = map[e.key] || map[e.key.toLowerCase()];
      if (m) { e.preventDefault(); if (!e.repeat) hop(m[0], m[1]); }
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    if (!cur.coily && cur.t > 3.5) { cur.coily = { r: 0, c: 0, t: 0 }; cur.msg = '🐍 Coily has hatched — keep hopping!'; }
    if (cur.coily) {
      cur.coily.t += dt;
      const stepEvery = Math.max(0.42, 0.85 - cur.level * 0.07);
      if (cur.coily.t >= stepEvery) {
        cur.coily.t = 0;
        const co = cur.coily;
        // Greedy chase: prefer the hop that closes distance.
        const options: [number, number][] = [[1, 0], [1, 1], [-1, 0], [-1, -1]];
        const valid = options.map(([dr, dc]) => [co.r + dr, co.c + dc] as [number, number])
          .filter(([r, c]) => r >= 0 && r < ROWS && c >= 0 && c <= r);
        valid.sort((a, b) => (Math.abs(a[0] - cur.r) + Math.abs(a[1] - cur.c)) - (Math.abs(b[0] - cur.r) + Math.abs(b[1] - cur.c)));
        if (valid.length && Math.random() < 0.82) [co.r, co.c] = valid[0];
        else if (valid.length) [co.r, co.c] = valid[Math.floor(Math.random() * valid.length)];
        if (co.r === cur.r && co.c === cur.c) { die(cur, '🐍 Coily got you!'); return; }
      }
    }
    if (Math.random() < dt * 0.16 && cur.balls.length < 2) cur.balls.push({ r: 0, c: 0, t: 0 });
    for (const b of cur.balls) {
      b.t += dt;
      if (b.t >= 0.55) {
        b.t = 0; b.r++; if (Math.random() < 0.5) b.c++;
        if (b.r === cur.r && b.c === cur.c) { die(cur, '🔴 A bouncing ball flattened you!'); return; }
      }
    }
    cur.balls = cur.balls.filter((b) => b.r < ROWS);
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(1, '#312e81');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff88';
    for (let i = 0; i < 50; i++) g.fillRect((i * 137) % W, (i * 89) % 220, 2, 2);
    const target = cur.level % 2 ? '#f59e0b' : '#14b8a6';
    for (let r = 0; r < ROWS; r++) for (let c = 0; c <= r; c++) {
      const { x, y } = pos(r, c);
      const done = cur.cubes[idx(r, c)] === 1;
      // cube: top diamond + two sides
      g.fillStyle = done ? target : '#6366f1';
      g.beginPath(); g.moveTo(x, y - 26); g.lineTo(x + 39, y - 6); g.lineTo(x, y + 14); g.lineTo(x - 39, y - 6); g.closePath(); g.fill();
      g.fillStyle = done ? '#92400e' : '#3730a3';
      if (cur.level % 2 === 0 && done) g.fillStyle = '#115e59';
      g.beginPath(); g.moveTo(x - 39, y - 6); g.lineTo(x, y + 14); g.lineTo(x, y + 46); g.lineTo(x - 39, y + 26); g.closePath(); g.fill();
      g.fillStyle = done ? '#b45309' : '#4338ca';
      if (cur.level % 2 === 0 && done) g.fillStyle = '#0f766e';
      g.beginPath(); g.moveTo(x + 39, y - 6); g.lineTo(x, y + 14); g.lineTo(x, y + 46); g.lineTo(x + 39, y + 26); g.closePath(); g.fill();
    }
    // discs
    g.font = '30px serif'; g.textAlign = 'center';
    for (const r of [3, 4, 5]) {
      const l = pos(r, 0), rr = pos(r, r);
      g.fillText('🛸', l.x - 78, l.y + 6);
      g.fillText('🛸', rr.x + 78, rr.y + 6);
    }
    for (const b of cur.balls) { const p = pos(b.r, b.c); g.fillText('🔴', p.x, p.y - 8); }
    if (cur.coily) { const p = pos(cur.coily.r, cur.coily.c); g.font = '38px serif'; g.fillText('🐍', p.x, p.y - 6); }
    const p = pos(cur.r, cur.c);
    g.font = '42px serif'; g.fillText('🧡', p.x, p.y - 12);
    g.font = '20px serif'; g.fillText('👀', p.x, p.y - 30);
    g.textAlign = 'left';
  };
  useEffect(draw);

  return (
    <div data-testid="qbert-board" data-phase={s.phase} data-score={s.score} data-colored={colored} data-hops={s.hops} data-lives={s.lives} data-level={s.level}>
      <Hud items={[['Score', s.score], ['Best', best], ['Cubes', `${colored}/28`], ['Level', s.level], ['Lives', '🧡'.repeat(Math.max(0, s.lives)) || '—']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" />
      <div className="mt-3 grid grid-cols-4 gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => hop(-1, -1)}>↖ Hop</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hop(-1, 0)}>↗ Hop</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hop(1, 0)}>↙ Hop</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hop(1, 1)}>↘ Hop</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD hop diagonally · hop off the side rows onto a 🛸 disc to escape Coily.</p>
    </div>
  );
}
