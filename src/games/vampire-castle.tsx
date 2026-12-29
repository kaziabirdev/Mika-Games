import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Vampire Castle: gothic whip platformer across 3 stages. Crack your whip
// (Z / J) at skeletons, zombies and bats, smash candles for hearts, throw
// axes (X / K, costs 1 heart), cross spike pits and defeat the Vampire Lord
// in stage 3. Knockback is real — do not fight with a pit behind you!
const W = 760, H = 480, T = 32;
// # solid  ^ spikes  c candle  s skeleton  z zombie  b bat  D door  P player  V vampire
const STAGES: string[][] = [
  [
    '....................................................................',
    '....................................................................',
    '..........c.............c................c..........................',
    '.........#####.........#####............#####.........c............',
    '....................................................................',
    '....c..........s...................b...................#####......',
    '...#####....#######......c......#######.....c........................',
    '........................#####................#####......s...........',
    '..P.........z.........................z................#######..D..',
    '############..################..#################..#################',
    '############..################..#################..#################',
    '############^^################^^#################^^#################',
  ],
  [
    '....................................................................',
    '................c.........................c.........................',
    '...............#####.........b...........#####..........c...........',
    '..........c............................c.............#####........',
    '.........#####......s.......#####.....#####.................b.......',
    '....................................................................',
    '.....c..........#######.........c..........#######......s...........',
    '....#####......................#####.................#######...c....',
    '..P........z.........b..................z.....................#..D..',
    '#########..#################..#################..###################',
    '#########..#################..#################..###################',
    '#########^^#################^^#################^^###################',
  ],
  [
    '....................................................................',
    '....................................................................',
    '..........c........................c................................',
    '.........#####........b...........#####...........c.................',
    '....................................................................',
    '....c..............s...........................#####................',
    '...#####......#######......c......s...........................V.....',
    '........................#####....#######..........c.................',
    '..P.........z.........................z..........#######.......D..',
    '############..################..#################..#################',
    '############..################..#################..#################',
    '############^^################^^#################^^#################',
  ],
];
interface Enemy { x: number; y: number; vx: number; vy: number; kind: 'skeleton' | 'zombie' | 'bat' | 'vampire'; hp: number; t: number; dir: 1 | -1; dead: boolean; shootT: number; baseY: number }
interface Particle { x: number; y: number; vx: number; vy: number; t: number; text: string; color: string }
interface Axe { x: number; y: number; vx: number; vy: number; dead: boolean }
interface Fire { x: number; y: number; vx: number; vy: number; dead: boolean }

