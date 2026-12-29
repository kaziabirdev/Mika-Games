import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Alex Kidd-style platformer: punch star blocks for money, avoid or punch
// monsters, swim the pond, and beat each stage boss at rock-paper-
// scissors (janken) — first to two wins.
const W = 720, H = 520, WORLD = 2500;
interface Block { x: number; y: number; kind: number; broken: boolean } // 0 star,1 money,2 solid
interface Foe { x: number; y: number; vx: number; kind: number; dead: boolean; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'boss' | 'over'; x: number; y: number; vy: number; grounded: boolean; face: number;
  blocks: Block[]; foes: Foe[]; score: number; lives: number; stage: number; money: number; kills: number;
  invuln: number; punchT: number; bossWins: number; bossLosses: number; bossMsg: string; msg: string; progress: number;
}
function layout(stage: number): { blocks: Block[]; foes: Foe[] } {
  const blocks: Block[] = [];
  for (let i = 0; i < 16; i++) {
    const x = 260 + i * 135 + (i % 3) * 22;
    const y = 350 - (i % 3) * 62;
    blocks.push({ x, y, kind: i % 4 === 3 ? 2 : i % 2, broken: false });
    if (i % 3 === 0) blocks.push({ x: x + 44, y, kind: 2, broken: false });
  }
  const foes: Foe[] = Array.from({ length: 7 + stage }, (_, i) => ({
    x: 520 + i * 255, y: 448, vx: (46 + stage * 8) * (i % 2 ? 1 : -1),
    kind: i % 3, dead: false, t: Math.random() * 6,
  }));
  return { blocks, foes };
}
const fresh = (): S => {
  const { blocks, foes } = layout(1);
  return {
    phase: 'play', x: 70, y: 448, vy: 0, grounded: true, face: 1,
    blocks, foes, score: 0, lives: 3, stage: 1, money: 0, kills: 0,
    invuln: 0, punchT: 0, bossWins: 0, bossLosses: 0, bossMsg: '',
    msg: '👊 Alex Kidd — run, jump, punch ★ blocks for money. Reach the castle gate!',
    progress: 0,
  };
};
const HANDS = ['✊ Rock', '✋ Paper', '✌️ Scissors'];

