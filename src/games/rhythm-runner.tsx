import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 720, H = 400, GROUND = 64, TILE = 40;
interface Obstacle { x: number; kind: 'spike' | 'block' | 'double' | 'pad'; h: number; }
interface Level { name: string; speed: number; length: number; hue: string; pattern: string; }
// pattern chars: . empty, ^ spike, # block(1), B block(2 high), W double spike, o jump pad
const LEVELS: Level[] = [
  { name: 'Neon Dawn', speed: 330, length: 2600, hue: '#ec4899', pattern: '......^....^...#....^..^.....o......^...#..^....^^....#....^....o.....^...#....^..' },
  { name: 'Pulse City', speed: 390, length: 3400, hue: '#8b5cf6', pattern: '....^..#..^....W....^.#...o....^^...#....^..B....^...W....#..^....o...^^...#....^..W...^...' },
  { name: 'Final Beat', speed: 450, length: 4200, hue: '#06b6d4', pattern: '...^.#..W...^^..#..o..^..B...W....^..#..^^...o...W..#...^..B....^^..W...#..^..o...^^..#..W...' },
];
function obstaclesFor(level: Level): Obstacle[] {
  const out: Obstacle[] = [];
  [...level.pattern].forEach((ch, i) => {
    const x = 620 + i * TILE * 2.1;
    if (ch === '^') out.push({ x, kind: 'spike', h: 1 });
    else if (ch === 'W') out.push({ x, kind: 'double', h: 1 });
    else if (ch === '#') out.push({ x, kind: 'block', h: 1 });
    else if (ch === 'B') out.push({ x, kind: 'block', h: 2 });
    else if (ch === 'o') out.push({ x, kind: 'pad', h: 0 });
  });
  return out;
}

