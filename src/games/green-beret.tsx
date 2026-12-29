import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Green Beret / Rush'n Attack-style: knife-first commando run through
// enemy bases — stab, duck shots, grab dropped guns, free the POWs.
const W = 760, H = 430, GROUND = H - 54;
interface Foe { x: number; y: number; hp: number; kind: 'soldier'|'runner'|'gunner'|'boss'; dir: number; shootT: number; }
interface S { phase: 'ready'|'play'|'paused'|'over'; px: number; py: number; vy: number; face: number; duck: boolean;
  foes: Foe[]; shots: {x:number;y:number;vx:number;foe:boolean}[]; pows: {x:number;freed:boolean}[];
  cam: number; score: number; lives: number; stage: number; ammo: number; knifeT: number; inv: number; msg: string; spawnT: number; }
const STAGE_LEN = 2600;
const fresh = (): S => ({ phase: 'ready', px: 70, py: GROUND, vy: 0, face: 1, duck: false, foes: [], shots: [],
  pows: [700, 1500, 2250].map((x) => ({ x, freed: false })), cam: 0, score: 0, lives: 3, stage: 1,
  ammo: 0, knifeT: 0, inv: 0, spawnT: 0.6, msg: 'Knife out, commando! Reach the 🚩 gate and free the POWs.' });
