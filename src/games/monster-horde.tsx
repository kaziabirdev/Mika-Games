import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Monster Horde (arena survival): move to dodge, your wand auto-fires at the
// nearest monster. Collect XP gems, level up, and pick 1 of 3 upgrades.
// Survive as long as you can — the horde never stops growing.
const W = 760, H = 500, WORLD = 2600;
interface Enemy { x: number; y: number; hp: number; maxHp: number; speed: number; kind: number; elite: boolean; dead: boolean; touchCd: number }
interface Bolt { x: number; y: number; vx: number; vy: number; dmg: number }
interface Gem { x: number; y: number; value: number }
interface State {
  px: number; py: number; hp: number; maxHp: number; level: number; xp: number; xpNext: number;
  enemies: Enemy[]; bolts: Bolt[]; gems: Gem[]; time: number; kills: number; score: number;
  spawnCd: number; fireCd: number; dmg: number; fireRate: number; speed: number; multishot: number;
  magnet: number; armor: number; regen: number; msg: string; msgTimer: number;
}
const fresh = (): State => ({
  px: WORLD / 2, py: WORLD / 2, hp: 100, maxHp: 100, level: 1, xp: 0, xpNext: 5,
  enemies: [], bolts: [], gems: [], time: 0, kills: 0, score: 0,
  spawnCd: 0.4, fireCd: 0, dmg: 12, fireRate: 2.2, speed: 225, multishot: 1,
  magnet: 90, armor: 0, regen: 0, msg: 'Survive the horde!', msgTimer: 2.2,
});
interface Upgrade { icon: string; name: string; desc: string; apply: (s: State) => void }
const UPGRADES: Upgrade[] = [
  { icon: '🪄', name: 'Power Wand', desc: '+35% bolt damage', apply: (s) => { s.dmg *= 1.35; } },
  { icon: '⚡', name: 'Rapid Casting', desc: '+25% fire rate', apply: (s) => { s.fireRate *= 1.25; } },
  { icon: '🔱', name: 'Split Bolts', desc: '+1 bolt per volley', apply: (s) => { s.multishot += 1; } },
  { icon: '👟', name: 'Swift Boots', desc: '+12% move speed', apply: (s) => { s.speed *= 1.12; } },
  { icon: '❤️', name: 'Vitality', desc: '+25 max HP and heal 40', apply: (s) => { s.maxHp += 25; s.hp = Math.min(s.maxHp, s.hp + 40); } },
  { icon: '🧲', name: 'Gem Magnet', desc: '+70% pickup radius', apply: (s) => { s.magnet *= 1.7; } },
  { icon: '🛡️', name: 'Stone Skin', desc: 'Take 2 less damage per hit', apply: (s) => { s.armor += 2; } },
  { icon: '🌿', name: 'Regeneration', desc: 'Heal +0.8 HP per second', apply: (s) => { s.regen += 0.8; } },
];
const KINDS = ['🧟', '👹', '🦇', '🕷️', '👺', '💀'];