export default function RhythmRunner() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [levelIdx, setLevelIdx] = useState(0);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'dead' | 'won'>('ready');
  const [progress, setProgress] = useState(0);
  const [attempts, setAttempts] = useState(1);
  const { best, submit } = useHighScore('rhythm-runner');
  const st = useRef({ x: 90, y: 0, vy: 0, rot: 0, grounded: true, t: 0, deadAt: 0, particles: [] as { x: number; y: number; vx: number; vy: number; life: number }[] });
  const statusRef = useRef(status); statusRef.current = status;
  const level = LEVELS[levelIdx];
  const obstacles = useRef<Obstacle[]>(obstaclesFor(LEVELS[0]));
  const groundY = H - GROUND;

  const reset = useCallback((idx: number) => {
    obstacles.current = obstaclesFor(LEVELS[idx]);
    st.current = { x: 90, y: groundY - 34, vy: 0, rot: 0, grounded: true, t: 0, deadAt: 0, particles: [] };
    setProgress(0);
  }, [groundY]);
  useEffect(() => { reset(0); }, [reset]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const camX = Math.max(0, s.x - 190);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0f172a'); bg.addColorStop(0.7, '#1e1b4b'); bg.addColorStop(1, '#312e81');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // beat grid + skyline
    const beat = 1 + Math.sin(s.t * 7) * 0.03;
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    for (let gx = -(camX % TILE); gx < W; gx += TILE) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, groundY); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    for (let i = 0; i < 14; i++) {
      const bx = ((i * 173 - camX * 0.4) % (W + 160) + W + 160) % (W + 160) - 80;
      const bh = 60 + ((i * 67) % 130);
      ctx.fillRect(bx, groundY - bh, 64, bh);
    }
    ctx.fillStyle = level.hue; ctx.globalAlpha = 0.16 * beat;
    ctx.beginPath(); ctx.arc(W - 120, 84, 52 * beat, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    // ground
    ctx.fillStyle = '#111827'; ctx.fillRect(0, groundY, W, GROUND);
    ctx.fillStyle = level.hue; ctx.fillRect(0, groundY, W, 4);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    for (let gx = -(camX % TILE); gx < W; gx += TILE) ctx.fillRect(gx, groundY + 16, 22, 4);
    // finish gate
    const finishX = level.length - camX;
    if (finishX < W + 60) {
      ctx.fillStyle = '#22c55e'; ctx.fillRect(finishX, groundY - 150, 8, 150);
      ctx.font = '34px serif'; ctx.fillText('🏁', finishX + 4, groundY - 152);
    }
    for (const o of obstacles.current) {
      const x = o.x - camX;
      if (x < -90 || x > W + 90) continue;
      if (o.kind === 'spike' || o.kind === 'double') {
        ctx.fillStyle = '#f8fafc';
        const n = o.kind === 'double' ? 2 : 1;
        for (let k = 0; k < n; k++) {
          ctx.beginPath();
          ctx.moveTo(x + k * 30, groundY); ctx.lineTo(x + k * 30 + 15, groundY - 34); ctx.lineTo(x + k * 30 + 30, groundY);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = level.hue; ctx.stroke();
        }
      } else if (o.kind === 'block') {
        for (let k = 0; k < o.h; k++) {
          ctx.fillStyle = '#1f2937';
          ctx.fillRect(x, groundY - (k + 1) * TILE, TILE, TILE);
          ctx.strokeStyle = level.hue; ctx.lineWidth = 2.5;
          ctx.strokeRect(x + 2, groundY - (k + 1) * TILE + 2, TILE - 4, TILE - 4);
        }
      } else {
        ctx.fillStyle = '#facc15';
        ctx.beginPath(); ctx.ellipse(x + 18, groundY - 5, 20, 8, 0, 0, 7); ctx.fill();
        ctx.font = '16px serif'; ctx.textAlign = 'center'; ctx.fillText('⬆', x + 18, groundY - 14);
      }
    }
    for (const p of s.particles) {
      ctx.fillStyle = level.hue; ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillRect(p.x - camX, p.y, 6, 6);
    }
    ctx.globalAlpha = 1;
    if (statusRef.current !== 'dead') {
      ctx.save(); ctx.translate(s.x - camX + 17, s.y + 17); ctx.rotate(s.rot);
      ctx.fillStyle = '#facc15';
      ctx.beginPath(); ctx.roundRect(-17, -17, 34, 34, 7); ctx.fill();
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.fillRect(-9, -8, 6, 8); ctx.fillRect(4, -8, 6, 8);
      ctx.fillRect(-7, 5, 15, 4);
      ctx.restore();
    }
    // progress bar
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.roundRect(90, 18, W - 180, 12, 6); ctx.fill();
    ctx.fillStyle = level.hue; ctx.beginPath(); ctx.roundRect(90, 18, (W - 180) * Math.min(1, s.x / level.length), 12, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 14px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`${Math.min(100, Math.floor((s.x / level.length) * 100))}%`, W / 2, 48);
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(2,6,23,.55)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '900 38px system-ui';
      ctx.fillText(level.name, W / 2, H / 2 - 26);
      ctx.font = '600 18px system-ui';
      ctx.fillText('Tap / Space to jump. One hit and you restart!', W / 2, H / 2 + 14);
    }
    if (statusRef.current === 'won') {
      ctx.fillStyle = 'rgba(2,6,23,.5)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '900 40px system-ui';
      ctx.fillText('Level complete! 🎉', W / 2, H / 2);
    }
  }, [level, groundY]);

  useEffect(() => { draw(); }, [draw, status, levelIdx]);

  const die = useCallback(() => {
    const s = st.current;
    for (let i = 0; i < 26; i++) s.particles.push({ x: s.x + 17, y: s.y + 17, vx: (Math.random() - 0.3) * 420, vy: -Math.random() * 420, life: 1 });
    setStatus('dead'); sfx.hit();
    submit(Math.floor((s.x / LEVELS[levelIdx].length) * 100) + levelIdx * 100);
    setTimeout(() => {
      setAttempts((a) => a + 1);
      reset(levelIdx);
      setStatus('playing');
    }, 850);
  }, [levelIdx, reset, submit]);

  useRaf(status === 'playing' || status === 'dead', (dt) => {
    const s = st.current;
    s.t += dt;
    for (const p of s.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 1200 * dt; p.life -= dt * 1.4; }
    s.particles = s.particles.filter((p) => p.life > 0);
    if (status === 'playing') {
      s.x += level.speed * dt;
      s.vy += 2400 * dt;
      s.y += s.vy * dt;
      if (!s.grounded) s.rot += dt * 5.2;
      const floor = groundY - 34;
      let landed = false;
      // land on blocks / hit obstacles
      for (const o of obstacles.current) {
        if (o.kind === 'block') {
          const top = groundY - o.h * TILE - 34;
          if (s.x + 30 > o.x && s.x + 4 < o.x + TILE && s.vy >= 0 && s.y >= top - 16 && s.y <= top + 18) {
            s.y = top; s.vy = 0; landed = true;
          } else if (s.x + 30 > o.x && s.x + 4 < o.x + TILE && s.y + 30 > groundY - o.h * TILE) {
            die(); draw(); return;
          }
        } else if (o.kind === 'spike' || o.kind === 'double') {
          const wdt = o.kind === 'double' ? 56 : 26;
          if (s.x + 26 > o.x + 4 && s.x + 8 < o.x + wdt && s.y + 34 > groundY - 24) { die(); draw(); return; }
        } else if (o.kind === 'pad') {
          if (s.x + 30 > o.x && s.x < o.x + 38 && s.y + 34 >= groundY - 14 && s.vy > -100) {
            s.vy = -1180; s.grounded = false; beep(920, 0.1, 'sine', 0.05);
          }
        }
      }
      if (s.y >= floor) { s.y = floor; s.vy = 0; landed = true; }
      if (landed && !s.grounded) s.rot = Math.round(s.rot / (Math.PI / 2)) * (Math.PI / 2);
      s.grounded = landed;
      setProgress(Math.min(100, Math.floor((s.x / level.length) * 100)));
      if (s.x >= level.length) {
        setStatus('won'); sfx.win();
        submit(100 + levelIdx * 100);
      }
    }
    draw();
  });

  const jump = useCallback(() => {
    if (status === 'ready' || status === 'won') { reset(levelIdx); setStatus('playing'); return; }
    if (status !== 'playing') return;
    const s = st.current;
    if (s.grounded) { s.vy = -880; s.grounded = false; beep(620, 0.06, 'square', 0.03); }
  }, [status, levelIdx, reset]);

  useKeys((e) => {
    if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); jump(); }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [jump]);

  const pickLevel = (idx: number) => { setLevelIdx(idx); setAttempts(1); reset(idx); setStatus('ready'); };

  return (
    <div>
      <Hud items={[['Level', `${levelIdx + 1} · ${level.name}`], ['Progress', `${progress}%`], ['Attempts', attempts], ['Best', best]]}>
        {[0, 1, 2].map((i) => (
          <button key={i} type="button" onClick={() => pickLevel(i)} aria-pressed={levelIdx === i}
            className={`rounded-full px-3.5 py-2 text-sm font-bold ${levelIdx === i ? 'bg-violet-600 text-white' : 'border border-neutral-300 dark:border-neutral-700'}`}>
            Lv {i + 1}
          </button>
        ))}
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : jump}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'won' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => { setAttempts((a) => a + 1); reset(levelIdx); setStatus('playing'); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="rhythm-board"
          className="game-canvas h-auto w-full cursor-pointer rounded-2xl shadow-lg"
          onPointerDown={jump} aria-label="Rhythm Runner game board — tap to jump" />
      </div>
      {status === 'won' && levelIdx < 2 && (
        <p className="mt-3 text-center">
          <button type="button" className="btn-primary" onClick={() => pickLevel(levelIdx + 1)}>Next level: {LEVELS[levelIdx + 1].name} ▶</button>
        </p>
      )}
      <p className="mt-3 text-center text-sm opacity-70">Space / tap / click to jump. Land on blocks, bounce on yellow pads, never touch spikes. Death = instant retry!</p>
    </div>
  );
}
