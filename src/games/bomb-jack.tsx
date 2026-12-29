import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Bomb Jack-style platformer: collect every bomb on the platforms — the
// sparkling bomb is worth 200 and lights the next one. Hold jump to
// float. Birds and mummies patrol; a power ball freezes them briefly.
const W = 720, H = 520;
interface Plat { x: number; y: number; w: number }
interface Bomb { x: number; y: number; taken: boolean; order: number }
interface Foe { x: number; y: number; vx: number; kind: number; plat: number; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; vy: number; grounded: boolean; face: number;
  plats: Plat[]; bombs: Bomb[]; foes: Foe[]; nextSpark: number; collected: number;
  score: number; lives: number; level: number; invuln: number; freeze: number;
  power: { x: number; y: number } | null; powerT: number; msg: string;
}
function layout(level: number): { plats: Plat[]; bombs: Bomb[]; foes: Foe[] } {
  const plats: Plat[] = [
    { x: 0, y: 486, w: W },
    { x: 40, y: 404, w: 190 }, { x: 275, y: 404, w: 170 }, { x: 490, y: 404, w: 190 },
    { x: 130, y: 318, w: 180 }, { x: 410, y: 318, w: 180 },
    { x: 40, y: 232, w: 170 }, { x: 275, y: 232, w: 170 }, { x: 510, y: 232, w: 170 },
    { x: 220, y: 146, w: 280 },
  ];
  const spots: [number, number][] = [];
  plats.slice(1).forEach((p) => { spots.push([p.x + 34, p.y - 18], [p.x + p.w / 2, p.y - 18], [p.x + p.w - 34, p.y - 18]); });
  const order = spots.map((_, i) => i).sort(() => Math.random() - 0.5);
  const bombs = spots.map(([x, y], i) => ({ x, y, taken: false, order: order.indexOf(i) }));
  const foeCount = Math.min(2 + level, 7);
  const foes: Foe[] = Array.from({ length: foeCount }, (_, i) => {
    const plat = 1 + (i % (plats.length - 1));
    return {
      x: plats[plat].x + 30 + Math.random() * (plats[plat].w - 60),
      y: plats[plat].y - 20, vx: (40 + level * 7) * (i % 2 ? 1 : -1),
      kind: i % 2, plat, t: Math.random() * 6,
    };
  });
  return { plats, bombs, foes };
}
const fresh = (): S => {
  const { plats, bombs, foes } = layout(1);
  return {
    phase: 'play', x: 70, y: 452, vy: 0, grounded: true, face: 1,
    plats, bombs, foes, nextSpark: 0, collected: 0,
    score: 0, lives: 3, level: 1, invuln: 0, freeze: 0, power: null, powerT: 14,
    msg: '💣 Bomb Jack — collect all bombs! The ✨ sparkling bomb scores 200. Hold Space to float.',
  };
};

