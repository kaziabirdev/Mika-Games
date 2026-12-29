import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Choplifter: fly right into enemy territory, land by the barracks,
// load up to 16 hostages, and ferry them back to base. Tanks and jets
// shoot at you; land gently — crushing hostages or slamming the ground
// costs lives. Rescue the quota each level; three choppers total.
const W = 720, H = 440, WORLD = 2600, GROUND = 392;
interface Ent { x: number; y: number; vx: number; vy: number; kind: string; t: number; state: string }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export default function Choplifter() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef({
    phase: 'ready' as 'ready' | 'play' | 'paused' | 'over',
    x: 120, y: GROUND - 26, vx: 0, vy: 0, facing: 1, landed: true,
    hostages: [] as Ent[], foes: [] as Ent[], bullets: [] as Ent[], shells: [] as Ent[],
    aboard: 0, rescued: 0, lost: 0, score: 0, lives: 3, hp: 2, level: 1, quota: 16, fireT: 0, invuln: 0,
    keys: new Set<string>(), touch: new Set<string>(),
    msg: 'Fly right, land by the barracks, load hostages, bring them home!',
  });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('choplifter');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);

  const startLevel = (level: number) => {
    const cur = sRef.current;
    cur.level = level; cur.quota = 12 + level * 4; cur.rescued = 0; cur.lost = 0; cur.aboard = 0;
    cur.x = 120; cur.y = GROUND - 26; cur.vx = 0; cur.vy = 0; cur.facing = 1; cur.landed = true; cur.invuln = 1;
    cur.bullets = []; cur.shells = [];
    cur.hostages = [];
    const barracks = [1500, 1950, 2380];
    for (let i = 0; i < cur.quota + 8; i++) {
      const bx = barracks[i % barracks.length];
      cur.hostages.push({ x: bx + rnd(-70, 70), y: GROUND - 12, vx: 0, vy: 0, kind: 'hostage', t: rnd(0, 2), state: 'wait' });
    }
    cur.foes = [];
    for (let i = 0; i < 1 + level; i++) cur.foes.push({ x: rnd(900, WORLD - 200), y: GROUND - 16, vx: 0, vy: 0, kind: 'tank', t: rnd(1, 2.6), state: '' });
    for (let i = 0; i < Math.max(0, level - 1); i++) cur.foes.push({ x: rnd(900, WORLD), y: rnd(60, 150), vx: -140, vy: 0, kind: 'jet', t: rnd(1, 3), state: '' });
    cur.msg = `Level ${level} — rescue ${cur.quota} hostages. Barracks are far right ➡️`;
  };
  const start = () => {
    const cur = sRef.current;
    cur.score = 0; cur.lives = 3; cur.hp = 2; cur.keys.clear(); cur.touch.clear();
    startLevel(1); cur.phase = 'play'; sync();
  };
  const crash = (why: string) => {
    const cur = sRef.current;
    cur.lives--; cur.lost += cur.aboard; cur.aboard = 0; sfx.over();
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score);
      cur.msg = `💥 ${why} No choppers left. Score ${cur.score}, rescued ${cur.rescued} this level.`;
    } else {
      cur.x = 120; cur.y = GROUND - 26; cur.vx = 0; cur.vy = 0; cur.landed = true; cur.invuln = 3; cur.shells = []; cur.hp = 2;
      cur.msg = `💥 ${why} ${cur.lives} chopper${cur.lives === 1 ? '' : 's'} left — back at base.`;
    }
  };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      if (e.key === ' ' && (sRef.current.phase === 'ready' || sRef.current.phase === 'over')) start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const keys = new Set([...cur.keys, ...cur.touch]);
    cur.invuln = Math.max(0, cur.invuln - dt); cur.fireT -= dt;
    const ax = (keys.has('ArrowRight') || keys.has('d') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('a') ? 1 : 0);
    const ay = (keys.has('ArrowDown') || keys.has('s') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('w') ? 1 : 0);
    if (ax) cur.facing = ax;
    cur.vx += ax * 340 * dt; cur.vy += ay * 300 * dt;
    cur.vx *= Math.pow(0.35, dt); cur.vy *= Math.pow(0.3, dt);
    if (!ay) cur.vy += 26 * dt; // gentle settle
    cur.vx = Math.max(-260, Math.min(260, cur.vx));
    cur.vy = Math.max(-190, Math.min(255, cur.vy));
    cur.x += cur.vx * dt; cur.y += cur.vy * dt;
    cur.x = Math.max(50, Math.min(WORLD - 40, cur.x));
    cur.y = Math.max(48, cur.y);
    const wasAirborne = !cur.landed;
    if (cur.y >= GROUND - 26) {
      if (wasAirborne && cur.vy > 242) { crash('You slammed into the ground!'); draw(); sync(); return; }
      cur.y = GROUND - 26; cur.vy = 0; cur.landed = true;
      if (Math.abs(cur.vx) > 242) { crash('You skidded and flipped on landing!'); draw(); sync(); return; }
      cur.vx *= Math.pow(0.02, dt);
    } else cur.landed = false;
    // fire
    if ((keys.has('x') || keys.has(' ')) && cur.fireT <= 0 && !cur.landed) {
      cur.bullets.push({ x: cur.x + cur.facing * 30, y: cur.y + 4, vx: cur.facing * 520, vy: 60, kind: 'b', t: 0, state: '' });
      cur.fireT = 0.22; beep(500, 0.05, 'square', 0.025);
    }
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 260 * dt; }
    cur.bullets = cur.bullets.filter((b) => b.y < GROUND && b.x > 0 && b.x < WORLD);
    // foes
    for (const f of cur.foes) {
      f.t -= dt;
      if (f.kind === 'tank') {
        const dx = cur.x - f.x;
        if (Math.abs(dx) > 90) f.x += Math.sign(dx) * 34 * dt;
        if (f.t <= 0 && Math.abs(dx) < 380 && !cur.landed) {
          f.t = rnd(3.4, 5.2);
          const dy = cur.y - f.y + (Math.random() - 0.5) * 210; const l = Math.hypot(dx, dy) || 1;
          cur.shells.push({ x: f.x, y: f.y - 14, vx: (dx / l) * 132, vy: (dy / l) * 132, kind: 'shell', t: 0, state: '' });
          beep(200, 0.08, 'square', 0.03);
        }
      } else {
        f.x += f.vx * dt; f.y += Math.sin(performance.now() / 500 + f.t) * 22 * dt;
        if (f.x < cur.x - 700) { f.x = cur.x + rnd(650, 950); f.y = rnd(55, 150); }
        if (f.t <= 0 && Math.abs(cur.x - f.x) < 420 && !cur.landed) {
          f.t = rnd(4.2, 6.0);
          const dx = cur.x - f.x, dy = cur.y - f.y; const l = Math.hypot(dx, dy) || 1;
          cur.shells.push({ x: f.x, y: f.y, vx: (dx / l) * 188, vy: (dy / l) * 188, kind: 'shell', t: 0, state: '' });
        }
      }
    }
    for (const sh of cur.shells) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    cur.shells = cur.shells.filter((sh) => sh.y < GROUND + 6 && sh.x > -50 && sh.x < WORLD + 50);
    // bullets vs foes / hostages
    const deadFoes = new Set<Ent>(); const deadBullets = new Set<Ent>();
    for (const b of cur.bullets) {
      for (const f of cur.foes) {
        if (Math.hypot(b.x - f.x, b.y - f.y) < 30) { deadFoes.add(f); deadBullets.add(b); cur.score += f.kind === 'tank' ? 150 : 250; sfx.eat(); break; }
      }
      if (deadBullets.has(b)) continue;
      for (const h of cur.hostages) {
        if (h.state !== 'gone' && Math.hypot(b.x - h.x, b.y - h.y) < 18) {
          h.state = 'gone'; cur.lost++; deadBullets.add(b);
          cur.msg = '💥 Friendly fire — a hostage is down!'; sfx.hit(); break;
        }
      }
    }
    cur.foes = cur.foes.filter((f) => !deadFoes.has(f));
    cur.bullets = cur.bullets.filter((b) => !deadBullets.has(b));
    // hostages: run to landed chopper / wave / get crushed
    for (const h of cur.hostages) {
      if (h.state === 'gone' || h.state === 'aboard') continue;
      const dx = cur.x - h.x;
      if (cur.landed && Math.abs(dx) < 380 && cur.aboard < 16) {
        h.state = 'run';
        h.x += Math.sign(dx) * 118 * dt;
        if (Math.abs(dx) < 30) {
          h.state = 'aboard'; cur.aboard++;
          cur.msg = `🧑 Hostage aboard (${cur.aboard}/16)${cur.aboard >= 16 ? ' — FULL! Fly home ⬅️' : ''}`;
          sfx.score();
        }
      } else if (h.state === 'run') h.state = 'wait';
      if (!cur.landed && cur.y > GROUND - 60 && Math.abs(dx) < 34 && cur.vy > 40) {
        h.state = 'gone'; cur.lost++;
        cur.msg = '💥 You landed on a hostage! Land beside them, not on them.'; sfx.hit();
      }
    }
    // unload at base
    if (cur.landed && cur.x < 260 && cur.aboard > 0) {
      cur.rescued += cur.aboard; cur.score += cur.aboard * 100;
      cur.msg = `🏠 ${cur.aboard} hostages safe! Rescued ${cur.rescued}/${cur.quota}.`;
      cur.aboard = 0; sfx.win();
      if (cur.rescued >= cur.quota) {
        cur.score += 500;
        startLevel(cur.level + 1);
        cur.msg = `🎉 Quota met! Level ${cur.level} — rescue ${cur.quota}. More tanks and jets!`;
        draw(); sync(); return;
      }
    }
    // shell hit
    if (cur.invuln <= 0 && cur.shells.some((sh) => Math.hypot(sh.x - cur.x, sh.y - cur.y) < 20)) {
      cur.shells = [];
      cur.hp--;
      if (cur.hp <= 0) crash('Shot down!');
      else { cur.invuln = 2; cur.msg = '💥 Armour hit! One more shell and you go down — keep moving!'; sfx.hit(); }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const cam = Math.max(0, Math.min(WORLD - W, cur.x - W / 2));
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7dd3fc'); sky.addColorStop(1, '#fef9c3');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.font = '44px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 6; i++) g.fillText('☁️', ((i * 430 - cam * 0.35) % (W + 160) + W + 160) % (W + 160) - 80, 52 + (i % 3) * 34);
    // mountains + ground
    g.fillStyle = '#a8a29e';
    for (let i = 0; i < 8; i++) {
      const mx = i * 360 - (cam * 0.55 % 360);
      g.beginPath(); g.moveTo(mx - 180, GROUND); g.lineTo(mx, GROUND - 130); g.lineTo(mx + 180, GROUND); g.fill();
    }
    g.fillStyle = '#65a30d'; g.fillRect(0, GROUND, W, H - GROUND);
    g.fillStyle = '#4d7c0f'; g.fillRect(0, GROUND, W, 7);
    // base
    g.font = '54px serif'; g.fillText('🏠', 130 - cam, GROUND - 30);
    g.fillStyle = '#14532d'; g.font = '900 15px sans-serif';
    g.fillText('BASE — land to unload', 130 - cam, GROUND + 24);
    g.fillStyle = '#fff'; g.fillRect(60 - cam, GROUND - 4, 150, 5);
    // barracks
    for (const bx of [1500, 1950, 2380]) {
      g.font = '58px serif'; g.fillText('🏚️', bx - cam, GROUND - 30);
      g.fillStyle = '#7f1d1d'; g.font = '900 13px sans-serif'; g.fillText('BARRACKS', bx - cam, GROUND + 24);
    }
    // hostages
    for (const h of cur.hostages) {
      if (h.state === 'gone' || h.state === 'aboard') continue;
      const wave = h.state === 'wait' ? Math.sin(performance.now() / 180 + h.x) * 3 : 0;
      g.font = '25px serif'; g.fillText(h.state === 'run' ? '🏃' : '🧑', h.x - cam, h.y + wave * 0.4);
      if (h.state === 'wait') { g.font = '15px serif'; g.fillText('🙋', h.x - cam + 13, h.y - 18 + wave); }
    }
    for (const f of cur.foes) { g.font = f.kind === 'tank' ? '40px serif' : '38px serif'; g.fillText(f.kind === 'tank' ? '🛡️' : '✈️', f.x - cam, f.y); }
    g.fillStyle = '#facc15';
    for (const b of cur.bullets) { g.beginPath(); g.arc(b.x - cam, b.y, 4, 0, 7); g.fill(); }
    g.fillStyle = '#ef4444';
    for (const sh of cur.shells) { g.beginPath(); g.arc(sh.x - cam, sh.y, 6, 0, 7); g.fill(); }
    // chopper
    if (cur.phase === 'play' || cur.phase === 'paused') {
      if (cur.invuln <= 0 || Math.floor(performance.now() / 110) % 2 === 0) {
        g.save(); g.translate(cur.x - cam, cur.y); g.scale(cur.facing, 1);
        g.font = '52px serif'; g.fillText('🚁', 0, 0); g.restore();
      }
      if (cur.aboard > 0) {
        g.fillStyle = '#14532d'; g.font = '900 15px sans-serif';
        g.fillText(`🧑×${cur.aboard}`, cur.x - cam, cur.y - 42);
      }
    }
    // progress strip
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(24, 14, W - 48, 12);
    g.fillStyle = '#22c55e'; g.fillRect(24, 14, (W - 48) * (130 / WORLD), 12);
    g.fillStyle = '#fff'; g.font = '900 12px sans-serif'; g.textAlign = 'left'; g.fillText('BASE', 26, 36);
    g.textAlign = 'right'; g.fillText('BARRACKS ➡️', W - 26, 36);
    g.font = '18px serif'; g.textAlign = 'center'; g.fillText('🚁', 24 + (W - 48) * (cur.x / WORLD), 20);
    if (cur.phase === 'ready' || cur.phase === 'over') {
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = '900 40px sans-serif'; g.textAlign = 'center';
      g.fillText(cur.phase === 'ready' ? '🚁 CHOPLIFTER' : 'MISSION OVER', W / 2, H / 2 - 26);
      g.font = '600 18px sans-serif';
      g.fillText(cur.phase === 'ready' ? 'Rescue the hostages, bring them home!' : `Score ${cur.score} · Level ${cur.level}`, W / 2, H / 2 + 16);
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const btn = (label: string, key: string) => (
    <button type="button" aria-label={label} className="btn-secondary !px-4 !py-3"
      onPointerDown={(e) => { e.preventDefault(); sRef.current.touch.add(key); }}
      onPointerUp={() => sRef.current.touch.delete(key)} onPointerLeave={() => sRef.current.touch.delete(key)}
      onPointerCancel={() => sRef.current.touch.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="choplifter-board" data-phase={s.phase} data-score={s.score} data-rescued={s.rescued} data-aboard={s.aboard} data-level={s.level} data-lives={s.lives} data-hp={s.hp} data-x={Math.floor(s.x)}>
      <Hud items={[['Score', s.score], ['Level', s.level], ['Rescued', `${s.rescued}/${s.quota}`], ['Aboard', `${s.aboard}/16`], ['Choppers', '🚁'.repeat(Math.max(0, s.lives))], ['Armour', '🛡️'.repeat(Math.max(0, s.hp))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Choplifter game area" />
        {(s.phase === 'ready' || s.phase === 'over') && <button type="button" className="btn-primary absolute left-1/2 top-[62%] -translate-x-1/2 !px-8 !py-3" onClick={start}>{s.phase === 'ready' ? '▶ Take off' : 'Fly again ▶'}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {btn('◀', 'ArrowLeft')}{btn('▲', 'ArrowUp')}{btn('▼ Land', 'ArrowDown')}{btn('▶', 'ArrowRight')}{btn('🔥 Fire', 'x')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · X fire. Land GENTLY beside hostages (capacity 16), then unload at BASE on the far left.</p>
    </div>
  );
}