export default function GreenBeret() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('green-beret');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.delete(e.key.toLowerCase()); };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
    else { cur.inv = 1.8; cur.msg = `${why} ${cur.lives} lives left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt); cur.knifeT = Math.max(0, cur.knifeT - dt);
    cur.duck = k.has('arrowdown') || k.has('s');
    const left = k.has('arrowleft') || k.has('a'), right = k.has('arrowright') || k.has('d');
    if (!cur.duck) {
      if (right) { cur.px += 265 * dt; cur.face = 1; }
      if (left) { cur.px -= 265 * dt; cur.face = -1; }
    }
    cur.px = Math.max(24, Math.min(STAGE_LEN, cur.px));
    if ((k.has('arrowup') || k.has('w')) && cur.py >= GROUND) cur.vy = -620;
    cur.vy += 1650 * dt; cur.py = Math.min(GROUND, cur.py + cur.vy * dt);
    if (cur.py >= GROUND) cur.vy = 0;
    cur.cam = Math.max(0, Math.min(STAGE_LEN - W + 160, cur.px - 260));
    // attack: knife, or gun while ammo lasts
    if ((k.has(' ') || k.has('z')) && cur.knifeT <= 0) {
      cur.knifeT = cur.ammo > 0 ? 0.22 : 0.34;
      if (cur.ammo > 0) { cur.ammo--; cur.shots.push({ x: cur.px + cur.face * 26, y: cur.py - 34, vx: cur.face * 640, foe: false }); sfx.hit(); }
      else {
        sfx.click();
        const hit = cur.foes.find((f) => Math.abs(f.x - (cur.px + cur.face * 52)) < 46 && Math.abs(f.y - cur.py) < 56);
        if (hit) { hit.hp -= 2; if (hit.hp <= 0) killFoe(cur, hit); }
      }
    }
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && cur.px < STAGE_LEN - 240) {
      cur.spawnT = Math.max(0.7, 1.7 - cur.stage * 0.18);
      const roll = Math.random();
      const kind = roll < 0.45 ? 'soldier' : roll < 0.75 ? 'runner' : 'gunner';
      const fromLeft = Math.random() < 0.25;
      cur.foes.push({ x: fromLeft ? cur.cam - 30 : cur.cam + W + 30, y: GROUND, hp: kind === 'gunner' ? 3 : 2,
        kind, dir: fromLeft ? 1 : -1, shootT: 1 + Math.random() });
    }
    if (cur.px > STAGE_LEN - 520 && !cur.foes.some((f) => f.kind === 'boss') && cur.stage > 0 && !(cur as S & { bossDone?: boolean }).bossDone) {
      cur.foes.push({ x: STAGE_LEN - 180, y: GROUND, hp: 14 + cur.stage * 6, kind: 'boss', dir: -1, shootT: 0.8 });
      cur.msg = '⚠️ Base commander ahead — knife him down!';
    }
    cur.foes.forEach((f) => {
      const dx = cur.px - f.x;
      f.dir = dx >= 0 ? 1 : -1;
      const sp = f.kind === 'runner' ? 150 : f.kind === 'boss' ? 46 : 82;
      if (Math.abs(dx) > (f.kind === 'gunner' ? 300 : 40)) f.x += f.dir * sp * dt;
      if (f.kind === 'gunner' || f.kind === 'boss') {
        f.shootT -= dt;
        if (f.shootT <= 0 && Math.abs(dx) < 560) {
          f.shootT = f.kind === 'boss' ? 0.85 : 1.5;
          cur.shots.push({ x: f.x + f.dir * 24, y: f.y - 36, vx: f.dir * 380, foe: true });
        }
      }
      if (Math.abs(f.x - cur.px) < 36 && Math.abs(f.y - cur.py) < 52) hurt(cur, 'Bayoneted!');
    });
    cur.shots = cur.shots.filter((sh) => {
      sh.x += sh.vx * dt;
      if (sh.foe) {
        const hitY = cur.duck ? cur.py - 16 : cur.py - 36;
        if (Math.abs(sh.x - cur.px) < 22 && Math.abs(sh.y - hitY) < (cur.duck ? 16 : 30)) { hurt(cur, 'Shot! Duck (▼) under fire.'); return false; }
      } else {
        const hit = cur.foes.find((f) => Math.abs(f.x - sh.x) < 34 && Math.abs(f.y - 34 - sh.y) < 44);
        if (hit) { hit.hp -= 2; if (hit.hp <= 0) killFoe(cur, hit); return false; }
      }
      return sh.x > cur.cam - 80 && sh.x < cur.cam + W + 80;
    });
    cur.pows.forEach((p) => {
      if (!p.freed && Math.abs(p.x - cur.px) < 42) { p.freed = true; cur.score += 500; cur.msg = '🆓 POW freed +500!'; sfx.win(); }
    });
    if (cur.px >= STAGE_LEN - 60 && !cur.foes.some((f) => f.kind === 'boss')) {
      cur.stage++; cur.score += 1000;
      const keep = { score: cur.score, lives: cur.lives, stage: cur.stage };
      Object.assign(cur, fresh(), keep, { phase: 'play' as const, inv: 1.4 });
      cur.msg = `🚩 Base cleared +1000! Stage ${cur.stage} — denser patrols.`;
      sfx.win();
    }
    draw(); sync();
  });
  const killFoe = (cur: S, f: Foe) => {
    cur.foes = cur.foes.filter((x) => x !== f);
    const pts = f.kind === 'boss' ? 2000 : f.kind === 'gunner' ? 300 : 200;
    cur.score += pts;
    if (f.kind === 'boss') { (cur as S & { bossDone?: boolean }).bossDone = true; cur.msg = `🏆 Commander down +${pts}! Reach the gate!`; }
    else if (f.kind === 'gunner' && cur.ammo === 0) { cur.ammo = 12; cur.msg = `🔫 Enemy gun captured — 12 shots! (+${pts})`; }
    else cur.msg = `🗡️ Down +${pts}`;
    sfx.score();
  };
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e3a5f'); grad.addColorStop(0.7, '#365314'); grad.addColorStop(1, '#1a2e05');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    for (let i = 0; i < 8; i++) {
      const x = ((i * 340 - cur.cam * 0.4) % (W + 200) + W + 200) % (W + 200) - 100;
      g.fillText('🌲', x, GROUND - 6);
    }
    g.fillStyle = '#3f6212'; g.fillRect(0, GROUND + 16, W, H - GROUND);
    g.fillStyle = '#57534e'; g.fillRect(0, GROUND + 12, W, 8);
    // gate
    g.font = '52px serif'; g.fillText('🚩', STAGE_LEN - cur.cam, GROUND - 30);
    cur.pows.forEach((p) => { g.font = '36px serif'; g.fillText(p.freed ? '🙌' : '⛓️', p.x - cur.cam, GROUND - 14); });
    cur.foes.forEach((f) => {
      g.font = f.kind === 'boss' ? '56px serif' : '40px serif';
      g.fillText(f.kind === 'boss' ? '🎖️' : f.kind === 'runner' ? '🏃' : '🪖', f.x - cur.cam, f.y + 4);
      if (f.kind === 'boss') { g.fillStyle = '#111'; g.fillRect(f.x - cur.cam - 40, f.y - 78, 80, 8); g.fillStyle = '#ef4444'; g.fillRect(f.x - cur.cam - 40, f.y - 78, 80 * Math.max(0, f.hp) / (14 + cur.stage * 6), 8); }
    });
    cur.shots.forEach((sh) => { g.fillStyle = sh.foe ? '#fca5a5' : '#fde68a'; g.beginPath(); g.arc(sh.x - cur.cam, sh.y, 4, 0, 7); g.fill(); });
    if (!(cur.inv > 0 && Math.floor(cur.inv * 10) % 2)) {
      g.font = '44px serif';
      g.fillText(cur.duck ? '🧎' : '🥷', cur.px - cur.cam, cur.py + 6);
      if (cur.knifeT > 0.18 && cur.ammo === 0) { g.font = '28px serif'; g.fillText('🗡️', cur.px - cur.cam + cur.face * 40, cur.py - 30); }
    }
    // progress
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(16, 14, W - 32, 10);
    g.fillStyle = '#84cc16'; g.fillRect(16, 14, (W - 32) * Math.min(1, cur.px / STAGE_LEN), 10);
  };
  useEffect(draw, []);
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  const pct = Math.round(Math.min(100, s.px / STAGE_LEN * 100));
  return (
    <div data-testid="green-beret-board" data-phase={s.phase} data-score={s.score} data-stage={s.stage} data-lives={s.lives} data-progress={pct} data-ammo={s.ammo}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['Base', `${pct}%`], ['🔫 Ammo', s.ammo], ['Lives', '🥷'.repeat(Math.max(0, s.lives)) || '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Deploy again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-lime-50 px-4 py-2 text-sm font-medium dark:bg-lime-950/40" aria-live="polite">
        {s.phase === 'over' ? `🎖️ Mission failed — score ${s.score}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Green Beret game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼ Duck</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🗡️ Attack</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲ Jump</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump · ▼ duck under shots · Space knife (or captured gun) · free POWs, kill the commander, reach the gate.</p>
    </div>
  );
}
