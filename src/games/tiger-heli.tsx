import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Tiger Heli-style vertical shooter: pilot a helicopter over scrolling
// terrain, blast tanks and turrets on the ground and choppers in the
// air, collect side pods that add wing guns, and save your bombs (X)
// for the fortress boss at the end of each stage.
const W = 720, H = 520;
interface Target { x: number; y: number; kind: 'tank' | 'turret' | 'chopper' | 'carrier'; hp: number; t: number; vx: number }
interface Shot { x: number; y: number; vx: number; vy: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; targets: Target[]; shots: Shot[]; eShots: Shot[];
  score: number; lives: number; stage: number; kills: number; pods: number; bombs: number; invuln: number; fireCd: number;
  scroll: number; spawnT: number; spawned: number; quota: number; boss: { x: number; y: number; hp: number; maxHp: number; t: number } | null;
  msg: string;
}
const fresh = (): S => ({
  phase: 'play', x: W / 2, y: H - 80, targets: [], shots: [], eShots: [],
  score: 0, lives: 3, stage: 1, kills: 0, pods: 0, bombs: 3, invuln: 0, fireCd: 0,
  scroll: 0, spawnT: 0.6, spawned: 0, quota: 26, boss: null,
  msg: '🚁 Tiger Heli — arrows fly, Space fires, X drops a bomb. Grab pods for wing guns!',
});

