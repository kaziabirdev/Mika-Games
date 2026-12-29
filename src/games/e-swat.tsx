import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// E-SWAT: run-and-gun police action. Clear each district's crime quota,
// grab the E-SWAT armour suit for a triple cannon and jetpack hops, then
// take down the crime boss. Civilians cross the street — do not shoot!
const W = 720, H = 440, GROUND = 384;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; hp: number; t: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export default function ESwat() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef({
    phase: 'ready' as 'ready' | 'play' | 'paused' | 'over',
    x: 90, y: GROUND, vy: 0, facing: 1, onGround: true, crouch: false, armor: false, jetFuel: 100,
    foes: [] as Ent[], bullets: [] as Ent[], shells: [] as Ent[], pickups: [] as Ent[],
    score: 0, lives: 3, hp: 5, stage: 1, kills: 0, quota: 8, boss: false, fireT: 0, invuln: 0, spawnT: 0, progress: 0,
    keys: new Set<string>(), touch: new Set<string>(),
    msg: 'Patrol the district — arrest the crime wave, protect civilians!',
  });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('e-swat');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const startStage = (stage: number) => {
    const cur = sRef.current;
    cur.stage = stage; cur.quota = 7 + stage * 2; cur.kills = 0; cur.boss = false;
    cur.x = 90; cur.y = GROUND; cur.vy = 0; cur.facing = 1; cur.hp = Math.min(5, cur.hp + 2);
    cur.foes = []; cur.bullets = []; cur.shells = []; cur.spawnT = 0.4; cur.progress = 0;
    cur.pickups = [{ x: 520, y: GROUND - 18, vx: 0, vy: 0, kind: 'armor', hp: 1, t: 0 }];
    cur.msg = `District ${stage} — neutralise ${cur.quota} criminals. Grab the 🦾 E-SWAT armour!`;
  };
  const start = () => {
    const cur = sRef.current;
    cur.score = 0; cur.lives = 3; cur.hp = 5; cur.armor = false; cur.jetFuel = 100;
    cur.keys.clear(); cur.touch.clear();
    startStage(1); cur.phase = 'play'; sync();
  };
  const hurt = (dmg: number) => {
    const cur = sRef.current;
    if (cur.invuln > 0) return;
    cur.hp -= dmg; cur.invuln = 0.9; sfx.hit();
    if (cur.hp <= 0) {
      cur.lives--; cur.armor = false;
      if (cur.lives <= 0) {
        cur.phase = 'over'; submit(cur.score);
        cur.msg = `🚨 Officer down. Score ${cur.score}, district ${cur.stage}.`;
        sfx.over();
      } else {
        cur.hp = 5; cur.x = 90; cur.invuln = 2;
        cur.msg = `🚑 Patched up! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left, armour lost.`;
      }
    }
  };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!e.repeat && (k === 'ArrowUp' || k === 'w' || k === ' ')) {
        const cur = sRef.current;
        if (cur.phase === 'ready' || cur.phase === 'over') start();
        else if (cur.phase === 'play' && cur.onGround) { cur.vy = -560; cur.onGround = false; beep(420, 0.07, 'sine', 0.03); }
      }
      sRef.current.keys.add(k);
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const keys = new Set([...cur.keys, ...cur.touch]);
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireT -= dt;
    cur.crouch = keys.has('ArrowDown') || keys.has('s');
    const mx = (keys.has('ArrowRight') || keys.has('d') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('a') ? 1 : 0);
    if (mx && !cur.crouch) { cur.facing = mx; cur.x += mx * 250 * dt; cur.progress = Math.min(100, cur.progress + dt * 2.2); }
    cur.x = Math.max(34, Math.min(W - 34, cur.x));
    // jetpack with armour: hold jump in air
    if (!cur.onGround && cur.armor && (keys.has('ArrowUp') || keys.has('w') || keys.has(' ')) && cur.jetFuel > 0) {
      cur.vy = Math.max(-240, cur.vy - 1500 * dt);
      cur.jetFuel = Math.max(0, cur.jetFuel - 46 * dt);
      beep(180, 0.04, 'sawtooth', 0.015);
    } else cur.jetFuel = Math.min(100, cur.jetFuel + 26 * dt);
    cur.vy += 1450 * dt;
    cur.y += cur.vy * dt;
    if (cur.y >= GROUND) { cur.y = GROUND; cur.vy = 0; cur.onGround = true; }
    // fire
    if ((keys.has('x') || keys.has('z')) && cur.fireT <= 0) {
      const by = cur.y - (cur.crouch ? 26 : 44);
      const spreads = cur.armor ? [-0.14, 0, 0.14] : [0];
      for (const sp of spreads) cur.bullets.push({ x: cur.x + cur.facing * 24, y: by, vx: cur.facing * 620, vy: sp * 620, kind: 'b', hp: 1, t: 0 });
      cur.fireT = cur.armor ? 0.2 : 0.26;
      beep(cur.armor ? 980 : 720, 0.04, 'square', 0.022);
    }
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    cur.bullets = cur.bullets.filter((b) => b.x > -20 && b.x < W + 20 && b.y > 0 && b.y < GROUND + 10);
    // spawning
    cur.spawnT -= dt;
    const criminalsLeft = cur.quota - cur.kills;
    if (!cur.boss && criminalsLeft > 0 && cur.foes.filter((f) => f.kind !== 'civilian').length < 3 && cur.spawnT <= 0) {
      cur.spawnT = rnd(0.8, 1.5);
      const side = Math.random() < 0.75 ? 1 : -1;
      const roll = Math.random();
      const kind = roll < 0.42 ? 'thug' : roll < 0.68 ? 'gunman' : roll < 0.84 ? 'biker' : 'civilian';
      cur.foes.push({
        x: side > 0 ? W + 30 : -30, y: kind === 'biker' ? GROUND : GROUND,
        vx: 0, vy: 0, kind, hp: kind === 'biker' ? 3 : kind === 'gunman' ? 2 : 1, t: rnd(0.8, 1.8),
      });
    }
    if (!cur.boss && criminalsLeft <= 0 && !cur.foes.some((f) => f.kind !== 'civilian')) {
      cur.boss = true;
      cur.foes.push({ x: W - 90, y: GROUND, vx: 0, vy: 0, kind: 'boss', hp: 14 + cur.stage * 4, t: 1 });
      cur.msg = '👹 The crime boss is here — take him down, officer!';
      sfx.over();
    }
    for (const f of cur.foes) {
      f.t -= dt;
      const dx = cur.x - f.x;
      if (f.kind === 'thug') { if (Math.abs(dx) > 44) f.x += Math.sign(dx) * (86 + cur.stage * 6) * dt; else if (f.t <= 0) { f.t = 0.9; hurt(1); } }
      else if (f.kind === 'gunman') {
        if (Math.abs(dx) > 300) f.x += Math.sign(dx) * 78 * dt;
        else if (Math.abs(dx) < 190) f.x -= Math.sign(dx) * 60 * dt;
        if (f.t <= 0 && Math.abs(dx) < 520) {
          f.t = rnd(1.5, 2.3);
          const dy = (cur.y - 40) - (f.y - 44); const l = Math.hypot(dx, dy) || 1;
          cur.shells.push({ x: f.x, y: f.y - 44, vx: (dx / l) * 330, vy: (dy / l) * 330, kind: 'shell', hp: 1, t: 0 });
          beep(300, 0.05, 'square', 0.02);
        }
      } else if (f.kind === 'biker') {
        f.x += (f.x > cur.x ? -1 : 1) * 235 * dt;
        if (Math.abs(dx) < 40 && Math.abs(cur.y - GROUND) < 30) hurt(1);
        if (f.x < -60) f.x = W + 60; if (f.x > W + 60) f.x = -60;
      } else if (f.kind === 'civilian') {
        f.x += (f.x > W / 2 ? -1 : 1) * 62 * dt;
      } else if (f.kind === 'boss') {
        if (Math.abs(dx) > 260) f.x += Math.sign(dx) * 66 * dt;
        if (f.t <= 0) {
          f.t = rnd(1.1, 1.7);
          for (const sp of [-0.18, 0, 0.18]) {
            const dy = (cur.y - 40) - (f.y - 60); const l = Math.hypot(dx, dy) || 1;
            cur.shells.push({ x: f.x, y: f.y - 60, vx: (dx / l) * 310, vy: (dy / l) * 310 + sp * 310, kind: 'shell', hp: 1, t: 0 });
          }
          beep(240, 0.07, 'square', 0.03);
        }
      }
    }
    cur.foes = cur.foes.filter((f) => f.kind !== 'civilian' || (f.x > -50 && f.x < W + 50));
    for (const sh of cur.shells) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    cur.shells = cur.shells.filter((sh) => sh.x > -20 && sh.x < W + 20 && sh.y < GROUND + 16);
    // bullets vs foes
    const deadFoes = new Set<Ent>(); const deadBullets = new Set<Ent>();
    for (const b of cur.bullets) {
      for (const f of cur.foes) {
        const fy = f.y - (f.kind === 'boss' ? 52 : 38);
        if (Math.abs(b.x - f.x) < 26 && Math.abs(b.y - fy) < 46) {
          deadBullets.add(b);
          if (f.kind === 'civilian') {
            deadFoes.add(f); cur.score = Math.max(0, cur.score - 300);
            cur.msg = '🚨 You shot a civilian! −300. Check your targets!'; sfx.hit();
          } else {
            f.hp--;
            if (f.hp <= 0) {
              deadFoes.add(f);
              if (f.kind === 'boss') {
                cur.score += 1000; cur.armor = true; cur.jetFuel = 100;
                cur.msg = `🏆 Boss arrested! District ${cur.stage} clear. Armour suit refitted!`;
                sfx.win();
                startStage(cur.stage + 1);
                draw(); sync(); return;
              }
              cur.kills++;
              cur.score += f.kind === 'biker' ? 250 : f.kind === 'gunman' ? 200 : 150;
              sfx.eat();
              if (Math.random() < 0.16) cur.pickups.push({ x: f.x, y: GROUND - 18, vx: 0, vy: 0, kind: Math.random() < 0.5 ? 'medkit' : 'armor', hp: 1, t: 0 });
            }
          }
          break;
        }
      }
    }
    cur.foes = cur.foes.filter((f) => !deadFoes.has(f));
    cur.bullets = cur.bullets.filter((b) => !deadBullets.has(b));
    // pickups
    for (const p of [...cur.pickups]) {
      if (Math.hypot(cur.x - p.x, (cur.y - 30) - p.y) < 42) {
        cur.pickups = cur.pickups.filter((x) => x !== p);
        if (p.kind === 'armor') { cur.armor = true; cur.jetFuel = 100; cur.msg = '🦾 E-SWAT ARMOUR ON! Triple cannon + hold ▲ for jetpack!'; }
        else { cur.hp = Math.min(5, cur.hp + 2); cur.msg = '🩹 Medkit +2 HP.'; }
        cur.score += 100; sfx.score();
      }
    }
    // shells hit player (crouch dodges high shots naturally)
    const py = cur.y - (cur.crouch ? 24 : 42);
    if (cur.shells.some((sh) => Math.abs(sh.x - cur.x) < 22 && Math.abs(sh.y - py) < 34)) {
      cur.shells = cur.shells.filter((sh) => !(Math.abs(sh.x - cur.x) < 22 && Math.abs(sh.y - py) < 34));
      hurt(1);
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1e3a8a'); sky.addColorStop(0.7, '#7c3aed'); sky.addColorStop(1, '#f59e0b');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // city skyline
    for (let i = 0; i < 9; i++) {
      const bx = i * 88 - (cur.progress * 2 % 88);
      const bh = 130 + ((i * 53 + cur.stage * 31) % 110);
      g.fillStyle = '#111827'; g.fillRect(bx, GROUND - bh, 76, bh);
      g.fillStyle = '#fde68a';
      for (let wy = GROUND - bh + 16; wy < GROUND - 18; wy += 26)
        for (let wx = bx + 10; wx < bx + 62; wx += 22)
          if ((wx * 7 + wy * 13 + i) % 3) g.fillRect(wx, wy, 10, 13);
    }
    g.fillStyle = '#374151'; g.fillRect(0, GROUND, W, H - GROUND);
    g.fillStyle = '#facc15';
    for (let x = -((cur.progress * 4) % 70); x < W; x += 70) g.fillRect(x, GROUND + 26, 38, 6);
    g.font = '30px serif';
    for (const p of cur.pickups) g.fillText(p.kind === 'armor' ? '🦾' : '🩹', p.x, p.y + Math.sin(performance.now() / 240) * 4);
    for (const f of cur.foes) {
      g.font = f.kind === 'boss' ? '64px serif' : f.kind === 'biker' ? '46px serif' : '42px serif';
      g.fillText(f.kind === 'thug' ? '🥷' : f.kind === 'gunman' ? '🔫' : f.kind === 'biker' ? '🏍️' : f.kind === 'civilian' ? '🚶' : '👹', f.x, f.y - (f.kind === 'boss' ? 40 : 26));
      if (f.kind === 'boss') {
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(f.x - 55, f.y - 92, 110, 12);
        g.fillStyle = '#ef4444'; g.fillRect(f.x - 53, f.y - 90, 106 * Math.max(0, f.hp) / (14 + cur.stage * 4), 8);
      }
    }
    g.fillStyle = '#fde68a';
    for (const b of cur.bullets) { g.beginPath(); g.arc(b.x, b.y, 4, 0, 7); g.fill(); }
    g.fillStyle = '#f87171';
    for (const sh of cur.shells) { g.beginPath(); g.arc(sh.x, sh.y, 5, 0, 7); g.fill(); }
    if (cur.phase === 'play' || cur.phase === 'paused') {
      if (cur.invuln <= 0 || Math.floor(performance.now() / 110) % 2 === 0) {
        g.save(); g.translate(cur.x, cur.y - (cur.crouch ? 20 : 30)); g.scale(cur.facing, 1);
        g.font = cur.armor ? '54px serif' : '46px serif';
        g.fillText(cur.armor ? '🤖' : '👮', 0, 0);
        g.restore();
        if (cur.armor && !cur.onGround && cur.jetFuel > 0) { g.font = '26px serif'; g.fillText('🔥', cur.x, cur.y + 6); }
      }
    }
    if (cur.phase === 'ready' || cur.phase === 'over') {
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = '900 42px sans-serif';
      g.fillText(cur.phase === 'ready' ? '🚔 E-SWAT' : 'OFFICER DOWN', W / 2, H / 2 - 26);
      g.font = '600 18px sans-serif';
      g.fillText(cur.phase === 'ready' ? 'Clean up the district, protect civilians!' : `Score ${cur.score} · District ${cur.stage}`, W / 2, H / 2 + 16);
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const btn = (label: string, key: string) => (
    <button type="button" aria-label={label} className="btn-secondary !px-4 !py-3"
      onPointerDown={(e) => {
        e.preventDefault(); sRef.current.touch.add(key);
        const cur = sRef.current;
        if (key === 'ArrowUp' && cur.phase === 'play' && cur.onGround) { cur.vy = -560; cur.onGround = false; }
      }}
      onPointerUp={() => sRef.current.touch.delete(key)} onPointerLeave={() => sRef.current.touch.delete(key)}
      onPointerCancel={() => sRef.current.touch.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="e-swat-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-hp={s.hp} data-armor={s.armor ? 1 : 0} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['District', s.stage], ['Arrests', `${s.kills}/${s.quota}`], ['HP', '❤️'.repeat(Math.max(0, s.hp))], ['Lives', s.lives], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-blue-50 px-4 py-2 text-sm font-medium dark:bg-blue-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="E-SWAT game area" />
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary absolute left-1/2 top-[62%] -translate-x-1/2 !px-8 !py-3" onClick={start}>{s.phase === 'ready' ? '▶ Start patrol' : 'Patrol again ▶'}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {btn('◀', 'ArrowLeft')}{btn('▼ Crouch', 'ArrowDown')}{btn('▲ Jump/Jet', 'ArrowUp')}{btn('▶', 'ArrowRight')}{btn('🔫 Fire', 'x')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump (hold in air with armour = jetpack) · ▼ crouch · X fire. Never shoot 🚶 civilians!</p>
    </div>
  );
}
