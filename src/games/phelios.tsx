import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Phelios: Apollo rides the winged horse to rescue Artemis from Typhon.
// Vertical shooter — sword beams widen with power pods, a spirit option
// mirrors your fire, hold X for a piercing Sun Lance. Each stage ends
// with a mythic boss; Artemis calls from the final gate.
const W = 560, H = 640;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; hp: number; t: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const BOSSES = [['🐲', 'Typhon Spawn'], ['🦂', 'Scorpio'], ['🐍', 'Hydra'], ['👹', 'Typhon']] as const;

export default function Phelios() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef({
    phase: 'ready' as 'ready' | 'play' | 'paused' | 'over',
    x: W / 2, y: H - 90, foes: [] as Ent[], bullets: [] as Ent[], shells: [] as Ent[], pickups: [] as Ent[],
    score: 0, lives: 3, stage: 1, kills: 0, quota: 18, power: 1, option: false, boss: null as Ent | null,
    fireT: 0, charge: 0, invuln: 0, spawnT: 0, scroll: 0,
    keys: new Set<string>(), touchMove: null as { x: number; y: number } | null,
    msg: 'Apollo, rescue Artemis! Arrows fly, Space fires, hold X for the Sun Lance.',
  });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('phelios');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const startStage = (stage: number) => {
    const cur = sRef.current;
    cur.stage = stage; cur.quota = 14 + stage * 5; cur.kills = 0; cur.boss = null;
    cur.x = W / 2; cur.y = H - 90; cur.foes = []; cur.bullets = []; cur.shells = []; cur.pickups = [];
    cur.spawnT = 0.5; cur.invuln = 1.2;
    cur.msg = `Stage ${stage} — banish ${cur.quota} monsters. Artemis is calling… 🌙`;
  };
  const start = () => {
    const cur = sRef.current;
    cur.score = 0; cur.lives = 3; cur.power = 1; cur.option = false; cur.keys.clear();
    startStage(1); cur.phase = 'play'; sync();
  };
  const hurt = () => {
    const cur = sRef.current;
    if (cur.invuln > 0) return;
    cur.lives--; cur.power = Math.max(1, cur.power - 1); cur.option = false; sfx.over();
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score);
      cur.msg = `💀 Apollo falls. Score ${cur.score}, stage ${cur.stage}. Artemis still waits…`;
    } else {
      cur.x = W / 2; cur.y = H - 90; cur.invuln = 2.2; cur.shells = [];
      cur.msg = `💥 Struck! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left, power down.`;
    }
  };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      if (e.key === ' ' && (sRef.current.phase === 'ready' || sRef.current.phase === 'over')) start();
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const cur = sRef.current;
      if (k === 'x' && cur.phase === 'play' && cur.charge > 0.35) {
        cur.bullets.push({ x: cur.x, y: cur.y - 34, vx: 0, vy: -820, kind: 'lance', hp: 6, t: 0 });
        beep(1250, 0.16, 'sawtooth', 0.04);
        cur.msg = '☀️ SUN LANCE!';
      }
      if (k === 'x') cur.charge = 0;
      cur.keys.delete(k);
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireT -= dt; cur.scroll += dt * 90;
    if (cur.keys.has('x')) cur.charge = Math.min(1, cur.charge + dt * 1.4);
    let mx = (cur.keys.has('ArrowRight') || cur.keys.has('d') ? 1 : 0) - (cur.keys.has('ArrowLeft') || cur.keys.has('a') ? 1 : 0);
    let my = (cur.keys.has('ArrowDown') || cur.keys.has('s') ? 1 : 0) - (cur.keys.has('ArrowUp') || cur.keys.has('w') ? 1 : 0);
    if (cur.touchMove) { mx = cur.touchMove.x; my = cur.touchMove.y; }
    const ml = Math.hypot(mx, my);
    if (ml > 0.1) { cur.x += (mx / Math.max(1, ml)) * 300 * dt; cur.y += (my / Math.max(1, ml)) * 300 * dt; }
    cur.x = Math.max(30, Math.min(W - 30, cur.x));
    cur.y = Math.max(70, Math.min(H - 44, cur.y));
    // fire
    if ((cur.keys.has(' ') || cur.keys.has('z')) && cur.fireT <= 0) {
      const spreads = cur.power === 1 ? [0] : cur.power === 2 ? [-0.1, 0.1] : cur.power === 3 ? [-0.16, 0, 0.16] : [-0.22, -0.08, 0.08, 0.22];
      for (const sp of spreads) cur.bullets.push({ x: cur.x, y: cur.y - 26, vx: sp * 620, vy: -620, kind: 'b', hp: 1, t: 0 });
      if (cur.option) cur.bullets.push({ x: cur.x - 44, y: cur.y - 6, vx: 0, vy: -620, kind: 'b', hp: 1, t: 0 });
      cur.fireT = 0.17; beep(1040, 0.035, 'square', 0.018);
    }
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    cur.bullets = cur.bullets.filter((b) => b.y > -50 && b.x > -30 && b.x < W + 30);
    // spawning
    cur.spawnT -= dt;
    if (!cur.boss && cur.kills < cur.quota && cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.42, 0.95 - cur.stage * 0.08);
      const roll = Math.random();
      const kind = roll < 0.45 ? 'harpy' : roll < 0.7 ? 'gorgon' : roll < 0.88 ? 'carrier' : 'siren';
      cur.foes.push({ x: rnd(44, W - 44), y: -34, vx: 0, vy: 0, kind, hp: kind === 'carrier' ? 4 : kind === 'gorgon' ? 3 : 1, t: rnd(0, 3) });
    }
    if (!cur.boss && cur.kills >= cur.quota && cur.foes.length === 0) {
      cur.boss = { x: W / 2, y: 104, vx: 70, vy: 0, kind: 'boss', hp: 26 + cur.stage * 12, t: 1.2 };
      cur.msg = `${BOSSES[(cur.stage - 1) % 4][0]} ${BOSSES[(cur.stage - 1) % 4][1]} blocks the way to Artemis!`;
      sfx.over();
    }
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'harpy') { f.y += (118 + cur.stage * 9) * dt; f.x += Math.sin(f.t * 4) * 130 * dt; }
      else if (f.kind === 'gorgon') {
        f.y += 62 * dt;
        if (f.y > 120 && Math.floor(f.t * 1.4) !== Math.floor((f.t - dt) * 1.4)) {
          const dx = cur.x - f.x, dy = cur.y - f.y; const l = Math.hypot(dx, dy) || 1;
          cur.shells.push({ x: f.x, y: f.y + 16, vx: (dx / l) * 215, vy: (dy / l) * 215, kind: 'shell', hp: 1, t: 0 });
        }
      } else if (f.kind === 'carrier') { f.y += 54 * dt; f.x += Math.sin(f.t * 1.6) * 70 * dt; }
      else if (f.kind === 'siren') {
        const dx = cur.x - f.x, dy = cur.y - f.y; const l = Math.hypot(dx, dy) || 1;
        f.x += (dx / l) * 92 * dt; f.y += (dy / l) * 92 * dt;
      }
      f.x = Math.max(28, Math.min(W - 28, f.x));
    }
    cur.foes = cur.foes.filter((f) => f.y < H + 50);
    if (cur.boss) {
      const b = cur.boss;
      b.x += b.vx * dt;
      if (b.x < 80 || b.x > W - 80) b.vx *= -1;
      b.y = 104 + Math.sin(performance.now() / 620) * 22;
      b.t -= dt;
      if (b.t <= 0) {
        b.t = Math.max(0.75, 1.5 - cur.stage * 0.14);
        for (const sp of [-0.32, -0.16, 0, 0.16, 0.32]) {
          const dx = cur.x - b.x, dy = cur.y - b.y; const l = Math.hypot(dx, dy) || 1;
          cur.shells.push({ x: b.x, y: b.y + 34, vx: (dx / l) * 245 + sp * 245, vy: (dy / l) * 245, kind: 'shell', hp: 1, t: 0 });
        }
        beep(260, 0.08, 'square', 0.03);
      }
    }
    for (const sh of cur.shells) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    cur.shells = cur.shells.filter((sh) => sh.y < H + 30 && sh.x > -30 && sh.x < W + 30);
    for (const p of cur.pickups) { p.y += 96 * dt; p.x += Math.sin(performance.now() / 300 + p.t) * 30 * dt; }
    cur.pickups = cur.pickups.filter((p) => p.y < H + 30);
    // bullets vs foes/boss
    const deadFoes = new Set<Ent>(); const deadBullets = new Set<Ent>();
    for (const b of cur.bullets) {
      let consumed = false;
      for (const f of cur.foes) {
        if (Math.hypot(b.x - f.x, b.y - f.y) < 30) {
          f.hp -= b.kind === 'lance' ? 6 : 1;
          if (b.kind !== 'lance') { deadBullets.add(b); consumed = true; }
          if (f.hp <= 0 && !deadFoes.has(f)) {
            deadFoes.add(f); cur.kills++;
            cur.score += f.kind === 'carrier' ? 400 : f.kind === 'gorgon' ? 300 : f.kind === 'siren' ? 250 : 150;
            sfx.eat();
            if (f.kind === 'carrier') cur.pickups.push({ x: f.x, y: f.y, vx: 0, vy: 0, kind: cur.power < 4 ? 'power' : 'option', hp: 1, t: rnd(0, 3) });
            else if (Math.random() < 0.07) cur.pickups.push({ x: f.x, y: f.y, vx: 0, vy: 0, kind: 'life', hp: 1, t: 0 });
          }
          break;
        }
      }
      if (consumed || !cur.boss) continue;
      if (Math.hypot(b.x - cur.boss.x, b.y - cur.boss.y) < 58) {
        cur.boss.hp -= b.kind === 'lance' ? 6 : 1;
        if (b.kind !== 'lance') deadBullets.add(b);
        beep(520, 0.04, 'square', 0.02);
        if (cur.boss.hp <= 0) {
          cur.score += 2000; cur.boss = null; cur.shells = [];
          const rescued = cur.stage % 4 === 0;
          cur.msg = rescued ? '🌙 Artemis is free — for now! A new quest begins…' : `🏆 Boss banished! Stage ${cur.stage + 1} — Artemis is closer…`;
          sfx.win();
          startStage(cur.stage + 1);
          draw(); sync(); return;
        }
      }
    }
    cur.foes = cur.foes.filter((f) => !deadFoes.has(f));
    cur.bullets = cur.bullets.filter((b) => !deadBullets.has(b));
    // pickups
    for (const p of [...cur.pickups]) {
      if (Math.hypot(cur.x - p.x, cur.y - p.y) < 40) {
        cur.pickups = cur.pickups.filter((x) => x !== p);
        if (p.kind === 'power') { cur.power = Math.min(4, cur.power + 1); cur.msg = `⚡ Sword beams widened! Power ${cur.power}/4.`; }
        else if (p.kind === 'option') { cur.option = true; cur.msg = '🕊️ Spirit option joins your fire!'; }
        else { cur.lives++; cur.msg = '❤️ Extra life from Olympus!'; }
        cur.score += 200; sfx.score();
      }
    }
    // player hit
    if (cur.shells.some((sh) => Math.hypot(sh.x - cur.x, sh.y - cur.y) < 24) ||
        cur.foes.some((f) => Math.hypot(f.x - cur.x, f.y - cur.y) < 34) ||
        (cur.boss && Math.hypot(cur.boss.x - cur.x, cur.boss.y - cur.y) < 62)) hurt();
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#312e81'); sky.addColorStop(0.55, '#0369a1'); sky.addColorStop(1, '#f59e0b');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '52px serif'; g.fillText('🌙', W - 62, 58);
    for (let i = 0; i < 7; i++) {
      const y = ((i * 130 + cur.scroll) % (H + 90)) - 45;
      g.font = '40px serif'; g.fillText('☁️', 60 + (i * 83) % (W - 110), y);
    }
    // sea / islands scrolling
    g.fillStyle = 'rgba(8,47,73,0.55)'; g.fillRect(0, H - 120, W, 120);
    for (let i = 0; i < 4; i++) {
      const y = ((i * 190 + cur.scroll * 1.25) % (H + 80)) - 40;
      g.font = '42px serif'; g.fillText('🏝️', 70 + (i * 137) % (W - 130), y);
    }
    for (const p of cur.pickups) { g.font = '30px serif'; g.fillText(p.kind === 'power' ? '⚡' : p.kind === 'option' ? '🕊️' : '❤️', p.x, p.y); }
    for (const f of cur.foes) {
      g.font = '38px serif';
      g.fillText(f.kind === 'harpy' ? '🦅' : f.kind === 'gorgon' ? '🐍' : f.kind === 'carrier' ? '🎁' : '🧜', f.x, f.y);
    }
    if (cur.boss) {
      g.font = '86px serif'; g.fillText(BOSSES[(cur.stage - 1) % 4][0], cur.boss.x, cur.boss.y);
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(cur.boss.x - 75, cur.boss.y - 64, 150, 13);
      g.fillStyle = '#ef4444'; g.fillRect(cur.boss.x - 73, cur.boss.y - 62, 146 * Math.max(0, cur.boss.hp) / (26 + cur.stage * 12), 9);
      g.fillStyle = '#fff'; g.font = '900 14px sans-serif';
      g.fillText(BOSSES[(cur.stage - 1) % 4][1], cur.boss.x, cur.boss.y - 80);
    }
    for (const b of cur.bullets) {
      if (b.kind === 'lance') { g.fillStyle = '#fde68a'; g.fillRect(b.x - 5, b.y - 34, 10, 58); }
      else { g.fillStyle = '#fef08a'; g.beginPath(); g.arc(b.x, b.y, 5, 0, 7); g.fill(); }
    }
    g.fillStyle = '#f472b6';
    for (const sh of cur.shells) { g.beginPath(); g.arc(sh.x, sh.y, 6, 0, 7); g.fill(); }
    if (cur.phase === 'play' || cur.phase === 'paused') {
      if (cur.invuln <= 0 || Math.floor(performance.now() / 110) % 2 === 0) {
        g.font = '50px serif'; g.fillText('🏇', cur.x, cur.y);
        g.font = '26px serif'; g.fillText('☀️', cur.x, cur.y - 34);
        if (cur.option) { g.font = '30px serif'; g.fillText('🕊️', cur.x - 44, cur.y + 8); }
      }
      if (cur.charge > 0.03) {
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(cur.x - 42, cur.y + 34, 84, 10);
        g.fillStyle = cur.charge > 0.35 ? '#facc15' : '#93c5fd';
        g.fillRect(cur.x - 40, cur.y + 36, 80 * cur.charge, 6);
      }
    }
    if (cur.phase === 'ready' || cur.phase === 'over') {
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = '900 42px sans-serif';
      g.fillText(cur.phase === 'ready' ? '☀️ PHELIOS' : 'APOLLO FALLS', W / 2, H / 2 - 26);
      g.font = '600 18px sans-serif';
      g.fillText(cur.phase === 'ready' ? 'Rescue Artemis from Typhon!' : `Score ${cur.score} · Stage ${cur.stage}`, W / 2, H / 2 + 16);
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const btn = (label: string, v: { x: number; y: number } | null, key?: string) => (
    <button type="button" aria-label={label} className="btn-secondary !px-4 !py-3"
      onPointerDown={(e) => { e.preventDefault(); if (key) sRef.current.keys.add(key); else sRef.current.touchMove = v; }}
      onPointerUp={() => { if (key) { const ev = new KeyboardEvent('keyup', { key }); window.dispatchEvent(ev); } else sRef.current.touchMove = null; }}
      onPointerLeave={() => { if (!key) sRef.current.touchMove = null; }}
      onPointerCancel={() => { if (!key) sRef.current.touchMove = null; }}>{label}</button>
  );
  return (
    <div data-testid="phelios-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-power={s.power} data-lives={s.lives} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['Banished', `${s.kills}/${s.quota}`], ['Power', `${s.power}/4`], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative mx-auto max-w-[560px] overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Phelios game area" />
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary absolute left-1/2 top-[58%] -translate-x-1/2 !px-8 !py-3" onClick={start}>{s.phase === 'ready' ? '▶ Ride, Apollo' : 'Ride again ▶'}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {btn('◀', { x: -1, y: 0 })}{btn('▲', { x: 0, y: -1 })}{btn('▼', { x: 0, y: 1 })}{btn('▶', { x: 1, y: 0 })}
        {btn('🔥 Fire', null, ' ')}{btn('☀️ Lance (hold)', null, 'x')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · Space/Z sword beams · hold & release X for the piercing Sun Lance. Carriers drop ⚡ power!</p>
    </div>
  );
}
