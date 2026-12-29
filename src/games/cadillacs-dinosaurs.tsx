import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Cadillacs and Dinosaurs: Jack, Hannah, Mustapha and Mess brawl
// through poachers and raptors in the Xenozoic jungle. Level up,
// feast and bring down the T. rex at each stage gate.
const W = 720, H = 420, GROUND = 352;
const HEROES = [
  { name: 'Jack Tenrec', face: '🦖', hp: 10, dmg: 3, speed: 245 },
  { name: 'Hannah Dundee', face: '🌿', hp: 9, dmg: 2, speed: 270 },
  { name: 'Mustapha Cairo', face: '🔧', hp: 9, dmg: 3, speed: 260 },
  { name: 'Mess O’Bradovich', face: '💪', hp: 12, dmg: 4, speed: 220 },
];
interface Enemy { x: number; y: number; hp: number; kind: string; t: number }
interface Item { x: number; y: number; kind: string; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'clear'; stage: number; hero: number;
  x: number; y: number; vy: number; face: number; hp: number; level: number; xp: number;
  score: number; kills: number; cam: number; enemies: Enemy[]; items: Item[];
  boss: Enemy | null; bossHp: number; keys: Set<string>; atkCd: number; invuln: number;
  msg: string; progress: number; swing: number;
}
const STAGE_LEN = 2600;
function buildStage(stage: number): Partial<S> {
  const kinds = ['🦹', '🦎', '🥷', '🦖'];
  const enemies: Enemy[] = [];
  for (let i = 0; i < 11 + stage * 2; i++) {
    enemies.push({ x: 430 + i * 195 + (i % 3) * 36, y: GROUND - (i % 3) * 26, hp: i % 4 === 3 ? 5 : 2, kind: kinds[i % 4], t: i * 0.7 });
  }
  const items: Item[] = [];
  for (let i = 0; i < 9; i++) items.push({ x: 360 + i * 260, y: GROUND - (i % 3) * 30, kind: i % 3 === 0 ? '🍗' : i % 3 === 1 ? '💰' : '💎', taken: false });
  return { enemies, items, boss: null, bossHp: 26 + stage * 10, cam: 0, x: 70, y: GROUND, vy: 0, progress: 0 };
}
const fresh = (): S => ({ phase: 'ready', stage: 1, hero: 0, face: 1, hp: 8, level: 1, xp: 0,
  score: 0, kills: 0, keys: new Set(), atkCd: 0, invuln: 0, swing: 0,
  msg: '🦖 Choose your hero, then brawl through poachers and raptors to face the T. rex!',
  x: 70, y: GROUND, vy: 0, cam: 0, enemies: [], items: [], boss: null, bossHp: 36, progress: 0, ...buildStage(1) });

