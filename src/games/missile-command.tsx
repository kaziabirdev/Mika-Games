import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Missile Command: defend 6 cities and 3 missile bases. Click/tap to launch
// an interceptor whose blast chain-destroys incoming warheads, MIRVs and
// bombers. Waves get faster and denser; score multiplier rises, bonus city
// every 10,000 points.
const W = 760, H = 480, GROUND = H - 44;
interface Missile { x: number; y: number; sx: number; sy: number; tx: number; ty: number; speed: number; mirv: boolean }
interface Shot { x: number; y: number; tx: number; ty: number }
interface Boom { x: number; y: number; r: number; max: number; phase: 0 | 1 }
interface Base { x: number; ammo: number; alive: boolean }
interface City { x: number; alive: boolean }
interface State {
  cities: City[]; bases: Base[]; missiles: Missile[]; shots: Shot[]; booms: Boom[];
  bomber: { x: number; dir: number; dropCd: number } | null;
  score: number; wave: number; toSpawn: number; spawnCd: number; mult: number;
  cross: { x: number; y: number }; bonusAt: number; msg: string; wavePause: number;
}
const CITY_X = [120, 195, 270, 490, 565, 640];
const BASE_X = [45, 380, 715];
const fresh = (): State => ({
  cities: CITY_X.map((x) => ({ x, alive: true })),
  bases: BASE_X.map((x) => ({ x, ammo: 10, alive: true })),
  missiles: [], shots: [], booms: [], bomber: null,
  score: 0, wave: 1, toSpawn: 12, spawnCd: 0.6, mult: 1,
  cross: { x: W / 2, y: 180 }, bonusAt: 10000, msg: '', wavePause: 0,
});
const STARS = Array.from({ length: 70 }, (_, i) => ({ x: (i * 137) % W, y: (i * 89) % 300, r: (i % 3) * 0.6 + 0.6 }));

