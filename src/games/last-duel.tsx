import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Last Duel: Capcom-style vertical shooter that alternates between a
// ground car stage (road, tanks, turrets) and a sky ship stage
// (fighters, carriers) — free the planet Mu from the invaders. Power
// pods widen your shot; a fortress boss ends every stage.
const W = 560, H = 640;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number; fireT: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; score: number; lives: number;
  stage: number; kills: number; quota: number; power: number; ents: Ent[];
  shots: { x: number; y: number; vx: number; vy: number; foe: boolean }[];
  keys: Set<string>; drag: { x: number; y: number } | null; fireT: number; spawnT: number;
  boss: Ent | null; invuln: number; scroll: number; msg: string;
}
const fresh = (): S => ({
  phase: 'ready', x: W / 2, y: H - 90, score: 0, lives: 3, stage: 1, kills: 0, quota: 18, power: 1,
  ents: [], shots: [], keys: new Set(), drag: null, fireT: 0, spawnT: 0.4, boss: null, invuln: 0, scroll: 0,
  msg: 'Stage 1 — ground car! Blast the invaders of Mu!',
});
export default function LastDuel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('last-duel');
  const s = ref.current;
  const sky = () => ref.current.stage % 2 === 0;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const nextStage = (cur: S) => {
    cur.stage++; cur.kills = 0; cur.quota = 16 + cur.stage * 3; cur.ents = []; cur.shots = []; cur.boss = null;
    cur.msg = cur.stage % 2 === 0 ? `Stage ${cur.stage} — sky ship! Take to the clouds!` : `Stage ${cur.stage} — ground car! Back to the road!`;
    sfx.win();
  };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && ref.current.phase !== 'play' && ref.current.phase !== 'paused') start();
    };
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.scroll += dt * 130;
    if (cur.invuln > 0) cur.invuln -= dt;
    const k = cur.keys;
    const sp = 300;
    if (k.has('arrowleft') || k.has('a')) cur.x -= sp * dt;
    if (k.has('arrowright') || k.has('d')) cur.x += sp * dt;
    if (k.has('arrowup') || k.has('w')) cur.y -= sp * dt;
    if (k.has('arrowdown') || k.has('s')) cur.y += sp * dt;
    if (cur.drag) { cur.x += (cur.drag.x - cur.x) * Math.min(1, dt * 14); cur.y += (cur.drag.y - cur.y) * Math.min(1, dt * 14); }
    cur.x = Math.max(26, Math.min(W - 26, cur.x)); cur.y = Math.max(60, Math.min(H - 36, cur.y));
    // fire
    cur.fireT -= dt;
    if ((k.has(' ') || cur.drag) && cur.fireT <= 0) {
      cur.fireT = 0.16;
      for (let i = 0; i < cur.power; i++) {
        const off = (i - (cur.power - 1) / 2) * 14;
        cur.shots.push({ x: cur.x + off, y: cur.y - 22, vx: off * 2.2, vy: -560, foe: false });
      }
      sfx.click();
    }
    // spawn
    if (!cur.boss && cur.kills < cur.quota) {
      cur.spawnT -= dt;
      if (cur.spawnT <= 0) {
        cur.spawnT = Math.max(0.4, 0.78 - cur.stage * 0.04);
        const kinds = sky() ? ['fighter', 'fighter', 'carrier', 'weaver'] : ['tank', 'tank', 'turret', 'buggy'];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        cur.ents.push({ x: 50 + Math.random() * (W - 100), y: -30, vx: 0, vy: kind === 'turret' ? 55 : 95 + Math.random() * 60, hp: kind === 'carrier' || kind === 'turret' ? 3 : 1, kind, t: Math.random() * 9, fireT: 1 + Math.random() * 1.6 });
      }
    } else if (!cur.boss && cur.kills >= cur.quota && cur.ents.length === 0) {
      cur.boss = { x: W / 2, y: 96, vx: 70, vy: 0, hp: 34 + cur.stage * 10, kind: 'fortress', t: 0, fireT: 1 };
      cur.msg = '🏯 Fortress boss! Destroy its core!';
    }
    const all = cur.boss ? [...cur.ents, cur.boss] : cur.ents;
    for (const e of all) {
      e.t += dt;
      if (e.kind === 'fortress') {
        e.x += e.vx * dt; if (e.x < 90 || e.x > W - 90) e.vx *= -1;
        e.fireT -= dt;
        if (e.fireT <= 0) {
          e.fireT = 0.85;
          for (const a of [-0.35, 0, 0.35]) cur.shots.push({ x: e.x, y: e.y + 34, vx: Math.sin(a) * 190, vy: 230, foe: true });
        }
      } else {
        e.y += e.vy * dt;
        if (e.kind === 'weaver' || e.kind === 'buggy') e.x += Math.sin(e.t * 3.4) * 130 * dt;
        if (e.kind === 'fighter') e.x += Math.sign(cur.x - e.x) * 42 * dt;
        e.fireT -= dt;
        if (e.fireT <= 0 && e.y > 10 && e.y < H - 160) {
          e.fireT = 1.7 + Math.random();
          const dx = cur.x - e.x, dy = cur.y - e.y, d = Math.hypot(dx, dy) || 1;
          cur.shots.push({ x: e.x, y: e.y + 14, vx: dx / d * 185, vy: dy / d * 185, foe: true });
        }
      }
    }
    cur.ents = cur.ents.filter((e) => e.y < H + 40 && e.hp > 0);
    // shots
    for (const sh of cur.shots) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    cur.shots = cur.shots.filter((sh) => sh.y > -20 && sh.y < H + 20 && sh.x > -20 && sh.x < W + 20);
    for (const sh of cur.shots) {
      if (!sh.foe) {
        for (const e of all) {
          if (e.hp <= 0) continue;
          const r = e.kind === 'fortress' ? 52 : 30;
          if (Math.abs(sh.x - e.x) < r && Math.abs(sh.y - e.y) < r) {
            sh.y = -99; e.hp--;
            if (e.hp <= 0) {
              if (e.kind === 'fortress') { cur.score += 2000; cur.boss = null; nextStage(cur); }
              else {
                cur.kills++; cur.score += e.kind === 'carrier' || e.kind === 'turret' ? 300 : 100; sfx.score();
                if ((e.kind === 'carrier' || e.kind === 'turret') && cur.power < 4) { cur.power++; cur.msg = `⚡ Power up! Shot x${cur.power}`; }
              }
            }
            break;
          }
        }
      } else if (cur.invuln <= 0 && Math.abs(sh.x - cur.x) < 17 && Math.abs(sh.y - cur.y) < 20) {
        sh.y = H + 99; hurt(cur);
      }
    }
    for (const e of all) {
      if (e.hp > 0 && cur.invuln <= 0 && Math.abs(e.x - cur.x) < 34 && Math.abs(e.y - cur.y) < 36) { e.hp = 0; hurt(cur); }
    }
    draw(); sync();
  });
  const hurt = (cur: S) => {
    cur.lives--; cur.power = Math.max(1, cur.power - 1); cur.invuln = 2; sfx.hit();
    cur.msg = cur.lives > 0 ? '💥 Hit! Power down!' : 'Game over — Mu falls… this time.';
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
  };

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current; const isSky = cur.stage % 2 === 0;
    g.fillStyle = isSky ? '#1e3a8a' : '#365314'; g.fillRect(0, 0, W, H);
    if (isSky) {
      g.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 14; i++) { const y = ((i * 97 + cur.scroll * 1.6) % (H + 60)) - 30; g.beginPath(); g.ellipse((i * 173) % W, y, 42, 14, 0, 0, 7); g.fill(); }
    } else {
      g.fillStyle = '#44403c'; g.fillRect(70, 0, W - 140, H);
      g.fillStyle = '#facc15';
      for (let y = -40; y < H; y += 56) g.fillRect(W / 2 - 3, y + (cur.scroll % 56), 6, 30);
      g.font = '30px serif'; g.textAlign = 'center';
      for (let i = 0; i < 8; i++) { const y = ((i * 131 + cur.scroll) % (H + 60)) - 30; g.fillText('🌲', 34, y); g.fillText('🌲', W - 34, y + 40); }
    }
    const emoji: Record<string, string> = { tank: '🛡️', turret: '🗼', buggy: '🛺', fighter: '🛩️', carrier: '🛸', weaver: '🦟', fortress: '🏯' };
    const all = cur.boss ? [...cur.ents, cur.boss] : cur.ents;
    for (const e of all) {
      g.font = e.kind === 'fortress' ? '92px serif' : '40px serif'; g.textAlign = 'center';
      g.fillText(emoji[e.kind] || '👾', e.x, e.y + 14);
      if (e.kind === 'fortress') {
        g.fillStyle = '#ef4444'; g.fillRect(e.x - 60, e.y - 58, 120, 9);
        g.fillStyle = '#4ade80'; g.fillRect(e.x - 60, e.y - 58, 120 * Math.max(0, e.hp) / (34 + cur.stage * 10), 9);
      }
    }
    for (const sh of cur.shots) {
      g.fillStyle = sh.foe ? '#f87171' : '#fde047';
      g.beginPath(); g.arc(sh.x, sh.y, sh.foe ? 5 : 4, 0, 7); g.fill();
    }
    if (!(cur.invuln > 0 && Math.floor(cur.scroll / 6) % 2 === 0)) {
      g.font = '52px serif'; g.textAlign = 'center';
      g.fillText(isSky ? '🚀' : '🏎️', cur.x, cur.y + 18);
    }
    g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.textAlign = 'left';
    g.fillText(isSky ? '☁️ SKY SHIP' : '🛣️ GROUND CAR', 14, 24);
    g.textAlign = 'right';
    g.fillText(cur.boss ? '🏯 BOSS' : `Kills ${cur.kills}/${cur.quota}`, W - 14, 24);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pointer = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    ref.current.drag = { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  };
  return (
    <div data-testid="last-duel-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-lives={s.lives} data-power={s.power}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Stage', s.stage], ['Shot', `x${s.power}`]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-lime-50 px-4 py-2 text-sm font-medium dark:bg-lime-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative mx-auto max-w-[560px] overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full touch-none"
          aria-label="Last Duel game area"
          onPointerDown={(e) => { e.preventDefault(); pointer(e); }}
          onPointerMove={(e) => { if (ref.current.drag) pointer(e); }}
          onPointerUp={() => { ref.current.drag = null; }} onPointerLeave={() => { ref.current.drag = null; }} />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🏎️ Start duel</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again ▶</button>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag · hold Space fire · odd stages ground car, even stages sky ship · carriers/turrets drop power ⚡</p>
    </div>
  );
}
