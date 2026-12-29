import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Root Beer Tapper: four bar counters, thirsty patrons marching in.
// Slide foamy mugs down the bar to serve them, then catch the empty
// mugs sliding back — miss one and it shatters. Don't let a patron
// reach the taps!
const W = 720, H = 440, LANES = 4, LANE_Y = (i: number) => 92 + i * 88;
interface Mug { lane: number; x: number; vx: number; full: boolean }
interface Patron { lane: number; x: number; speed: number; thirst: number; drinking: number; emoji: string }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; lane: number; keys: Set<string>;
  mugs: Mug[]; patrons: Patron[]; score: number; served: number; lives: number;
  level: number; quota: number; spawnCd: number; serveCd: number; msg: string; tip: { lane: number; x: number } | null;
}
const FACES = ['🧔', '👵', '🤠', '👩', '🧑', '👴', '🕵️', '👱‍♀️'];
const fresh = (): S => ({
  phase: 'play', lane: 1, keys: new Set(), mugs: [], patrons: [],
  score: 0, served: 0, lives: 3, level: 1, quota: 10, spawnCd: 0.4, serveCd: 0, tip: null,
  msg: 'Level 1 — serve 10 patrons! ▲▼ change counter, Space slides a mug.',
});
export default function RootBeerTapper() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('root-beer-tapper');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const move = (d: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    cur.lane = Math.max(0, Math.min(LANES - 1, cur.lane + d));
    sfx.click(); sync();
  };
  const serve = () => {
    const cur = sRef.current;
    if (cur.phase === 'ready') { start(); return; }
    if (cur.phase !== 'play' || cur.serveCd > 0) return;
    if (cur.mugs.filter((m) => m.full).length >= 5) return;
    cur.serveCd = 0.32;
    cur.mugs.push({ lane: cur.lane, x: 118, vx: 430, full: true });
    sfx.click(); sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      if (e.key === 'ArrowUp' || e.key === 'w') move(-1);
      else if (e.key === 'ArrowDown' || e.key === 's') move(1);
      else if (e.key === ' ') serve();
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []); // eslint-disable-line

  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    cur.mugs = []; cur.patrons = cur.patrons.map((p) => ({ ...p, x: Math.max(p.x, 430) }));
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `🍺 Bar closed! ${why} Final score ${cur.score}, served ${cur.served}.`;
    } else cur.msg = `${why} ${cur.lives} lives left — keep serving!`;
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.serveCd -= dt; cur.spawnCd -= dt;
    if (cur.spawnCd <= 0 && cur.patrons.length < 3 + cur.level) {
      cur.spawnCd = Math.max(0.9, 2.3 - cur.level * 0.22);
      cur.patrons.push({
        lane: Math.floor(Math.random() * LANES), x: W - 26,
        speed: 21 + Math.random() * 14 + cur.level * 5,
        thirst: Math.random() < 0.3 ? 2 : 1, drinking: 0,
        emoji: FACES[Math.floor(Math.random() * FACES.length)],
      });
    }
    for (const p of cur.patrons) {
      if (p.drinking > 0) {
        p.drinking -= dt;
        if (p.drinking <= 0) {
          cur.mugs.push({ lane: p.lane, x: p.x - 26, vx: -295, full: false });
          if (p.thirst <= 0) { p.x = W + 999; cur.score += 100; }
        }
      } else p.x -= p.speed * dt;
      if (p.x < 128 && p.x > -100) { loseLife(cur, '😡 A patron reached the taps!'); break; }
    }
    cur.patrons = cur.patrons.filter((p) => p.x < W + 100);
    const deadMugs = new Set<Mug>();
    for (const m of cur.mugs) {
      m.x += m.vx * dt;
      if (m.full) {
        const p = cur.patrons.filter((x) => x.lane === m.lane && x.drinking <= 0 && Math.abs(x.x - m.x) < 34)
          .sort((a, b) => a.x - b.x)[0];
        if (p) {
          deadMugs.add(m); p.drinking = 1.1; p.thirst--; p.x = Math.min(W - 40, p.x + 120);
          cur.served++; cur.score += 50; sfx.eat();
          if (Math.random() < 0.18 && !cur.tip) cur.tip = { lane: p.lane, x: p.x };
          if (cur.served >= cur.quota) {
            cur.level++; cur.served = 0; cur.quota = 8 + cur.level * 2;
            cur.patrons = []; cur.mugs = [];
            cur.msg = `🎉 Level ${cur.level}! Patrons are thirstier and faster — serve ${cur.quota}!`;
            sfx.win();
          }
        } else if (m.x > W - 18) { deadMugs.add(m); loseLife(cur, '💥 A full mug flew off the bar!'); break; }
      } else {
        if (m.x <= 122) {
          deadMugs.add(m);
          if (cur.lane === m.lane) { cur.score += 25; sfx.click(); }
          else { loseLife(cur, '💥 An empty mug shattered on the floor!'); break; }
        }
      }
    }
    cur.mugs = cur.mugs.filter((m) => !deadMugs.has(m));
    if (cur.tip && cur.lane === cur.tip.lane && Math.random() < dt * 0.25) {
      cur.score += 150; cur.msg = '💰 Tip collected! +150'; cur.tip = null; sfx.score();
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    ctx.fillStyle = '#2a1608'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#3d2110'; ctx.fillRect(0, 0, W, 46);
    ctx.textAlign = 'left'; ctx.font = 'bold 16px system-ui'; ctx.fillStyle = '#fcd9a0';
    ctx.fillText(`🍺 ROOT BEER BAR · Level ${cur.level} · Served ${cur.served}/${cur.quota}`, 16, 29);
    for (let i = 0; i < LANES; i++) {
      const y = LANE_Y(i);
      ctx.fillStyle = i === cur.lane ? '#8a5a2b' : '#6b4423';
      ctx.fillRect(96, y, W - 96, 20);
      ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(96, y, W - 96, 5);
      ctx.fillStyle = '#4a2c14'; ctx.fillRect(96, y + 20, W - 96, 34);
      // tap
      ctx.font = '30px serif'; ctx.textAlign = 'center';
      ctx.fillText('🚰', 66, y + 16);
      if (i === cur.lane) { ctx.font = '46px serif'; ctx.fillText('🧑‍🍳', 52, y + 30); }
      if (cur.tip && cur.tip.lane === i) { ctx.font = '26px serif'; ctx.fillText('💰', cur.tip.x, y - 8); }
    }
    ctx.textAlign = 'center';
    for (const p of cur.patrons) {
      ctx.font = '42px serif';
      ctx.fillText(p.emoji, p.x, LANE_Y(p.lane) - 4);
      if (p.drinking > 0) { ctx.font = '22px serif'; ctx.fillText('🍺', p.x - 24, LANE_Y(p.lane) - 22); }
      if (p.thirst > 1) { ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#fcd9a0'; ctx.fillText('×2 thirsty', p.x, LANE_Y(p.lane) - 44); }
    }
    for (const m of cur.mugs) {
      ctx.font = '30px serif';
      ctx.fillText(m.full ? '🍺' : '🥛', m.x, LANE_Y(m.lane) + 2);
    }
  };
  useEffect(() => { draw(); });
  return (
    <div data-testid="root-beer-tapper-board" data-phase={s.phase} data-score={s.score} data-served={s.served} data-level={s.level} data-lives={s.lives} data-lane={s.lane} data-patrons={s.patrons.filter((x) => x.drinking <= 0).map((x) => x.lane).join(',')} data-empties={s.mugs.filter((m) => !m.full).map((m) => m.lane).join(',')}>
      <Hud items={[['Score', s.score], ['Best', best], ['Level', s.level], ['Lives', '🍺'.repeat(Math.max(0, s.lives)) || '0']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Root beer bar"
        onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); const y = (e.clientY - r.top) / r.height * H; sRef.current.lane = Math.max(0, Math.min(3, Math.floor((y - 60) / 88))); sync(); }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-7 !py-3" aria-label="Counter up" onClick={() => move(-1)}>▲</button>
        <button type="button" className="btn-primary !px-7 !py-3" aria-label="Serve mug" onPointerDown={serve}>🍺 Serve</button>
        <button type="button" className="btn-secondary !px-7 !py-3" aria-label="Counter down" onClick={() => move(1)}>▼</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">▲▼ switch counter · Space slides a mug · catch every empty mug on its counter!</p>
    </div>
  );
}
