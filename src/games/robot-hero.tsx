import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Robot Hero (Mega Man-style run-and-gun platformer): 3 stages, run/jump/
// slide, hold fire to charge a mega shot, weapon energy, E-tanks, spikes
// and pits, and a boss robot at the end of every stage.
const W = 760, H = 460, GRAV = 1500;
interface Plat { x: number; y: number; w: number; h: number }
interface Enemy { x: number; y: number; vx: number; vy: number; kind: 'walker' | 'turret' | 'flyer' | 'boss'; hp: number; t: number; dir: number; baseY: number }
interface Shot { x: number; y: number; vx: number; vy: number; foe: boolean; big: boolean }
interface Pickup { x: number; y: number; kind: 'energy' | 'etank' | 'life'; taken: boolean }
interface Stage { name: string; length: number; plats: Plat[]; spikes: Plat[]; enemies: [number, number, Enemy['kind']][]; pickups: [number, number, Pickup['kind']][]; bossName: string; sky: string }

const ground = (x: number, w: number): Plat => ({ x, y: 400, w, h: 60 });
const STAGES: Stage[] = [
  {
    name: 'Factory Yard', length: 2600, sky: '#0f2a4a', bossName: '⚙️ Gear Man',
    plats: [ground(0, 620), ground(720, 520), ground(1340, 560), ground(2000, 600), { x: 640, y: 320, w: 110, h: 18 }, { x: 980, y: 300, w: 130, h: 18 }, { x: 1260, y: 315, w: 110, h: 18 }, { x: 1560, y: 295, w: 140, h: 18 }, { x: 1910, y: 320, w: 110, h: 18 }, { x: 2150, y: 300, w: 120, h: 18 }],
    spikes: [{ x: 1060, y: 384, w: 90, h: 16 }],
    enemies: [[420, 368, 'walker'], [860, 368, 'walker'], [1010, 268, 'turret'], [1450, 300, 'flyer'], [1650, 368, 'walker'], [2050, 368, 'walker'], [2380, 340, 'boss']],
    pickups: [[690, 285, 'energy'], [1620, 260, 'etank'], [2200, 265, 'energy']],
  },
  {
    name: 'Sky Foundry', length: 2900, sky: '#3b1454', bossName: '🔥 Furnace Man',
    plats: [ground(0, 480), ground(600, 420), ground(1160, 460), ground(1780, 420), ground(2320, 580), { x: 500, y: 315, w: 100, h: 18 }, { x: 1040, y: 310, w: 110, h: 18 }, { x: 1420, y: 285, w: 120, h: 18 }, { x: 1640, y: 320, w: 110, h: 18 }, { x: 2210, y: 315, w: 110, h: 18 }, { x: 2500, y: 295, w: 120, h: 18 }],
    spikes: [{ x: 760, y: 384, w: 110, h: 16 }, { x: 1900, y: 384, w: 100, h: 16 }],
    enemies: [[340, 368, 'walker'], [700, 368, 'turret'], [900, 290, 'flyer'], [1300, 368, 'walker'], [1470, 253, 'turret'], [1850, 368, 'walker'], [2050, 290, 'flyer'], [2400, 368, 'walker'], [2680, 340, 'boss']],
    pickups: [[545, 280, 'energy'], [1475, 250, 'life'], [2555, 260, 'etank']],
  },
  {
    name: 'Core Reactor', length: 3200, sky: '#4a0f1d', bossName: '☢️ Core Man',
    plats: [ground(0, 440), ground(560, 400), ground(1100, 420), ground(1660, 400), ground(2200, 420), ground(2740, 460), { x: 460, y: 320, w: 100, h: 18 }, { x: 980, y: 305, w: 110, h: 18 }, { x: 1540, y: 315, w: 110, h: 18 }, { x: 2080, y: 305, w: 110, h: 18 }, { x: 2630, y: 320, w: 110, h: 18 }, { x: 2880, y: 290, w: 120, h: 18 }],
    spikes: [{ x: 680, y: 384, w: 120, h: 16 }, { x: 1250, y: 384, w: 110, h: 16 }, { x: 2330, y: 384, w: 120, h: 16 }],
    enemies: [[300, 368, 'walker'], [640, 368, 'turret'], [850, 285, 'flyer'], [1180, 368, 'walker'], [1400, 368, 'turret'], [1750, 285, 'flyer'], [1950, 368, 'walker'], [2280, 368, 'turret'], [2550, 285, 'flyer'], [2980, 340, 'boss']],
    pickups: [[505, 285, 'etank'], [1590, 280, 'energy'], [2935, 255, 'life']],
  },
];

