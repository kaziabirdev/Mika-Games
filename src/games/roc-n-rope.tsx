import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Roc'n Rope: climb the cliff tiers with your rope harpoon, dodge the
// dinosaurs and the pterodactyl, and steal the roc egg from the top nest.
const W = 560, H = 640;
const TIERS = [590, 505, 420, 335, 250, 165, 84]; // y of each ledge, 0 = ground
interface Dino { tier: number; x: number; dir: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; px: number; tier: number; dir: number;
  rope: { x: number; y: number; t: number } | null; climbing: number; fromX: number; fromTier: number;
  dinos: Dino[]; gems: { tier: number; x: number; taken: boolean }[];
  ptero: { x: number; y: number; dir: number }; score: number; lives: number; level: number;
  climbs: number; inv: number; msg: string; }
function levelSetup(level: number): Pick<S, 'dinos' | 'gems'> {
  const dinos: Dino[] = [];
  for (let t = 1; t < TIERS.length - 1; t++) {
    dinos.push({ tier: t, x: 90 + ((t * 137 + level * 61) % 380), dir: t % 2 ? 1 : -1 });
    if (level >= 2 && t % 2 === 0) dinos.push({ tier: t, x: 460 - ((t * 97) % 300), dir: -1 });
  }
  const gems = TIERS.slice(1).map((_, i) => ({ tier: i + 1, x: 70 + ((i * 173 + level * 47) % 420), taken: false }));
  return { dinos, gems };
}
const fresh = (): S => ({ phase: 'ready', px: 90, tier: 0, dir: 1, rope: null, climbing: 0, fromX: 90, fromTier: 0,
  ...levelSetup(1), ptero: { x: -60, y: 300, dir: 1 }, score: 0, lives: 3, level: 1, climbs: 0, inv: 0,
  msg: '🦅 Roc\'n Rope — shoot your rope up and climb to the egg!' });
