import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Adventure Island-style platformer: run and jump across three island
// stages, throw stone axes at snails, bats and spiders, dodge rolling
// boulders, and keep eating fruit — your vitality drains constantly and
// an empty meter costs a life. Reach the goal flag to clear each stage.
const W = 720, H = 500, GROUND = 442;
interface Plat { x: number; y: number; w: number; move?: number; baseX?: number }
interface Foe { x: number; y: number; kind: 'snail' | 'bat' | 'spider' | 'boulder'; dir: number; t: number; dead: boolean }
interface Fruit { x: number; y: number; kind: string; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'win'; x: number; y: number; vy: number; dir: number; grounded: boolean;
  cam: number; plats: Plat[]; foes: Foe[]; fruits: Fruit[]; axes: { x: number; y: number; vx: number; vy: number }[];
  score: number; lives: number; stage: number; vitality: number; kills: number; invuln: number; axeCd: number; msg: string; goalX: number;
}
function makeStage(stage: number): Pick<S, 'plats' | 'foes' | 'fruits' | 'goalX'> {
  const length = 2600 + stage * 500;
  const plats: Plat[] = [];
  const foes: Foe[] = [];
  const fruits: Fruit[] = [];
  const fruitKinds = ['🍎', '🍌', '🍓', '🥛', '🍍'];
  for (let x = 520; x < length - 300; x += 340 + Math.random() * 160) {
    const y = GROUND - 90 - Math.random() * 110;
    plats.push({ x, y, w: 120 + Math.random() * 70, ...(Math.random() < 0.3 ? { move: 60 + Math.random() * 50, baseX: x } : {}) });
    fruits.push({ x: x + 40, y: y - 26, kind: fruitKinds[Math.floor(Math.random() * fruitKinds.length)], taken: false });
  }
  for (let x = 700; x < length - 200; x += 420 + Math.random() * 220) {
    const kind = (['snail', 'bat', 'spider', 'boulder'] as const)[Math.floor(Math.random() * 4)];
    foes.push({ x, y: kind === 'bat' ? GROUND - 150 : kind === 'spider' ? GROUND - 190 : GROUND, kind, dir: -1, t: Math.random() * 6, dead: false });
    fruits.push({ x: x + 150, y: GROUND - 30, kind: fruitKinds[Math.floor(Math.random() * fruitKinds.length)], taken: false });
  }
  return { plats, foes, fruits, goalX: length };
}
const fresh = (): S => ({
  phase: 'play', x: 80, y: GROUND, vy: 0, dir: 1, grounded: true, cam: 0,
  ...makeStage(1), axes: [], score: 0, lives: 3, stage: 1, vitality: 100, kills: 0, invuln: 0, axeCd: 0,
  msg: '🏝️ Adventure Island — run ▶, jump ▲, throw axes with Space. Eat fruit before vitality runs out!',
});

