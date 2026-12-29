import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Chiki Chiki Boys: twin brothers Tom & Tim slash through monster
// country with their swords. Coins from monsters and the trail buy
// power-ups at the shop huts; a boss guards the end of every stage.
// Tab/C swaps which brother leads — the other follows and helps fight.
const W = 720, H = 460, WORLD = 2900, GROUND = 404;
interface Enemy { x: number; y: number; baseY: number; vx: number; hp: number; maxHp: number; kind: 'slime' | 'goblin' | 'bat' | 'boss'; shootT: number; t: number }
interface Shot { x: number; y: number; vx: number; vy: number }
interface Item { x: number; y: number; kind: 'coin' | 'heart' | 'sword' | 'boots' | 'shield' | 'star'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'shop' | 'over';
  px: number; py: number; pvy: number; face: number; onGround: boolean; cam: number;
  broX: number; broY: number; leader: 0 | 1; broSlashCd: number;
  enemies: Enemy[]; shots: Shot[]; items: Item[];
  score: number; coins: number; hp: number; lives: number; stage: number; kills: number;
  sword: number; boots: number; shield: number; slashT: number; slashCd: number; invuln: number;
  bossSpawned: boolean; bossHp: number; bossMax: number;
  keys: Set<string>; touch: number; slashing: boolean; msg: string;
}
const PLATS = [
  { x: 300, y: 318, w: 210 }, { x: 660, y: 244, w: 190 }, { x: 1020, y: 318, w: 220 },
  { x: 1400, y: 240, w: 200 }, { x: 1760, y: 318, w: 220 }, { x: 2120, y: 254, w: 190 },
];
const SHOPS = [1240, 2260];
function setup(stage: number): Pick<S, 'enemies' | 'items' | 'bossSpawned' | 'bossHp' | 'bossMax'> {
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['slime', 'goblin', 'bat'];
  for (let i = 0; i < 11 + stage * 2; i++) {
    const kind = kinds[i % 3];
    const y = kind === 'bat' ? 250 + (i % 3) * 36 : GROUND - 26;
    enemies.push({
      x: 480 + i * 178, y, baseY: y,
      vx: (i % 2 ? -1 : 1) * (kind === 'slime' ? 52 : kind === 'bat' ? 84 : 62) * (1 + stage * 0.07),
      hp: kind === 'goblin' ? 3 : 2, maxHp: kind === 'goblin' ? 3 : 2, kind,
      shootT: 1.8 + i * 0.35, t: i * 0.7,
    });
  }
  const items: Item[] = [];
  for (let i = 0; i < 14; i++) items.push({ x: 360 + i * 168, y: i % 3 === 1 ? 206 : GROUND - 64, kind: 'coin', taken: false });
  items.push(
    { x: 740, y: 208, kind: 'heart', taken: false }, { x: 1490, y: 204, kind: 'sword', taken: false },
    { x: 1860, y: 282, kind: 'shield', taken: false }, { x: 2200, y: 218, kind: 'star', taken: false },
  );
  return { enemies, items, bossSpawned: false, bossHp: 0, bossMax: 1 };
}
const fresh = (): S => ({
  phase: 'ready', px: 90, py: GROUND - 28, pvy: 0, face: 1, onGround: true, cam: 0,
  broX: 44, broY: GROUND - 28, leader: 0, broSlashCd: 0,
  shots: [], score: 0, coins: 0, hp: 8, lives: 3, stage: 1, kills: 0,
  sword: 1, boots: 0, shield: 0, slashT: 0, slashCd: 0, invuln: 0,
  keys: new Set(), touch: 0, slashing: false,
  msg: '⚔️ Tom & Tim set out! Space slashes, W jumps, Tab swaps brother, B opens a shop hut.',
  ...setup(1),
});
export default function ChikiChikiBoys() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('chiki-chiki-boys'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'play' && cur.onGround) { cur.pvy = -610; cur.onGround = false; sfx.click(); }
  };
  const swap = () => {
    const cur = ref.current;
    if (cur.phase !== 'play') return;
    cur.leader = cur.leader === 0 ? 1 : 0;
    [cur.px, cur.broX] = [cur.broX, cur.px]; [cur.py, cur.broY] = [cur.broY, cur.py];
    cur.msg = cur.leader === 0 ? '🔵 Tom takes the lead!' : '🔴 Tim takes the lead!';
    sfx.click(); sync();
  };
  const nearShop = (cur: S) => SHOPS.some((x) => Math.abs(cur.px - x) < 86);
  const openShop = () => {
    const cur = ref.current;
    if (cur.phase === 'play' && nearShop(cur)) { cur.phase = 'shop'; cur.msg = '🛖 Shop hut! Spend coins: 1 Heart 30 · 2 Sword+ 60 · 3 Boots 40 · Esc leaves.'; sfx.score(); sync(); }
    else if (cur.phase === 'play') { cur.msg = '🛖 Find a shop hut (🏠) and press B beside it to buy power-ups.'; sync(); }
  };
  const buy = (n: number) => {
    const cur = ref.current;
    if (cur.phase !== 'shop') return;
    const price = [30, 60, 40][n - 1];
    if (cur.coins < price) { cur.msg = `🪙 Not enough coins — that costs ${price}, you have ${cur.coins}. Slash more monsters!`; sfx.hit(); sync(); return; }
    cur.coins -= price;
    if (n === 1) { cur.hp = Math.min(10, cur.hp + 4); cur.msg = '❤️ Heart bought — HP restored!'; }
    if (n === 2) { cur.sword++; cur.msg = `🗡️ Sword upgraded to level ${cur.sword}!`; }
    if (n === 3) { cur.boots++; cur.msg = `🥾 Boots level ${cur.boots} — faster feet!`; }
    sfx.win(); sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ' || e.key === 'Tab') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.slashing = true;
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z' || e.key === 'ArrowUp') jump();
      if (e.key === 'Tab' || e.key.toLowerCase() === 'c') swap();
      if (e.key.toLowerCase() === 'b') openShop();
      if (e.key === 'Escape' && ref.current.phase === 'shop') { ref.current.phase = 'play'; sync(); }
      if (['1', '2', '3'].includes(e.key)) buy(Number(e.key));
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.slashing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  const hurt = (cur: S, dmg: number, why: string) => {
    if (cur.invuln > 0 || cur.phase !== 'play') return;
    if (cur.shield > 0) { cur.shield--; cur.invuln = 1.4; cur.msg = '🛡️ Your shield absorbed the hit!'; sfx.score(); return; }
    cur.hp -= dmg; cur.invuln = 1.5; sfx.hit(); cur.msg = why;
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) {
        cur.phase = 'over'; submit(cur.score); sfx.over();
        cur.msg = `💀 The brothers have fallen. Score ${cur.score}, stage ${cur.stage}, ${cur.kills} monsters slain.`;
      } else { cur.hp = 8; cur.px = Math.max(90, cur.px - 280); cur.broX = cur.px - 46; cur.invuln = 2.4; cur.msg = `❤️ ${cur.lives} lives left — together, brothers!`; }
    }
  };
  const killEnemy = (cur: S, e: Enemy) => {
    cur.enemies = cur.enemies.filter((x) => x !== e);
    cur.kills++;
    if (e.kind === 'boss') {
      cur.score += 2500; cur.coins += 80; cur.stage++;
      const next = setup(cur.stage);
      cur.enemies = next.enemies; cur.items = next.items; cur.bossSpawned = false; cur.bossHp = 0; cur.shots = [];
      cur.px = 90; cur.broX = 44; cur.py = GROUND - 28; cur.hp = Math.min(10, cur.hp + 3); cur.invuln = 2;
      cur.msg = `👑 BOSS DEFEATED! +2500 and 80 coins — Stage ${cur.stage} begins!`;
      sfx.win();
    } else {
      const pts = e.kind === 'goblin' ? 250 : e.kind === 'bat' ? 200 : 150;
      const loot = e.kind === 'goblin' ? 12 : 8;
      cur.score += pts; cur.coins += loot; sfx.score();
      cur.msg = `⚔️ ${e.kind} slain! +${pts} pts, +${loot} 🪙 (coins ${cur.coins}).`;
    }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.slashCd -= dt; cur.slashT = Math.max(0, cur.slashT - dt); cur.broSlashCd -= dt;
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.px += move * (258 + cur.boots * 26) * dt;
    if (move) cur.face = Math.sign(move);
    cur.px = Math.max(40, Math.min(WORLD - 60, cur.px));
    cur.pvy += 1650 * dt; cur.py += cur.pvy * dt;
    cur.onGround = false;
    const feet = cur.py + 28;
    if (feet >= GROUND) { cur.py = GROUND - 28; cur.pvy = 0; cur.onGround = true; }
    for (const p of PLATS) {
      if (cur.px > p.x - 16 && cur.px < p.x + p.w + 16 && cur.pvy >= 0 && feet >= p.y && feet - cur.pvy * dt <= p.y + 14) {
        cur.py = p.y - 28; cur.pvy = 0; cur.onGround = true;
      }
    }
    // brother follows just behind the leader
    const tx = cur.px - cur.face * 48, ty = cur.py;
    cur.broX += (tx - cur.broX) * Math.min(1, dt * 5);
    cur.broY += (ty - cur.broY) * Math.min(1, dt * 7);
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.px - W * 0.38));
    // sword slash
    if (cur.slashing && cur.slashCd <= 0) {
      cur.slashCd = 0.34; cur.slashT = 0.18; sfx.click();
      const reachX = cur.px + cur.face * 52;
      for (const e of [...cur.enemies]) {
        const range = e.kind === 'boss' ? 86 : 56;
        if (Math.abs(e.x - reachX) < range && Math.abs(e.y - cur.py) < 70) {
          e.hp -= cur.sword;
          if (e.kind === 'boss') cur.bossHp = Math.max(0, e.hp);
          sfx.hit();
          if (e.hp <= 0) killEnemy(cur, e);
          break;
        }
      }
    }
    // brother auto-helps: pokes nearby monsters
    if (cur.broSlashCd <= 0) {
      const near = cur.enemies.find((e) => Math.abs(e.x - cur.broX) < 58 && Math.abs(e.y - cur.broY) < 62);
      if (near) {
        cur.broSlashCd = 0.9; near.hp -= 1;
        if (near.kind === 'boss') cur.bossHp = Math.max(0, near.hp);
        if (near.hp <= 0) killEnemy(cur, near);
      }
    }
    if (!cur.bossSpawned && cur.px > WORLD - 660) {
      cur.bossSpawned = true;
      const hp = 18 + cur.stage * 6;
      cur.bossHp = hp; cur.bossMax = hp;
      cur.enemies.push({ x: WORLD - 250, y: GROUND - 44, baseY: GROUND - 44, vx: -66, hp, maxHp: hp, kind: 'boss', shootT: 1.5, t: 0 });
      cur.msg = '👹 THE OGRE KING blocks the way! Slash him, brothers — mind his boulders!';
      sfx.over();
    }
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === 'bat') {
        e.x += e.vx * dt;
        e.y = e.baseY + Math.sin(e.t * 4) * 26;
        if (Math.abs(e.x - cur.px) < 360) e.vx = Math.sign(cur.px - e.x) * 96 * (1 + cur.stage * 0.06);
      } else if (e.kind === 'goblin') {
        if (Math.abs(e.x - cur.px) > 300) e.x += Math.sign(cur.px - e.x) * 58 * dt;
        e.shootT -= dt;
        if (e.shootT <= 0 && Math.abs(e.x - cur.px) < 540) {
          e.shootT = 2.3;
          cur.shots.push({ x: e.x, y: e.y - 8, vx: Math.sign(cur.px - e.x) * 290, vy: -40 });
        }
      } else if (e.kind === 'boss') {
        e.x += e.vx * dt;
        if (e.x < WORLD - 580 || e.x > WORLD - 150) e.vx = -e.vx;
        e.shootT -= dt;
        if (e.shootT <= 0) {
          e.shootT = Math.max(0.95, 1.9 - cur.stage * 0.15);
          cur.shots.push({ x: e.x, y: e.y - 30, vx: Math.sign(cur.px - e.x) * 320, vy: -170 });
          sfx.hit();
        }
      } else {
        e.x += e.vx * dt;
        if (Math.abs(e.x - cur.px) < 330) e.vx = Math.sign(cur.px - e.x) * 74 * (1 + cur.stage * 0.07);
      }
      const touchR = e.kind === 'boss' ? 68 : 36;
      if (Math.abs(e.x - cur.px) < touchR && Math.abs(e.y - cur.py) < 54)
        hurt(cur, e.kind === 'boss' ? 2 : 1, `💥 The ${e.kind} hits ${cur.leader === 0 ? 'Tom' : 'Tim'}! HP ${Math.max(0, cur.hp - 1)}`);
    }
    for (const sh of [...cur.shots]) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.vy += 520 * dt;
      if (Math.abs(sh.x - cur.px) < 28 && Math.abs(sh.y - cur.py) < 46) {
        cur.shots = cur.shots.filter((x) => x !== sh);
        hurt(cur, 1, `🪨 A projectile hits! HP ${Math.max(0, cur.hp - 1)}`);
      } else if (sh.y > GROUND + 10 || sh.x < cur.cam - 90 || sh.x > cur.cam + W + 90) cur.shots = cur.shots.filter((x) => x !== sh);
    }
    for (const it of cur.items) {
      if (!it.taken && Math.abs(it.x - cur.px) < 38 && Math.abs(it.y - cur.py) < 56) {
        it.taken = true;
        if (it.kind === 'coin') { cur.coins += 10; cur.score += 50; cur.msg = `🪙 +10 coins (total ${cur.coins}) — spend them at a shop hut!`; }
        if (it.kind === 'heart') { cur.hp = Math.min(10, cur.hp + 3); cur.msg = '❤️ HP restored!'; }
        if (it.kind === 'sword') { cur.sword++; cur.msg = `🗡️ Sword level ${cur.sword}!`; }
        if (it.kind === 'boots') { cur.boots++; cur.msg = `🥾 Boots level ${cur.boots}!`; }
        if (it.kind === 'shield') { cur.shield += 2; cur.msg = '🛡️ Shield up — absorbs 2 hits!'; }
        if (it.kind === 'star') { cur.score += 600; cur.coins += 25; cur.msg = '⭐ Treasure star! +600 pts, +25 coins!'; }
        sfx.score();
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7dd3fc'); grad.addColorStop(0.7, '#bae6fd'); grad.addColorStop(1, '#fef9c3');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '34px serif'; g.textAlign = 'center';
    g.fillText('☀️', 660, 52);
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 190 - cur.cam * 0.3) % (W + 190) + W + 190) % (W + 190) - 95;
      g.fillText('☁️', cx, 56 + (i % 3) * 34);
    }
    for (let i = 0; i < 10; i++) {
      const tx = ((i * 150 - cur.cam * 0.55) % (W + 150) + W + 150) % (W + 150) - 75;
      g.font = '44px serif'; g.fillText(i % 2 ? '🌳' : '🌲', tx, GROUND - 6);
    }
    g.fillStyle = '#92400e'; g.fillRect(0, GROUND, W, H - GROUND);
    g.fillStyle = '#22c55e'; g.fillRect(0, GROUND, W, 8);
    for (const p of PLATS) {
      const x = p.x - cur.cam; if (x + p.w < 0 || x > W) continue;
      g.fillStyle = '#a16207'; g.fillRect(x, p.y, p.w, 13);
      g.fillStyle = '#65a30d'; g.fillRect(x, p.y, p.w, 5);
    }
    for (const sx of SHOPS) {
      const x = sx - cur.cam; if (x < -120 || x > W + 120) continue;
      g.font = '76px serif'; g.fillText('🏠', x, GROUND - 8);
      g.font = 'bold 15px sans-serif'; g.fillStyle = '#7c2d12';
      g.fillText('SHOP · B', x, GROUND - 92);
    }
    const gx = WORLD - 110 - cur.cam;
    if (gx > -140 && gx < W + 60) { g.font = '70px serif'; g.fillText('🏰', gx + 40, GROUND - 10); }
    for (const it of cur.items) {
      if (it.taken) continue;
      const x = it.x - cur.cam; if (x < -40 || x > W + 40) continue;
      g.font = it.kind === 'coin' ? '24px serif' : '30px serif';
      g.fillText(it.kind === 'coin' ? '🪙' : it.kind === 'heart' ? '❤️' : it.kind === 'sword' ? '🗡️' : it.kind === 'boots' ? '🥾' : it.kind === 'shield' ? '🛡️' : '⭐', x, it.y + 10);
    }
    for (const e of cur.enemies) {
      const x = e.x - cur.cam; if (x < -130 || x > W + 130) continue;
      g.font = e.kind === 'boss' ? '88px serif' : '44px serif';
      g.fillText(e.kind === 'boss' ? '👹' : e.kind === 'slime' ? '🟢' : e.kind === 'bat' ? '🦇' : '👺', x, e.y + 18);
      if (e.kind === 'boss') {
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - 62, e.y - 86, 124, 13);
        g.fillStyle = '#ef4444'; g.fillRect(x - 62, e.y - 86, 124 * Math.max(0, e.hp) / e.maxHp, 13);
        g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText('OGRE KING', x, e.y - 92);
      } else if (e.hp < e.maxHp) {
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(x - 20, e.y - 40, 40, 6);
        g.fillStyle = '#4ade80'; g.fillRect(x - 20, e.y - 40, 40 * Math.max(0, e.hp) / e.maxHp, 6);
      }
    }
    for (const sh of cur.shots) { g.font = '22px serif'; g.fillText('🪨', sh.x - cur.cam, sh.y + 8); }
    const drawBro = (x: number, y: number, leader: boolean, emoji: string) => {
      g.font = '42px serif'; g.fillText(emoji, x, y + 16);
      g.font = '24px serif'; g.fillText(leader ? '🧢' : '🎩', x, y - 18);
    };
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      drawBro(cur.broX - cur.cam, cur.broY, false, cur.leader === 0 ? '🔴' : '🔵');
      drawBro(cur.px - cur.cam, cur.py, true, cur.leader === 0 ? '🔵' : '🔴');
      g.font = '30px serif';
      const slash = cur.slashT > 0;
      g.save();
      g.translate(cur.px - cur.cam + cur.face * (slash ? 44 : 30), cur.py + 2);
      g.rotate(cur.face * (slash ? -0.9 : 0.5));
      g.fillText('🗡️', 0, 10);
      g.restore();
      if (cur.shield > 0) { g.font = '26px serif'; g.fillText('🛡️', cur.px - cur.cam - cur.face * 30, cur.py + 8); }
    }
    g.fillStyle = '#0c4a6e'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage ${cur.stage} · ${Math.min(100, Math.round(cur.px / WORLD * 100))}% · ${cur.leader === 0 ? '🔵 Tom leads' : '🔴 Tim leads'}`, 18, 30);
    g.textAlign = 'right';
    g.fillText(`Score ${cur.score} · 🪙 ${cur.coins} · HP ${Math.max(0, cur.hp)} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 18, 30);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; },
    onPointerLeave: () => { ref.current.touch = 0; },
  });
  return (
    <div data-testid="chiki-chiki-boys-board" data-phase={s.phase} data-score={s.score} data-stage={s.stage} data-kills={s.kills} data-coins={s.coins} data-hp={Math.max(0, s.hp)} data-leader={s.leader} data-boss={s.bossSpawned ? s.bossHp : -1} data-progress={Math.min(100, Math.round(s.px / WORLD * 100))}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['🪙 Coins', s.coins], ['HP', Math.max(0, s.hp)], ['Sword', `Lv${s.sword}`], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Chiki Chiki Boys game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>⚔️ Start adventure</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Adventure again ▶</button>}
        {s.phase === 'shop' && (
          <div className="absolute inset-0 grid place-items-center bg-black/55 p-3">
            <div className="w-full max-w-sm rounded-2xl bg-white p-4 text-center shadow-xl dark:bg-neutral-900">
              <p className="text-lg font-black">🛖 Shop Hut — 🪙 {s.coins}</p>
              <div className="mt-3 grid gap-2">
                <button type="button" className="btn-secondary w-full" onClick={() => buy(1)}>❤️ Heart (+4 HP) — 30 🪙</button>
                <button type="button" className="btn-secondary w-full" onClick={() => buy(2)}>🗡️ Sword upgrade (Lv{s.sword + 1}) — 60 🪙</button>
                <button type="button" className="btn-secondary w-full" onClick={() => buy(3)}>🥾 Boots (faster) — 40 🪙</button>
                <button type="button" className="btn-primary w-full" onClick={() => { ref.current.phase = 'play'; sync(); }}>Leave shop ▶</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Move left" className="btn-primary !px-5 !py-4" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Jump" className="btn-secondary !px-5 !py-4" onPointerDown={(e) => { e.preventDefault(); jump(); }}>▲ Jump</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-5 !py-4" {...pad(1)}>▶</button>
        <button type="button" aria-label="Slash sword" className="btn-primary !px-6 !py-4"
          onPointerDown={(e) => { e.preventDefault(); ref.current.slashing = true; }}
          onPointerUp={() => { ref.current.slashing = false; }}
          onPointerLeave={() => { ref.current.slashing = false; }}>🗡️ Slash</button>
        <button type="button" aria-label="Swap brother" className="btn-secondary !px-5 !py-4" onClick={swap}>🔁 Swap</button>
        <button type="button" aria-label="Open shop" className="btn-secondary !px-5 !py-4" onClick={openShop}>🛖 Shop</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · W jump · Space sword slash · Tab/C swap Tom &amp; Tim (brother helps fight) · B at a shop hut spends coins · defeat the Ogre King each stage</p>
    </div>
  );
}
