import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Dragon Buster: Clovis the knight storms the dragon's mountain.
// Slash with your sword (Space) — you can even strike downward in
// mid-air — leap the ledges, slay skeletons, bats and goblins, then
// face the dragon itself and rescue Princess Celia.
const W = 720, H = 460, WORLD = 2700, GROUND = 404;
interface Enemy { x: number; y: number; vx: number; hp: number; kind: 'skeleton' | 'bat' | 'goblin' | 'dragon'; baseY: number; shootT: number }
interface Shot { x: number; y: number; vx: number; vy: number }
interface Item { x: number; y: number; kind: 'heart' | 'gem' | 'sword'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; pvy: number; face: number;
  onGround: boolean; cam: number; enemies: Enemy[]; shots: Shot[]; items: Item[];
  score: number; hp: number; lives: number; stage: number; kills: number; power: number;
  slashCd: number; slashT: number; invuln: number; bossSpawned: boolean;
  keys: Set<string>; touch: number; slashing: boolean; msg: string;
}
const PLATS = [
  { x: 340, y: 322, w: 200 }, { x: 700, y: 248, w: 190 }, { x: 1050, y: 322, w: 220 },
  { x: 1420, y: 242, w: 200 }, { x: 1780, y: 322, w: 220 }, { x: 2120, y: 258, w: 180 },
];
function setup(stage: number): Pick<S, 'enemies' | 'items' | 'bossSpawned'> {
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['skeleton', 'goblin', 'bat'];
  for (let i = 0; i < 10 + stage * 2; i++) {
    const kind = kinds[i % 3];
    enemies.push({
      x: 460 + i * 185, y: kind === 'bat' ? 210 + (i % 3) * 46 : GROUND - 30,
      vx: (i % 2 ? -1 : 1) * (42 + stage * 7), hp: kind === 'skeleton' ? 3 : 2, kind,
      baseY: kind === 'bat' ? 210 + (i % 3) * 46 : GROUND - 30, shootT: 2 + i * 0.35,
    });
  }
  const items: Item[] = [
    { x: 430, y: 288, kind: 'gem', taken: false }, { x: 790, y: 214, kind: 'sword', taken: false },
    { x: 1150, y: 288, kind: 'heart', taken: false }, { x: 1510, y: 208, kind: 'gem', taken: false },
    { x: 1880, y: 288, kind: 'gem', taken: false }, { x: 1300, y: GROUND - 34, kind: 'heart', taken: false },
  ];
  return { enemies, items, bossSpawned: false };
}
const fresh = (): S => ({
  phase: 'ready', px: 90, py: GROUND - 30, pvy: 0, face: 1, onGround: true, cam: 0, shots: [],
  score: 0, hp: 6, lives: 3, stage: 1, kills: 0, power: 1, slashCd: 0, slashT: 0, invuln: 0,
  keys: new Set(), touch: 0, slashing: false,
  msg: '⚔️ Storm the mountain! Space slashes, W jumps — the dragon guards Princess Celia at the summit!',
  ...setup(1),
});
export default function DragonBuster() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('dragon-buster'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'play' && cur.onGround) { cur.pvy = -620; cur.onGround = false; sfx.click(); }
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.slashing = true;
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z' || e.key === 'ArrowUp') jump();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.slashing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.slashCd -= dt; cur.slashT = Math.max(0, cur.slashT - dt);
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.px += move * 255 * dt;
    if (move) cur.face = Math.sign(move);
    cur.px = Math.max(40, Math.min(WORLD - 60, cur.px));
    // gravity + platforms
    cur.pvy += 1650 * dt; cur.py += cur.pvy * dt;
    cur.onGround = false;
    const feet = cur.py + 30;
    if (feet >= GROUND) { cur.py = GROUND - 30; cur.pvy = 0; cur.onGround = true; }
    for (const p of PLATS) {
      if (cur.px > p.x - 16 && cur.px < p.x + p.w + 16 && cur.pvy >= 0 && feet >= p.y && feet - cur.pvy * dt <= p.y + 14) {
        cur.py = p.y - 30; cur.pvy = 0; cur.onGround = true;
      }
    }
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.px - W * 0.38));
    // sword slash arc
    if (cur.slashing && cur.slashCd <= 0) {
      cur.slashCd = 0.36; cur.slashT = 0.2; sfx.click();
      const sx = cur.px + cur.face * 52, sy = cur.py + (cur.onGround ? 0 : 26);
      for (const e of [...cur.enemies]) {
        const range = e.kind === 'dragon' ? 120 : 62;
        if (Math.abs(e.x - sx) < range && Math.abs(e.y - sy) < 72) {
          e.hp -= cur.power; sfx.hit();
          if (e.hp <= 0) {
            cur.enemies = cur.enemies.filter((x) => x !== e);
            cur.kills++;
            if (e.kind === 'dragon') {
              cur.score += 2000; cur.stage++;
              const next = setup(cur.stage);
              cur.enemies = next.enemies; cur.items = next.items; cur.bossSpawned = false; cur.shots = [];
              cur.px = 90; cur.py = GROUND - 30; cur.hp = Math.min(8, cur.hp + 3); cur.invuln = 2;
              cur.msg = `🐉 DRAGON SLAIN! Princess Celia rescued! +2000 — Stage ${cur.stage}, a fiercer dragon awaits!`;
              sfx.win();
            } else {
              cur.score += e.kind === 'skeleton' ? 300 : 200; sfx.score();
              cur.msg = `⚔️ ${e.kind} slain! Kills ${cur.kills}.`;
            }
          }
        }
      }
    }
    // spawn dragon near summit
    if (!cur.bossSpawned && cur.px > WORLD - 620) {
      cur.bossSpawned = true;
      cur.enemies.push({ x: WORLD - 220, y: 250, vx: -46, hp: 14 + cur.stage * 5, kind: 'dragon', baseY: 250, shootT: 1.2 });
      cur.msg = '🐉 THE DRAGON AWAKENS! Slash its head, dodge the fire breath!';
      sfx.over();
    }
    // enemies
    for (const e of cur.enemies) {
      if (e.kind === 'bat') {
        e.x += e.vx * dt; e.y = e.baseY + Math.sin(performance.now() / 380 + e.x / 90) * 26;
        if (Math.abs(e.x - cur.px) < 320) e.vx = Math.sign(cur.px - e.x) * (66 + cur.stage * 6);
      } else if (e.kind === 'dragon') {
        e.x += e.vx * dt; e.y = e.baseY + Math.sin(performance.now() / 520) * 44;
        if (e.x < WORLD - 520 || e.x > WORLD - 130) e.vx = -e.vx;
        e.shootT -= dt;
        if (e.shootT <= 0) {
          e.shootT = Math.max(0.85, 1.7 - cur.stage * 0.15);
          const dir = Math.sign(cur.px - e.x) || -1;
          cur.shots.push({ x: e.x + dir * 60, y: e.y, vx: dir * 265, vy: (cur.py - e.y) * 0.55 });
          sfx.hit();
        }
      } else {
        e.x += e.vx * dt;
        if (Math.abs(e.x - cur.px) < 300) e.vx = Math.sign(cur.px - e.x) * (52 + cur.stage * 7);
        e.y = GROUND - 30;
      }
      const touchR = e.kind === 'dragon' ? 78 : 36;
      if (cur.invuln <= 0 && Math.abs(e.x - cur.px) < touchR && Math.abs(e.y - cur.py) < 52) {
        cur.hp -= e.kind === 'dragon' ? 2 : 1; cur.invuln = 1.6; sfx.hit();
        cur.msg = e.kind === 'dragon' ? '🔥 The dragon mauls you!' : `💥 The ${e.kind} hits you! HP ${Math.max(0, cur.hp)}`;
        if (cur.hp <= 0) {
          cur.lives--;
          if (cur.lives <= 0) {
            cur.phase = 'over'; submit(cur.score); sfx.over();
            cur.msg = `💀 Clovis has fallen. Score ${cur.score}, stage ${cur.stage}, ${cur.kills} kills.`;
          } else { cur.hp = 6; cur.px = Math.max(90, cur.px - 260); cur.invuln = 2.4; cur.msg = `❤️ ${cur.lives} lives left — fight on, knight!`; }
        }
      }
    }
    // dragon fire
    for (const sh of [...cur.shots]) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (Math.abs(sh.x - cur.px) < 30 && Math.abs(sh.y - cur.py) < 44) {
        cur.shots = cur.shots.filter((x) => x !== sh);
        if (cur.invuln <= 0) {
          cur.hp--; cur.invuln = 1.6; sfx.hit(); cur.msg = `🔥 Fire breath burns! HP ${Math.max(0, cur.hp)}`;
          if (cur.hp <= 0) {
            cur.lives--;
            if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); cur.msg = `💀 Clovis has fallen. Score ${cur.score}, stage ${cur.stage}, ${cur.kills} kills.`; }
            else { cur.hp = 6; cur.px = Math.max(90, cur.px - 260); cur.invuln = 2.4; }
          }
        }
      } else if (sh.x < cur.cam - 80 || sh.x > cur.cam + W + 80 || sh.y > H) cur.shots = cur.shots.filter((x) => x !== sh);
    }
    // items
    for (const it of cur.items) {
      if (!it.taken && Math.abs(it.x - cur.px) < 36 && Math.abs(it.y - cur.py) < 52) {
        it.taken = true;
        if (it.kind === 'heart') { cur.hp = Math.min(8, cur.hp + 2); cur.msg = '❤️ Vitality restored!'; }
        if (it.kind === 'gem') { cur.score += 500; cur.msg = '💎 Treasure! +500'; }
        if (it.kind === 'sword') { cur.power = 2; cur.msg = '🗡️ Flame sword! Double slash damage!'; }
        sfx.score();
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#312e81'); grad.addColorStop(0.7, '#7c2d12'); grad.addColorStop(1, '#431407');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    g.fillText('🌕', 650, 48);
    // mountains parallax
    g.fillStyle = 'rgba(30,27,75,0.85)';
    for (let i = 0; i < 6; i++) {
      const mx = ((i * 340 - cur.cam * 0.35) % (W + 340) + W + 340) % (W + 340) - 170;
      g.beginPath(); g.moveTo(mx - 170, GROUND); g.lineTo(mx, 150 + (i % 3) * 40); g.lineTo(mx + 170, GROUND); g.fill();
    }
    // ground + platforms
    g.fillStyle = '#44403c'; g.fillRect(0, GROUND, W, H - GROUND);
    g.fillStyle = '#78716c'; g.fillRect(0, GROUND, W, 6);
    for (const p of PLATS) {
      const x = p.x - cur.cam; if (x + p.w < 0 || x > W) continue;
      g.fillStyle = '#57534e'; g.fillRect(x, p.y, p.w, 14);
      g.fillStyle = '#a8a29e'; g.fillRect(x, p.y, p.w, 4);
    }
    // princess tower at summit
    const tx = WORLD - 110 - cur.cam;
    if (tx > -120 && tx < W + 60) {
      g.fillStyle = '#292524'; g.fillRect(tx, 210, 90, GROUND - 210);
      g.font = '40px serif'; g.fillText('👸', tx + 45, 262);
      g.font = '26px serif'; g.fillText('🏰', tx + 45, 224);
    }
    for (const it of cur.items) {
      if (it.taken) continue;
      const x = it.x - cur.cam; if (x < -40 || x > W + 40) continue;
      g.font = '30px serif';
      g.fillText(it.kind === 'heart' ? '❤️' : it.kind === 'gem' ? '💎' : '🗡️', x, it.y + 10);
    }
    for (const e of cur.enemies) {
      const x = e.x - cur.cam; if (x < -120 || x > W + 120) continue;
      g.font = e.kind === 'dragon' ? '96px serif' : '40px serif'; g.textAlign = 'center';
      g.fillText(e.kind === 'dragon' ? '🐉' : e.kind === 'skeleton' ? '💀' : e.kind === 'bat' ? '🦇' : '👺', x, e.y + (e.kind === 'dragon' ? 34 : 14));
      if (e.kind === 'dragon') {
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - 60, e.y - 78, 120, 12);
        g.fillStyle = '#ef4444'; g.fillRect(x - 60, e.y - 78, 120 * Math.max(0, e.hp) / (14 + cur.stage * 5), 12);
      }
    }
    for (const sh of cur.shots) { g.font = '28px serif'; g.fillText('🔥', sh.x - cur.cam, sh.y + 10); }
    // knight + slash
    const px = cur.px - cur.cam;
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      g.font = '44px serif'; g.textAlign = 'center';
      g.fillText('🛡️', px, cur.py + 16);
      g.font = '30px serif';
      g.fillText(cur.slashT > 0 ? '💥' : '🗡️', px + cur.face * (cur.slashT > 0 ? 52 : 34), cur.py + 2);
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage ${cur.stage} · ${Math.min(100, Math.round(cur.px / WORLD * 100))}% to summit`, 18, 30);
    g.textAlign = 'right';
    g.fillText(`Score ${cur.score} · HP ${Math.max(0, cur.hp)} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 18, 30);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; },
    onPointerLeave: () => { ref.current.touch = 0; },
  });
  return (
    <div data-testid="dragon-buster-board" data-phase={s.phase} data-score={s.score} data-stage={s.stage} data-kills={s.kills} data-hp={Math.max(0, s.hp)} data-progress={Math.min(100, Math.round(s.px / WORLD * 100))}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['HP', Math.max(0, s.hp)], ['Kills', s.kills], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Dragon Buster game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>⚔️ Storm the mountain</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Fight again ▶</button>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        <button type="button" aria-label="Move left" className="btn-primary !px-6 !py-4" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Jump" className="btn-secondary !px-6 !py-4" onPointerDown={(e) => { e.preventDefault(); jump(); }}>▲ Jump</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-6 !py-4" {...pad(1)}>▶</button>
        <button type="button" aria-label="Slash sword" className="btn-primary !px-8 !py-4"
          onPointerDown={(e) => { e.preventDefault(); ref.current.slashing = true; }}
          onPointerUp={() => { ref.current.slashing = false; }}
          onPointerLeave={() => { ref.current.slashing = false; }}>🗡️ Slash</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · W jump · Space sword slash (works mid-air!) · slay the dragon, rescue the princess</p>
    </div>
  );
}
