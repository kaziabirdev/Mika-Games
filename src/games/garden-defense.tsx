import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Shovel } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Garden Defense (lane tower-defense): plant defenders on a 5×9 lawn,
// collect falling sun, and stop the zombies before they eat your brains.
// Sunflowers make sun, Peashooters fire peas, Snow Peas slow, Repeaters
// double-fire, Wall-nuts block, Cherry Bombs clear a 3×3 patch. A lawn
// mower saves each lane once. Survive all waves of the level to advance.
const W = 780, H = 500, ROWS = 5, COLS = 9;
const GX = 92, GY = 58, CW = 72, CH = 82;
type PlantKind = 'sunflower' | 'peashooter' | 'snowpea' | 'repeater' | 'wallnut' | 'cherry';
const PLANTS: Record<PlantKind, { name: string; emoji: string; cost: number; hp: number; cool: number; desc: string }> = {
  sunflower: { name: 'Sunflower', emoji: '🌻', cost: 50, hp: 300, cool: 5, desc: 'Makes sun' },
  peashooter: { name: 'Peashooter', emoji: '🌱', cost: 100, hp: 300, cool: 5, desc: 'Shoots peas' },
  snowpea: { name: 'Snow Pea', emoji: '❄️', cost: 175, hp: 300, cool: 6, desc: 'Slows zombies' },
  repeater: { name: 'Repeater', emoji: '🌿', cost: 200, hp: 300, cool: 7, desc: 'Double peas' },
  wallnut: { name: 'Wall-nut', emoji: '🥜', cost: 50, hp: 1600, cool: 12, desc: 'Tough blocker' },
  cherry: { name: 'Cherry Bomb', emoji: '🍒', cost: 150, hp: 9999, cool: 18, desc: '3×3 boom' },
};
interface Plant { row: number; col: number; kind: PlantKind; hp: number; maxHp: number; t: number; born: number }
interface Zombie { row: number; x: number; hp: number; maxHp: number; speed: number; slow: number; kind: string; biteT: number }
interface Pea { row: number; x: number; frozen: boolean }
interface Sun { x: number; y: number; targetY: number; value: number; t: number; fromSky: boolean }
const cellX = (col: number) => GX + col * CW + CW / 2;
const cellY = (row: number) => GY + row * CH + CH / 2;

