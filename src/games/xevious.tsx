import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Xevious-style vertical shooter with two weapons: the zapper (Space)
// shoots air enemies, the blaster (X) bombs ground targets where your
// bomb sight points, ahead of the ship. Domes and tanks are bomb-only;
// spinning air saucers are zapper-only. Every 25 kills the Andor
// Genesis mothership arrives — bomb its core!
const W = 720, H = 540;
interface Air { x: number; y: number; vx: number; vy: number; kind: 'saucer' | 'dart' | 'spinner'; hp: number; t: number }
interface Ground { x: number; y: number; kind: 'dome' | 'tank' | 'core'; hp: number; shootT: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; air: Air[]; ground: Ground[];
  shots: { x: number; y: number }[]; bombs: { x: number; y: number; tx: number; ty: number; t: number }[];
  eShots: { x: number; y: number; vx: number; vy: number }[]; score: number; lives: number; kills: number;
  area: number; scroll: number; spawnT: number; groundT: number; boss: { x: number; y: number; hp: number; t: number } | null;
  msg: string; invuln: number; boom: { x: number; y: number; t: number } | null; nextBossAt: number;
}
const fresh = (): S => ({
  phase: 'play', px: W / 2, py: H - 90, air: [], ground: [], shots: [], bombs: [], eShots: [],
  score: 0, lives: 3, kills: 0, area: 1, scroll: 0, spawnT: 0.5, groundT: 0.8, boss: null,
  msg: '🛩️ Xevious — Space zaps air enemies, X bombs ground targets at your sight!', invuln: 0, boom: null, nextBossAt: 25,
});

