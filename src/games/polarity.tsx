import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Polarity (Ikaruga-style): switch black/white polarity — absorb bullets of
// your colour to charge the homing bomb, opposite bullets kill. Chain
// same-colour kills in threes for multiplied score.
const W = 560, H = 640;
interface Ent { x: number; y: number; vx: number; vy: number; pol: number; hp: number; kind: string; t: number; shootT: number }
interface S {
  x: number; y: number; pol: number; score: number; lives: number; wave: number; charge: number;
  chain: number; chainPol: number; chainCount: number; foes: Ent[]; shots: Ent[]; ebullets: Ent[];
  keys: Set<string>; fireCd: number; spawnT: number; spawned: number; hurtT: number; msg: string;
}
function fresh(wave: number, score: number, lives: number): S {
  return { x: W / 2, y: H - 80, pol: 0, score, lives, wave, charge: 0, chain: 0, chainPol: -1, chainCount: 0,
    foes: [], shots: [], ebullets: [], keys: new Set(), fireCd: 0, spawnT: 0, spawned: 0, hurtT: 0,
    msg: `Wave ${wave}: ⚪ white absorbs white bullets, ⚫ black absorbs black. X switches!` };
}
export default function Polarity() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh(1, 0, 3));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1, charge: 0, chain: 0, pol: 0 });
  const { best, submit } = useHighScore('polarity');
  const start = () => { sRef.current = fresh(1, 0, 3); setPhase('playing'); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      const s = sRef.current;
      if (!e.repeat && (e.key.toLowerCase() === 'x' || e.key === 'Shift') && phaseRef.current === 'playing') {
        s.pol = 1 - s.pol; sfx.click();
      }
      if (!e.repeat && e.key.toLowerCase() === 'c' && phaseRef.current === 'playing' && s.charge >= 100) {
        s.charge = 0; sfx.win();
        for (const f of s.foes) { f.hp -= 6; if (f.hp <= 0) s.score += 200; }
        s.foes = s.foes.filter((f) => f.hp > 0);
        s.ebullets = s.ebullets.filter((b) => b.pol !== s.pol);
        s.msg = '💥 Polarity bomb! Opposite bullets cleared.';
      }
      s.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && phaseRef.current === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRaf(phase === 'playing', (dt) => {
    const s = sRef.current;
    const sp = 300;
    if (s.keys.has('arrowleft') || s.keys.has('a')) s.x -= sp * dt;
    if (s.keys.has('arrowright') || s.keys.has('d')) s.x += sp * dt;
    if (s.keys.has('arrowup') || s.keys.has('w')) s.y -= sp * dt;
    if (s.keys.has('arrowdown') || s.keys.has('s')) s.y += sp * dt;
    s.x = Math.max(22, Math.min(W - 22, s.x)); s.y = Math.max(60, Math.min(H - 30, s.y));
    s.fireCd -= dt; s.hurtT = Math.max(0, s.hurtT - dt);
    if ((s.keys.has(' ') || s.keys.has('z')) && s.fireCd <= 0) {
      s.shots.push({ x: s.x - 9, y: s.y - 18, vx: 0, vy: -560, pol: s.pol, hp: 1, kind: 'shot', t: 0, shootT: 0 });
      s.shots.push({ x: s.x + 9, y: s.y - 18, vx: 0, vy: -560, pol: s.pol, hp: 1, kind: 'shot', t: 0, shootT: 0 });
      s.fireCd = 0.16; sfx.click();
    }
    const quota = 14 + s.wave * 6;
    s.spawnT -= dt;
    if (s.spawnT <= 0 && s.spawned < quota) {
      s.spawnT = Math.max(0.35, 0.85 - s.wave * 0.06);
      s.spawned++;
      const pol = Math.random() < 0.5 ? 0 : 1;
      const kind = s.spawned % 9 === 0 ? 'carrier' : Math.random() < 0.35 ? 'weaver' : 'drone';
      s.foes.push({ x: 50 + Math.random() * (W - 100), y: -30, vx: 0, vy: kind === 'carrier' ? 42 : 88 + s.wave * 7, pol, hp: kind === 'carrier' ? 14 : 3, kind, t: Math.random() * 4, shootT: 0.8 + Math.random() });
    }
    for (const f of s.foes) {
      f.t += dt; f.y += f.vy * dt;
      if (f.kind === 'weaver') f.x += Math.sin(f.t * 2.6) * 130 * dt;
      f.shootT -= dt;
      if (f.shootT <= 0 && f.y > 20 && f.y < H - 160) {
        f.shootT = Math.max(0.7, 1.7 - s.wave * 0.12);
        const dx = s.x - f.x, dy = s.y - f.y, m = Math.hypot(dx, dy) || 1;
        const bs = 165 + s.wave * 12;
        s.ebullets.push({ x: f.x, y: f.y + 16, vx: dx / m * bs, vy: dy / m * bs, pol: f.pol, hp: 1, kind: 'eb', t: 0, shootT: 0 });
        if (f.kind === 'carrier') s.ebullets.push({ x: f.x, y: f.y + 16, vx: -dx / m * bs * 0.4, vy: bs * 0.85, pol: f.pol, hp: 1, kind: 'eb', t: 0, shootT: 0 });
      }
    }
    for (const p of s.shots) {
      p.y += p.vy * dt;
      for (const f of s.foes) {
        if (Math.abs(f.x - p.x) < 24 && Math.abs(f.y - p.y) < 24) {
          p.hp = 0;
          f.hp -= p.pol === f.pol ? 1 : 2; // opposite polarity hits harder
          if (f.hp <= 0) {
            if (s.chainPol === f.pol) { s.chainCount++; if (s.chainCount % 3 === 0) s.chain++; }
            else { s.chainPol = f.pol; s.chainCount = 1; s.chain = 0; }
            const mult = 1 + Math.min(7, s.chain);
            s.score += (f.kind === 'carrier' ? 500 : 100) * mult;
            s.msg = s.chain > 0 ? `🔗 Chain ×${mult}! Keep killing ${f.pol === 0 ? '⚪' : '⚫'} in threes.` : s.msg;
            sfx.score();
          }
          break;
        }
      }
    }
    s.shots = s.shots.filter((p) => p.hp > 0 && p.y > -20);
    s.foes = s.foes.filter((f) => f.hp > 0 && f.y < H + 40);
    for (const b of s.ebullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.abs(b.x - s.x) < 20 && Math.abs(b.y - s.y) < 20) {
        b.hp = 0;
        if (b.pol === s.pol) { s.charge = Math.min(100, s.charge + 9); s.score += 10; }
        else if (s.hurtT <= 0) {
          s.lives--; s.hurtT = 1.6; s.chain = 0; s.chainCount = 0; s.chainPol = -1; sfx.hit();
          s.msg = '💥 Opposite polarity hit! Switch with X to absorb.';
          if (s.lives <= 0) { submit(s.score); setPhase('over'); sfx.over(); }
        }
      }
    }
    s.ebullets = s.ebullets.filter((b) => b.hp > 0 && b.y < H + 20 && b.x > -20 && b.x < W + 20);
    if (s.spawned >= quota && s.foes.length === 0 && phaseRef.current === 'playing') {
      const k = fresh(s.wave + 1, s.score + 750, s.lives);
      k.charge = s.charge; k.pol = s.pol;
      k.msg = `🎉 Wave ${s.wave} cleared! +750. Denser bullet patterns ahead…`;
      sRef.current = k; sfx.win();
    }
    const cur = sRef.current;
    setHud({ score: cur.score, lives: Math.max(0, cur.lives), wave: cur.wave, charge: Math.round(cur.charge), chain: cur.chain, pol: cur.pol });
    draw();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const s = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, '#09090b'); grad.addColorStop(1, '#27272a');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff55';
    for (let i = 0; i < 50; i++) g.fillRect((i * 89) % W, (i * 131 + performance.now() / 14) % H, 2, 2);
    for (const f of s.foes) {
      g.save(); g.translate(f.x, f.y);
      g.fillStyle = f.pol === 0 ? '#fafafa' : '#18181b';
      g.strokeStyle = f.pol === 0 ? '#a1a1aa' : '#e4e4e7'; g.lineWidth = 2;
      const r = f.kind === 'carrier' ? 30 : 17;
      g.beginPath(); g.moveTo(0, r); g.lineTo(-r, -r * 0.7); g.lineTo(0, -r * 0.25); g.lineTo(r, -r * 0.7); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = f.pol === 0 ? '#18181b' : '#fafafa';
      g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill();
      g.restore();
    }
    for (const p of s.shots) { g.fillStyle = p.pol === 0 ? '#fff' : '#f472b6'; g.fillRect(p.x - 2, p.y - 9, 4, 14); }
    for (const b of s.ebullets) {
      g.beginPath(); g.arc(b.x, b.y, 7, 0, 7);
      g.fillStyle = b.pol === 0 ? '#fafafa' : '#18181b'; g.fill();
      g.strokeStyle = b.pol === 0 ? '#71717a' : '#fafafa'; g.lineWidth = 2; g.stroke();
    }
    if (!(s.hurtT > 0 && Math.floor(performance.now() / 90) % 2)) {
      g.save(); g.translate(s.x, s.y);
      g.fillStyle = s.pol === 0 ? '#fafafa' : '#18181b';
      g.strokeStyle = s.pol === 0 ? '#a1a1aa' : '#fafafa'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -24); g.lineTo(-18, 16); g.lineTo(0, 7); g.lineTo(18, 16); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = s.pol === 0 ? '#18181b' : '#fafafa';
      g.beginPath(); g.arc(0, -2, 6, 0, 7); g.fill();
      g.restore();
    }
    g.fillStyle = '#3f3f46'; g.fillRect(16, H - 22, 200, 12);
    g.fillStyle = s.charge >= 100 ? '#facc15' : '#38bdf8'; g.fillRect(16, H - 22, 200 * s.charge / 100, 12);
    g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.textAlign = 'left';
    g.fillText(s.charge >= 100 ? 'BOMB READY — C!' : 'CHARGE', 20, H - 12);
  };
  const press = (k: string, d: boolean) => {
    if (d) window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    else window.dispatchEvent(new KeyboardEvent('keyup', { key: k }));
  };
  const btn = (k: string, label: string, primary = false) => (
    <button type="button" className={`${primary ? 'btn-primary' : 'btn-secondary'} min-w-0 !py-3`}
      onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
  );
  return (
    <div data-testid="polarity-board" data-score={hud.score} data-wave={hud.wave} data-charge={hud.charge} data-pol={hud.pol} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Lives', '🛸'.repeat(hud.lives)], ['Wave', hud.wave], ['Polarity', hud.pol === 0 ? '⚪ White' : '⚫ Black'], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-neutral-100 px-4 py-2 text-sm font-medium dark:bg-neutral-800" aria-live="polite">
        {phase === 'over' ? `💥 Ship destroyed — score ${hud.score}, wave ${hud.wave}.` : phase === 'paused' ? 'Paused.' : sRef.current.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[560px] rounded-2xl shadow" aria-label="Polarity game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {btn('ArrowLeft', '◀')}{btn('ArrowRight', '▶')}{btn(' ', '🔫 Fire', true)}{btn('x', '⚪⚫ Switch', true)}{btn('c', '💥 Bomb')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD move · hold Space fire · X switch polarity · C bomb at full charge. Absorb your colour, dodge the opposite!</p>
    </div>
  );
}
