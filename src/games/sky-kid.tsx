import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Sky Kid: a Kid Icarus-style vertical climb. Leap up the tower
// platforms, shoot snakes and bats with arrows (X), collect hearts,
// and reach the door at the top of each stage. Falling below the
// camera or losing all health costs a life.
const W = 720, H = 460;
interface Plat { x: number; y: number; w: number; move: number; phase: number }
interface Foe { x: number; y: number; vx: number; hp: number; kind: string; t: number; baseX: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; stage: number; score: number; lives: number; hp: number;
  x: number; y: number; vy: number; dir: number; grounded: boolean; camY: number; goalY: number;
  plats: Plat[]; foes: Foe[]; arrows: { x: number; y: number; vx: number }[];
  hearts: { x: number; y: number; taken: boolean }[]; kills: number; invuln: number; msg: string;
}
function fresh(stage = 1, score = 0, lives = 3): S {
  let seed = stage * 104729 + 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const rows = 26 + stage * 4;
  const plats: Plat[] = [{ x: W / 2 - 130, y: 0, w: 260, move: 0, phase: 0 }];
  const foes: Foe[] = []; const hearts: S['hearts'] = [];
  for (let i = 1; i <= rows; i++) {
    const w = Math.max(118, 192 - stage * 8 - rnd() * 36);
    const x = 30 + rnd() * (W - 60 - w);
    const y = -i * 70;
    plats.push({ x, y, w, move: stage >= 2 && i % 5 === 0 ? 46 : 0, phase: rnd() * 6 });
    if (i % 3 === 0) foes.push({ x: x + w / 2, y: y - 18, vx: (rnd() < 0.5 ? -1 : 1) * (34 + stage * 6), hp: 2, kind: 'snake', t: rnd() * 6, baseX: x + w / 2 });
    if (i % 4 === 2) foes.push({ x: 80 + rnd() * (W - 160), y: y - 52, vx: 0, hp: 1, kind: 'bat', t: rnd() * 6, baseX: 0 });
    if (i % 5 === 1) hearts.push({ x: x + w / 2, y: y - 34, taken: false });
  }
  const goalY = -(rows + 1) * 70;
  plats.push({ x: W / 2 - 120, y: goalY, w: 240, move: 0, phase: 0 });
  return {
    phase: 'play', stage, score, lives, hp: 6,
    x: W / 2, y: -30, vy: 0, dir: 1, grounded: true, camY: 60, goalY,
    plats, foes, arrows: [], hearts, kills: 0, invuln: 1,
    msg: `Stage ${stage}: climb to the 🚪 door at the top! ◀ ▶ run, Space jump, X shoot arrows.`,
  };
}

