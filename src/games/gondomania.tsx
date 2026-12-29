import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Gondomania style: vertical shooter over a scrolling battlefield.
// Eight-way aimed shot (hold a direction + fire), weapon shops sell
// upgrades for gold dropped by enemies, fortress boss each stage.
const W = 720, H = 460;
interface Enemy { x: number; y: number; vx: number; vy: number; hp: number; kind: 'soldier' | 'tank' | 'heli' | 'boss'; shootT: number; t: number }
interface Shot { x: number; y: number; vx: number; vy: number; foe: boolean }
interface Gold { x: number; y: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'shop'; px: number; py: number; aimX: number; aimY: number;
  enemies: Enemy[]; shots: Shot[]; golds: Gold[]; scroll: number; spawnT: number; quota: number;
  score: number; gold: number; lives: number; stage: number; kills: number; weapon: number; speed: number;
  fireCd: number; invuln: number; keys: Set<string>; touchX: number; touchY: number; firing: boolean; msg: string;
}
const fresh = (): S => ({
  phase: 'ready', px: W / 2, py: H - 80, aimX: 0, aimY: -1, enemies: [], shots: [], golds: [],
  scroll: 0, spawnT: 0.5, quota: 18, score: 0, gold: 0, lives: 3, stage: 1, kills: 0,
  weapon: 1, speed: 1, fireCd: 0, invuln: 0, keys: new Set(), touchX: 0, touchY: 0, firing: false,
  msg: 'Aim in 8 directions and fire! Collect gold, visit the shop between stages.',
});
export default function Gondomania() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('gondomania'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = true;
      if ((ref.current.phase === 'ready' || ref.current.phase === 'over') && e.key === ' ') start();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const buy = (what: 'weapon' | 'speed' | 'life') => {
    const cur = ref.current;
    const cost = what === 'weapon' ? 30 * cur.weapon : what === 'speed' ? 25 * cur.speed : 60;
    if (cur.gold < cost) { cur.msg = `Not enough gold — need ${cost} 🪙.`; sfx.hit(); sync(); return; }
    if (what === 'weapon' && cur.weapon >= 5) return;
    if (what === 'speed' && cur.speed >= 3) return;
    cur.gold -= cost;
    if (what === 'weapon') cur.weapon++;
    if (what === 'speed') cur.speed++;
    if (what === 'life') cur.lives++;
    cur.msg = `Bought ${what}! Gold left ${cur.gold}.`;
    sfx.score(); sync();
  };
  const nextStage = () => {
    const cur = ref.current;
    cur.stage++; cur.quota = 16 + cur.stage * 4; cur.enemies = []; cur.shots = []; cur.phase = 'play';
    cur.msg = `Stage ${cur.stage} — fortress ahead!`;
    sync();
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireCd -= dt; cur.scroll += dt * 90;
    const k = cur.keys;
    const mx = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touchX;
    const my = ((k.has('arrowdown') || k.has('s')) ? 1 : 0) - ((k.has('arrowup') || k.has('w')) ? 1 : 0) + cur.touchY;
    if (mx || my) { const len = Math.hypot(mx, my); cur.aimX = mx / len; cur.aimY = my / len; }
    const spd = 235 + cur.speed * 28;
    cur.px = Math.max(36, Math.min(W - 36, cur.px + mx * spd * dt));
    cur.py = Math.max(120, Math.min(H - 44, cur.py + my * spd * dt));
    if (cur.firing && cur.fireCd <= 0) {
      cur.fireCd = 0.17;
      const base = Math.atan2(cur.aimY, cur.aimX);
      const streams = cur.weapon >= 4 ? [-0.16, 0, 0.16] : cur.weapon >= 2 ? [-0.09, 0.09] : [0];
      for (const off of streams) {
        cur.shots.push({ x: cur.px, y: cur.py - 16, vx: Math.cos(base + off) * 560, vy: Math.sin(base + off) * 560, foe: false });
      }
      sfx.click();
    }
    cur.spawnT -= dt;
    const bossAlive = cur.enemies.some((e) => e.kind === 'boss');
    if (cur.quota > 0 && cur.spawnT <= 0 && cur.enemies.length < 7) {
      cur.spawnT = Math.max(0.65, 1.3 - cur.stage * 0.12); cur.quota--;
      const roll = Math.random();
      const kind: Enemy['kind'] = roll < 0.18 ? 'heli' : roll < 0.45 ? 'tank' : 'soldier';
      cur.enemies.push({
        x: 60 + Math.random() * (W - 120), y: -30, vx: (Math.random() - 0.5) * 70,
        vy: kind === 'heli' ? 95 : kind === 'tank' ? 42 : 66,
        hp: kind === 'tank' ? 5 : kind === 'heli' ? 3 : 1, kind, shootT: 1.6 + Math.random(), t: 0,
      });
    }
    if (cur.quota <= 0 && cur.enemies.length === 0 && !bossAlive && cur.phase === 'play') {
      cur.enemies.push({ x: W / 2, y: -60, vx: 60, vy: 34, hp: 55 + cur.stage * 25, kind: 'boss', shootT: 1.2, t: 0 });
      cur.msg = '🏯 Fortress boss! Aim carefully — it sprays bullets!';
      sfx.over();
    }
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === 'boss') {
        if (e.y < 96) e.y += e.vy * dt;
        else { e.x += e.vx * dt; if (e.x < 130 || e.x > W - 130) e.vx *= -1; }
      } else {
        e.y += e.vy * dt;
        e.x += (e.vx + (e.kind === 'heli' ? Math.sin(e.t * 3.2) * 90 : 0)) * dt;
        if (e.x < 34 || e.x > W - 34) e.vx *= -1;
      }
      e.shootT -= dt;
      if (e.shootT <= 0 && e.y > 0 && e.y < cur.py) {
        e.shootT = e.kind === 'boss' ? 0.95 : 2.9;
        const ang = Math.atan2(cur.py - e.y, cur.px - e.x);
        const shots = e.kind === 'boss' ? [-0.35, -0.17, 0, 0.17, 0.35] : [0];
        for (const off of shots) cur.shots.push({ x: e.x, y: e.y + 16, vx: Math.cos(ang + off) * 185, vy: Math.sin(ang + off) * 185, foe: true });
      }
      if (Math.abs(e.x - cur.px) < 40 && Math.abs(e.y - cur.py) < 42 && cur.invuln <= 0 && e.kind !== 'boss') {
        e.x = -9999; cur.lives--; cur.invuln = 2; sfx.over();
        cur.msg = `💥 Rammed! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`;
        if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `Shot down in stage ${cur.stage}. Score ${cur.score}.`; }
      }
      if (e.y > H + 50) e.x = -9999;
    }
    for (const sh of cur.shots) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      if (sh.foe) {
        if (Math.abs(sh.x - cur.px) < 18 && Math.abs(sh.y - cur.py) < 24 && cur.invuln <= 0) {
          sh.x = -99999; cur.lives--; cur.invuln = 2; sfx.over();
          cur.msg = `💥 Hit! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`;
          if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `Shot down in stage ${cur.stage}. Score ${cur.score}.`; }
        }
      } else {
        for (const e of cur.enemies) {
          const rad = e.kind === 'boss' ? 74 : 32;
          if (Math.abs(sh.x - e.x) < rad && Math.abs(sh.y - e.y) < rad * 0.8) {
            sh.x = -99999; e.hp -= cur.weapon >= 5 ? 2 : 1; sfx.eat();
            if (e.hp <= 0) {
              e.x = -9999; cur.kills++;
              const pts = e.kind === 'boss' ? 3000 : e.kind === 'tank' ? 300 : e.kind === 'heli' ? 250 : 100;
              cur.score += pts; sfx.score();
              const drops = e.kind === 'boss' ? 8 : e.kind === 'tank' ? 3 : 1;
              for (let i = 0; i < drops; i++) cur.golds.push({ x: e.x + (Math.random() - 0.5) * 70, y: e.y + (Math.random() - 0.5) * 40 });
              if (e.kind === 'boss') {
                cur.phase = 'shop'; cur.score += 500;
                cur.msg = `🏯 Fortress destroyed +${pts}! Welcome to the weapon shop.`;
                sfx.win();
              } else cur.msg = `${e.kind} down +${pts} — grab the gold!`;
            }
            break;
          }
        }
      }
    }
    cur.shots = cur.shots.filter((sh) => sh.x > -60 && sh.x < W + 60 && sh.y > -80 && sh.y < H + 60);
    cur.enemies = cur.enemies.filter((e) => e.x > -1000);
    for (const gd of cur.golds) {
      gd.y += 74 * dt;
      if (Math.abs(gd.x - cur.px) < 38 && Math.abs(gd.y - cur.py) < 40) { gd.y = 9999; cur.gold += 5; cur.score += 50; sfx.eat(); }
    }
    cur.golds = cur.golds.filter((gd) => gd.y < H + 30);
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    g.fillStyle = cur.stage % 2 ? '#3f6212' : '#57534e'; g.fillRect(0, 0, W, H);
    g.font = '30px serif'; g.textAlign = 'center';
    for (let i = 0; i < 14; i++) {
      const x = (i * 173) % W;
      const y = ((i * 211 + cur.scroll) % (H + 60)) - 30;
      g.fillText(i % 3 ? '🌲' : '🪨', x, y);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(W / 2 - 46, 0, 92, H);
    g.font = '28px serif';
    for (const gd of cur.golds) g.fillText('🪙', gd.x, gd.y);
    for (const e of cur.enemies) {
      g.font = e.kind === 'boss' ? '104px serif' : '44px serif';
      g.fillText(e.kind === 'boss' ? '🏯' : e.kind === 'tank' ? '🛡️' : e.kind === 'heli' ? '🚁' : '🪖', e.x, e.y + 16);
      if (e.kind === 'tank') { g.font = '30px serif'; g.fillText('💣', e.x, e.y + 14); }
      if (e.kind === 'boss') {
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(e.x - 80, e.y - 74, 160, 12);
        g.fillStyle = '#ef4444'; g.fillRect(e.x - 80, e.y - 74, 160 * Math.max(0, e.hp / (55 + cur.stage * 25)), 12);
      }
    }
    g.font = '20px serif';
    for (const sh of cur.shots) g.fillText(sh.foe ? '🔴' : '🟡', sh.x, sh.y + 7);
    if (cur.invuln <= 0 || Math.floor(performance.now() / 140) % 2 === 0) {
      g.font = '50px serif'; g.fillText('🛩️', cur.px, cur.py + 18);
      g.strokeStyle = '#fde68a'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(cur.px, cur.py - 8);
      g.lineTo(cur.px + cur.aimX * 44, cur.py - 8 + cur.aimY * 44); g.stroke();
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 4;
    g.fillText(`Stage ${cur.stage} · foes left ${cur.quota + cur.enemies.length}`, 16, 28);
    g.textAlign = 'right'; g.fillText(`🪙 ${cur.gold} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 16, 28);
    g.shadowBlur = 0;
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (x: number, y: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touchX = x; ref.current.touchY = y; },
    onPointerUp: () => { ref.current.touchX = 0; ref.current.touchY = 0; },
    onPointerLeave: () => { ref.current.touchX = 0; ref.current.touchY = 0; },
  });
  return (
    <div data-testid="gondomania-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-gold={s.gold} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['🪙 Gold', s.gold], ['🔫 Weapon', s.weapon], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" disabled={s.phase !== 'play'} onClick={() => { ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-lime-50 px-4 py-2 text-sm font-medium dark:bg-lime-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Gondomania battlefield" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>🛩️ Start stage 1</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Play again ▶</button>}
        {s.phase === 'shop' && (
          <div className="absolute inset-0 grid place-items-center bg-black/55 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 text-center shadow-xl dark:bg-neutral-900">
              <h3 className="text-xl font-black">🛒 Weapon Shop</h3>
              <p className="mt-1 text-sm opacity-70">You have 🪙 {s.gold} gold. Upgrades stay for the run!</p>
              <div className="mt-4 grid gap-2">
                <button type="button" className="btn-secondary justify-between" disabled={s.weapon >= 5} onClick={() => buy('weapon')}>
                  <span>🔫 Weapon Lv {s.weapon} → {Math.min(5, s.weapon + 1)}</span><b>{s.weapon >= 5 ? 'MAX' : `${30 * s.weapon} 🪙`}</b>
                </button>
                <button type="button" className="btn-secondary justify-between" disabled={s.speed >= 3} onClick={() => buy('speed')}>
                  <span>💨 Speed Lv {s.speed} → {Math.min(3, s.speed + 1)}</span><b>{s.speed >= 3 ? 'MAX' : `${25 * s.speed} 🪙`}</b>
                </button>
                <button type="button" className="btn-secondary justify-between" onClick={() => buy('life')}>
                  <span>❤️ Extra life (now {s.lives})</span><b>60 🪙</b>
                </button>
                <button type="button" className="btn-primary !py-3" onClick={nextStage}>Next stage ▶</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <button type="button" aria-label="Move left" className="btn-primary !px-6 !py-4 text-lg" {...pad(-1, 0)}>◀</button>
        <button type="button" aria-label="Move up" className="btn-primary !px-6 !py-4 text-lg" {...pad(0, -1)}>▲</button>
        <button type="button" aria-label="Fire" className="btn-primary !px-6 !py-4 text-lg"
          onPointerDown={(e) => { e.preventDefault(); ref.current.firing = true; }}
          onPointerUp={() => { ref.current.firing = false; }} onPointerLeave={() => { ref.current.firing = false; }}>🔫 Fire</button>
        <button type="button" aria-label="Move down" className="btn-primary !px-6 !py-4 text-lg" {...pad(0, 1)}>▼</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-6 !py-4 text-lg" {...pad(1, 0)}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD move + aim (8-way) · hold Space/X fire · gold buys weapon/speed/lives in the shop · fortress boss each stage</p>
    </div>
  );
}
