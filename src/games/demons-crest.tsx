import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Demon's Crest: Firebrand the gargoyle — run, double-jump and GLIDE (hold
// jump while falling), spit fireballs, collect the six crests, defeat the
// dragon Phalanx at each stage gate. Headbutt statues for health.
const W = 720, H = 420, GROUND = 356;
interface Enemy { x: number; y: number; vx: number; hp: number; kind: string; t: number }
interface Shot { x: number; y: number; vx: number }
interface Item { x: number; y: number; kind: string; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'clear'; stage: number;
  x: number; y: number; vx: number; vy: number; face: number; jumps: number; gliding: boolean;
  hp: number; maxHp: number; score: number; kills: number; crests: number; cam: number;
  enemies: Enemy[]; shots: Shot[]; items: Item[]; boss: Enemy | null; bossHp: number;
  keys: Set<string>; fireCd: number; invuln: number; msg: string; progress: number;
}
const STAGE_LEN = 2600;
function buildStage(stage: number): Partial<S> {
  const kinds = ['👺', '🦇', '💀', '👹'];
  const enemies: Enemy[] = [];
  for (let i = 0; i < 10 + stage * 2; i++) {
    const x = 420 + i * 210 + (i % 3) * 40;
    enemies.push({ x, y: i % 3 === 1 ? GROUND - 130 : GROUND - 34, vx: -(26 + stage * 6), hp: i % 4 === 3 ? 3 : 1, kind: kinds[i % 4], t: i });
  }
  const items: Item[] = [];
  for (let i = 0; i < 8; i++) items.push({ x: 350 + i * 280, y: GROUND - 90 - (i % 3) * 55, kind: i % 3 === 0 ? '❤️' : '🔮', taken: false });
  items.push({ x: 1500, y: GROUND - 210, kind: '🏵️', taken: false }); // crest
  return { enemies, items, boss: null, bossHp: 14 + stage * 6, cam: 0, x: 70, y: GROUND - 34, vx: 0, vy: 0, progress: 0 };
}
const fresh = (): S => ({ phase: 'ready', stage: 1, face: 1, jumps: 0, gliding: false, hp: 6, maxHp: 6,
  score: 0, kills: 0, crests: 0, shots: [], keys: new Set(), fireCd: 0, invuln: 0,
  msg: '🦇 Firebrand awakens! Run, double-jump, hold jump to glide, spit fire (Space). Collect crests 🏵️, slay Phalanx 🐲!',
  x: 70, y: GROUND - 34, vx: 0, vy: 0, cam: 0, enemies: [], items: [], boss: null, bossHp: 20, progress: 0, ...buildStage(1) });

