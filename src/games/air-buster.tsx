import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Air Buster: horizontal jet shooter. Blast fighters, walkers and
// turrets over the scrolling city, grab pods to power up from single
// shot to a five-way fan, and drop the carrier boss each stage with
// the Buster Bomb (X) — hold to charge, release for a huge blast.
const W = 720, H = 460;
interface Ent { x: number; y: number; vx: number; vy: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; keys: Set<string>;
  bullets: Ent[]; foes: Ent[]; pods: Ent[]; score: number; kills: number; lives: number;
  stage: number; quota: number; power: number; bombs: number; charge: number;
  fireCd: number; spawnCd: number; invuln: number; boss: Ent | null; scroll: number; msg: string;
}
const fresh = (stage = 1, score = 0, lives = 3): S => ({
  phase: 'play', x: 90, y: H / 2, keys: new Set(), bullets: [], foes: [], pods: [],
  score, kills: 0, lives, stage, quota: 14 + stage * 4, power: 1, bombs: 3, charge: 0,
  fireCd: 0, spawnCd: 0.4, invuln: 2, boss: null, scroll: 0,
  msg: `Stage ${stage} — blast ${14 + stage * 4} targets! Hold X to charge the Buster Bomb.`,
});
export default function AirBuster() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('air-buster');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && sRef.current.phase === 'ready') start();
    };
    const up = (e: KeyboardEvent) => {
      sRef.current.keys.delete(e.key.toLowerCase());
      if (e.key.toLowerCase() === 'x') releaseBomb();
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const releaseBomb = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.bombs <= 0 || cur.charge < 0.25) { cur.charge = 0; return; }
    cur.bombs--;
    const power = 2 + Math.round(cur.charge * 6);
    cur.bullets.push({ x: cur.x + 26, y: cur.y, vx: 430, vy: 0, hp: power, kind: 'bomb', t: 0 });
    cur.msg = `💣 Buster Bomb away (power ${power})! ${cur.bombs} left.`;
    cur.charge = 0; sfx.hit(); sync();
  };
  const die = (cur: S) => {
    cur.lives--; cur.power = Math.max(1, cur.power - 1); sfx.over();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💥 Jet down. Final score ${cur.score}.`; }
    else { cur.x = 90; cur.y = H / 2; cur.invuln = 3; cur.foes = cur.foes.filter((f) => f.kind === 'boss'); cur.msg = `💥 Hit! ${cur.lives} jets left, cannon powered down.`; }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const k = cur.keys;
    cur.x = Math.max(34, Math.min(W - 180, cur.x + ((k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0)) * 300 * dt));
    cur.y = Math.max(30, Math.min(H - 56, cur.y + ((k.has('arrowdown') || k.has('s') ? 1 : 0) - (k.has('arrowup') || k.has('w') ? 1 : 0)) * 300 * dt));
    cur.scroll += dt * 90;
    cur.fireCd -= dt; cur.invuln -= dt; cur.spawnCd -= dt;
    if (k.has('x') && cur.bombs > 0) cur.charge = Math.min(1, cur.charge + dt * 0.8);
    if ((k.has(' ') || k.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.15; sfx.click();
      const spreads = [0, -0.14, 0.14, -0.3, 0.3].slice(0, cur.power);
      for (const a of spreads) cur.bullets.push({ x: cur.x + 24, y: cur.y, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, hp: 1, kind: 'b', t: 0 });
    }
    if (!cur.boss && cur.kills >= cur.quota) {
      cur.boss = { x: W + 90, y: H / 2, vx: -55, vy: 0, hp: 26 + cur.stage * 8, kind: 'boss', t: 0 };
      cur.foes.push(cur.boss);
      cur.msg = '🛩️ Carrier boss incoming — charge the Buster Bomb (hold X)!';
      sfx.hit();
    }
    if (cur.spawnCd <= 0 && !cur.boss) {
      cur.spawnCd = Math.max(0.45, 1.05 - cur.stage * 0.09);
      const kind = Math.random() < 0.5 ? 'fighter' : Math.random() < 0.65 ? 'weaver' : Math.random() < 0.85 ? 'walker' : 'carrier';
      cur.foes.push({
        x: W + 40, y: kind === 'walker' ? H - 62 : 50 + Math.random() * (H - 140),
        vx: -(120 + cur.stage * 14 + Math.random() * 60), vy: 0, hp: kind === 'carrier' ? 4 : kind === 'walker' ? 3 : 1, kind, t: Math.random() * 3,
      });
    }
    for (const f of cur.foes) {
      f.t += dt;
      if (f.kind === 'boss') {
        if (f.x > W - 130) f.x += f.vx * dt;
        f.y = H / 2 + Math.sin(f.t * 0.9) * 110;
        if (f.t % 1.1 < dt) for (const a of [-0.35, 0, 0.35]) cur.bullets.push({ x: f.x - 50, y: f.y, vx: Math.cos(Math.PI + a) * 250, vy: Math.sin(Math.PI + a) * 250, hp: 1, kind: 'foe', t: 0 });
      } else {
        f.x += f.vx * dt;
        if (f.kind === 'weaver') f.y += Math.sin(f.t * 4) * 130 * dt;
        if (f.kind === 'fighter' && f.t % 2.2 < dt && Math.random() < 0.7) cur.bullets.push({ x: f.x - 18, y: f.y, vx: -260, vy: (cur.y - f.y) * 0.35, hp: 1, kind: 'foe', t: 0 });
      }
      if (Math.hypot(f.x - cur.x, f.y - cur.y) < (f.kind === 'boss' ? 62 : 32) && cur.invuln <= 0) die(cur);
    }
    cur.foes = cur.foes.filter((f) => f.x > -80 && f.hp > 0);
    if (cur.boss && cur.boss.hp <= 0) {
      cur.score += 2000; sfx.win();
      const next = fresh(cur.stage + 1, cur.score, cur.lives);
      next.power = cur.power; next.bombs = Math.min(5, cur.bombs + 1);
      sRef.current = next; draw(); sync(); return;
    }
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    cur.bullets = cur.bullets.filter((b) => b.x > -30 && b.x < W + 60 && b.y > -30 && b.y < H + 30);
    const dead = new Set<Ent>();
    for (const b of cur.bullets) {
      if (b.kind === 'foe') { if (Math.hypot(b.x - cur.x, b.y - cur.y) < 24 && cur.invuln <= 0) { dead.add(b); die(cur); } continue; }
      for (const f of cur.foes) {
        if (Math.hypot(b.x - f.x, b.y - f.y) < (f.kind === 'boss' ? 64 : 30)) {
          dead.add(b); f.hp -= b.kind === 'bomb' ? b.hp : 1;
          if (f.hp <= 0 && f.kind !== 'boss') {
            cur.kills++; const pts = f.kind === 'carrier' ? 400 : f.kind === 'walker' ? 250 : 150;
            cur.score += pts; sfx.eat();
            if (f.kind === 'carrier') cur.pods.push({ x: f.x, y: f.y, vx: -70, vy: 0, hp: 1, kind: Math.random() < 0.6 ? 'power' : 'bombpod', t: 0 });
            cur.msg = `💥 ${f.kind} down +${pts} (${Math.min(cur.kills, cur.quota)}/${cur.quota})`;
          } else if (f.kind === 'boss') cur.msg = `🎯 Boss hull ${Math.max(0, f.hp)}…`;
          break;
        }
      }
    }
    cur.bullets = cur.bullets.filter((b) => !dead.has(b));
    for (const p of cur.pods) { p.x += p.vx * dt; p.y += Math.sin(p.t += dt * 3) * 30 * dt; }
    cur.pods = cur.pods.filter((p) => {
      if (p.x < -30) return false;
      if (Math.hypot(p.x - cur.x, p.y - cur.y) < 36) {
        if (p.kind === 'power') { cur.power = Math.min(5, cur.power + 1); cur.msg = `⚡ Cannon power ${cur.power}!`; }
        else { cur.bombs = Math.min(5, cur.bombs + 1); cur.msg = `💣 +1 Buster Bomb (${cur.bombs}).`; }
        cur.score += 100; sfx.score(); return false;
      }
      return true;
    });
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0c4a6e'); grad.addColorStop(0.75, '#0369a1'); grad.addColorStop(1, '#164e63');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 16; i++) {
      const cx = ((i * 211 - cur.scroll * 0.6) % (W + 160) + W + 160) % (W + 160) - 80;
      g.beginPath(); g.ellipse(cx, 40 + (i * 67) % 220, 42, 13, 0, 0, Math.PI * 2); g.fill();
    }
    // city skyline
    for (let i = 0; i < 14; i++) {
      const bw = 64, bh = 44 + ((i * 37) % 60);
      const bx = ((i * bw - cur.scroll) % (W + bw) + W + bw) % (W + bw) - bw;
      g.fillStyle = '#1e293b'; g.fillRect(bx, H - bh, bw - 6, bh);
      g.fillStyle = '#fde68a';
      for (let wy = H - bh + 8; wy < H - 10; wy += 14) for (let wx = bx + 8; wx < bx + bw - 14; wx += 16) if ((wx + wy) % 3) g.fillRect(wx, wy, 6, 7);
    }
    g.font = '32px serif'; g.textAlign = 'center';
    for (const f of cur.foes) g.fillText(f.kind === 'boss' ? '🛩️' : f.kind === 'walker' ? '🦿' : f.kind === 'carrier' ? '🚁' : '🛸', f.x, f.y + 11);
    if (cur.boss && cur.boss.hp > 0) {
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(W / 2 - 160, 12, 320, 12);
      g.fillStyle = '#ef4444'; g.fillRect(W / 2 - 158, 14, 316 * Math.max(0, cur.boss.hp / (26 + cur.stage * 8)), 8);
    }
    for (const p of cur.pods) g.fillText(p.kind === 'power' ? '⚡' : '💣', p.x, p.y + 11);
    for (const b of cur.bullets) {
      g.fillStyle = b.kind === 'foe' ? '#f87171' : b.kind === 'bomb' ? '#fb923c' : '#fde68a';
      g.beginPath(); g.arc(b.x, b.y, b.kind === 'bomb' ? 9 : 3.5, 0, Math.PI * 2); g.fill();
    }
    if (cur.invuln <= 0 || Math.floor(performance.now() / 130) % 2 === 0) {
      g.font = '44px serif'; g.fillText('✈️', cur.x, cur.y + 15);
      if (cur.charge > 0) {
        g.strokeStyle = '#fb923c'; g.lineWidth = 4;
        g.beginPath(); g.arc(cur.x, cur.y, 30 + cur.charge * 14, 0, Math.PI * 2 * cur.charge); g.stroke();
      }
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const touch = (key: string, down: boolean) => {
    if (down) sRef.current.keys.add(key); else { sRef.current.keys.delete(key); if (key === 'x') releaseBomb(); }
  };
  return (
    <div data-testid="air-buster-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-bombs={s.bombs}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['Targets', `${Math.min(s.kills, s.quota)}/${s.quota}`], ['Power', s.power], ['Bombs', '💣'.repeat(s.bombs) || '0'], ['Jets', '✈️'.repeat(Math.max(0, s.lives))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Air Buster game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Take off (Space)</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Fly again</button>}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {[['arrowleft', '◀'], ['arrowup', '▲'], ['arrowdown', '▼'], ['arrowright', '▶'], [' ', '🔥 Fire'], ['x', '💣 Hold bomb']].map(([key, label]) => (
          <button key={label} type="button" aria-label={label} className="btn-secondary !px-4 !py-3"
            onPointerDown={() => touch(key, true)} onPointerUp={() => touch(key, false)} onPointerLeave={() => touch(key, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows fly · Space fire · hold X to charge the Buster Bomb, release to launch. Carriers drop ⚡ power and 💣 bombs.</p>
    </div>
  );
}
