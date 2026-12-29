import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Castle Defense — you are the lone archer on the castle wall. Aim with the
// mouse, loose arrows with gravity drop, earn gold and buy upgrades between
// (and during) waves: multi-shot, stronger arrows, repairs and boiling oil.
const W = 720, H = 440, WALL_X = 118, GROUND = H - 54;
interface Enemy { x: number; y: number; hp: number; maxHp: number; speed: number; kind: 'runner' | 'soldier' | 'ogre' | 'sapper'; attackCd: number; t: number }
interface Arrow { x: number; y: number; vx: number; vy: number }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string }
const KIND: Record<Enemy['kind'], { emoji: string; hp: number; speed: number; dmg: number; gold: number; score: number; size: number }> = {
  runner: { emoji: '🏃', hp: 1, speed: 74, dmg: 4, gold: 6, score: 50, size: 26 },
  soldier: { emoji: '🛡️', hp: 4, speed: 38, dmg: 8, gold: 12, score: 100, size: 30 },
  sapper: { emoji: '💣', hp: 2, speed: 58, dmg: 18, gold: 16, score: 150, size: 27 },
  ogre: { emoji: '👹', hp: 16, speed: 21, dmg: 22, gold: 40, score: 400, size: 44 },
};

export default function CastleDefense() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    enemies: [] as Enemy[], arrows: [] as Arrow[], particles: [] as Particle[],
    aim: { x: 520, y: 200 }, reload: 0, wave: 1, toSpawn: 0, spawnT: 0,
    gold: 40, castleHp: 100, damage: 1, multishot: 1, oilCd: 0, betweenT: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [gold, setGold] = useState(40);
  const [castleHp, setCastleHp] = useState(100);
  const [damage, setDamage] = useState(1);
  const [multishot, setMultishot] = useState(1);
  const [banner, setBanner] = useState('');
  const { best, submit } = useHighScore('castle-defense');
  const scoreRef = useRef(0);
  const addScore = useCallback((pts: number) => { scoreRef.current += pts; setScore(scoreRef.current); submit(scoreRef.current); }, [submit]);

  const startWave = useCallback((w: number) => {
    const s = st.current;
    s.wave = w;
    s.toSpawn = 6 + w * 3;
    s.spawnT = 0.5;
    setWave(w);
    setBanner(`⚔️ Wave ${w} — ${s.toSpawn} attackers!`);
    setTimeout(() => setBanner(''), 2400);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7dd3fc'); grad.addColorStop(0.65, '#bae6fd'); grad.addColorStop(1, '#fef3c7');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(W - 80, 58, 26, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(140 + i * 150, 46 + (i % 2) * 26, 42, 14, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#86efac';
    ctx.beginPath(); ctx.moveTo(WALL_X, GROUND);
    for (let x = WALL_X; x <= W; x += 24) ctx.lineTo(x, GROUND - 26 - 30 * Math.abs(Math.sin(x * 0.012)));
    ctx.lineTo(W, GROUND); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4ade80'; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#d6a35c'; ctx.fillRect(WALL_X, GROUND + 16, W - WALL_X, 14); // dirt path
    // castle wall + tower
    ctx.fillStyle = '#94a3b8'; ctx.fillRect(18, 120, WALL_X - 18, GROUND - 120 + 30);
    ctx.fillStyle = '#64748b';
    for (let y = 150; y < GROUND; y += 34) ctx.fillRect(18, y, WALL_X - 18, 3);
    for (let x = 18; x < WALL_X; x += 26) ctx.fillRect(x, 104, 16, 20); // crenellations
    ctx.fillStyle = '#475569'; ctx.fillRect(40, 210, 34, 54); // gate
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.moveTo(60, 104); ctx.lineTo(60, 66); ctx.lineTo(96, 76); ctx.lineTo(60, 88); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#334155'; ctx.fillRect(58, 62, 4, 44);
    // castle HP bar
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(14, 12, 150, 16);
    ctx.fillStyle = s.castleHp > 35 ? '#4ade80' : '#ef4444';
    ctx.fillRect(16, 14, 146 * Math.max(0, s.castleHp) / 100, 12);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`🏰 ${Math.ceil(Math.max(0, s.castleHp))}%`, 20, 24);
    // archer
    const ax = WALL_X - 16, ay = 96;
    ctx.font = '34px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('🏹', ax, ay);
    // aim guide (dotted trajectory)
    const dx = s.aim.x - ax, dy = s.aim.y - (ay - 14);
    const d = Math.hypot(dx, dy) || 1;
    const power = Math.min(760, 340 + d * 0.85);
    let px = ax, py = ay - 14, vx = (dx / d) * power, vy = (dy / d) * power;
    ctx.fillStyle = 'rgba(220,38,38,.75)';
    for (let i = 0; i < 16; i++) {
      const step = 0.055;
      vy += 620 * step; px += vx * step; py += vy * step;
      if (py > GROUND + 24) break;
      ctx.beginPath(); ctx.arc(px, py, 3, 0, 7); ctx.fill();
    }
    // enemies
    for (const e of s.enemies) {
      ctx.font = `${KIND[e.kind].size}px sans-serif`;
      const bob = Math.sin(e.t * 9) * 2;
      ctx.fillText(KIND[e.kind].emoji, e.x, e.y + bob);
      if (e.hp < e.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(e.x - 16, e.y - KIND[e.kind].size - 12, 32, 5);
        ctx.fillStyle = '#4ade80'; ctx.fillRect(e.x - 16, e.y - KIND[e.kind].size - 12, 32 * e.hp / e.maxHp, 5);
      }
    }
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 3;
    for (const a of s.arrows) {
      const ang = Math.atan2(a.vy, a.vx);
      ctx.beginPath();
      ctx.moveTo(a.x - Math.cos(ang) * 16, a.y - Math.sin(ang) * 16);
      ctx.lineTo(a.x, a.y);
      ctx.stroke();
      ctx.fillStyle = '#e5e7eb';
      ctx.beginPath(); ctx.arc(a.x, a.y, 3, 0, 7); ctx.fill();
    }
    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0, p.life / 0.5);
      ctx.fillStyle = p.color; ctx.fillRect(p.x - 2, p.y - 2, 5, 5);
    }
    ctx.globalAlpha = 1;
  }, []);

  const restart = useCallback(() => {
    const s = st.current;
    s.enemies = []; s.arrows = []; s.particles = [];
    s.gold = 40; s.castleHp = 100; s.damage = 1; s.multishot = 1; s.oilCd = 0; s.reload = 0;
    scoreRef.current = 0; setScore(0); setGold(40); setCastleHp(100); setDamage(1); setMultishot(1);
    setStatus('ready'); setBanner('');
    startWave(1);
    draw();
  }, [draw, startWave]);

  useEffect(() => { startWave(1); draw(); }, [startWave, draw]);

  const shoot = useCallback(() => {
    const s = st.current;
    if (status !== 'playing' || s.reload > 0) return;
    s.reload = 0.34;
    const ax = WALL_X - 16, ay = 82;
    const dx = s.aim.x - ax, dy = s.aim.y - ay;
    const d = Math.hypot(dx, dy) || 1;
    const power = Math.min(760, 340 + d * 0.85);
    const baseAng = Math.atan2(dy, dx);
    for (let i = 0; i < s.multishot; i++) {
      const ang = baseAng + (i - (s.multishot - 1) / 2) * 0.055;
      s.arrows.push({ x: ax, y: ay, vx: Math.cos(ang) * power, vy: Math.sin(ang) * power });
    }
    sfx.click();
  }, [status]);

  const buy = useCallback((what: 'multi' | 'damage' | 'repair' | 'oil') => {
    const s = st.current;
    const cost = what === 'multi' ? 60 + s.multishot * 50 : what === 'damage' ? 50 + s.damage * 45 : what === 'repair' ? 40 : 35;
    if (s.gold < cost || status === 'over') { sfx.hit(); return; }
    if (what === 'multi' && s.multishot >= 5) return;
    if (what === 'damage' && s.damage >= 6) return;
    if (what === 'repair' && s.castleHp >= 100) return;
    s.gold -= cost; setGold(s.gold);
    if (what === 'multi') { s.multishot += 1; setMultishot(s.multishot); }
    if (what === 'damage') { s.damage += 1; setDamage(s.damage); }
    if (what === 'repair') { s.castleHp = Math.min(100, s.castleHp + 30); setCastleHp(s.castleHp); }
    if (what === 'oil') {
      s.enemies.forEach((e) => {
        if (e.x < WALL_X + 150) {
          e.hp -= 6;
          for (let i = 0; i < 8; i++) s.particles.push({ x: e.x, y: e.y - 20, vx: (Math.random() - 0.5) * 90, vy: -60 - Math.random() * 90, life: 0.5, color: '#f97316' });
        }
      });
      sfx.win();
    } else sfx.score();
  }, [status]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const s = st.current;
      if (e.key === 'ArrowLeft') s.aim.x = Math.max(WALL_X + 30, s.aim.x - 26);
      if (e.key === 'ArrowRight') s.aim.x = Math.min(W - 10, s.aim.x + 26);
      if (e.key === 'ArrowUp') s.aim.y = Math.max(30, s.aim.y - 22);
      if (e.key === 'ArrowDown') s.aim.y = Math.min(GROUND, s.aim.y + 22);
      if (e.key === ' ') { shoot(); e.preventDefault(); }
      if (e.key === '1') buy('multi');
      if (e.key === '2') buy('damage');
      if (e.key === '3') buy('repair');
      if (e.key === '4') buy('oil');
      if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [shoot, buy]);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current;
      s.reload = Math.max(0, s.reload - dt);
      // spawning
      if (s.toSpawn > 0) {
        s.spawnT -= dt;
        if (s.spawnT <= 0) {
          s.spawnT = Math.max(0.55, 1.7 - s.wave * 0.12);
          s.toSpawn -= 1;
          const roll = Math.random();
          const kind: Enemy['kind'] = s.wave >= 3 && roll < 0.07 ? 'ogre' : roll < 0.3 ? 'runner' : roll < 0.48 && s.wave >= 2 ? 'sapper' : 'soldier';
          const hp = KIND[kind].hp + (kind === 'soldier' || kind === 'ogre' ? Math.floor(s.wave / 3) : 0);
          s.enemies.push({
            x: W + 30, y: GROUND + 8 + Math.random() * 22, hp, maxHp: hp,
            speed: KIND[kind].speed * (0.9 + Math.random() * 0.25 + s.wave * 0.02),
            kind, attackCd: 0, t: Math.random() * 6,
          });
        }
      }
      for (const e of s.enemies) {
        e.t += dt;
        if (e.x > WALL_X + 26) e.x -= e.speed * dt;
        else {
          e.attackCd -= dt;
          if (e.attackCd <= 0) {
            e.attackCd = 1.1;
            s.castleHp -= KIND[e.kind].dmg;
            setCastleHp(s.castleHp);
            sfx.hit();
            for (let i = 0; i < 6; i++) s.particles.push({ x: WALL_X, y: e.y - 14, vx: -30 - Math.random() * 70, vy: -40 - Math.random() * 70, life: 0.5, color: '#94a3b8' });
            if (e.kind === 'sapper') e.hp = 0; // blows itself up
            if (s.castleHp <= 0) { s.castleHp = 0; setStatus('over'); sfx.over(); }
          }
        }
      }
      for (const a of s.arrows) { a.vy += 620 * dt; a.x += a.vx * dt; a.y += a.vy * dt; }
      s.arrows = s.arrows.filter((a) => {
        if (a.y > GROUND + 30 || a.x > W + 30) return false;
        const hit = s.enemies.find((e) => Math.abs(e.x - a.x) < 22 && a.y > e.y - KIND[e.kind].size - 6 && a.y < e.y + 8);
        if (hit) {
          hit.hp -= s.damage;
          sfx.hit();
          return false;
        }
        return true;
      });
      const dead = s.enemies.filter((e) => e.hp <= 0);
      dead.forEach((e) => {
        addScore(KIND[e.kind].score);
        s.gold += KIND[e.kind].gold; setGold(s.gold);
        for (let i = 0; i < 10; i++) s.particles.push({ x: e.x, y: e.y - 16, vx: (Math.random() - 0.5) * 180, vy: -Math.random() * 160, life: 0.5, color: '#facc15' });
        sfx.eat();
      });
      s.enemies = s.enemies.filter((e) => e.hp > 0);
      for (const p of s.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
      s.particles = s.particles.filter((p) => p.life > 0);
      if (s.toSpawn === 0 && s.enemies.length === 0 && s.castleHp > 0) {
        addScore(200 + s.wave * 50);
        s.gold += 30; setGold(s.gold);
        sfx.win();
        startWave(s.wave + 1);
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, addScore, startWave]);

  const aimAt = (clientX: number, clientY: number) => {
    const cv = canvasRef.current; if (!cv) return;
    const rect = cv.getBoundingClientRect();
    st.current.aim = {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
    if (status !== 'playing') draw();
  };
  const start = () => { if (status === 'over') restart(); setStatus('playing'); sfx.click(); };
  const costs = { multi: 60 + multishot * 50, damage: 50 + damage * 45, repair: 40, oil: 35 };

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Wave', wave], ['🪙 Gold', gold], ['🏰 Castle', `${Math.ceil(castleHp)}%`]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full cursor-crosshair rounded-2xl shadow-inner" role="img" aria-label="Castle Defense game board"
          data-testid="castle-defense-board" data-score={score} data-wave={wave} data-gold={gold} data-castle={Math.ceil(castleHp)}
          onMouseMove={(e) => aimAt(e.clientX, e.clientY)}
          onClick={(e) => { aimAt(e.clientX, e.clientY); if (status === 'playing') shoot(); }}
          onTouchStart={(e) => aimAt(e.touches[0].clientX, e.touches[0].clientY)}
          onTouchMove={(e) => aimAt(e.touches[0].clientX, e.touches[0].clientY)}
          onTouchEnd={() => { if (status === 'playing') shoot(); }} />
        {banner && <div className="pointer-events-none absolute left-1/2 top-12 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 font-black text-white">{banner}</div>}
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div className="px-4">
              <p className="text-2xl font-black">{status === 'over' ? `🏰 The castle has fallen — wave ${wave}, ${score} points` : status === 'paused' ? 'Paused' : 'Castle Defense'}</p>
              <p className="mt-1 text-sm opacity-85">Aim with the mouse (watch the dotted arc), click to loose arrows. Spend gold on upgrades!</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" disabled={gold < costs.multi || multishot >= 5} onClick={() => buy('multi')}>1 · 🏹 Multi-shot ×{multishot + 1} — {costs.multi}🪙</button>
        <button type="button" className="btn-secondary" disabled={gold < costs.damage || damage >= 6} onClick={() => buy('damage')}>2 · 💪 Arrow damage {damage + 1} — {costs.damage}🪙</button>
        <button type="button" className="btn-secondary" disabled={gold < costs.repair || castleHp >= 100} onClick={() => buy('repair')}>3 · 🔨 Repair +30% — {costs.repair}🪙</button>
        <button type="button" className="btn-secondary" disabled={gold < costs.oil} onClick={() => buy('oil')}>4 · 🔥 Boiling oil — {costs.oil}🪙</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Arrows drop with gravity — aim above distant targets. 🏃 runners are fast, 🛡️ soldiers are tough, 💣 sappers explode on the wall, 👹 ogres are siege engines. Keys 1–4 buy upgrades, arrows + Space aim and shoot.</p>
    </div>
  );
}
