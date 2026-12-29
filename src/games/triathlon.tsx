import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Triathlon: swim, bike, run — three legs against three CPU rivals.
// Alternate ◀ ▶ in a steady rhythm to move; frantic mashing wastes
// stamina. Press Space in the green at each transition (wetsuit off,
// helmet on, shoes swapped) for a fast changeover. Finish top two to
// advance to a longer, faster race.
const W = 720, H = 460;
const LEGS = [
  { name: '🏊 Swim', emoji: '🏊', dist: 750, base: 30 },
  { name: '🚴 Bike', emoji: '🚴', dist: 4000, base: 150 },
  { name: '🏃 Run', emoji: '🏃', dist: 2000, base: 78 },
];
interface Racer { dist: number; leg: number; speed: number; name: string; emoji: string; done: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'transition' | 'over';
  race: number; leg: number; dist: number; speed: number; stamina: number;
  lastSide: number; lastTap: number; tapRate: number; time: number;
  rivals: Racer[]; transT: number; transNeedle: number; transDir: number;
  score: number; place: number; msg: string;
}
const fresh = (race = 1, score = 0): S => ({
  phase: 'play', race, leg: 0, dist: 0, speed: 0, stamina: 100,
  lastSide: 0, lastTap: 0, tapRate: 0, time: 0,
  rivals: ['Ana', 'Ben', 'Cleo'].map((name, i) => ({
    dist: 0, leg: 0, speed: 0, name, emoji: ['🦸‍♀️', '🦸‍♂️', '🦹‍♀️'][i], done: 0,
  })),
  transT: 0, transNeedle: 0, transDir: 1, score, place: 0,
  msg: `🏊 Race ${race} — SWIM! Alternate ◀ ▶ in a steady rhythm (not frantic!).`,
});
const legDist = (race: number, leg: number) => LEGS[leg].dist * (1 + (race - 1) * 0.22);

