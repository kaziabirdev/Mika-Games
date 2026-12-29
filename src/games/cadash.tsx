import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Cadash: action-RPG. Pick a hero (Fighter / Mage / Priest / Ninja),
// slash through the valley, earn XP and gold, level up, visit the
// village shop hut to heal and upgrade, and slay the Balrog boss.
const W = 720, H = 440, WORLD = 3100, GROUND = 392, SHOP_X = 1550;
const CLASSES = [
  { name: 'Fighter', emoji: '⚔️', hp: 14, dmg: 2, speed: 248, spell: 'Power Slash' },
  { name: 'Mage', emoji: '🧙', hp: 9, dmg: 1, speed: 238, spell: 'Fireball' },
  { name: 'Priest', emoji: '✨', hp: 11, dmg: 1, speed: 242, spell: 'Holy Heal' },
  { name: 'Ninja', emoji: '🥷', hp: 10, dmg: 1, speed: 292, spell: 'Shuriken Storm' },
];
interface Enemy { x: number; y: number; vx: number; hp: number; maxHp: number; kind: 'goblin' | 'skeleton' | 'bat' | 'troll' | 'boss'; xp: number; gold: number; t: number }
interface Shot { x: number; y: number; vx: number; friendly: boolean; dmg: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; cls: number; px: number; py: number; pvy: number; face: number; cam: number;
  enemies: Enemy[]; shots: Shot[]; score: number; hp: number; maxHp: number; level: number; xp: number; gold: number;
  stage: number; kills: number; atkCd: number; spellCd: number; invuln: number; bossDead: boolean; shopped: boolean;
  msg: string; keys: Set<string>; touch: number; firing: boolean;
}
function setup(stage: number): Enemy[] {
  const kinds: Enemy['kind'][] = ['goblin', 'skeleton', 'bat', 'goblin', 'troll', 'skeleton'];
  const out: Enemy[] = [];
  for (let i = 0; i < 11 + stage; i++) {
    const kind = kinds[i % kinds.length];
    const x = 470 + i * 215;
    if (Math.abs(x - SHOP_X) < 160) continue;
    const hp = (kind === 'troll' ? 8 : kind === 'skeleton' ? 4 : 3) + stage;
    out.push({ x, y: kind === 'bat' ? 205 : GROUND - 26, vx: (i % 2 ? -1 : 1) * (kind === 'bat' ? 92 : 46) * (1 + stage * 0.08),
      hp, maxHp: hp, kind, xp: kind === 'troll' ? 40 : 18, gold: 12 + (i % 4) * 8, t: i });
  }
  out.push({ x: WORLD - 270, y: GROUND - 64, vx: -32, hp: 30 + stage * 8, maxHp: 30 + stage * 8, kind: 'boss', xp: 200, gold: 300, t: 0 });
  return out;
}
const fresh = (cls = 0): S => ({ phase: 'ready', cls, px: 90, py: GROUND - 26, pvy: 0, face: 1, cam: 0,
  enemies: setup(1), shots: [], score: 0, hp: CLASSES[cls].hp, maxHp: CLASSES[cls].hp, level: 1, xp: 0, gold: 0,
  stage: 1, kills: 0, atkCd: 0, spellCd: 0, invuln: 0, bossDead: false, shopped: false,
  keys: new Set(), touch: 0, firing: false,
  msg: '🏰 Cadash! Choose your hero, then Space attacks, X casts your spell, W jumps. The shop hut heals for gold!' });

