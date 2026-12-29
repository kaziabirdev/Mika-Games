import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, FastForward } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Tower defense: S-path, 3 tower types, waves, money/lives, sell, 2x speed.
const COLS = 12, ROWS = 8, CELL = 56, W = COLS * CELL, H = ROWS * CELL;
// path waypoints in cell coords (centers)
const PATH: [number, number][] = [[-1, 1], [9, 1], [9, 4], [2, 4], [2, 6], [12, 6]];
const pathCells = new Set<string>();
for (let i = 0; i < PATH.length - 1; i++) {
  let [x, y] = PATH[i]; const [tx, ty] = PATH[i + 1];
  while (x !== tx || y !== ty) { if (x >= 0 && x < COLS) pathCells.add(`${x},${y}`); x += Math.sign(tx - x); y += Math.sign(ty - y); }
  if (tx >= 0 && tx < COLS) pathCells.add(`${tx},${ty}`);
}
const TOWERS = [
  { name: 'Arrow', emoji: '🏹', cost: 50, range: 2.6, dmg: 12, rate: 2.2, color: '#f59e0b' },
  { name: 'Cannon', emoji: '💣', cost: 110, range: 2.2, dmg: 46, rate: 0.65, color: '#ef4444' },
  { name: 'Frost', emoji: '❄️', cost: 80, range: 2.4, dmg: 5, rate: 1.6, color: '#38bdf8' },
];
interface Enemy { x: number; y: number; hp: number; maxHp: number; speed: number; wp: number; slow: number; emoji: string; reward: number }
interface Tower { c: number; r: number; kind: number; cool: number; angle: number }
interface Shot { x: number; y: number; target: Enemy; kind: number }

