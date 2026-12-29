import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Dungeon Blaster — a Doom-style raycaster. Explore three torch-lit dungeon
// floors, blast goblins, skeletons and ogres, grab the brass key and escape
// through the exit portal. WASD moves, arrows/Q/E turn, Space/click shoots;
// drag on the canvas to look around. Minimap keeps you oriented.
const W = 760, H = 500;
const LEVELS: string[][] = [
  [
    '################',
    '#P....#........#',
    '#.##..#..g..#..#',
    '#..#.....#.....#',
    '#..#..g..#..K..#',
    '#.....#.....#..#',
    '#.#####..s.....#',
    '#.....#.....#..#',
    '#..a..#..g..#E.#',
    '#.....#........#',
    '#..h.....s..a..#',
    '################',
  ],
  [
    '################',
    '#P...#....s....#',
    '#.##.#.#####.#.#',
    '#....#.....#.#.#',
    '#.####.g...#...#',
    '#......#####.###',
    '#.s..#.......K.#',
    '#....#.#######.#',
    '#.####...g...#.#',
    '#......#####...#',
    '#.a.h..o....a.E#',
    '################',
  ],
  [
    '################',
    '#P..g..#...o...#',
    '#.####.#.#####.#',
    '#....#...#...#.#',
    '#.##.#####.#.#.#',
    '#..#.....#...#.#',
    '#..#.s...#####.#',
    '#..#.....g...#.#',
    '#.######.###.#K#',
    '#......#...#.#.#',
    '#.h.a..o.s...aE#',
    '################',
  ],
];
interface Enemy { x: number; y: number; hp: number; maxHp: number; kind: 'g' | 's' | 'o'; atkCd: number; flash: number; id: number }
interface Pickup { x: number; y: number; kind: 'key' | 'health' | 'ammo' | 'exit'; taken: boolean }

