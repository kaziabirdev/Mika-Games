import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Quartet: run-and-gun platformer. Pick one of four heroes, blast
// robots and turrets across three colony stages, grab the keycard
// from the far platform and reach the exit door. Jetpack pads launch
// you to the high ledges; hearts heal, stars power your blaster.
const W = 720, H = 460;
const HEROES = [
  { name: 'Mary', emoji: '👩‍🚀', color: '#ec4899' },
  { name: 'Joe', emoji: '👨‍🚀', color: '#38bdf8' },
  { name: 'Lee', emoji: '🧑‍🚀', color: '#facc15' },
  { name: 'Edgar', emoji: '👴', color: '#a78bfa' },
];
interface Plat { x: number; y: number; w: number }
interface Foe { x: number; y: number; vx: number; hp: number; kind: string; t: number; baseY: number }
interface Shot { x: number; y: number; vx: number; vy: number; foe: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'won'; hero: number;
  x: number; y: number; vx: number; vy: number; face: number; onGround: boolean; keys: Set<string>;
  plats: Plat[]; foes: Foe[]; shots: Shot[]; stage: number; score: number; kills: number;
  hp: number; lives: number; power: number; hasKey: boolean; keyX: number; keyY: number;
  exitX: number; camX: number; fireCd: number; invuln: number; msg: string; worldW: number;
}
function stageData(stage: number) {
  const worldW = 1500 + stage * 250;
  const plats: Plat[] = [{ x: -40, y: H - 46, w: worldW + 80 }];
  const rows = [H - 150, H - 240, H - 330];
  for (let i = 0; i < 9 + stage * 2; i++) {
    plats.push({ x: 140 + i * ((worldW - 260) / (8 + stage * 2)) + (i % 3) * 26, y: rows[i % 3], w: 128 });
  }
  const foes: Foe[] = [];
  for (let i = 0; i < 6 + stage * 2; i++) {
    const onPlat = i % 3 === 0;
    const p = plats[1 + (i % (plats.length - 1))];
    foes.push({
      x: onPlat ? p.x + 50 : 320 + i * ((worldW - 500) / (5 + stage * 2)),
      y: onPlat ? p.y - 24 : H - 70, vx: (i % 2 ? 1 : -1) * (34 + stage * 7),
      hp: i % 4 === 3 ? 3 : 2, kind: i % 4 === 3 ? 'turret' : i % 3 === 2 ? 'drone' : 'robot',
      t: Math.random() * 3, baseY: onPlat ? p.y - 24 : H - 70,
    });
  }
  const keyPlat = plats[plats.length - 2];
  return { worldW, plats, foes, keyX: keyPlat.x + 60, keyY: keyPlat.y - 34, exitX: worldW - 90 };
}
const fresh = (hero = 0, stage = 1, score = 0, lives = 3): S => {
  const d = stageData(stage);
  return {
    phase: 'play', hero, x: 60, y: H - 90, vx: 0, vy: 0, face: 1, onGround: false, keys: new Set(),
    plats: d.plats, foes: d.foes, shots: [], stage, score, kills: 0, hp: 5, lives, power: 1,
    hasKey: false, keyX: d.keyX, keyY: d.keyY, exitX: d.exitX, camX: 0, fireCd: 0, invuln: 0,
    worldW: d.worldW, msg: `Stage ${stage} — grab the 🪪 keycard up high, then reach the 🚪 exit!`,
  };
};
export default function Quartet() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('quartet');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = (hero = sRef.current.hero) => { sRef.current = fresh(hero); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && sRef.current.phase === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const hurt = (cur: S) => {
    if (cur.invuln > 0) return;
    cur.hp--; cur.invuln = 1.2; sfx.hit();
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); cur.msg = `💀 Colony lost. Final score ${cur.score}.`; }
      else { const keep = fresh(cur.hero, cur.stage, cur.score, cur.lives); keep.kills = cur.kills; sRef.current = keep; cur.msg = keep.msg; }
    } else cur.msg = `💥 Hit! ${cur.hp} HP left.`;
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = cur.keys;
    const left = k.has('arrowleft') || k.has('a'), right = k.has('arrowright') || k.has('d');
    cur.vx = (right ? 235 : 0) - (left ? 235 : 0);
    if (left) cur.face = -1; if (right) cur.face = 1;
    if ((k.has('arrowup') || k.has('w') || k.has(' ')) && cur.onGround) { cur.vy = -560; cur.onGround = false; sfx.click(); }
    cur.vy += 1450 * dt;
    cur.x = Math.max(16, Math.min(cur.worldW - 16, cur.x + cur.vx * dt));
    const prevY = cur.y;
    cur.y += cur.vy * dt;
    cur.onGround = false;
    for (const p of cur.plats) {
      if (cur.x > p.x - 8 && cur.x < p.x + p.w + 8 && prevY + 22 <= p.y + 6 && cur.y + 22 >= p.y && cur.vy >= 0) {
        cur.y = p.y - 22; cur.vy = 0; cur.onGround = true;
      }
    }
    if (cur.y > H + 60) hurt(cur);
    cur.camX = Math.max(0, Math.min(cur.worldW - W, cur.x - W / 2));
    cur.fireCd -= dt; cur.invuln -= dt;
    if ((k.has('x') || k.has('j')) && cur.fireCd <= 0) {
      cur.fireCd = 0.2; sfx.click();
      for (let i = 0; i < cur.power; i++) cur.shots.push({ x: cur.x + cur.face * 20, y: cur.y - 6 + (i - (cur.power - 1) / 2) * 12, vx: cur.face * 520, vy: 0, foe: false });
    }
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'robot') { f.x += f.vx * dt; if (f.t > 2.4) { f.vx *= -1; f.t = 0; } }
      if (f.kind === 'drone') { f.x += Math.sin(f.t * 1.6) * 55 * dt; f.y = f.baseY - 60 + Math.sin(f.t * 3) * 18; }
      if (f.kind !== 'drone' && Math.abs(f.x - cur.x) < 330 && f.t % 1.7 < dt && Math.random() < 0.8) {
        cur.shots.push({ x: f.x, y: f.y - 8, vx: Math.sign(cur.x - f.x) * 240, vy: 0, foe: true });
      }
      if (Math.hypot(f.x - cur.x, f.y - cur.y) < 34) hurt(cur);
    }
    for (const sh of cur.shots) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    cur.shots = cur.shots.filter((sh) => sh.x > cur.camX - 60 && sh.x < cur.camX + W + 60);
    const dead = new Set<Shot>();
    for (const sh of cur.shots) {
      if (sh.foe) { if (Math.hypot(sh.x - cur.x, sh.y - cur.y) < 24) { dead.add(sh); hurt(cur); } continue; }
      for (const f of cur.foes) {
        if (Math.hypot(sh.x - f.x, sh.y - f.y) < 28) {
          dead.add(sh); f.hp--;
          if (f.hp <= 0) { cur.kills++; cur.score += f.kind === 'turret' ? 300 : 200; sfx.eat(); cur.msg = `💥 ${f.kind} down! +${f.kind === 'turret' ? 300 : 200}`; }
          break;
        }
      }
    }
    cur.shots = cur.shots.filter((sh) => !dead.has(sh));
    cur.foes = cur.foes.filter((f) => f.hp > 0);
    if (!cur.hasKey && Math.hypot(cur.x - cur.keyX, cur.y - cur.keyY) < 40) {
      cur.hasKey = true; cur.score += 500; sfx.score(); cur.msg = '🪪 Keycard secured +500! Head right to the 🚪 exit.';
    }
    if (cur.hasKey && Math.abs(cur.x - cur.exitX) < 42 && cur.y > H - 130) {
      cur.score += 1000; sfx.win();
      if (cur.stage >= 3) { cur.phase = 'won'; submit(cur.score); cur.msg = `🏆 Colony liberated! Final score ${cur.score}.`; }
      else { const keep = fresh(cur.hero, cur.stage + 1, cur.score, cur.lives); keep.kills = cur.kills; sRef.current = keep; }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(1, '#312e81');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c7d2fe';
    for (let i = 0; i < 50; i++) g.fillRect(((i * 149 - cur.camX * 0.4) % W + W) % W, (i * 83) % 300, 2, 2);
    g.font = '44px serif'; g.textAlign = 'center';
    g.fillText('🪐', 640, 66);
    for (const p of cur.plats) {
      const x = p.x - cur.camX;
      if (x + p.w < 0 || x > W) continue;
      g.fillStyle = '#475569'; g.fillRect(x, p.y, p.w, 14);
      g.fillStyle = '#94a3b8'; g.fillRect(x, p.y, p.w, 4);
    }
    if (!cur.hasKey) { g.font = '34px serif'; g.fillText('🪪', cur.keyX - cur.camX, cur.keyY + Math.sin(performance.now() / 300) * 4); }
    g.font = '52px serif'; g.fillText('🚪', cur.exitX - cur.camX, H - 58);
    g.font = '34px serif';
    for (const f of cur.foes) g.fillText(f.kind === 'turret' ? '🗼' : f.kind === 'drone' ? '🛸' : '🤖', f.x - cur.camX, f.y + 12);
    for (const sh of cur.shots) { g.fillStyle = sh.foe ? '#f87171' : '#fde68a'; g.beginPath(); g.arc(sh.x - cur.camX, sh.y, 4, 0, Math.PI * 2); g.fill(); }
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      g.font = '42px serif';
      g.fillText(HEROES[cur.hero].emoji, cur.x - cur.camX, cur.y + 16);
      g.fillStyle = HEROES[cur.hero].color; g.fillRect(cur.x - cur.camX + cur.face * 14, cur.y - 4, cur.face * 18, 5);
    }
    // progress bar
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(20, 14, W - 40, 8);
    g.fillStyle = '#22c55e'; g.fillRect(20, 14, (W - 40) * (cur.x / cur.worldW), 8);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const touch = (key: string, down: boolean) => { if (down) sRef.current.keys.add(key); else sRef.current.keys.delete(key); };
  return (
    <div data-testid="quartet-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-progress={Math.round((s.x / s.worldW) * 100)} data-key={s.hasKey ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Stage', `${s.stage}/3`], ['HP', '❤️'.repeat(Math.max(0, s.hp))], ['Lives', s.lives], ['Key', s.hasKey ? '🪪' : '—'], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => start()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Quartet game area" />
        {s.phase === 'ready' && (
          <div className="absolute inset-0 grid place-items-center bg-black/55">
            <div className="text-center">
              <p className="mb-3 font-black text-white">Choose your hero</p>
              <div className="flex gap-2">
                {HEROES.map((h, i) => (
                  <button key={h.name} type="button" className="btn-secondary !px-4 !py-3" onClick={() => start(i)}>{h.emoji} {h.name}</button>
                ))}
              </div>
            </div>
          </div>
        )}
        {(s.phase === 'over' || s.phase === 'won') && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={() => start()}>Play again</button>}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {[['arrowleft', '◀'], ['arrowright', '▶'], ['arrowup', '▲ Jump'], ['x', '🔫 Fire']].map(([key, label]) => (
          <button key={key} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => touch(key, true)} onPointerUp={() => touch(key, false)} onPointerLeave={() => touch(key, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲/Space jump · X fire. The keycard waits on a high platform — climb!</p>
    </div>
  );
}
