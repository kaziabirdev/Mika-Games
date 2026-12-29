import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Gyromite: detective Stevenson runs and jumps through the city, shooting
// gangsters with his pistol (aim up/down!), popping dynamite for items,
// rescuing his daughter at the end of each stage. 24h deadline flavour.
const W = 720, H = 420, GROUND = 356, STAGE_LEN = 2600;
interface Enemy { x: number; y: number; vx: number; hp: number; kind: string; t: number }
interface Shot { x: number; y: number; vx: number; vy: number }
interface Item { x: number; y: number; kind: string; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'clear'; stage: number;
  x: number; y: number; vy: number; face: number; grounded: boolean;
  hp: number; score: number; kills: number; dynamite: number; cam: number; progress: number;
  enemies: Enemy[]; shots: Shot[]; items: Item[]; boss: Enemy | null; bossHp: number;
  keys: Set<string>; fireCd: number; invuln: number; msg: string;
}
function buildStage(stage: number): Partial<S> {
  const kinds = ['🐙', '🦑', '🐙', '🦀'];
  const enemies: Enemy[] = [];
  for (let i = 0; i < 10 + stage * 2; i++)
    enemies.push({ x: 430 + i * 205 + (i % 3) * 36, y: GROUND - 32, vx: -(30 + stage * 7), hp: i % 4 === 3 ? 3 : 1, kind: kinds[i % 4], t: i });
  const items: Item[] = [];
  for (let i = 0; i < 9; i++) items.push({ x: 340 + i * 260, y: GROUND - 120 - (i % 3) * 60, kind: '🧨', taken: false });
  return { enemies, items, boss: null, bossHp: 12 + stage * 5, cam: 0, x: 70, y: GROUND - 32, vy: 0, progress: 0 };
}
const fresh = (): S => ({ phase: 'ready', stage: 1, face: 1, grounded: true, hp: 5, score: 0, kills: 0,
  dynamite: 0, shots: [], keys: new Set(), fireCd: 0, invuln: 0,
  msg: '👨‍🔬 Professor Hector! The Smicks 🐙 are coming — run, jump and zap (Space; aim with ▲▼), grab dynamite 🧨 and defuse the bomb 💣!',
  x: 70, y: GROUND - 32, vy: 0, cam: 0, progress: 0, enemies: [], items: [], boss: null, bossHp: 17, ...buildStage(1) });

