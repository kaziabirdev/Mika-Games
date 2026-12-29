import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Planet Defender — a Defender-style scrolling rescue shooter. Aliens swoop
// down to abduct your colonists; blast them, catch falling humans and set
// them safely back on the ground. Radar shows the whole wrap-around world.
const W = 720, H = 440, WORLD = 2560, GROUND = H - 46;
interface Lander { x: number; y: number; state: 'seek' | 'grab' | 'rise' | 'mutant'; human: number; t: number }
interface Human { x: number; y: number; state: 'ground' | 'carried' | 'falling' | 'aboard' | 'gone'; vy: number }
interface Shot { x: number; y: number; vx: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }
const wrapDist = (a: number, b: number) => { let d = a - b; if (d > WORLD / 2) d -= WORLD; if (d < -WORLD / 2) d += WORLD; return d; };
const wrapX = (x: number) => ((x % WORLD) + WORLD) % WORLD;

export default function PlanetDefender() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    ship: { x: 400, y: 180, vx: 0, vy: 0, dir: 1 },
    landers: [] as Lander[], humans: [] as Human[], shots: [] as Shot[], particles: [] as Particle[],
    keys: new Set<string>(), fireCd: 0, invulnUntil: 0, wave: 1, bombs: 3,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [wave, setWave] = useState(1);
  const [humansLeft, setHumansLeft] = useState(10);
  const [bombs, setBombs] = useState(3);
  const { best, submit } = useHighScore('planet-defender');
  const scoreRef = useRef(0);
  const addScore = useCallback((pts: number) => { scoreRef.current += pts; setScore(scoreRef.current); submit(scoreRef.current); }, [submit]);

  const startWave = useCallback((w: number, keepHumans: boolean) => {
    const s = st.current;
    s.wave = w;
    if (!keepHumans) {
      s.humans = Array.from({ length: 10 }, (_, i) => ({ x: 140 + i * 245 + Math.random() * 60, y: GROUND, state: 'ground' as const, vy: 0 }));
    }
    const count = 4 + w * 2;
    s.landers = Array.from({ length: count }, (_, i) => ({
      x: wrapX(s.ship.x + 500 + i * (WORLD / count) + Math.random() * 200),
      y: 50 + Math.random() * 110, state: 'seek' as const, human: -1, t: Math.random() * 10,
    }));
    s.shots = [];
    setWave(w);
    setHumansLeft(s.humans.filter((h) => h.state !== 'gone').length);
  }, []);

  const explode = (x: number, y: number, color: string) => {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 160;
      st.current.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6, color });
    }
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const cam = s.ship.x - W / 2;
    const sx = (wx: number) => wrapDist(wx, cam + W / 2) + W / 2 - 0; // screen x relative to ship-centred camera
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#070b24'); grad.addColorStop(0.75, '#141b45'); grad.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 70; i++) {
      const wx = (i * 389) % WORLD;
      const x = sx(wx);
      if (x > -4 && x < W + 4) ctx.fillRect(x, (i * 53) % (GROUND - 30), 2, 2);
    }
    // mountains + ground (deterministic skyline from world x)
    ctx.fillStyle = '#312e81';
    ctx.beginPath(); ctx.moveTo(0, GROUND);
    for (let x = 0; x <= W; x += 16) {
      const wx = wrapX(cam + x);
      const h = 14 + 26 * Math.abs(Math.sin(wx * 0.011)) + 10 * Math.sin(wx * 0.05);
      ctx.lineTo(x, GROUND - h);
    }
    ctx.lineTo(W, GROUND); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#166534'; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(0, GROUND, W, 4);
    // humans
    ctx.font = '19px sans-serif'; ctx.textAlign = 'center';
    for (const h of s.humans) {
      if (h.state === 'gone' || h.state === 'aboard') continue;
      const x = sx(h.x);
      if (x < -20 || x > W + 20) continue;
      ctx.fillText(h.state === 'carried' ? '🙀' : '🧍', x, h.y + 2);
    }
    // landers
    for (const l of s.landers) {
      const x = sx(l.x);
      if (x < -30 || x > W + 30) continue;
      ctx.font = '26px sans-serif';
      ctx.fillText(l.state === 'mutant' ? '👾' : '🛸', x, l.y);
      if (l.state === 'grab' || l.state === 'rise') {
        ctx.strokeStyle = 'rgba(250,204,21,.8)'; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(x, l.y + 6); ctx.lineTo(x, l.y + 34); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // shots
    ctx.fillStyle = '#fde047';
    for (const sh of s.shots) {
      const x = sx(sh.x);
      if (x < -30 || x > W + 30) continue;
      ctx.fillRect(sh.vx > 0 ? x : x - 26, sh.y - 2, 26, 4);
    }
    for (const p of s.particles) {
      const x = sx(p.x);
      ctx.globalAlpha = Math.max(0, p.life / 0.6);
      ctx.fillStyle = p.color; ctx.fillRect(x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
    // ship
    const ship = s.ship;
    const blink = performance.now() < s.invulnUntil && Math.floor(performance.now() / 120) % 2 === 0;
    if (!blink) {
      ctx.save();
      ctx.translate(W / 2, ship.y);
      ctx.scale(ship.dir, 1);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-14, -9); ctx.lineTo(-8, 0); ctx.lineTo(-14, 9); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ec4899'; ctx.fillRect(-6, -4, 12, 8);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(6, -3, 4.5, 0, 7); ctx.fill();
      if (Math.abs(ship.vx) > 30) { ctx.fillStyle = '#fb923c'; ctx.beginPath(); ctx.moveTo(-14, -4); ctx.lineTo(-26 - Math.random() * 10, 0); ctx.lineTo(-14, 4); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    // radar
    ctx.fillStyle = 'rgba(2,6,23,.85)'; ctx.fillRect(W / 2 - 170, 8, 340, 30);
    ctx.strokeStyle = '#475569'; ctx.strokeRect(W / 2 - 170, 8, 340, 30);
    const rx = (wx: number) => W / 2 - 170 + (wrapX(wx) / WORLD) * 340;
    ctx.fillStyle = '#4ade80';
    for (const h of s.humans) if (h.state !== 'gone') ctx.fillRect(rx(h.x) - 1, 30, 3, 3);
    ctx.fillStyle = '#f472b6';
    for (const l of s.landers) ctx.fillRect(rx(l.x) - 2, 14 + (l.y / H) * 16, 4, 4);
    ctx.fillStyle = '#fff'; ctx.fillRect(rx(ship.x) - 2, 20, 5, 5);
  }, []);

  const restart = useCallback(() => {
    const s = st.current;
    s.ship = { x: 400, y: 180, vx: 0, vy: 0, dir: 1 };
    s.bombs = 3; setBombs(3); s.particles = []; s.invulnUntil = 0;
    scoreRef.current = 0; setScore(0); setLives(3); setStatus('ready');
    startWave(1, false);
    draw();
  }, [draw, startWave]);

  useEffect(() => { startWave(1, false); draw(); }, [startWave, draw]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current; const ship = s.ship;
      const ACC = 900;
      if (s.keys.has('left')) { ship.vx -= ACC * dt; ship.dir = -1; }
      if (s.keys.has('right')) { ship.vx += ACC * dt; ship.dir = 1; }
      if (s.keys.has('up')) ship.vy -= 700 * dt;
      if (s.keys.has('down')) ship.vy += 700 * dt;
      ship.vx *= Math.pow(0.35, dt); ship.vy *= Math.pow(0.12, dt);
      ship.vx = Math.max(-520, Math.min(520, ship.vx));
      ship.x = wrapX(ship.x + ship.vx * dt);
      ship.y = Math.max(48, Math.min(GROUND - 14, ship.y + ship.vy * dt));
      s.fireCd -= dt;
      if (s.keys.has('fire') && s.fireCd <= 0) {
        s.fireCd = 0.16;
        s.shots.push({ x: wrapX(ship.x + ship.dir * 24), y: ship.y, vx: ship.dir * 780 });
        sfx.click();
      }
      for (const sh of s.shots) sh.x = wrapX(sh.x + sh.vx * dt);
      s.shots = s.shots.filter((sh) => Math.abs(wrapDist(sh.x, ship.x)) < W * 0.75);
      for (const p of s.particles) { p.x = wrapX(p.x + p.vx * dt); p.y += p.vy * dt; p.life -= dt; }
      s.particles = s.particles.filter((p) => p.life > 0);

      // lander AI
      const speedBase = 46 + s.wave * 7;
      for (const l of s.landers) {
        l.t += dt;
        if (l.state === 'seek') {
          // find nearest ground human
          let target: Human | null = null; let bestD = Infinity;
          s.humans.forEach((h) => {
            if (h.state !== 'ground') return;
            const d = Math.abs(wrapDist(h.x, l.x));
            if (d < bestD) { bestD = d; target = h; }
          });
          if (target) {
            const dx = wrapDist((target as Human).x, l.x);
            l.x = wrapX(l.x + Math.sign(dx) * Math.min(Math.abs(dx), speedBase * dt));
            const wantY = Math.abs(dx) < 14 ? GROUND - 30 : 90 + 40 * Math.sin(l.t * 1.7);
            l.y += Math.sign(wantY - l.y) * Math.min(Math.abs(wantY - l.y), 62 * dt);
            if (Math.abs(dx) < 12 && l.y > GROUND - 42) {
              const idx = s.humans.indexOf(target as Human);
              (target as Human).state = 'carried'; l.human = idx; l.state = 'rise';
              sfx.hit();
            }
          } else {
            l.y += Math.sin(l.t * 2) * 30 * dt;
          }
        } else if (l.state === 'rise') {
          l.y -= (34 + s.wave * 3) * dt;
          const h = s.humans[l.human];
          if (h) { h.x = l.x; h.y = l.y + 30; }
          if (l.y < 46) {
            if (h) { h.state = 'gone'; setHumansLeft(s.humans.filter((x) => x.state !== 'gone').length); }
            l.state = 'mutant'; l.human = -1;
            sfx.over();
          }
        } else if (l.state === 'mutant') {
          const dx = wrapDist(ship.x, l.x);
          l.x = wrapX(l.x + Math.sign(dx) * Math.min(Math.abs(dx), (120 + s.wave * 10) * dt));
          l.y += Math.sign(ship.y - l.y) * Math.min(Math.abs(ship.y - l.y), 105 * dt);
        }
      }
      // falling / aboard humans
      for (const h of s.humans) {
        if (h.state === 'falling') {
          h.vy = Math.min(190, h.vy + 420 * dt);
          h.y += h.vy * dt;
          if (Math.abs(wrapDist(h.x, ship.x)) < 26 && Math.abs(h.y - ship.y) < 22) {
            h.state = 'aboard'; addScore(250); sfx.score();
          } else if (h.y >= GROUND) {
            h.y = GROUND;
            if (h.vy > 175) { h.state = 'gone'; setHumansLeft(s.humans.filter((x) => x.state !== 'gone').length); sfx.hit(); }
            else { h.state = 'ground'; addScore(100); }
            h.vy = 0;
          }
        } else if (h.state === 'aboard') {
          h.x = ship.x; h.y = ship.y + 16;
          if (ship.y > GROUND - 30) {
            h.state = 'ground'; h.y = GROUND; addScore(500); sfx.win();
          }
        }
      }
      // shots vs landers
      s.shots = s.shots.filter((sh) => {
        const idx = s.landers.findIndex((l) => Math.abs(wrapDist(l.x, sh.x)) < 24 && Math.abs(l.y - sh.y) < 18);
        if (idx < 0) return true;
        const l = s.landers[idx];
        if (l.human >= 0) { const h = s.humans[l.human]; h.state = 'falling'; h.vy = 10; }
        explode(l.x, l.y, '#f472b6');
        s.landers.splice(idx, 1);
        addScore(l.state === 'mutant' ? 200 : 150);
        sfx.eat();
        return false;
      });
      // ship vs lander collision
      if (t > s.invulnUntil) {
        const hit = s.landers.find((l) => Math.abs(wrapDist(l.x, ship.x)) < 28 && Math.abs(l.y - ship.y) < 20);
        if (hit) {
          explode(ship.x, ship.y, '#facc15');
          sfx.over();
          setLives((lv) => {
            if (lv <= 1) { setStatus('over'); return 0; }
            return lv - 1;
          });
          s.invulnUntil = t + 2600;
          ship.y = 160; ship.vx = 0; ship.vy = 0;
          s.humans.forEach((h) => { if (h.state === 'aboard') { h.state = 'falling'; h.vy = 0; } });
        }
      }
      if (s.landers.length === 0) {
        const bonus = s.humans.filter((h) => h.state !== 'gone').length * 100;
        addScore(bonus);
        sfx.win();
        if (s.humans.every((h) => h.state === 'gone')) startWave(s.wave + 1, false);
        else startWave(s.wave + 1, true);
        s.bombs = Math.min(5, s.bombs + 1); setBombs(s.bombs);
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, addScore, startWave]);

  const smartBomb = useCallback(() => {
    const s = st.current;
    if (status !== 'playing' || s.bombs <= 0) return;
    s.bombs -= 1; setBombs(s.bombs);
    const onScreen = s.landers.filter((l) => Math.abs(wrapDist(l.x, s.ship.x)) < W / 2);
    onScreen.forEach((l) => {
      if (l.human >= 0) { const h = s.humans[l.human]; h.state = 'falling'; h.vy = 10; }
      explode(l.x, l.y, '#facc15');
      addScore(150);
    });
    s.landers = s.landers.filter((l) => !onScreen.includes(l));
    sfx.win();
  }, [status, addScore]);

  useEffect(() => {
    const map: Record<string, string> = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ' ': 'fire', z: 'fire' };
    const down = (e: KeyboardEvent) => {
      const k = map[e.key] ?? map[e.key.toLowerCase()];
      if (k) { st.current.keys.add(k); e.preventDefault(); }
      if (e.key.toLowerCase() === 'b') smartBomb();
      if (e.key.toLowerCase() === 'p') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
    };
    const up = (e: KeyboardEvent) => {
      const k = map[e.key] ?? map[e.key.toLowerCase()];
      if (k) st.current.keys.delete(k);
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [smartBomb]);

  const start = () => { if (status === 'over') restart(); setStatus('playing'); sfx.click(); };
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.keys.add(k); },
    onPointerUp: () => st.current.keys.delete(k),
    onPointerLeave: () => st.current.keys.delete(k),
    onPointerCancel: () => st.current.keys.delete(k),
  });

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Lives', `${lives} ${'❤️'.repeat(Math.max(0, lives))}`], ['Wave', wave], ['Humans', humansLeft], ['💣', bombs]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full rounded-2xl shadow-inner" role="img" aria-label="Planet Defender game board"
          data-testid="planet-defender-board" data-score={score} data-wave={wave} data-humans={humansLeft} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div className="px-4">
              <p className="text-2xl font-black">{status === 'over' ? `Planet lost — ${score} points` : status === 'paused' ? 'Paused' : 'Planet Defender'}</p>
              <p className="mt-1 text-sm opacity-85">🛸 Aliens are abducting your colonists! Shoot them, catch falling humans, land them safely.</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-2">
          <button type="button" aria-label="Fly left" className="btn-secondary !px-4 !py-3 text-lg" {...hold('left')}>◀</button>
          <button type="button" aria-label="Fly right" className="btn-secondary !px-4 !py-3 text-lg" {...hold('right')}>▶</button>
          <button type="button" aria-label="Fly up" className="btn-secondary !px-4 !py-3 text-lg" {...hold('up')}>▲</button>
          <button type="button" aria-label="Fly down" className="btn-secondary !px-4 !py-3 text-lg" {...hold('down')}>▼</button>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="Smart bomb" className="btn-secondary !px-4 !py-3 text-lg" onClick={smartBomb}>💣</button>
          <button type="button" aria-label="Fire" className="btn-primary !px-5 !py-3 text-lg" {...hold('fire')}>🔥</button>
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">◀ ▶ thrust (ship flips), ▲ ▼ climb/dive, Space fires, B is a smart bomb that clears the screen. The radar (top) shows pink aliens and green humans across the whole planet. A human carried to the top becomes a mutant 👾 that hunts you!</p>
    </div>
  );
}