export default function DungeonBlaster() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    level: 1, map: [] as string[], px: 1.5, py: 1.5, angle: 0,
    hp: 100, ammo: 40, score: 0, kills: 0, hasKey: false,
    enemies: [] as Enemy[], pickups: [] as Pickup[],
    keys: new Set<string>(), touch: { fwd: false, back: false, left: false, right: false },
    fireCd: 0, muzzle: 0, hurtCd: 0, frame: 0, msg: '', msgT: 0, shake: 0, idSeq: 1,
    dragX: null as number | null,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [hud, setHud] = useState({ score: 0, hp: 100, ammo: 40, level: 1, kills: 0, key: false, x: 1.5, y: 1.5, enemies: 0 });
  const [msg, setMsg] = useState('WASD move · ◀ ▶ turn · Space/click shoot. Find the brass key, then the exit portal.');
  const { best, submit } = useHighScore('dungeon-blaster');
  const statusRef = useRef(status); statusRef.current = status;

  const isWall = useCallback((x: number, y: number) => {
    const s = st.current;
    const ix = Math.floor(x), iy = Math.floor(y);
    if (iy < 0 || iy >= s.map.length || ix < 0 || ix >= s.map[0].length) return true;
    return s.map[iy][ix] === '#';
  }, []);
  const lineOfSight = useCallback((x0: number, y0: number, x1: number, y1: number) => {
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(dist * 8));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (isWall(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
    }
    return true;
  }, [isWall]);

  const loadLevel = useCallback((level: number, keep: boolean) => {
    const s = st.current;
    const rows = LEVELS[level - 1];
    s.level = level;
    s.map = rows.map((r) => r.replace(/[Pgs oKhaE]/g, (c) => (c === '#' ? '#' : '.')));
    s.map = rows.map((r) => [...r].map((c) => (c === '#' ? '#' : '.')).join(''));
    s.enemies = []; s.pickups = []; s.hasKey = false;
    rows.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c === 'P') { s.px = x + 0.5; s.py = y + 0.5; s.angle = 0; }
        if (c === 'g' || c === 's' || c === 'o') {
          const hp = c === 'g' ? 2 : c === 's' ? 3 : 7;
          s.enemies.push({ x: x + 0.5, y: y + 0.5, hp, maxHp: hp, kind: c, atkCd: 0, flash: 0, id: s.idSeq++ });
        }
        if (c === 'K') s.pickups.push({ x: x + 0.5, y: y + 0.5, kind: 'key', taken: false });
        if (c === 'h') s.pickups.push({ x: x + 0.5, y: y + 0.5, kind: 'health', taken: false });
        if (c === 'a') s.pickups.push({ x: x + 0.5, y: y + 0.5, kind: 'ammo', taken: false });
        if (c === 'E') s.pickups.push({ x: x + 0.5, y: y + 0.5, kind: 'exit', taken: false });
      });
    });
    if (!keep) { s.hp = 100; s.ammo = 40; s.score = 0; s.kills = 0; }
    s.fireCd = 0; s.hurtCd = 0; s.muzzle = 0;
    setHud({ score: s.score, hp: Math.ceil(s.hp), ammo: s.ammo, level, kills: s.kills, key: false, x: s.px, y: s.py, enemies: s.enemies.length });
  }, []);

  const reset = useCallback(() => {
    loadLevel(1, false);
    setMsg('WASD move · ◀ ▶ turn · Space/click shoot. Find the brass key, then the exit portal.');
  }, [loadLevel]);

  const shoot = useCallback(() => {
    const s = st.current;
    if (statusRef.current !== 'playing' || s.fireCd > 0) return;
    if (s.ammo <= 0) {
      s.msg = '🔫 Out of ammo — find an ammo box!';
      s.msgT = 1.4;
      beep(180, 0.08, 'square', 0.04);
      s.fireCd = 0.35;
      return;
    }
    s.ammo -= 1; s.fireCd = 0.34; s.muzzle = 0.09; s.shake = Math.max(s.shake, 0.35);
    beep(150, 0.13, 'sawtooth', 0.06);
    setTimeout(() => beep(90, 0.1, 'square', 0.04), 35);
    // Nearest enemy near the crosshair with clear line of sight.
    let target: Enemy | null = null;
    let bestDist = Infinity;
    for (const e of s.enemies) {
      const dx = e.x - s.px, dy = e.y - s.py;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      let diff = Math.abs(((ang - s.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const tolerance = Math.atan2(0.42, dist);
      if (diff < tolerance && dist < bestDist && lineOfSight(s.px, s.py, e.x, e.y)) {
        target = e; bestDist = dist; diff = diff;
      }
    }
    if (target) {
      target.hp -= 1; target.flash = 0.16;
      if (target.hp <= 0) {
        const pts = target.kind === 'g' ? 100 : target.kind === 's' ? 200 : 500;
        s.score += pts; s.kills += 1;
        s.msg = `${target.kind === 'g' ? '👺 Goblin' : target.kind === 's' ? '💀 Skeleton' : '👹 Ogre'} blasted +${pts}`;
        s.msgT = 1.3; sfx.score();
        s.enemies = s.enemies.filter((e) => e.id !== target!.id);
      } else {
        s.msg = 'Hit!';
        s.msgT = 0.6;
      }
    }
    setHud({ score: s.score, hp: Math.ceil(s.hp), ammo: s.ammo, level: s.level, kills: s.kills, key: s.hasKey, x: s.px, y: s.py, enemies: s.enemies.length });
  }, [lineOfSight]);

  useEffect(() => { reset(); }, [reset]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key.startsWith('Arrow') || k === ' ') e.preventDefault();
      if (!e.repeat && k === ' ') { if (statusRef.current === 'ready') setStatus('playing'); shoot(); }
      st.current.keys.add(k);
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [shoot]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 10, (Math.random() - 0.5) * s.shake * 7);
    // ceiling + floor
    const ceil = ctx.createLinearGradient(0, 0, 0, H / 2);
    ceil.addColorStop(0, '#0b0614'); ceil.addColorStop(1, '#2a1a3e');
    ctx.fillStyle = ceil; ctx.fillRect(-12, -12, W + 24, H / 2 + 12);
    const floor = ctx.createLinearGradient(0, H / 2, 0, H);
    floor.addColorStop(0, '#3f2a1d'); floor.addColorStop(1, '#17100b');
    ctx.fillStyle = floor; ctx.fillRect(-12, H / 2, W + 24, H / 2 + 12);
    // floor stone lines
    ctx.strokeStyle = 'rgba(255,220,170,0.10)'; ctx.lineWidth = 1;
    for (let i = 1; i < 9; i++) {
      const y = H / 2 + Math.pow(i / 9, 2) * H / 2;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    // walls (raycast DDA)
    const COLS = 190;
    const colW = W / COLS;
    const zBuffer: number[] = [];
    for (let col = 0; col < COLS; col++) {
      const cameraX = (2 * col) / COLS - 1;
      const rayAngle = s.angle + Math.atan(cameraX * 0.66);
      const rdx = Math.cos(rayAngle), rdy = Math.sin(rayAngle);
      let mapX = Math.floor(s.px), mapY = Math.floor(s.py);
      const ddx = Math.abs(1 / (rdx || 1e-9)), ddy = Math.abs(1 / (rdy || 1e-9));
      const stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -1 : 1;
      let sideX = rdx < 0 ? (s.px - mapX) * ddx : (mapX + 1 - s.px) * ddx;
      let sideY = rdy < 0 ? (s.py - mapY) * ddy : (mapY + 1 - s.py) * ddy;
      let side = 0;
      for (let guard = 0; guard < 64; guard++) {
        if (sideX < sideY) { sideX += ddx; mapX += stepX; side = 0; }
        else { sideY += ddy; mapY += stepY; side = 1; }
        if (isWall(mapX + 0.5, mapY + 0.5)) break;
      }
      const rawDist = side === 0 ? sideX - ddx : sideY - ddy;
      const dist = Math.max(0.05, rawDist * Math.cos(rayAngle - s.angle));
      zBuffer[col] = dist;
      const wallH = Math.min(H * 2.4, H / dist);
      const y0 = H / 2 - wallH / 2;
      const shade = Math.max(0.18, Math.min(1, 2.6 / (dist + 0.7))) * (side ? 0.72 : 1);
      const flicker = 0.94 + Math.sin(s.frame * 0.35 + col * 0.2) * 0.03;
      const r = Math.floor(122 * shade * flicker), g = Math.floor(86 * shade * flicker), b = Math.floor(140 * shade);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(col * colW, y0, colW + 1, wallH);
      // brick courses
      const hitCoord = side === 0 ? s.py + rawDist * rdy : s.px + rawDist * rdx;
      const frac = hitCoord - Math.floor(hitCoord);
      if (frac < 0.06 || frac > 0.94) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(col * colW, y0, colW + 1, wallH);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      for (let course = 1; course < 5; course++) {
        ctx.fillRect(col * colW, y0 + (wallH * course) / 5, colW + 1, Math.max(1, wallH * 0.012));
      }
      // torch glow near top of close walls
      if (dist < 3.2 && (mapX + mapY) % 4 === 0) {
        ctx.fillStyle = `rgba(251,191,36,${0.20 * shade})`;
        ctx.fillRect(col * colW, y0, colW + 1, wallH * 0.34);
      }
    }
    // sprites far→near
    type Sprite = { x: number; y: number; draw: (sx: number, sy: number, size: number) => void };
    const sprites: Sprite[] = [];
    for (const p of s.pickups) {
      if (p.taken) continue;
      sprites.push({
        x: p.x, y: p.y,
        draw: (sx, sy, size) => {
          ctx.font = `${Math.max(14, size * 0.52)}px system-ui`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if (p.kind === 'exit') {
            ctx.strokeStyle = s.hasKey ? '#34d399' : '#64748b';
            ctx.lineWidth = Math.max(2, size * 0.05);
            ctx.beginPath(); ctx.ellipse(sx, sy - size * 0.18, size * 0.34, size * 0.52, 0, 0, 7); ctx.stroke();
            ctx.fillStyle = s.hasKey ? 'rgba(52,211,153,0.35)' : 'rgba(100,116,139,0.25)';
            ctx.beginPath(); ctx.ellipse(sx, sy - size * 0.18, size * 0.30, size * 0.48, 0, 0, 7); ctx.fill();
            ctx.fillText(s.hasKey ? '🚪' : '🔒', sx, sy - size * 0.18);
          } else {
            const bob = Math.sin(s.frame * 0.12 + p.x * 3) * size * 0.05;
            ctx.fillText(p.kind === 'key' ? '🗝️' : p.kind === 'health' ? '🧪' : '📦', sx, sy + bob);
          }
        },
      });
    }
    for (const e of s.enemies) {
      sprites.push({
        x: e.x, y: e.y,
        draw: (sx, sy, size) => {
          const body = e.kind === 'g' ? '#16a34a' : e.kind === 's' ? '#e7e5e4' : '#7c2d12';
          const dark = e.kind === 'g' ? '#14532d' : e.kind === 's' ? '#a8a29e' : '#431407';
          const flash = e.flash > 0;
          // legs
          ctx.strokeStyle = dark; ctx.lineWidth = Math.max(2, size * 0.09); ctx.lineCap = 'round';
          const stride = Math.sin(s.frame * 0.35 + e.id * 2) * size * 0.13;
          ctx.beginPath();
          ctx.moveTo(sx - size * 0.14, sy + size * 0.18); ctx.lineTo(sx - size * 0.18 + stride, sy + size * 0.5);
          ctx.moveTo(sx + size * 0.14, sy + size * 0.18); ctx.lineTo(sx + size * 0.18 - stride, sy + size * 0.5);
          ctx.stroke();
          // torso
          ctx.fillStyle = flash ? '#fecaca' : body;
          ctx.beginPath(); ctx.ellipse(sx, sy, size * 0.30, size * 0.36, 0, 0, 7); ctx.fill();
          // arms
          ctx.strokeStyle = flash ? '#fecaca' : body; ctx.lineWidth = Math.max(2, size * 0.10);
          ctx.beginPath();
          ctx.moveTo(sx - size * 0.28, sy - size * 0.12); ctx.lineTo(sx - size * 0.48, sy + size * 0.18);
          ctx.moveTo(sx + size * 0.28, sy - size * 0.12); ctx.lineTo(sx + size * 0.48, sy + size * 0.18);
          ctx.stroke();
          // head + eyes
          ctx.fillStyle = flash ? '#fff1f2' : e.kind === 's' ? '#fafaf9' : e.kind === 'g' ? '#22c55e' : '#9a3412';
          ctx.beginPath(); ctx.arc(sx, sy - size * 0.48, size * 0.24, 0, 7); ctx.fill();
          if (e.kind === 'o') {
            ctx.fillStyle = '#fde68a';
            ctx.beginPath();
            ctx.moveTo(sx - size * 0.22, sy - size * 0.62); ctx.lineTo(sx - size * 0.36, sy - size * 0.86); ctx.lineTo(sx - size * 0.08, sy - size * 0.68);
            ctx.moveTo(sx + size * 0.22, sy - size * 0.62); ctx.lineTo(sx + size * 0.36, sy - size * 0.86); ctx.lineTo(sx + size * 0.08, sy - size * 0.68);
            ctx.fill();
          }
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(sx - size * 0.09, sy - size * 0.5, Math.max(1.6, size * 0.035), 0, 7);
          ctx.arc(sx + size * 0.09, sy - size * 0.5, Math.max(1.6, size * 0.035), 0, 7);
          ctx.fill();
          ctx.strokeStyle = '#1c1917'; ctx.lineWidth = Math.max(1.4, size * 0.03);
          ctx.beginPath(); ctx.arc(sx, sy - size * 0.38, size * 0.10, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
          // hp bar
          if (e.hp < e.maxHp) {
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.fillRect(sx - size * 0.3, sy - size * 0.86, size * 0.6, Math.max(3, size * 0.06));
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(sx - size * 0.3, sy - size * 0.86, size * 0.6 * (e.hp / e.maxHp), Math.max(3, size * 0.06));
          }
        },
      });
    }
    sprites.sort((a, b) => Math.hypot(b.x - s.px, b.y - s.py) - Math.hypot(a.x - s.px, a.y - s.py));
    const dirX = Math.cos(s.angle), dirY = Math.sin(s.angle);
    const planeX = -dirY * 0.66, planeY = dirX * 0.66;
    for (const spr of sprites) {
      const relX = spr.x - s.px, relY = spr.y - s.py;
      const invDet = 1 / (planeX * dirY - dirX * planeY);
      const transformX = invDet * (dirY * relX - dirX * relY);
      const transformY = invDet * (-planeY * relX + planeX * relY);
      if (transformY < 0.25) continue;
      const sx = (W / 2) * (1 + transformX / transformY);
      const size = Math.min(H * 1.02, H / transformY);
      const sy = H / 2 + size * 0.08;
      const col = Math.max(0, Math.min(COLS - 1, Math.floor(sx / colW)));
      if (transformY > zBuffer[col] + 0.25) continue;
      spr.draw(sx, sy, size);
    }
    // weapon + muzzle
    ctx.save();
    ctx.translate(W / 2, H);
    const bobY = Math.sin(s.frame * 0.28) * 4;
    ctx.translate(0, bobY + (s.muzzle > 0 ? 9 : 0));
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.moveTo(-34, 0); ctx.lineTo(-17, -118); ctx.lineTo(17, -118); ctx.lineTo(34, 0);
    ctx.fill();
    ctx.fillStyle = '#57534e'; ctx.fillRect(-9, -168, 18, 58);
    ctx.fillStyle = '#78716c'; ctx.fillRect(-13, -124, 26, 18);
    ctx.fillStyle = '#b45309'; ctx.fillRect(-24, -52, 48, 16);
    if (s.muzzle > 0) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(0, -218); ctx.lineTo(17, -174); ctx.lineTo(52, -182); ctx.lineTo(24, -158);
      ctx.lineTo(38, -132); ctx.lineTo(8, -146); ctx.lineTo(0, -118); ctx.lineTo(-8, -146);
      ctx.lineTo(-38, -132); ctx.lineTo(-24, -158); ctx.lineTo(-52, -182); ctx.lineTo(-17, -174);
      ctx.fill();
    }
    ctx.restore();
    // crosshair
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 18, H / 2); ctx.lineTo(W / 2 - 6, H / 2);
    ctx.moveTo(W / 2 + 6, H / 2); ctx.lineTo(W / 2 + 18, H / 2);
    ctx.moveTo(W / 2, H / 2 - 18); ctx.lineTo(W / 2, H / 2 - 6);
    ctx.moveTo(W / 2, H / 2 + 6); ctx.lineTo(W / 2, H / 2 + 18);
    ctx.stroke();
    // hurt vignette
    if (s.hurtCd > 0.55) {
      const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.78);
      grad.addColorStop(0, 'rgba(220,38,38,0)');
      grad.addColorStop(1, 'rgba(220,38,38,0.45)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    }
    // minimap
    const mm = 9, ox = 14, oy = 14;
    ctx.fillStyle = 'rgba(2,6,23,0.72)';
    ctx.fillRect(ox - 5, oy - 5, s.map[0].length * mm + 10, s.map.length * mm + 10);
    s.map.forEach((row, y) => {
      [...row].forEach((c, x) => {
        ctx.fillStyle = c === '#' ? '#6d28d9' : 'rgba(148,163,184,0.35)';
        ctx.fillRect(ox + x * mm, oy + y * mm, mm - 1, mm - 1);
      });
    });
    for (const p of s.pickups) {
      if (p.taken) continue;
      ctx.fillStyle = p.kind === 'key' ? '#facc15' : p.kind === 'exit' ? '#34d399' : '#93c5fd';
      ctx.beginPath(); ctx.arc(ox + p.x * mm, oy + p.y * mm, 3.2, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#ef4444';
    for (const e of s.enemies) { ctx.beginPath(); ctx.arc(ox + e.x * mm, oy + e.y * mm, 3, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ox + s.px * mm, oy + s.py * mm, 4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox + s.px * mm, oy + s.py * mm);
    ctx.lineTo(ox + (s.px + Math.cos(s.angle) * 0.9) * mm, oy + (s.py + Math.sin(s.angle) * 0.9) * mm);
    ctx.stroke();
    if (s.msgT > 0) {
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 23px system-ui'; ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 7;
      ctx.fillText(s.msg, W / 2, 46);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }, [isWall]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    const k = s.keys;
    const turn = 2.45 * dt;
    if (k.has('arrowleft') || k.has('q') || s.touch.left) s.angle -= turn;
    if (k.has('arrowright') || k.has('e') || s.touch.right) s.angle += turn;
    let moveX = 0, moveY = 0;
    const speed = (k.has('shift') ? 4.5 : 3.15) * dt;
    if (k.has('w') || k.has('arrowup') || s.touch.fwd) { moveX += Math.cos(s.angle) * speed; moveY += Math.sin(s.angle) * speed; }
    if (k.has('s') || k.has('arrowdown') || s.touch.back) { moveX -= Math.cos(s.angle) * speed; moveY -= Math.sin(s.angle) * speed; }
    if (k.has('a')) { moveX += Math.sin(s.angle) * speed; moveY -= Math.cos(s.angle) * speed; }
    if (k.has('d')) { moveX -= Math.sin(s.angle) * speed; moveY += Math.cos(s.angle) * speed; }
    const r = 0.22;
    if (!isWall(s.px + moveX + Math.sign(moveX) * r, s.py)) s.px += moveX;
    if (!isWall(s.px, s.py + moveY + Math.sign(moveY) * r)) s.py += moveY;
    s.fireCd = Math.max(0, s.fireCd - dt);
    s.muzzle = Math.max(0, s.muzzle - dt);
    s.hurtCd = Math.max(0, s.hurtCd - dt);
    s.shake = Math.max(0, s.shake - dt * 2.6);
    s.msgT = Math.max(0, s.msgT - dt);

    // enemies hunt
    for (const e of s.enemies) {
      e.flash = Math.max(0, e.flash - dt);
      e.atkCd = Math.max(0, e.atkCd - dt);
      const dx = s.px - e.x, dy = s.py - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 7.5 && lineOfSight(e.x, e.y, s.px, s.py)) {
        if (dist > 0.72) {
          const es = (e.kind === 'g' ? 1.08 : e.kind === 's' ? 0.88 : 0.64) * (1 + s.level * 0.06) * dt;
          const ex = (dx / dist) * es, ey = (dy / dist) * es;
          if (!isWall(e.x + ex + Math.sign(ex) * 0.24, e.y)) e.x += ex;
          if (!isWall(e.x, e.y + ey + Math.sign(ey) * 0.24)) e.y += ey;
        } else if (e.atkCd <= 0 && s.hurtCd <= 0) {
          e.atkCd = 0.95;
          s.hurtCd = 0.75; s.shake = 0.9;
          const dmg = e.kind === 'g' ? 6 : e.kind === 's' ? 9 : 16;
          s.hp -= dmg;
          s.msg = `${e.kind === 'g' ? '👺 Goblin' : e.kind === 's' ? '💀 Skeleton' : '👹 Ogre'} hits you −${dmg} HP`;
          s.msgT = 1.2; sfx.hit();
          if (s.hp <= 0) {
            s.hp = 0;
            submit(s.score); sfx.over();
            setMsg(`💀 You fell on floor ${s.level} with ${s.score} points and ${s.kills} kills.`);
            setStatus('over');
          }
        }
      }
    }
    // pickups + exit
    for (const p of s.pickups) {
      if (p.taken) continue;
      if (Math.hypot(p.x - s.px, p.y - s.py) < 0.62) {
        if (p.kind === 'key') {
          p.taken = true; s.hasKey = true; s.score += 250;
          s.msg = '🗝️ Brass key! The exit portal is open (+250)';
          s.msgT = 1.8; sfx.win();
        } else if (p.kind === 'health' && s.hp < 100) {
          p.taken = true; s.hp = Math.min(100, s.hp + 35);
          s.msg = '🧪 Health potion +35 HP';
          s.msgT = 1.3; beep(880, 0.1);
        } else if (p.kind === 'ammo') {
          p.taken = true; s.ammo += 18;
          s.msg = '📦 Ammo +18';
          s.msgT = 1.2; beep(700, 0.08);
        } else if (p.kind === 'exit') {
          if (s.hasKey) {
            s.score += 750;
            if (s.level >= 3) {
              submit(s.score); sfx.win();
              setMsg(`🏆 You escaped the dungeon with ${s.score} points and ${s.kills} kills!`);
              setStatus('won');
            } else {
              s.msg = `🚪 Floor ${s.level} cleared +750! Descending…`;
              s.msgT = 2;
              loadLevel(s.level + 1, true);
              s.hp = Math.min(100, s.hp + 25);
              s.ammo += 12;
              sfx.win();
            }
          } else if (s.msgT <= 0) {
            s.msg = '🔒 Locked — find the brass key (yellow dot on minimap).';
            s.msgT = 1.4;
          }
        }
      }
    }
    s.frame += 1;
    if (s.frame % 5 === 0) setHud({ score: s.score, hp: Math.ceil(s.hp), ammo: s.ammo, level: s.level, kills: s.kills, key: s.hasKey, x: s.px, y: s.py, enemies: s.enemies.length });
    draw();
  }, [draw, isWall, lineOfSight, loadLevel, submit]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);

  const hold = (key: 'fwd' | 'back' | 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.touch[key] = true; if (status === 'ready') setStatus('playing'); },
    onPointerUp: () => { st.current.touch[key] = false; },
    onPointerLeave: () => { st.current.touch[key] = false; },
    onPointerCancel: () => { st.current.touch[key] = false; },
  });

  return (
    <div data-testid="dungeon-blaster-board" data-score={hud.score} data-hp={hud.hp} data-ammo={hud.ammo} data-level={hud.level} data-kills={hud.kills} data-key={hud.key ? '1' : '0'} data-status={status} data-x={hud.x.toFixed(2)} data-y={hud.y.toFixed(2)} data-enemies={hud.enemies}>
      <Hud items={[['Score', hud.score], ['Best', best], ['HP', hud.hp], ['Ammo', hud.ammo], ['Floor', `${hud.level}/3`], ['Kills', hud.kills], ['Key', hud.key ? '🗝️ Yes' : 'No']]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' || v === 'ready' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : status === 'over' || status === 'won' ? msg : 'Goblins 100 · skeletons 200 · ogres 500. The key opens the green exit portal.'}</p>
      <canvas ref={canvasRef} width={W} height={H}
        className="mx-auto block h-auto w-full max-w-3xl cursor-crosshair touch-none rounded-2xl shadow"
        aria-label="Dungeon Blaster game canvas"
        onPointerDown={(e) => { st.current.dragX = e.clientX; if (status === 'ready') setStatus('playing'); }}
        onPointerMove={(e) => {
          if (st.current.dragX === null) return;
          st.current.angle += (e.clientX - st.current.dragX) * 0.006;
          st.current.dragX = e.clientX;
        }}
        onPointerUp={(e) => {
          const dragged = st.current.dragX !== null && Math.abs(e.clientX - st.current.dragX) > 6;
          st.current.dragX = null;
          if (!dragged) shoot();
        }}
        onPointerLeave={() => { st.current.dragX = null; }} />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Turn left" className="btn-secondary !px-5 !py-3 text-lg" {...hold('left')}>◀</button>
        <button type="button" aria-label="Move forward" className="btn-secondary !px-5 !py-3" {...hold('fwd')}>▲ Move</button>
        <button type="button" aria-label="Move back" className="btn-secondary !px-5 !py-3" {...hold('back')}>▼ Back</button>
        <button type="button" aria-label="Turn right" className="btn-secondary !px-5 !py-3 text-lg" {...hold('right')}>▶</button>
        <button type="button" aria-label="Shoot" className="btn-primary !px-6 !py-3" onPointerDown={(e) => { e.preventDefault(); if (status === 'ready') setStatus('playing'); shoot(); }}>🔫 Shoot</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">Drag on the view to look around, tap to shoot. Shift runs. Red minimap dots are monsters; yellow is the key, green is the exit.</p>
    </div>
  );
}
