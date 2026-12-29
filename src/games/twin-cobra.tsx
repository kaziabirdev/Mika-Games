import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Twin Cobra-style vertical helicopter shooter: ground tanks and boats
// below, enemy choppers above, weapon pods, and a fortress boss.
const W = 560, H = 640;
interface Foe { x: number; y: number; hp: number; kind: 'tank'|'boat'|'chopper'|'boss'; t: number; shootT: number; }
interface S { phase: 'ready'|'play'|'paused'|'over'; px: number; py: number; foes: Foe[];
  shots: {x:number;y:number;vx:number;vy:number;foe:boolean}[]; pods: {x:number;y:number;kind:string}[];
  score: number; lives: number; stage: number; power: number; scroll: number; spawnT: number; fireT: number;
  inv: number; msg: string; kills: number; bossAt: number; }
const fresh = (): S => ({ phase: 'ready', px: W / 2, py: H - 90, foes: [], shots: [], pods: [], score: 0,
  lives: 3, stage: 1, power: 1, scroll: 0, spawnT: 0.5, fireT: 0, inv: 0, kills: 0, bossAt: 26,
  msg: '🚁 Twin Cobra — blast the convoy below and the choppers above!' });
export default function TwinCobra() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('twin-cobra');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.delete(e.key.toLowerCase()); };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S) => {
    if (cur.inv > 0) return;
    cur.lives--; cur.power = Math.max(1, cur.power - 1); sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
    else { cur.inv = 2; cur.px = W / 2; cur.py = H - 90; cur.msg = `💥 Hit! ${cur.lives} choppers left.`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt); cur.scroll += dt * (90 + cur.stage * 12);
    const sp = 320;
    if (k.has('arrowleft') || k.has('a')) cur.px -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.px += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.py -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.py += sp * dt;
    cur.px = Math.max(26, Math.min(W - 26, cur.px));
    cur.py = Math.max(60, Math.min(H - 40, cur.py));
    cur.fireT -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireT <= 0) {
      cur.fireT = 0.16;
      const offs = cur.power === 1 ? [0] : cur.power === 2 ? [-11, 11] : [-17, 0, 17];
      offs.forEach((o) => cur.shots.push({ x: cur.px + o, y: cur.py - 26, vx: o * 2.2, vy: -560, foe: false }));
      sfx.click();
    }
    cur.spawnT -= dt;
    const bossAlive = cur.foes.some((f) => f.kind === 'boss');
    if (cur.kills >= cur.bossAt && !bossAlive) {
      cur.foes.push({ x: W / 2, y: 86, hp: 60 + cur.stage * 35, kind: 'boss', t: 0, shootT: 0.7 });
      cur.msg = '🏰 Fortress boss! Dodge the spread fire!';
    } else if (cur.spawnT <= 0 && !bossAlive) {
      cur.spawnT = Math.max(0.42, 1.05 - cur.stage * 0.09);
      const roll = Math.random();
      const kind = roll < 0.42 ? 'tank' : roll < 0.62 ? 'boat' : 'chopper';
      cur.foes.push({ x: 40 + Math.random() * (W - 80), y: -34, hp: kind === 'chopper' ? 3 : 2, kind, t: Math.random() * 6, shootT: 1.2 + Math.random() });
    }
    cur.foes.forEach((f) => {
      f.t += dt;
      if (f.kind === 'boss') {
        f.x = W / 2 + Math.sin(f.t * 0.55) * (W / 2 - 110);
        f.y = 86 + Math.sin(f.t * 1.3) * 16;
        f.shootT -= dt;
        if (f.shootT <= 0) {
          f.shootT = 0.95;
          for (const a of [-0.42, -0.2, 0, 0.2, 0.42]) {
            const base = Math.atan2(cur.py - f.y, cur.px - f.x) + a;
            cur.shots.push({ x: f.x, y: f.y + 30, vx: Math.cos(base) * 230, vy: Math.sin(base) * 230, foe: true });
          }
        }
      } else if (f.kind === 'chopper') {
        f.y += 118 * dt; f.x += Math.sin(f.t * 2.4) * 95 * dt;
        f.shootT -= dt;
        if (f.shootT <= 0 && f.y > 20 && f.y < cur.py - 80) {
          f.shootT = 1.7;
          const a = Math.atan2(cur.py - f.y, cur.px - f.x);
          cur.shots.push({ x: f.x, y: f.y + 18, vx: Math.cos(a) * 215, vy: Math.sin(a) * 215, foe: true });
        }
        if (Math.abs(f.x - cur.px) < 40 && Math.abs(f.y - cur.py) < 40) { f.hp = 0; hurt(cur); }
      } else {
        f.y += (92 + cur.stage * 8) * dt;
        f.shootT -= dt;
        if (f.shootT <= 0 && f.y > 30 && Math.abs(f.x - cur.px) < 120) {
          f.shootT = 2.1;
          cur.shots.push({ x: f.x, y: f.y + 16, vx: (cur.px - f.x) * 0.55, vy: 250, foe: true });
        }
      }
    });
    cur.foes = cur.foes.filter((f) => f.y < H + 50 && f.hp > 0);
    cur.shots = cur.shots.filter((sh) => {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (sh.foe) {
        if (Math.abs(sh.x - cur.px) < 24 && Math.abs(sh.y - cur.py) < 26) { hurt(cur); return false; }
      } else {
        const hit = cur.foes.find((f) => Math.abs(f.x - sh.x) < (f.kind === 'boss' ? 74 : 34) && Math.abs(f.y - sh.y) < (f.kind === 'boss' ? 46 : 32));
        if (hit) {
          hit.hp--;
          if (hit.hp <= 0) {
            const pts = hit.kind === 'boss' ? 3000 : hit.kind === 'chopper' ? 300 : 200;
            cur.score += pts; cur.kills++;
            if (hit.kind === 'boss') {
              cur.stage++; cur.bossAt = cur.kills + 26; cur.score += 1000;
              cur.msg = `🏆 Fortress destroyed! Stage ${cur.stage} — heavier convoy!`; sfx.win();
            } else {
              cur.msg = `💥 ${hit.kind} down +${pts}`;
              if (Math.random() < 0.16) cur.pods.push({ x: hit.x, y: hit.y, kind: Math.random() < 0.7 ? 'P' : '★' });
              sfx.score();
            }
          }
          return false;
        }
      }
      return sh.y > -30 && sh.y < H + 30 && sh.x > -30 && sh.x < W + 30;
    });
    cur.pods = cur.pods.filter((p) => {
      p.y += 130 * dt;
      if (Math.abs(p.x - cur.px) < 36 && Math.abs(p.y - cur.py) < 38) {
        if (p.kind === 'P') { cur.power = Math.min(3, cur.power + 1); cur.msg = `🔫 Weapon power ${cur.power}!`; }
        else { cur.score += 500; cur.msg = '⭐ Bonus +500!'; }
        sfx.win(); return false;
      }
      return p.y < H + 24;
    });
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#365314'; g.fillRect(0, 0, W, H);
    // river + road scrolling
    g.fillStyle = '#0369a1';
    g.beginPath();
    for (let y = -40; y <= H + 40; y += 40) {
      const x = W * 0.72 + Math.sin((y + cur.scroll) * 0.008) * 46;
      if (y === -40) g.moveTo(x - 52, y); else g.lineTo(x - 52, y);
    }
    for (let y = H + 40; y >= -40; y -= 40) g.lineTo(W * 0.72 + Math.sin((y + cur.scroll) * 0.008) * 46 + 52, y);
    g.closePath(); g.fill();
    g.fillStyle = '#44403c'; g.fillRect(56, 0, 74, H);
    g.fillStyle = '#facc15';
    for (let y = -60; y < H + 60; y += 64) g.fillRect(90, ((y + cur.scroll) % (H + 120)) - 60, 6, 34);
    g.font = '26px serif'; g.textAlign = 'center';
    for (let i = 0; i < 14; i++) {
      const x = (i * 173) % W, y = ((i * 211 + cur.scroll) % (H + 80)) - 40;
      if (x > 150 && x < W * 0.55) g.fillText('🌲', x, y);
    }
    cur.foes.forEach((f) => {
      g.font = f.kind === 'boss' ? '84px serif' : '42px serif';
      g.fillText(f.kind === 'boss' ? '🏰' : f.kind === 'tank' ? '🛡️' : f.kind === 'boat' ? '🚤' : '🚁', f.x, f.y + 15);
      if (f.kind === 'tank') { g.font = '30px serif'; g.fillText('🎯', f.x, f.y + 10); }
      if (f.kind === 'boss') {
        g.fillStyle = '#111'; g.fillRect(60, 16, W - 120, 12);
        g.fillStyle = '#ef4444'; g.fillRect(60, 16, (W - 120) * Math.max(0, f.hp) / (60 + cur.stage * 35), 12);
      }
    });
    cur.pods.forEach((p) => { g.font = '30px serif'; g.fillText(p.kind === 'P' ? '🅿️' : '⭐', p.x, p.y + 10); });
    cur.shots.forEach((sh) => { g.fillStyle = sh.foe ? '#fca5a5' : '#fde68a'; g.beginPath(); g.arc(sh.x, sh.y, sh.foe ? 5 : 4, 0, 7); g.fill(); });
    if (!(cur.inv > 0 && Math.floor(cur.inv * 10) % 2)) {
      g.save(); g.translate(cur.px, cur.py); g.scale(1, -1);
      g.font = '52px serif'; g.fillText('🚁', 0, 18); g.restore();
    }
  };
  useEffect(draw, []);
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); keys.current.add(key); },
    onPointerUp: () => keys.current.delete(key), onPointerLeave: () => keys.current.delete(key),
  });
  return (
    <div data-testid="twin-cobra-board" data-phase={s.phase} data-score={s.score} data-stage={s.stage} data-lives={s.lives} data-kills={s.kills} data-power={s.power}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['Kills', s.kills], ['🔫 Power', s.power], ['Lives', '🚁'.repeat(Math.max(0, s.lives)) || '—'], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>}
        {s.phase === 'play' && <button type="button" className="btn-secondary" onClick={() => { s.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { s.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Fly again</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-lime-50 px-4 py-2 text-sm font-medium dark:bg-lime-950/40" aria-live="polite">
        {s.phase === 'over' ? `💥 Shot down — score ${s.score}, stage ${s.stage}.` : s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[560px] rounded-2xl shadow" aria-label="Twin Cobra game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowup')}>▲</button>
        <button type="button" className="btn-primary min-w-0 !py-4" {...hold(' ')}>🔫 Fire</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary min-w-0 !py-4" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows fly · hold Space to fire · 🅿️ pods upgrade your gun · 26 kills summons the fortress.</p>
    </div>
  );
}
