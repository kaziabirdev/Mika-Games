import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Psycho Fox-style platformer: a fox with a mean punch races through
// three stages. Smash eggs for power (speed boots, invincible star,
// extra heart), punch or stomp crows and frogs, dodge spikes, and beat
// the Warp Bear boss guarding the final flag.
const W = 720, H = 460, GROUND = H - 64;
interface Foe { x: number; y: number; vx: number; kind: number; hp: number; t: number }
interface Egg { x: number; y: number; taken: boolean; power: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; stage: number;
  x: number; y: number; vx: number; vy: number; face: number; grounded: boolean;
  hp: number; lives: number; score: number; kills: number; gems: number;
  foes: Foe[]; eggs: Egg[]; spikes: number[]; length: number;
  punchCd: number; punchT: number; invuln: number; starT: number; speedT: number;
  boss: { x: number; hp: number; max: number; t: number; vx: number } | null; msg: string;
}
const STAGES = [
  { length: 2400, foes: 9, spikes: [700, 1350, 1900] },
  { length: 2900, foes: 12, spikes: [620, 1180, 1750, 2320] },
  { length: 3300, foes: 13, spikes: [560, 1100, 1680, 2240, 2760] },
];
function fresh(stage = 0, score = 0, lives = 3): S {
  const st = STAGES[stage];
  const foes: Foe[] = Array.from({ length: st.foes }, (_, i) => ({
    x: 420 + i * ((st.length - 760) / st.foes) + Math.random() * 70,
    y: GROUND - 18, vx: (Math.random() < 0.5 ? -1 : 1) * (42 + stage * 14),
    kind: i % 3, hp: i % 3 === 2 ? 2 : 1, t: Math.random() * 6,
  }));
  const eggs: Egg[] = [0, 1, 2].map((i) => ({
    x: 650 + i * ((st.length - 1100) / 2), y: GROUND - 96, taken: false, power: i,
  }));
  return {
    phase: 'play', stage, x: 70, y: GROUND - 20, vx: 0, vy: 0, face: 1, grounded: true,
    hp: 3, lives, score, kills: 0, gems: 0, foes, eggs, spikes: st.spikes,
    length: st.length, punchCd: 0, punchT: 0, invuln: 0, starT: 0, speedT: 0,
    boss: stage === 2 ? { x: st.length - 260, hp: 14, max: 14, t: 0, vx: -70 } : null,
    msg: stage === 2 ? '🦊 Final stage — the Warp Bear guards the flag! Punch him 14 times!'
      : `🦊 Stage ${stage + 1} — run, jump, punch (X), smash eggs, reach the flag!`,
  };
}

