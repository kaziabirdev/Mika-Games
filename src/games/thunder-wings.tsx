import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Thunder Wings: Thunder Force-style vertical shooter — speed through
// waves of fighters and ground turrets, power up your cannons, bomb to
// clear the screen, and bring down the dreadnought boss.
const W = 640, H = 560;
interface Enemy { x: number; y: number; vx: number; vy: number; hp: number; kind: 'fighter' | 'weaver' | 'turret' | 'carrier' | 'boss'; t: number; fireT: number }
interface Bullet { x: number; y: number; vx: number; vy: number; foe: boolean }
interface Pickup { x: number; y: number; kind: 'power' | 'bomb' | 'life' }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; score: number; lives: number;
  power: number; bombs: number; kills: number; wave: number; enemies: Enemy[]; bullets: Bullet[];
  pickups: Pickup[]; spawnT: number; bossSpawned: boolean; bossHp: number; bossMax: number;
  invuln: number; flash: number; scroll: number; msg: string;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 80, score: 0, lives: 3, power: 1, bombs: 2, kills: 0, wave: 1,
  enemies: [], bullets: [], pickups: [], spawnT: 0.4, bossSpawned: false, bossHp: 0, bossMax: 1,
  invuln: 0, flash: 0, scroll: 0, msg: '⚡ Thunder Wings! Hold Space to fire, X for a screen-clearing bomb.',
});