export default function RobotHero() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    stage: 0, x: 60, y: 340, vx: 0, vy: 0, dir: 1, onGround: false, coyote: 0,
    hp: 28, lives: 3, etanks: 1, score: 0, charge: 0, charging: false, invuln: 0,
    enemies: [] as Enemy[], shots: [] as Shot[], pickups: [] as Pickup[],
    cam: 0, keys: new Set<string>(), touch: { left: false, right: false, jump: false, fire: false },
    bossActive: false, stageClear: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [hud, setHud] = useState({ score: 0, hp: 28, lives: 3, stage: 1, etanks: 1 });
  const [msg, setMsg] = useState('◀ ▶ run · Z/Space jump · X hold to charge, release to fire · ↓+jump slide · E use E-tank');
  const { best, submit } = useHighScore('robot-hero');
  const statusRef = useRef(status); statusRef.current = status;

  const loadStage = useCallback((idx: number, keepScore = true) => {
    const s = st.current; const stage = STAGES[idx];
    s.stage = idx; s.x = 60; s.y = 340; s.vx = 0; s.vy = 0; s.hp = 28; s.invuln = 1;
    s.shots = []; s.charge = 0; s.bossActive = false; s.stageClear = 0; s.cam = 0;
    if (!keepScore) { s.score = 0; s.lives = 3; s.etanks = 1; }
    s.enemies = stage.enemies.map(([x, y, kind]) => ({
      x, y, vx: 0, vy: 0, kind, dir: -1, baseY: y, t: Math.random() * 2,
      hp: kind === 'boss' ? 40 + idx * 16 : kind === 'turret' ? 4 : kind === 'flyer' ? 2 : 3,
    }));
    s.pickups = stage.pickups.map(([x, y, kind]) => ({ x, y, kind, taken: false }));
    setMsg(`Stage ${idx + 1}: ${stage.name} — reach and defeat ${stage.bossName}!`);
  }, []);
  const reset = useCallback(() => { loadStage(0, false); setHud({ score: 0, hp: 28, lives: 3, stage: 1, etanks: 1 }); }, [loadStage]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current; const stage = STAGES[s.stage];
    ctx.fillStyle = stage.sky; ctx.fillRect(0, 0, W, H);
    // parallax skyline
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    for (let i = 0; i < 14; i++) {
      const bx = ((i * 173 - s.cam * 0.35) % (W + 160) + W + 160) % (W + 160) - 80;
      const bh = 90 + (i % 5) * 34;
      ctx.fillRect(bx, 400 - bh, 74, bh);
    }
    ctx.save(); ctx.translate(-s.cam, 0);
    for (const p of stage.plats) {
      ctx.fillStyle = '#334155'; ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(p.x, p.y, p.w, 6);
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      for (let x = p.x + 14; x < p.x + p.w - 8; x += 42) ctx.fillRect(x, p.y + 16, 22, 5);
    }
    ctx.fillStyle = '#e2e8f0';
    for (const sp of stage.spikes) {
      for (let x = sp.x; x < sp.x + sp.w; x += 16) {
        ctx.beginPath(); ctx.moveTo(x, sp.y + sp.h); ctx.lineTo(x + 8, sp.y); ctx.lineTo(x + 16, sp.y + sp.h); ctx.fill();
      }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const pk of s.pickups) {
      if (pk.taken) continue;
      ctx.font = '26px system-ui';
      ctx.fillText(pk.kind === 'etank' ? '🧪' : pk.kind === 'life' ? '❤️' : '🔋', pk.x, pk.y + Math.sin(performance.now() / 280 + pk.x) * 4);
    }
    for (const e of s.enemies) {
      ctx.font = e.kind === 'boss' ? '64px system-ui' : '34px system-ui';
      ctx.fillText(e.kind === 'boss' ? '🤖' : e.kind === 'turret' ? '🗼' : e.kind === 'flyer' ? '🦇' : '🦿', e.x, e.y);
      if (e.kind === 'boss' && s.bossActive) {
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(e.x - 46, e.y - 58, 92, 10);
        ctx.fillStyle = '#ef4444'; ctx.fillRect(e.x - 44, e.y - 56, 88 * Math.max(0, e.hp) / (40 + s.stage * 16), 6);
      }
    }
    for (const sh of s.shots) {
      ctx.fillStyle = sh.foe ? '#f87171' : sh.big ? '#fde047' : '#7dd3fc';
      ctx.beginPath(); ctx.arc(sh.x, sh.y, sh.big ? 11 : 5, 0, 7); ctx.fill();
    }
    if (s.invuln <= 0 || Math.floor(performance.now() / 100) % 2 === 0) {
      ctx.font = '40px system-ui';
      ctx.save(); ctx.translate(s.x, s.y); ctx.scale(s.dir, 1); ctx.fillText('🦸', 0, 0); ctx.restore();
      if (s.charge > 0.25) {
        ctx.strokeStyle = s.charge >= 1 ? '#fde047' : '#7dd3fc'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(s.x, s.y, 24 + Math.sin(performance.now() / 60) * 3, 0, 7); ctx.stroke();
      }
    }
    ctx.restore();
    // HP bar
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(14, 14, 150, 16);
    ctx.fillStyle = s.hp > 9 ? '#4ade80' : '#ef4444';
    ctx.fillRect(16, 16, 146 * Math.max(0, s.hp) / 28, 12);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`HP ${Math.max(0, s.hp)}/28`, 18, 46);
    if (statusRef.current === 'ready' || statusRef.current === 'over' || statusRef.current === 'won') {
      ctx.fillStyle = 'rgba(4,10,24,.76)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '900 42px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '🦸 ROBOT HERO' : statusRef.current === 'won' ? '🏆 ALL STAGES CLEAR!' : 'GAME OVER', W / 2, H / 2 - 24);
      ctx.font = '600 19px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? 'Press Play — 3 stages, 3 bosses!' : `Score ${s.score}`, W / 2, H / 2 + 18);
    }
  }, []);

  const hurt = useCallback((amount: number) => {
    const s = st.current;
    if (s.invuln > 0 || statusRef.current !== 'playing') return;
    s.hp -= amount; s.invuln = 1.1; s.charge = 0; sfx.hit();
    if (s.hp <= 0) {
      s.lives--;
      if (s.lives < 0) { setStatus('over'); submit(s.score); sfx.over(); setMsg(`Game over — score ${s.score}.`); }
      else { setMsg(`💥 Robot down! ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left — stage restarts.`); loadStage(s.stage); }
    }
  }, [loadStage, submit]);

  const step = useCallback((dt: number) => {
    const s = st.current; const stage = STAGES[s.stage];
    s.invuln = Math.max(0, s.invuln - dt); s.coyote = Math.max(0, s.coyote - dt);
    if (s.stageClear > 0) {
      s.stageClear -= dt;
      if (s.stageClear <= 0) {
        if (s.stage >= STAGES.length - 1) { setStatus('won'); submit(s.score); sfx.win(); }
        else loadStage(s.stage + 1);
      }
      draw(); return;
    }
    const left = s.keys.has('ArrowLeft') || s.keys.has('a') || s.touch.left;
    const right = s.keys.has('ArrowRight') || s.keys.has('d') || s.touch.right;
    const down = s.keys.has('ArrowDown') || s.keys.has('s');
    const jumpHeld = s.keys.has('z') || s.keys.has(' ') || s.keys.has('ArrowUp') || s.touch.jump;
    const fireHeld = s.keys.has('x') || s.keys.has('j') || s.touch.fire;
    const sliding = down && s.onGround && (left || right);
    const speed = sliding ? 330 : 245;
    s.vx = (right ? speed : 0) - (left ? speed : 0);
    if (s.vx !== 0) s.dir = Math.sign(s.vx);
    if (jumpHeld && (s.onGround || s.coyote > 0) && !s.keys.has('_jumped')) {
      s.vy = sliding ? -520 : -660; s.onGround = false; s.coyote = 0; s.keys.add('_jumped'); beep(520, 0.08, 'square', 0.03);
    }
    if (!jumpHeld) { s.keys.delete('_jumped'); if (s.vy < -260) s.vy = -260; }
    // charge shot
    if (fireHeld) { s.charging = true; s.charge = Math.min(1.15, s.charge + dt * 0.85); }
    else if (s.charging) {
      const big = s.charge >= 0.95;
      s.shots.push({ x: s.x + s.dir * 24, y: s.y - 4, vx: s.dir * (big ? 640 : 560), vy: 0, foe: false, big });
      beep(big ? 1180 : 880, big ? 0.16 : 0.07, 'square', 0.035);
      s.charging = false; s.charge = 0;
    }
    // physics
    s.vy += GRAV * dt;
    s.x += s.vx * dt;
    const wasGround = s.onGround;
    s.y += s.vy * dt;
    s.onGround = false;
    for (const p of stage.plats) {
      if (s.x + 15 > p.x && s.x - 15 < p.x + p.w) {
        const feet = s.y + 20;
        if (s.vy >= 0 && feet >= p.y && feet - s.vy * dt <= p.y + 14) {
          s.y = p.y - 20; s.vy = 0; s.onGround = true;
        }
      }
    }
    if (wasGround && !s.onGround && s.vy > 0) s.coyote = 0.1;
    s.x = Math.max(24, Math.min(stage.length - 24, s.x));
    if (s.y > H + 80) hurt(28);
    for (const sp of stage.spikes) {
      if (s.x > sp.x && s.x < sp.x + sp.w && s.y + 18 > sp.y) hurt(8);
    }
    // camera (boss arena locks)
    const boss = s.enemies.find((e) => e.kind === 'boss');
    if (boss && s.x > stage.length - 760) s.bossActive = true;
    const targetCam = s.bossActive ? stage.length - W : Math.max(0, Math.min(stage.length - W, s.x - W * 0.38));
    s.cam += (targetCam - s.cam) * Math.min(1, dt * 7);
    if (s.bossActive) s.x = Math.max(stage.length - W + 30, s.x);
    // enemies
    for (const e of s.enemies) {
      const dist = Math.abs(e.x - s.x);
      e.t -= dt;
      if (e.kind === 'walker' && dist < 520) {
        e.dir = s.x > e.x ? 1 : -1;
        e.x += e.dir * (52 + s.stage * 10) * dt;
      } else if (e.kind === 'flyer' && dist < 560) {
        e.x += Math.sign(s.x - e.x) * 78 * dt;
        e.y = e.baseY + Math.sin(performance.now() / 260 + e.baseY) * 26 + Math.max(0, (s.y - e.baseY)) * 0.12 * dt * 8;
      } else if (e.kind === 'turret' && dist < 560 && e.t <= 0) {
        const dx = s.x - e.x, dy = s.y - e.y; const l = Math.hypot(dx, dy) || 1;
        s.shots.push({ x: e.x, y: e.y - 8, vx: (dx / l) * 265, vy: (dy / l) * 265, foe: true, big: false });
        e.t = 1.7 - s.stage * 0.2;
      } else if (e.kind === 'boss' && s.bossActive) {
        e.dir = s.x > e.x ? 1 : -1;
        if (e.t <= 0) {
          const act = Math.random();
          if (act < 0.42) { e.vy = -620; e.vx = e.dir * 190; } // leap at player
          else if (act < 0.78) { // spread shot
            for (const a of [-0.35, 0, 0.35]) {
              s.shots.push({ x: e.x + e.dir * 34, y: e.y - 10, vx: e.dir * 330 * Math.cos(a), vy: 330 * Math.sin(a), foe: true, big: false });
            }
          } else { e.vx = e.dir * 300; } // charge
          e.t = 1.35 - s.stage * 0.14;
        }
        e.vy += GRAV * dt;
        e.x += e.vx * dt; e.y += e.vy * dt;
        if (e.y >= 340) { e.y = 340; e.vy = 0; e.vx *= 0.4; }
        e.x = Math.max(stage.length - W + 70, Math.min(stage.length - 60, e.x));
      }
      if (Math.abs(e.x - s.x) < (e.kind === 'boss' ? 44 : 30) && Math.abs(e.y - s.y) < (e.kind === 'boss' ? 52 : 34)) {
        hurt(e.kind === 'boss' ? 6 : 4);
      }
    }
    // shots
    for (const sh of s.shots) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    s.shots = s.shots.filter((sh) => sh.x > s.cam - 60 && sh.x < s.cam + W + 60 && sh.y > -40 && sh.y < H + 40);
    for (const sh of [...s.shots]) {
      if (sh.foe) {
        if (Math.abs(sh.x - s.x) < 20 && Math.abs(sh.y - s.y) < 26) { s.shots.splice(s.shots.indexOf(sh), 1); hurt(3); }
      } else {
        const hit = s.enemies.find((e) => Math.abs(e.x - sh.x) < (e.kind === 'boss' ? 40 : 26) && Math.abs(e.y - sh.y) < (e.kind === 'boss' ? 52 : 32));
        if (hit) {
          s.shots.splice(s.shots.indexOf(sh), 1);
          hit.hp -= sh.big ? 5 : 1;
          beep(420, 0.05, 'square', 0.03);
          if (hit.hp <= 0) {
            s.enemies.splice(s.enemies.indexOf(hit), 1);
            if (hit.kind === 'boss') {
              s.score += 3000 + s.stage * 1500; s.stageClear = 1.6; sfx.win();
              setMsg(`💥 ${stage.bossName} defeated! Stage clear!`);
            } else { s.score += hit.kind === 'turret' ? 300 : 200; sfx.score(); }
          }
        }
      }
    }
    for (const pk of s.pickups) {
      if (!pk.taken && Math.abs(pk.x - s.x) < 30 && Math.abs(pk.y - s.y) < 36) {
        pk.taken = true; sfx.score();
        if (pk.kind === 'energy') { s.hp = Math.min(28, s.hp + 10); setMsg('🔋 Energy +10 HP'); }
        if (pk.kind === 'etank') { s.etanks++; setMsg('🧪 E-tank collected! Press E to refill HP.'); }
        if (pk.kind === 'life') { s.lives++; setMsg('❤️ Extra life!'); }
        s.score += 100;
      }
    }
    setHud({ score: s.score, hp: Math.max(0, s.hp), lives: Math.max(0, s.lives), stage: s.stage + 1, etanks: s.etanks });
    draw();
  }, [draw, hurt, loadStage, submit]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);
  useKeys((e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
    st.current.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
    if (e.key.toLowerCase() === 'e') {
      const s = st.current;
      if (s.etanks > 0 && s.hp < 28 && statusRef.current === 'playing') { s.etanks--; s.hp = 28; sfx.win(); setMsg('🧪 E-tank used — HP full!'); }
    }
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const touchBtn = (key: 'left' | 'right' | 'jump' | 'fire', label: string) => (
    <button type="button" aria-label={label} className="btn-secondary touch-none px-5 py-3"
      onPointerDown={(e) => { e.preventDefault(); st.current.touch[key] = true; }}
      onPointerUp={() => { st.current.touch[key] = false; }}
      onPointerLeave={() => { st.current.touch[key] = false; }}
      onPointerCancel={() => { st.current.touch[key] = false; }}>{label}</button>
  );

  return (
    <div data-testid="robot-hero-board" data-score={hud.score} data-stage={hud.stage} data-hp={hud.hp} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Stage', `${hud.stage}/3`], ['HP', `${hud.hp}/28`], ['Lives', hud.lives], ['E-tanks', hud.etanks], ['Best', best]]}>
        {status !== 'playing'
          ? <button type="button" className="btn-primary" onClick={() => { if (status === 'over' || status === 'won') reset(); setStatus('playing'); }}><Play size={16} /> Play</button>
          : <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl bg-neutral-950" aria-label="Robot Hero game canvas" />
      <p className="mt-2 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused — press Play to resume.' : msg}</p>
      <div className="mt-2 flex items-center justify-between sm:hidden">
        <div className="flex gap-2">{touchBtn('left', '◀')}{touchBtn('right', '▶')}</div>
        <div className="flex gap-2">{touchBtn('fire', '🔥 Fire')}{touchBtn('jump', '⬆ Jump')}</div>
      </div>
    </div>
  );
}
