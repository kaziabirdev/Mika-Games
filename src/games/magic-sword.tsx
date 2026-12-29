import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Magic Sword: the brave knight fights through the tower of Drokmar.
// Slash with your sword (Space), find the key, free the ally locked in
// the cell — freed allies follow you and hurl magic at your enemies!
// A second key opens the iron door, gems and hearts line the halls,
// and the dragon-guarded boss gate seals each stage's exit.
const W = 720, H = 460, WORLD = 2900, GROUND = 404;
const CELL_X = 980, DOOR_X = 1780, GATE_X = WORLD - 170;
interface Enemy { x: number; y: number; vx: number; hp: number; maxHp: number; kind: 'skeleton' | 'orc' | 'bat' | 'wizard' | 'elite' | 'dragon'; shootT: number; baseY: number; t: number }
interface Shot { x: number; y: number; vx: number; vy: number; friendly: boolean }
interface Item { x: number; y: number; kind: 'gem' | 'heart' | 'key1' | 'key2' | 'potion'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over';
  px: number; py: number; pvy: number; face: number; onGround: boolean; cam: number;
  enemies: Enemy[]; shots: Shot[]; items: Item[];
  score: number; hp: number; lives: number; stage: number; kills: number;
  keys: number; ally: boolean; allyX: number; allyY: number; allyShootT: number;
  cellOpen: boolean; doorOpen: boolean; bossSpawned: boolean; bossDead: boolean;
  slashT: number; slashCd: number; invuln: number; msg: string;
  keySet: Set<string>; touch: number; slashing: boolean;
}
const PLATS = [
  { x: 300, y: 318, w: 200 }, { x: 640, y: 242, w: 180 }, { x: 1150, y: 318, w: 210 },
  { x: 1480, y: 238, w: 190 }, { x: 1980, y: 318, w: 210 }, { x: 2320, y: 246, w: 180 },
];
function setup(stage: number): Pick<S, 'enemies' | 'items'> {
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['skeleton', 'orc', 'bat', 'skeleton', 'wizard', 'orc'];
  for (let i = 0; i < 9 + stage; i++) {
    const kind = kinds[i % kinds.length];
    const x = 430 + i * 215;
    if (Math.abs(x - CELL_X) < 130 || Math.abs(x - DOOR_X) < 110) continue;
    enemies.push({
      x, y: kind === 'bat' ? 210 : GROUND - 28, baseY: kind === 'bat' ? 210 : GROUND - 28,
      vx: (i % 2 ? -1 : 1) * (kind === 'bat' ? 88 : 48) * (1 + stage * 0.07),
      hp: kind === 'wizard' ? 3 : kind === 'orc' ? 4 : 2, maxHp: kind === 'wizard' ? 3 : kind === 'orc' ? 4 : 2,
      kind, shootT: 1.5 + i * 0.35, t: i,
    });
  }
  // the elite orc captain before the iron door carries the second key
  enemies.push({ x: DOOR_X - 330, y: GROUND - 30, baseY: GROUND - 30, vx: -56, hp: 9 + stage * 2, maxHp: 9 + stage * 2, kind: 'elite', shootT: 2, t: 0 });
  const items: Item[] = [
    { x: 730, y: 206, kind: 'key1', taken: false }, // on the high ledge — jump for the cell key
    { x: 395, y: 282, kind: 'gem', taken: false }, { x: 1245, y: 282, kind: 'heart', taken: false },
    { x: 1565, y: 202, kind: 'gem', taken: false }, { x: 2075, y: 282, kind: 'potion', taken: false },
    { x: 2400, y: 210, kind: 'gem', taken: false }, { x: 560, y: GROUND - 34, kind: 'gem', taken: false },
  ];
  return { enemies, items };
}
const fresh = (): S => ({
  phase: 'ready', px: 90, py: GROUND - 28, pvy: 0, face: 1, onGround: true, cam: 0,
  shots: [], score: 0, hp: 8, lives: 3, stage: 1, kills: 0, keys: 0,
  ally: false, allyX: CELL_X, allyY: GROUND - 28, allyShootT: 1,
  cellOpen: false, doorOpen: false, bossSpawned: false, bossDead: false,
  slashT: 0, slashCd: 0, invuln: 0,
  msg: '⚔️ The Magic Sword! Space slashes, W jumps. Grab the key on the high ledge and free your ally from the cell!',
  keySet: new Set(), touch: 0, slashing: false, ...setup(1),
});