export default function SkyKid() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('sky-kid');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  const progress = Math.max(0, Math.min(100, Math.round((s.y / s.goalY) * 100)));

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat) {
        const cur = sRef.current;
        if (cur.phase === 'play' && e.key === ' ' && cur.grounded) { cur.vy = -685; cur.grounded = false; sfx.click(); }
        if (cur.phase === 'play' && (e.key === 'x' || e.key === 'X')) {
          cur.arrows.push({ x: cur.x + cur.dir * 20, y: cur.y - 8, vx: cur.dir * 520 }); sfx.click();
        }
      }
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  const hurt = (cur: S, why: string) => {
    cur.hp--; cur.invuln = 2.1; sfx.hit();
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) {
        cur.phase = 'over'; cur.msg = `💔 ${why} Game over on stage ${cur.stage}. Score ${cur.score}.`;
        submit(cur.score); sfx.over();
        return;
      }
      const keep = fresh(cur.stage, cur.score, cur.lives);
      keep.msg = `💔 ${why} ${cur.lives} lives left — climb again!`;
      sRef.current = keep;
    } else cur.msg = `${why} Health ${'❤️'.repeat(cur.hp)}`;
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = keys.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    const speed = 255;
    if (k.has('arrowleft') || k.has('a')) { cur.x -= speed * dt; cur.dir = -1; }
    if (k.has('arrowright') || k.has('d')) { cur.x += speed * dt; cur.dir = 1; }
    cur.x = Math.max(20, Math.min(W - 20, cur.x));
    const prevY = cur.y;
    cur.vy += 1420 * dt;
    cur.y += cur.vy * dt;
    cur.grounded = false;
    if (cur.vy >= 0) {
      for (const p of cur.plats) {
        const px = p.x + (p.move ? Math.sin(performance.now() / 900 + p.phase) * p.move : 0);
        if (prevY <= p.y + 2 && cur.y >= p.y && cur.x > px - 8 && cur.x < px + p.w + 8) {
          cur.y = p.y; cur.vy = 0; cur.grounded = true;
          if (p.move) cur.x += Math.cos(performance.now() / 900 + p.phase) * p.move * dt * 1.1;
          break;
        }
      }
    }
    // camera only rises
    const targetCam = cur.y + 150;
    if (targetCam < cur.camY) cur.camY = targetCam;
    if (cur.y > cur.camY + 40) { hurt(cur, 'You fell from the tower!'); if (sRef.current === cur && cur.phase === 'play') { cur.y = cur.camY - 220; cur.vy = 0; } draw(); sync(); return; }
    if (cur.y <= cur.goalY + 4 && cur.grounded) {
      const bonus = 1000 + cur.hp * 150;
      const next = fresh(cur.stage + 1, cur.score + bonus, cur.lives);
      next.msg = `🚪 Stage ${cur.stage} clear! +${bonus}. ${next.msg}`;
      sRef.current = next; sfx.win(); draw(); sync(); return;
    }
    for (const a of cur.arrows) a.x += a.vx * dt;
    cur.arrows = cur.arrows.filter((a) => a.x > -30 && a.x < W + 30);
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'snake') { f.x += f.vx * dt; if (Math.abs(f.x - f.baseX) > 52) f.vx *= -1; }
      else { f.x += Math.sin(f.t * 2.6) * 85 * dt; f.y += Math.cos(f.t * 3.4) * 26 * dt; }
      for (const a of cur.arrows) {
        if (f.hp > 0 && Math.abs(a.x - f.x) < 24 && Math.abs(a.y - f.y) < 24) {
          f.hp--; a.x = -999;
          if (f.hp <= 0) { cur.kills++; cur.score += f.kind === 'bat' ? 150 : 200; sfx.eat(); }
        }
      }
      if (f.hp > 0 && cur.invuln <= 0 && Math.hypot(f.x - cur.x, f.y - (cur.y - 16)) < 24) {
        hurt(cur, f.kind === 'bat' ? 'A bat bit you!' : 'A snake struck!');
        if (sRef.current !== cur) { draw(); sync(); return; }
      }
    }
    cur.foes = cur.foes.filter((f) => f.hp > 0);
    for (const h of cur.hearts) {
      if (!h.taken && Math.hypot(h.x - cur.x, h.y - (cur.y - 16)) < 34) {
        h.taken = true; cur.score += 100;
        if (cur.hp < 6) { cur.hp++; cur.msg = '❤️ Heart collected — health restored!'; }
        else cur.msg = '❤️ Heart collected +100!';
        sfx.score();
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#312e81'); sky.addColorStop(1, '#7dd3fc');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = '26px serif';
    for (let i = 0; i < 7; i++) ctx.fillText('☁️', (i * 131 + 40) % W, ((i * 97 - cur.camY * 0.35) % (H + 60) + H + 60) % (H + 60) - 20);
    const toY = (y: number) => y - cur.camY + H - 90;
    for (const p of cur.plats) {
      const y = toY(p.y);
      if (y < -30 || y > H + 30) continue;
      const px = p.x + (p.move ? Math.sin(performance.now() / 900 + p.phase) * p.move : 0);
      ctx.fillStyle = p.y === cur.goalY ? '#f59e0b' : '#a16207';
      ctx.fillRect(px, y, p.w, 14);
      ctx.fillStyle = '#65a30d'; ctx.fillRect(px, y, p.w, 5);
    }
    ctx.font = '44px serif'; ctx.fillText('🚪', W / 2, toY(cur.goalY) - 4);
    for (const h of cur.hearts) if (!h.taken) { ctx.font = '24px serif'; ctx.fillText('❤️', h.x, toY(h.y) + 8); }
    for (const f of cur.foes) { ctx.font = '32px serif'; ctx.fillText(f.kind === 'bat' ? '🦇' : '🐍', f.x, toY(f.y) + 11); }
    ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 3;
    for (const a of cur.arrows) { ctx.beginPath(); ctx.moveTo(a.x - Math.sign(a.vx) * 12, toY(a.y)); ctx.lineTo(a.x, toY(a.y)); ctx.stroke(); }
    ctx.save(); ctx.translate(cur.x, toY(cur.y)); ctx.scale(cur.dir, 1);
    if (cur.invuln > 0 && Math.floor(cur.invuln * 9) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.font = '40px serif'; ctx.fillText('🏹', 0, -2);
    ctx.restore();
    ctx.textAlign = 'left'; ctx.font = 'bold 14px system-ui'; ctx.fillStyle = '#fff';
    ctx.fillText(`Stage ${cur.stage} · Height ${Math.max(0, Math.min(100, Math.round((cur.y / cur.goalY) * 100)))}% · ${'❤️'.repeat(Math.max(0, cur.hp))} · Lives ${cur.lives}`, 14, 24);
    // progress rail
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(W - 26, 50, 10, H - 110);
    ctx.fillStyle = '#facc15';
    const frac = Math.max(0, Math.min(1, cur.y / cur.goalY));
    ctx.fillRect(W - 26, 50 + (H - 110) * (1 - frac), 10, (H - 110) * frac);
  };
  useEffect(() => { draw(); });
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key),
    onPointerLeave: () => keys.current.delete(key),
  });
  const tapKey = (key: string) => () => window.dispatchEvent(new KeyboardEvent('keydown', { key }));
  return (
    <div data-testid="sky-kid-board" data-phase={s.phase} data-progress={progress} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Height', `${progress}%`], ['Lives', s.lives]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Sky Kid playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Left" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Jump" onPointerDown={tapKey(' ')}>⬆ Jump</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Shoot arrow" onPointerDown={tapKey('x')}>🏹 Shoot</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Right" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Space jump · X arrows · hearts heal · reach the 🚪 door — don’t fall below the camera!</p>
    </div>
  );
}