export default function TigerHeli() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const bombQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('tiger-heli');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat && (e.key.toLowerCase() === 'x' || e.key.toLowerCase() === 'b')) bombQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    cur.pods = Math.max(0, cur.pods - 1);
    if (cur.lives <= 0) {
      cur.phase = 'over';
      cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage}, ${cur.kills} kills.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.eShots = []; cur.invuln = 2; cur.x = W / 2; cur.y = H - 80;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.fireCd -= dt;
    cur.scroll = (cur.scroll + (62 + cur.stage * 8) * dt) % 96;
    const sp = 330;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.x -= sp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.x += sp * dt;
    if (keys.current.has('arrowup') || keys.current.has('w')) cur.y -= sp * 0.85 * dt;
    if (keys.current.has('arrowdown') || keys.current.has('s')) cur.y += sp * 0.85 * dt;
    cur.x = Math.max(30, Math.min(W - 30, cur.x));
    cur.y = Math.max(120, Math.min(H - 36, cur.y));
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.fireCd <= 0) {
      cur.fireCd = 0.15;
      cur.shots.push({ x: cur.x, y: cur.y - 22, vx: 0, vy: -580 });
      if (cur.pods >= 1) cur.shots.push({ x: cur.x - 34, y: cur.y - 8, vx: -26, vy: -580 });
      if (cur.pods >= 2) cur.shots.push({ x: cur.x + 34, y: cur.y - 8, vx: 26, vy: -580 });
      sfx.click();
    }
    if (bombQ.current) {
      bombQ.current = false;
      if (cur.bombs > 0) {
        cur.bombs--;
        cur.eShots = [];
        for (const t of cur.targets) {
          if (t.kind !== 'carrier') { t.hp -= 3; if (t.hp <= 0) { t.y = H + 999; cur.kills++; cur.score += 100; } }
        }
        if (cur.boss) cur.boss.hp -= 14;
        cur.msg = '💣 Bomb away! Screen cleared.';
        sfx.hit();
      }
    }
    cur.shots = cur.shots.filter((sh) => { sh.x += sh.vx * dt; sh.y += sh.vy * dt; return sh.y > -14; });
    cur.eShots = cur.eShots.filter((sh) => { sh.x += sh.vx * dt; sh.y += sh.vy * dt; return sh.y < H + 14 && sh.x > -14 && sh.x < W + 14; });
    // spawn ground + air targets until quota, then the fortress boss
    cur.spawnT -= dt;
    if (!cur.boss && cur.spawned < cur.quota && cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.42, 0.95 - cur.stage * 0.07);
      cur.spawned++;
      const roll = Math.random();
      const kind = cur.spawned % 9 === 0 ? 'carrier' : roll < 0.42 ? 'tank' : roll < 0.68 ? 'turret' : 'chopper';
      cur.targets.push({
        x: 50 + Math.random() * (W - 100), y: -34, kind,
        hp: kind === 'turret' ? 3 : kind === 'carrier' ? 2 : 1,
        t: Math.random() * 6, vx: kind === 'chopper' ? (Math.random() < 0.5 ? -70 : 70) : 0,
      });
    }
    if (!cur.boss && cur.spawned >= cur.quota && cur.targets.length === 0) {
      cur.boss = { x: W / 2, y: 96, hp: 42 + cur.stage * 16, maxHp: 42 + cur.stage * 16, t: 0 };
      cur.msg = '🏰 Fortress boss! Dodge the spread fire — bombs (X) deal heavy damage.';
      sfx.over();
    }
    const scrollSp = 62 + cur.stage * 8;
    for (const t of cur.targets) {
      t.t += dt;
      t.y += (t.kind === 'chopper' ? 118 + cur.stage * 10 : scrollSp) * dt;
      if (t.kind === 'chopper') { t.x += Math.sin(t.t * 2.4) * 90 * dt + t.vx * dt; t.x = Math.max(34, Math.min(W - 34, t.x)); }
      if (t.kind === 'tank') t.x += Math.sin(t.t * 0.9) * 26 * dt;
      const fireRate = t.kind === 'turret' ? 0.5 : t.kind === 'chopper' ? 0.34 : t.kind === 'tank' ? 0.2 : 0;
      if (fireRate && t.y > 30 && t.y < cur.y - 40 && Math.random() < dt * fireRate * (0.8 + cur.stage * 0.18)) {
        const dx = cur.x - t.x, dy = cur.y - t.y, d = Math.hypot(dx, dy) || 1;
        const bs = 215 + cur.stage * 16;
        cur.eShots.push({ x: t.x, y: t.y + 14, vx: dx / d * bs, vy: dy / d * bs });
      }
    }
    cur.targets = cur.targets.filter((t) => t.y < H + 44);
    if (cur.boss) {
      const b = cur.boss;
      b.t += dt;
      b.x = W / 2 + Math.sin(b.t * 0.55) * (W / 2 - 130);
      if (Math.random() < dt * 1.5) {
        for (const off of [-0.32, 0, 0.32]) {
          const ang = Math.atan2(cur.y - b.y, cur.x - b.x) + off;
          cur.eShots.push({ x: b.x, y: b.y + 30, vx: Math.cos(ang) * 235, vy: Math.sin(ang) * 235 });
        }
      }
      if (b.hp <= 0) {
        cur.score += 1500; cur.kills++;
        cur.stage++;
        cur.quota = 24 + cur.stage * 4;
        cur.spawned = 0; cur.spawnT = 1.2; cur.boss = null;
        cur.bombs = Math.min(5, cur.bombs + 1);
        cur.msg = `🎉 Fortress destroyed! +1500, +1 bomb. Stage ${cur.stage}.`;
        sfx.win();
      }
    }
    // shots vs targets/boss
    for (const sh of cur.shots) {
      let consumed = false;
      for (const t of cur.targets) {
        if (Math.abs(sh.x - t.x) < 27 && Math.abs(sh.y - t.y) < 26) {
          consumed = true; t.hp--;
          if (t.hp <= 0) {
            t.y = H + 999; cur.kills++;
            if (t.kind === 'carrier') {
              if (cur.pods < 2) { cur.pods++; cur.msg = `🛰️ Side pod attached! Wing guns: ${cur.pods}.`; }
              else { cur.bombs = Math.min(5, cur.bombs + 1); cur.msg = '💣 Carrier dropped a bomb!'; }
              cur.score += 300; sfx.score();
            } else { cur.score += t.kind === 'turret' ? 200 : 100; sfx.eat(); }
          }
          break;
        }
      }
      if (!consumed && cur.boss && Math.abs(sh.x - cur.boss.x) < 74 && Math.abs(sh.y - cur.boss.y) < 46) {
        consumed = true; cur.boss.hp--; cur.score += 10;
      }
      if (consumed) sh.y = -999;
    }
    cur.shots = cur.shots.filter((sh) => sh.y > -100);
    cur.targets = cur.targets.filter((t) => t.y < H + 44);
    if (cur.invuln <= 0) {
      if (cur.targets.some((t) => t.kind === 'chopper' && Math.abs(t.x - cur.x) < 34 && Math.abs(t.y - cur.y) < 32)) { loseLife(cur, 'Mid-air collision!'); return; }
      if (cur.eShots.some((sh) => Math.abs(sh.x - cur.x) < 17 && Math.abs(sh.y - cur.y) < 19)) { loseLife(cur, 'Shot down!'); return; }
    }
    draw();
    sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    ctx.fillStyle = '#365314'; ctx.fillRect(0, 0, W, H);
    // scrolling terrain stripes + road
    ctx.fillStyle = '#3f6212';
    for (let y = -96 + cur.scroll; y < H; y += 96) ctx.fillRect(0, y, W, 44);
    ctx.fillStyle = '#57534e'; ctx.fillRect(W / 2 - 56, 0, 112, H);
    ctx.fillStyle = '#facc15';
    for (let y = -48 + (cur.scroll % 48); y < H; y += 48) ctx.fillRect(W / 2 - 3, y, 6, 26);
    ctx.font = '30px serif'; ctx.textAlign = 'center';
    for (let i = 0; i < 8; i++) {
      const tx = (i * 173) % W, ty = ((i * 211 + cur.scroll * 3) % (H + 60)) - 30;
      if (Math.abs(tx - W / 2) > 90) ctx.fillText('🌲', tx, ty);
    }
    // targets
    ctx.font = '38px serif';
    for (const t of cur.targets) {
      if (t.kind === 'tank') {
        ctx.fillStyle = '#1a2e05'; ctx.fillRect(t.x - 20, t.y - 14, 40, 30);
        ctx.fillStyle = '#3f6212'; ctx.fillRect(t.x - 13, t.y - 10, 26, 20);
        ctx.fillStyle = '#111827'; ctx.fillRect(t.x - 3, t.y + 8, 6, 18);
        ctx.font = '38px serif';
      } else {
        ctx.fillText(t.kind === 'turret' ? '🏯' : t.kind === 'chopper' ? '🚁' : '🛰️', t.x, t.y + 13);
      }
    }
    // boss fortress
    if (cur.boss) {
      const b = cur.boss;
      ctx.font = '92px serif';
      ctx.fillText('🏰', b.x, b.y + 34);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(b.x - 80, b.y - 58, 160, 12);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(b.x - 78, b.y - 56, 156 * Math.max(0, b.hp) / b.maxHp, 8);
    }
    // shots
    ctx.fillStyle = '#fde68a';
    for (const sh of cur.shots) ctx.fillRect(sh.x - 2, sh.y - 9, 4, 14);
    ctx.fillStyle = '#f472b6';
    for (const sh of cur.eShots) { ctx.beginPath(); ctx.arc(sh.x, sh.y, 5, 0, Math.PI * 2); ctx.fill(); }
    // player heli + pods
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '26px serif';
      if (cur.pods >= 1) ctx.fillText('🛰️', cur.x - 36, cur.y + 8);
      if (cur.pods >= 2) ctx.fillText('🛰️', cur.x + 36, cur.y + 8);
      ctx.font = '46px serif';
      ctx.fillText('🚁', cur.x, cur.y + 16);
    }
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(cur.boss ? `Stage ${cur.stage} · FORTRESS` : `Stage ${cur.stage} · Targets ${Math.min(cur.spawned, cur.quota)}/${cur.quota}`, 12, 22);
  };
  useEffect(() => { draw(); });
  return (
    <div data-testid="tiger-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-pods={s.pods} data-bombs={s.bombs} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Bombs', s.bombs], ['Pods', s.pods]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Tiger Heli playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-4" aria-label="Left"
          onPointerDown={() => keys.current.add('arrowleft')} onPointerUp={() => keys.current.delete('arrowleft')} onPointerLeave={() => keys.current.delete('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-4" aria-label="Up"
          onPointerDown={() => keys.current.add('arrowup')} onPointerUp={() => keys.current.delete('arrowup')} onPointerLeave={() => keys.current.delete('arrowup')}>▲</button>
        <button type="button" className="btn-primary !px-5" aria-label="Fire"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>🔫 Fire</button>
        <button type="button" className="btn-secondary !px-4" aria-label="Bomb" onPointerDown={() => { bombQ.current = true; }}>💣</button>
        <button type="button" className="btn-secondary !px-4" aria-label="Down"
          onPointerDown={() => keys.current.add('arrowdown')} onPointerUp={() => keys.current.delete('arrowdown')} onPointerLeave={() => keys.current.delete('arrowdown')}>▼</button>
        <button type="button" className="btn-secondary !px-4" aria-label="Right"
          onPointerDown={() => keys.current.add('arrowright')} onPointerUp={() => keys.current.delete('arrowright')} onPointerLeave={() => keys.current.delete('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD fly · Space fire · X bomb (clears bullets, heavy boss damage) · carriers drop side pods, then bombs.</p>
    </div>
  );
}