export default function AlexKidd() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const punchQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('alex-kidd');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if ((e.key === ' ' || e.key === 'ArrowUp') && !e.repeat) jumpQ.current = true;
      if ((e.key.toLowerCase() === 'x' || e.key.toLowerCase() === 'z') && !e.repeat) punchQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const nextStage = (cur: S) => {
    cur.stage++;
    const { blocks, foes } = layout(cur.stage);
    cur.blocks = blocks; cur.foes = foes;
    cur.x = 70; cur.y = 448; cur.vy = 0; cur.phase = 'play';
    cur.bossWins = 0; cur.bossLosses = 0; cur.invuln = 1.5;
    cur.msg = `🏰 Stage ${cur.stage} — faster monsters. Punch blocks, reach the gate!`;
    sfx.score();
    sync();
  };
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over';
      cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage}, money ${cur.money}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.x = Math.max(70, cur.x - 260); cur.y = 448; cur.vy = 0; cur.invuln = 2;
    }
    sync();
  };
  const playHand = (hand: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'boss') return;
    const boss = Math.floor(Math.random() * 3);
    const win = (hand - boss + 3) % 3 === 1;
    const tie = hand === boss;
    if (win) { cur.bossWins++; cur.score += 300; sfx.score(); }
    else if (!tie) { cur.bossLosses++; sfx.hit(); }
    cur.bossMsg = tie
      ? `🤝 Both threw ${HANDS[hand]} — tie! Throw again.`
      : win
        ? `🎉 Your ${HANDS[hand]} beats ${HANDS[boss]}! (${cur.bossWins}-2 needed)`
        : `😖 Boss ${HANDS[boss]} beats your ${HANDS[hand]}. (${cur.bossLosses} losses)`;
    if (cur.bossWins >= 2) {
      cur.score += 1000;
      cur.bossMsg = `🏆 Janken champion! Boss defeated +1000.`;
      sync();
      setTimeout(() => { if (sRef.current.phase === 'boss') nextStage(sRef.current); }, 1100);
    } else if (cur.bossLosses >= 2) {
      cur.phase = 'play';
      loseLife(cur, 'The boss wins at janken!');
      cur.bossWins = 0; cur.bossLosses = 0;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.punchT = Math.max(0, cur.punchT - dt);
    const sp = 275;
    if (keys.current.has('arrowleft') || keys.current.has('a')) { cur.x -= sp * dt; cur.face = -1; }
    if (keys.current.has('arrowright') || keys.current.has('d')) { cur.x += sp * dt; cur.face = 1; }
    cur.x = Math.max(24, Math.min(WORLD - 30, cur.x));
    cur.progress = Math.round(cur.x / WORLD * 100);
    const inPond = cur.x > 1180 && cur.x < 1420;
    if (jumpQ.current) {
      jumpQ.current = false;
      if (cur.grounded || inPond) { cur.vy = inPond ? -300 : -585; cur.grounded = false; sfx.click(); }
    }
    cur.vy += (inPond ? 620 : 1320) * dt;
    if (inPond && cur.vy > 150) cur.vy = 150;
    const prevY = cur.y;
    cur.y += cur.vy * dt;
    cur.grounded = false;
    // land on blocks
    if (cur.vy >= 0) {
      for (const b of cur.blocks) {
        if (b.broken) continue;
        if (cur.x > b.x - 14 && cur.x < b.x + 50 && prevY + 20 <= b.y + 6 && cur.y + 20 >= b.y) {
          cur.y = b.y - 20; cur.vy = 0; cur.grounded = true; break;
        }
      }
    }
    if (cur.y >= 448) { cur.y = 448; cur.vy = 0; cur.grounded = true; }
    // punch
    if (punchQ.current) {
      punchQ.current = false;
      cur.punchT = 0.22;
      const px = cur.x + cur.face * 38;
      let hitSomething = false;
      for (const b of cur.blocks) {
        if (b.broken || b.kind === 2) continue;
        if (Math.abs(px - (b.x + 18)) < 42 && Math.abs(cur.y - (b.y + 18)) < 52) {
          b.broken = true; hitSomething = true;
          if (b.kind === 0) { cur.money += 20; cur.score += 100; cur.msg = '★ Star block! +20 money.'; }
          else { cur.money += 50; cur.score += 200; cur.msg = '💰 Money bag! +50 money.'; }
          sfx.score();
          break;
        }
      }
      if (!hitSomething) {
        for (const f of cur.foes) {
          if (f.dead) continue;
          if (Math.abs(px - f.x) < 48 && Math.abs(cur.y - f.y) < 48) {
            f.dead = true; cur.kills++; cur.score += 200;
            cur.msg = '👊 Monster punched! +200.';
            sfx.eat();
            break;
          }
        }
      }
    }
    for (const f of cur.foes) {
      if (f.dead) continue;
      f.t += dt;
      f.x += f.vx * dt;
      if (Math.abs(cur.x - f.x) < 320 && Math.abs(cur.y - f.y) < 70) f.vx = Math.sign(cur.x - f.x) * Math.abs(f.vx);
      f.y = f.kind === 1 ? 448 - Math.abs(Math.sin(f.t * 3)) * 54 : 448;
    }
    if (cur.invuln <= 0 && cur.foes.some((f) => !f.dead && Math.abs(f.x - cur.x) < 30 && Math.abs(f.y - cur.y) < 36)) {
      loseLife(cur, 'Monster got you! Punch with X.'); return;
    }
    if (cur.x >= WORLD - 90) {
      cur.phase = 'boss';
      cur.bossWins = 0; cur.bossLosses = 0;
      cur.bossMsg = '👹 The gate boss challenges you to janken! First to 2 wins.';
      cur.msg = '👹 Boss janken — pick Rock, Paper or Scissors below!';
      sfx.hit();
      draw(); sync(); return;
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#38bdf8'); grad.addColorStop(0.72, '#bae6fd'); grad.addColorStop(0.73, '#65a30d'); grad.addColorStop(1, '#3f6212');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    const cam = Math.max(0, Math.min(WORLD - W, cur.x - 220));
    const sx = (x: number) => x - cam;
    ctx.font = '34px serif'; ctx.textAlign = 'center';
    for (let i = 0; i < 8; i++) ctx.fillText(i % 2 ? '🌳' : '☁️', sx(120 + i * 330), i % 2 ? 448 : 64);
    // pond
    ctx.fillStyle = '#0284c7'; ctx.fillRect(sx(1180), 452, 240, 34);
    ctx.fillStyle = '#7dd3fc'; ctx.fillRect(sx(1180), 452, 240, 7);
    ctx.font = '22px serif'; ctx.fillText('🐟', sx(1300), 476);
    // castle gate
    ctx.font = '74px serif'; ctx.fillText('🏰', sx(WORLD - 60), 448);
    for (const b of cur.blocks) {
      if (b.broken || sx(b.x) < -60 || sx(b.x) > W + 60) continue;
      ctx.fillStyle = b.kind === 2 ? '#78716c' : '#f59e0b';
      ctx.fillRect(sx(b.x), b.y, 40, 40);
      ctx.strokeStyle = '#92400e'; ctx.lineWidth = 3; ctx.strokeRect(sx(b.x), b.y, 40, 40);
      ctx.font = '24px serif';
      ctx.fillText(b.kind === 0 ? '★' : b.kind === 1 ? '💰' : '🧱', sx(b.x) + 20, b.y + 29);
    }
    ctx.font = '36px serif';
    for (const f of cur.foes) {
      if (f.dead || sx(f.x) < -50 || sx(f.x) > W + 50) continue;
      ctx.fillText(['🐸', '🦇', '👺'][f.kind], sx(f.x), f.y + 14);
    }
    if (cur.phase === 'boss') {
      ctx.font = '92px serif'; ctx.fillText('👹', W / 2 + 130, 330);
      ctx.font = '54px serif'; ctx.fillText('🧒', W / 2 - 130, 330);
    } else if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      ctx.font = '42px serif';
      ctx.save(); ctx.translate(sx(cur.x), cur.y); ctx.scale(cur.face, 1);
      ctx.fillText('🧒', 0, 16);
      if (cur.punchT > 0) { ctx.font = '30px serif'; ctx.fillText('👊', 36, 8); }
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · ${cur.progress}% · 💰 ${cur.money}`, 12, 24);
    ctx.fillStyle = '#00000055'; ctx.fillRect(12, H - 24, 240, 12);
    ctx.fillStyle = '#facc15'; ctx.fillRect(14, H - 22, 236 * cur.progress / 100, 8);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-5" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  return (
    <div data-testid="alex-board" data-phase={s.phase} data-score={s.score} data-progress={s.progress} data-lives={s.lives} data-stage={s.stage} data-money={s.money} data-kills={s.kills} data-boss-wins={s.bossWins}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', s.stage], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['💰', s.money]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" disabled={s.phase === 'boss'} onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.phase === 'boss' ? s.bossMsg : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Alex Kidd playfield" />
      {s.phase === 'boss' ? (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {HANDS.map((h, i) => (
            <button key={h} type="button" className="btn-primary !px-5" onClick={() => playHand(i)}>{h}</button>
          ))}
          <span className="w-full text-center text-sm font-bold">You {s.bossWins} — {s.bossLosses} Boss · first to 2</span>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {touchBtn('◀', 'arrowleft')}
          <button type="button" className="btn-primary !px-5" aria-label="Jump" onPointerDown={() => jumpQ.current = true}>⬆ Jump</button>
          <button type="button" className="btn-primary !px-5" aria-label="Punch" onPointerDown={() => punchQ.current = true}>👊 Punch</button>
          {touchBtn('▶', 'arrowright')}
        </div>
      )}
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Space jump · X punch ★/💰 blocks and monsters · swim the pond · boss = rock-paper-scissors, first to 2.</p>
    </div>
  );
}