export default function MissileCommand() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, wave: 1, cities: 6, mult: 1, msg: '' });
  const { best, submit } = useHighScore('missile-command');
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };
  const fire = (tx: number, ty: number, baseIdx?: number) => {
    const s = stateRef.current;
    if (phaseRef.current !== 'playing' || s.wavePause > 0) return;
    ty = Math.min(ty, GROUND - 12);
    let base: Base | undefined;
    if (baseIdx !== undefined) {
      const b = s.bases[baseIdx];
      if (b.alive && b.ammo > 0) base = b;
    } else {
      base = s.bases.filter((b) => b.alive && b.ammo > 0).sort((a, b) => Math.abs(a.x - tx) - Math.abs(b.x - tx))[0];
    }
    if (!base) { beep(140, 0.1, 'square', 0.03); return; }
    base.ammo--;
    s.shots.push({ x: base.x, y: GROUND - 18, tx, ty });
    beep(980, 0.06, 'sawtooth', 0.025);
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    keysRef.current.add(k);
    if (phaseRef.current === 'playing') {
      if (k === '1' || k === '2' || k === '3') fire(stateRef.current.cross.x, stateRef.current.cross.y, Number(k) - 1);
      if (k === ' ') fire(stateRef.current.cross.x, stateRef.current.cross.y);
    }
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const pointer = (e: React.PointerEvent, doFire: boolean) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    stateRef.current.cross = { x, y };
    if (doFire) fire(x, y);
  };

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    const cs = 460 * dt;
    if (keys.has('arrowleft') || keys.has('a')) s.cross.x -= cs;
    if (keys.has('arrowright') || keys.has('d')) s.cross.x += cs;
    if (keys.has('arrowup') || keys.has('w')) s.cross.y -= cs;
    if (keys.has('arrowdown') || keys.has('s')) s.cross.y += cs;
    s.cross.x = Math.max(0, Math.min(W, s.cross.x));
    s.cross.y = Math.max(0, Math.min(GROUND - 6, s.cross.y));

    const addScore = (pts: number) => {
      s.score += pts * s.mult;
      if (s.score >= s.bonusAt) {
        s.bonusAt += 10000;
        const dead = s.cities.find((c) => !c.alive);
        if (dead) { dead.alive = true; s.msg = '🏙️ Bonus city rebuilt!'; sfx.win(); }
      }
    };

    if (s.wavePause > 0) {
      s.wavePause -= dt;
      if (s.wavePause <= 0) {
        s.wave++;
        s.mult = Math.min(6, 1 + Math.floor((s.wave - 1) / 2));
        s.toSpawn = 10 + s.wave * 3;
        s.spawnCd = 0.5;
        s.bases.forEach((b) => { b.alive = true; b.ammo = 10; });
        s.msg = `Wave ${s.wave} — ×${s.mult} points!`;
      }
    } else {
      // Spawning
      s.spawnCd -= dt;
      const interval = Math.max(0.32, 1.15 - s.wave * 0.09);
      if (s.toSpawn > 0 && s.spawnCd <= 0) {
        s.spawnCd = interval * (0.6 + Math.random() * 0.8);
        s.toSpawn--;
        const targets = [...s.cities.filter((c) => c.alive).map((c) => c.x), ...s.bases.filter((b) => b.alive).map((b) => b.x), 80 + Math.random() * 600];
        const tx = targets[Math.floor(Math.random() * targets.length)];
        const sx = Math.random() * W;
        s.missiles.push({ x: sx, y: -6, sx, sy: -6, tx, ty: GROUND, speed: 42 + s.wave * 7 + Math.random() * 26, mirv: s.wave >= 3 && Math.random() < 0.16 });
      }
      // Bomber
      if (!s.bomber && s.wave >= 2 && Math.random() < dt * 0.05) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        s.bomber = { x: dir > 0 ? -40 : W + 40, dir, dropCd: 1.2 };
      }
      if (s.bomber) {
        s.bomber.x += s.bomber.dir * 95 * dt;
        s.bomber.dropCd -= dt;
        if (s.bomber.dropCd <= 0 && s.bomber.x > 30 && s.bomber.x < W - 30) {
          s.bomber.dropCd = 1.6 + Math.random();
          const tx = 60 + Math.random() * (W - 120);
          s.missiles.push({ x: s.bomber.x, y: 64, sx: s.bomber.x, sy: 64, tx, ty: GROUND, speed: 55 + s.wave * 6, mirv: false });
        }
        if (s.bomber.x < -60 || s.bomber.x > W + 60) s.bomber = null;
      }
    }

    // Interceptors
    for (const shot of s.shots) {
      const dx = shot.tx - shot.x, dy = shot.ty - shot.y;
      const dist = Math.hypot(dx, dy), step = 620 * dt;
      if (dist <= step) { shot.x = shot.tx; shot.y = shot.ty; s.booms.push({ x: shot.tx, y: shot.ty, r: 4, max: 48, phase: 0 }); beep(220, 0.14, 'triangle', 0.05); }
      else { shot.x += (dx / dist) * step; shot.y += (dy / dist) * step; }
    }
    s.shots = s.shots.filter((sh) => !(sh.x === sh.tx && sh.y === sh.ty));

    // Explosions grow, hold, shrink
    for (const b of s.booms) {
      if (b.phase === 0) { b.r += 130 * dt; if (b.r >= b.max) { b.r = b.max; b.phase = 1; } }
      else b.r -= 55 * dt;
    }
    s.booms = s.booms.filter((b) => b.r > 2);

    // Enemy missiles
    const survivors: Missile[] = [];
    for (const m of s.missiles) {
      const dx = m.tx - m.x, dy = m.ty - m.y;
      const dist = Math.hypot(dx, dy), step = m.speed * dt;
      m.x += (dx / dist) * step; m.y += (dy / dist) * step;
      if (m.mirv && m.y > 130 + Math.random() * 60) {
        m.mirv = false;
        for (let i = 0; i < 2; i++) {
          const tx = Math.max(30, Math.min(W - 30, m.tx + (Math.random() - 0.5) * 260));
          survivors.push({ x: m.x, y: m.y, sx: m.x, sy: m.y, tx, ty: GROUND, speed: m.speed * 1.05, mirv: false });
        }
      }
      const hitBoom = s.booms.some((b) => Math.hypot(b.x - m.x, b.y - m.y) < b.r);
      if (hitBoom) {
        addScore(25);
        s.booms.push({ x: m.x, y: m.y, r: 4, max: 40, phase: 0 });
        beep(320, 0.09, 'square', 0.035);
        continue;
      }
      if (m.y >= GROUND - 2) {
        s.booms.push({ x: m.x, y: GROUND - 8, r: 6, max: 52, phase: 0 });
        beep(90, 0.3, 'sawtooth', 0.07);
        for (const c of s.cities) if (c.alive && Math.abs(c.x - m.x) < 42) { c.alive = false; s.msg = '💥 A city was destroyed!'; }
        for (const b of s.bases) if (b.alive && Math.abs(b.x - m.x) < 40) { b.alive = false; b.ammo = 0; s.msg = '💥 A missile base was destroyed!'; }
        continue;
      }
      survivors.push(m);
    }
    s.missiles = survivors;

    if (s.bomber && s.booms.some((b) => Math.hypot(b.x - s.bomber!.x, b.y - 58) < b.r + 14)) {
      addScore(100);
      s.booms.push({ x: s.bomber.x, y: 58, r: 6, max: 52, phase: 0 });
      s.bomber = null;
      s.msg = '✈️ Bomber destroyed +100!';
      sfx.score();
    }

    const citiesLeft = s.cities.filter((c) => c.alive).length;
    if (citiesLeft === 0) {
      submit(s.score); sfx.over(); setPhase('over');
      s.msg = `All cities lost on wave ${s.wave}. Final score ${s.score}.`;
    } else if (s.wavePause <= 0 && s.toSpawn === 0 && s.missiles.length === 0 && !s.bomber) {
      const cityBonus = citiesLeft * 100;
      const ammoBonus = s.bases.reduce((a, b) => a + (b.alive ? b.ammo : 0), 0) * 5;
      addScore(cityBonus + ammoBonus);
      s.wavePause = 2.6;
      s.msg = `Wave ${s.wave} cleared! Cities +${cityBonus}, spare missiles +${ammoBonus}.`;
      sfx.win();
    }

    setHud({ score: s.score, wave: s.wave, cities: citiesLeft, mult: s.mult, msg: s.msg });
    draw();
  });

  const draw = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b0620'); sky.addColorStop(0.7, '#1d1145'); sky.addColorStop(1, '#3b1d5e');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const st of STARS) { ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#f5f3ce'; ctx.beginPath(); ctx.arc(W - 70, 52, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d1145'; ctx.beginPath(); ctx.arc(W - 82, 46, 19, 0, Math.PI * 2); ctx.fill();
    // Ground
    ctx.fillStyle = '#8a6d1f'; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#c9a227'; ctx.fillRect(0, GROUND, W, 5);
    // Cities
    for (const c of s.cities) {
      if (!c.alive) {
        ctx.fillStyle = '#44403c';
        ctx.beginPath(); ctx.moveTo(c.x - 24, GROUND); ctx.lineTo(c.x - 8, GROUND - 10); ctx.lineTo(c.x + 4, GROUND - 4); ctx.lineTo(c.x + 22, GROUND); ctx.fill();
        continue;
      }
      const heights = [16, 26, 20, 30, 18];
      heights.forEach((h, i) => {
        ctx.fillStyle = ['#38bdf8', '#818cf8', '#e879f9', '#fbbf24', '#34d399'][i];
        ctx.fillRect(c.x - 24 + i * 10, GROUND - h, 8, h);
        ctx.fillStyle = 'rgba(255,255,200,0.9)';
        for (let wy = GROUND - h + 4; wy < GROUND - 4; wy += 7) ctx.fillRect(c.x - 22 + i * 10, wy, 3, 3);
      });
    }
    // Bases
    for (const b of s.bases) {
      ctx.fillStyle = b.alive ? '#a16207' : '#44403c';
      ctx.beginPath(); ctx.moveTo(b.x - 30, GROUND); ctx.lineTo(b.x, GROUND - 26); ctx.lineTo(b.x + 30, GROUND); ctx.fill();
      if (b.alive) {
        ctx.fillStyle = '#f8fafc';
        for (let i = 0; i < b.ammo; i++) {
          const row = i < 4 ? 0 : i < 7 ? 1 : i < 9 ? 2 : 3;
          const col = i - [0, 4, 7, 9][row];
          ctx.fillRect(b.x - 12 + col * 8 - row * 2, GROUND - 10 - row * 7, 3, 6);
        }
      }
    }
    // Enemy trails + warheads
    for (const m of s.missiles) {
      ctx.strokeStyle = m.mirv ? 'rgba(251,191,36,0.85)' : 'rgba(248,113,113,0.8)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(m.sx, m.sy); ctx.lineTo(m.x, m.y); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(m.x, m.y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    // Interceptor trails
    for (const sh of s.shots) {
      ctx.strokeStyle = 'rgba(125,211,252,0.9)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(sh.x, sh.y + 26); ctx.lineTo(sh.x, sh.y); ctx.stroke();
      ctx.fillStyle = '#e0f2fe'; ctx.beginPath(); ctx.arc(sh.x, sh.y, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(125,211,252,0.6)';
      ctx.beginPath(); ctx.moveTo(sh.tx - 6, sh.ty); ctx.lineTo(sh.tx + 6, sh.ty); ctx.moveTo(sh.tx, sh.ty - 6); ctx.lineTo(sh.tx, sh.ty + 6); ctx.stroke();
    }
    // Bomber
    if (s.bomber) {
      ctx.save(); ctx.translate(s.bomber.x, 58); ctx.scale(s.bomber.dir, 1);
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.ellipse(0, 0, 26, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-18, -13); ctx.lineTo(-8, 0); ctx.lineTo(-18, 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(20, -2, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // Explosions
    for (const b of s.booms) {
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, 'rgba(255,255,220,0.95)');
      g.addColorStop(0.45, 'rgba(251,191,36,0.8)');
      g.addColorStop(1, 'rgba(239,68,68,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    }
    // Crosshair
    if (phaseRef.current === 'playing') {
      ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.6;
      const { x, y } = s.cross;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 16, y); ctx.lineTo(x - 5, y); ctx.moveTo(x + 5, y); ctx.lineTo(x + 16, y);
      ctx.moveTo(x, y - 16); ctx.lineTo(x, y - 5); ctx.moveTo(x, y + 5); ctx.lineTo(x, y + 16);
      ctx.stroke();
    }
  };

  useEffect(() => { draw(); });
  useEffect(() => { if (phase === 'paused') draw(); }, [phase]);

  return (
    <div data-testid="missile-command-board" data-score={hud.score} data-wave={hud.wave} data-cities={hud.cities}>
      <Hud items={[['Score', hud.score], ['Best', Math.max(best, hud.score)], ['Wave', hud.wave], ['Cities', hud.cities], ['Bonus', `×${hud.mult}`]]}>
        {phase === 'playing' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} aria-label="Missile Command play area — click or tap to launch an interceptor"
          className="w-full touch-none rounded-2xl shadow-lg"
          onPointerMove={(e) => pointer(e, false)}
          onPointerDown={(e) => pointer(e, true)} />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55">
            <div className="text-center text-white">
              <div className="text-5xl">🚀</div>
              <p className="mt-2 max-w-sm px-4 font-semibold">{phase === 'over' ? hud.msg : 'Defend your 6 cities! Click or tap the sky to launch interceptors — blasts chain through warheads.'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {phase === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
        {phase === 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45">
            <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={16} /> Resume</button>
          </div>
        )}
      </div>
      <p className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">{phase === 'playing' ? hud.msg : ''}</p>
      <p className="text-center text-sm opacity-70">Click/tap to fire from the nearest base (10 missiles each per wave). Keys 1/2/3 fire a chosen base at the crosshair, arrows move it, Space fires. Chain explosions, stop MIRVs and bombers, earn a bonus city every 10,000 points.</p>
    </div>
  );
}
