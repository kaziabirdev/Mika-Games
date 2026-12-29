import { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

const W = 720, H = 460, LANES = 5, LANE_H = (H - 40) / LANES;
interface Zombie { x: number; lane: number; hp: number; maxHp: number; speed: number; kind: 'normal' | 'fast' | 'tank'; wob: number; flash: number }
interface ShotFx { x: number; y: number; t: number; hit: boolean }

export default function ZombieLane() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [coins, setCoins] = useState(0);
  const [lives, setLives] = useState(5);
  const [weapon, setWeapon] = useState<1 | 2>(1);
  const [shells, setShells] = useState(6);
  const [message, setMessage] = useState('Zombies are coming down the lanes — click them to shoot!');
  const { best, submit } = useHighScore('zombie-lane');
  const st = useRef({
    zombies: [] as Zombie[], fx: [] as ShotFx[], toSpawn: 0, spawnT: 0, t: 0,
    aim: { x: W / 2, y: H / 2 },
  });
  const scoreRef = useRef(0); const waveRef = useRef(1); const coinsRef = useRef(0);
  const livesRef = useRef(5); const shellsRef = useRef(6); const weaponRef = useRef<1 | 2>(1);
  const statusRef = useRef(status); statusRef.current = status;

  const startWave = useCallback((w: number) => {
    st.current.toSpawn = 6 + w * 3;
    st.current.spawnT = 0.4;
    setMessage(`🧟 Wave ${w}! ${st.current.toSpawn} zombies incoming.`);
  }, []);
  const reset = useCallback(() => {
    scoreRef.current = 0; waveRef.current = 1; coinsRef.current = 0; livesRef.current = 5; shellsRef.current = 6; weaponRef.current = 1;
    setScore(0); setWave(1); setCoins(0); setLives(5); setShells(6); setWeapon(1);
    st.current.zombies = []; st.current.fx = [];
    startWave(1);
  }, [startWave]);
  useEffect(() => { reset(); setStatus('ready'); setMessage('Zombies are coming down the lanes — click them to shoot!'); }, [reset]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#111827'); sky.addColorStop(0.12, '#14532d'); sky.addColorStop(1, '#166534');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '26px serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('🌕', W - 26, 22);
    // lanes
    for (let i = 0; i < LANES; i++) {
      const y = 40 + i * LANE_H;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.08)';
      ctx.fillRect(64, y, W - 64, LANE_H);
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.setLineDash([10, 10]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(64, y + LANE_H); ctx.lineTo(W, y + LANE_H); ctx.stroke(); ctx.setLineDash([]);
    }
    // base
    ctx.fillStyle = '#7c2d12'; ctx.fillRect(0, 40, 64, H - 40);
    ctx.fillStyle = '#9a3412';
    for (let y = 48; y < H - 20; y += 34) ctx.fillRect(4, y, 56, 5);
    ctx.font = '30px serif'; ctx.textAlign = 'center';
    ctx.fillText('🏠', 32, 66);
    ctx.fillStyle = '#fff'; ctx.font = '900 13px system-ui';
    ctx.fillText('BASE', 32, 92);
    ctx.font = '17px serif';
    ctx.fillText('❤️'.repeat(Math.max(0, livesRef.current)), 32, H - 26);
    // zombies
    for (const z of s.zombies) {
      const y = 40 + z.lane * LANE_H + LANE_H / 2 + Math.sin(s.t * 5 + z.wob) * 3;
      const size = z.kind === 'tank' ? 58 : z.kind === 'fast' ? 38 : 46;
      if (z.flash > 0) {
        ctx.fillStyle = 'rgba(248,113,113,.55)';
        ctx.beginPath(); ctx.arc(z.x, y, size * 0.62, 0, 7); ctx.fill();
      }
      ctx.font = `${size}px serif`; ctx.textAlign = 'center';
      ctx.fillText(z.kind === 'tank' ? '🧌' : '🧟', z.x, y);
      // hp bar
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(z.x - 22, y - size / 2 - 12, 44, 6);
      ctx.fillStyle = z.hp / z.maxHp > 0.4 ? '#4ade80' : '#f87171';
      ctx.fillRect(z.x - 22, y - size / 2 - 12, 44 * Math.max(0, z.hp / z.maxHp), 6);
    }
    // shot fx
    for (const f of s.fx) {
      ctx.strokeStyle = f.hit ? '#facc15' : 'rgba(255,255,255,.6)'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(58, H - 70); ctx.lineTo(f.x, f.y); ctx.stroke();
      ctx.font = '22px serif'; ctx.fillText(f.hit ? '💥' : '·', f.x, f.y);
    }
    // defender
    ctx.font = '40px serif'; ctx.textAlign = 'center';
    ctx.fillText('🔫', 44, H - 70);
    // crosshair
    if (statusRef.current === 'playing') {
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(s.aim.x, s.aim.y, 15, 0, 7); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.aim.x - 22, s.aim.y); ctx.lineTo(s.aim.x - 6, s.aim.y);
      ctx.moveTo(s.aim.x + 6, s.aim.y); ctx.lineTo(s.aim.x + 22, s.aim.y);
      ctx.moveTo(s.aim.x, s.aim.y - 22); ctx.lineTo(s.aim.x, s.aim.y - 6);
      ctx.moveTo(s.aim.x, s.aim.y + 6); ctx.lineTo(s.aim.x, s.aim.y + 22);
      ctx.stroke();
    }
  }, []);
  useEffect(() => { draw(); }, [draw, status]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current; s.t += dt;
    // spawning
    if (s.toSpawn > 0) {
      s.spawnT -= dt;
      if (s.spawnT <= 0) {
        s.spawnT = Math.max(0.55, 1.7 - waveRef.current * 0.13) * (0.7 + Math.random() * 0.6);
        s.toSpawn--;
        const r = Math.random();
        const kind = waveRef.current >= 3 && r < 0.14 ? 'tank' : r < 0.34 ? 'fast' : 'normal';
        const hp = kind === 'tank' ? 10 + waveRef.current * 2 : kind === 'fast' ? 2 : 3 + Math.floor(waveRef.current / 2);
        s.zombies.push({
          x: W + 30, lane: Math.floor(Math.random() * LANES), hp, maxHp: hp, kind,
          speed: (kind === 'fast' ? 62 : kind === 'tank' ? 24 : 38) + waveRef.current * 3 + Math.random() * 10,
          wob: Math.random() * 9, flash: 0,
        });
      }
    }
    for (const z of s.zombies) { z.x -= z.speed * dt; z.flash = Math.max(0, z.flash - dt * 6); }
    const breached = s.zombies.filter((z) => z.x < 78);
    if (breached.length) {
      s.zombies = s.zombies.filter((z) => z.x >= 78);
      livesRef.current -= breached.length; setLives(livesRef.current);
      sfx.hit();
      if (livesRef.current <= 0) {
        setStatus('over'); submit(scoreRef.current); sfx.over();
        setMessage(`🧟 The base has fallen on wave ${waveRef.current}. Score ${scoreRef.current}.`);
        draw(); return;
      }
      setMessage(`💔 A zombie breached the base! ${livesRef.current} lives left.`);
    }
    for (const f of s.fx) f.t -= dt * 7;
    s.fx = s.fx.filter((f) => f.t > 0);
    if (s.toSpawn === 0 && s.zombies.length === 0 && statusRef.current === 'playing') {
      waveRef.current++; setWave(waveRef.current);
      coinsRef.current += 20; setCoins(coinsRef.current);
      scoreRef.current += 100; setScore(scoreRef.current);
      sfx.win();
      startWave(waveRef.current);
    }
    draw();
  });

  const shoot = (x: number, y: number) => {
    if (status !== 'playing') return;
    const s = st.current;
    const shotgun = weaponRef.current === 2;
    if (shotgun) {
      if (shellsRef.current <= 0) { setMessage('💨 No shells! Buy more or press 1 for pistol.'); beep(160, 0.1, 'square'); return; }
      shellsRef.current--; setShells(shellsRef.current);
      beep(120, 0.18, 'square', 0.07);
    } else beep(700, 0.05, 'square', 0.035);
    const radius = shotgun ? 78 : 34;
    const damage = shotgun ? 3 : 1;
    let hitAny = false;
    for (const z of s.zombies) {
      const zy = 40 + z.lane * LANE_H + LANE_H / 2;
      if (Math.hypot(z.x - x, zy - y) < radius + (z.kind === 'tank' ? 16 : 0)) {
        z.hp -= damage; z.flash = 1; hitAny = true;
        if (!shotgun) break; // pistol hits one
      }
    }
    s.fx.push({ x, y, t: 1, hit: hitAny });
    const dead = s.zombies.filter((z) => z.hp <= 0);
    if (dead.length) {
      s.zombies = s.zombies.filter((z) => z.hp > 0);
      for (const z of dead) {
        const pts = z.kind === 'tank' ? 150 : z.kind === 'fast' ? 60 : 40;
        scoreRef.current += pts; coinsRef.current += z.kind === 'tank' ? 15 : 5;
      }
      setScore(scoreRef.current); setCoins(coinsRef.current);
      sfx.score();
    }
    draw();
  };
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };
  const buyShells = () => {
    if (coinsRef.current < 30) { setMessage('Need 30 coins for 6 shells.'); return; }
    coinsRef.current -= 30; shellsRef.current += 6;
    setCoins(coinsRef.current); setShells(shellsRef.current); sfx.score();
    setMessage('💥 +6 shotgun shells!');
  };
  const buyLife = () => {
    if (coinsRef.current < 60 || livesRef.current >= 5) { setMessage(livesRef.current >= 5 ? 'Base is at full health.' : 'Need 60 coins to repair.'); return; }
    coinsRef.current -= 60; livesRef.current++;
    setCoins(coinsRef.current); setLives(livesRef.current); sfx.win();
    setMessage('❤️ Base repaired +1!');
  };
  const start = () => { reset(); setStatus('playing'); sfx.click(); };
  useKeys((e) => {
    if (e.key === '1') { weaponRef.current = 1; setWeapon(1); }
    if (e.key === '2') { weaponRef.current = 2; setWeapon(2); }
    if (e.code === 'Space') { e.preventDefault(); if (status !== 'playing') start(); }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [status]);

  return (
    <div>
      <Hud items={[['Score', score], ['Wave', wave], ['Coins', coins], ['Lives', '❤️'.repeat(Math.max(0, lives)) || '0'], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="zombie-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="zombie-board"
          className="game-canvas h-auto w-full cursor-crosshair rounded-2xl shadow-lg"
          onPointerMove={(e) => { st.current.aim = pointer(e); }}
          onPointerDown={(e) => { const p = pointer(e); st.current.aim = p; shoot(p.x, p.y); }}
          aria-label="Zombie Lane game — click zombies to shoot them" />
        {(status === 'ready' || status === 'over' || status === 'paused') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'ready' ? '🧟 Zombie Lane' : status === 'paused' ? '⏸ Paused' : '🧟 Base fallen!'}</p>
              <p className="mt-1 font-semibold">{status === 'ready' ? 'Defend the house across 5 lanes!' : status === 'over' ? `Wave ${wave} · Score ${score}` : ''}</p>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-3 flex max-w-[720px] flex-wrap items-center justify-center gap-2">
        <button type="button" className={weapon === 1 ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}
          onClick={() => { weaponRef.current = 1; setWeapon(1); }}>🔫 1 · Pistol ∞</button>
        <button type="button" className={weapon === 2 ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}
          onClick={() => { weaponRef.current = 2; setWeapon(2); }}>💥 2 · Shotgun ({shells})</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={buyShells}>Buy 6 shells · 30🪙</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={buyLife}><Heart size={14} /> Repair · 60🪙</button>
      </div>
      <p className="mt-2 text-center text-sm opacity-70">Click / tap zombies to shoot. Shotgun splashes a whole group. Fast zombies are fragile, tanks soak bullets.</p>
    </div>
  );
}