export default function Triathlon() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('triathlon');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(1, 0); sync(); };

  const tap = (side: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    const now = performance.now();
    const gap = now - cur.lastTap;
    if (side !== cur.lastSide && gap > 90) {
      cur.lastSide = side;
      cur.lastTap = now;
      // sweet-spot rhythm ~ every 220-420ms
      const quality = gap < 150 ? 0.35 : gap < 480 ? 1 : 0.6;
      cur.tapRate = Math.min(1, cur.tapRate + 0.34 * quality);
      if (gap < 150) cur.stamina = Math.max(0, cur.stamina - 1.6);
      sfx.click();
    } else if (side === cur.lastSide) {
      cur.stamina = Math.max(0, cur.stamina - 0.7);
    }
    sync();
  };
  const transitionPress = () => {
    const cur = sRef.current;
    if (cur.phase !== 'transition') return;
    const err = Math.abs(cur.transNeedle - 0.5);
    const bonus = err < 0.07 ? 3 : err < 0.16 ? 1.5 : 0;
    cur.time = Math.max(0, cur.time - bonus);
    cur.stamina = Math.min(100, cur.stamina + 22);
    cur.leg++;
    cur.dist = 0; cur.speed = 0; cur.tapRate = 0; cur.phase = 'play';
    cur.msg = `${LEGS[cur.leg].name}! ${bonus >= 3 ? '⚡ Lightning changeover −3s!' : bonus > 0 ? 'Smooth changeover −1.5s.' : 'Fumbled changeover…'} Alternate ◀ ▶!`;
    sfx.score();
    sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      if (e.key === 'ArrowLeft' || e.key === 'a') tap(-1);
      else if (e.key === 'ArrowRight' || e.key === 'd') tap(1);
      else if (e.key === ' ') transitionPress();
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []); // eslint-disable-line
  useRaf(s.phase === 'play' || s.phase === 'transition', (dt) => {
    const cur = sRef.current;
    cur.time += dt;
    if (cur.phase === 'transition') {
      cur.transNeedle += cur.transDir * dt * 1.5;
      if (cur.transNeedle > 1) { cur.transNeedle = 1; cur.transDir = -1; }
      if (cur.transNeedle < 0) { cur.transNeedle = 0; cur.transDir = 1; }
      cur.transT += dt;
      if (cur.transT > 6) { cur.transNeedle = 0.95; transitionPress(); return; }
      draw(); sync();
      return;
    }
    cur.tapRate = Math.max(0, cur.tapRate - dt * 0.55);
    const stamFactor = cur.stamina > 25 ? 1 : 0.45 + cur.stamina / 50;
    const target = LEGS[cur.leg].base * cur.tapRate * stamFactor;
    cur.speed += (target - cur.speed) * Math.min(1, dt * 2.2);
    cur.dist += cur.speed * dt;
    cur.stamina = Math.max(0, Math.min(100,
      cur.stamina + (cur.tapRate > 0.75 ? -dt * 3.2 : dt * 2.4)));
    // rivals: steady pace with leg strengths, slow transitions
    for (const r of cur.rivals) {
      if (r.done) continue;
      const strength = [0.92, 1.0, 0.97][cur.rivals.indexOf(r)] * (1 + (cur.race - 1) * 0.045);
      const legBonus = [1.02, 0.96, 1.05][r.leg];
      r.speed = LEGS[r.leg].base * 0.86 * strength * legBonus * (1 + Math.sin(cur.time / 7 + r.name.length) * 0.05);
      r.dist += r.speed * dt;
      if (r.dist >= legDist(cur.race, r.leg)) {
        if (r.leg >= 2) { r.done = cur.time; }
        else { r.leg++; r.dist = -LEGS[r.leg].base * 2.2; } // transition delay
      }
    }
    if (cur.dist >= legDist(cur.race, cur.leg)) {
      if (cur.leg >= 2) {
        const finishedBefore = cur.rivals.filter((r) => r.done && r.done < cur.time).length;
        cur.place = finishedBefore + 1;
        const pts = [3000, 2000, 1000, 400][cur.place - 1] + Math.max(0, Math.round(1200 - cur.time * 4));
        cur.score += pts;
        if (cur.place <= 2) {
          const next = fresh(cur.race + 1, cur.score);
          next.msg = `🏁 ${cur.place === 1 ? '🥇 WINNER!' : '🥈 Second!'} +${pts}. Race ${cur.race + 1} is longer and faster — SWIM!`;
          sRef.current = next;
          sfx.win();
        } else {
          cur.phase = 'over';
          cur.msg = `🏁 Finished ${cur.place}${cur.place === 3 ? 'rd' : 'th'} — top two advance. Final score ${cur.score}.`;
          submit(cur.score); sfx.over();
        }
        sync();
        return;
      }
      cur.phase = 'transition';
      cur.transT = 0; cur.transNeedle = 0; cur.transDir = 1;
      cur.msg = cur.leg === 0
        ? '🏊➡️🚴 Transition! Press Space when the needle is in the green — wetsuit off, helmet on!'
        : '🚴➡️🏃 Transition! Press Space in the green — rack the bike, swap shoes!';
      sfx.score();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const leg = cur.leg;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    if (leg === 0) { sky.addColorStop(0, '#0ea5e9'); sky.addColorStop(1, '#0369a1'); }
    else if (leg === 1) { sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(1, '#e0f2fe'); }
    else { sky.addColorStop(0, '#fda4af'); sky.addColorStop(1, '#fff7ed'); }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '36px serif'; ctx.textAlign = 'center';
    ctx.fillText(leg === 0 ? '🌊' : '☀️', W - 66, 54);
    const lanes = [150, 235, 320, 405];
    const racers = [
      { name: 'You', emoji: LEGS[leg].emoji, frac: cur.dist / legDist(cur.race, leg), leg },
      ...cur.rivals.map((r) => ({
        name: r.name, emoji: LEGS[Math.min(2, r.leg)].emoji,
        frac: r.done ? 1 : r.leg > leg ? 1 : r.leg < leg ? 0 : Math.max(0, r.dist / legDist(cur.race, leg)),
        leg: r.leg,
      })),
    ];
    racers.forEach((r, i) => {
      const y = lanes[i];
      ctx.fillStyle = leg === 0 ? 'rgba(255,255,255,.22)' : i === 0 ? 'rgba(124,58,237,.18)' : 'rgba(0,0,0,.08)';
      ctx.fillRect(30, y - 34, W - 60, 62);
      ctx.strokeStyle = leg === 0 ? 'rgba(255,255,255,.5)' : 'rgba(0,0,0,.2)';
      ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.moveTo(30, y + 28); ctx.lineTo(W - 30, y + 28); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'left';
      ctx.fillStyle = leg === 0 ? '#fff' : '#334155';
      ctx.fillText(`${r.name} ${LEGS[Math.min(2, r.leg)].name.split(' ')[1]}`, 36, y - 20);
      const x = 70 + Math.min(1, Math.max(0, r.frac)) * (W - 170);
      ctx.font = '42px serif'; ctx.textAlign = 'center';
      ctx.fillText(r.emoji, x, y + 16);
      ctx.font = '24px serif';
      ctx.fillText('🏁', W - 52, y + 12);
    });
    // stamina + rhythm
    ctx.textAlign = 'left'; ctx.font = 'bold 14px system-ui';
    ctx.fillStyle = leg === 0 ? '#fff' : '#334155';
    ctx.fillText(`Race ${cur.race} · ${LEGS[leg].name} · ⏱ ${cur.time.toFixed(1)}s`, 14, 24);
    ctx.fillText('Stamina', 14, 48);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(92, 38, 170, 12);
    ctx.fillStyle = cur.stamina > 25 ? '#22c55e' : '#ef4444';
    ctx.fillRect(92, 38, 170 * cur.stamina / 100, 12);
    ctx.fillStyle = leg === 0 ? '#fff' : '#334155';
    ctx.fillText('Rhythm', 290, 48);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(352, 38, 130, 12);
    ctx.fillStyle = '#f59e0b'; ctx.fillRect(352, 38, 130 * cur.tapRate, 12);
    if (cur.phase === 'transition') {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(110, 168, W - 220, 110);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('TRANSITION — Space in the green!', W / 2, 204);
      ctx.fillStyle = '#475569'; ctx.fillRect(170, 226, W - 340, 22);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(170 + (W - 340) * 0.43, 226, (W - 340) * 0.14, 22);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(170 + (W - 340) * cur.transNeedle - 3, 218, 6, 38);
    }
  };
  useEffect(() => { draw(); });
  const pct = Math.min(100, Math.round((s.dist / legDist(s.race, s.leg)) * 100));
  return (
    <div data-testid="triathlon-board" data-phase={s.phase} data-progress={pct} data-leg={s.leg}
      data-race={s.race} data-score={s.score} data-place={s.place} data-stamina={Math.round(s.stamina)}>
      <Hud items={[['Score', s.score], ['Best', best], ['Race', s.race], ['Leg', LEGS[s.leg].name], ['⏱', `${s.time.toFixed(1)}s`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Triathlon playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-3 text-lg" aria-label="Left stroke" onPointerDown={() => tap(-1)}>◀</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Transition" onPointerDown={transitionPress}>⚡ Transition</button>
        <button type="button" className="btn-secondary !px-6 !py-3 text-lg" aria-label="Right stroke" onPointerDown={() => tap(1)}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Alternate ◀ ▶ steady (mashing drains stamina) · Space in the green at transitions · finish top two to advance.</p>
    </div>
  );
}
