import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Vector Tanks — Battlezone-style wireframe tank combat. Drive a first-person
// tank across an open vector plain: enemy tanks hunt you and fire, cruise
// missiles streak in low, saucers cross for bonus points, and pyramids/cubes
// block movement and shells. Radar in the corner keeps you oriented.
const W = 760, H = 500, HORIZON = 235, FOCAL = 520;
interface Ent { x: number; z: number; a: number; hp: number; kind: 'tank' | 'missile' | 'saucer'; fireT: number; id: number }
interface Shell { x: number; z: number; vx: number; vz: number; foe: boolean; life: number }
interface Obstacle { x: number; z: number; r: number; kind: 'pyramid' | 'cube' }

export default function VectorTanks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    x: 0, z: 0, a: 0, speed: 0, score: 0, lives: 3, wave: 1, kills: 0, quota: 5,
    ents: [] as Ent[], shells: [] as Shell[], obstacles: [] as Obstacle[],
    keys: new Set<string>(), touch: { left: false, right: false, fwd: false, back: false },
    fireCd: 0, hurtCd: 0, spawnT: 0, saucerT: 14, idSeq: 1, frame: 0, msg: '', msgT: 0, shake: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1, kills: 0, quota: 5, speed: 0 });
  const [msg, setMsg] = useState('W/S drive · A/D turn · Space fire. Watch the radar — red dots are hunting you.');
  const { best, submit } = useHighScore('vector-tanks');
  const statusRef = useRef(status); statusRef.current = status;

  const spawnObstacleField = useCallback(() => {
    const s = st.current;
    s.obstacles = [];
    for (let i = 0; i < 26; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 420 + Math.random() * 2600;
      s.obstacles.push({ x: s.x + Math.sin(ang) * dist, z: s.z + Math.cos(ang) * dist, r: 70 + Math.random() * 70, kind: Math.random() < 0.5 ? 'pyramid' : 'cube' });
    }
  }, []);
  const spawnEnemy = useCallback((kind: Ent['kind']) => {
    const s = st.current;
    const ang = s.a + (Math.random() - 0.5) * 1.7;
    const dist = kind === 'saucer' ? 1500 : 620 + Math.random() * 520;
    s.ents.push({
      x: s.x + Math.sin(ang) * dist, z: s.z + Math.cos(ang) * dist,
      a: Math.random() * Math.PI * 2, hp: kind === 'tank' ? 2 : 1, kind,
      fireT: 1.6 + Math.random() * 2.2, id: s.idSeq++,
    });
  }, []);

  const reset = useCallback(() => {
    const s = st.current;
    s.x = 0; s.z = 0; s.a = 0; s.speed = 0; s.score = 0; s.lives = 3;
    s.wave = 1; s.kills = 0; s.quota = 5; s.ents = []; s.shells = [];
    s.fireCd = 0; s.hurtCd = 0; s.spawnT = 0; s.saucerT = 14; s.shake = 0;
    spawnObstacleField();
    spawnEnemy('tank'); spawnEnemy('tank');
    setHud({ score: 0, lives: 3, wave: 1, kills: 0, quota: 5, speed: 0 });
    setMsg('W/S drive · A/D turn · Space fire. Watch the radar — red dots are hunting you.');
  }, [spawnEnemy, spawnObstacleField]);

  const fire = useCallback(() => {
    const s = st.current;
    if (statusRef.current !== 'playing' || s.fireCd > 0) return;
    s.fireCd = 0.3;
    s.shells.push({ x: s.x + Math.sin(s.a) * 40, z: s.z + Math.cos(s.a) * 40, vx: Math.sin(s.a) * 980, vz: Math.cos(s.a) * 980, foe: false, life: 1.6 });
    beep(220, 0.1, 'square', 0.045);
  }, []);

  useEffect(() => { reset(); }, [reset]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key.startsWith('Arrow') || k === ' ') e.preventDefault();
      if (!e.repeat && k === ' ') { if (statusRef.current === 'ready') setStatus('playing'); fire(); }
      st.current.keys.add(k);
      st.current.keys.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [fire]);

  const project = useCallback((wx: number, wz: number, wy = 0) => {
    const s = st.current;
    const dx = wx - s.x, dz = wz - s.z;
    const fwd = dx * Math.sin(s.a) + dz * Math.cos(s.a);
    const right = dx * Math.cos(s.a) - dz * Math.sin(s.a);
    if (fwd < 24) return null;
    const scale = FOCAL / fwd;
    return { x: W / 2 + right * scale, y: HORIZON + (86 - wy) * scale, scale, fwd };
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake * 14, (Math.random() - 0.5) * s.shake * 10);
    ctx.fillStyle = '#020617'; ctx.fillRect(-20, -20, W + 40, H + 40);
    // stars + mountains + horizon
    ctx.fillStyle = '#e2e8f0';
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 173 + Math.floor(s.a * 220)) % W + W) % W;
      ctx.fillRect(sx, (i * 67) % 190, 2, 2);
    }
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 38) {
      const peak = 34 + Math.abs(Math.sin((x + s.a * 260) * 0.021)) * 74;
      ctx.lineTo(x, HORIZON - peak + 40);
      ctx.lineTo(x + 19, HORIZON);
    }
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, HORIZON); ctx.lineTo(W, HORIZON); ctx.stroke();
    // ground grid rings
    ctx.strokeStyle = 'rgba(34,197,94,0.35)'; ctx.lineWidth = 1;
    for (let r = 240; r <= 2400; r += 240) {
      ctx.beginPath();
      let started = false;
      for (let t = 0; t <= Math.PI * 2 + 0.1; t += 0.16) {
        const p = project(s.x + Math.sin(t) * r, s.z + Math.cos(t) * r);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    const edge = (pts: ({ x: number; y: number } | null)[], close = true) => {
      if (pts.some((p) => !p)) return;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p!.x, p!.y) : ctx.lineTo(p!.x, p!.y)));
      if (close) ctx.closePath();
      ctx.stroke();
    };
    const box = (cx: number, cz: number, a: number, hw: number, hd: number, y0: number, y1: number) => {
      const corners: [number, number][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      const rot = corners.map(([lx, lz]) => [cx + lx * Math.cos(a) + lz * Math.sin(a), cz - lx * Math.sin(a) + lz * Math.cos(a)] as const);
      const base = rot.map(([x, z]) => project(x, z, y0));
      const top = rot.map(([x, z]) => project(x, z, y1));
      edge(base); edge(top);
      for (let i = 0; i < 4; i++) edge([base[i], top[i]], false);
    };
    // obstacles far→near
    const sortedObs = [...s.obstacles].sort((p, q) => Math.hypot(q.x - s.x, q.z - s.z) - Math.hypot(p.x - s.x, p.z - s.z));
    for (const o of sortedObs) {
      const c = project(o.x, o.z);
      if (!c || c.x < -260 || c.x > W + 260) continue;
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = Math.max(1, Math.min(3, c.scale * 2));
      if (o.kind === 'cube') box(o.x, o.z, 0.4, o.r * 0.62, o.r * 0.62, 0, o.r * 0.95);
      else {
        const apex = project(o.x, o.z, o.r * 1.15);
        const corners: [number, number][] = [[-o.r, -o.r], [o.r, -o.r], [o.r, o.r], [-o.r, o.r]];
        const base = corners.map(([lx, lz]) => project(o.x + lx, o.z + lz));
        edge(base);
        base.forEach((p) => edge([p, apex], false));
      }
    }
    // entities far→near
    const sortedEnts = [...s.ents].sort((p, q) => Math.hypot(q.x - s.x, q.z - s.z) - Math.hypot(p.x - s.x, p.z - s.z));
    for (const e of sortedEnts) {
      const c = project(e.x, e.z, e.kind === 'saucer' ? 150 : 0);
      if (!c || c.x < -300 || c.x > W + 300) continue;
      ctx.lineWidth = Math.max(1.4, Math.min(3.4, c.scale * 2.4));
      if (e.kind === 'tank') {
        ctx.strokeStyle = e.hp > 1 ? '#f87171' : '#fca5a5';
        box(e.x, e.z, e.a, 52, 74, 0, 34);
        box(e.x, e.z, e.a, 32, 40, 34, 62);
        edge([project(e.x, e.z, 56), project(e.x + Math.sin(e.a) * 105, e.z + Math.cos(e.a) * 105, 56)], false);
      } else if (e.kind === 'missile') {
        ctx.strokeStyle = '#facc15';
        const nose = project(e.x + Math.sin(e.a) * 44, e.z + Math.cos(e.a) * 44, 26);
        const tail = project(e.x - Math.sin(e.a) * 44, e.z - Math.cos(e.a) * 44, 26);
        edge([tail, nose], false);
        if (nose) { ctx.beginPath(); ctx.arc(nose.x, nose.y, Math.max(2, 9 * c.scale), 0, 7); ctx.stroke(); }
      } else {
        ctx.strokeStyle = '#67e8f9';
        ctx.beginPath(); ctx.ellipse(c.x, c.y, 86 * c.scale, 20 * c.scale, 0, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(c.x, c.y - 20 * c.scale, 38 * c.scale, 18 * c.scale, 0, Math.PI, 7); ctx.stroke();
      }
    }
    // shells
    for (const sh of s.shells) {
      const p = project(sh.x, sh.z, 42);
      if (!p) continue;
      ctx.fillStyle = sh.foe ? '#f87171' : '#fde047';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, 7 * p.scale), 0, 7); ctx.fill();
    }
    // cockpit + crosshair
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(70, H); ctx.lineTo(210, H - 92); ctx.lineTo(550, H - 92); ctx.lineTo(690, H);
    ctx.moveTo(210, H - 92); ctx.lineTo(180, H); ctx.moveTo(550, H - 92); ctx.lineTo(580, H);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W / 2 - 26, HORIZON + 26); ctx.lineTo(W / 2 - 8, HORIZON + 26);
    ctx.moveTo(W / 2 + 8, HORIZON + 26); ctx.lineTo(W / 2 + 26, HORIZON + 26);
    ctx.moveTo(W / 2, HORIZON); ctx.lineTo(W / 2, HORIZON + 18);
    ctx.moveTo(W / 2, HORIZON + 34); ctx.lineTo(W / 2, HORIZON + 52);
    ctx.stroke();
    // radar
    const rx = W - 92, ry = 86;
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(rx, ry, 66, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(rx, ry, 34, 0, 7); ctx.stroke();
    ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(rx, ry, 3.5, 0, 7); ctx.fill();
    for (const e of s.ents) {
      const dx = e.x - s.x, dz = e.z - s.z;
      const fwd = dx * Math.sin(s.a) + dz * Math.cos(s.a);
      const right = dx * Math.cos(s.a) - dz * Math.sin(s.a);
      const px = rx + Math.max(-62, Math.min(62, right * 0.032));
      const py = ry - Math.max(-62, Math.min(62, fwd * 0.032));
      ctx.fillStyle = e.kind === 'saucer' ? '#67e8f9' : '#ef4444';
      ctx.beginPath(); ctx.arc(px, py, 4, 0, 7); ctx.fill();
    }
    if (s.msgT > 0) {
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 24px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.msg, W / 2, 54);
    }
    ctx.restore();
  }, [project]);

  const hurt = useCallback(() => {
    const s = st.current;
    if (s.hurtCd > 0 || statusRef.current !== 'playing') return;
    s.hurtCd = 1.4; s.shake = 1; s.lives -= 1;
    sfx.hit();
    if (s.lives <= 0) {
      submit(s.score); sfx.over();
      setMsg(`💥 Tank destroyed at wave ${s.wave} with ${s.score} points. Restart, commander!`);
      setStatus('over');
    } else {
      s.msg = `💥 Hit! ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left`;
      s.msgT = 1.6;
    }
  }, [submit]);

  const step = useCallback((dt: number) => {
    const s = st.current;
    const k = s.keys;
    const left = k.has('a') || k.has('arrowleft') || s.touch.left;
    const right = k.has('d') || k.has('arrowright') || s.touch.right;
    const fwd = k.has('w') || k.has('arrowup') || s.touch.fwd;
    const back = k.has('s') || k.has('arrowdown') || s.touch.back;
    if (left) s.a -= 1.55 * dt;
    if (right) s.a += 1.55 * dt;
    const targetSpeed = fwd ? 330 : back ? -190 : 0;
    s.speed += (targetSpeed - s.speed) * Math.min(1, dt * 3.2);
    const nx = s.x + Math.sin(s.a) * s.speed * dt;
    const nz = s.z + Math.cos(s.a) * s.speed * dt;
    if (!s.obstacles.some((o) => Math.hypot(o.x - nx, o.z - nz) < o.r + 46)) { s.x = nx; s.z = nz; }
    else s.speed = 0;
    s.fireCd = Math.max(0, s.fireCd - dt);
    s.hurtCd = Math.max(0, s.hurtCd - dt);
    s.shake = Math.max(0, s.shake - dt * 2.4);
    s.msgT = Math.max(0, s.msgT - dt);

    // spawning / waves
    s.spawnT -= dt; s.saucerT -= dt;
    const hostiles = s.ents.filter((e) => e.kind !== 'saucer').length;
    if (s.spawnT <= 0 && hostiles < Math.min(2 + s.wave, 6)) {
      spawnEnemy(Math.random() < 0.22 + s.wave * 0.02 ? 'missile' : 'tank');
      s.spawnT = Math.max(1.1, 3.2 - s.wave * 0.25);
    }
    if (s.saucerT <= 0) { spawnEnemy('saucer'); s.saucerT = 20 + Math.random() * 14; s.msg = '🛸 Saucer crossing — 1000 points!'; s.msgT = 1.8; }

    // entities
    for (const e of s.ents) {
      const dx = s.x - e.x, dz = s.z - e.z;
      const dist = Math.hypot(dx, dz);
      const toPlayer = Math.atan2(dx, dz);
      if (e.kind === 'tank') {
        let turn = ((toPlayer - e.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        e.a += Math.max(-0.75 * dt, Math.min(0.75 * dt, turn));
        const speed = dist > 430 ? 138 + s.wave * 9 : dist < 300 ? -58 : 0;
        const ex = e.x + Math.sin(e.a) * speed * dt;
        const ez = e.z + Math.cos(e.a) * speed * dt;
        if (!s.obstacles.some((o) => Math.hypot(o.x - ex, o.z - ez) < o.r + 52)) { e.x = ex; e.z = ez; }
        e.fireT -= dt;
        if (e.fireT <= 0 && dist < 1150) {
          e.fireT = Math.max(1.5, 3.4 - s.wave * 0.22) + Math.random();
          const spread = (Math.random() - 0.5) * (0.16 - Math.min(0.09, s.wave * 0.01));
          const ang = toPlayer + spread;
          s.shells.push({ x: e.x + Math.sin(ang) * 70, z: e.z + Math.cos(ang) * 70, vx: Math.sin(ang) * 640, vz: Math.cos(ang) * 640, foe: true, life: 2.2 });
          beep(160, 0.08, 'square', 0.025);
        }
        if (dist < 105) hurt();
      } else if (e.kind === 'missile') {
        let turn = ((toPlayer - e.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        e.a += Math.max(-0.9 * dt, Math.min(0.9 * dt, turn));
        e.x += Math.sin(e.a) * (285 + s.wave * 16) * dt;
        e.z += Math.cos(e.a) * (285 + s.wave * 16) * dt;
        if (dist < 78) { e.hp = 0; hurt(); }
      } else {
        e.x += Math.sin(e.a) * 330 * dt;
        e.z += Math.cos(e.a) * 330 * dt;
        if (dist > 3400) e.hp = 0;
      }
    }
    s.ents = s.ents.filter((e) => e.hp > 0 || e.kind === 'saucer' && Math.hypot(e.x - s.x, e.z - s.z) <= 3400);

    // shells
    for (const sh of s.shells) {
      sh.x += sh.vx * dt; sh.z += sh.vz * dt; sh.life -= dt;
      if (s.obstacles.some((o) => Math.hypot(o.x - sh.x, o.z - sh.z) < o.r)) sh.life = 0;
      if (sh.life <= 0) continue;
      if (sh.foe) {
        if (Math.hypot(sh.x - s.x, sh.z - s.z) < 58) { sh.life = 0; hurt(); }
      } else {
        for (const e of s.ents) {
          const radius = e.kind === 'tank' ? 108 : e.kind === 'missile' ? 72 : 115;
          if (Math.hypot(sh.x - e.x, sh.z - e.z) < radius) {
            sh.life = 0; e.hp -= 1;
            if (e.hp <= 0) {
              const pts = e.kind === 'tank' ? 500 : e.kind === 'missile' ? 750 : 1000;
              s.score += pts;
              if (e.kind !== 'saucer') s.kills += 1;
              s.msg = `${e.kind === 'saucer' ? '🛸 Saucer down' : e.kind === 'missile' ? '🚀 Missile intercepted' : '💥 Tank destroyed'} +${pts}`;
              s.msgT = 1.5; sfx.score();
            } else { s.msg = 'Hit! One more shot.'; s.msgT = 0.9; beep(520, 0.07); }
            break;
          }
        }
      }
    }
    s.shells = s.shells.filter((sh) => sh.life > 0);
    s.ents = s.ents.filter((e) => e.hp > 0);

    if (s.kills >= s.quota) {
      s.wave += 1; s.kills = 0; s.quota = 5 + s.wave * 2;
      s.score += 1000; s.lives = Math.min(5, s.lives + (s.wave % 3 === 0 ? 1 : 0));
      s.msg = `⭐ Wave ${s.wave}! +1000 bonus`;
      s.msgT = 2; sfx.win();
      spawnObstacleField();
    }
    s.frame += 1;
    if (s.frame % 5 === 0) setHud({ score: s.score, lives: s.lives, wave: s.wave, kills: s.kills, quota: s.quota, speed: Math.round(Math.abs(s.speed) / 3.3) });
    draw();
  }, [draw, hurt, spawnEnemy, spawnObstacleField]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);

  const hold = (key: 'left' | 'right' | 'fwd' | 'back') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.touch[key] = true; if (status === 'ready') setStatus('playing'); },
    onPointerUp: () => { st.current.touch[key] = false; },
    onPointerLeave: () => { st.current.touch[key] = false; },
    onPointerCancel: () => { st.current.touch[key] = false; },
  });

  return (
    <div data-testid="vector-tanks-board" data-score={hud.score} data-lives={hud.lives} data-wave={hud.wave} data-kills={hud.kills} data-status={status}>
      <Hud items={[['Score', hud.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, hud.lives)) || '0'], ['Wave', hud.wave], ['Kills', `${hud.kills}/${hud.quota}`], ['Speed', `${hud.speed}`]]}>
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' || v === 'ready' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused' : status === 'over' ? msg : 'W/S drive · A/D turn · Space fire. Tanks 500 · missiles 750 · saucers 1000.'}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow" aria-label="Vector Tanks game canvas" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button type="button" aria-label="Turn left" className="btn-secondary !px-5 !py-3 text-lg" {...hold('left')}>◀</button>
        <button type="button" aria-label="Drive forward" className="btn-secondary !px-5 !py-3" {...hold('fwd')}>▲ Drive</button>
        <button type="button" aria-label="Reverse" className="btn-secondary !px-5 !py-3" {...hold('back')}>▼ Reverse</button>
        <button type="button" aria-label="Turn right" className="btn-secondary !px-5 !py-3 text-lg" {...hold('right')}>▶</button>
        <button type="button" aria-label="Fire" className="btn-primary !px-6 !py-3" onPointerDown={(e) => { e.preventDefault(); if (status === 'ready') setStatus('playing'); fire(); }}>💥 Fire</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">Pyramids and cubes block shells — use them as cover. Clear the kill quota to advance a wave; every third wave repairs a life.</p>
    </div>
  );
}
