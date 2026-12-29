import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Sinistar: mine planetoids for crystals, build sinibombs, and destroy
// the Sinistar before the worker ships finish building it. Beware —
// it lives, and it hungers!
const W = 720, H = 460;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; vx: number; vy: number; angle: number;
  rocks: Ent[]; foes: Ent[]; shots: Ent[]; bombs: Ent[]; crystals: Ent[];
  score: number; lives: number; bombsHeld: number; sini: number; siniX: number; siniY: number; siniHp: number;
  level: number; kills: number; msg: string; invuln: number; fireCd: number; spawnT: number;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function fresh(level = 1, score = 0, lives = 3): S {
  const rocks: Ent[] = Array.from({ length: 7 }, () => ({ x: rnd(40, W - 40), y: rnd(40, H - 40), vx: rnd(-14, 14), vy: rnd(-14, 14), hp: 4, kind: 'rock', t: 0 }));
  return {
    phase: 'play', x: W / 2, y: H / 2, vx: 0, vy: 0, angle: -Math.PI / 2,
    rocks, foes: [], shots: [], bombs: [], crystals: [],
    score, lives, bombsHeld: 3, sini: 0, siniX: rnd(80, W - 80), siniY: 70, siniHp: 6 + level * 2,
    level, kills: 0, invuln: 2, fireCd: 0, spawnT: 0,
    msg: `Zone ${level}: shoot planetoids, grab 💎 crystals to build sinibombs. Stop the Sinistar being built!`,
  };
}
export default function Sinistar() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef<Set<string>>(new Set());
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('sinistar');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  const launchBomb = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.bombsHeld <= 0) return;
    cur.bombsHeld--;
    cur.bombs.push({ x: cur.x, y: cur.y, vx: Math.cos(cur.angle) * 260, vy: Math.sin(cur.angle) * 260, hp: 1, kind: 'bomb', t: 0 });
    sfx.click(); sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
      keys.current.add(e.key.toLowerCase());
      if (e.key.toLowerCase() === 'x') launchBomb();
      if (e.key === ' ' && sRef.current.phase !== 'play') start();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    const ax = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    const ay = (k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0);
    cur.vx = (cur.vx + ax * 520 * dt) * 0.92; cur.vy = (cur.vy + ay * 520 * dt) * 0.92;
    cur.x = Math.max(16, Math.min(W - 16, cur.x + cur.vx * dt));
    cur.y = Math.max(16, Math.min(H - 16, cur.y + cur.vy * dt));
    if (ax || ay) cur.angle = Math.atan2(ay, ax);
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireCd -= dt;
    if ((k.has(' ') || k.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.16;
      cur.shots.push({ x: cur.x, y: cur.y, vx: Math.cos(cur.angle) * 430, vy: Math.sin(cur.angle) * 430, hp: 1, kind: 'shot', t: 0 });
      sfx.click();
    }
    // Sinistar construction / chase
    if (cur.sini < 100) {
      cur.sini = Math.min(100, cur.sini + dt * (1.6 + cur.level * 0.35));
      if (cur.sini >= 100) { cur.msg = '😱 BEWARE, I LIVE! The Sinistar is complete — sinibomb it (X) or run!'; sfx.over(); }
    } else {
      const dx = cur.x - cur.siniX, dy = cur.y - cur.siniY, d = Math.hypot(dx, dy) || 1;
      const sp = 74 + cur.level * 7;
      cur.siniX += (dx / d) * sp * dt; cur.siniY += (dy / d) * sp * dt;
      if (d < 44 && cur.invuln <= 0) {
        cur.lives--; cur.invuln = 2.5; sfx.hit();
        cur.msg = cur.lives > 0 ? `💥 The Sinistar devoured your ship! ${cur.lives} lives left.` : '💀 I HUNGER… game over.';
        cur.x = W / 2; cur.y = H / 2;
        if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); }
      }
    }
    // spawn workers/warriors
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && cur.foes.length < 4 + cur.level) {
      cur.spawnT = 2.6;
      const worker = Math.random() < 0.55;
      cur.foes.push({ x: rnd(30, W - 30), y: rnd(30, H - 30), vx: 0, vy: 0, hp: worker ? 1 : 2, kind: worker ? 'worker' : 'warrior', t: rnd(0, 6) });
    }
    const move = (e: Ent) => { e.x += e.vx * dt; e.y += e.vy * dt; e.t += dt; };
    cur.rocks.forEach((r) => { move(r); if (r.x < 24 || r.x > W - 24) r.vx *= -1; if (r.y < 24 || r.y > H - 24) r.vy *= -1; });
    cur.foes.forEach((f) => {
      const tx = f.kind === 'worker' ? cur.siniX : cur.x, ty = f.kind === 'worker' ? cur.siniY : cur.y;
      const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy) || 1;
      const sp = f.kind === 'worker' ? 62 : 88;
      f.vx = (dx / d) * sp; f.vy = (dy / d) * sp; move(f);
      if (f.kind === 'worker' && Math.hypot(cur.siniX - f.x, cur.siniY - f.y) < 40 && cur.sini < 100) { cur.sini = Math.min(100, cur.sini + 4); f.x = rnd(30, W - 30); f.y = H - 30; }
      if (f.kind === 'warrior' && Math.hypot(cur.x - f.x, cur.y - f.y) < 26 && cur.invuln <= 0) {
        cur.lives--; cur.invuln = 2.5; sfx.hit(); f.hp = 0;
        cur.msg = cur.lives > 0 ? `💥 Warrior rammed you! ${cur.lives} lives left.` : '💀 Game over.';
        if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); }
      }
    });
    cur.shots.forEach(move); cur.bombs.forEach(move); cur.crystals.forEach(move);
    // shots hit rocks/foes
    for (const sh of cur.shots) {
      for (const r of cur.rocks) if (Math.hypot(sh.x - r.x, sh.y - r.y) < 30) {
        sh.hp = 0; r.hp--; sfx.hit();
        if (Math.random() < 0.55) cur.crystals.push({ x: r.x, y: r.y, vx: rnd(-30, 30), vy: rnd(-30, 30), hp: 1, kind: 'crystal', t: 0 });
        if (r.hp <= 0) { cur.score += 150; cur.kills++; r.x = rnd(40, W - 40); r.y = rnd(40, H - 40); r.hp = 4; sfx.hit(); }
        break;
      }
      if (!sh.hp) continue;
      for (const f of cur.foes) if (f.hp > 0 && Math.hypot(sh.x - f.x, sh.y - f.y) < 22) {
        sh.hp = 0; f.hp--; if (f.hp <= 0) { cur.score += f.kind === 'worker' ? 200 : 350; cur.kills++; sfx.hit(); } else sfx.hit();
        break;
      }
    }
    // bombs home to Sinistar
    for (const b of cur.bombs) {
      const dx = cur.siniX - b.x, dy = cur.siniY - b.y, d = Math.hypot(dx, dy) || 1;
      b.vx += (dx / d) * 900 * dt; b.vy += (dy / d) * 900 * dt;
      const sp = Math.hypot(b.vx, b.vy); if (sp > 340) { b.vx *= 340 / sp; b.vy *= 340 / sp; }
      if (d < 46) {
        b.hp = 0;
        if (cur.sini >= 100) {
          cur.siniHp--; cur.score += 500; sfx.hit();
          cur.msg = cur.siniHp > 0 ? `💣 Sinibomb hit! Sinistar hull ${cur.siniHp} left.` : '🎉 SINISTAR DESTROYED!';
          if (cur.siniHp <= 0) {
            cur.score += 2000;
            const nl = cur.level + 1;
            sRef.current = fresh(nl, cur.score, Math.min(5, cur.lives + 1));
            sRef.current.msg = `🎉 Sinistar destroyed! Zone ${nl} — it builds faster now. Bonus life!`;
            sfx.win();
          }
        } else { cur.sini = Math.max(0, cur.sini - 12); cur.score += 100; cur.msg = '💣 Sinibomb wrecked the construction — build delayed!'; sfx.hit(); }
      }
    }
    // crystals collected
    for (const c of cur.crystals) if (Math.hypot(cur.x - c.x, cur.y - c.y) < 30) {
      c.hp = 0; cur.bombsHeld = Math.min(12, cur.bombsHeld + 1); cur.score += 50; sfx.score();
      cur.msg = `💎 Crystal secured — sinibombs: ${cur.bombsHeld}. X launches one!`;
    }
    cur.shots = cur.shots.filter((e) => e.hp > 0 && e.x > -20 && e.x < W + 20 && e.y > -20 && e.y < H + 20);
    cur.bombs = cur.bombs.filter((e) => e.hp > 0);
    cur.foes = cur.foes.filter((e) => e.hp > 0);
    cur.crystals = cur.crystals.filter((e) => e.hp > 0 && e.t < 14);
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#050816'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#e2e8f0';
    for (let i = 0; i < 70; i++) g.fillRect((i * 137) % W, (i * 89) % H, 2, 2);
    g.textAlign = 'center';
    for (const r of cur.rocks) { g.font = '44px serif'; g.fillText('🪨', r.x, r.y + 14); }
    for (const c of cur.crystals) { g.font = '24px serif'; g.fillText('💎', c.x, c.y + 8); }
    for (const f of cur.foes) { g.font = '30px serif'; g.fillText(f.kind === 'worker' ? '🛠️' : '👾', f.x, f.y + 10); }
    g.fillStyle = '#fde047';
    for (const sh of cur.shots) { g.beginPath(); g.arc(sh.x, sh.y, 4, 0, 7); g.fill(); }
    for (const b of cur.bombs) { g.font = '26px serif'; g.fillText('💣', b.x, b.y + 9); }
    // Sinistar
    const frac = cur.sini / 100;
    g.font = `${34 + frac * 54}px serif`;
    g.globalAlpha = 0.35 + frac * 0.65;
    g.fillText('😈', cur.siniX, cur.siniY + 24);
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(cur.siniX - 55, cur.siniY - 58, 110, 10);
    g.fillStyle = cur.sini >= 100 ? '#ef4444' : '#f97316'; g.fillRect(cur.siniX - 55, cur.siniY - 58, 110 * frac, 10);
    g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif';
    g.fillText(cur.sini >= 100 ? `SINISTAR HP ${cur.siniHp}` : `BUILDING ${Math.floor(cur.sini)}%`, cur.siniX, Math.max(16, cur.siniY - 64));
    // ship
    if (cur.invuln <= 0 || Math.floor(cur.invuln * 8) % 2 === 0) {
      g.save(); g.translate(cur.x, cur.y); g.rotate(cur.angle + Math.PI / 2);
      g.font = '38px serif'; g.fillText('🚀', 0, 13); g.restore();
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const touch = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="sinistar-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-bombs={s.bombsHeld} data-sini={Math.floor(s.sini)} data-level={s.level}>
      <Hud items={[['Score', s.score], ['Lives', s.lives], ['💣 Sinibombs', s.bombsHeld], ['Zone', s.level], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Sinistar game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Beware, I live!</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {[['arrowleft', '◀'], ['arrowup', '▲'], ['arrowdown', '▼'], ['arrowright', '▶']].map(([key, label]) => (
          <button key={key} type="button" className="btn-secondary !px-5 !py-3" aria-label={`Move ${label}`}
            onPointerDown={() => touch(key, true)} onPointerUp={() => touch(key, false)} onPointerLeave={() => touch(key, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Fire"
          onPointerDown={() => touch(' ', true)} onPointerUp={() => touch(' ', false)} onPointerLeave={() => touch(' ', false)}>🔫 Fire</button>
        <button type="button" className="btn-primary !px-6 !py-3" onClick={launchBomb}>💣 Sinibomb</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · Space fire · X sinibomb. Mine 🪨 for 💎 crystals; workers 🛠️ speed the build — shoot them!</p>
    </div>
  );
}