export default function DemonsCrest() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('demons-crest'); const s = ref.current;

  const start = () => { const cur = ref.current; if (cur.phase === 'ready') { cur.phase = 'play'; sync(); } };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    const left = cur.keys.has('arrowleft') || cur.keys.has('a');
    const right = cur.keys.has('arrowright') || cur.keys.has('d');
    const jumpHeld = cur.keys.has('w') || cur.keys.has('arrowup');
    cur.vx = (right ? 235 : 0) - (left ? 235 : 0);
    if (cur.vx) cur.face = Math.sign(cur.vx);
    cur.x = Math.max(30, Math.min(STAGE_LEN + 500, cur.x + cur.vx * dt));
    cur.vy += 1250 * dt;
    cur.gliding = false;
    if (jumpHeld && cur.vy > 60 && cur.y < GROUND - 40) { cur.vy = 62; cur.gliding = true; }
    cur.y += cur.vy * dt;
    if (cur.y >= GROUND - 34) { cur.y = GROUND - 34; cur.vy = 0; cur.jumps = 0; }
    cur.cam = Math.max(0, Math.min(STAGE_LEN - 200, cur.x - 260));
    cur.progress = Math.min(100, Math.round((cur.x / STAGE_LEN) * 100));
    cur.fireCd -= dt; cur.invuln -= dt;
    if ((cur.keys.has(' ') || cur.keys.has('x')) && cur.fireCd <= 0) {
      cur.fireCd = 0.26;
      cur.shots.push({ x: cur.x + cur.face * 26, y: cur.y - 6, vx: cur.face * 520 });
      sfx.click();
    }
    if (!cur.boss && cur.x > STAGE_LEN - 120) {
      cur.boss = { x: STAGE_LEN + 260, y: GROUND - 90, vx: 0, hp: cur.bossHp, kind: '🐲', t: 0 };
      cur.msg = '🐲 PHALANX the dragon blocks the gate! Burn him down!';
    }
    for (const sh of cur.shots) sh.x += sh.vx * dt;
    cur.shots = cur.shots.filter((sh) => Math.abs(sh.x - cur.x) < 760);
    const hitEnemy = (e: Enemy) => {
      for (const sh of cur.shots) {
        if (Math.abs(sh.x - e.x) < 34 && Math.abs(sh.y - e.y) < 40) {
          sh.x = -9999; e.hp--; sfx.hit();
          if (e.hp <= 0) { cur.kills++; cur.score += e.kind === '🐲' ? 2000 : 150; sfx.score(); }
          return;
        }
      }
    };
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === '🦇') { e.x += Math.sin(e.t * 2.2) * 46 * dt; e.y += Math.cos(e.t * 3.1) * 38 * dt; }
      else e.x += e.vx * dt;
      hitEnemy(e);
      if (e.hp > 0 && cur.invuln <= 0 && Math.abs(e.x - cur.x) < 32 && Math.abs(e.y - cur.y) < 40) {
        cur.hp--; cur.invuln = 1.1; sfx.hit();
        cur.msg = `💥 Hit! ${cur.hp} health left.`;
        if (cur.hp <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); cur.msg = `☠️ Firebrand falls in stage ${cur.stage}. Score ${cur.score}.`; }
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.hp > 0);
    if (cur.boss) {
      const b = cur.boss; b.t += dt;
      b.y = GROUND - 90 + Math.sin(b.t * 1.6) * 46;
      b.x += Math.sign(cur.x - b.x) * 34 * dt;
      hitEnemy(b);
      if (b.hp > 0 && cur.invuln <= 0 && Math.abs(b.x - cur.x) < 52 && Math.abs(b.y - cur.y) < 58) {
        cur.hp--; cur.invuln = 1.1; sfx.hit();
        if (cur.hp <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
      }
      if (b.hp <= 0) {
        cur.boss = null; cur.phase = 'clear'; submit(cur.score); sfx.win();
        cur.msg = `🏆 Phalanx slain! Stage ${cur.stage} clear with ${cur.crests} crest(s). Score ${cur.score}.`;
      }
    }
    for (const it of cur.items) {
      if (!it.taken && Math.abs(it.x - cur.x) < 34 && Math.abs(it.y - cur.y) < 44) {
        it.taken = true;
        if (it.kind === '❤️') { cur.hp = Math.min(cur.maxHp, cur.hp + 2); cur.msg = '❤️ Health restored!'; }
        else if (it.kind === '🏵️') { cur.crests++; cur.score += 1000; cur.msg = `🏵️ Crest of power claimed! (${cur.crests}/6) +1000`; sfx.win(); }
        else { cur.score += 100; }
        sfx.eat();
      }
    }
    submit(cur.score);
    draw(); sync();
  });
  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1e1b4b'); grad.addColorStop(0.7, '#4c1d95'); grad.addColorStop(1, '#831843');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '44px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 7; i++) ctx.fillText('🏰', ((i * 340 - cur.cam * 0.35) % (W + 200) + W + 200) % (W + 200) - 100, GROUND - 66);
    ctx.fillStyle = '#292524'; ctx.fillRect(0, GROUND + 22, W, H - GROUND);
    ctx.fillStyle = '#57534e'; ctx.fillRect(0, GROUND + 22, W, 8);
    for (const it of cur.items) if (!it.taken) { ctx.font = '30px system-ui'; ctx.fillText(it.kind, it.x - cur.cam, it.y); }
    ctx.font = '38px system-ui';
    for (const e of cur.enemies) ctx.fillText(e.kind, e.x - cur.cam, e.y + 14);
    if (cur.boss) { ctx.font = '92px system-ui'; ctx.fillText('🐲', cur.boss.x - cur.cam, cur.boss.y + 34);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(W / 2 - 160, 14, 320 * Math.max(0, cur.boss.hp / cur.bossHp), 12);
      ctx.strokeStyle = '#fff'; ctx.strokeRect(W / 2 - 160, 14, 320, 12); }
    for (const sh of cur.shots) { ctx.font = '24px system-ui'; ctx.fillText('🔥', sh.x - cur.cam, sh.y + 8); }
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 10) % 2)) {
      ctx.font = '46px system-ui';
      ctx.fillText(cur.gliding ? '🦇' : '😈', cur.x - cur.cam, cur.y + 16);
    }
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · ${cur.progress}%`, 14, 26);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', ' '].includes(k)) e.preventDefault();
    if ((k === 'w' || k === 'arrowup') && cur.phase === 'play' && cur.jumps < 2 && !e.repeat) {
      cur.vy = -560; cur.jumps++; sfx.click();
    }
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
    if (down && (k === 'w') && cur.phase === 'play' && cur.jumps < 2) { cur.vy = -560; cur.jumps++; }
    if (down) cur.keys.add(k); else cur.keys.delete(k);
  };

  return (
    <div data-testid="demons-crest-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills}
      data-progress={s.progress} data-hp={s.hp} data-crests={s.crests} data-stage={s.stage}>
      <Hud items={[['Stage', s.stage], ['Score', s.score], ['Kills', s.kills], ['Crests', `${s.crests}/6`], ['Health', '❤️'.repeat(Math.max(0, s.hp))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Demon's Crest stage" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>▶ Begin the hunt</button>}
        {s.phase === 'clear' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; cur.stage++; Object.assign(cur, buildStage(cur.stage)); cur.hp = cur.maxHp; cur.phase = 'play'; cur.msg = `Stage ${cur.stage} — deeper into the demon realm!`; sync(); }}>Stage {s.stage + 1} ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); ref.current.phase = 'play'; sync(); }}>Rise again ▶</button>}
        {[['◀', 'arrowleft'], ['▶', 'arrowright'], ['▲ Jump/glide', 'w'], ['🔥 Fire', ' ']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => touch(k, true)} onPointerUp={() => touch(k, false)} onPointerLeave={() => touch(k, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · W double-jump, hold W falling to glide 🦇 · Space fireballs · find the 🏵️ crest · slay 🐲 Phalanx</p>
    </div>
  );
}
