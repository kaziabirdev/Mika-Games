import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Tiger Road: Lee Wong, warrior monk of the Ohrin Temple, fights
// through the bamboo forest to free the kidnapped children. His axe
// flies out and returns like a boomerang (Space), and his training
// lets him double-jump (W twice). Tigers, ninjas and archers block
// the road — and a warlord waits at the temple gate.
const W = 720, H = 460, WORLD = 2700, GROUND = 404;
interface Enemy { x: number; y: number; vx: number; hp: number; kind: 'tiger' | 'ninja' | 'archer' | 'warlord'; shootT: number }
interface Shot { x: number; y: number; vx: number }
interface Item { x: number; y: number; kind: 'heart' | 'scroll' | 'gem'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; pvy: number; face: number;
  onGround: boolean; jumps: number; cam: number; enemies: Enemy[]; shots: Shot[]; items: Item[];
  axe: { x: number; y: number; vx: number; out: boolean } | null;
  score: number; hp: number; lives: number; stage: number; kills: number; power: number;
  axeCd: number; invuln: number; bossSpawned: boolean;
  keys: Set<string>; touch: number; throwing: boolean; msg: string;
}
const PLATS = [
  { x: 320, y: 320, w: 210 }, { x: 680, y: 246, w: 190 }, { x: 1030, y: 320, w: 220 },
  { x: 1400, y: 240, w: 200 }, { x: 1760, y: 320, w: 220 }, { x: 2100, y: 256, w: 180 },
];
function setup(stage: number): Pick<S, 'enemies' | 'items' | 'bossSpawned'> {
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['tiger', 'ninja', 'archer'];
  for (let i = 0; i < 10 + stage * 2; i++) {
    const kind = kinds[i % 3];
    enemies.push({
      x: 470 + i * 182, y: GROUND - 28,
      vx: (i % 2 ? -1 : 1) * (kind === 'tiger' ? 86 : 46) * (1 + stage * 0.08),
      hp: kind === 'tiger' ? 2 : 3, kind, shootT: 1.6 + i * 0.4,
    });
  }
  const items: Item[] = [
    { x: 420, y: 286, kind: 'gem', taken: false }, { x: 770, y: 212, kind: 'scroll', taken: false },
    { x: 1140, y: 286, kind: 'heart', taken: false }, { x: 1490, y: 206, kind: 'gem', taken: false },
    { x: 1860, y: 286, kind: 'heart', taken: false }, { x: 1280, y: GROUND - 34, kind: 'gem', taken: false },
  ];
  return { enemies, items, bossSpawned: false };
}
const fresh = (): S => ({
  phase: 'ready', px: 90, py: GROUND - 28, pvy: 0, face: 1, onGround: true, jumps: 0, cam: 0,
  shots: [], axe: null, score: 0, hp: 6, lives: 3, stage: 1, kills: 0, power: 1,
  axeCd: 0, invuln: 0, keys: new Set(), touch: 0, throwing: false,
  msg: '🐯 The Tiger Road! Space throws your boomerang axe, W jumps — press W again mid-air to double-jump!',
  ...setup(1),
});
export default function TigerRoad() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('tiger-road'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase !== 'play') return;
    if (cur.onGround) { cur.pvy = -600; cur.onGround = false; cur.jumps = 1; sfx.click(); }
    else if (cur.jumps < 2) { cur.pvy = -540; cur.jumps = 2; sfx.score(); cur.msg = '🌀 Double jump!'; }
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.throwing = true;
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z' || e.key === 'ArrowUp') jump();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.throwing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const hurt = (cur: S, dmg: number, why: string) => {
    if (cur.invuln > 0 || cur.phase !== 'play') return;
    cur.hp -= dmg; cur.invuln = 1.6; sfx.hit(); cur.msg = why;
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) {
        cur.phase = 'over'; submit(cur.score); sfx.over();
        cur.msg = `💀 Lee Wong has fallen. Score ${cur.score}, stage ${cur.stage}, ${cur.kills} kills.`;
      } else { cur.hp = 6; cur.px = Math.max(90, cur.px - 260); cur.invuln = 2.4; cur.msg = `❤️ ${cur.lives} lives left — the temple children are counting on you!`; }
    }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.axeCd -= dt;
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.px += move * 262 * dt;
    if (move) cur.face = Math.sign(move);
    cur.px = Math.max(40, Math.min(WORLD - 60, cur.px));
    cur.pvy += 1650 * dt; cur.py += cur.pvy * dt;
    cur.onGround = false;
    const feet = cur.py + 28;
    if (feet >= GROUND) { cur.py = GROUND - 28; cur.pvy = 0; cur.onGround = true; cur.jumps = 0; }
    for (const p of PLATS) {
      if (cur.px > p.x - 16 && cur.px < p.x + p.w + 16 && cur.pvy >= 0 && feet >= p.y && feet - cur.pvy * dt <= p.y + 14) {
        cur.py = p.y - 28; cur.pvy = 0; cur.onGround = true; cur.jumps = 0;
      }
    }
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.px - W * 0.38));
    // boomerang axe
    if (cur.throwing && !cur.axe && cur.axeCd <= 0) {
      cur.axe = { x: cur.px + cur.face * 30, y: cur.py, vx: cur.face * 560, out: true };
      cur.axeCd = 0.25; sfx.click();
    }
    if (cur.axe) {
      const axe = cur.axe;
      if (axe.out) {
        axe.x += axe.vx * dt;
        if (Math.abs(axe.x - cur.px) > 330) axe.out = false;
      } else {
        const dir = Math.sign(cur.px - axe.x) || 1;
        axe.x += dir * 620 * dt;
        axe.y += (cur.py - axe.y) * dt * 7;
        if (Math.abs(axe.x - cur.px) < 30 && Math.abs(axe.y - cur.py) < 44) cur.axe = null;
      }
      if (cur.axe) {
        for (const e of [...cur.enemies]) {
          const range = e.kind === 'warlord' ? 76 : 48;
          if (Math.abs(e.x - axe.x) < range && Math.abs(e.y - axe.y) < 62) {
            e.hp -= cur.power; axe.out = false; sfx.hit();
            if (e.hp <= 0) {
              cur.enemies = cur.enemies.filter((x) => x !== e);
              cur.kills++;
              if (e.kind === 'warlord') {
                cur.score += 2000; cur.stage++;
                const next = setup(cur.stage);
                cur.enemies = next.enemies; cur.items = next.items; cur.bossSpawned = false; cur.shots = [];
                cur.px = 90; cur.py = GROUND - 28; cur.hp = Math.min(8, cur.hp + 3); cur.invuln = 2;
                cur.msg = `🏯 WARLORD DEFEATED! The children are free! +2000 — Stage ${cur.stage} of the Tiger Road!`;
                sfx.win();
              } else {
                cur.score += e.kind === 'tiger' ? 300 : 200; sfx.score();
                cur.msg = `🪓 ${e.kind} defeated! Kills ${cur.kills}.`;
              }
            }
            break;
          }
        }
      }
    }
    // spawn warlord at temple gate
    if (!cur.bossSpawned && cur.px > WORLD - 640) {
      cur.bossSpawned = true;
      cur.enemies.push({ x: WORLD - 240, y: GROUND - 28, vx: -72, hp: 16 + cur.stage * 5, kind: 'warlord', shootT: 1.4 });
      cur.msg = '👹 THE WARLORD blocks the temple gate! Your axe must fly true!';
      sfx.over();
    }
    for (const e of cur.enemies) {
      if (e.kind === 'archer') {
        if (Math.abs(e.x - cur.px) > 340) e.x += Math.sign(cur.px - e.x) * 40 * dt;
        e.shootT -= dt;
        if (e.shootT <= 0 && Math.abs(e.x - cur.px) < 560) {
          e.shootT = 2.1;
          cur.shots.push({ x: e.x, y: e.y - 6, vx: Math.sign(cur.px - e.x) * 300 });
        }
      } else if (e.kind === 'warlord') {
        e.x += e.vx * dt;
        if (e.x < WORLD - 560 || e.x > WORLD - 150) e.vx = -e.vx;
        e.shootT -= dt;
        if (e.shootT <= 0) {
          e.shootT = Math.max(0.9, 1.8 - cur.stage * 0.15);
          cur.shots.push({ x: e.x, y: e.y - 10, vx: Math.sign(cur.px - e.x) * 330 });
          sfx.hit();
        }
      } else {
        e.x += e.vx * dt;
        if (Math.abs(e.x - cur.px) < 340) e.vx = Math.sign(cur.px - e.x) * (e.kind === 'tiger' ? 104 : 62) * (1 + cur.stage * 0.07);
      }
      const touchR = e.kind === 'warlord' ? 62 : 36;
      if (Math.abs(e.x - cur.px) < touchR && Math.abs(e.y - cur.py) < 50)
        hurt(cur, e.kind === 'warlord' ? 2 : 1, e.kind === 'tiger' ? '🐯 The tiger mauls you!' : `💥 The ${e.kind} strikes! HP ${Math.max(0, cur.hp - 1)}`);
    }
    for (const sh of [...cur.shots]) {
      sh.x += sh.vx * dt;
      if (Math.abs(sh.x - cur.px) < 28 && Math.abs(sh.y - cur.py) < 44) {
        cur.shots = cur.shots.filter((x) => x !== sh);
        hurt(cur, 1, `🏹 An arrow hits! HP ${Math.max(0, cur.hp - 1)}`);
      } else if (sh.x < cur.cam - 80 || sh.x > cur.cam + W + 80) cur.shots = cur.shots.filter((x) => x !== sh);
    }
    for (const it of cur.items) {
      if (!it.taken && Math.abs(it.x - cur.px) < 36 && Math.abs(it.y - cur.py) < 52) {
        it.taken = true;
        if (it.kind === 'heart') { cur.hp = Math.min(8, cur.hp + 2); cur.msg = '❤️ Vitality restored!'; }
        if (it.kind === 'gem') { cur.score += 500; cur.msg = '💎 Temple treasure! +500'; }
        if (it.kind === 'scroll') { cur.power = 2; cur.msg = '📜 Scroll of power! Axe damage doubled!'; }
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
    grad.addColorStop(0, '#052e16'); grad.addColorStop(1, '#14532d');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    // bamboo parallax
    for (let i = 0; i < 14; i++) {
      const bx = ((i * 130 - cur.cam * 0.5) % (W + 130) + W + 130) % (W + 130) - 65;
      g.fillStyle = i % 2 ? '#166534' : '#15803d';
      g.fillRect(bx, 60 + (i % 3) * 26, 13, GROUND - 60);
      g.fillStyle = 'rgba(187,247,208,0.7)';
      for (let y = 110 + (i % 3) * 26; y < GROUND; y += 74) g.fillRect(bx, y, 13, 5);
    }
    g.font = '30px serif'; g.textAlign = 'center';
    g.fillText('🌕', 656, 48);
    g.fillStyle = '#3f2d1d'; g.fillRect(0, GROUND, W, H - GROUND);
    g.fillStyle = '#65a30d'; g.fillRect(0, GROUND, W, 6);
    for (const p of PLATS) {
      const x = p.x - cur.cam; if (x + p.w < 0 || x > W) continue;
      g.fillStyle = '#854d0e'; g.fillRect(x, p.y, p.w, 13);
      g.fillStyle = '#a16207'; g.fillRect(x, p.y, p.w, 4);
    }
    const tx = WORLD - 120 - cur.cam;
    if (tx > -140 && tx < W + 60) {
      g.font = '64px serif'; g.fillText('⛩️', tx + 50, GROUND - 90);
      g.font = '34px serif'; g.fillText('🧒', tx + 50, GROUND - 12);
    }
    for (const it of cur.items) {
      if (it.taken) continue;
      const x = it.x - cur.cam; if (x < -40 || x > W + 40) continue;
      g.font = '30px serif';
      g.fillText(it.kind === 'heart' ? '❤️' : it.kind === 'gem' ? '💎' : '📜', x, it.y + 10);
    }
    for (const e of cur.enemies) {
      const x = e.x - cur.cam; if (x < -120 || x > W + 120) continue;
      g.font = e.kind === 'warlord' ? '72px serif' : '42px serif'; g.textAlign = 'center';
      g.fillText(e.kind === 'warlord' ? '👹' : e.kind === 'tiger' ? '🐯' : e.kind === 'ninja' ? '🥷' : '🏹', x, e.y + 16);
      if (e.kind === 'warlord') {
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - 55, e.y - 72, 110, 12);
        g.fillStyle = '#ef4444'; g.fillRect(x - 55, e.y - 72, 110 * Math.max(0, e.hp) / (16 + cur.stage * 5), 12);
      }
    }
    for (const sh of cur.shots) { g.font = '22px serif'; g.fillText('➶', sh.x - cur.cam, sh.y + 8); }
    if (cur.axe) {
      g.save(); g.translate(cur.axe.x - cur.cam, cur.axe.y);
      g.rotate(performance.now() / 60);
      g.font = '32px serif'; g.textAlign = 'center'; g.fillText('🪓', 0, 11);
      g.restore();
    }
    const px = cur.px - cur.cam;
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      g.font = '44px serif'; g.textAlign = 'center';
      g.fillText('🥋', px, cur.py + 16);
      g.font = '26px serif'; g.fillText('🧑‍🦲', px, cur.py - 20);
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage ${cur.stage} · ${Math.min(100, Math.round(cur.px / WORLD * 100))}% of the road`, 18, 30);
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
    <div data-testid="tiger-road-board" data-phase={s.phase} data-score={s.score} data-stage={s.stage} data-kills={s.kills} data-hp={Math.max(0, s.hp)} data-progress={Math.min(100, Math.round(s.px / WORLD * 100))}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['HP', Math.max(0, s.hp)], ['Kills', s.kills], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Tiger Road game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🐯 Walk the Tiger Road</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Fight again ▶</button>}
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        <button type="button" aria-label="Move left" className="btn-primary !px-6 !py-4" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Jump" className="btn-secondary !px-6 !py-4" onPointerDown={(e) => { e.preventDefault(); jump(); }}>▲ Jump ×2</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-6 !py-4" {...pad(1)}>▶</button>
        <button type="button" aria-label="Throw axe" className="btn-primary !px-8 !py-4"
          onPointerDown={(e) => { e.preventDefault(); ref.current.throwing = true; }}
          onPointerUp={() => { ref.current.throwing = false; }}
          onPointerLeave={() => { ref.current.throwing = false; }}>🪓 Axe</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · W jump, W again = double jump · Space boomerang axe · defeat the warlord, free the children</p>
    </div>
  );
}
