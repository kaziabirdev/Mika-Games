import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Jungle Commando (run-and-gun): sprint right, jump platforms, aim 8 ways,
// blast soldiers and turrets, grab spread-shot power-ups, destroy the
// fortress core at the end of each stage. One hit costs a life.
const W = 760, H = 440, GROUND = H - 52;
interface Platform { x: number; y: number; w: number }
interface Enemy { x: number; y: number; vy: number; hp: number; kind: 'soldier' | 'turret' | 'runner'; shootCd: number; dead: boolean }
interface Bullet { x: number; y: number; vx: number; vy: number; friendly: boolean }
interface Power { x: number; y: number; vy: number; taken: boolean }
interface State {
  px: number; py: number; vy: number; facing: 1 | -1; onGround: boolean; cam: number;
  enemies: Enemy[]; bullets: Bullet[]; powers: Power[]; platforms: Platform[];
  score: number; lives: number; level: number; worldLen: number; coreHp: number; coreMax: number;
  spawnCd: number; fireCd: number; spreadTimer: number; invincible: number; msg: string; msgTimer: number; kills: number;
}

function makeLevel(level: number, score: number, lives: number): State {
  const worldLen = 3600 + level * 500;
  const platforms: Platform[] = [];
  for (let x = 520; x < worldLen - 500; x += 430) {
    platforms.push({ x, y: GROUND - 96, w: 150 });
    platforms.push({ x: x + 210, y: GROUND - 168, w: 130 });
  }
  const enemies: Enemy[] = [];
  for (let x = 760; x < worldLen - 420; x += 520 - Math.min(160, level * 24)) {
    const kind = Math.random() < 0.3 ? 'turret' : Math.random() < 0.45 ? 'runner' : 'soldier';
    enemies.push({
      x: x + Math.random() * 160, y: kind === 'turret' ? GROUND - 118 : GROUND - 22,
      vy: 0, hp: kind === 'turret' ? 5 : 1, kind, shootCd: 1 + Math.random() * 1.4, dead: false,
    });
  }
  return {
    px: 90, py: GROUND - 22, vy: 0, facing: 1, onGround: true, cam: 0,
    enemies, bullets: [], powers: [], platforms, score, lives, level, worldLen,
    coreHp: 26 + level * 8, coreMax: 26 + level * 8,
    spawnCd: 2, fireCd: 0, spreadTimer: 0, invincible: 1.2,
    msg: `Stage ${level}: reach the fortress and destroy its core!`, msgTimer: 2.6, kills: 0,
  };
}

