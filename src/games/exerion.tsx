import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Exerion-style pseudo-3D shooter: your fighter skims a scrolling plain
// while enemy craft swoop in from the horizon, growing as they approach.
// Twin cannons fire straight ahead; a charged shot (X) pierces a whole
// squadron. Clear the quota to face the stage dreadnought.
const W = 720, H = 520, HORIZON = 150;
interface Enemy { x: number; z: number; vx: number; hp: number; kind: number; t: number }
interface Shot { x: number; z: number; pierce: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number;
  enemies: Enemy[]; shots: Shot[]; eShots: { x: number; y: number; vy: number }[];
  score: number; lives: number; stage: number; kills: number; quota: number;
  spawnLeft: number; spawnT: number; scroll: number; invuln: number;
  fireCd: number; charge: number; boss: { x: number; hp: number; max: number; t: number } | null; msg: string;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 70, enemies: [], shots: [], eShots: [],
  score: 0, lives: 3, stage: 1, kills: 0, quota: 16, spawnLeft: 16, spawnT: 0.5,
  scroll: 0, invuln: 0, fireCd: 0, charge: 3, boss: null,
  msg: '🛸 Exerion — arrows/WASD fly, Space twin cannons, X piercing charge shot!',
});
// z: 0 = horizon (far, small), 1 = at the player (near, big)
const projY = (z: number) => HORIZON + (H - 90 - HORIZON) * z * z;
const projScale = (z: number) => 0.25 + z * 1.15;