export default function VampireCastle() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    stage: 0, map: [] as string[], px: 64, py: 200, pvx: 0, pvy: 0, dir: 1 as 1 | -1, ground: false,
    hp: 8, hearts: 5, score: 0, lives: 3, invuln: 0, whipT: 0, whipCd: 0, cam: 0, time: 0,
    enemies: [] as Enemy[], candles: new Set<string>(), particles: [] as Particle[], axes: [] as Axe[], fires: [] as Fire[],
    keys: new Set<string>(), touch: { left: false, right: false, jump: false }, jumpHeld: false,
    door: { x: 0, y: 0 }, bossHp: 0, bossMax: 0, msg: '', msgT: 0, kills: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [hud, setHud] = useState({ score: 0, stage: 1, hp: 8, hearts: 5, lives: 3, boss: 0, x: 64 });
  const [msg, setMsg] = useState('◀ ▶ move · Z jump · X whip · C throw axe (1 heart). Smash candles, reach the door!');
  const { best, submit } = useHighScore('vampire-castle');
  const statusRef = useRef(status); statusRef.current = status;

  const loadStage = useCallback((stage: number, keep: boolean) => {
    const s = st.current;
    s.stage = stage;
    s.map = STAGES[stage].map((r) => r.padEnd(68, '.'));
    s.enemies = []; s.candles = new Set(); s.axes = []; s.fires = []; s.particles = [];
    s.bossHp = 0; s.bossMax = 0;
    s.map.forEach((row, ty) => [...row].forEach((ch, tx) => {
      const x = tx * T, y = ty * T;
      if (ch === 'P') { s.px = x; s.py = y; }
      if (ch === 'D') s.door = { x, y };
      if (ch === 'c') s.candles.add(`${tx},${ty}`);
      if (ch === 's') s.enemies.push({ x, y, vx: 0, vy: 0, kind: 'skeleton', hp: 2, t: Math.random() * 2, dir: -1, dead: false, shootT: 2, baseY: y });
      if (ch === 'z') s.enemies.push({ x, y, vx: 0, vy: 0, kind: 'zombie', hp: 3, t: 0, dir: -1, dead: false, shootT: 0, baseY: y });
      if (ch === 'b') s.enemies.push({ x, y, vx: 0, vy: 0, kind: 'bat', hp: 1, t: Math.random() * 6, dir: -1, dead: false, shootT: 0, baseY: y });
      if (ch === 'V') { s.enemies.push({ x, y, vx: 0, vy: 0, kind: 'vampire', hp: 24, t: 0, dir: -1, dead: false, shootT: 1.6, baseY: y }); s.bossHp = 24; s.bossMax = 24; }
    }));
    s.pvx = 0; s.pvy = 0; s.invuln = 1; s.cam = 0;
    if (!keep) { s.hp = 8; s.hearts = 5; s.score = 0; s.lives = 3; s.kills = 0; }
    s.msg = stage === 2 ? '🧛 Stage 3 — the Vampire Lord awaits!' : `Stage ${stage + 1} — reach the door 🚪`;
    s.msgT = 2.4;
    setHud({ score: s.score, stage: stage + 1, hp: s.hp, hearts: s.hearts, lives: s.lives, boss: s.bossHp, x: Math.round(s.px) });
  }, []);

  const reset = useCallback(() => {
    loadStage(0, false);
    setMsg('◀ ▶ move · Z jump · X whip · C throw axe (1 heart). Smash candles, reach the door!');
  }, [loadStage]);

  useEffect(() => { loadStage(0, false); }, [loadStage]);

  const whip = useCallback(() => {
    const s = st.current;
    if (statusRef.current === 'ready') setStatus('playing');
    if (statusRef.current !== 'playing' || s.whipCd > 0) return;
    s.whipT = 0.18; s.whipCd = 0.34;
    beep(980, 0.06, 'sawtooth', 0.025);
    // hitbox in front
    const hx = s.dir === 1 ? s.px + 22 : s.px - 58;
    const hit = (x: number, y: number, w: number, h: number) =>
      x < hx + 58 && x + w > hx && y < s.py + 34 && y + h > s.py - 8;
    for (const e of s.enemies) {
      if (!e.dead && hit(e.x, e.y, 30, 40)) damageEnemy(e, 1);
    }
    for (const key of [...s.candles]) {
      const [tx, ty] = key.split(',').map(Number);
      if (hit(tx * T, ty * T, T, T)) breakCandle(key, tx, ty);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const throwAxe = useCallback(() => {
    const s = st.current;
    if (statusRef.current !== 'playing' || s.hearts < 1) {
      if (s.hearts < 1) { s.msg = 'No hearts for an axe! Smash candles 🕯️'; s.msgT = 1.6; }
      return;
    }
    s.hearts--;
    s.axes.push({ x: s.px + 14, y: s.py, vx: s.dir * 300, vy: -330, dead: false });
    beep(660, 0.08, 'triangle', 0.04);
  }, []);

  function breakCandle(key: string, tx: number, ty: number) {
    const s = st.current;
    s.candles.delete(key);
    const roll = Math.random();
    if (roll < 0.55) { s.hearts += 1; s.particles.push({ x: tx * T, y: ty * T, vx: 0, vy: -46, t: 0, text: '❤️+1', color: '#fda4af' }); }
    else if (roll < 0.8) { s.score += 100; s.particles.push({ x: tx * T, y: ty * T, vx: 0, vy: -46, t: 0, text: '+100', color: '#fde68a' }); }
    else { s.hp = Math.min(8, s.hp + 2); s.particles.push({ x: tx * T, y: ty * T, vx: 0, vy: -46, t: 0, text: '🍖 HP+2', color: '#86efac' }); }
    beep(1320, 0.07, 'sine', 0.04);
  }
  function damageEnemy(e: Enemy, dmg: number) {
    const s = st.current;
    e.hp -= dmg;
    s.particles.push({ x: e.x, y: e.y - 8, vx: 0, vy: -40, t: 0, text: '💥', color: '#fff' });
    if (e.kind === 'vampire') s.bossHp = Math.max(0, e.hp);
    if (e.hp <= 0 && !e.dead) {
      e.dead = true; s.kills++;
      const pts = e.kind === 'vampire' ? 5000 : e.kind === 'skeleton' ? 200 : e.kind === 'zombie' ? 300 : 150;
      s.score += pts; sfx.score();
      s.particles.push({ x: e.x, y: e.y - 18, vx: 0, vy: -52, t: 0, text: `+${pts}`, color: '#fde68a' });
      if (e.kind === 'vampire') { s.msg = '🧛 Vampire Lord defeated! Reach the door!'; s.msgT = 3; s.hearts += 5; }
    }
  }

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', ' '].includes(k)) e.preventDefault();
      if (!e.repeat && (k === 'x' || k === 'j')) whip();
      if (!e.repeat && (k === 'c' || k === 'k')) throwAxe();
      if (statusRef.current === 'ready' && ['arrowleft', 'arrowright', 'z', ' '].includes(k)) setStatus('playing');
      st.current.keys.add(k);
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [whip, throwAxe]);

  const solid = (tx: number, ty: number) => {
    const s = st.current;
    if (tx < 0 || tx >= 68) return true;
    if (ty < 0 || ty >= s.map.length) return false;
    return s.map[ty][tx] === '#' || s.map[ty][tx] === '^'; // spike pits have a floor
  };
  const spikesAt = (x: number, y: number) => {
    const s = st.current;
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    return ty >= 0 && ty < s.map.length && s.map[ty][tx] === '^';
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#111827'); sky.addColorStop(0.65, '#312e81'); sky.addColorStop(1, '#4c0519');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    // moon + castle silhouette (parallax)
    ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(W - 110, 70, 34, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(15,23,42,.85)';
    const px0 = -(s.cam * 0.3) % 340;
    for (let i = -1; i < 4; i++) {
      const bx = px0 + i * 340;
      ctx.fillRect(bx + 40, 190, 90, 290); ctx.fillRect(bx + 150, 140, 70, 340); ctx.fillRect(bx + 240, 215, 80, 265);
      ctx.beginPath(); ctx.moveTo(bx + 34, 190); ctx.lineTo(bx + 85, 130); ctx.lineTo(bx + 136, 190); ctx.fill();
      ctx.beginPath(); ctx.moveTo(bx + 144, 140); ctx.lineTo(bx + 185, 76); ctx.lineTo(bx + 226, 140); ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(bx + 72, 240, 10, 16); ctx.fillRect(bx + 178, 200, 10, 16); ctx.fillRect(bx + 272, 262, 10, 16);
      ctx.fillStyle = 'rgba(15,23,42,.85)';
    }
    const cam = s.cam;
    const x0 = Math.max(0, Math.floor(cam / T)), x1 = Math.min(67, x0 + Math.ceil(W / T) + 1);
    for (let ty = 0; ty < s.map.length; ty++) for (let tx = x0; tx <= x1; tx++) {
      const ch = s.map[ty][tx]; const x = tx * T - cam, y = ty * T + 66;
      if (ch === '#') {
        ctx.fillStyle = '#44403c'; ctx.fillRect(x, y, T, T);
        ctx.fillStyle = '#78716c'; ctx.fillRect(x, y, T, 6);
        ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
        ctx.beginPath(); ctx.moveTo(x, y + 16); ctx.lineTo(x + T, y + 16); ctx.stroke();
      } else if (ch === '^') {
        ctx.fillStyle = '#d6d3d1';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath(); ctx.moveTo(x + i * 8, y + T); ctx.lineTo(x + i * 8 + 4, y + 8); ctx.lineTo(x + i * 8 + 8, y + T); ctx.fill();
        }
      }
    }
    // door
    ctx.font = '40px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('🚪', s.door.x - cam + 16, s.door.y + 66 + 34);
    // candles
    ctx.font = '21px system-ui';
    for (const key of s.candles) {
      const [tx, ty] = key.split(',').map(Number);
      const x = tx * T - cam;
      if (x < -40 || x > W + 40) continue;
      const flick = Math.sin(s.time * 9 + tx * 3) * 1.6;
      ctx.fillText('🕯️', x + 16, ty * T + 66 + 26 + flick * 0.3);
    }
    // enemies
    ctx.font = '30px system-ui';
    for (const e of s.enemies) {
      if (e.dead) continue;
      const x = e.x - cam;
      if (x < -50 || x > W + 50) continue;
      const emoji = e.kind === 'skeleton' ? '💀' : e.kind === 'zombie' ? '🧟' : e.kind === 'bat' ? '🦇' : '🧛';
      ctx.save();
      if (e.dir === 1) { ctx.translate(x + 15, 0); ctx.scale(-1, 1); ctx.fillText(emoji, 0, e.y + 66 + 32); }
      else ctx.fillText(emoji, x + 15, e.y + 66 + 32);
      ctx.restore();
      if (e.kind === 'vampire') {
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - 12, e.y + 66 - 16, 56, 8);
        ctx.fillStyle = '#dc2626'; ctx.fillRect(x - 11, e.y + 66 - 15, 54 * Math.max(0, e.hp / s.bossMax), 6);
      }
    }
    // axes + fireballs
    ctx.font = '22px system-ui';
    for (const a of s.axes) ctx.fillText('🪓', a.x - cam, a.y + 66);
    for (const f of s.fires) ctx.fillText('🔥', f.x - cam, f.y + 66);
    // player
    {
      const x = s.px - cam, y = s.py + 66;
      if (!(s.invuln > 0 && Math.floor(s.time * 12) % 2 === 0)) {
        ctx.save();
        ctx.translate(x + 15, y + 20); ctx.scale(s.dir, 1);
        ctx.font = '32px system-ui'; ctx.fillText('🧥', 0, 14);
        ctx.font = '19px system-ui'; ctx.fillText('🦸', 1, -8);
        ctx.restore();
        if (s.whipT > 0) {
          ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
          ctx.beginPath();
          const sx = x + 15 + s.dir * 12;
          ctx.moveTo(sx, y + 8);
          ctx.quadraticCurveTo(sx + s.dir * 34, y - 6, sx + s.dir * 56, y + 10);
          ctx.stroke();
          ctx.fillStyle = '#fde68a';
          ctx.beginPath(); ctx.arc(sx + s.dir * 56, y + 10, 4, 0, 7); ctx.fill();
        }
      }
    }
    // particles
    ctx.font = 'bold 15px system-ui';
    for (const p of s.particles) { ctx.fillStyle = p.color; ctx.fillText(p.text, p.x - cam + 14, p.y + 66); }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W / 2 - 230, 16, 460, 42);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui';
      ctx.fillText(s.msg, W / 2, 44);
    }
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui';
      ctx.fillText('🧛 Vampire Castle', W / 2, H / 2 - 16);
      ctx.font = '16px system-ui';
      ctx.fillText('Z jump · X whip · C axe. Three stages — slay the Vampire Lord!', W / 2, H / 2 + 20);
    }
  }, []);

  useEffect(() => { draw(); }, [draw, status]);

  const hurt = useCallback((fromX: number) => {
    const s = st.current;
    if (s.invuln > 0) return;
    s.hp -= 1; s.invuln = 1.3;
    s.pvx = (s.px < fromX ? -1 : 1) * 215; s.pvy = -265;
    sfx.hit();
    if (s.hp <= 0) die();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const die = useCallback(() => {
    const s = st.current;
    s.lives--;
    if (s.lives <= 0) {
      setStatus('over'); submit(s.score); sfx.over();
      setMsg(`💀 The castle claims another hunter. Score ${s.score}.`);
    } else {
      s.hp = 8;
      const stage = s.stage, score = s.score, hearts = s.hearts, lives = s.lives, kills = s.kills;
      loadStage(stage, true);
      s.score = score; s.hearts = hearts; s.lives = lives; s.kills = kills; s.hp = 8;
      s.msg = `💀 You fell! ${lives} ${lives === 1 ? 'life' : 'lives'} left — stage restarts.`;
      s.msgT = 2.4;
    }
  }, [loadStage, submit]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    s.time += dt;
    if (s.msgT > 0) s.msgT -= dt;
    if (s.invuln > 0) s.invuln -= dt;
    if (s.whipT > 0) s.whipT -= dt;
    if (s.whipCd > 0) s.whipCd -= dt;

    const left = s.keys.has('arrowleft') || s.keys.has('a') || s.touch.left;
    const right = s.keys.has('arrowright') || s.keys.has('d') || s.touch.right;
    const jump = s.keys.has('z') || s.keys.has('arrowup') || s.keys.has('w') || s.keys.has(' ') || s.touch.jump;
    const SPEED = 215;
    if (left) { s.pvx = -SPEED; s.dir = -1; }
    else if (right) { s.pvx = SPEED; s.dir = 1; }
    else if (s.ground) s.pvx *= Math.pow(0.0001, dt);
    if (jump && !s.jumpHeld && s.ground) { s.pvy = -545; s.ground = false; beep(420, 0.07, 'triangle', 0.03); }
    s.jumpHeld = jump;
    s.pvy = Math.min(720, s.pvy + 1500 * dt);

    // horizontal move + collide (player box 26×38)
    s.px += s.pvx * dt;
    {
      const ty0 = Math.floor(s.py / T), ty1 = Math.floor((s.py + 37) / T);
      if (s.pvx > 0 && (solid(Math.floor((s.px + 26) / T), ty0) || solid(Math.floor((s.px + 26) / T), ty1))) {
        s.px = Math.floor((s.px + 26) / T) * T - 26.01; s.pvx = 0;
      }
      if (s.pvx < 0 && (solid(Math.floor(s.px / T), ty0) || solid(Math.floor(s.px / T), ty1))) {
        s.px = (Math.floor(s.px / T) + 1) * T + 0.01; s.pvx = 0;
      }
      s.px = Math.max(2, Math.min(68 * T - 30, s.px));
    }
    // vertical
    s.py += s.pvy * dt;
    s.ground = false;
    {
      const tx0 = Math.floor((s.px + 3) / T), tx1 = Math.floor((s.px + 23) / T);
      if (s.pvy >= 0) {
        const ty = Math.floor((s.py + 38) / T);
        if (solid(tx0, ty) || solid(tx1, ty)) { s.py = ty * T - 38; s.pvy = 0; s.ground = true; }
      } else {
        const ty = Math.floor(s.py / T);
        if (solid(tx0, ty) || solid(tx1, ty)) { s.py = (ty + 1) * T + 0.01; s.pvy = 0; }
      }
    }
    if (s.py > 12 * T) { s.hp = 0; die(); }
    if (spikesAt(s.px + 13, s.py + 39) && s.invuln <= 0) { hurt(s.px + (s.dir === 1 ? 40 : -40)); s.pvy = -500; }

    // enemies
    for (const e of s.enemies) {
      if (e.dead) continue;
      e.t += dt;
      const distP = s.px - e.x;
      if (e.kind === 'bat') {
        e.dir = distP >= 0 ? 1 : -1;
        if (Math.abs(distP) < 340) e.x += e.dir * 92 * dt;
        e.y = e.baseY + Math.sin(e.t * 3.2) * 26 + Math.min(60, Math.max(0, (Math.abs(distP) < 200 ? 46 : 0)));
      } else if (e.kind === 'vampire') {
        e.dir = distP >= 0 ? 1 : -1;
        e.shootT -= dt;
        if (Math.abs(distP) < 520) {
          if (e.shootT <= 0) {
            e.shootT = e.hp < 12 ? 1.25 : 1.8;
            const n = e.hp < 12 ? 3 : 1;
            for (let i = 0; i < n; i++) {
              const ang = Math.atan2((s.py + 16) - (e.y + 14), distP) + (i - (n - 1) / 2) * 0.22;
              s.fires.push({ x: e.x + 14, y: e.y + 14, vx: Math.cos(ang) * 255, vy: Math.sin(ang) * 255, dead: false });
            }
            beep(300, 0.12, 'sawtooth', 0.035);
          }
          if (e.t > 3.4) { // teleport
            e.t = 0;
            e.x = Math.max(80, Math.min(64 * T, s.px + (Math.random() < 0.5 ? -1 : 1) * (190 + Math.random() * 130)));
            s.particles.push({ x: e.x, y: e.y - 14, vx: 0, vy: -30, t: 0, text: '🦇💨', color: '#c4b5fd' });
          }
        }
        e.y = e.baseY + Math.sin(e.t * 2) * 8;
      } else {
        const speed = e.kind === 'skeleton' ? 56 : 38;
        if (Math.abs(distP) < 380) e.dir = distP >= 0 ? 1 : -1;
        e.vy = Math.min(700, e.vy + 1500 * dt);
        const nx = e.x + e.dir * speed * dt;
        const aheadTx = Math.floor((nx + (e.dir === 1 ? 28 : 2)) / T);
        const footTy = Math.floor((e.y + 40) / T);
        const bodyTy = Math.floor((e.y + 18) / T);
        if (!solid(aheadTx, bodyTy) && solid(aheadTx, footTy)) e.x = nx;
        else if (Math.abs(distP) >= 380) e.dir = (e.dir * -1) as 1 | -1;
        e.y += e.vy * dt;
        const ty = Math.floor((e.y + 38) / T);
        if (solid(Math.floor((e.x + 14) / T), ty)) { e.y = ty * T - 38; e.vy = 0; }
        if (e.kind === 'skeleton') {
          e.shootT -= dt;
          if (e.shootT <= 0 && Math.abs(distP) < 330 && Math.abs(s.py - e.y) < 70) {
            e.shootT = 2.4;
            s.fires.push({ x: e.x + 14, y: e.y + 8, vx: Math.sign(distP) * 215, vy: -150, dead: false });
            beep(520, 0.06, 'square', 0.03);
          }
        }
      }
      // contact
      if (Math.abs(e.x + 14 - (s.px + 13)) < 26 && Math.abs(e.y + 18 - (s.py + 19)) < 34) hurt(e.x + 14);
    }
    // axes
    for (const a of s.axes) {
      a.vy += 980 * dt; a.x += a.vx * dt; a.y += a.vy * dt;
      if (solid(Math.floor(a.x / T), Math.floor(a.y / T)) || a.y > 12 * T) a.dead = true;
      for (const e of s.enemies) {
        if (!e.dead && Math.abs(e.x + 14 - a.x) < 26 && Math.abs(e.y + 18 - a.y) < 34) { damageEnemy(e, 2); a.dead = true; }
      }
      for (const key of [...s.candles]) {
        const [tx, ty] = key.split(',').map(Number);
        if (Math.abs(tx * T + 16 - a.x) < 24 && Math.abs(ty * T + 16 - a.y) < 28) breakCandle(key, tx, ty);
      }
    }
    s.axes = s.axes.filter((a) => !a.dead);
    // fireballs / bones
    for (const f of s.fires) {
      f.vy += 340 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      if (solid(Math.floor(f.x / T), Math.floor(f.y / T)) || f.y > 12 * T) f.dead = true;
      if (Math.abs(f.x - (s.px + 13)) < 20 && Math.abs(f.y - (s.py + 19)) < 28) { hurt(f.x); f.dead = true; }
    }
    s.fires = s.fires.filter((f) => !f.dead);
    // particles
    for (const p of s.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    s.particles = s.particles.filter((p) => p.t < 1.1);
    // camera
    s.cam = Math.max(0, Math.min(68 * T - W, s.px - W * 0.38));
    // door
    if (Math.abs(s.px - s.door.x) < 34 && Math.abs(s.py - s.door.y) < 56) {
      if (s.stage === 2 && s.bossHp > 0) {
        s.msg = '🧛 The door is sealed — defeat the Vampire Lord first!'; s.msgT = 1.8;
        s.px = s.door.x - 44;
      } else if (s.stage < 2) {
        s.score += 1000; s.hp = Math.min(8, s.hp + 3); sfx.win();
        loadStage(s.stage + 1, true);
        setMsg('Stage cleared +1000, HP restored a little. Onward!');
      } else {
        s.score += 2000; setStatus('won'); submit(s.score); sfx.win();
        setMsg(`🏆 Dawn breaks — castle cleansed! Final score ${s.score}.`);
      }
    }
    setHud({ score: s.score, stage: s.stage + 1, hp: Math.max(0, s.hp), hearts: s.hearts, lives: Math.max(0, s.lives), boss: s.bossHp, x: Math.round(s.px) });
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw, loadStage, submit, hurt, die]);

  useRaf(status === 'playing', step);

  const hold = (key: 'left' | 'right' | 'jump') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.touch[key] = true; if (status === 'ready') setStatus('playing'); },
    onPointerUp: () => { st.current.touch[key] = false; },
    onPointerLeave: () => { st.current.touch[key] = false; },
    onPointerCancel: () => { st.current.touch[key] = false; },
  });

  return (
    <div data-testid="vampire-castle-board" data-score={hud.score} data-stage={hud.stage} data-hp={hud.hp} data-hearts={hud.hearts} data-boss={hud.boss} data-x={hud.x} data-status={status}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Stage', `${hud.stage}/3`], ['HP', '❤️'.repeat(Math.ceil(hud.hp / 2)) || '—'], ['Hearts', hud.hearts], ['Lives', hud.lives]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Vampire Castle game canvas" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Move left" className="btn-secondary !px-5 !py-3 text-lg" {...hold('left')}>◀</button>
        <button type="button" aria-label="Move right" className="btn-secondary !px-5 !py-3 text-lg" {...hold('right')}>▶</button>
        <button type="button" aria-label="Jump" className="btn-secondary !px-5 !py-3" {...hold('jump')}>⬆ Jump</button>
        <button type="button" aria-label="Whip" className="btn-primary !px-5 !py-3" onPointerDown={(e) => { e.preventDefault(); whip(); }}>〰️ Whip</button>
        <button type="button" aria-label="Throw axe" className="btn-secondary !px-5 !py-3" onPointerDown={(e) => { e.preventDefault(); throwAxe(); }}>🪓 Axe</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">Skeletons throw bones, zombies soak hits, bats dive. The Vampire Lord teleports and breathes fire — axes deal double damage.</p>
    </div>
  );
}