export default function JungleCommando() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(makeLevel(1, 0, 3));
  const keysRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, progress: 0, core: 100 });
  const { best, submit } = useHighScore('jungle-commando');

  const start = () => { stateRef.current = makeLevel(1, 0, 3); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    keysRef.current.add(k);
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    s.msgTimer = Math.max(0, s.msgTimer - dt);
    s.invincible = Math.max(0, s.invincible - dt);
    s.fireCd -= dt; s.spawnCd -= dt;
    s.spreadTimer = Math.max(0, s.spreadTimer - dt);

    // Movement
    const left = keys.has('arrowleft') || keys.has('a');
    const right = keys.has('arrowright') || keys.has('d');
    const up = keys.has('arrowup') || keys.has('w');
    const down = keys.has('arrowdown') || keys.has('s');
    const crouch = down && s.onGround;
    if (left && !crouch) { s.px -= 265 * dt; s.facing = -1; }
    if (right && !crouch) { s.px += 265 * dt; s.facing = 1; }
    s.px = Math.max(24, Math.min(s.worldLen - 30, s.px));
    if ((keys.has('x') || keys.has('k')) && s.onGround && !crouch) { s.vy = -640; s.onGround = false; sfx.click(); }
    s.vy += 1650 * dt;
    const prevY = s.py;
    s.py += s.vy * dt;
    s.onGround = false;
    if (s.py >= GROUND - 22) { s.py = GROUND - 22; s.vy = 0; s.onGround = true; }
    for (const p of s.platforms) {
      if (s.vy >= 0 && prevY + 22 <= p.y + 4 && s.py + 22 >= p.y && s.px > p.x - 14 && s.px < p.x + p.w + 14) {
        s.py = p.y - 22; s.vy = 0; s.onGround = true;
      }
    }
    s.cam = Math.max(0, Math.min(s.worldLen - W, s.px - 240));

    // Shooting (8-way aim)
    if ((keys.has('z') || keys.has('j') || keys.has(' ')) && s.fireCd <= 0) {
      s.fireCd = 0.16;
      let ax: number = s.facing, ay = 0;
      if (up && (left || right)) ay = -0.72;
      else if (up) { ax = 0; ay = -1; }
      else if (down && !s.onGround && (left || right)) ay = 0.72;
      else if (down && !s.onGround) { ax = 0; ay = 1; }
      else if (crouch) ay = 0;
      const len = Math.hypot(ax, ay) || 1;
      const angles = s.spreadTimer > 0 ? [-0.17, 0, 0.17] : [0];
      for (const a of angles) {
        const cos = Math.cos(a), sin = Math.sin(a);
        const vx = (ax / len) * cos - (ay / len) * sin;
        const vy = (ax / len) * sin + (ay / len) * cos;
        s.bullets.push({ x: s.px + ax * 20, y: s.py - 6 + ay * 16, vx: vx * 760, vy: vy * 760, friendly: true });
      }
      sfx.click();
    }

    // Reinforcement spawns behind/ahead while advancing
    if (s.spawnCd <= 0 && s.px < s.worldLen - 700) {
      s.spawnCd = Math.max(1.5, 3.2 - s.level * 0.3);
      const fromRight = Math.random() < 0.75;
      s.enemies.push({
        x: s.cam + (fromRight ? W + 40 : -40), y: GROUND - 22, vy: 0, hp: 1,
        kind: Math.random() < 0.4 ? 'runner' : 'soldier', shootCd: 1.2, dead: false,
      });
    }

    // Enemies
    for (const e of s.enemies) {
      if (e.dead) continue;
      const dx = s.px - e.x;
      if (e.kind === 'runner') e.x += Math.sign(dx) * (150 + s.level * 12) * dt;
      else if (e.kind === 'soldier' && Math.abs(dx) > 240) e.x += Math.sign(dx) * 85 * dt;
      e.shootCd -= dt;
      if (e.kind !== 'runner' && e.shootCd <= 0 && Math.abs(dx) < 560 && Math.abs(s.py - e.y) < 260) {
        e.shootCd = Math.max(0.9, 1.9 - s.level * 0.16) + Math.random() * 0.7;
        const dy = (s.py - 8) - e.y;
        const len = Math.hypot(dx, dy) || 1;
        const sp = 300 + s.level * 22;
        s.bullets.push({ x: e.x, y: e.y - 8, vx: (dx / len) * sp, vy: (dy / len) * sp, friendly: false });
      }
      if (s.invincible <= 0 && Math.abs(e.x - s.px) < 28 && Math.abs(e.y - s.py) < 38) killPlayer(s);
    }

    // Bullets
    const coreX = s.worldLen - 130, coreY = GROUND - 120;
    for (const b of s.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.friendly) {
        for (const e of s.enemies) {
          if (!e.dead && Math.abs(b.x - e.x) < 24 && Math.abs(b.y - e.y) < 34) {
            e.hp--; b.x = -9999;
            if (e.hp <= 0) {
              e.dead = true; s.kills++;
              const pts = e.kind === 'turret' ? 300 : 100;
              s.score += pts; sfx.score();
              if (Math.random() < 0.16) s.powers.push({ x: e.x, y: e.y - 30, vy: -60, taken: false });
            } else sfx.hit();
            break;
          }
        }
        if (b.x > coreX - 46 && b.x < coreX + 46 && b.y > coreY - 62 && b.y < coreY + 62 && s.coreHp > 0) {
          b.x = -9999; s.coreHp--; s.score += 50; sfx.hit();
          if (s.coreHp <= 0) {
            const next = makeLevel(s.level + 1, s.score + 1500, s.lives);
            next.msg = `Fortress destroyed! +1500 — Stage ${s.level + 1}`; next.msgTimer = 2.8;
            stateRef.current = next; sfx.win();
            break;
          }
        }
      } else if (s.invincible <= 0 && Math.abs(b.x - s.px) < 17 && Math.abs(b.y - (s.py - 4)) < 30 && !crouch || (s.invincible <= 0 && crouch && Math.abs(b.x - s.px) < 20 && Math.abs(b.y - (s.py + 8)) < 16)) {
        b.x = -9999; killPlayer(s);
      }
    }
    const cur = stateRef.current;
    cur.bullets = cur.bullets.filter((b) => b.x > cur.cam - 120 && b.x < cur.cam + W + 160 && b.y > -60 && b.y < H + 40);
    cur.enemies = cur.enemies.filter((e) => !e.dead && e.x > cur.cam - 320);

    // Power-ups
    for (const p of cur.powers) {
      if (p.taken) continue;
      p.vy += 700 * dt; p.y += p.vy * dt;
      if (p.y > GROUND - 18) { p.y = GROUND - 18; p.vy = 0; }
      if (Math.abs(p.x - cur.px) < 32 && Math.abs(p.y - cur.py) < 42) {
        p.taken = true; cur.spreadTimer = 14; cur.score += 200;
        cur.msg = 'Spread shot! 🔱 14s'; cur.msgTimer = 1.8; sfx.score();
      }
    }

    function killPlayer(st: State) {
      if (phase !== 'playing' || st.invincible > 0) return;
      st.lives--; sfx.hit();
      if (st.lives <= 0) { submit(st.score); sfx.over(); setPhase('over'); }
      else {
        st.px = Math.max(60, st.cam + 90); st.py = GROUND - 22; st.vy = 0;
        st.invincible = 2.2; st.spreadTimer = 0;
        st.bullets = st.bullets.filter((b) => b.friendly);
        st.msg = `Hit! ${st.lives} ${st.lives === 1 ? 'life' : 'lives'} left.`; st.msgTimer = 1.8;
      }
    }

    setHud((h) => {
      const next = {
        score: cur.score, lives: cur.lives, level: cur.level,
        progress: Math.min(100, Math.floor((cur.px / (cur.worldLen - 130)) * 100)),
        core: Math.max(0, Math.ceil((cur.coreHp / cur.coreMax) * 100)),
      };
      return JSON.stringify(h) !== JSON.stringify(next) ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#164e2e'); grad.addColorStop(0.65, '#14532d'); grad.addColorStop(1, '#052e16');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // parallax trees
    ctx.font = '64px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) {
      const x = ((i * 170 - (s.cam * 0.35) % 170) + W) % (W + 170) - 85;
      ctx.globalAlpha = 0.5; ctx.fillText(i % 2 ? '🌴' : '🌳', x, GROUND - 70); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#3f2d16'; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#65a30d'; ctx.fillRect(0, GROUND, W, 10);
    const toX = (x: number) => x - s.cam;
    // platforms
    for (const p of s.platforms) {
      const x = toX(p.x);
      if (x + p.w < 0 || x > W) continue;
      ctx.fillStyle = '#78716c'; ctx.beginPath(); ctx.roundRect(x, p.y, p.w, 14, 6); ctx.fill();
      ctx.fillStyle = '#84cc16'; ctx.fillRect(x, p.y, p.w, 5);
    }
    // fortress core
    const coreX = toX(s.worldLen - 130), coreY = GROUND - 120;
    if (coreX > -160 && coreX < W + 160) {
      ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.roundRect(coreX - 62, GROUND - 230, 124, 230, 10); ctx.fill();
      ctx.fillStyle = '#1e293b'; ctx.fillRect(coreX - 62, GROUND - 230, 124, 26);
      ctx.font = '74px serif'; ctx.fillText('🏯', coreX, GROUND - 180);
      const pulse = 1 + Math.sin(performance.now() / 160) * 0.08;
      ctx.font = `${Math.round(56 * pulse)}px serif`; ctx.fillText('🔴', coreX, coreY);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(coreX - 52, coreY - 86, 104, 12);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(coreX - 50, coreY - 84, 100 * Math.max(0, s.coreHp / s.coreMax), 8);
    }
    // powers
    ctx.font = '30px serif';
    for (const p of s.powers) if (!p.taken) ctx.fillText('🔱', toX(p.x), p.y);
    // enemies
    for (const e of s.enemies) {
      if (e.dead) continue;
      const x = toX(e.x);
      if (x < -50 || x > W + 50) continue;
      ctx.font = e.kind === 'turret' ? '42px serif' : '38px serif';
      ctx.fillText(e.kind === 'turret' ? '🗼' : e.kind === 'runner' ? '🏃' : '💂', x, e.y);
      if (e.kind === 'turret' && e.hp < 5) {
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - 22, e.y - 36, 44, 7);
        ctx.fillStyle = '#f97316'; ctx.fillRect(x - 21, e.y - 35, 42 * (e.hp / 5), 5);
      }
    }
    // bullets
    for (const b of s.bullets) {
      ctx.fillStyle = b.friendly ? '#fde047' : '#f87171';
      ctx.beginPath(); ctx.arc(toX(b.x), b.y, b.friendly ? 4 : 5, 0, 7); ctx.fill();
    }
    // player
    const blink = s.invincible > 0 && Math.floor(performance.now() / 120) % 2 === 0;
    if (!blink) {
      ctx.save();
      ctx.translate(toX(s.px), s.py);
      ctx.scale(s.facing, 1);
      ctx.font = '40px serif'; ctx.fillText('🪖', 0, -14); ctx.fillText('🏃', 0, 12);
      ctx.font = '24px serif'; ctx.fillText('🔫', 24, -2);
      ctx.restore();
      if (s.spreadTimer > 0) { ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#fde68a'; ctx.fillText(`🔱 ${Math.ceil(s.spreadTimer)}s`, toX(s.px), s.py - 48); }
    }
    if (s.msgTimer > 0 && s.msg) {
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.font = 'bold 17px system-ui';
      const w = ctx.measureText(s.msg).width + 44;
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 12, w, 36, 18); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(s.msg, W / 2, 31);
    }
  };
  useEffect(() => { draw(); }, [phase]);

  const holdBtn = (label: string, key: string, aria: string) => (
    <button type="button" aria-label={aria} className="btn-secondary !px-4 !py-3 text-lg touch-none select-none"
      onPointerDown={(e) => { e.preventDefault(); keysRef.current.add(key); }}
      onPointerUp={() => keysRef.current.delete(key)} onPointerLeave={() => keysRef.current.delete(key)}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['Score', hud.score], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '—'], ['Stage', hud.level], ['Progress', `${hud.progress}%`], ['Core HP', `${hud.core}%`], ['Best', best]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="jungle-commando-board" data-score={hud.score} data-progress={hud.progress}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Jungle Commando board. Run, jump and shoot to the fortress." />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `Game over — score ${hud.score}` : '🪖 Jungle Commando'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-1">{holdBtn('◀', 'arrowleft', 'Move left')}{holdBtn('▶', 'arrowright', 'Move right')}{holdBtn('▲', 'arrowup', 'Aim up')}</div>
        <div className="flex gap-1">{holdBtn('⬆ Jump', 'x', 'Jump')}{holdBtn('🔫 Fire', 'z', 'Fire')}</div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Arrows/WASD move and aim (diagonals too), X jumps, hold Z to fire. Crouch with ↓. One hit costs a life — grab 🔱 spread shots and destroy the fortress core!</p>
    </div>
  );
}
