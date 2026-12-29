import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Karnov style: strongman platformer across three stages. Fire
// breath, ladders to high ledges, treasure, and a boss at each gate.
const W = 720, H = 460, WORLD = 2600;
interface Enemy { x: number; y: number; vx: number; hp: number; kind: 'dino' | 'bat' | 'skeleton' | 'boss'; baseY: number; shootT: number }
interface Shot { x: number; y: number; vx: number; foe: boolean }
interface Item { x: number; y: number; kind: 'gem' | 'heart' | 'power' | 'boots'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; pvx: number; pvy: number; face: number;
  onGround: boolean; climbing: boolean; cam: number; enemies: Enemy[]; shots: Shot[]; items: Item[];
  score: number; hp: number; lives: number; stage: number; kills: number; power: number; fireCd: number;
  invuln: number; bossSpawned: boolean; keys: Set<string>; touch: number; firing: boolean; msg: string;
}
const PLATS = [
  { x: 300, y: 330, w: 220 }, { x: 650, y: 260, w: 200 }, { x: 1000, y: 330, w: 240 },
  { x: 1400, y: 250, w: 220 }, { x: 1750, y: 330, w: 220 }, { x: 2050, y: 260, w: 200 },
];
const LADDERS = [{ x: 760, y: 260, h: 140 }, { x: 1500, y: 250, h: 150 }, { x: 2140, y: 260, h: 140 }];
function stageSetup(stage: number): Pick<S, 'enemies' | 'items' | 'bossSpawned'> {
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['dino', 'skeleton', 'bat'];
  for (let i = 0; i < 9 + stage * 2; i++) {
    const kind = kinds[i % 3];
    const x = 420 + i * 215;
    enemies.push({ x, y: kind === 'bat' ? 190 + (i % 3) * 40 : 372, vx: (i % 2 ? -1 : 1) * (34 + stage * 6), hp: kind === 'dino' ? 3 : 2, kind, baseY: kind === 'bat' ? 190 + (i % 3) * 40 : 372, shootT: 2 + i * 0.4 });
  }
  const items: Item[] = [
    { x: 400, y: 296, kind: 'gem', taken: false }, { x: 740, y: 226, kind: 'power', taken: false },
    { x: 1100, y: 296, kind: 'gem', taken: false }, { x: 1500, y: 216, kind: 'heart', taken: false },
    { x: 1850, y: 296, kind: 'boots', taken: false }, { x: 2140, y: 226, kind: 'gem', taken: false },
    { x: 1250, y: 372, kind: 'gem', taken: false },
  ];
  return { enemies, items, bossSpawned: false };
}
const fresh = (): S => ({
  phase: 'ready', px: 90, py: 372, pvx: 0, pvy: 0, face: 1, onGround: true, climbing: false, cam: 0,
  shots: [], score: 0, hp: 5, lives: 3, stage: 1, kills: 0, power: 1, fireCd: 0, invuln: 0,
  keys: new Set(), touch: 0, firing: false, msg: 'Run right, breathe fire, climb ladders for treasure — boss at the gate!',
  ...stageSetup(1),
});
export default function Karnov() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('karnov'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'play' && cur.onGround && !cur.climbing) { cur.pvy = -580; cur.onGround = false; sfx.click(); }
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = true;
      if (e.key === 'ArrowUp' && !ref.current.climbing) { /* ladder handled in loop; jump with W */ }
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z') jump();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireCd -= dt;
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    const ladder = LADDERS.find((l) => Math.abs(cur.px - l.x) < 26 && cur.py > l.y - 30 && cur.py < l.y + l.h + 10);
    if (ladder && (k.has('arrowup') || k.has('arrowdown'))) cur.climbing = true;
    if (cur.climbing && ladder) {
      cur.px = ladder.x;
      if (k.has('arrowup')) cur.py -= 150 * dt;
      if (k.has('arrowdown')) cur.py += 150 * dt;
      cur.pvy = 0;
      if (cur.py <= ladder.y - 28) { cur.py = ladder.y - 28; cur.climbing = false; cur.onGround = true; }
      if (cur.py >= 372) { cur.py = 372; cur.climbing = false; cur.onGround = true; }
      if (move) cur.climbing = false;
    } else {
      cur.climbing = false;
      cur.pvx = move * 240;
      if (move) cur.face = Math.sign(move);
      cur.pvy += 1500 * dt;
      const prevY = cur.py;
      cur.px = Math.max(30, Math.min(WORLD - 40, cur.px + cur.pvx * dt));
      cur.py += cur.pvy * dt;
      cur.onGround = false;
      if (cur.py >= 372) { cur.py = 372; cur.pvy = 0; cur.onGround = true; }
      for (const p of PLATS) {
        if (cur.px > p.x - 14 && cur.px < p.x + p.w + 14 && cur.pvy >= 0 && prevY + 28 <= p.y + 4 && cur.py + 28 >= p.y) {
          cur.py = p.y - 28; cur.pvy = 0; cur.onGround = true;
        }
      }
    }
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.px - W * 0.38));
    if (cur.firing && cur.fireCd <= 0) {
      cur.fireCd = 0.22;
      cur.shots.push({ x: cur.px + cur.face * 30, y: cur.py - 6, vx: cur.face * 520, foe: false });
      if (cur.power >= 2) cur.shots.push({ x: cur.px + cur.face * 30, y: cur.py - 26, vx: cur.face * 520, foe: false });
      sfx.click();
    }
    if (!cur.bossSpawned && cur.px > WORLD - 520) {
      cur.bossSpawned = true;
      cur.enemies.push({ x: WORLD - 190, y: 340, vx: -36, hp: 26 + cur.stage * 8, kind: 'boss', baseY: 340, shootT: 1.4 });
      cur.msg = '👹 The gate guardian awakens — breathe fire!'; sfx.over();
    }
    for (const e of cur.enemies) {
      if (e.kind === 'bat') {
        e.x += e.vx * dt; e.y = e.baseY + Math.sin(performance.now() / 320 + e.x / 50) * 34;
        if (Math.abs(e.x - cur.px) < 300) e.x += Math.sign(cur.px - e.x) * 30 * dt;
      } else {
        e.x += e.vx * dt;
        if (e.kind === 'boss') { if (e.x < WORLD - 430 || e.x > WORLD - 130) e.vx *= -1; }
        else if (Math.abs(e.x - cur.px) > 700) { /* idle far away */ }
        else if (Math.random() < dt * 0.4) e.vx *= -1;
      }
      e.shootT -= dt;
      if ((e.kind === 'skeleton' || e.kind === 'boss') && e.shootT <= 0 && Math.abs(e.x - cur.px) < 560) {
        e.shootT = e.kind === 'boss' ? 1.5 : 2.6;
        cur.shots.push({ x: e.x, y: e.y - 10, vx: Math.sign(cur.px - e.x) * 250, foe: true });
        if (e.kind === 'boss') cur.shots.push({ x: e.x, y: e.y - 44, vx: Math.sign(cur.px - e.x) * 250, foe: true });
      }
      if (Math.abs(e.x - cur.px) < (e.kind === 'boss' ? 58 : 40) && Math.abs(e.y - cur.py) < 52 && cur.invuln <= 0) {
        cur.hp -= e.kind === 'boss' ? 2 : 1; cur.invuln = 1.2; sfx.hit();
        cur.msg = `💥 Hit! HP ${Math.max(0, cur.hp)}/5`;
      }
    }
    for (const sh of cur.shots) {
      sh.x += sh.vx * dt;
      if (sh.foe) {
        if (Math.abs(sh.x - cur.px) < 26 && Math.abs(sh.y - cur.py) < 38 && cur.invuln <= 0) {
          sh.x = -99999; cur.hp--; cur.invuln = 1.2; sfx.hit(); cur.msg = `💥 Shot! HP ${Math.max(0, cur.hp)}/5`;
        }
      } else {
        for (const e of cur.enemies) {
          if (Math.abs(sh.x - e.x) < (e.kind === 'boss' ? 52 : 36) && Math.abs(sh.y - e.y) < (e.kind === 'boss' ? 62 : 42)) {
            sh.x = -99999; e.hp -= cur.power >= 3 ? 2 : 1; sfx.eat();
            if (e.hp <= 0) {
              e.x = -99999; cur.kills++;
              const pts = e.kind === 'boss' ? 2000 : e.kind === 'dino' ? 300 : 200;
              cur.score += pts; sfx.score();
              if (e.kind === 'boss') {
                if (cur.stage >= 3) { cur.phase = 'over'; submit(cur.score); cur.msg = `🏆 Karnov triumphs! All stages cleared. Score ${cur.score}.`; sfx.win(); }
                else {
                  cur.stage++; cur.score += 500;
                  Object.assign(cur, stageSetup(cur.stage));
                  cur.px = 90; cur.py = 372; cur.hp = Math.min(5, cur.hp + 2);
                  cur.msg = `🎉 Stage ${cur.stage}! New land, tougher foes. +500`;
                }
              } else cur.msg = `🔥 ${e.kind} roasted +${pts}!`;
            }
            break;
          }
        }
      }
    }
    cur.shots = cur.shots.filter((sh) => Math.abs(sh.x - cur.px) < 900);
    cur.enemies = cur.enemies.filter((e) => e.x > -1000);
    for (const it of cur.items) {
      if (!it.taken && Math.abs(it.x - cur.px) < 38 && Math.abs(it.y - cur.py) < 48) {
        it.taken = true; sfx.score();
        if (it.kind === 'gem') { cur.score += 500; cur.msg = '💎 Treasure +500!'; }
        if (it.kind === 'heart') { cur.hp = Math.min(5, cur.hp + 2); cur.msg = '❤️ Healed +2 HP!'; }
        if (it.kind === 'power') { cur.power = Math.min(3, cur.power + 1); cur.msg = `🔥 Fire breath power ${cur.power}!`; }
        if (it.kind === 'boots') { cur.score += 300; cur.hp = Math.min(5, cur.hp + 1); cur.msg = '🥾 Magic boots +300, +1 HP!'; }
      }
    }
    if (cur.hp <= 0 && cur.phase === 'play') {
      cur.lives--; sfx.over();
      if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `Karnov falls in stage ${cur.stage}. Score ${cur.score}.`; }
      else { cur.hp = 5; cur.px = Math.max(90, cur.px - 260); cur.invuln = 2; cur.msg = `💀 Down! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`; }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, cur.stage === 1 ? '#7dd3fc' : cur.stage === 2 ? '#fda4af' : '#312e81');
    sky.addColorStop(1, cur.stage === 3 ? '#7c2d12' : '#fef3c7');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.font = '44px serif'; g.textAlign = 'center';
    for (let i = 0; i < 7; i++) {
      const x = ((i * 430 - cur.cam * 0.4) % (W + 200) + W + 200) % (W + 200) - 100;
      g.fillText(cur.stage === 3 ? '🌋' : '⛰️', x, 392);
    }
    g.fillStyle = '#92400e'; g.fillRect(0, 400, W, 60);
    g.fillStyle = '#16a34a'; g.fillRect(0, 400, W, 10);
    for (const p of PLATS) {
      g.fillStyle = '#a16207'; g.fillRect(p.x - cur.cam, p.y, p.w, 14);
      g.fillStyle = '#facc15'; g.fillRect(p.x - cur.cam, p.y, p.w, 4);
    }
    g.strokeStyle = '#78350f'; g.lineWidth = 5;
    for (const l of LADDERS) {
      g.beginPath(); g.moveTo(l.x - 14 - cur.cam, l.y); g.lineTo(l.x - 14 - cur.cam, l.y + l.h);
      g.moveTo(l.x + 14 - cur.cam, l.y); g.lineTo(l.x + 14 - cur.cam, l.y + l.h); g.stroke();
      g.lineWidth = 3;
      for (let y = l.y + 12; y < l.y + l.h; y += 22) { g.beginPath(); g.moveTo(l.x - 14 - cur.cam, y); g.lineTo(l.x + 14 - cur.cam, y); g.stroke(); }
      g.lineWidth = 5;
    }
    g.font = '30px serif';
    for (const it of cur.items) if (!it.taken) g.fillText(it.kind === 'gem' ? '💎' : it.kind === 'heart' ? '❤️' : it.kind === 'power' ? '🔥' : '🥾', it.x - cur.cam, it.y + 10);
    // gate
    g.font = '72px serif'; g.fillText('🏯', WORLD - 90 - cur.cam, 392);
    for (const e of cur.enemies) {
      g.font = e.kind === 'boss' ? '84px serif' : '44px serif';
      g.save(); g.translate(e.x - cur.cam, e.y); if (e.vx > 0) g.scale(-1, 1);
      g.fillText(e.kind === 'dino' ? '🦖' : e.kind === 'bat' ? '🦇' : e.kind === 'skeleton' ? '💀' : '👹', 0, 16);
      g.restore();
      if (e.kind === 'boss') {
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(e.x - cur.cam - 55, e.y - 78, 110, 11);
        g.fillStyle = '#ef4444'; g.fillRect(e.x - cur.cam - 55, e.y - 78, 110 * Math.max(0, e.hp / (26 + cur.stage * 8)), 11);
      }
    }
    g.font = '24px serif';
    for (const sh of cur.shots) g.fillText(sh.foe ? '🦴' : '🔥', sh.x - cur.cam, sh.y + 8);
    if (cur.invuln <= 0 || Math.floor(performance.now() / 140) % 2 === 0) {
      g.save(); g.translate(cur.px - cur.cam, cur.py); if (cur.face < 0) g.scale(-1, 1);
      g.font = '52px serif'; g.fillText('🏋️', 0, 20); g.restore();
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 4;
    g.fillText(`Stage ${cur.stage}/3 · ${Math.min(100, Math.floor(cur.px / WORLD * 100))}%`, 16, 28);
    g.textAlign = 'right'; g.fillText(`${'❤️'.repeat(Math.max(0, cur.hp))} · lives ${cur.lives}`, W - 16, 28);
    g.shadowBlur = 0;
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; }, onPointerLeave: () => { ref.current.touch = 0; },
  });
  const progress = Math.min(100, Math.floor(s.px / WORLD * 100));
  return (
    <div data-testid="karnov-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-progress={progress} data-hp={s.hp}>
      <Hud items={[['Score', s.score], ['Stage', `${s.stage}/3`], ['Progress', `${progress}%`], ['🔥 Power', s.power], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" disabled={s.phase !== 'play'} onClick={() => { ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Karnov platformer" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🏋️ Start stage 1</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again ▶</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <button type="button" aria-label="Move left" className="btn-primary !px-7 !py-4 text-lg" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Jump" className="btn-primary !px-7 !py-4 text-lg" onPointerDown={(e) => { e.preventDefault(); jump(); }}>▲ Jump</button>
        <button type="button" aria-label="Fire breath" className="btn-primary !px-7 !py-4 text-lg"
          onPointerDown={(e) => { e.preventDefault(); ref.current.firing = true; }}
          onPointerUp={() => { ref.current.firing = false; }} onPointerLeave={() => { ref.current.firing = false; }}>🔥 Fire</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-7 !py-4 text-lg" {...pad(1)}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · W/Z jump · hold Space/X fire breath · ▲▼ climb ladders · treasure on ledges · boss guards each gate</p>
    </div>
  );
}