export default function PsychoFox() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('psycho-fox');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(0, 0, 3); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, why: string) => {
    if (cur.invuln > 0 || cur.starT > 0) return;
    cur.hp--; cur.invuln = 1.4; sfx.hit();
    if (cur.hp > 0) { cur.msg = `💥 ${why} ${cur.hp} hearts left!`; sync(); return; }
    cur.lives--;
    if (cur.lives <= 0) {
      cur.phase = 'over';
      cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage + 1}, gems ${cur.gems}.`;
      submit(cur.score); sfx.over();
    } else {
      const again = fresh(cur.stage, cur.score, cur.lives);
      again.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — stage ${cur.stage + 1} again!`;
      sRef.current = again;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    cur.starT = Math.max(0, cur.starT - dt);
    cur.speedT = Math.max(0, cur.speedT - dt);
    cur.punchCd -= dt;
    cur.punchT = Math.max(0, cur.punchT - dt);
    const speed = cur.speedT > 0 ? 380 : 265;
    cur.vx = 0;
    if (keys.current.has('arrowleft') || keys.current.has('a')) { cur.vx = -speed; cur.face = -1; }
    if (keys.current.has('arrowright') || keys.current.has('d')) { cur.vx = speed; cur.face = 1; }
    if ((keys.current.has(' ') || keys.current.has('arrowup') || keys.current.has('w')) && cur.grounded) {
      cur.vy = -640; cur.grounded = false; sfx.click();
    }
    if ((keys.current.has('x') || keys.current.has('z')) && cur.punchCd <= 0) {
      cur.punchCd = 0.32; cur.punchT = 0.18; sfx.click();
      const px = cur.x + cur.face * 44;
      for (const f of cur.foes) {
        if (Math.abs(f.x - px) < 78 && Math.abs(f.y - cur.y) < 72) {
          f.hp--;
          if (f.hp <= 0) { f.x = -9999; cur.kills++; cur.score += 150; cur.gems++; cur.msg = '👊 Pow! +150 and a gem!'; sfx.eat(); }
          else { f.x += cur.face * 60; cur.msg = '👊 Hit! One more punch!'; }
        }
      }
      if (cur.boss && Math.abs(cur.boss.x - px) < 66) {
        cur.boss.hp--;
        cur.boss.x += cur.face * 26;
        cur.msg = `👊 Warp Bear hit! ${Math.max(0, cur.boss.hp)} punches to go!`;
        sfx.eat();
        if (cur.boss.hp <= 0) {
          cur.score += 2500; cur.kills++; cur.boss = null;
          cur.msg = '🏆 Warp Bear defeated! Run to the flag!';
          sfx.win();
        }
      }
    }
    cur.vy += 1550 * dt;
    cur.x = Math.max(30, Math.min(cur.length - 20, cur.x + cur.vx * dt));
    cur.y += cur.vy * dt;
    if (cur.y >= GROUND - 20) { cur.y = GROUND - 20; cur.vy = 0; cur.grounded = true; }
    for (const f of cur.foes) {
      if (f.x < -9000) continue;
      f.t += dt;
      f.x += f.vx * dt;
      if (f.kind === 0) f.y = GROUND - 74 + Math.sin(f.t * 3.2) * 22; // crow
      else if (f.kind === 1) f.y = GROUND - 18 - Math.abs(Math.sin(f.t * 4)) * 26; // frog hops
      else f.y = GROUND - 20;
      if (Math.abs(f.x - cur.x) > 520) f.vx = Math.sign(cur.x - f.x) * Math.abs(f.vx);
      if (Math.abs(f.x - cur.x) < 34 && Math.abs(f.y - cur.y) < 38) {
        if (cur.starT > 0) {
          f.x = -9999; cur.kills++; cur.score += 150; cur.gems++; sfx.eat();
        } else if (cur.vy > 160 && cur.y < f.y - 12) {
          f.hp--;
          cur.vy = -430;
          if (f.hp <= 0) { f.x = -9999; cur.kills++; cur.score += 150; cur.gems++; cur.msg = '🦶 Stomp! +150'; sfx.eat(); }
        } else { hurt(cur, 'Caught by a foe!'); return; }
      }
    }
    if (cur.boss) {
      const b = cur.boss;
      b.t += dt;
      b.x += b.vx * dt;
      if (b.x < cur.length - 620) b.vx = Math.abs(b.vx);
      if (b.x > cur.length - 140) b.vx = -Math.abs(b.vx);
      if (Math.abs(b.x - cur.x) < 52 && cur.y > GROUND - 90) { hurt(cur, 'Warp Bear swatted you!'); return; }
    }
    for (const e of cur.eggs) {
      if (!e.taken && Math.abs(e.x - cur.x) < 40 && Math.abs(e.y - cur.y) < 52) {
        e.taken = true; cur.score += 200;
        if (e.power === 0) { cur.speedT = 9; cur.msg = '🥚 Speed boots! Run fast for 9s!'; }
        else if (e.power === 1) { cur.starT = 7; cur.msg = '🥚 Invincible star! Run through foes for 7s!'; }
        else { cur.hp = Math.min(5, cur.hp + 1); cur.msg = '🥚 Extra heart!'; }
        sfx.score();
      }
    }
    if (cur.grounded && cur.spikes.some((sx) => Math.abs(sx - cur.x) < 26)) { hurt(cur, 'Spikes!'); return; }
    if (cur.x >= cur.length - 70) {
      if (cur.boss) { cur.msg = '🐻 The Warp Bear blocks the flag — defeat him first!'; cur.x = cur.length - 90; }
      else if (cur.stage >= 2) {
        cur.score += 1500; cur.phase = 'over';
        cur.msg = `🏆 You saved the forest! Final score ${cur.score}, gems ${cur.gems}.`;
        submit(cur.score); sfx.win();
        sync(); return;
      } else {
        const next = fresh(cur.stage + 1, cur.score + 1000, cur.lives);
        next.msg = `🏁 Stage ${cur.stage + 1} clear! +1000. ${next.msg}`;
        sRef.current = next;
        sfx.win();
        sync(); return;
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current;
    const cam = Math.max(0, Math.min(cur.length - W + 120, cur.x - 250));
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, cur.stage === 2 ? '#312e81' : '#38bdf8');
    sky.addColorStop(1, cur.stage === 2 ? '#7c3aed' : '#bae6fd');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '36px serif'; ctx.textAlign = 'center';
    ctx.fillText(cur.stage === 2 ? '🌙' : '☀️', W - 66, 54);
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 280 - cam * 0.3) % (W + 160) + W + 160) % (W + 160) - 80;
      ctx.beginPath(); ctx.ellipse(cx, 60 + (i % 3) * 30, 48, 15, 0, 0, Math.PI * 2); ctx.fill();
    }
    // trees
    ctx.font = '58px serif';
    for (let tx = 120; tx < cur.length; tx += 340) {
      const sx = tx - cam;
      if (sx > -70 && sx < W + 70) ctx.fillText('🌲', sx, GROUND + 6);
    }
    ctx.fillStyle = '#16a34a'; ctx.fillRect(0, GROUND, W, 18);
    ctx.fillStyle = '#78350f'; ctx.fillRect(0, GROUND + 18, W, H - GROUND - 18);
    ctx.font = '30px serif';
    for (const sxPos of cur.spikes) {
      const sx = sxPos - cam;
      if (sx > -50 && sx < W + 50) ctx.fillText('🔺🔺', sx, GROUND + 4);
    }
    for (const e of cur.eggs) {
      if (e.taken) continue;
      const sx = e.x - cam;
      if (sx > -50 && sx < W + 50) { ctx.font = '36px serif'; ctx.fillText('🥚', sx, e.y + 14); }
    }
    for (const f of cur.foes) {
      if (f.x < -9000) continue;
      const sx = f.x - cam;
      if (sx < -60 || sx > W + 60) continue;
      ctx.font = f.kind === 2 ? '44px serif' : '36px serif';
      ctx.fillText(['🐦‍⬛', '🐸', '🦔'][f.kind], sx, f.y + 14);
      if (f.hp === 1 && f.kind === 2) { ctx.font = '16px serif'; ctx.fillText('💥', sx + 18, f.y - 16); }
    }
    if (cur.boss) {
      const sx = cur.boss.x - cam;
      ctx.font = '84px serif'; ctx.fillText('🐻', sx, GROUND + 8);
      ctx.fillStyle = '#00000066'; ctx.fillRect(sx - 60, GROUND - 108, 120, 10);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(sx - 60, GROUND - 108, 120 * Math.max(0, cur.boss.hp / cur.boss.max), 10);
    }
    const fx = cur.length - 60 - cam;
    if (fx < W + 70) { ctx.font = '48px serif'; ctx.fillText('🏁', fx, GROUND - 26); }
    if (cur.phase !== 'over' && !(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      const sx = cur.x - cam;
      if (cur.starT > 0) {
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(sx, cur.y, 34, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.save();
      ctx.translate(sx, cur.y);
      ctx.scale(cur.face, 1);
      ctx.font = '44px serif'; ctx.fillText('🦊', 0, 16);
      if (cur.punchT > 0) { ctx.font = '30px serif'; ctx.fillText('👊', 42, 8); }
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    const pct = Math.min(100, Math.round((cur.x / cur.length) * 100));
    ctx.fillText(`Stage ${cur.stage + 1}/3 · ${pct}%${cur.starT > 0 ? ' · ⭐' : ''}${cur.speedT > 0 ? ' · 👟' : ''}`, 12, 22);
  };
  useEffect(() => { draw(); });
  const touchBtn = (label: string, key: string) => (
    <button type="button" className="btn-secondary !px-4" aria-label={label}
      onPointerDown={() => keys.current.add(key)} onPointerUp={() => keys.current.delete(key)} onPointerLeave={() => keys.current.delete(key)}>{label}</button>
  );
  const pct = Math.min(100, Math.round((s.x / s.length) * 100));
  return (
    <div data-testid="psycho-fox-board" data-phase={s.phase} data-progress={pct} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-lives={s.lives} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Best', best], ['Stage', `${s.stage + 1}/3`], ['Hearts', '❤️'.repeat(Math.max(0, s.hp))], ['Lives', s.lives], ['💎', s.gems]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Psycho Fox playfield" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {touchBtn('◀', 'arrowleft')}
        <button type="button" className="btn-primary !px-5" aria-label="Jump"
          onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')} onPointerLeave={() => keys.current.delete(' ')}>⬆ Jump</button>
        <button type="button" className="btn-secondary !px-4" aria-label="Punch"
          onPointerDown={() => keys.current.add('x')} onPointerUp={() => keys.current.delete('x')} onPointerLeave={() => keys.current.delete('x')}>👊 Punch</button>
        {touchBtn('▶', 'arrowright')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Space jump (stomp foes!) · X punch · eggs = speed / star / heart · beat the Warp Bear on stage 3.</p>
    </div>
  );
}
