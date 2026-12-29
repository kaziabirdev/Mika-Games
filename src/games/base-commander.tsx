import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Base Commander: a mini real-time strategy game (honest small scope — one
// map, four building types, two unit types). Harvest crystal income, build
// a Barracks, Refinery and Turrets, train Troopers and Tanks, select squads
// (click / drag-box) and right-click (or tap) to move & attack. Enemy waves
// march on your HQ — destroy the enemy HQ to win the mission. Three
// missions with tougher waves.
const W = 760, H = 500;
type Side = 'you' | 'foe';
interface Unit { x: number; y: number; hp: number; max: number; kind: 'trooper' | 'tank'; side: Side; tx: number; ty: number; cd: number; dead: boolean; sel: boolean }
interface Building { x: number; y: number; hp: number; max: number; kind: 'hq' | 'barracks' | 'refinery' | 'turret'; side: Side; cd: number; dead: boolean }
interface Shot { x: number; y: number; tx: number; ty: number; side: Side; dmg: number; dead: boolean; target: Unit | Building | null }
const COST = { trooper: 50, tank: 140, barracks: 150, refinery: 120, turret: 100 };
const MISSIONS = [
  { name: 'First Contact', waveEvery: 34, waveSize: 3, foeHp: 900, startCrystal: 260 },
  { name: 'Crystal War', waveEvery: 28, waveSize: 4, foeHp: 1300, startCrystal: 300 },
  { name: 'Final Assault', waveEvery: 23, waveSize: 5, foeHp: 1800, startCrystal: 340 },
];
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export default function BaseCommander() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    mission: 0, crystal: 260, units: [] as Unit[], buildings: [] as Building[], shots: [] as Shot[],
    time: 0, wave: 0, waveT: 18, incomeT: 0, trainCd: 0, score: 0, kills: 0,
    placing: null as null | 'barracks' | 'refinery' | 'turret',
    drag: null as null | { sx: number; sy: number; cx: number; cy: number },
    msg: '', msgT: 0, ended: false,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [hud, setHud] = useState({ crystal: 260, units: 0, foe: 0, wave: 0, hq: 1000, foeHq: 900, mission: 1, score: 0, selected: 0 });
  const [placing, setPlacing] = useState<string | null>(null);
  const [msg, setMsg] = useState('Build a Barracks, train Troopers, select them and right-click to attack. Protect your HQ!');
  const { best, submit } = useHighScore('base-commander');
  const statusRef = useRef(status); statusRef.current = status;

  const loadMission = useCallback((m: number, keepScore: boolean) => {
    const s = st.current;
    const cfg = MISSIONS[m];
    s.mission = m; s.crystal = cfg.startCrystal; s.units = []; s.shots = [];
    s.time = 0; s.wave = 0; s.waveT = 20; s.incomeT = 0; s.trainCd = 0; s.placing = null; s.ended = false;
    if (!keepScore) { s.score = 0; s.kills = 0; }
    s.buildings = [
      { x: 78, y: H / 2, hp: 1000, max: 1000, kind: 'hq', side: 'you', cd: 0, dead: false },
      { x: W - 78, y: H / 2, hp: cfg.foeHp, max: cfg.foeHp, kind: 'hq', side: 'foe', cd: 0, dead: false },
      { x: W - 150, y: 110, hp: 420, max: 420, kind: 'turret', side: 'foe', cd: 0, dead: false },
      { x: W - 150, y: H - 110, hp: 420, max: 420, kind: 'turret', side: 'foe', cd: 0, dead: false },
    ];
    // starting squad
    for (let i = 0; i < 3; i++) {
      s.units.push({ x: 150, y: H / 2 - 44 + i * 44, hp: 90, max: 90, kind: 'trooper', side: 'you', tx: 150, ty: H / 2 - 44 + i * 44, cd: 0, dead: false, sel: false });
    }
    s.msg = `Mission ${m + 1}: ${cfg.name} — destroy the enemy HQ!`;
    s.msgT = 3;
    setPlacing(null);
    setHud({ crystal: s.crystal, units: 3, foe: 0, wave: 0, hq: 1000, foeHq: cfg.foeHp, mission: m + 1, score: s.score, selected: 0 });
  }, []);

  const reset = useCallback(() => {
    loadMission(0, false);
    setMsg('Build a Barracks, train Troopers, select them and right-click to attack. Protect your HQ!');
  }, [loadMission]);

  useEffect(() => { loadMission(0, false); }, [loadMission]);

  const hasBuilding = (kind: Building['kind']) => st.current.buildings.some((b) => !b.dead && b.side === 'you' && b.kind === kind);
  const countBuilding = (kind: Building['kind']) => st.current.buildings.filter((b) => !b.dead && b.side === 'you' && b.kind === kind).length;

  const train = useCallback((kind: 'trooper' | 'tank') => {
    const s = st.current;
    if (statusRef.current === 'ready') setStatus('playing');
    if (statusRef.current !== 'playing') return;
    if (!hasBuilding('barracks')) { s.msg = '🏭 Build a Barracks first!'; s.msgT = 2; return; }
    if (s.crystal < COST[kind]) { s.msg = `Need ${COST[kind]} 💎 for a ${kind}.`; s.msgT = 2; return; }
    if (s.units.filter((u) => u.side === 'you' && !u.dead).length >= 24) { s.msg = 'Army cap reached (24).'; s.msgT = 2; return; }
    s.crystal -= COST[kind];
    const bar = s.buildings.find((b) => !b.dead && b.side === 'you' && b.kind === 'barracks')!;
    const hp = kind === 'tank' ? 320 : 90;
    s.units.push({
      x: bar.x + 34, y: bar.y + (Math.random() * 36 - 18), hp, max: hp, kind, side: 'you',
      tx: bar.x + 90, ty: bar.y, cd: 0, dead: false, sel: false,
    });
    beep(kind === 'tank' ? 220 : 520, 0.09, 'square', 0.04);
    s.msg = kind === 'tank' ? '🛡️ Tank deployed!' : '🪖 Trooper ready!';
    s.msgT = 1.4;
  }, []);

  const startPlacing = useCallback((kind: 'barracks' | 'refinery' | 'turret') => {
    const s = st.current;
    if (statusRef.current === 'ready') setStatus('playing');
    if (s.crystal < COST[kind]) { s.msg = `Need ${COST[kind]} 💎.`; s.msgT = 2; return; }
    s.placing = kind; setPlacing(kind);
    s.msg = `Click on your half of the map to place the ${kind}.`;
    s.msgT = 2.6;
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === '1') train('trooper');
      if (k === '2') train('tank');
      if (k === 'b') startPlacing('barracks');
      if (k === 'r') startPlacing('refinery');
      if (k === 't') startPlacing('turret');
      if (k === 'a') { // select all
        st.current.units.forEach((u) => { u.sel = u.side === 'you' && !u.dead; });
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [train, startPlacing]);

  const canvasPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const s = st.current;
    const p = canvasPos(e);
    if (status === 'ready') { setStatus('playing'); return; }
    if (status !== 'playing') return;
    if (s.placing) {
      const kind = s.placing;
      const clash = s.buildings.some((b) => !b.dead && dist(b, p) < 62);
      if (p.x > W * 0.46) { s.msg = 'Build on your half of the map (left side).'; s.msgT = 2; return; }
      if (clash) { s.msg = 'Too close to another building.'; s.msgT = 2; return; }
      if (s.crystal < COST[kind]) { s.placing = null; setPlacing(null); return; }
      s.crystal -= COST[kind];
      const hp = kind === 'turret' ? 420 : kind === 'barracks' ? 550 : 400;
      s.buildings.push({ x: p.x, y: p.y, hp, max: hp, kind, side: 'you', cd: 0, dead: false });
      s.placing = null; setPlacing(null);
      sfx.score();
      s.msg = `${kind === 'barracks' ? '🏭 Barracks' : kind === 'refinery' ? '💎 Refinery' : '🗼 Turret'} built!`;
      s.msgT = 1.8;
      return;
    }
    const selected = s.units.filter((u) => u.sel && !u.dead);
    const clickedUnit = s.units.find((u) => u.side === 'you' && !u.dead && dist(u, p) < 20);
    if (e.button === 2 || (selected.length && !clickedUnit)) {
      // move / attack order
      selected.forEach((u, i) => {
        u.tx = p.x + (i % 4 - 1.5) * 26;
        u.ty = p.y + Math.floor(i / 4) * 26 - 13;
      });
      if (selected.length) { beep(740, 0.05, 'sine', 0.03); s.msg = `⚔️ ${selected.length} unit(s) moving!`; s.msgT = 1.2; }
      return;
    }
    s.drag = { sx: p.x, sy: p.y, cx: p.x, cy: p.y };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = st.current;
    if (!s.drag) return;
    const p = canvasPos(e);
    s.drag.cx = p.x; s.drag.cy = p.y;
  };
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = st.current;
    if (!s.drag) return;
    const p = canvasPos(e);
    const x0 = Math.min(s.drag.sx, p.x), x1 = Math.max(s.drag.sx, p.x);
    const y0 = Math.min(s.drag.sy, p.y), y1 = Math.max(s.drag.sy, p.y);
    const box = x1 - x0 > 14 || y1 - y0 > 14;
    let n = 0;
    s.units.forEach((u) => {
      if (u.side !== 'you' || u.dead) { u.sel = false; return; }
      u.sel = box ? (u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1) : dist(u, p) < 22;
      if (u.sel) n++;
    });
    if (n) { s.msg = `${n} unit(s) selected — right-click / tap ground to move.`; s.msgT = 1.8; beep(600, 0.05); }
    s.drag = null;
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    // terrain
    ctx.fillStyle = '#365314'; ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 16; x++) {
      if ((x + y) % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.fillRect(x * 48, y * 50, 48, 50); }
    }
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(W * 0.46, 0, 3, H);
    // crystal fields
    ctx.font = '20px system-ui'; ctx.textAlign = 'center';
    for (const [cx, cy] of [[190, 70], [220, H - 70], [W / 2, 60], [W / 2, H - 60]] as const) {
      ctx.fillText('💎', cx, cy + Math.sin(s.time * 2 + cx) * 2);
      ctx.fillText('💎', cx + 24, cy + 14);
    }
    // buildings
    for (const b of s.buildings) {
      if (b.dead) continue;
      const emoji = b.kind === 'hq' ? '🏰' : b.kind === 'barracks' ? '🏭' : b.kind === 'refinery' ? '🏗️' : '🗼';
      const size = b.kind === 'hq' ? 52 : 38;
      ctx.fillStyle = b.side === 'you' ? 'rgba(59,130,246,.28)' : 'rgba(239,68,68,.28)';
      ctx.beginPath(); ctx.arc(b.x, b.y, size * 0.72, 0, 7); ctx.fill();
      ctx.strokeStyle = b.side === 'you' ? '#60a5fa' : '#f87171'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = `${size}px system-ui`;
      ctx.fillText(emoji, b.x, b.y + size * 0.36);
      // hp bar
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(b.x - 28, b.y - size * 0.72 - 12, 56, 7);
      ctx.fillStyle = b.hp / b.max > 0.35 ? '#22c55e' : '#ef4444';
      ctx.fillRect(b.x - 27, b.y - size * 0.72 - 11, 54 * Math.max(0, b.hp / b.max), 5);
      if (b.kind === 'turret') {
        ctx.strokeStyle = 'rgba(255,255,255,.14)';
        ctx.beginPath(); ctx.arc(b.x, b.y, 128, 0, 7); ctx.stroke();
      }
    }
    // units
    for (const u of s.units) {
      if (u.dead) continue;
      if (u.sel) {
        ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(u.x, u.y, u.kind === 'tank' ? 21 : 16, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = u.side === 'you' ? 'rgba(59,130,246,.35)' : 'rgba(239,68,68,.35)';
      ctx.beginPath(); ctx.arc(u.x, u.y, u.kind === 'tank' ? 17 : 12.5, 0, 7); ctx.fill();
      ctx.font = u.kind === 'tank' ? '27px system-ui' : '21px system-ui';
      ctx.fillText(u.kind === 'tank' ? '🛡️' : '🪖', u.x, u.y + 8);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(u.x - 13, u.y - 21, 26, 4.5);
      ctx.fillStyle = u.hp / u.max > 0.35 ? '#22c55e' : '#ef4444';
      ctx.fillRect(u.x - 12.5, u.y - 20.5, 25 * Math.max(0, u.hp / u.max), 3.5);
    }
    // shots
    ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2;
    for (const sh of s.shots) {
      ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x + (sh.tx - sh.x) * 0.14, sh.y + (sh.ty - sh.y) * 0.14); ctx.stroke();
    }
    // drag box
    if (s.drag) {
      ctx.strokeStyle = '#fde047'; ctx.fillStyle = 'rgba(253,224,71,.12)'; ctx.lineWidth = 1.5;
      const x = Math.min(s.drag.sx, s.drag.cx), y = Math.min(s.drag.sy, s.drag.cy);
      ctx.fillRect(x, y, Math.abs(s.drag.cx - s.drag.sx), Math.abs(s.drag.cy - s.drag.sy));
      ctx.strokeRect(x, y, Math.abs(s.drag.cx - s.drag.sx), Math.abs(s.drag.cy - s.drag.sy));
    }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(W / 2 - 250, 14, 500, 40);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 18px system-ui';
      ctx.fillText(s.msg, W / 2, 40);
    }
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 32px system-ui';
      ctx.fillText('🎖️ Base Commander', W / 2, H / 2 - 16);
      ctx.font = '16px system-ui';
      ctx.fillText('Mini RTS: build, train, command — destroy the enemy HQ 🏰', W / 2, H / 2 + 20);
    }
  }, []);

  useEffect(() => { draw(); }, [draw, status]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    const cfg = MISSIONS[s.mission];
    s.time += dt;
    if (s.msgT > 0) s.msgT -= dt;
    // income: base + refineries
    s.incomeT += dt;
    if (s.incomeT >= 2) {
      s.incomeT = 0;
      s.crystal += 9 + countBuilding('refinery') * 11;
    }
    // enemy waves
    s.waveT -= dt;
    if (s.waveT <= 0) {
      s.wave++;
      s.waveT = cfg.waveEvery;
      const n = cfg.waveSize + Math.floor(s.wave / 2);
      const foeHq = s.buildings.find((b) => b.side === 'foe' && b.kind === 'hq');
      for (let i = 0; i < n; i++) {
        const tank = s.wave >= 3 && i % 4 === 3;
        const hp = tank ? 320 : 90 + s.wave * 6;
        s.units.push({
          x: (foeHq?.x ?? W - 80) - 46, y: H / 2 - 70 + i * (140 / Math.max(1, n - 1 || 1)),
          hp, max: hp, kind: tank ? 'tank' : 'trooper', side: 'foe',
          tx: 78, ty: H / 2, cd: 0, dead: false, sel: false,
        });
      }
      s.msg = `⚠️ Enemy wave ${s.wave} incoming (${n} units)!`;
      s.msgT = 2.6;
      beep(196, 0.18, 'sawtooth', 0.05);
    }

    const enemiesOf = (side: Side) => ({
      units: s.units.filter((u) => !u.dead && u.side !== side),
      buildings: s.buildings.filter((b) => !b.dead && b.side !== side),
    });

    // units
    for (const u of s.units) {
      if (u.dead) continue;
      u.cd -= dt;
      const foes = enemiesOf(u.side);
      const range = u.kind === 'tank' ? 118 : 92;
      const dmg = u.kind === 'tank' ? 34 : 11;
      const rate = u.kind === 'tank' ? 1.15 : 0.55;
      // nearest foe in aggro range
      let target: Unit | Building | null = null; let bestD = 1e9;
      for (const f of foes.units) { const d = dist(u, f); if (d < bestD) { bestD = d; target = f; } }
      let bTarget: Building | null = null; let bestBD = 1e9;
      for (const b of foes.buildings) { const d = dist(u, b); if (d < bestBD) { bestBD = d; bTarget = b; } }
      const aggro = u.side === 'foe' ? 260 : 210;
      let moveX = u.tx, moveY = u.ty;
      if (target && bestD <= range) {
        if (u.cd <= 0) { u.cd = rate; s.shots.push({ x: u.x, y: u.y - 6, tx: target.x, ty: target.y, side: u.side, dmg, dead: false, target }); }
        moveX = u.x; moveY = u.y;
      } else if (bTarget && bestBD <= range + 26 && (!target || bestD > aggro)) {
        if (u.cd <= 0) { u.cd = rate; s.shots.push({ x: u.x, y: u.y - 6, tx: bTarget.x, ty: bTarget.y, side: u.side, dmg, dead: false, target: bTarget }); }
        moveX = u.x; moveY = u.y;
      } else if (target && bestD <= aggro && u.side === 'foe') {
        moveX = target.x; moveY = target.y;
      } else if (u.side === 'foe' && bTarget) {
        moveX = bTarget.x; moveY = bTarget.y;
      }
      const dx = moveX - u.x, dy = moveY - u.y, d = Math.hypot(dx, dy);
      const speed = u.kind === 'tank' ? 52 : 78;
      if (d > 8) { u.x += (dx / d) * speed * dt; u.y += (dy / d) * speed * dt; }
      // separation
      for (const o of s.units) {
        if (o === u || o.dead) continue;
        const dd = dist(u, o);
        if (dd > 0.01 && dd < 24) { u.x += ((u.x - o.x) / dd) * 26 * dt; u.y += ((u.y - o.y) / dd) * 26 * dt; }
      }
      u.x = Math.max(14, Math.min(W - 14, u.x));
      u.y = Math.max(14, Math.min(H - 14, u.y));
    }
    // turrets
    for (const b of s.buildings) {
      if (b.dead || b.kind !== 'turret') continue;
      b.cd -= dt;
      const foes = s.units.filter((u) => !u.dead && u.side !== b.side && dist(b, u) <= 128);
      if (foes.length && b.cd <= 0) {
        b.cd = 0.8;
        const t = foes.sort((a, c) => dist(b, a) - dist(b, c))[0];
        s.shots.push({ x: b.x, y: b.y - 18, tx: t.x, ty: t.y, side: b.side, dmg: 26, dead: false, target: t });
      }
    }
    // shots
    for (const sh of s.shots) {
      const t = sh.target;
      if (!t || t.dead) { sh.dead = true; continue; }
      sh.tx = t.x; sh.ty = t.y;
      const dx = sh.tx - sh.x, dy = sh.ty - sh.y, d = Math.hypot(dx, dy);
      if (d < 16) {
        sh.dead = true;
        t.hp -= sh.dmg;
        if (t.hp <= 0 && !t.dead) {
          t.dead = true;
          if ('kind' in t && (t as Unit).side === 'foe' && sh.side === 'you') { s.kills++; s.score += (t as Unit).kind === 'tank' ? 150 : 60; s.crystal += 12; }
          if ((t as Building).kind && sh.side === 'you') s.score += 300;
          beep(160, 0.1, 'square', 0.04);
        }
      } else {
        sh.x += (dx / d) * 430 * dt; sh.y += (dy / d) * 430 * dt;
      }
    }
    s.shots = s.shots.filter((sh) => !sh.dead);
    s.units = s.units.filter((u) => !u.dead);

    const yourHq = s.buildings.find((b) => b.side === 'you' && b.kind === 'hq');
    const foeHq = s.buildings.find((b) => b.side === 'foe' && b.kind === 'hq');
    if (!s.ended && foeHq?.dead) {
      s.ended = true;
      s.score += 1500 + Math.max(0, yourHq?.hp ?? 0);
      sfx.win();
      if (s.mission < 2) {
        loadMission(s.mission + 1, true);
        setMsg('Mission complete! Next mission — tougher waves incoming.');
      } else {
        setStatus('won'); submit(s.score);
        setMsg(`🏆 All missions complete, Commander! Final score ${s.score}.`);
      }
    } else if (!s.ended && yourHq?.dead) {
      s.ended = true;
      setStatus('over'); submit(s.score); sfx.over();
      setMsg(`💥 Your HQ has fallen on mission ${s.mission + 1}. Score ${s.score}.`);
    }

    setHud({
      crystal: s.crystal,
      units: s.units.filter((u) => u.side === 'you').length,
      foe: s.units.filter((u) => u.side === 'foe').length,
      wave: s.wave, hq: Math.max(0, yourHq?.hp ?? 0), foeHq: Math.max(0, foeHq?.hp ?? 0),
      mission: s.mission + 1, score: s.score,
      selected: s.units.filter((u) => u.sel).length,
    });
    draw();
  }, [draw, loadMission, submit]);

  useRaf(status === 'playing', step);

  return (
    <div data-testid="base-commander-board" data-crystal={hud.crystal} data-units={hud.units} data-foe={hud.foe}
      data-wave={hud.wave} data-hq={hud.hq} data-foe-hq={hud.foeHq} data-mission={hud.mission} data-selected={hud.selected} data-status={status}>
      <Hud items={[['💎', hud.crystal], ['Army', hud.units], ['Enemy', hud.foe], ['Wave', hud.wave], ['Your HQ', hud.hq], ['Enemy HQ', hud.foeHq], ['Mission', `${hud.mission}/3`], ['Score', hud.score], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-2 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : msg}</p>
      <div className="mb-3 flex flex-wrap justify-center gap-2">
        <button type="button" className={`chip ${placing === 'barracks' ? 'chip-active' : ''}`} onClick={() => startPlacing('barracks')}>🏭 Barracks · {COST.barracks}💎 (B)</button>
        <button type="button" className={`chip ${placing === 'refinery' ? 'chip-active' : ''}`} onClick={() => startPlacing('refinery')}>💎 Refinery · {COST.refinery}💎 (R)</button>
        <button type="button" className={`chip ${placing === 'turret' ? 'chip-active' : ''}`} onClick={() => startPlacing('turret')}>🗼 Turret · {COST.turret}💎 (T)</button>
        <button type="button" className="chip" onClick={() => train('trooper')}>🪖 Trooper · {COST.trooper}💎 (1)</button>
        <button type="button" className="chip" onClick={() => train('tank')}>🛡️ Tank · {COST.tank}💎 (2)</button>
        <button type="button" className="chip" onClick={() => st.current.units.forEach((u) => { u.sel = u.side === 'you' && !u.dead; })}>Select all (A)</button>
      </div>
      <canvas ref={canvasRef} width={W} height={H}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
        className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Base Commander game canvas" />
      <p className="mt-2 text-center text-xs opacity-65">Income every 2s (+refineries). Kills pay +12💎. Tanks out-range troopers; turrets guard your base. Enemy HQ has 2 turrets — bring tanks!</p>
    </div>
  );
}