export default function Cadash() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('cadash'); const s = ref.current;
  const start = (cls = ref.current.cls) => { const cur = fresh(cls); cur.phase = 'play'; cur.msg = `${CLASSES[cls].emoji} ${CLASSES[cls].name} sets out! Slay monsters, level up, shop at the hut, kill the Balrog!`; ref.current = cur; sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.py < GROUND - 30) return;
    cur.pvy = -585; sfx.click();
  };
  const gainXp = (cur: S, xp: number) => {
    cur.xp += xp;
    const need = cur.level * 80;
    if (cur.xp >= need) {
      cur.xp -= need; cur.level++; cur.maxHp += 3; cur.hp = cur.maxHp;
      cur.msg = `⭐ LEVEL UP! Level ${cur.level} — fully healed, stronger attacks!`;
      sfx.win();
    }
  };
  const hurt = (cur: S, dmg: number, why: string) => {
    if (cur.invuln > 0 || cur.phase !== 'play') return;
    cur.hp -= dmg; cur.invuln = 1.3; sfx.hit(); cur.msg = why;
    if (cur.hp <= 0) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `💀 The ${CLASSES[cur.cls].name} falls at level ${cur.level}, stage ${cur.stage}. Score ${cur.score}.`;
    }
  };
  const castSpell = () => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.spellCd > 0) return;
    cur.spellCd = 3.5;
    const c = CLASSES[cur.cls];
    if (c.name === 'Priest') { cur.hp = Math.min(cur.maxHp, cur.hp + 5); cur.msg = '✨ Holy Heal! +5 HP'; sfx.win(); }
    else if (c.name === 'Mage') { cur.shots.push({ x: cur.px + cur.face * 26, y: cur.py - 8, vx: cur.face * 460, friendly: true, dmg: 3 + cur.level }); cur.msg = '🔥 Fireball!'; sfx.hit(); }
    else if (c.name === 'Ninja') {
      for (let i = -1; i <= 1; i++) cur.shots.push({ x: cur.px + cur.face * 26, y: cur.py - 8 + i * 26, vx: cur.face * 620, friendly: true, dmg: 2 });
      cur.msg = '🥷 Shuriken Storm!'; sfx.click();
    } else {
      cur.shots.push({ x: cur.px + cur.face * 30, y: cur.py - 8, vx: cur.face * 380, friendly: true, dmg: 4 + cur.level });
      cur.msg = '⚔️ Power Slash wave!'; sfx.hit();
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.atkCd -= dt; cur.spellCd -= dt;
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.px += move * CLASSES[cur.cls].speed * dt;
    if (move) cur.face = Math.sign(move);
    cur.px = Math.max(36, Math.min(WORLD - 36, cur.px));
    cur.pvy += 1500 * dt; cur.py += cur.pvy * dt;
    if (cur.py >= GROUND - 26) { cur.py = GROUND - 26; cur.pvy = 0; }
    if (cur.firing && cur.atkCd <= 0) {
      cur.atkCd = cur.cls === 3 ? 0.2 : 0.34;
      cur.shots.push({ x: cur.px + cur.face * 26, y: cur.py - 6, vx: cur.face * 580, friendly: true, dmg: CLASSES[cur.cls].dmg + Math.floor(cur.level / 2) });
      sfx.click();
    }
    // shop hut: heal + upgrade once per stage for 60 gold
    if (!cur.shopped && Math.abs(cur.px - SHOP_X) < 55 && cur.py > GROUND - 60) {
      if (cur.gold >= 60) {
        cur.gold -= 60; cur.shopped = true; cur.hp = cur.maxHp; cur.maxHp += 2; cur.hp = cur.maxHp;
        cur.msg = '🏠 Shop: healed + max HP up for 60 gold. Thank you, hero!'; sfx.win();
      } else cur.msg = `🏠 Shop hut: heal & upgrade for 60 gold (you have ${cur.gold}). Slay more monsters!`;
    }
    for (const e of cur.enemies) {
      e.t += dt;
      const dx = cur.px - e.x;
      if (Math.abs(dx) < 560) e.x += Math.sign(dx) * Math.abs(e.vx) * dt * (e.kind === 'boss' ? 0.65 : 1);
      if (e.kind === 'bat') e.y = 205 + Math.sin(e.t * 3) * 52;
      if (e.kind === 'boss' && Math.abs(dx) < 640 && Math.random() < dt * 1.0)
        cur.shots.push({ x: e.x - 34, y: e.y - 24, vx: -320, friendly: false, dmg: 2 });
      if (Math.abs(e.x - cur.px) < 36 && Math.abs(e.y - cur.py) < 44) hurt(cur, e.kind === 'boss' ? 2 : 1, `💥 The ${e.kind} hits you!`);
    }
    for (const sh of [...cur.shots]) {
      sh.x += sh.vx * dt;
      if (sh.friendly) {
        const hitE = cur.enemies.find((e) => Math.abs(e.x - sh.x) < 36 && Math.abs(e.y - sh.y) < 50);
        if (hitE) {
          cur.shots = cur.shots.filter((x) => x !== sh);
          hitE.hp -= sh.dmg;
          if (hitE.hp <= 0) {
            cur.enemies = cur.enemies.filter((x) => x !== hitE); cur.kills++;
            cur.gold += hitE.gold; cur.score += hitE.xp * 10;
            if (hitE.kind === 'boss') { cur.bossDead = true; cur.msg = '👹 BALROG SLAIN! +300 gold — reach the gate →'; sfx.win(); }
            else cur.msg = `⚔️ ${hitE.kind} slain! +${hitE.xp} XP, +${hitE.gold} gold.`;
            gainXp(cur, hitE.xp); sfx.score();
          }
        }
      } else if (Math.abs(sh.x - cur.px) < 28 && Math.abs(sh.y - cur.py) < 42) {
        cur.shots = cur.shots.filter((x) => x !== sh); hurt(cur, sh.dmg, '🔥 Balrog fire!');
      }
      if (sh.x < cur.cam - 80 || sh.x > cur.cam + W + 80) cur.shots = cur.shots.filter((x) => x !== sh);
    }
    if (cur.bossDead && cur.px > WORLD - 90) {
      cur.stage++; cur.px = 90; cur.bossDead = false; cur.shopped = false; cur.hp = cur.maxHp;
      cur.enemies = setup(cur.stage); cur.shots = [];
      cur.msg = `🏰 Stage ${cur.stage}! Stronger monsters, richer loot…`;
      sfx.win();
    }
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.px - 240));
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#fda4af'); sky.addColorStop(0.6, '#fde68a'); sky.addColorStop(0.72, '#65a30d'); sky.addColorStop(1, '#365314');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '40px serif'; ctx.fillText('☀️', 40, 58);
    ctx.font = '32px serif';
    for (let i = 0; i < 8; i++) ctx.fillText(i % 2 ? '🌲' : '⛰️', ((i * 230 - cur.cam * 0.55) % (W + 90) + W + 90) % (W + 90) - 45, GROUND + 4);
    const sx = SHOP_X - cur.cam;
    if (sx > -90 && sx < W + 90) { ctx.font = '72px serif'; ctx.fillText('🏠', sx - 36, GROUND + 6); ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = '#451a03'; ctx.fillText(cur.shopped ? 'SHOP ✓' : 'SHOP 60g', sx - 28, GROUND - 76); }
    const gx = WORLD - 70 - cur.cam;
    if (gx > -90 && gx < W + 90) { ctx.font = '76px serif'; ctx.fillText('🏰', gx - 38, GROUND + 6); }
    const emoji: Record<Enemy['kind'], string> = { goblin: '👺', skeleton: '💀', bat: '🦇', troll: '🧌', boss: '👹' };
    for (const e of cur.enemies) {
      const x = e.x - cur.cam; if (x < -70 || x > W + 70) continue;
      ctx.font = e.kind === 'boss' ? '88px serif' : '44px serif'; ctx.textAlign = 'center';
      ctx.fillText(emoji[e.kind], x, e.y + 16);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(x - 26, e.y - 34, 52, 7);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(x - 25, e.y - 33, 50 * Math.max(0, e.hp / e.maxHp), 5);
      ctx.textAlign = 'left';
    }
    for (const sh of cur.shots) { ctx.font = '24px serif'; ctx.fillText(sh.friendly ? '✨' : '🔥', sh.x - cur.cam - 12, sh.y + 8); }
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      ctx.save(); ctx.translate(cur.px - cur.cam, cur.py); if (cur.face < 0) ctx.scale(-1, 1);
      ctx.font = '50px serif'; ctx.textAlign = 'center';
      ctx.fillText(CLASSES[cur.cls].emoji, 0, 16);
      ctx.restore(); ctx.textAlign = 'left';
    }
    if (cur.phase === 'ready') { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = 'bold 36px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🏰 CADASH', W / 2, H / 2 - 8); ctx.font = '16px sans-serif'; ctx.fillText('Choose a hero below and begin the quest!', W / 2, H / 2 + 24); ctx.textAlign = 'left'; }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ') ref.current.firing = true;
      if (e.key.toLowerCase() === 'x') castSpell();
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z' || e.key === 'ArrowUp') jump();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ') ref.current.firing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line
  return (
    <div data-testid="cadash-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills}
      data-progress={Math.floor((s.px / WORLD) * 100)} data-level={s.level} data-gold={s.gold} data-hp={Math.max(0, s.hp)} data-stage={s.stage}>
      <Hud items={[['Score', s.score], ['Level', s.level], ['HP', `${Math.max(0, s.hp)}/${s.maxHp}`], ['Gold', s.gold], ['Stage', s.stage], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => start()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="overflow-hidden rounded-2xl shadow-lg"><canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Cadash valley" /></div>
      {s.phase !== 'play' && s.phase !== 'paused' ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CLASSES.map((c, i) => (
            <button key={c.name} type="button" className={s.cls === i ? 'btn-primary !py-3' : 'btn-secondary !py-3'} onClick={() => start(i)}>
              {c.emoji} {c.name}<span className="block text-xs font-medium opacity-80">HP {c.hp} · {c.spell}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn-secondary min-w-0 flex-1 !py-3" aria-label="Move left"
            onPointerDown={(e) => { e.preventDefault(); ref.current.touch = -1; }} onPointerUp={() => { ref.current.touch = 0; }} onPointerLeave={() => { ref.current.touch = 0; }}>◀</button>
          <button type="button" className="btn-secondary min-w-0 flex-1 !py-3" aria-label="Move right"
            onPointerDown={(e) => { e.preventDefault(); ref.current.touch = 1; }} onPointerUp={() => { ref.current.touch = 0; }} onPointerLeave={() => { ref.current.touch = 0; }}>▶</button>
          <button type="button" className="btn-secondary min-w-0 flex-1 !py-3" aria-label="Jump" onClick={jump}>⬆ Jump</button>
          <button type="button" className="btn-primary min-w-0 flex-1 !py-3" aria-label="Attack"
            onPointerDown={(e) => { e.preventDefault(); ref.current.firing = true; }} onPointerUp={() => { ref.current.firing = false; }} onPointerLeave={() => { ref.current.firing = false; }}>⚔️ Attack</button>
          <button type="button" className="btn-secondary min-w-0 flex-1 !py-3" aria-label="Cast spell" onClick={castSpell}>✨ Spell</button>
        </div>
      )}
      <p className="mt-3 text-center text-xs opacity-60">◀ ▶ move · W jump · hold Space attack · X spell (3.5s cooldown) · XP levels you up · shop hut heals for 60 gold · slay the Balrog</p>
    </div>
  );
}