export default function Exerion() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('exerion');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage}, kills ${cur.kills}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.eShots = []; cur.invuln = 2; cur.x = W / 2;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.fireCd -= dt;
    cur.scroll = (cur.scroll + dt * 1.6) % 1;
    const sp = 380;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.x -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.x += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.y -= sp * 0.55 * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.y += sp * 0.55 * dt;
    cur.x = Math.max(30, Math.min(W - 30, cur.x));
    cur.y = Math.max(H - 170, Math.min(H - 36, cur.y));
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.13;
      cur.shots.push({ x: cur.x - 14, z: 0.92, pierce: false }, { x: cur.x + 14, z: 0.92, pierce: false });
      sfx.click();
    }
    if (keys.current.has('x') && cur.charge > 0 && cur.fireCd <= 0) {
      cur.fireCd = 0.4; cur.charge--;
      cur.shots.push({ x: cur.x, z: 0.92, pierce: true });
      cur.msg = `⚡ Piercing charge shot! ${cur.charge} left.`;
      sfx.score();
    }
    for (const sh of cur.shots) sh.z -= dt * 1.5;
    cur.shots = cur.shots.filter((sh) => sh.z > -0.05);
    cur.eShots = cur.eShots.filter((sh) => (sh.y += sh.vy * dt) < H + 14);
    cur.spawnT -= dt;
    if (cur.spawnLeft > 0 && cur.spawnT <= 0 && !cur.boss) {
      cur.spawnT = Math.max(0.4, 0.85 - cur.stage * 0.06);
      cur.spawnLeft--;
      cur.enemies.push({
        x: 60 + Math.random() * (W - 120), z: 0.02,
        vx: (Math.random() - 0.5) * 130, hp: cur.stage >= 3 && Math.random() < 0.35 ? 2 : 1,
        kind: Math.floor(Math.random() * 3), t: Math.random() * 6,
      });
    }
    for (const e of cur.enemies) {
      e.t += dt;
      e.z += dt * (0.16 + cur.stage * 0.018);
      e.x += (e.vx + Math.sin(e.t * 2.2) * 60) * dt * (0.4 + e.z);
      if (e.x < 36 || e.x > W - 36) e.vx *= -1;
      if (e.z > 0.45 && e.z < 0.9 && Math.random() < dt * (0.25 + cur.stage * 0.1)) {
        cur.eShots.push({ x: e.x, y: projY(e.z) + 14, vy: 300 });
      }
    }
    // enemies that reach the player plane crash into you if aligned
    if (cur.invuln <= 0 && cur.enemies.some((e) => e.z > 0.97 && Math.abs(e.x - cur.x) < 46)) {
      cur.enemies = cur.enemies.filter((e) => e.z <= 0.97);
      loseLife(cur, 'Rammed!');
      return;
    }
    cur.enemies = cur.enemies.filter((e) => e.z < 1.08);
    if (!cur.boss && cur.spawnLeft <= 0 && cur.enemies.length === 0) {
      const hp = 30 + cur.stage * 12;
      cur.boss = { x: W / 2, hp, max: hp, t: 0 };
      cur.msg = `🛸 Stage ${cur.stage} dreadnought on the horizon! Blast its core!`;
      sfx.hit();
    }
    if (cur.boss) {
      const b = cur.boss;
      b.t += dt;
      b.x = W / 2 + Math.sin(b.t * 0.6) * 200;
      if (Math.random() < dt * 1.8) cur.eShots.push({ x: b.x - 60, y: HORIZON + 46, vy: 320 }, { x: b.x + 60, y: HORIZON + 46, vy: 320 });
    }
    for (const sh of cur.shots) {
      let consumed = false;
      for (const e of cur.enemies) {
        if (Math.abs(sh.z - e.z) < 0.09 && Math.abs(sh.x - e.x) < 34 * projScale(e.z) + 8) {
          e.hp--;
          if (e.hp <= 0) { cur.kills++; cur.score += 100 + Math.round(e.z * 100); e.z = 99; sfx.eat(); }
          if (!sh.pierce) { consumed = true; break; }
        }
      }
      if (!consumed && cur.boss && sh.z < 0.16 && Math.abs(sh.x - cur.boss.x) < 95) {
        cur.boss.hp -= sh.pierce ? 4 : Math.abs(sh.x - cur.boss.x) < 34 ? 2 : 1;
        if (!sh.pierce) consumed = true;
        if (cur.boss.hp <= 0) {
          cur.score += 2000; cur.kills++; cur.stage++;
          cur.quota = 14 + cur.stage * 3; cur.spawnLeft = cur.quota;
          cur.boss = null; cur.eShots = []; cur.charge = Math.min(5, cur.charge + 2);
          cur.msg = `💥 Dreadnought destroyed! Stage ${cur.stage} — faster squadrons, +2 charge shots.`;
          sfx.score();
        }
      }
      if (consumed) sh.z = -99;
    }
    cur.shots = cur.shots.filter((sh) => sh.z > -1);
    cur.enemies = cur.enemies.filter((e) => e.z < 2);
    if (cur.invuln <= 0 && cur.eShots.some((sh) => Math.abs(sh.x - cur.x) < 18 && Math.abs(sh.y - cur.y) < 20)) {
      loseLife(cur, 'Shot down!');
      return;
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
    sky.addColorStop(0, '#1e1b4b'); sky.addColorStop(1, '#7c3aed');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, HORIZON);
    ctx.fillStyle = '#fde68a';
    for (let i = 0; i < 40; i++) ctx.fillRect((i * 173) % W, (i * 37) % HORIZON, 2, 2);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath(); ctx.arc(W / 2, HORIZON, 52, Math.PI, 0); ctx.fill();
    const ground = ctx.createLinearGradient(0, HORIZON, 0, H);
    ground.addColorStop(0, '#065f46'); ground.addColorStop(1, '#022c22');
    ctx.fillStyle = ground; ctx.fillRect(0, HORIZON, W, H - HORIZON);
    // perspective grid rushing toward the player
    ctx.strokeStyle = 'rgba(52,211,153,.45)'; ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const z = ((i / 9) + cur.scroll / 9) % 1;
      const y = projY(z);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 26, HORIZON);
      ctx.lineTo(W / 2 + i * 150, H);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    const sorted = [...cur.enemies].sort((a, b) => a.z - b.z);
    for (const e of sorted) {
      const y = projY(e.z) + Math.sin(e.t * 5) * 4;
      ctx.font = `${Math.round(30 * projScale(e.z))}px serif`;
      ctx.fillText(['🛸', '👾', '🦇'][e.kind], e.x, y);
    }
    if (cur.boss) {
      const b = cur.boss;
      ctx.fillStyle = '#334155'; ctx.fillRect(b.x - 110, HORIZON - 64, 220, 72);
      ctx.font = '58px serif'; ctx.fillText('🛸', b.x, HORIZON - 6);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(b.x, HORIZON - 28, 17 + Math.sin(b.t * 6) * 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#00000066'; ctx.fillRect(b.x - 110, HORIZON - 82, 220, 10);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(b.x - 110, HORIZON - 82, 220 * Math.max(0, b.hp / b.max), 10);
    }
    for (const sh of cur.shots) {
      const y = projY(Math.max(0, sh.z));
      ctx.fillStyle = sh.pierce ? '#f0abfc' : '#fde68a';
      const wdt = sh.pierce ? 8 : 4;
      ctx.fillRect(sh.x - wdt / 2, y - 16 * projScale(sh.z), wdt, 22 * projScale(sh.z));
    }
    ctx.fillStyle = '#f472b6';
    for (const sh of cur.eShots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 5, 0, Math.PI * 2); ctx.fill(); }
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '46px serif'; ctx.fillText('✈️', cur.x, cur.y + 16);
      ctx.fillStyle = '#f97316';
      ctx.beginPath(); ctx.moveTo(cur.x - 8, cur.y + 24); ctx.lineTo(cur.x + 8, cur.y + 24); ctx.lineTo(cur.x, cur.y + 42 + Math.random() * 9); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · ${cur.boss ? 'DREADNOUGHT' : `Squadron left ${cur.spawnLeft + cur.enemies.length}`} · ⚡×${cur.charge}`, 12, 22);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-4" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="exerion-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['⚡', s.charge]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Exerion playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('◀', 'arrowleft')}{touchBtn('▲', 'arrowup')}
        <button type="button" className="btn-primary !px-5" aria-label="Fire"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>🔫 Fire</button>
        <button type="button" className="btn-secondary !px-4" aria-label="Charge shot"
          onPointerDown={() => keys.current.add('x')} onPointerUp={() => keys.current.delete('x')} onPointerLeave={() => keys.current.delete('x')}>⚡</button>
        {touchBtn('▼', 'arrowdown')}{touchBtn('▶', 'arrowright')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Enemies grow as they swoop in — shoot them before they reach you · X piercing charge shot · dreadnought each stage.</p>
    </div>
  );
}