export default function CadillacsDinosaurs() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('cadillacs-dinosaurs'); const s = ref.current;

  const start = (hero: number) => {
    const cur = ref.current;
    cur.hero = hero; cur.hp = HEROES[hero].hp; cur.phase = 'play';
    cur.msg = `${HEROES[hero].face} ${HEROES[hero].name} ready! Attack with Space, jump with W. The Cadillac waits beyond the jungle!`;
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current; const hero = HEROES[cur.hero];
    const left = cur.keys.has('arrowleft') || cur.keys.has('a');
    const right = cur.keys.has('arrowright') || cur.keys.has('d');
    const up = cur.keys.has('arrowup');
    const down = cur.keys.has('arrowdown');
    const vx = ((right ? 1 : 0) - (left ? 1 : 0)) * hero.speed;
    if (vx) cur.face = Math.sign(vx);
    cur.x = Math.max(30, Math.min(STAGE_LEN + 500, cur.x + vx * dt));
    if (cur.y >= GROUND - 56 && cur.y <= GROUND) {
      if (up) cur.y = Math.max(GROUND - 56, cur.y - 150 * dt);
      if (down) cur.y = Math.min(GROUND, cur.y + 150 * dt);
    }
    if (cur.vy !== 0 || cur.y < GROUND - 56) {
      cur.vy += 1400 * dt; cur.y += cur.vy * dt;
      if (cur.y >= GROUND) { cur.y = GROUND; cur.vy = 0; }
    }
    cur.cam = Math.max(0, Math.min(STAGE_LEN - 200, cur.x - 260));
    cur.progress = Math.min(100, Math.round((cur.x / STAGE_LEN) * 100));
    cur.atkCd -= dt; cur.invuln -= dt; cur.swing = Math.max(0, cur.swing - dt);
    const attacking = (cur.keys.has(' ') || cur.keys.has('x')) && cur.atkCd <= 0;
    if (attacking) { cur.atkCd = 0.34; cur.swing = 0.18; sfx.click(); }
    if (!cur.boss && cur.x > STAGE_LEN - 120) {
      cur.boss = { x: STAGE_LEN + 280, y: GROUND - 20, hp: cur.bossHp, kind: '🦖', t: 0 };
      cur.msg = '🦖 A T. rex crashes through the trees! Bring it down!';
    }
    const strike = (e: Enemy) => {
      if (!attacking) return;
      const dx = (e.x - cur.x) * cur.face;
      if (dx > -10 && dx < 86 && Math.abs(e.y - cur.y) < 64) {
        e.hp -= hero.dmg + Math.floor(cur.level / 3); sfx.hit();
        if (e.hp <= 0) {
          cur.kills++; cur.xp += e.kind === '🦖' ? 60 : 12;
          cur.score += e.kind === '🦖' ? 3000 : 200; sfx.score();
          if (cur.xp >= cur.level * 60) { cur.level++; cur.hp = Math.min(hero.hp + cur.level, cur.hp + 3); cur.msg = `⬆️ Level ${cur.level}! Power grows, health restored!`; sfx.win(); }
        }
      }
    };
    for (const e of cur.enemies) {
      e.t += dt;
      const dx = cur.x - e.x;
      if (Math.abs(dx) < 460) e.x += Math.sign(dx) * (52 + cur.stage * 5) * dt;
      e.y += Math.sign(cur.y - e.y) * 34 * dt;
      strike(e);
      if (e.hp > 0 && cur.invuln <= 0 && Math.abs(e.x - cur.x) < 36 && Math.abs(e.y - cur.y) < 46) {
        cur.hp--; cur.invuln = 1.0; sfx.hit();
        cur.msg = `💥 Struck! ${cur.hp} health left.`;
        if (cur.hp <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); cur.msg = `☠️ ${hero.name} falls in the jungle, stage ${cur.stage}. Score ${cur.score}.`; }
      }
    }
    cur.enemies = cur.enemies.filter((e) => e.hp > 0);
    if (cur.boss) {
      const b = cur.boss; b.t += dt;
      b.x += Math.sign(cur.x - b.x) * 44 * dt;
      b.y = GROUND - 20 + Math.sin(b.t * 1.4) * 30;
      strike(b);
      if (b.hp > 0 && cur.invuln <= 0 && Math.abs(b.x - cur.x) < 62 && Math.abs(b.y - cur.y) < 66) {
        cur.hp -= 2; cur.invuln = 1.1; sfx.hit();
        if (cur.hp <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); }
      }
      if (b.hp <= 0) {
        cur.boss = null; cur.phase = 'clear'; submit(cur.score); sfx.win();
        cur.msg = `🏆 T. rex down — the jungle is safe again! Stage ${cur.stage} clear at level ${cur.level}. Score ${cur.score}.`;
      }
    }
    for (const it of cur.items) {
      if (!it.taken && Math.abs(it.x - cur.x) < 36 && Math.abs(it.y - cur.y) < 50) {
        it.taken = true;
        if (it.kind === '🍗') { cur.hp = Math.min(hero.hp + cur.level, cur.hp + 3); cur.msg = '🍗 Feast! Health restored.'; }
        else cur.score += it.kind === '💎' ? 500 : 250;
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
    grad.addColorStop(0, '#052e16'); grad.addColorStop(0.65, '#166534'); grad.addColorStop(1, '#14532d');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '46px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 7; i++) ctx.fillText(i % 2 ? '🌴' : '🌿', ((i * 330 - cur.cam * 0.35) % (W + 200) + W + 200) % (W + 200) - 100, GROUND - 62);
    ctx.fillStyle = '#365314'; ctx.fillRect(0, GROUND + 26, W, H - GROUND);
    ctx.fillStyle = '#65a30d'; ctx.fillRect(0, GROUND + 26, W, 7);
    for (const it of cur.items) if (!it.taken) { ctx.font = '30px system-ui'; ctx.fillText(it.kind, it.x - cur.cam, it.y + 10); }
    ctx.font = '40px system-ui';
    for (const e of cur.enemies) ctx.fillText(e.kind, e.x - cur.cam, e.y + 14);
    if (cur.boss) { ctx.font = '98px system-ui'; ctx.fillText('🦖', cur.boss.x - cur.cam, cur.boss.y + 36);
      ctx.fillStyle = '#ef4444'; ctx.fillRect(W / 2 - 160, 14, 320 * Math.max(0, cur.boss.hp / cur.bossHp), 12);
      ctx.strokeStyle = '#fff'; ctx.strokeRect(W / 2 - 160, 14, 320, 12); }
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 10) % 2)) {
      ctx.font = '48px system-ui';
      ctx.fillText(HEROES[cur.hero].face, cur.x - cur.cam, cur.y + 16);
      if (cur.swing > 0) { ctx.font = '36px system-ui'; ctx.fillText('💥', cur.x - cur.cam + cur.face * 52, cur.y - 6); }
    }
    ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${cur.stage} · Lv ${cur.level} · ${cur.progress}%`, 14, 26);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    if (k === 'w' && cur.phase === 'play' && cur.vy === 0 && cur.y >= GROUND - 56 && !e.repeat) { cur.vy = -620; sfx.click(); }
    cur.keys.add(k);
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const touch = (k: string, down: boolean) => {
    const cur = ref.current;
    if (down && k === 'w' && cur.phase === 'play' && cur.vy === 0) cur.vy = -620;
    if (down) cur.keys.add(k); else cur.keys.delete(k);
  };

  return (
    <div data-testid="cadillacs-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills}
      data-progress={s.progress} data-hp={s.hp} data-level={s.level} data-stage={s.stage}>
      <Hud items={[['Stage', s.stage], ['Hero', HEROES[s.hero].name], ['Level', s.level], ['Score', s.score], ['Kills', s.kills], ['Health', '❤️'.repeat(Math.max(0, s.hp))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-neutral-100 px-4 py-2 text-sm font-medium dark:bg-neutral-800/60" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Cadillacs and Dinosaurs stage" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'ready' && HEROES.map((h, i) => (
          <button key={h.name} type="button" className="btn-primary !px-5 !py-3" onClick={() => start(i)}>{h.face} {h.name}</button>
        ))}
        {s.phase === 'clear' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; cur.stage++; Object.assign(cur, buildStage(cur.stage)); cur.hp = HEROES[cur.hero].hp + cur.level; cur.phase = 'play'; cur.msg = `Stage ${cur.stage} — deeper into the jungle!`; sync(); }}>Stage {s.stage + 1} ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Choose hero again ▶</button>}
        {[['◀', 'arrowleft'], ['▶', 'arrowright'], ['▲▼ Lane', 'arrowup'], ['W Jump', 'w'], ['⚔️ Attack', ' ']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => touch(k, true)} onPointerUp={() => touch(k, false)} onPointerLeave={() => touch(k, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · ▲ ▼ change lane · W jump · Space punch · level up, grab 🍗💰💎 · defeat 🦖 the T. rex</p>
    </div>
  );
}