export default function TowerDefense() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'build' | 'wave' | 'paused' | 'over'>('build');
  const [money, setMoney] = useState(220);
  const [lives, setLives] = useState(20);
  const [wave, setWave] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState(0);
  const [fast, setFast] = useState(false);
  const { best, submit } = useHighScore('tower-defense');
  const st = useRef({ towers: [] as Tower[], enemies: [] as Enemy[], shots: [] as Shot[], money: 220, lives: 20, wave: 0, score: 0, toSpawn: 0, spawnT: 0, hover: null as [number, number] | null });
  const statusRef = useRef(status); statusRef.current = status;
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const fastRef = useRef(fast); fastRef.current = fast;

  const reset = useCallback(() => {
    Object.assign(st.current, { towers: [], enemies: [], shots: [], money: 220, lives: 20, wave: 0, score: 0, toSpawn: 0, spawnT: 0 });
    setMoney(220); setLives(20); setWave(0); setScore(0); setStatus('build');
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      ctx.fillStyle = pathCells.has(`${c},${r}`) ? '#d6b48c' : (c + r) % 2 ? '#4ade80' : '#22c55e';
      if (!pathCells.has(`${c},${r}`)) ctx.fillStyle = (c + r) % 2 ? '#86efac' : '#4ade80';
      ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    for (let c = 0; c <= COLS; c++) { ctx.beginPath(); ctx.moveTo(c * CELL, 0); ctx.lineTo(c * CELL, H); ctx.stroke(); }
    for (let r = 0; r <= ROWS; r++) { ctx.beginPath(); ctx.moveTo(0, r * CELL); ctx.lineTo(W, r * CELL); ctx.stroke(); }
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🏰', W - 28, 6 * CELL + CELL / 2);
    ctx.fillText('🌲', 28, 28); ctx.fillText('🌳', W - 28, 28); ctx.fillText('🌲', 28, H - 28);
    if (s.hover && statusRef.current === 'build') {
      const [c, r] = s.hover;
      const ok = !pathCells.has(`${c},${r}`) && !s.towers.some((t) => t.c === c && t.r === r) && s.money >= TOWERS[selectedRef.current].cost;
      ctx.fillStyle = ok ? 'rgba(255,255,255,0.45)' : 'rgba(239,68,68,0.45)';
      ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(c * CELL + CELL / 2, r * CELL + CELL / 2, TOWERS[selectedRef.current].range * CELL, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const t of s.towers) {
      const x = t.c * CELL + CELL / 2, y = t.r * CELL + CELL / 2;
      ctx.fillStyle = '#78716c'; ctx.beginPath(); ctx.roundRect(x - 21, y - 21, 42, 42, 10); ctx.fill();
      ctx.fillStyle = TOWERS[t.kind].color; ctx.beginPath(); ctx.roundRect(x - 21, y - 21, 42, 14, 7); ctx.fill();
      ctx.font = '26px serif'; ctx.fillText(TOWERS[t.kind].emoji, x, y + 4);
    }
    for (const e of s.enemies) {
      ctx.font = '32px serif'; ctx.fillText(e.emoji, e.x, e.y);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(e.x - 17, e.y - 26, 34, 6);
      ctx.fillStyle = e.slow > 0 ? '#38bdf8' : '#22c55e'; ctx.fillRect(e.x - 17, e.y - 26, 34 * Math.max(0, e.hp / e.maxHp), 6);
    }
    for (const sh of s.shots) {
      ctx.fillStyle = TOWERS[sh.kind].color;
      ctx.beginPath(); ctx.arc(sh.x, sh.y, sh.kind === 1 ? 6 : 4, 0, 7); ctx.fill();
    }
  }, []);

  useEffect(() => { draw(); }, [draw, selected, status]);

  const startWave = () => {
    const s = st.current;
    s.wave++; setWave(s.wave);
    s.toSpawn = 6 + s.wave * 3; s.spawnT = 0;
    setStatus('wave'); sfx.click();
  };

  useEffect(() => {
    if (status !== 'wave') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      let dt = Math.min(0.05, (t - last) / 1000); last = t;
      if (fastRef.current) dt *= 2;
      const s = st.current;
      s.spawnT -= dt;
      if (s.toSpawn > 0 && s.spawnT <= 0) {
        s.spawnT = Math.max(0.35, 0.95 - s.wave * 0.05); s.toSpawn--;
        const boss = s.wave % 5 === 0 && s.toSpawn === 0;
        const hp = Math.round((26 + s.wave * 16) * (boss ? 14 : 1) * (0.85 + Math.random() * 0.3));
        s.enemies.push({
          x: -24, y: 1 * CELL + CELL / 2, hp, maxHp: hp,
          speed: (42 + s.wave * 3.5 + Math.random() * 14) * (boss ? 0.55 : 1),
          wp: 1, slow: 0, emoji: boss ? '🐲' : ['👾', '👽', '🦠', '🤖'][Math.floor(Math.random() * 4)],
          reward: boss ? 150 : 9 + s.wave,
        });
      }
      for (const e of s.enemies) {
        e.slow = Math.max(0, e.slow - dt);
        const [tx, ty] = PATH[e.wp];
        const gx = tx * CELL + CELL / 2, gy = ty * CELL + CELL / 2;
        const d = Math.hypot(gx - e.x, gy - e.y);
        const step = e.speed * (e.slow > 0 ? 0.45 : 1) * dt;
        if (d <= step) { e.x = gx; e.y = gy; e.wp++; } else { e.x += ((gx - e.x) / d) * step; e.y += ((gy - e.y) / d) * step; }
      }
      const leaked = s.enemies.filter((e) => e.wp >= PATH.length);
      if (leaked.length) {
        s.enemies = s.enemies.filter((e) => e.wp < PATH.length);
        s.lives -= leaked.length; setLives(Math.max(0, s.lives)); sfx.over();
        if (s.lives <= 0) { setStatus('over'); submit(s.score); draw(); return; }
      }
      for (const t of s.towers) {
        t.cool -= dt;
        const x = t.c * CELL + CELL / 2, y = t.r * CELL + CELL / 2;
        const target = s.enemies
          .filter((e) => Math.hypot(e.x - x, e.y - y) <= TOWERS[t.kind].range * CELL)
          .sort((a, b) => b.wp - a.wp)[0];
        if (target && t.cool <= 0) { t.cool = 1 / TOWERS[t.kind].rate; s.shots.push({ x, y: y - 12, target, kind: t.kind }); }
      }
      s.shots = s.shots.filter((sh) => {
        const e = sh.target;
        if (!s.enemies.includes(e)) return false;
        const d = Math.hypot(e.x - sh.x, e.y - sh.y);
        const step = 430 * dt;
        if (d <= step + 6) {
          const splash = sh.kind === 1 ? s.enemies.filter((en) => Math.hypot(en.x - e.x, en.y - e.y) < 52) : [e];
          for (const en of splash) {
            en.hp -= TOWERS[sh.kind].dmg;
            if (sh.kind === 2) en.slow = 1.6;
          }
          sfx.hit();
          return false;
        }
        sh.x += ((e.x - sh.x) / d) * step; sh.y += ((e.y - sh.y) / d) * step;
        return true;
      });
      const dead = s.enemies.filter((e) => e.hp <= 0);
      if (dead.length) {
        s.enemies = s.enemies.filter((e) => e.hp > 0);
        const gain = dead.reduce((a, e) => a + e.reward, 0);
        s.money += gain; setMoney(s.money);
        s.score += dead.length * 25 + gain; setScore(s.score);
      }
      if (s.toSpawn === 0 && !s.enemies.length) {
        s.money += 30 + s.wave * 5; setMoney(s.money);
        s.score += 100; setScore(s.score);
        setStatus('build'); sfx.win();
      }
      draw();
      if (statusRef.current === 'wave') raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, submit]);

  const cellFromEvent = (e: React.PointerEvent): [number, number] => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return [Math.floor(((e.clientX - rect.left) / rect.width) * COLS), Math.floor(((e.clientY - rect.top) / rect.height) * ROWS)];
  };
  const click = (e: React.PointerEvent) => {
    if (status === 'over') return;
    const [c, r] = cellFromEvent(e);
    const s = st.current;
    const existing = s.towers.find((t) => t.c === c && t.r === r);
    if (existing) { // sell for 70%
      s.towers = s.towers.filter((t) => t !== existing);
      s.money += Math.floor(TOWERS[existing.kind].cost * 0.7); setMoney(s.money); sfx.eat(); draw(); return;
    }
    const def = TOWERS[selected];
    if (pathCells.has(`${c},${r}`) || s.money < def.cost) { sfx.hit(); return; }
    s.towers.push({ c, r, kind: selected, cool: 0, angle: 0 });
    s.money -= def.cost; setMoney(s.money); sfx.score(); draw();
  };

  return (
    <div>
      <Hud items={[['Money', `🪙 ${money}`], ['Lives', lives], ['Wave', wave], ['Score', score], ['Best', Math.max(best, score)]]}>
        {status === 'build' && <button type="button" className="btn-primary" onClick={startWave}><Play size={16} /> Start wave {wave + 1}</button>}
        {status === 'wave' && <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>}
        {status === 'paused' && <button type="button" className="btn-primary" onClick={() => setStatus('wave')}><Play size={16} /> Resume</button>}
        <button type="button" className={fast ? 'btn-primary' : 'btn-secondary'} aria-pressed={fast} onClick={() => setFast((f) => !f)}><FastForward size={16} /> 2×</button>
        <button type="button" className="btn-secondary" onClick={() => { reset(); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Choose tower">
        {TOWERS.map((t, i) => (
          <button key={t.name} type="button" aria-pressed={selected === i} onClick={() => setSelected(i)}
            className={`rounded-2xl border px-4 py-2 text-left text-sm font-bold transition ${selected === i ? 'border-violet-500 bg-violet-100 dark:bg-violet-900/50' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'} ${money < t.cost ? 'opacity-45' : ''}`}>
            {t.emoji} {t.name} · 🪙{t.cost}
            <span className="block text-xs font-medium opacity-65">{i === 0 ? 'Fast shots' : i === 1 ? 'Splash damage' : 'Slows enemies'} · range {t.range}</span>
          </button>
        ))}
        <span className="self-center text-xs opacity-60">Click a grass cell to build · click a tower to sell (70%)</span>
      </div>
      <div className="relative mx-auto w-full max-w-[672px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="td-board" role="img" aria-label="Tower defense board"
          className="game-canvas w-full cursor-pointer rounded-2xl shadow-lg"
          onPointerMove={(e) => { st.current.hover = cellFromEvent(e); if (statusRef.current === 'build') draw(); }}
          onPointerLeave={() => { st.current.hover = null; draw(); }}
          onPointerDown={click} />
        {status === 'over' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-center text-white">
            <div>
              <p className="text-2xl font-black">The castle has fallen — wave {wave}, {score} points</p>
              <button type="button" className="btn-primary mt-4" onClick={() => { reset(); draw(); }}><Play size={16} /> Play again</button>
            </div>
          </div>
        )}
        {status === 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-white">
            <p className="text-2xl font-black">Paused</p>
          </div>
        )}
      </div>
    </div>
  );
}