export default function ThunderWings() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const bombQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('thunder-wings');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      keys.current.add(e.key.toLowerCase());
      if ((e.key.toLowerCase() === 'x' || e.key.toLowerCase() === 'b') && !e.repeat) bombQ.current = true;
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const spawnWave = (cur: S) => {
    const n = 4 + cur.wave;
    const pattern = cur.wave % 3;
    for (let i = 0; i < n; i++) {
      const kind: Enemy['kind'] = i % 5 === 4 ? 'carrier' : i % 3 === 2 ? 'weaver' : 'fighter';
      const x = pattern === 0 ? 70 + i * (W - 140) / Math.max(1, n - 1)
        : pattern === 1 ? W / 2 + (i - n / 2) * 52
        : 60 + (i % 4) * 150 + Math.random() * 40;
      cur.enemies.push({ x: Math.max(34, Math.min(W - 34, x)), y: -30 - i * 46, vx: 0, vy: 92 + cur.wave * 7, hp: kind === 'carrier' ? 6 : 2, kind, t: Math.random() * 6, fireT: 1 + Math.random() * 1.6 });
    }
    if (cur.wave % 2 === 0) {
      for (const x of [70, W - 70]) cur.enemies.push({ x, y: -40, vx: 0, vy: 46, hp: 5, kind: 'turret', t: 0, fireT: 1.4 });
    }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.scroll = (cur.scroll + dt * 130) % 64;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.flash = Math.max(0, cur.flash - dt);
    const sp = 345;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.x -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.x += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.y -= sp * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.y += sp * dt;
    cur.x = Math.max(24, Math.min(W - 24, cur.x));
    cur.y = Math.max(H * 0.35, Math.min(H - 36, cur.y));
    // fire
    if ((keys.current.has(' ') || keys.current.has('z')) && (cur.bullets.filter((b) => !b.foe).length === 0 || Math.min(...cur.bullets.filter((b) => !b.foe).map((b) => Math.abs(b.y - cur.y))) > 64)) {
      const spreads = cur.power === 1 ? [0] : cur.power === 2 ? [-70, 70] : cur.power === 3 ? [-120, 0, 120] : [-170, -60, 60, 170];
      for (const vx of spreads) cur.bullets.push({ x: cur.x + vx * 0.05, y: cur.y - 24, vx, vy: -620, foe: false });
      sfx.click();
    }
    // bomb
    if (bombQ.current) {
      bombQ.current = false;
      if (cur.bombs > 0) {
        cur.bombs--; cur.flash = 0.4; sfx.hit();
        cur.bullets = cur.bullets.filter((b) => !b.foe);
        for (const e of [...cur.enemies]) {
          e.hp -= 8;
          if (e.hp <= 0) {
            cur.kills++; cur.score += e.kind === 'boss' ? 3000 : 150;
            if (e.kind === 'boss') { cur.bossSpawned = false; cur.wave++; cur.msg = '💥 Dreadnought destroyed! +3000 — next sector!'; }
            cur.enemies.splice(cur.enemies.indexOf(e), 1);
          }
        }
        cur.msg = '💣 Thunder bomb!';
      } else cur.msg = 'No bombs left — grab a 💣 pickup!';
    }
    // spawning / boss
    if (!cur.bossSpawned && cur.enemies.length === 0) {
      cur.spawnT -= dt;
      if (cur.spawnT <= 0) {
        if (cur.wave % 4 === 0 && cur.kills > 0) {
          cur.bossSpawned = true;
          cur.bossMax = cur.bossHp = 55 + cur.wave * 8;
          cur.enemies.push({ x: W / 2, y: -70, vx: 70, vy: 42, hp: cur.bossHp, kind: 'boss', t: 0, fireT: 1 });
          cur.msg = '🚨 DREADNOUGHT approaching! Bomb it or wear it down!';
          sfx.over();
        } else {
          spawnWave(cur);
          cur.msg = `⚡ Wave ${cur.wave} incoming!`;
        }
        cur.spawnT = 0.8;
      }
    }
    // enemies move + fire
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === 'boss') {
        if (e.y < 96) e.y += e.vy * dt;
        else { e.x += e.vx * dt; if (e.x < 110 || e.x > W - 110) e.vx *= -1; }
        cur.bossHp = Math.max(0, e.hp);
      } else if (e.kind === 'weaver') {
        e.y += e.vy * dt; e.x += Math.sin(e.t * 3.4) * 150 * dt;
      } else {
        e.y += e.vy * dt;
        if (e.kind === 'fighter') e.x += Math.sign(cur.x - e.x) * 26 * dt;
      }
      e.fireT -= dt;
      if (e.fireT <= 0 && e.y > 10 && e.y < cur.y - 60) {
        e.fireT = e.kind === 'boss' ? 0.85 : Math.max(1.15, 2.3 - cur.wave * 0.12) + Math.random();
        const dx = cur.x - e.x, dy = cur.y - e.y;
        const len = Math.hypot(dx, dy) || 1;
        const bs = e.kind === 'boss' ? 235 : 205;
        cur.bullets.push({ x: e.x, y: e.y + 18, vx: dx / len * bs, vy: dy / len * bs, foe: true });
        if (e.kind === 'boss') for (const a of [-0.45, 0.45]) {
          const ca = Math.cos(a), sa = Math.sin(a);
          cur.bullets.push({ x: e.x, y: e.y + 18, vx: (dx * ca - dy * sa) / len * bs, vy: (dx * sa + dy * ca) / len * bs, foe: true });
        }
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.y < H + 60);
    // bullets
    for (const b of cur.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; }
    cur.bullets = cur.bullets.filter((b) => b.y > -30 && b.y < H + 30 && b.x > -30 && b.x < W + 30);
    const deadBullets = new Set<Bullet>();
    for (const b of cur.bullets) {
      if (b.foe) continue;
      const e = cur.enemies.find((en) => Math.abs(en.x - b.x) < (en.kind === 'boss' ? 78 : 27) && Math.abs(en.y - b.y) < (en.kind === 'boss' ? 44 : 27));
      if (!e) continue;
      deadBullets.add(b);
      e.hp--; sfx.eat();
      if (e.hp <= 0) {
        cur.kills++;
        cur.score += e.kind === 'boss' ? 3000 : e.kind === 'carrier' ? 300 : e.kind === 'turret' ? 200 : 100;
        if (e.kind === 'carrier') cur.pickups.push({ x: e.x, y: e.y, kind: Math.random() < 0.65 ? 'power' : Math.random() < 0.7 ? 'bomb' : 'life' });
        if (e.kind === 'boss') {
          cur.bossSpawned = false; cur.wave++; cur.bombs = Math.min(5, cur.bombs + 1);
          cur.msg = '💥 Dreadnought destroyed! +3000 — next sector, faster waves!';
          sfx.win();
        }
        cur.enemies.splice(cur.enemies.indexOf(e), 1);
        if (cur.enemies.length === 0 && !cur.bossSpawned) { cur.wave++; }
      }
    }
    cur.bullets = cur.bullets.filter((b) => !deadBullets.has(b));
    // pickups
    for (const p of cur.pickups) p.y += 125 * dt;
    cur.pickups = cur.pickups.filter((p) => {
      if (Math.hypot(p.x - cur.x, p.y - cur.y) < 36) {
        if (p.kind === 'power') { cur.power = Math.min(4, cur.power + 1); cur.msg = `🔫 Cannon power ${cur.power}!`; }
        else if (p.kind === 'bomb') { cur.bombs = Math.min(5, cur.bombs + 1); cur.msg = '💣 +1 bomb'; }
        else { cur.lives = Math.min(6, cur.lives + 1); cur.msg = '❤️ Extra life!'; }
        cur.score += 100; sfx.score();
        return false;
      }
      return p.y < H + 30;
    });
    // player hit
    const hitBullet = cur.bullets.some((b) => b.foe && Math.hypot(b.x - cur.x, b.y - cur.y) < 19);
    const hitEnemy = cur.enemies.some((e) => Math.abs(e.x - cur.x) < (e.kind === 'boss' ? 82 : 34) && Math.abs(e.y - cur.y) < (e.kind === 'boss' ? 50 : 34));
    if ((hitBullet || hitEnemy) && cur.invuln <= 0) {
      cur.lives--; cur.power = Math.max(1, cur.power - 1); cur.invuln = 2; sfx.hit();
      cur.bullets = cur.bullets.filter((b) => !b.foe);
      if (cur.lives <= 0) {
        cur.phase = 'over'; cur.msg = `💥 Shot down on wave ${cur.wave} — score ${cur.score}, ${cur.kills} kills.`;
        submit(cur.score); sfx.over();
      } else cur.msg = `💥 Hit! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left, cannon power ${cur.power}.`;
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#082f49'); grad.addColorStop(1, '#0c4a6e');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(125,211,252,0.25)'; g.lineWidth = 2;
    for (let y = -64 + cur.scroll; y < H; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.font = '20px serif'; g.textAlign = 'center';
    for (let i = 0; i < 9; i++) g.fillText('☁️', (i * 173) % W, ((i * 211 + cur.scroll * 2) % (H + 60)) - 30);
    for (const p of cur.pickups) { g.font = '28px serif'; g.fillText(p.kind === 'power' ? '🔫' : p.kind === 'bomb' ? '💣' : '❤️', p.x, p.y + 9); }
    for (const e of cur.enemies) {
      g.font = e.kind === 'boss' ? '104px serif' : '40px serif';
      g.fillText(e.kind === 'boss' ? '🛸' : e.kind === 'turret' ? '🗼' : e.kind === 'carrier' ? '🛩️' : '✈️', e.x, e.y + (e.kind === 'boss' ? 36 : 14));
    }
    if (cur.bossSpawned) {
      g.fillStyle = '#7f1d1d'; g.fillRect(70, 14, W - 140, 13);
      g.fillStyle = '#ef4444'; g.fillRect(70, 14, (W - 140) * cur.bossHp / cur.bossMax, 13);
      g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText('DREADNOUGHT', W / 2, 25);
    }
    for (const b of cur.bullets) {
      g.beginPath();
      g.fillStyle = b.foe ? '#f87171' : '#fde68a';
      g.arc(b.x, b.y, b.foe ? 5 : 4, 0, Math.PI * 2); g.fill();
    }
    if (cur.invuln <= 0 || Math.floor(cur.invuln * 10) % 2 === 0) {
      g.font = '46px serif'; g.fillText('🚀', cur.x, cur.y + 16);
    }
    if (cur.flash > 0) { g.fillStyle = `rgba(253,224,71,${cur.flash})`; g.fillRect(0, 0, W, H); }
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText(`Wave ${cur.wave}`, 14, 26);
  };
  useEffect(draw);
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cur = sRef.current;
    cur.x = (e.clientX - rect.left) / rect.width * W;
    cur.y = Math.max(H * 0.35, Math.min(H - 36, (e.clientY - rect.top) / rect.height * H));
    if (e.buttons) keys.current.add(' ');
  };
  const press = (k: string, down: boolean) => { if (down) keys.current.add(k); else keys.current.delete(k); };
  return (
    <div data-testid="thunder-wings-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-wave={s.wave} data-power={s.power}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Wave', s.wave], ['🔫 Power', s.power], ['💣', s.bombs]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[640px] rounded-2xl shadow"
        onPointerMove={pointer} onPointerDown={pointer} onPointerUp={() => keys.current.delete(' ')} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {([['◀', 'arrowleft'], ['▲', 'arrowup'], ['▼', 'arrowdown'], ['▶', 'arrowright']] as const).map(([label, k]) => (
          <button key={k} type="button" className="btn-secondary !px-4" onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)}>🔫 Fire</button>
        <button type="button" className="btn-secondary" onPointerDown={() => { bombQ.current = true; }}>💣 Bomb</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD or drag · hold Space to fire · X = thunder bomb (clears bullets, heavy damage) · carriers drop 🔫💣❤️.</p>
    </div>
  );
}