export default function AdventureIsland() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('adventure-island');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat && (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w')) jumpQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over';
      cur.msg = `💀 ${why} Game over — score ${cur.score}, stage ${cur.stage}, ${cur.kills} foes axed.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💀 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — back to the stage start!`;
      const stage = makeStage(cur.stage);
      cur.plats = stage.plats; cur.foes = stage.foes; cur.fruits = stage.fruits; cur.goalX = stage.goalX;
      cur.x = 80; cur.y = GROUND; cur.vy = 0; cur.cam = 0; cur.vitality = 100; cur.invuln = 2; cur.axes = [];
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.axeCd -= dt;
    cur.vitality -= dt * (3.1 + cur.stage * 0.35);
    if (cur.vitality <= 0) { hurt(cur, 'Vitality empty — you fainted from hunger!'); return; }
    const sp = 300;
    if (keys.current.has('arrowleft') || keys.current.has('a')) { cur.x -= sp * dt; cur.dir = -1; }
    if (keys.current.has('arrowright') || keys.current.has('d')) { cur.x += sp * dt; cur.dir = 1; }
    cur.x = Math.max(30, cur.x);
    if (jumpQ.current) {
      jumpQ.current = false;
      if (cur.grounded) { cur.vy = -640; cur.grounded = false; sfx.click(); }
    }
    const prevY = cur.y;
    if (!cur.grounded) {
      cur.vy += 1650 * dt;
      cur.y += cur.vy * dt;
      if (cur.vy > 0) {
        for (const p of cur.plats) {
          if (cur.x > p.x - 8 && cur.x < p.x + p.w + 8 && prevY <= p.y + 4 && cur.y >= p.y) {
            cur.y = p.y; cur.vy = 0; cur.grounded = true; break;
          }
        }
        if (!cur.grounded && cur.y >= GROUND) { cur.y = GROUND; cur.vy = 0; cur.grounded = true; }
      }
    } else if (cur.y < GROUND) {
      // standing on a platform — fall if walked off
      const on = cur.plats.some((p) => Math.abs(p.y - cur.y) < 2 && cur.x > p.x - 8 && cur.x < p.x + p.w + 8);
      if (!on) { cur.grounded = false; cur.vy = 40; }
    }
    for (const p of cur.plats) if (p.move && p.baseX !== undefined) p.x = p.baseX + Math.sin(performance.now() / 1400 + p.baseX) * p.move;
    // throw axes (arc)
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.axeCd <= 0) {
      cur.axeCd = 0.34;
      cur.axes.push({ x: cur.x + cur.dir * 18, y: cur.y - 34, vx: cur.dir * 430, vy: -190 });
      sfx.click();
    }
    for (const a of cur.axes) { a.x += a.vx * dt; a.y += a.vy * dt; a.vy += 900 * dt; }
    cur.axes = cur.axes.filter((a) => a.y < GROUND + 10 && Math.abs(a.x - cur.x) < 620);
    // foes
    for (const f of cur.foes) {
      if (f.dead) continue;
      f.t += dt;
      if (f.kind === 'snail') { f.x += f.dir * (34 + cur.stage * 7) * dt; if (Math.sin(f.t * 0.7) > 0.995) f.dir *= -1; }
      else if (f.kind === 'boulder') { if (cur.x > f.x - 520) f.x -= (175 + cur.stage * 22) * dt; }
      else if (f.kind === 'bat') { f.x += Math.sin(f.t * 2.2) * 70 * dt - 26 * dt; f.y = GROUND - 150 + Math.sin(f.t * 4) * 26; }
      else { f.y = GROUND - 190 + (Math.sin(f.t * 1.6) * 0.5 + 0.5) * 130; }
      for (const a of cur.axes) {
        if (Math.abs(a.x - f.x) < 30 && Math.abs(a.y - (f.y - 18)) < 34 && f.kind !== 'boulder') {
          f.dead = true; a.y = GROUND + 99;
          cur.kills++; cur.score += 150;
          sfx.eat();
          break;
        }
      }
      if (cur.invuln <= 0 && Math.abs(f.x - cur.x) < 30 && Math.abs((f.y - 16) - (cur.y - 20)) < 40) {
        if (cur.vy > 120 && cur.y < f.y - 26 && f.kind !== 'boulder') {
          f.dead = true; cur.vy = -430; cur.kills++; cur.score += 200; sfx.eat();
        } else { hurt(cur, f.kind === 'boulder' ? 'Flattened by a boulder!' : 'A wild foe got you!'); return; }
      }
    }
    cur.axes = cur.axes.filter((a) => a.y < GROUND + 10);
    // fruit
    for (const fr of cur.fruits) {
      if (!fr.taken && Math.abs(fr.x - cur.x) < 32 && Math.abs(fr.y - (cur.y - 22)) < 42) {
        fr.taken = true;
        cur.vitality = Math.min(100, cur.vitality + (fr.kind === '🥛' ? 42 : 26));
        cur.score += 50;
        sfx.score();
      }
    }
    cur.cam = Math.max(0, Math.min(cur.goalX + 200 - W, cur.x - W * 0.38));
    // goal
    if (cur.x >= cur.goalX) {
      cur.score += 500 + Math.round(cur.vitality) * 3;
      if (cur.stage >= 3) {
        cur.phase = 'win';
        cur.msg = `🏆 Island rescued! Final score ${cur.score} — ${cur.kills} foes axed.`;
        submit(cur.score); sfx.win();
      } else {
        cur.stage++;
        const stage = makeStage(cur.stage);
        cur.plats = stage.plats; cur.foes = stage.foes; cur.fruits = stage.fruits; cur.goalX = stage.goalX;
        cur.x = 80; cur.y = GROUND; cur.vy = 0; cur.cam = 0; cur.vitality = 100; cur.invuln = 1.5; cur.axes = [];
        cur.msg = `🎉 Stage clear! Stage ${cur.stage} — longer island, hungrier hero.`;
        sfx.win();
      }
      sync(); draw(); return;
    }
    draw();
    sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7dd3fc'); grad.addColorStop(0.7, '#bae6fd'); grad.addColorStop(1, '#fef9c3');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '44px serif'; ctx.textAlign = 'center';
    ctx.fillText('☀️', W - 70, 60);
    // palm silhouettes (parallax)
    ctx.font = '64px serif';
    for (let i = 0; i < 6; i++) {
      const px = ((i * 280 - cur.cam * 0.4) % (W + 200) + W + 200) % (W + 200) - 100;
      ctx.fillText('🌴', px, GROUND + 6);
    }
    // ground
    ctx.fillStyle = '#f59e0b'; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(0, GROUND, W, 10);
    // platforms
    ctx.fillStyle = '#92400e';
    for (const p of cur.plats) {
      const sx = p.x - cur.cam;
      if (sx > -160 && sx < W + 40) { ctx.fillRect(sx, p.y, p.w, 12); ctx.fillStyle = '#22c55e'; ctx.fillRect(sx, p.y, p.w, 5); ctx.fillStyle = '#92400e'; }
    }
    // goal flag
    const gx = cur.goalX - cur.cam;
    if (gx > -60 && gx < W + 60) {
      ctx.fillStyle = '#78350f'; ctx.fillRect(gx, GROUND - 110, 6, 110);
      ctx.font = '40px serif'; ctx.fillText('🏁', gx + 24, GROUND - 82);
    }
    // fruit + foes
    ctx.font = '28px serif';
    for (const fr of cur.fruits) if (!fr.taken) { const sx = fr.x - cur.cam; if (sx > -40 && sx < W + 40) ctx.fillText(fr.kind, sx, fr.y + 10); }
    ctx.font = '36px serif';
    for (const f of cur.foes) {
      if (f.dead) continue;
      const sx = f.x - cur.cam;
      if (sx < -50 || sx > W + 50) continue;
      ctx.fillText(f.kind === 'snail' ? '🐌' : f.kind === 'bat' ? '🦇' : f.kind === 'spider' ? '🕷️' : '🪨', sx, f.y - 2);
      if (f.kind === 'spider') { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, f.y - 30); ctx.stroke(); }
    }
    // axes
    ctx.font = '24px serif';
    for (const a of cur.axes) ctx.fillText('🪓', a.x - cur.cam, a.y);
    // hero
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '42px serif';
      ctx.save();
      ctx.translate(cur.x - cur.cam, cur.y - 10);
      if (cur.dir < 0) ctx.scale(-1, 1);
      ctx.fillText('🧢', 0, 14);
      ctx.restore();
    }
    // vitality bar + progress
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(12, 12, 220, 16);
    ctx.fillStyle = cur.vitality > 35 ? '#22c55e' : '#ef4444';
    ctx.fillRect(14, 14, 216 * Math.max(0, cur.vitality) / 100, 12);
    ctx.fillStyle = '#1c1917'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Vitality ${Math.max(0, Math.round(cur.vitality))}`, 16, 44);
    ctx.fillText(`Stage ${cur.stage}/3 · ${Math.min(100, Math.round(cur.x / cur.goalX * 100))}% to goal`, 250, 26);
  };
  useEffect(() => { draw(); });
  const progress = Math.min(100, Math.round(s.x / s.goalX * 100));
  return (
    <div data-testid="adventure-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-progress={progress} data-vitality={Math.round(s.vitality)}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', `${s.stage}/3`], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Vitality', Math.max(0, Math.round(s.vitality))]]}>
        {s.phase === 'ready' || s.phase === 'over' || s.phase === 'win'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Adventure Island playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-5" aria-label="Left"
          onPointerDown={() => keys.current.add('arrowleft')} onPointerUp={() => keys.current.delete('arrowleft')} onPointerLeave={() => keys.current.delete('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-5" aria-label="Jump" onPointerDown={() => { jumpQ.current = true; }}>▲ Jump</button>
        <button type="button" className="btn-primary !px-5" aria-label="Throw axe"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>🪓 Axe</button>
        <button type="button" className="btn-secondary !px-5" aria-label="Right"
          onPointerDown={() => keys.current.add('arrowright')} onPointerUp={() => keys.current.delete('arrowright')} onPointerLeave={() => keys.current.delete('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump (stomp foes!) · Space throw axe · fruit +26 vitality, milk +42 · boulders cannot be axed — jump them!</p>
    </div>
  );
}