export default function Xevious() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const bombQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('xevious');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if ((e.key.toLowerCase() === 'x' || e.key.toLowerCase() === 'b') && !e.repeat) bombQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, area ${cur.area}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.eShots = []; cur.invuln = 2; cur.px = W / 2; cur.py = H - 90;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.scroll += 95 * dt;
    // ship movement
    const sp = 300;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.px -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.px += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.py -= sp * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.py += sp * dt;
    cur.px = Math.max(28, Math.min(W - 28, cur.px));
    cur.py = Math.max(240, Math.min(H - 36, cur.py));
    const sightX = cur.px, sightY = cur.py - 150;
    // zapper
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.shots.length < 4
      && (cur.shots.length === 0 || cur.shots[cur.shots.length - 1].y < cur.py - 70)) {
      cur.shots.push({ x: cur.px, y: cur.py - 22 }); sfx.click();
    }
    cur.shots = cur.shots.filter((sh) => (sh.y -= 520 * dt) > -10);
    // blaster bomb to sight
    if (bombQ.current) {
      bombQ.current = false;
      if (cur.bombs.length < 2) {
        cur.bombs.push({ x: cur.px, y: cur.py - 10, tx: sightX, ty: sightY, t: 0 });
        sfx.click();
      }
    }
    for (const b of cur.bombs) {
      b.t += dt * 2.4;
      b.x += (b.tx - b.x) * Math.min(1, dt * 7);
      b.y += (b.ty - b.y) * Math.min(1, dt * 7);
      if (b.t >= 1) {
        cur.boom = { x: b.tx, y: b.ty, t: 0.4 };
        sfx.hit();
        // ground targets in blast
        cur.ground = cur.ground.filter((gr) => {
          if (Math.hypot(gr.x - b.tx, gr.y - b.ty) < 62) {
            gr.hp--;
            if (gr.hp <= 0) { cur.kills++; cur.score += gr.kind === 'core' ? 500 : 200; sfx.eat(); return false; }
          }
          return true;
        });
        if (cur.boss && Math.hypot(cur.boss.x - b.tx, cur.boss.y - b.ty) < 78) {
          cur.boss.hp--;
          cur.score += 100;
          cur.msg = `💣 Core hit! Mothership HP ${Math.max(0, cur.boss.hp)}`;
          if (cur.boss.hp <= 0) {
            cur.score += 2000; cur.kills++;
            cur.msg = '🎉 Andor Genesis destroyed +2000!';
            cur.boss = null; cur.area++; cur.nextBossAt = cur.kills + 25;
            sfx.win();
          }
        }
      }
    }
    cur.bombs = cur.bombs.filter((b) => b.t < 1);
    if (cur.boom) { cur.boom.t -= dt; if (cur.boom.t <= 0) cur.boom = null; }
    // spawns
    cur.spawnT -= dt;
    if (cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = Math.max(0.65, 1.5 - cur.area * 0.14);
      const kind = Math.random() < 0.45 ? 'saucer' : Math.random() < 0.6 ? 'dart' : 'spinner';
      cur.air.push({ x: 50 + Math.random() * (W - 100), y: -30, vx: (Math.random() - 0.5) * 90, vy: 92 + cur.area * 11, kind, hp: kind === 'spinner' ? 3 : 1, t: Math.random() * 6 });
    }
    cur.groundT -= dt;
    if (cur.groundT <= 0) {
      cur.groundT = 1.15;
      const kind = Math.random() < 0.55 ? 'dome' : Math.random() < 0.8 ? 'tank' : 'core';
      cur.ground.push({ x: 46 + Math.random() * (W - 92), y: -36, kind, hp: kind === 'core' ? 3 : 1, shootT: 1 + Math.random() * 2 });
    }
    if (!cur.boss && cur.kills >= cur.nextBossAt) {
      cur.boss = { x: W / 2, y: 108, hp: 8 + cur.area * 2, t: 0 };
      cur.msg = '🛸 Andor Genesis mothership! Bomb its core with X!';
      sfx.over();
    }
    // air enemies
    for (const a of cur.air) {
      a.t += dt;
      a.y += a.vy * dt;
      if (a.kind === 'saucer') a.x += Math.sin(a.t * 2.2) * 130 * dt;
      if (a.kind === 'dart') a.x += Math.sign(cur.px - a.x) * 46 * dt;
      if (a.kind === 'spinner') a.x += Math.sin(a.t * 3.4) * 190 * dt;
      a.x = Math.max(24, Math.min(W - 24, a.x));
    }
    cur.air = cur.air.filter((a) => a.y < H + 40);
    // ground scrolls + shoots
    for (const gr of cur.ground) {
      gr.y += 95 * dt;
      gr.shootT -= dt;
      if (gr.shootT <= 0 && gr.y > 30 && gr.y < cur.py - 60) {
        gr.shootT = 3.1 + Math.random() * 1.8;
        const dx = cur.px - gr.x, dy = cur.py - gr.y;
        const len = Math.hypot(dx, dy) || 1;
        cur.eShots.push({ x: gr.x, y: gr.y, vx: dx / len * 142, vy: dy / len * 142 });
      }
    }
    cur.ground = cur.ground.filter((gr) => gr.y < H + 44);
    if (cur.boss) {
      cur.boss.t += dt;
      cur.boss.x = W / 2 + Math.sin(cur.boss.t * 0.55) * 190;
      if (Math.random() < dt * 1.1) {
        const dx = cur.px - cur.boss.x, dy = cur.py - cur.boss.y;
        const len = Math.hypot(dx, dy) || 1;
        cur.eShots.push({ x: cur.boss.x, y: cur.boss.y + 30, vx: dx / len * 185, vy: dy / len * 185 });
      }
    }
    for (const sh of cur.eShots) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    cur.eShots = cur.eShots.filter((sh) => sh.y < H + 20 && sh.x > -20 && sh.x < W + 20);
    // zapper vs air
    const deadShots = new Set<number>();
    cur.shots.forEach((sh, si) => {
      const ai = cur.air.findIndex((a) => Math.abs(a.x - sh.x) < 30 && Math.abs(a.y - sh.y) < 30);
      if (ai >= 0) {
        deadShots.add(si);
        const a = cur.air[ai];
        a.hp--;
        if (a.hp <= 0) {
          cur.air.splice(ai, 1);
          cur.kills++;
          cur.score += a.kind === 'spinner' ? 300 : 100;
          sfx.eat();
        } else sfx.click();
      }
    });
    cur.shots = cur.shots.filter((_, i) => !deadShots.has(i));
    // player collisions
    if (cur.invuln <= 0) {
      const hitA = cur.air.some((a) => Math.hypot(a.x - cur.px, a.y - cur.py) < 36);
      const hitS = cur.eShots.some((sh) => Math.hypot(sh.x - cur.px, sh.y - cur.py) < 24);
      if (hitA || hitS) { loseLife(cur, hitA ? 'Mid-air collision!' : 'Shot down by ground fire!'); draw(); return; }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#14532d'; g.fillRect(0, 0, W, H);
    // scrolling terrain: river + forest patches
    g.fillStyle = '#166534';
    for (let i = 0; i < 14; i++) {
      const y = ((i * 97 + cur.scroll) % (H + 120)) - 60;
      const x = (i * 173) % W;
      g.beginPath(); g.ellipse(x, y, 90, 44, 0, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = '#2563eb'; g.lineWidth = 34; g.beginPath();
    for (let y = -40; y <= H + 40; y += 40) {
      const x = W * 0.72 + Math.sin((y + cur.scroll) / 130) * 70;
      if (y === -40) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    g.textAlign = 'center';
    for (const gr of cur.ground) {
      g.font = '36px serif';
      g.fillText(gr.kind === 'dome' ? '🛖' : gr.kind === 'tank' ? '🚜' : '🏭', gr.x, gr.y + 12);
      if (gr.hp > 1) { g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText(`HP ${gr.hp}`, gr.x, gr.y - 22); }
    }
    if (cur.boss) {
      g.font = '110px serif'; g.fillText('🛸', cur.boss.x, cur.boss.y + 36);
      g.font = '34px serif'; g.fillText('🔴', cur.boss.x, cur.boss.y + 12);
      g.fillStyle = '#00000066'; g.fillRect(cur.boss.x - 70, cur.boss.y - 62, 140, 10);
      g.fillStyle = '#ef4444'; g.fillRect(cur.boss.x - 70, cur.boss.y - 62, 140 * Math.max(0, cur.boss.hp) / (8 + cur.area * 2), 10);
    }
    for (const a of cur.air) {
      g.font = '34px serif';
      g.fillText(a.kind === 'saucer' ? '🛸' : a.kind === 'dart' ? '✈️' : '🌀', a.x, a.y + 12);
    }
    // bomb sight
    const sightY = cur.py - 150;
    g.strokeStyle = '#facc15'; g.lineWidth = 2.5;
    g.beginPath(); g.arc(cur.px, sightY, 17, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(cur.px - 26, sightY); g.lineTo(cur.px - 8, sightY);
    g.moveTo(cur.px + 8, sightY); g.lineTo(cur.px + 26, sightY);
    g.moveTo(cur.px, sightY - 26); g.lineTo(cur.px, sightY - 8);
    g.moveTo(cur.px, sightY + 8); g.lineTo(cur.px, sightY + 26);
    g.stroke();
    g.fillStyle = '#fde68a';
    for (const sh of cur.shots) g.fillRect(sh.x - 2, sh.y - 10, 4, 14);
    g.font = '24px serif';
    for (const b of cur.bombs) g.fillText('💣', b.x, b.y + 8);
    if (cur.boom) {
      g.beginPath(); g.fillStyle = 'rgba(251,146,60,0.55)';
      g.arc(cur.boom.x, cur.boom.y, 62, 0, Math.PI * 2); g.fill();
      g.font = '44px serif'; g.fillText('💥', cur.boom.x, cur.boom.y + 14);
    }
    g.fillStyle = '#fb7185';
    for (const sh of cur.eShots) { g.beginPath(); g.arc(sh.x, sh.y, 4.5, 0, Math.PI * 2); g.fill(); }
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      g.font = '42px serif'; g.fillText('🛩️', cur.px, cur.py + 14);
    }
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText(`Area ${cur.area} · kills ${cur.kills}`, 14, 26);
  };
  useEffect(draw);
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cur = sRef.current;
    cur.px = Math.max(28, Math.min(W - 28, (e.clientX - rect.left) / rect.width * W));
    cur.py = Math.max(240, Math.min(H - 36, (e.clientY - rect.top) / rect.height * H));
    if (e.buttons) keys.current.add(' ');
  };
  return (
    <div data-testid="xevious-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-area={s.area}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Area', s.area]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow"
        onPointerMove={pointer} onPointerDown={pointer} onPointerUp={() => keys.current.delete(' ')} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {([['◀', 'arrowleft'], ['▲', 'arrowup'], ['▼', 'arrowdown'], ['▶', 'arrowright']] as const).map(([label, k]) => (
          <button key={k} type="button" className="btn-secondary !px-4" onPointerDown={() => keys.current.add(k)} onPointerUp={() => keys.current.delete(k)} onPointerLeave={() => keys.current.delete(k)}>{label}</button>
        ))}
        <button type="button" className="btn-primary" onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')}>⚡ Zapper</button>
        <button type="button" className="btn-primary" onPointerDown={() => { bombQ.current = true; }}>💣 Blaster</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/drag to fly · hold Space = zapper (air only) · X = blaster bomb at the yellow sight (ground only) · 25 kills summons the mothership.</p>
    </div>
  );
}