export default function Gyromite() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('gyromite'); const s = ref.current;
  const start = () => { const cur = ref.current; if (cur.phase === 'ready') { cur.phase = 'play'; sync(); } };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    const left = cur.keys.has('arrowleft') || cur.keys.has('a');
    const right = cur.keys.has('arrowright') || cur.keys.has('d');
    const vx = (right ? 250 : 0) - (left ? 250 : 0);
    if (vx) cur.face = Math.sign(vx);
    cur.x = Math.max(30, Math.min(STAGE_LEN + 500, cur.x + vx * dt));
    cur.vy += 1300 * dt; cur.y += cur.vy * dt;
    if (cur.y >= GROUND - 32) { cur.y = GROUND - 32; cur.vy = 0; cur.grounded = true; }
    cur.cam = Math.max(0, Math.min(STAGE_LEN - 200, cur.x - 260));
    cur.progress = Math.min(100, Math.round((cur.x / STAGE_LEN) * 100));
    cur.fireCd -= dt; cur.invuln -= dt;
    if ((cur.keys.has(' ') || cur.keys.has('x')) && cur.fireCd <= 0) {
      cur.fireCd = 0.24;
      const aim = (cur.keys.has('arrowup') || cur.keys.has('w')) ? -260 : (cur.keys.has('arrowdown') || cur.keys.has('s')) ? 260 : 0;
      cur.shots.push({ x: cur.x + cur.face * 26, y: cur.y - 8, vx: cur.face * 560, vy: aim });
      sfx.click();
    }
    if (!cur.boss && cur.x > STAGE_LEN - 120) {
      cur.boss = { x: STAGE_LEN + 250, y: GROUND - 44, vx: 0, hp: cur.bossHp, kind: '🦖', t: 0 };
      cur.msg = '🦖 The Smick king 🦖 guards the dynamite bomb 💣! Zap him!';
    }
    for (const sh of cur.shots) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
    cur.shots = cur.shots.filter((sh) => Math.abs(sh.x - cur.x) < 780 && sh.y > 0 && sh.y < H);
    const hitEnemy = (e: Enemy) => {
      for (const sh of cur.shots) {
        if (Math.abs(sh.x - e.x) < 34 && Math.abs(sh.y - e.y) < 42) {
          sh.x = -9999; e.hp--; sfx.hit();
          if (e.hp <= 0) { cur.kills++; cur.score += e.kind === '🦖' ? 2000 : 150; sfx.score(); }
          return;
        }
      }
    };
    const hurt = () => {
      if (cur.invuln > 0) return;
      cur.hp--; cur.invuln = 1.1; sfx.hit();
      cur.msg = `💥 Hit! ${cur.hp} health left.`;
      if (cur.hp <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); cur.msg = `☠️ Professor Hector is down in stage ${cur.stage}. Score ${cur.score}.`; }
    };
    for (const e of cur.enemies) {
      e.t += dt; e.x += e.vx * dt;
      hitEnemy(e);
      if (e.hp > 0 && Math.abs(e.x - cur.x) < 32 && Math.abs(e.y - cur.y) < 40) hurt();
    }
    cur.enemies = cur.enemies.filter((e) => e.hp > 0);
    if (cur.boss) {
      const b = cur.boss; b.t += dt;
      b.x += Math.sign(cur.x - b.x) * 42 * dt;
      hitEnemy(b);
      if (b.hp > 0 && Math.abs(b.x - cur.x) < 44 && Math.abs(b.y - cur.y) < 50) hurt();
      if (b.hp <= 0) {
        cur.boss = null; cur.phase = 'clear'; submit(cur.score); sfx.win();
        cur.msg = `🏆 Smick king down — bomb defused! Stage ${cur.stage} clear, score ${cur.score}.`;
      }
    }
    for (const it of cur.items) {
      // dynamite can be shot or touched
      if (!it.taken) {
        for (const sh of cur.shots) if (Math.abs(sh.x - it.x) < 30 && Math.abs(sh.y - it.y) < 34) { sh.x = -9999; it.taken = true; }
        if (Math.abs(it.x - cur.x) < 34 && Math.abs(it.y - cur.y) < 44) it.taken = true;
        if (it.taken) { cur.dynamite++; cur.score += 200; if (cur.dynamite % 4 === 0) { cur.hp = Math.min(6, cur.hp + 1); cur.msg = '🧨 Dynamite bonus: +1 health!'; } sfx.eat(); }
      }
    }
    submit(cur.score); draw(); sync();
  });
  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#f59e0b'); grad.addColorStop(0.6, '#fde68a'); grad.addColorStop(1, '#fef3c7');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '54px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 7; i++) ctx.fillText(i % 2 ? '🏢' : '🏬', ((i * 330 - cur.cam * 0.4) % (W + 220) + W + 220) % (W + 220) - 110, GROUND - 40);
    ctx.fillStyle = '#44403c'; ctx.fillRect(0, GROUND + 22, W, H - GROUND);
    ctx.fillStyle = '#facc15';
    for (let i = 0; i < 10; i++) ctx.fillRect(((i * 110 - cur.cam) % (W + 110) + W + 110) % (W + 110) - 55, GROUND + 44, 54, 6);
    for (const it of cur.items) if (!it.taken) { ctx.font = '34px system-ui'; ctx.fillText('🧨', it.x - cur.cam, it.y); }
    ctx.font = '40px system-ui';
    for (const e of cur.enemies) ctx.fillText(e.kind, e.x - cur.cam, e.y + 14);
    if (cur.boss) {
      ctx.font = '64px system-ui'; ctx.fillText('🦖', cur.boss.x - cur.cam, cur.boss.y + 22);
      ctx.font = '40px system-ui'; ctx.fillText('💣', cur.boss.x - cur.cam + 64, cur.boss.y + 16);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(W / 2 - 160, 14, 320 * Math.max(0, cur.boss.hp / cur.bossHp), 12);
      ctx.strokeStyle = '#fff'; ctx.strokeRect(W / 2 - 160, 14, 320, 12);
    }
    ctx.font = '20px system-ui';
    for (const sh of cur.shots) ctx.fillText('•', sh.x - cur.cam, sh.y);
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 10) % 2)) {
      ctx.font = '48px system-ui';
      ctx.fillText('👨‍🔬', cur.x - cur.cam, cur.y + 16);
    }
    ctx.fillStyle = '#451a03'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · ${cur.progress}% · ⏰ 24h deadline`, 14, 26);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const jump = (cur: S) => { if (cur.phase === 'play' && cur.grounded) { cur.vy = -600; cur.grounded = false; sfx.click(); } };
  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    if ((k === 'z' || k === 'c') && !e.repeat) jump(cur);
    cur.keys.add(k);
    if (k === ' ' && cur.phase === 'ready') start();
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const touch = (k: string, down: boolean) => {
    const cur = ref.current;
    if (down && k === 'z') jump(cur);
    if (down) cur.keys.add(k); else cur.keys.delete(k);
  };

  return (
    <div data-testid="gyromite-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills}
      data-progress={s.progress} data-hp={s.hp} data-dynamite={s.dynamite} data-stage={s.stage}>
      <Hud items={[['Stage', s.stage], ['Score', s.score], ['Kills', s.kills], ['Dynamite', s.dynamite], ['Health', '❤️'.repeat(Math.max(0, s.hp))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Gyromite laboratory stage" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>▶ Start the rescue</button>}
        {s.phase === 'clear' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; cur.stage++; Object.assign(cur, buildStage(cur.stage)); cur.hp = 5; cur.phase = 'play'; cur.msg = `Stage ${cur.stage} — more Smicks!`; sync(); }}>Stage {s.stage + 1} ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); ref.current.phase = 'play'; sync(); }}>Try again ▶</button>}
        {[['◀', 'arrowleft'], ['▶', 'arrowright'], ['▲ Jump', 'z'], ['🔫 Shoot', ' ']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => touch(k, true)} onPointerUp={() => touch(k, false)} onPointerLeave={() => touch(k, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Z jump · Space shoot (hold ▲/▼ to aim) · grab 🧨 dynamite · defuse 💣, zap the Smick king 🦖</p>
    </div>
  );
}