export default function MagicSword() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('magic-sword'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase !== 'play' || !cur.onGround) return;
    cur.pvy = -615; cur.onGround = false; sfx.click();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keySet.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.slashing = true;
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z' || e.key === 'ArrowUp') jump();
      if (e.key.toLowerCase() === 'p') togglePause();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keySet.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.slashing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line
  const togglePause = () => {
    const cur = ref.current;
    if (cur.phase === 'play') cur.phase = 'paused';
    else if (cur.phase === 'paused') cur.phase = 'play';
    sync();
  };
  const hurt = (cur: S, dmg: number, why: string) => {
    if (cur.invuln > 0 || cur.phase !== 'play') return;
    cur.hp -= dmg; cur.invuln = 1.5; sfx.hit(); cur.msg = why;
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) {
        cur.phase = 'over'; submit(cur.score); sfx.over();
        cur.msg = `💀 The knight has fallen in Drokmar's tower. Score ${cur.score}, stage ${cur.stage}, ${cur.kills} kills.`;
      } else {
        cur.hp = 8; cur.px = Math.max(90, cur.px - 300); cur.invuln = 2.5;
        cur.msg = `❤️ ${cur.lives} lives left — rise, brave knight!`;
      }
    }
  };
  const killEnemy = (cur: S, e: Enemy) => {
    cur.enemies = cur.enemies.filter((x) => x !== e);
    cur.kills++;
    if (e.kind === 'elite') {
      cur.items.push({ x: e.x, y: GROUND - 34, kind: 'key2', taken: false });
      cur.score += 800; cur.msg = '👹 The orc captain falls and drops the IRON KEY! +800'; sfx.win();
    } else if (e.kind === 'dragon') {
      cur.bossDead = true; cur.score += 2500;
      cur.msg = '🐉 DRAGON SLAIN! The boss gate stands open — walk through to the next stage! +2500'; sfx.win();
    } else {
      cur.score += e.kind === 'wizard' ? 400 : e.kind === 'orc' ? 300 : 200;
      cur.msg = `⚔️ ${e.kind} defeated! Kills ${cur.kills}.`; sfx.score();
    }
  };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.slashT = Math.max(0, cur.slashT - dt);
    cur.slashCd -= dt;
    const k = cur.keySet;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.px += move * 258 * dt;
    if (move) cur.face = Math.sign(move);
    cur.px = Math.max(40, Math.min(WORLD - 40, cur.px));
    // locked iron door and boss gate block the way
    if (!cur.doorOpen && cur.px > DOOR_X - 42 && cur.px < DOOR_X + 60) {
      if (cur.keys > 0) {
        cur.keys--; cur.doorOpen = true; sfx.win();
        cur.msg = '🔓 The iron key turns — the great door swings open!';
      } else { cur.px = DOOR_X - 42; cur.msg = '🚪 Locked iron door! The orc captain nearby carries its key.'; }
    }
    if (!cur.bossDead && cur.px > GATE_X - 46) cur.px = GATE_X - 46;
    cur.pvy += 1620 * dt; cur.py += cur.pvy * dt;
    cur.onGround = false;
    const feet = cur.py + 28;
    if (feet >= GROUND) { cur.py = GROUND - 28; cur.pvy = 0; cur.onGround = true; }
    for (const p of PLATS) {
      if (cur.px > p.x - 16 && cur.px < p.x + p.w + 16 && cur.pvy >= 0 && feet >= p.y && feet - cur.pvy * dt <= p.y + 14) {
        cur.py = p.y - 28; cur.pvy = 0; cur.onGround = true;
      }
    }
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.px - W * 0.38));
    // rescue the ally
    if (!cur.cellOpen && Math.abs(cur.px - CELL_X) < 74 && cur.py > GROUND - 110) {
      if (cur.keys > 0) {
        cur.keys--; cur.cellOpen = true; cur.ally = true;
        cur.allyX = CELL_X; cur.allyY = GROUND - 28; cur.score += 1000; sfx.win();
        cur.msg = '🧙 FREED! Your ally joins you and will hurl magic at your enemies! +1000';
      } else cur.msg = '🔒 Your ally is locked in! The cell key glints on the high ledge behind you.';
    }
    // ally follows and shoots the nearest enemy
    if (cur.ally) {
      const tx = cur.px - cur.face * 58, ty = cur.py;
      cur.allyX += (tx - cur.allyX) * Math.min(1, dt * 4.5);
      cur.allyY += (ty - cur.allyY) * Math.min(1, dt * 6);
      cur.allyShootT -= dt;
      if (cur.allyShootT <= 0) {
        const near = cur.enemies.filter((e) => Math.abs(e.x - cur.allyX) < 520)
          .sort((a, b) => Math.abs(a.x - cur.allyX) - Math.abs(b.x - cur.allyX))[0];
        if (near) {
          cur.allyShootT = 1.05;
          const dx = near.x - cur.allyX, dy = near.y - cur.allyY;
          const len = Math.hypot(dx, dy) || 1;
          cur.shots.push({ x: cur.allyX, y: cur.allyY - 14, vx: dx / len * 430, vy: dy / len * 430, friendly: true });
          sfx.click();
        } else cur.allyShootT = 0.3;
      }
    }
    // sword slash
    if (cur.slashing && cur.slashCd <= 0) {
      cur.slashCd = 0.34; cur.slashT = 0.2; sfx.click();
      const hx = cur.px + cur.face * 52;
      for (const e of [...cur.enemies]) {
        const range = e.kind === 'dragon' ? 92 : 58;
        if (Math.abs(e.x - hx) < range && Math.abs(e.y - cur.py) < 74) {
          e.hp -= 2; sfx.hit();
          e.x += cur.face * 16; // knockback
          if (e.hp <= 0) killEnemy(cur, e);
          else cur.msg = `⚔️ Slash! ${e.kind} HP ${e.hp}.`;
        }
      }
    }
    // boss dragon guards the gate
    if (!cur.bossSpawned && cur.px > GATE_X - 560) {
      cur.bossSpawned = true;
      cur.enemies.push({ x: GATE_X - 130, y: GROUND - 44, baseY: GROUND - 44, vx: -64, hp: 26 + cur.stage * 8, maxHp: 26 + cur.stage * 8, kind: 'dragon', shootT: 1.6, t: 0 });
      cur.msg = '🐉 THE DRAGON guards the boss gate! Slash it — your ally\'s magic helps too!';
      sfx.over();
    }
    if (cur.bossDead && cur.px > GATE_X + 30) {
      cur.stage++; cur.score += 1500;
      const next = setup(cur.stage);
      cur.enemies = next.enemies; cur.items = next.items; cur.shots = [];
      cur.px = 90; cur.py = GROUND - 28; cur.hp = Math.min(10, cur.hp + 4);
      cur.keys = 0; cur.ally = false; cur.cellOpen = false; cur.doorOpen = false;
      cur.bossSpawned = false; cur.bossDead = false; cur.invuln = 2;
      cur.msg = `🏰 Stage ${cur.stage} of Drokmar's tower! Another ally awaits rescue… +1500`;
      sfx.win(); draw(); sync(); return;
    }
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === 'bat') {
        e.x += e.vx * dt;
        e.y = e.baseY + Math.sin(e.t * 3.4) * 44;
        if (Math.abs(e.x - cur.px) < 380) e.vx = Math.sign(cur.px - e.x) * (96 + cur.stage * 8);
      } else if (e.kind === 'wizard' || e.kind === 'dragon') {
        if (e.kind === 'dragon') {
          e.x += e.vx * dt;
          if (e.x < GATE_X - 430 || e.x > GATE_X - 90) e.vx = -e.vx;
          e.y = e.baseY + Math.sin(e.t * 2) * 14;
        } else if (Math.abs(e.x - cur.px) > 320) e.x += Math.sign(cur.px - e.x) * 42 * dt;
        e.shootT -= dt;
        if (e.shootT <= 0 && Math.abs(e.x - cur.px) < 580) {
          e.shootT = e.kind === 'dragon' ? Math.max(0.85, 1.7 - cur.stage * 0.14) : 2.2;
          const dx = cur.px - e.x, dy = cur.py - e.y, len = Math.hypot(dx, dy) || 1;
          const sp = e.kind === 'dragon' ? 330 : 280;
          cur.shots.push({ x: e.x, y: e.y - 12, vx: dx / len * sp, vy: dy / len * sp, friendly: false });
          sfx.hit();
        }
      } else {
        e.x += e.vx * dt;
        if (Math.abs(e.x - cur.px) < 340)
          e.vx = Math.sign(cur.px - e.x) * (e.kind === 'elite' ? 74 : 60) * (1 + cur.stage * 0.07);
        if (e.x < 60 || e.x > WORLD - 80) e.vx = -e.vx;
      }
      const touchR = e.kind === 'dragon' ? 72 : e.kind === 'elite' ? 46 : 36;
      if (Math.abs(e.x - cur.px) < touchR && Math.abs(e.y - cur.py) < 52)
        hurt(cur, e.kind === 'dragon' || e.kind === 'elite' ? 2 : 1,
          e.kind === 'dragon' ? '🐉 The dragon mauls you!' : `💥 The ${e.kind} strikes! HP ${Math.max(0, cur.hp - 1)}`);
    }
    for (const sh of [...cur.shots]) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      let dead = sh.x < cur.cam - 90 || sh.x > cur.cam + W + 90 || sh.y < -40 || sh.y > GROUND + 20;
      if (!dead && sh.friendly) {
        for (const e of [...cur.enemies]) {
          if (Math.abs(e.x - sh.x) < (e.kind === 'dragon' ? 70 : 40) && Math.abs(e.y - sh.y) < 56) {
            e.hp -= 1; dead = true; sfx.hit();
            if (e.hp <= 0) killEnemy(cur, e);
            break;
          }
        }
      } else if (!dead && !sh.friendly && Math.abs(sh.x - cur.px) < 28 && Math.abs(sh.y - cur.py) < 46) {
        dead = true; hurt(cur, 1, `🔥 A fireball hits! HP ${Math.max(0, cur.hp - 1)}`);
      }
      if (dead) cur.shots = cur.shots.filter((x) => x !== sh);
    }
    for (const it of cur.items) {
      if (!it.taken && Math.abs(it.x - cur.px) < 38 && Math.abs(it.y - cur.py) < 54) {
        it.taken = true; sfx.score();
        if (it.kind === 'key1') { cur.keys++; cur.msg = '🗝️ Cell key! Free your ally from the cell ahead!'; }
        if (it.kind === 'key2') { cur.keys++; cur.msg = '🗝️ Iron key! The great door ahead will open!'; }
        if (it.kind === 'gem') { cur.score += 500; cur.msg = '💎 Tower gem! +500'; }
        if (it.kind === 'heart') { cur.hp = Math.min(10, cur.hp + 3); cur.msg = '❤️ Vitality restored!'; }
        if (it.kind === 'potion') { cur.hp = Math.min(10, cur.hp + 2); cur.score += 300; cur.msg = '🧪 Magic potion! +2 HP, +300'; }
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = ref.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b3a'); grad.addColorStop(1, '#3b2d5c');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    // stone wall + torches parallax
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 2;
    for (let y = 40; y < GROUND; y += 46) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let i = 0; i < 8; i++) {
      const tx = ((i * 240 - cur.cam * 0.6) % (W + 240) + W + 240) % (W + 240) - 120;
      g.font = '26px serif'; g.textAlign = 'center'; g.fillText('🔥', tx, 108);
      g.fillStyle = 'rgba(251,191,36,0.13)';
      g.beginPath(); g.arc(tx, 100, 56, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#292524'; g.fillRect(0, GROUND, W, H - GROUND);
    g.fillStyle = '#57534e'; g.fillRect(0, GROUND, W, 7);
    for (const p of PLATS) {
      const x = p.x - cur.cam; if (x + p.w < 0 || x > W) continue;
      g.fillStyle = '#44403c'; g.fillRect(x, p.y, p.w, 14);
      g.fillStyle = '#78716c'; g.fillRect(x, p.y, p.w, 4);
    }
    // ally cell
    const cellX = CELL_X - cur.cam;
    if (cellX > -160 && cellX < W + 80) {
      g.fillStyle = '#1c1917'; g.fillRect(cellX - 62, GROUND - 150, 124, 150);
      if (!cur.ally) { g.font = '44px serif'; g.textAlign = 'center'; g.fillText('🧙', cellX, GROUND - 26); }
      if (!cur.cellOpen) {
        g.strokeStyle = '#a8a29e'; g.lineWidth = 5;
        for (let bx = cellX - 54; bx <= cellX + 54; bx += 18) {
          g.beginPath(); g.moveTo(bx, GROUND - 150); g.lineTo(bx, GROUND); g.stroke();
        }
        g.font = '26px serif'; g.fillText('🔒', cellX, GROUND - 78);
      }
      g.fillStyle = '#fde68a'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center';
      g.fillText(cur.cellOpen ? 'ALLY FREED!' : 'RESCUE ME!', cellX, GROUND - 162);
    }
    // iron door + boss gate
    const doorX = DOOR_X - cur.cam;
    if (doorX > -120 && doorX < W + 80) {
      g.fillStyle = cur.doorOpen ? 'rgba(68,64,60,0.35)' : '#3f3f46';
      g.fillRect(doorX - 30, GROUND - 190, 60, 190);
      g.font = '34px serif'; g.textAlign = 'center';
      g.fillText(cur.doorOpen ? '🚪' : '🔒', doorX, GROUND - 92);
    }
    const gateX = GATE_X - cur.cam;
    if (gateX > -180 && gateX < W + 120) {
      g.font = '84px serif'; g.textAlign = 'center';
      g.fillText(cur.bossDead ? '🏰' : '⛩️', gateX + 56, GROUND - 96);
      g.fillStyle = '#fca5a5'; g.font = 'bold 14px sans-serif';
      g.fillText(cur.bossDead ? 'EXIT OPEN ▶' : 'BOSS GATE', gateX + 56, GROUND - 196);
    }
    for (const it of cur.items) {
      if (it.taken) continue;
      const x = it.x - cur.cam; if (x < -40 || x > W + 40) continue;
      g.font = it.kind.startsWith('key') ? '36px serif' : '30px serif'; g.textAlign = 'center';
      g.fillText(it.kind.startsWith('key') ? '🗝️' : it.kind === 'heart' ? '❤️' : it.kind === 'potion' ? '🧪' : '💎', x, it.y + 10);
    }
    const emoji: Record<Enemy['kind'], string> = { skeleton: '💀', orc: '👺', bat: '🦇', wizard: '🧌', elite: '👹', dragon: '🐉' };
    for (const e of cur.enemies) {
      const x = e.x - cur.cam; if (x < -140 || x > W + 140) continue;
      g.font = e.kind === 'dragon' ? '84px serif' : e.kind === 'elite' ? '58px serif' : '42px serif';
      g.textAlign = 'center'; g.fillText(emoji[e.kind], x, e.y + 16);
      if (e.kind === 'dragon' || e.kind === 'elite') {
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - 56, e.y - 78, 112, 12);
        g.fillStyle = '#ef4444'; g.fillRect(x - 56, e.y - 78, 112 * Math.max(0, e.hp) / e.maxHp, 12);
      }
    }
    for (const sh of cur.shots) {
      g.font = '24px serif'; g.textAlign = 'center';
      g.fillText(sh.friendly ? '✨' : '🔥', sh.x - cur.cam, sh.y + 8);
    }
    if (cur.ally) {
      g.font = '40px serif'; g.textAlign = 'center';
      g.fillText('🧙', cur.allyX - cur.cam, cur.allyY + 14);
    }
    const px = cur.px - cur.cam;
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      g.font = '46px serif'; g.textAlign = 'center';
      g.fillText('🤺', px, cur.py + 16);
      if (cur.slashT > 0) {
        g.strokeStyle = 'rgba(191,219,254,0.95)'; g.lineWidth = 7;
        g.beginPath();
        g.arc(px + cur.face * 18, cur.py - 6, 52, cur.face > 0 ? -1.15 : Math.PI - 0.55, cur.face > 0 ? 0.85 : Math.PI + 1.45, cur.face < 0);
        g.stroke();
        g.font = '34px serif'; g.fillText('🗡️', px + cur.face * 56, cur.py - 22);
      }
    }
    g.fillStyle = '#fff'; g.font = 'bold 16px sans-serif'; g.textAlign = 'left';
    g.fillText(`Stage ${cur.stage} · ${Math.min(100, Math.round(cur.px / WORLD * 100))}% ${cur.ally ? '· 🧙 ally with you' : ''}`, 18, 30);
    g.textAlign = 'right';
    g.fillText(`Score ${cur.score} · HP ${Math.max(0, cur.hp)} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, W - 18, 30);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const pad = (side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); ref.current.touch = side; },
    onPointerUp: () => { ref.current.touch = 0; },
    onPointerLeave: () => { ref.current.touch = 0; },
  });
  return (
    <div data-testid="magic-sword-board" data-phase={s.phase} data-score={s.score} data-stage={s.stage}
      data-hp={Math.max(0, s.hp)} data-lives={s.lives} data-kills={s.kills}
      data-keys={s.keys} data-ally={s.ally ? 1 : 0} data-boss={s.bossDead ? 'dead' : s.bossSpawned ? 'spawned' : 'waiting'}
      data-progress={Math.min(100, Math.round(s.px / WORLD * 100))}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['HP', Math.max(0, s.hp)], ['Keys', s.keys], ['Ally', s.ally ? '🧙' : '🔒'], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary !px-3 !py-1.5" onClick={togglePause}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={togglePause}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.msg}
      </p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Magic Sword game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-6 !py-3" onClick={start}>⚔️ Enter the tower</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-6 !py-3" onClick={start}>Fight again ▶</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Move left" className="btn-primary !px-5 !py-4" {...pad(-1)}>◀</button>
        <button type="button" aria-label="Jump" className="btn-secondary !px-5 !py-4"
          onPointerDown={(e) => { e.preventDefault(); jump(); }}>▲ Jump</button>
        <button type="button" aria-label="Move right" className="btn-primary !px-5 !py-4" {...pad(1)}>▶</button>
        <button type="button" aria-label="Slash sword" className="btn-primary !px-5 !py-4"
          onPointerDown={(e) => { e.preventDefault(); ref.current.slashing = true; }}
          onPointerUp={() => { ref.current.slashing = false; }}
          onPointerLeave={() => { ref.current.slashing = false; }}>🗡️ Slash</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">
        ◀ ▶ move · W jump · Space sword slash · 🗝️ ledge key frees the 🧙 ally (he shoots magic!) ·
        captain's key opens the iron door · slay the 🐉 at the boss gate
      </p>
    </div>
  );
}
