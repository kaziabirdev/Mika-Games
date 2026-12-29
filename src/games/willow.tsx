import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Willow: Nelwyn sorcerer platformer — throw magic acorns through three
// stages of trolls, death dogs and bats, collect acorns and crystals, and
// defeat Queen the champion of Bavmorda guarding each gate to save Elora Danan.
const W = 720, H = 440, GY = 392;
interface Plat { x: number; y: number; w: number }
interface Enemy { x: number; y: number; vx: number; hp: number; kind: 'slime' | 'bat' | 'skeleton' | 'wizard'; t: number; baseY: number }
interface Pickup { x: number; y: number; kind: 'gold' | 'gem' | 'heart' | 'power'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'win'; x: number; y: number; vx: number; vy: number; face: number;
  hp: number; lives: number; score: number; gold: number; kills: number; stage: number; cam: number;
  plats: Plat[]; enemies: Enemy[]; pickups: Pickup[]; shots: { x: number; y: number; vx: number }[];
  gateX: number; bossDead: boolean; power: number; invuln: number; msg: string; progress: number;
}
const STAGE_LEN = 2600;
function buildStage(stage: number): Pick<S, 'plats' | 'enemies' | 'pickups' | 'gateX'> {
  const plats: Plat[] = [];
  for (let i = 0; i < 16; i++) plats.push({ x: 180 + i * 150 + (i % 3) * 24, y: GY - 84 - (i % 4) * 52, w: 104 });
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['slime', 'bat', 'skeleton'];
  for (let i = 0; i < 9 + stage * 2; i++) {
    const kind = kinds[i % 3];
    const x = 420 + i * 215;
    enemies.push({ x, y: kind === 'bat' ? GY - 170 : GY - 34, vx: kind === 'slime' ? 34 : kind === 'skeleton' ? 52 : 66, hp: kind === 'skeleton' ? 3 : 2, kind, t: Math.random() * 6, baseY: kind === 'bat' ? GY - 170 : GY - 34 });
  }
  enemies.push({ x: STAGE_LEN - 260, y: GY - 120, vx: 46, hp: 10 + stage * 5, kind: 'wizard', t: 0, baseY: GY - 120 });
  const pickups: Pickup[] = [];
  for (let i = 0; i < 14; i++) pickups.push({ x: 240 + i * 165, y: GY - 120 - (i % 4) * 52, kind: i % 5 === 4 ? 'gem' : 'gold', taken: false });
  pickups.push({ x: 1250, y: GY - 210, kind: 'heart', taken: false });
  pickups.push({ x: 1900, y: GY - 160, kind: 'power', taken: false });
  return { plats, enemies, pickups, gateX: STAGE_LEN - 90 };
}
const fresh = (stage = 1, score = 0, lives = 3): S => ({
  phase: 'play', x: 60, y: GY - 40, vx: 0, vy: 0, face: 1, hp: 5, lives, score, gold: 0, kills: 0,
  stage, cam: 0, ...buildStage(stage), shots: [], bossDead: false, power: 1, invuln: 0,
  msg: `🌿 Willow stage ${stage}: magic acorns with Space, collect acorns, slay the champion, reach the gate!`, progress: 0,
});