export default function GardenDefense() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    plants: [] as Plant[], zombies: [] as Zombie[], peas: [] as Pea[], suns: [] as Sun[],
    sun: 150, score: 0, level: 1, wave: 0, toSpawn: 0, spawnT: 0, skyT: 4, time: 0,
    mowers: [true, true, true, true, true], cooldowns: {} as Record<string, number>,
    selected: 'peashooter' as PlantKind | 'shovel', hover: null as { row: number; col: number } | null,
    banner: '', bannerT: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [hud, setHud] = useState({ sun: 150, score: 0, level: 1, wave: 0, zombies: 0 });
  const [selected, setSelected] = useState<PlantKind | 'shovel'>('peashooter');
  const [msg, setMsg] = useState('Pick a seed packet, then tap a lawn square to plant. Click falling ☀️ to collect sun!');
  const { best, submit } = useHighScore('garden-defense');
  const statusRef = useRef(status); statusRef.current = status;
  const wavesInLevel = (level: number) => 3 + level;

  const startLevel = useCallback((level: number, keepScore = true) => {
    const s = st.current;
    s.level = level; s.plants = []; s.zombies = []; s.peas = []; s.suns = [];
    s.sun = 150; s.wave = 0; s.toSpawn = 0; s.spawnT = 6; s.skyT = 3; s.time = 0;
    s.mowers = [true, true, true, true, true]; s.cooldowns = {};
    if (!keepScore) s.score = 0;
    s.banner = `Level ${level} — ${wavesInLevel(level)} waves incoming!`; s.bannerT = 3;
    setMsg(`Level ${level}: plant Sunflowers early, then Peashooters. First zombies soon…`);
  }, []);
  const reset = useCallback(() => { startLevel(1, false); setHud({ sun: 150, score: 0, level: 1, wave: 0, zombies: 0 }); }, [startLevel]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#14532d'; ctx.fillRect(0, 0, W, H);
    // lawn checker
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#22c55e' : '#16a34a';
      ctx.fillRect(GX + c * CW, GY + r * CH, CW, CH);
    }
    ctx.fillStyle = '#78350f'; ctx.fillRect(0, GY, GX - 8, ROWS * CH);
    ctx.fillStyle = '#fef3c7'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('🏠 HOME', 42, GY - 18);
    for (let r = 0; r < ROWS; r++) {
      if (s.mowers[r]) { ctx.font = '30px system-ui'; ctx.fillText('🚜', 44, cellY(r) + 10); }
    }
    if (s.hover && statusRef.current === 'playing') {
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3;
      ctx.strokeRect(GX + s.hover.col * CW + 3, GY + s.hover.row * CH + 3, CW - 6, CH - 6);
    }
    ctx.textBaseline = 'middle';
    for (const p of s.plants) {
      const bob = Math.sin(performance.now() / 320 + p.col + p.row) * 2.5;
      ctx.font = '42px system-ui';
      ctx.fillText(PLANTS[p.kind].emoji, cellX(p.col), cellY(p.row) + bob);
      if (p.hp < p.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(cellX(p.col) - 24, cellY(p.row) + 26, 48, 6);
        ctx.fillStyle = '#4ade80'; ctx.fillRect(cellX(p.col) - 23, cellY(p.row) + 27, 46 * Math.max(0, p.hp) / p.maxHp, 4);
      }
    }
    for (const pea of s.peas) {
      ctx.fillStyle = pea.frozen ? '#7dd3fc' : '#a3e635';
      ctx.beginPath(); ctx.arc(pea.x, cellY(pea.row) - 12, 7, 0, 7); ctx.fill();
    }
    for (const z of s.zombies) {
      ctx.font = '46px system-ui';
      ctx.fillText('🧟', z.x, cellY(z.row) + Math.sin(performance.now() / 240 + z.x / 30) * 2);
      if (z.kind === 'cone') { ctx.font = '24px system-ui'; ctx.fillText('🚧', z.x, cellY(z.row) - 34); }
      if (z.kind === 'bucket') { ctx.font = '24px system-ui'; ctx.fillText('🪣', z.x, cellY(z.row) - 34); }
      if (z.kind === 'flag') { ctx.font = '26px system-ui'; ctx.fillText('🚩', z.x + 20, cellY(z.row) - 30); }
      if (z.slow > 0) { ctx.font = '18px system-ui'; ctx.fillText('❄️', z.x - 20, cellY(z.row) - 26); }
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(z.x - 24, cellY(z.row) + 30, 48, 6);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(z.x - 23, cellY(z.row) + 31, 46 * Math.max(0, z.hp) / z.maxHp, 4);
    }
    for (const sun of s.suns) {
      ctx.font = '34px system-ui';
      ctx.fillText('☀️', sun.x, sun.y);
    }
    if (s.bannerT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, H / 2 - 44, W, 88);
      ctx.fillStyle = '#fde047'; ctx.font = '900 34px system-ui';
      ctx.fillText(s.banner, W / 2, H / 2);
    }
    if (statusRef.current === 'ready' || statusRef.current === 'over' || statusRef.current === 'won') {
      ctx.fillStyle = 'rgba(6,24,12,.78)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '900 42px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? '🌻 GARDEN DEFENSE' : statusRef.current === 'won' ? '🏆 GARDEN SAVED!' : '🧠 THE ZOMBIES ATE YOUR BRAINS!', W / 2, H / 2 - 24);
      ctx.font = '600 19px system-ui';
      ctx.fillText(statusRef.current === 'ready' ? 'Press Play — defend the lawn!' : `Score ${s.score} · Level ${s.level}`, W / 2, H / 2 + 20);
    }
  }, []);

  const spawnZombie = useCallback((flag = false) => {
    const s = st.current;
    const row = Math.floor(Math.random() * ROWS);
    const roll = Math.random();
    const kind = flag ? 'flag' : s.level >= 2 && roll < 0.22 ? 'bucket' : roll < 0.5 ? 'cone' : roll < 0.62 && s.level >= 2 ? 'fast' : 'normal';
    const hp = kind === 'bucket' ? 1300 : kind === 'cone' ? 640 : kind === 'flag' ? 420 : 200;
    s.zombies.push({
      row, x: W + 30, hp: hp + s.level * 25, maxHp: hp + s.level * 25,
      speed: kind === 'fast' ? 26 : kind === 'flag' ? 17 : 12.5, slow: 0, kind, biteT: 0,
    });
  }, []);

  const step = useCallback((dt: number) => {
    const s = st.current;
    s.time += dt; s.bannerT = Math.max(0, s.bannerT - dt);
    for (const k of Object.keys(s.cooldowns)) s.cooldowns[k] = Math.max(0, s.cooldowns[k] - dt);
    // sky sun
    s.skyT -= dt;
    if (s.skyT <= 0) {
      s.suns.push({ x: GX + Math.random() * (COLS * CW - 40), y: 24, targetY: GY + 40 + Math.random() * (ROWS * CH - 80), value: 25, t: 9, fromSky: true });
      s.skyT = 7.5;
    }
    for (const sun of s.suns) {
      if (sun.y < sun.targetY) sun.y += 42 * dt;
      sun.t -= dt;
    }
    s.suns = s.suns.filter((sun) => sun.t > 0);
    // waves
    if (s.toSpawn > 0) {
      s.spawnT -= dt;
      if (s.spawnT <= 0) { spawnZombie(); s.toSpawn--; s.spawnT = Math.max(1.6, 5.5 - s.level * 0.5 - s.wave * 0.4); }
    } else if (s.zombies.length === 0 && statusRef.current === 'playing') {
      if (s.wave >= wavesInLevel(s.level)) {
        s.score += 1000 * s.level; sfx.win();
        if (s.level >= 5) { setStatus('won'); submit(s.score); setMsg('🏆 You defended the garden through all 5 levels!'); }
        else startLevel(s.level + 1);
      } else {
        s.spawnT -= dt;
        if (s.spawnT <= 0) {
          s.wave++;
          const huge = s.wave === wavesInLevel(s.level);
          s.toSpawn = 4 + s.wave * 2 + s.level * 2;
          s.banner = huge ? '🚩 FINAL WAVE!' : `Wave ${s.wave}`; s.bannerT = 2.4;
          if (huge) spawnZombie(true);
          s.spawnT = 1.2;
          setMsg(huge ? '🚩 A huge wave of zombies is approaching!' : `Wave ${s.wave} of ${wavesInLevel(s.level)} — zombies incoming!`);
        }
      }
    }
    // plants act
    for (const p of [...s.plants]) {
      p.t -= dt;
      if (p.kind === 'sunflower' && p.t <= 0) {
        s.suns.push({ x: cellX(p.col) + 18, y: cellY(p.row) - 22, targetY: cellY(p.row) + 14, value: 25, t: 9, fromSky: false });
        p.t = 11;
      }
      if ((p.kind === 'peashooter' || p.kind === 'snowpea' || p.kind === 'repeater') && p.t <= 0) {
        const targetAhead = s.zombies.some((z) => z.row === p.row && z.x > cellX(p.col));
        if (targetAhead) {
          s.peas.push({ row: p.row, x: cellX(p.col) + 24, frozen: p.kind === 'snowpea' });
          if (p.kind === 'repeater') s.peas.push({ row: p.row, x: cellX(p.col) + 2, frozen: false });
          beep(640, 0.04, 'sine', 0.02);
          p.t = 1.45;
        } else p.t = 0.2;
      }
      if (p.kind === 'cherry' && s.time - p.born > 0.85) {
        s.plants.splice(s.plants.indexOf(p), 1);
        let killed = 0;
        for (const z of [...s.zombies]) {
          if (Math.abs(z.row - p.row) <= 1 && Math.abs(z.x - cellX(p.col)) <= CW * 1.5) {
            s.zombies.splice(s.zombies.indexOf(z), 1); killed++; s.score += 100;
          }
        }
        s.banner = '💥 BOOM!'; s.bannerT = 0.8; sfx.hit();
        setMsg(`🍒 Cherry Bomb exploded — ${killed} zombie${killed === 1 ? '' : 's'} toasted!`);
      }
    }
    // peas
    for (const pea of s.peas) pea.x += 330 * dt;
    for (const pea of [...s.peas]) {
      const hit = s.zombies.filter((z) => z.row === pea.row && Math.abs(z.x - pea.x) < 24).sort((a, b) => a.x - b.x)[0];
      if (hit) {
        s.peas.splice(s.peas.indexOf(pea), 1);
        hit.hp -= 20;
        if (pea.frozen) hit.slow = 4;
        if (hit.hp <= 0) { s.zombies.splice(s.zombies.indexOf(hit), 1); s.score += 100; sfx.score(); }
      } else if (pea.x > W + 20) s.peas.splice(s.peas.indexOf(pea), 1);
    }
    // zombies walk / eat
    for (const z of [...s.zombies]) {
      z.slow = Math.max(0, z.slow - dt);
      const plantAhead = s.plants.find((p) => p.row === z.row && Math.abs(cellX(p.col) + 18 - z.x) < 34 && z.x > cellX(p.col));
      if (plantAhead) {
        z.biteT -= dt;
        if (z.biteT <= 0) {
          plantAhead.hp -= 50; z.biteT = 0.5; beep(190, 0.06, 'square', 0.025);
          if (plantAhead.hp <= 0) { s.plants.splice(s.plants.indexOf(plantAhead), 1); setMsg(`🧟 A zombie ate your ${PLANTS[plantAhead.kind].name}!`); }
        }
      } else {
        z.x -= z.speed * (z.slow > 0 ? 0.5 : 1) * dt;
      }
      if (z.x < GX - 18) {
        if (s.mowers[z.row]) {
          s.mowers[z.row] = false;
          const lane = s.zombies.filter((o) => o.row === z.row);
          lane.forEach((o) => { s.zombies.splice(s.zombies.indexOf(o), 1); s.score += 100; });
          s.banner = '🚜 MOWER AWAY!'; s.bannerT = 1.4; sfx.win();
          setMsg('🚜 The lawn mower cleared the lane — but it only works once!');
        } else if (statusRef.current === 'playing') {
          setStatus('over'); submit(s.score); sfx.over();
          setMsg('🧠 The zombies ate your brains! Plant more defenses and try again.');
        }
      }
    }
    setHud({ sun: s.sun, score: s.score, level: s.level, wave: s.wave, zombies: s.zombies.length + s.toSpawn });
    draw();
  }, [draw, spawnZombie, startLevel, submit]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);
  useKeys((e) => {
    const kinds = Object.keys(PLANTS) as PlantKind[];
    const n = Number(e.key);
    if (n >= 1 && n <= kinds.length) { setSelected(kinds[n - 1]); st.current.selected = kinds[n - 1]; }
    if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
  }, []);

  const canvasTap = (e: React.PointerEvent) => {
    if (statusRef.current !== 'playing') return;
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    const s = st.current;
    // collect sun first
    const sun = s.suns.find((o) => Math.hypot(o.x - x, o.y - y) < 42);
    if (sun) {
      s.suns.splice(s.suns.indexOf(sun), 1);
      s.sun += sun.value; sfx.score();
      setHud((h) => ({ ...h, sun: s.sun }));
      return;
    }
    const col = Math.floor((x - GX) / CW), row = Math.floor((y - GY) / CH);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return;
    s.hover = { row, col };
    const existing = s.plants.find((p) => p.row === row && p.col === col);
    if (s.selected === 'shovel') {
      if (existing) { s.plants.splice(s.plants.indexOf(existing), 1); setMsg('🪏 Plant removed.'); sfx.click(); }
      draw(); return;
    }
    const kind = s.selected;
    if (existing) { setMsg('That square is occupied — shovel it first.'); return; }
    if ((s.cooldowns[kind] || 0) > 0) { setMsg(`${PLANTS[kind].name} seed is recharging…`); return; }
    if (s.sun < PLANTS[kind].cost) { setMsg(`Not enough sun ☀️ — ${PLANTS[kind].name} costs ${PLANTS[kind].cost}.`); sfx.hit(); return; }
    s.sun -= PLANTS[kind].cost;
    s.cooldowns[kind] = PLANTS[kind].cool;
    s.plants.push({ row, col, kind, hp: PLANTS[kind].hp, maxHp: PLANTS[kind].hp, t: kind === 'sunflower' ? 4 : 0.4, born: s.time });
    sfx.click();
    setMsg(`${PLANTS[kind].emoji} ${PLANTS[kind].name} planted!`);
    setHud((h) => ({ ...h, sun: s.sun }));
    draw();
  };
  const canvasMove = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    const col = Math.floor((x - GX) / CW), row = Math.floor((y - GY) / CH);
    st.current.hover = col >= 0 && col < COLS && row >= 0 && row < ROWS ? { row, col } : null;
    if (statusRef.current !== 'playing') draw();
  };

  return (
    <div data-testid="garden-defense-board" data-score={hud.score} data-sun={hud.sun} data-level={hud.level} data-wave={hud.wave} data-zombies={hud.zombies}>
      <Hud items={[['☀️ Sun', hud.sun], ['Score', hud.score], ['Level', `${hud.level}/5`], ['Wave', hud.wave], ['Zombies', hud.zombies], ['Best', best]]}>
        {status !== 'playing'
          ? <button type="button" className="btn-primary" onClick={() => { if (status === 'over' || status === 'won') reset(); setStatus('playing'); }}><Play size={16} /> Play</button>
          : <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Seed packets">
        {(Object.keys(PLANTS) as PlantKind[]).map((kind, i) => (
          <button key={kind} type="button" data-plant={kind} aria-pressed={selected === kind}
            onClick={() => { setSelected(kind); st.current.selected = kind; }}
            className={`min-w-0 rounded-xl border-2 px-2 py-1.5 text-center text-xs font-bold transition ${selected === kind ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/40' : 'border-neutral-200 dark:border-neutral-700'} ${hud.sun < PLANTS[kind].cost ? 'opacity-45' : ''}`}>
            <span className="block text-2xl" aria-hidden>{PLANTS[kind].emoji}</span>
            {PLANTS[kind].name}<br />☀️{PLANTS[kind].cost} · {i + 1}
          </button>
        ))}
        <button type="button" data-plant="shovel" aria-pressed={selected === 'shovel'}
          onClick={() => { setSelected('shovel'); st.current.selected = 'shovel'; }}
          className={`rounded-xl border-2 px-2 py-1.5 text-center text-xs font-bold ${selected === 'shovel' ? 'border-red-500 bg-red-50 dark:bg-red-900/40' : 'border-neutral-200 dark:border-neutral-700'}`}>
          <Shovel className="mx-auto" size={26} />Shovel
        </button>
      </div>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-manipulation rounded-2xl bg-green-900" aria-label="Garden Defense lawn"
        onPointerDown={canvasTap} onPointerMove={canvasMove} />
      <p className="mt-2 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused — press Play to resume.' : msg}</p>
    </div>
  );
}