export default function RocNRope() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const ropeQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('roc-n-rope');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); if (e.key === ' ' && !e.repeat) ropeQ.current = true; keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.inv > 0) return;
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💀 ${why} Game over at level ${cur.level} — score ${cur.score}.`; sfx.over(); }
    else { cur.inv = 2; cur.tier = 0; cur.px = 90; cur.rope = null; cur.climbing = 0; cur.msg = `💥 ${why} ${cur.lives} lives left — climb again!`; }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    // pterodactyl swoops across at the player's height band
    cur.ptero.x += cur.ptero.dir * (120 + cur.level * 18) * dt;
    cur.ptero.y += Math.sin(cur.ptero.x / 60) * 46 * dt;
    if (cur.ptero.x > W + 70) { cur.ptero = { x: -60, y: Math.max(90, TIERS[cur.tier] - 150 - Math.random() * 80), dir: 1 }; }
    const py = cur.climbing > 0
      ? TIERS[cur.fromTier] + (TIERS[cur.fromTier + 1] - TIERS[cur.fromTier]) * (1 - cur.climbing)
      : TIERS[cur.tier];
    if (Math.abs(cur.ptero.x - cur.px) < 34 && Math.abs(cur.ptero.y - (py - 26)) < 34) hurt(cur, 'The pterodactyl got you!');
    if (cur.climbing > 0) {
      cur.climbing = Math.max(0, cur.climbing - dt / 0.85);
      const t = 1 - cur.climbing;
      cur.px = cur.fromX + ((cur.rope?.x ?? cur.fromX) - cur.fromX) * t;
      if (cur.climbing === 0) {
        cur.tier = cur.fromTier + 1; cur.rope = null; cur.climbs++;
        cur.score += 50;
        if (cur.tier === TIERS.length - 1) {
          cur.score += 500 + cur.level * 100;
          cur.level++;
          Object.assign(cur, levelSetup(cur.level));
          cur.tier = 0; cur.px = 90;
          cur.msg = `🥚 Egg stolen! +${500 + (cur.level - 1) * 100}. Level ${cur.level} — more dinosaurs!`;
          sfx.win();
        } else { cur.msg = `🧗 Tier ${cur.tier}! Rope up again.`; sfx.score(); }
      }
    } else {
      const sp = 240;
      if (k.has('arrowleft') || k.has('a')) { cur.px -= sp * dt; cur.dir = -1; }
      if (k.has('arrowright') || k.has('d')) { cur.px += sp * dt; cur.dir = 1; }
      cur.px = Math.max(28, Math.min(W - 28, cur.px));
      if (ropeQ.current && cur.tier < TIERS.length - 1) {
        const anchorX = Math.max(40, Math.min(W - 40, cur.px + cur.dir * 78));
        cur.rope = { x: anchorX, y: TIERS[cur.tier + 1], t: 0 };
        cur.fromX = cur.px; cur.fromTier = cur.tier; cur.climbing = 1;
        sfx.click();
      }
      for (const gem of cur.gems) {
        if (!gem.taken && gem.tier === cur.tier && Math.abs(gem.x - cur.px) < 30) {
          gem.taken = true; cur.score += 150; cur.msg = '💎 Gem! +150'; sfx.score();
        }
      }
    }
    ropeQ.current = false;
    for (const d of cur.dinos) {
      d.x += d.dir * (52 + cur.level * 9) * dt;
      if (d.x < 36) { d.x = 36; d.dir = 1; }
      if (d.x > W - 36) { d.x = W - 36; d.dir = -1; }
      if (cur.climbing === 0 && d.tier === cur.tier && Math.abs(d.x - cur.px) < 36) hurt(cur, 'A dinosaur stomped you!');
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#fda4af'); grad.addColorStop(0.5, '#fbbf24'); grad.addColorStop(1, '#92400e');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '54px serif'; g.fillText('🌋', W - 86, 128);
    g.fillStyle = '#ffffff88'; g.beginPath(); g.arc(70, 66, 30, 0, 7); g.fill();
    TIERS.forEach((y, i) => {
      g.fillStyle = i === TIERS.length - 1 ? '#78350f' : '#57534e';
      g.beginPath(); g.roundRect(8, y, W - 16, 16, 7); g.fill();
      g.fillStyle = '#a8a29e'; g.fillRect(8, y, W - 16, 5);
    });
    g.font = '40px serif'; g.fillText('🪺', W / 2 - 46, TIERS[TIERS.length - 1] - 4);
    g.fillText('🥚', W / 2 + 4, TIERS[TIERS.length - 1] - 8);
    g.font = '44px serif'; g.fillText('🦅', W / 2 + 58, TIERS[TIERS.length - 1] - 16);
    for (const gem of cur.gems) if (!gem.taken) { g.font = '24px serif'; g.fillText('💎', gem.x - 12, TIERS[gem.tier] - 6); }
    for (const d of cur.dinos) { g.font = '40px serif'; g.save(); g.translate(d.x, TIERS[d.tier] - 4); if (d.dir < 0) g.scale(-1, 1); g.fillText('🦖', -20, 0); g.restore(); }
    g.font = '42px serif';
    g.save(); g.translate(cur.ptero.x, cur.ptero.y); g.fillText('🦇', -21, 14); g.restore();
    const py = cur.climbing > 0
      ? TIERS[cur.fromTier] + (TIERS[cur.fromTier + 1] - TIERS[cur.fromTier]) * (1 - cur.climbing)
      : TIERS[cur.tier];
    if (cur.rope) {
      g.strokeStyle = '#fef3c7'; g.lineWidth = 3; g.setLineDash([6, 4]);
      g.beginPath(); g.moveTo(cur.px, py - 34); g.lineTo(cur.rope.x, cur.rope.y + 4); g.stroke(); g.setLineDash([]);
      g.font = '20px serif'; g.fillText('🪝', cur.rope.x - 10, cur.rope.y + 2);
    }
    const blink = cur.inv > 0 && Math.floor(cur.inv * 12) % 2 === 0;
    if (!blink) { g.font = '42px serif'; g.fillText(cur.climbing > 0 ? '🧗' : '🧑', cur.px - 21, py - 2); }
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif';
    g.fillText(`Level ${cur.level} · Tier ${cur.tier}/${TIERS.length - 1} · ${'❤️'.repeat(Math.max(0, cur.lives))}`, 14, 26);
  };
  useEffect(draw);
  const hold = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="roc-n-rope-board" data-phase={s.phase} data-score={s.score} data-tier={s.tier} data-level={s.level} data-climbs={s.climbs} data-lives={s.lives}>
      <Hud items={[['Score', s.score], ['❤️ Lives', s.lives], ['Level', s.level], ['🧗 Tier', `${s.tier}/${TIERS.length - 1}`], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[560px] rounded-2xl shadow" onPointerDown={() => { ropeQ.current = true; }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowleft', true)} onPointerUp={() => hold('arrowleft', false)} onPointerLeave={() => hold('arrowleft', false)}>⬅</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowright', true)} onPointerUp={() => hold('arrowright', false)} onPointerLeave={() => hold('arrowright', false)}>➡</button>
        <button type="button" className="btn-primary" onPointerDown={() => { ropeQ.current = true; }}>🪝 Rope up!</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ walk · Space shoots the rope to the tier above and climbs · dodge 🦖 and the pterodactyl · steal the 🥚!</p>
    </div>
  );
}