export default function BombJack() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('bomb-jack');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.key === ' ' && !e.repeat) jumpQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const nextLevel = (cur: S) => {
    cur.level++;
    const { plats, bombs, foes } = layout(cur.level);
    cur.plats = plats; cur.bombs = bombs; cur.foes = foes;
    cur.nextSpark = 0; cur.collected = 0; cur.x = 70; cur.y = 452; cur.vy = 0;
    cur.power = null; cur.powerT = 12; cur.invuln = 1.5;
    cur.msg = `🎉 Level ${cur.level} — more foes, faster patrols. Clear every bomb!`;
    sfx.score();
  };
  const loseLife = (cur: S) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over';
      cur.msg = `💥 Caught! Game over — score ${cur.score}, level ${cur.level}, bombs ${cur.collected}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 Caught! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — bombs stay collected.`;
      cur.x = 70; cur.y = 452; cur.vy = 0; cur.invuln = 2;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.freeze = Math.max(0, cur.freeze - dt);
    const sp = 265;
    if (keys.current.has('arrowleft') || keys.current.has('a')) { cur.x -= sp * dt; cur.face = -1; }
    if (keys.current.has('arrowright') || keys.current.has('d')) { cur.x += sp * dt; cur.face = 1; }
    cur.x = Math.max(20, Math.min(W - 20, cur.x));
    if (jumpQ.current) {
      jumpQ.current = false;
      if (cur.grounded) { cur.vy = -560; cur.grounded = false; sfx.click(); }
    }
    const holding = keys.current.has(' ') || keys.current.has('arrowup') || keys.current.has('w');
    if (!cur.grounded) {
      cur.vy += (holding && cur.vy > 0 ? 520 : 1250) * dt; // hold to float down slowly
      if (holding && cur.vy > 130) cur.vy = 130;
      const prevY = cur.y;
      cur.y += cur.vy * dt;
      if (cur.vy >= 0) {
        for (const p of cur.plats) {
          if (cur.x > p.x - 8 && cur.x < p.x + p.w + 8 && prevY + 18 <= p.y + 4 && cur.y + 18 >= p.y) {
            cur.y = p.y - 18; cur.vy = 0; cur.grounded = true; break;
          }
        }
      }
      if (cur.y > H - 34) { cur.y = H - 34; cur.vy = 0; cur.grounded = true; }
    } else {
      const onPlat = cur.plats.some((p) => cur.x > p.x - 8 && cur.x < p.x + p.w + 8 && Math.abs(cur.y + 18 - p.y) < 3);
      if (!onPlat) { cur.grounded = false; cur.vy = 30; }
    }
    // power ball
    cur.powerT -= dt;
    if (!cur.power && cur.powerT <= 0) {
      const p = cur.plats[1 + Math.floor(Math.random() * (cur.plats.length - 1))];
      cur.power = { x: p.x + p.w / 2, y: p.y - 22 };
      cur.msg = '🔵 Power ball! Grab it to freeze every foe.';
    }
    if (cur.power && Math.abs(cur.power.x - cur.x) < 32 && Math.abs(cur.power.y - cur.y) < 36) {
      cur.power = null; cur.powerT = 16; cur.freeze = 4; cur.score += 100;
      cur.msg = '❄️ Foes frozen for 4 seconds — grab bombs safely!';
      sfx.score();
    }
    // foes patrol their platforms (birds hop between)
    if (cur.freeze <= 0) {
      for (const f of cur.foes) {
        f.t += dt;
        f.x += f.vx * dt;
        const p = cur.plats[f.plat];
        if (f.x < p.x + 18) { f.x = p.x + 18; f.vx = Math.abs(f.vx); }
        if (f.x > p.x + p.w - 18) { f.x = p.x + p.w - 18; f.vx = -Math.abs(f.vx); }
        if (f.kind === 0) f.y = p.y - 20 - Math.abs(Math.sin(f.t * 3.2)) * 26; // bird hops
        else f.y = p.y - 20;
        // chase a little on your platform
        if (Math.abs(cur.y - f.y) < 30 && Math.abs(cur.x - f.x) < 125) f.vx = Math.sign(cur.x - f.x) * Math.abs(f.vx);
      }
    }
    // bombs
    for (const b of cur.bombs) {
      if (b.taken) continue;
      if (Math.abs(b.x - cur.x) < 30 && Math.abs(b.y - cur.y) < 36) {
        b.taken = true; cur.collected++;
        if (b.order === cur.nextSpark) {
          cur.score += 200; cur.nextSpark++;
          cur.msg = `✨ Sparkling bomb +200! ${cur.bombs.length - cur.collected} bombs left.`;
          sfx.score();
        } else {
          cur.score += 100;
          sfx.eat();
        }
        if (cur.collected >= cur.bombs.length) { cur.score += 500; nextLevel(cur); draw(); sync(); return; }
      }
    }
    if (cur.invuln <= 0 && cur.freeze <= 0 && cur.foes.some((f) => Math.abs(f.x - cur.x) < 24 && Math.abs(f.y - cur.y) < 30)) {
      loseLife(cur); return;
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#7c2d12'); grad.addColorStop(0.55, '#c2410c'); grad.addColorStop(1, '#431407');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '30px serif'; ctx.textAlign = 'center';
    ctx.fillText('🏛️', 70, 60); ctx.fillText('🌴', W - 70, 60); ctx.fillText('☀️', W / 2, 54);
    for (const p of cur.plats) {
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(p.x, p.y, p.w, 12);
      ctx.fillStyle = '#fde68a'; ctx.fillRect(p.x, p.y, p.w, 4);
    }
    ctx.font = '26px serif';
    for (const b of cur.bombs) {
      if (b.taken) continue;
      const spark = b.order === cur.nextSpark;
      if (spark) {
        ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(b.x, b.y, 19 + Math.sin(Date.now() / 140) * 3, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillText('💣', b.x, b.y + 9);
    }
    if (cur.power) { ctx.font = '30px serif'; ctx.fillText('🔵', cur.power.x, cur.power.y + 10); }
    ctx.font = '32px serif';
    for (const f of cur.foes) ctx.fillText(cur.freeze > 0 ? '🧊' : f.kind === 0 ? '🐦' : '🧟', f.x, f.y + 11);
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '38px serif';
      ctx.save();
      ctx.translate(cur.x, cur.y);
      ctx.scale(cur.face, 1);
      ctx.fillText('🦸', 0, 14);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Level ${cur.level} · Bombs ${cur.collected}/${cur.bombs.length}${cur.freeze > 0 ? ` · ❄️ ${cur.freeze.toFixed(0)}s` : ''}`, 12, 24);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-5" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="bomb-jack-board" data-phase={s.phase} data-score={s.score} data-collected={s.collected} data-lives={s.lives} data-level={s.level}>
      <Hud items={[['Score', s.score], ['Best', best], ['Level', s.level], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Bombs', `${s.collected}/${s.bombs.length}`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Bomb Jack playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('◀', 'arrowleft')}
        <button type="button" className="btn-primary !px-5" aria-label="Jump"
          onPointerDown={() => { jumpQ.current = true; keys.current.add(' '); }}
          onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>⬆ Jump / float</button>
        {touchBtn('▶', 'arrowright')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Space jump, hold to float · ✨ sparkling bomb 200, others 100 · 🔵 power ball freezes foes.</p>
    </div>
  );
}