export default function MonsterHorde() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const joyRef = useRef<{ x: number; y: number } | null>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'levelup' | 'over'>('ready');
  const [choices, setChoices] = useState<Upgrade[]>([]);
  const [hud, setHud] = useState({ hp: 100, maxHp: 100, level: 1, xpPct: 0, time: 0, kills: 0, score: 0 });
  const { best, submit } = useHighScore('monster-horde');

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow')) e.preventDefault();
    keysRef.current.add(k);
    if (phase === 'levelup' && ['1', '2', '3'].includes(k)) pickUpgrade(Number(k) - 1);
  }, [phase, choices]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const pickUpgrade = (i: number) => {
    const u = choices[i];
    if (!u) return;
    u.apply(stateRef.current);
    stateRef.current.msg = `${u.icon} ${u.name}!`;
    stateRef.current.msgTimer = 1.6;
    sfx.score();
    setChoices([]);
    setPhase('playing');
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    s.time += dt;
    s.msgTimer = Math.max(0, s.msgTimer - dt);
    s.hp = Math.min(s.maxHp, s.hp + s.regen * dt);
    const minute = s.time / 60;

    // Movement: keys or drag joystick
    let mx = 0, my = 0;
    const keys = keysRef.current;
    if (keys.has('arrowleft') || keys.has('a')) mx -= 1;
    if (keys.has('arrowright') || keys.has('d')) mx += 1;
    if (keys.has('arrowup') || keys.has('w')) my -= 1;
    if (keys.has('arrowdown') || keys.has('s')) my += 1;
    if (joyRef.current && (Math.abs(joyRef.current.x) > 0.15 || Math.abs(joyRef.current.y) > 0.15)) {
      mx = joyRef.current.x; my = joyRef.current.y;
    }
    const mLen = Math.hypot(mx, my);
    if (mLen > 0.01) {
      s.px = Math.max(30, Math.min(WORLD - 30, s.px + (mx / Math.max(1, mLen)) * s.speed * dt));
      s.py = Math.max(30, Math.min(WORLD - 30, s.py + (my / Math.max(1, mLen)) * s.speed * dt));
    }

    // Spawning: ring around player, rate + strength scale with time
    s.spawnCd -= dt;
    if (s.spawnCd <= 0) {
      s.spawnCd = Math.max(0.22, 1.05 - minute * 0.14);
      const batch = 1 + Math.floor(minute * 1.6) + (Math.random() < 0.3 ? 1 : 0);
      for (let i = 0; i < batch && s.enemies.length < 220; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 520 + Math.random() * 160;
        const elite = Math.random() < 0.02 + minute * 0.008;
        const hpBase = (16 + minute * 26) * (elite ? 14 : 1);
        s.enemies.push({
          x: Math.max(20, Math.min(WORLD - 20, s.px + Math.cos(a) * r)),
          y: Math.max(20, Math.min(WORLD - 20, s.py + Math.sin(a) * r)),
          hp: hpBase, maxHp: hpBase,
          speed: (62 + Math.random() * 42 + minute * 9) * (elite ? 0.72 : 1),
          kind: Math.floor(Math.random() * Math.min(KINDS.length, 2 + Math.floor(minute) + 1)),
          elite, dead: false, touchCd: 0,
        });
      }
      if (Math.floor(s.time) % 60 === 0 && s.time > 2 && Math.random() < dt * 2) {
        s.msg = `${Math.floor(minute) + 1} minute${minute >= 1 ? 's' : ''} — the horde grows!`; s.msgTimer = 2;
      }
    }

    // Auto-fire at nearest enemies
    s.fireCd -= dt;
    if (s.fireCd <= 0 && s.enemies.length) {
      const sorted = [...s.enemies].filter((e) => !e.dead)
        .sort((a, b) => Math.hypot(a.x - s.px, a.y - s.py) - Math.hypot(b.x - s.px, b.y - s.py));
      const targets = sorted.slice(0, s.multishot);
      if (targets.length && Math.hypot(targets[0].x - s.px, targets[0].y - s.py) < 560) {
        s.fireCd = 1 / s.fireRate;
        for (const t of targets) {
          const dx = t.x - s.px, dy = t.y - s.py;
          const len = Math.hypot(dx, dy) || 1;
          s.bolts.push({ x: s.px, y: s.py - 10, vx: (dx / len) * 620, vy: (dy / len) * 620, dmg: s.dmg });
        }
        sfx.click();
      } else s.fireCd = 0.08;
    }

    // Bolts
    for (const b of s.bolts) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      for (const e of s.enemies) {
        if (!e.dead && Math.hypot(b.x - e.x, b.y - e.y) < (e.elite ? 40 : 26)) {
          e.hp -= b.dmg; b.x = -99999;
          if (e.hp <= 0) {
            e.dead = true; s.kills++;
            const pts = e.elite ? 250 : 10;
            s.score += pts;
            s.gems.push({ x: e.x, y: e.y, value: e.elite ? 12 : 1 });
            if (e.elite) { s.msg = 'Elite slain! +250 👑'; s.msgTimer = 1.8; sfx.score(); }
          }
          break;
        }
      }
    }
    s.bolts = s.bolts.filter((b) => b.x > -100 && Math.hypot(b.x - s.px, b.y - s.py) < 700);
    s.enemies = s.enemies.filter((e) => !e.dead);

    // Enemies chase + contact damage
    for (const e of s.enemies) {
      const dx = s.px - e.x, dy = s.py - e.y;
      const len = Math.hypot(dx, dy) || 1;
      if (len > 30) { e.x += (dx / len) * e.speed * dt; e.y += (dy / len) * e.speed * dt; }
      e.touchCd -= dt;
      if (len < (e.elite ? 52 : 38) && e.touchCd <= 0) {
        e.touchCd = 0.7;
        const dmg = Math.max(1, (e.elite ? 22 : 8 + minute * 2.2) - s.armor);
        s.hp -= dmg; sfx.hit();
        if (s.hp <= 0) {
          s.hp = 0;
          s.score += Math.floor(s.time) * 5;
          submit(s.score); sfx.over(); setPhase('over');
        }
      }
    }

    // XP gems magnet + collect
    for (const g of s.gems) {
      const dx = s.px - g.x, dy = s.py - g.y;
      const len = Math.hypot(dx, dy);
      if (len < s.magnet && len > 1) { g.x += (dx / len) * 380 * dt; g.y += (dy / len) * 380 * dt; }
    }
    const before = s.gems.length;
    s.gems = s.gems.filter((g) => {
      if (Math.hypot(g.x - s.px, g.y - s.py) < 30) { s.xp += g.value; return false; }
      return true;
    });
    if (s.gems.length < before && Math.random() < 0.4) sfx.eat();
    if (s.xp >= s.xpNext && phase === 'playing') {
      s.xp -= s.xpNext;
      s.level++;
      s.xpNext = Math.floor(5 + s.level * 3.2);
      const pool = [...UPGRADES].sort(() => Math.random() - 0.5).slice(0, 3);
      setChoices(pool);
      setPhase('levelup');
      sfx.win();
    }

    setHud((h) => {
      const next = {
        hp: Math.ceil(s.hp), maxHp: s.maxHp, level: s.level,
        xpPct: Math.min(100, Math.floor((s.xp / s.xpNext) * 100)),
        time: Math.floor(s.time), kills: s.kills, score: s.score + Math.floor(s.time) * 5,
      };
      return JSON.stringify(h) !== JSON.stringify(next) ? next : h;
    });
    draw();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const camX = Math.max(0, Math.min(WORLD - W, s.px - W / 2));
    const camY = Math.max(0, Math.min(WORLD - H, s.py - H / 2));
    ctx.fillStyle = '#1a1033'; ctx.fillRect(0, 0, W, H);
    // ground grid + decorations
    ctx.strokeStyle = 'rgba(139,92,246,.16)'; ctx.lineWidth = 1;
    const step = 95;
    for (let x = -(camX % step); x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = -(camY % step); y < H; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 40; i++) {
      const wx = (i * 613) % WORLD, wy = (i * 389 + 200) % WORLD;
      const x = wx - camX, y = wy - camY;
      if (x > -40 && x < W + 40 && y > -40 && y < H + 40) {
        ctx.globalAlpha = 0.55; ctx.fillText(i % 3 === 0 ? '🪦' : i % 3 === 1 ? '🌲' : '🍄', x, y); ctx.globalAlpha = 1;
      }
    }
    // world border
    ctx.strokeStyle = '#a855f7'; ctx.lineWidth = 5;
    ctx.strokeRect(-camX, -camY, WORLD, WORLD);
    // gems
    for (const g of s.gems) {
      const x = g.x - camX, y = g.y - camY;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      ctx.fillStyle = g.value > 1 ? '#f472b6' : '#22d3ee';
      ctx.beginPath(); ctx.arc(x, y, g.value > 1 ? 8 : 5, 0, 7); ctx.fill();
    }
    // bolts
    for (const b of s.bolts) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(b.x - camX, b.y - camY, 5, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(253,224,71,.35)';
      ctx.beginPath(); ctx.arc(b.x - camX, b.y - camY, 10, 0, 7); ctx.fill();
    }
    // enemies
    for (const e of s.enemies) {
      const x = e.x - camX, y = e.y - camY;
      if (x < -50 || x > W + 50 || y < -50 || y > H + 50) continue;
      ctx.font = e.elite ? '58px serif' : '34px serif';
      ctx.fillText(KINDS[e.kind], x, y);
      if (e.elite) ctx.fillText('👑', x, y - 40);
      if (e.hp < e.maxHp) {
        const w = e.elite ? 54 : 34;
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - w / 2, y - (e.elite ? 36 : 26), w, 6);
        ctx.fillStyle = '#ef4444'; ctx.fillRect(x - w / 2 + 1, y - (e.elite ? 36 : 26) + 1, (w - 2) * Math.max(0, e.hp / e.maxHp), 4);
      }
    }
    // player
    const px = s.px - camX, py = s.py - camY;
    ctx.strokeStyle = 'rgba(34,211,238,.25)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, s.magnet, 0, 7); ctx.stroke();
    ctx.font = '42px serif'; ctx.fillText('🧙', px, py);
    // HP + XP bars
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(14, 12, 220, 16);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(16, 14, 216 * Math.max(0, s.hp / s.maxHp), 12);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`HP ${Math.ceil(s.hp)}/${s.maxHp}`, 20, 21);
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(14, 32, 220, 10);
    ctx.fillStyle = '#22d3ee'; ctx.fillRect(15, 33, 218 * Math.min(1, s.xp / s.xpNext), 8);
    ctx.textAlign = 'center';
    if (s.msgTimer > 0 && s.msg) {
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.font = 'bold 17px system-ui';
      const w = ctx.measureText(s.msg).width + 44;
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 12, w, 36, 18); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(s.msg, W / 2, 31);
    }
  };
  useEffect(() => { draw(); }, [phase]);

  const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  const pointerJoy = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    joyRef.current = { x: (e.clientX - cx) / (rect.width / 3), y: (e.clientY - cy) / (rect.height / 3) };
  };

  return (
    <div>
      <Hud items={[['HP', `${hud.hp}/${hud.maxHp}`], ['Level', hud.level], ['XP', `${hud.xpPct}%`], ['Time', fmtTime(hud.time)], ['Kills', hud.kills], ['Score', hud.score], ['Best', best]]}>
        {phase === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>
          : phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="monster-horde-board" data-kills={hud.kills} data-level={hud.level}
          className="w-full touch-none rounded-xl shadow-lg select-none" role="img" aria-label="Monster Horde arena. Move to dodge; your wand fires automatically."
          onPointerDown={(e) => { e.preventDefault(); pointerJoy(e); }}
          onPointerMove={(e) => { if (joyRef.current) pointerJoy(e); }}
          onPointerUp={() => { joyRef.current = null; }} onPointerLeave={() => { joyRef.current = null; }} />
        {(phase === 'ready' || phase === 'over') && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/55">
            <div className="text-center text-white">
              <p className="mb-3 text-2xl font-black">{phase === 'over' ? `You survived ${fmtTime(hud.time)} — ${hud.kills} kills, score ${hud.score}` : '🧙 Monster Horde'}</p>
              <button type="button" className="btn-primary" onClick={start}><Play size={16} /> Play</button>
            </div>
          </div>
        )}
        {phase === 'paused' && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/45 text-xl font-black text-white">Paused</div>}
        {phase === 'levelup' && (
          <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/65 p-4">
            <div className="w-full max-w-lg text-center text-white">
              <p className="mb-1 text-2xl font-black">⭐ Level {hud.level}!</p>
              <p className="mb-4 text-sm opacity-80">Choose an upgrade (keys 1–3)</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {choices.map((u, i) => (
                  <button key={u.name} type="button" data-upgrade={u.name} onClick={() => pickUpgrade(i)}
                    className="rounded-2xl border-2 border-violet-400 bg-violet-950/90 p-4 text-center transition hover:scale-[1.03] hover:border-pink-400">
                    <span className="text-4xl">{u.icon}</span>
                    <span className="mt-2 block font-black">{u.name}</span>
                    <span className="mt-1 block text-sm opacity-80">{u.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Move with WASD/arrows or drag on the arena. Your wand auto-fires at the nearest monster — you just dodge, collect XP gems 💎 and choose upgrades. How long can you survive?</p>
    </div>
  );
}