export default function Willow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('willow');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      keys.current.add(e.key.toLowerCase());
      if ((e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') && !e.repeat) jumpQ.current = true;
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    const left = keys.current.has('arrowleft') || keys.current.has('a');
    const right = keys.current.has('arrowright') || keys.current.has('d');
    cur.vx = (right ? 235 : 0) - (left ? 235 : 0);
    if (cur.vx) cur.face = Math.sign(cur.vx);
    const onGround = cur.y >= GY - 40 || cur.plats.some((p) => Math.abs(cur.y + 40 - p.y) < 8 && cur.x > p.x - 14 && cur.x < p.x + p.w + 14);
    if (jumpQ.current && onGround) { cur.vy = -560; sfx.click(); }
    jumpQ.current = false;
    cur.vy += 1450 * dt;
    const prevBottom = cur.y + 40;
    cur.x = Math.max(24, Math.min(STAGE_LEN - 30, cur.x + cur.vx * dt));
    cur.y += cur.vy * dt;
    if (cur.vy >= 0) {
      for (const p of cur.plats) {
        if (cur.x > p.x - 14 && cur.x < p.x + p.w + 14 && prevBottom <= p.y + 6 && cur.y + 40 >= p.y) { cur.y = p.y - 40; cur.vy = 0; }
      }
    }
    if (cur.y > GY - 40) { cur.y = GY - 40; cur.vy = 0; }
    cur.cam = Math.max(0, Math.min(STAGE_LEN - W, cur.x - W * 0.38));
    cur.progress = Math.round(cur.x / STAGE_LEN * 100);
    cur.invuln = Math.max(0, cur.invuln - dt);
    // fireballs
    if ((keys.current.has(' ') || keys.current.has('z')) && (cur.shots.length === 0 || Math.abs(cur.shots[cur.shots.length - 1].x - cur.x) > 92)) {
      for (let i = 0; i < cur.power; i++) cur.shots.push({ x: cur.x + cur.face * 24, y: cur.y + 20 + (i - (cur.power - 1) / 2) * 16, vx: cur.face * 520 });
      sfx.click();
    }
    cur.shots = cur.shots.filter((sh) => Math.abs((sh.x += sh.vx * dt) - cur.x) < 760);
    // enemies
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === 'bat') { e.x += Math.sin(e.t * 1.7) * 55 * dt - 24 * dt; e.y = e.baseY + Math.sin(e.t * 3.2) * 34; }
      else if (e.kind === 'wizard') {
        e.y = e.baseY + Math.sin(e.t * 1.9) * 46;
        e.x += (cur.x > e.x ? 1 : -1) * 30 * dt;
        e.x = Math.max(STAGE_LEN - 560, Math.min(STAGE_LEN - 150, e.x));
      } else {
        e.x += e.vx * dt;
        if (Math.abs(e.x - cur.x) > 340 || e.x < 120 || e.x > STAGE_LEN - 160) e.vx = (cur.x > e.x ? 1 : -1) * Math.abs(e.vx);
        e.y = GY - 34;
      }
    }
    // shots vs enemies
    const deadShots = new Set<number>();
    cur.shots.forEach((sh, si) => {
      const ei = cur.enemies.findIndex((e) => Math.abs(e.x - sh.x) < 40 && Math.abs(e.y + 16 - sh.y) < 46);
      if (ei < 0) return;
      deadShots.add(si);
      const e = cur.enemies[ei];
      e.hp--; sfx.eat();
      if (e.hp <= 0) {
        cur.kills++;
        cur.score += e.kind === 'wizard' ? 1000 : e.kind === 'skeleton' ? 200 : 100;
        if (e.kind === 'wizard') { cur.bossDead = true; cur.msg = '👑💥 Champion slain! The gate is open — run through!'; sfx.win(); }
        else cur.msg = `${e.kind === 'slime' ? '🧌' : e.kind === 'bat' ? '🦇' : '🐺'} Defeated! +${e.kind === 'skeleton' ? 200 : 100}`;
        cur.enemies.splice(ei, 1);
      }
    });
    cur.shots = cur.shots.filter((_, i) => !deadShots.has(i));
    // pickups
    for (const p of cur.pickups) {
      if (p.taken || Math.abs(p.x - cur.x) > 34 || Math.abs(p.y - (cur.y + 20)) > 44) continue;
      p.taken = true;
      if (p.kind === 'gold') { cur.gold++; cur.score += 50; cur.msg = '🌰 Magic acorn +50'; }
      else if (p.kind === 'gem') { cur.score += 250; cur.msg = '🔮 Crystal +250!'; }
      else if (p.kind === 'heart') { cur.hp = Math.min(5, cur.hp + 2); cur.msg = '❤️ Healed +2'; }
      else { cur.power = Math.min(3, cur.power + 1); cur.msg = `🔥 Fireball power ${cur.power}!`; }
      sfx.score();
    }
    // enemy contact
    if (cur.invuln <= 0 && cur.enemies.some((e) => Math.abs(e.x - cur.x) < 32 && Math.abs(e.y - cur.y) < 44)) {
      cur.hp--; cur.invuln = 1.2; sfx.hit();
      if (cur.hp <= 0) {
        cur.lives--;
        if (cur.lives <= 0) {
          cur.phase = 'over'; cur.msg = `💀 Game over on stage ${cur.stage} — score ${cur.score}.`;
          submit(cur.score); sfx.over();
        } else {
          cur.hp = 5; cur.x = Math.max(60, cur.x - 260); cur.y = GY - 40;
          cur.msg = `💔 Down! ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left.`;
        }
      } else cur.msg = `💔 Hit! HP ${cur.hp}/5`;
    }
    // gate
    if (cur.x >= cur.gateX) {
      if (!cur.bossDead) { cur.x = cur.gateX - 6; cur.msg = '🔒 The gate is sealed — slay the champion of Bavmorda first!'; }
      else if (cur.stage >= 3) {
        cur.phase = 'win'; cur.score += 1500;
        cur.msg = `🏆 You rescued the kingdom! Final score ${cur.score}.`;
        submit(cur.score); sfx.win();
      } else {
        const next = fresh(cur.stage + 1, cur.score + 500, cur.lives);
        next.kills = cur.kills; next.gold = cur.gold; next.power = cur.power;
        next.msg = `🎉 Stage ${cur.stage} clear (+500)! Stage ${next.stage} — tougher monsters await.`;
        sRef.current = next; sfx.win(); draw(); sync(); return;
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, cur.stage === 3 ? '#2e1065' : '#1e3a5f'); grad.addColorStop(1, '#0f172a');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '26px serif'; g.textAlign = 'center';
    g.fillText('🌙', 650, 48);
    for (let i = 0; i < 7; i++) g.fillText('🌲', ((i * 190 - cur.cam * 0.4) % (W + 120) + W + 120) % (W + 120) - 60, GY - 6);
    g.fillStyle = '#365314'; g.fillRect(0, GY, W, H - GY);
    g.fillStyle = '#4d7c0f'; g.fillRect(0, GY, W, 8);
    for (const p of cur.plats) {
      const x = p.x - cur.cam;
      if (x < -140 || x > W + 40) continue;
      g.fillStyle = '#78716c'; g.fillRect(x, p.y, p.w, 14);
      g.fillStyle = '#a8a29e'; g.fillRect(x, p.y, p.w, 5);
    }
    // gate
    const gx = cur.gateX - cur.cam;
    g.font = '64px serif'; g.fillText(cur.bossDead ? '🚪' : '🔒', gx, GY - 8);
    g.font = '26px serif';
    for (const p of cur.pickups) {
      if (p.taken) continue;
      const x = p.x - cur.cam; if (x < -40 || x > W + 40) continue;
      g.fillText(p.kind === 'gold' ? '🌰' : p.kind === 'gem' ? '🔮' : p.kind === 'heart' ? '❤️' : '✨', x, p.y);
    }
    for (const e of cur.enemies) {
      const x = e.x - cur.cam; if (x < -60 || x > W + 60) continue;
      g.font = e.kind === 'wizard' ? '54px serif' : '36px serif';
      g.fillText(e.kind === 'slime' ? '🧌' : e.kind === 'bat' ? '🦇' : e.kind === 'skeleton' ? '🐺' : '👑', x, e.y + 34);
      if (e.kind === 'wizard') { g.fillStyle = '#ef4444'; g.fillRect(x - 34, e.y - 18, 68, 7); g.fillStyle = '#4ade80'; g.fillRect(x - 34, e.y - 18, 68 * Math.max(0, e.hp) / (10 + cur.stage * 5), 7); }
    }
    g.font = '22px serif';
    for (const sh of cur.shots) g.fillText('✨', sh.x - cur.cam, sh.y + 7);
    if (cur.invuln <= 0 || Math.floor(cur.invuln * 10) % 2 === 0) {
      g.font = '42px serif';
      g.fillText('🧙', cur.x - cur.cam, cur.y + 40);
    }
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText(`Stage ${cur.stage}/3 · ${cur.progress}%`, 14, 26);
    g.fillStyle = '#ffffff44'; g.fillRect(14, 34, 180, 9);
    g.fillStyle = '#facc15'; g.fillRect(14, 34, 180 * cur.progress / 100, 9);
  };
  useEffect(draw);
  const press = (k: string, down: boolean) => { if (down) { keys.current.add(k); if (k === 'arrowup') jumpQ.current = true; } else keys.current.delete(k); };
  return (
    <div data-testid="willow-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-hp={s.hp} data-stage={s.stage} data-progress={s.progress}>
      <Hud items={[['Score', s.score], ['Best', best], ['HP', '❤️'.repeat(Math.max(0, s.hp))], ['Lives', s.lives], ['Stage', `${s.stage}/3`], ['🌰', s.gold]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {([['◀', 'arrowleft'], ['▶', 'arrowright'], ['▲ Jump', 'arrowup']] as const).map(([label, k]) => (
          <button key={k} type="button" className="btn-secondary !px-4" onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary" onPointerDown={() => press(' ', true)} onPointerUp={() => press(' ', false)}>🔥 Fire</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump · hold Space for magic acorns · grab 🌰🔮❤️✨ · slay the champion to open the gate.</p>
    </div>
  );
}
