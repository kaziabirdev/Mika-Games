import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Wonder Boy-style platformer: run, jump and throw axes through three
// stages. Your vitality drains constantly — eat fruit to refill it.
// Grab the skateboard for speed (but you cannot stop!), smash eggs for
// power-ups, and reach the goal sign at the end of each stage.
const W = 720, H = 440, GY = 372;
interface Enemy { x: number; kind: 'snail' | 'frog' | 'bat' | 'boss'; hp: number; t: number; baseY: number }
interface Pickup { x: number; y: number; kind: 'fruit' | 'axe' | 'skate' | 'egg' | 'heart' | 'doll'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over' | 'win'; x: number; y: number; vy: number; grounded: boolean;
  cam: number; vitality: number; lives: number; score: number; kills: number; stage: number;
  hasAxe: boolean; skating: boolean; axes: { x: number; y: number; vx: number; vy: number }[];
  enemies: Enemy[]; pickups: Pickup[]; msg: string; invuln: number; t: number; stageLen: number;
}
function makeStage(stage: number): Pick<S, 'enemies' | 'pickups' | 'stageLen'> {
  const stageLen = 2600 + stage * 500;
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['snail', 'frog', 'snail', 'bat', 'frog', 'snail', 'bat', 'frog'];
  for (let i = 0; i < 7 + stage * 2; i++) {
    const kind = kinds[i % kinds.length];
    enemies.push({ x: 620 + i * ((stageLen - 900) / (7 + stage * 2)) + (i % 3) * 40, kind, hp: kind === 'frog' ? 2 : 1, t: Math.random() * 6, baseY: kind === 'bat' ? GY - 130 : GY });
  }
  enemies.push({ x: stageLen - 260, kind: 'boss', hp: 6 + stage * 3, t: 0, baseY: GY });
  const pickups: Pickup[] = [];
  for (let i = 0; i < 16; i++) pickups.push({ x: 320 + i * ((stageLen - 500) / 16), y: GY - 34 - (i % 3) * 44, kind: 'fruit', taken: false });
  pickups.push({ x: 430, y: GY - 30, kind: 'egg', taken: false });
  pickups.push({ x: 1500, y: GY - 30, kind: 'egg', taken: false });
  pickups.push({ x: 2100, y: GY - 30, kind: 'doll', taken: false });
  return { enemies, pickups, stageLen };
}
const fresh = (): S => ({
  phase: 'play', x: 80, y: GY, vy: 0, grounded: true, cam: 0, vitality: 100, lives: 3, score: 0, kills: 0,
  stage: 1, hasAxe: false, skating: false, axes: [], ...makeStage(1),
  msg: '🧢 Wonder Boy — vitality drains! Eat fruit, smash eggs for an axe, reach the goal!', invuln: 0, t: 0,
});

export default function WonderBoy() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('wonder-boy');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if ((e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') && !e.repeat) jumpQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, stage ${cur.stage}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left — back to the stage start!`;
      cur.x = 80; cur.y = GY; cur.vy = 0; cur.cam = 0; cur.vitality = 100; cur.skating = false; cur.invuln = 2;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.t += dt;
    cur.invuln = Math.max(0, cur.invuln - dt);
    // vitality drain
    cur.vitality -= dt * 2.1;
    if (cur.vitality <= 0) { cur.vitality = 0; loseLife(cur, 'Out of vitality! Eat more fruit.'); draw(); return; }
    // movement
    let move = 0;
    if (keys.current.has('arrowleft') || keys.current.has('a')) move = -1;
    if (keys.current.has('arrowright') || keys.current.has('d')) move = 1;
    const speed = cur.skating ? 265 : 195;
    if (cur.skating) cur.x += speed * dt; // skateboard never stops!
    else cur.x += move * speed * dt;
    cur.x = Math.max(30, Math.min(cur.stageLen, cur.x));
    // jump
    if (jumpQ.current) {
      jumpQ.current = false;
      if (cur.grounded) { cur.vy = -560; cur.grounded = false; sfx.click(); }
    }
    cur.vy += 1250 * dt;
    cur.y += cur.vy * dt;
    if (cur.y >= GY) { cur.y = GY; cur.vy = 0; cur.grounded = true; }
    cur.cam = Math.max(0, Math.min(cur.stageLen - W + 120, cur.x - 240));
    // throw axes
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.hasAxe && cur.axes.length < 2
      && (cur.axes.length === 0 || cur.axes[cur.axes.length - 1].x < cur.x + 130)) {
      cur.axes.push({ x: cur.x + 18, y: cur.y - 44, vx: 340, vy: -190 });
      sfx.click();
    }
    for (const a of cur.axes) { a.vy += 900 * dt; a.x += a.vx * dt; a.y += a.vy * dt; }
    cur.axes = cur.axes.filter((a) => a.y < GY + 6 && a.x < cur.cam + W + 60);
    // enemies
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.kind === 'snail') e.x -= 26 * dt;
      if (e.kind === 'frog') e.x -= (Math.sin(e.t * 2.4) > 0.55 ? 95 : 0) * dt;
      if (e.kind === 'bat') e.x -= 55 * dt;
      if (e.kind === 'boss') e.x += Math.sin(e.t * 0.9) * 42 * dt;
    }
    // axes vs enemies
    const deadAxes = new Set<number>();
    cur.axes.forEach((a, ai) => {
      const ei = cur.enemies.findIndex((e) => {
        const ey = e.kind === 'bat' ? e.baseY + Math.sin(e.t * 3) * 26 : GY - (e.kind === 'boss' ? 52 : 22);
        return Math.abs(e.x - a.x) < (e.kind === 'boss' ? 52 : 30) && Math.abs(ey - a.y) < 40;
      });
      if (ei >= 0) {
        deadAxes.add(ai);
        const e = cur.enemies[ei];
        e.hp--;
        if (e.hp <= 0) {
          cur.enemies.splice(ei, 1);
          cur.kills++;
          cur.score += e.kind === 'boss' ? 1000 : 150;
          cur.msg = e.kind === 'boss' ? '👹 Boss defeated +1000! The goal is open!' : `💥 ${e.kind} down +150!`;
          sfx.eat();
        } else sfx.click();
      }
    });
    cur.axes = cur.axes.filter((_, i) => !deadAxes.has(i));
    // pickups
    for (const pk of cur.pickups) {
      if (pk.taken) continue;
      if (Math.abs(pk.x - cur.x) < 34 && Math.abs(pk.y - (cur.y - 30)) < 52) {
        pk.taken = true;
        if (pk.kind === 'fruit') { cur.vitality = Math.min(100, cur.vitality + 16); cur.score += 50; sfx.eat(); }
        else if (pk.kind === 'egg') {
          if (!cur.hasAxe) { cur.hasAxe = true; cur.msg = '🪓 Axe found! Hold Space to throw.'; }
          else if (!cur.skating) { cur.skating = true; cur.msg = '🛹 Skateboard! Fast — but you cannot stop!'; }
          else { cur.vitality = Math.min(100, cur.vitality + 40); cur.msg = '🥚 Egg: vitality +40!'; }
          cur.score += 200; sfx.score();
        } else if (pk.kind === 'doll') { cur.score += 500; cur.msg = '🪆 Hidden doll +500!'; sfx.score(); }
      }
    }
    // enemy contact (stomp from above works too)
    if (cur.invuln <= 0) {
      for (const e of cur.enemies) {
        const ey = e.kind === 'bat' ? e.baseY + Math.sin(e.t * 3) * 26 : GY - (e.kind === 'boss' ? 52 : 22);
        if (Math.abs(e.x - cur.x) < 34 && Math.abs(ey - (cur.y - 26)) < 44) {
          if (cur.vy > 120 && cur.y - 26 < ey - 14 && e.kind !== 'boss') {
            e.hp--;
            cur.vy = -380;
            if (e.hp <= 0) { cur.enemies.splice(cur.enemies.indexOf(e), 1); cur.kills++; cur.score += 150; cur.msg = '👟 Stomped +150!'; }
            sfx.eat();
          } else if (cur.skating) {
            cur.skating = false; cur.invuln = 1.6; cur.msg = '🛹 Crash! Skateboard lost.';
            sfx.hit();
          } else {
            loseLife(cur, e.kind === 'boss' ? 'The boss got you!' : `A ${e.kind} got you!`);
            draw(); return;
          }
          break;
        }
      }
    }
    // goal
    if (cur.x >= cur.stageLen - 60) {
      if (cur.enemies.some((e) => e.kind === 'boss')) {
        cur.x = cur.stageLen - 60;
        cur.msg = '👹 Defeat the boss guarding the goal first!';
      } else if (cur.stage >= 3) {
        cur.phase = 'win';
        cur.score += 1000 + Math.round(cur.vitality) * 5;
        cur.msg = `🏆 You rescued the island! Final score ${cur.score}.`;
        submit(cur.score); sfx.win();
      } else {
        cur.stage++;
        cur.score += 500;
        const st = makeStage(cur.stage);
        cur.enemies = st.enemies; cur.pickups = st.pickups; cur.stageLen = st.stageLen;
        cur.x = 80; cur.y = GY; cur.cam = 0; cur.vitality = 100; cur.skating = false; cur.invuln = 1.5;
        cur.msg = `🎉 Stage ${cur.stage}! ${cur.stage === 2 ? 'The forest deepens…' : 'The volcano awaits!'}`;
        sfx.win();
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const skies = [['#7dd3fc', '#e0f2fe'], ['#86efac', '#dcfce7'], ['#fca5a5', '#fee2e2']];
    const [top, bottom] = skies[Math.min(cur.stage - 1, 2)];
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, top); grad.addColorStop(1, bottom);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.font = '44px serif'; g.fillText(cur.stage === 3 ? '🌋' : '☀️', W - 70, 58);
    g.font = '34px serif';
    for (let i = 0; i < 6; i++) {
      const tx = ((i * 260 - cur.cam * 0.4) % (W + 200) + W + 200) % (W + 200) - 100;
      g.fillText(cur.stage === 2 ? '🌲' : '🌴', tx, GY - 6);
    }
    g.fillStyle = cur.stage === 3 ? '#7f1d1d' : '#16a34a'; g.fillRect(0, GY, W, H - GY);
    g.fillStyle = '#a16207'; g.fillRect(0, GY + 16, W, H - GY - 16);
    const sx = (x: number) => x - cur.cam;
    // goal
    g.font = '52px serif'; g.fillText('🏁', sx(cur.stageLen - 40), GY - 8);
    for (const pk of cur.pickups) {
      if (pk.taken || sx(pk.x) < -40 || sx(pk.x) > W + 40) continue;
      g.font = '28px serif';
      g.fillText(pk.kind === 'fruit' ? ['🍎', '🍌', '🍓', '🍍'][Math.floor(pk.x / 100) % 4] : pk.kind === 'egg' ? '🥚' : '🪆', sx(pk.x), pk.y);
    }
    for (const e of cur.enemies) {
      if (sx(e.x) < -60 || sx(e.x) > W + 60) continue;
      const ey = e.kind === 'bat' ? e.baseY + Math.sin(e.t * 3) * 26 : GY - 4;
      g.font = e.kind === 'boss' ? '72px serif' : '38px serif';
      g.fillText(e.kind === 'snail' ? '🐌' : e.kind === 'frog' ? '🐸' : e.kind === 'bat' ? '🦇' : '👹', sx(e.x), ey);
      if (e.kind === 'boss') {
        g.fillStyle = '#00000055'; g.fillRect(sx(e.x) - 44, GY - 108, 88, 9);
        g.fillStyle = '#ef4444'; g.fillRect(sx(e.x) - 44, GY - 108, 88 * Math.max(0, e.hp) / (6 + cur.stage * 3), 9);
      }
    }
    g.font = '26px serif';
    for (const a of cur.axes) g.fillText('🪓', sx(a.x), a.y);
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      g.font = '44px serif';
      g.fillText(cur.skating ? '🛹' : '🧢', sx(cur.x), cur.y - 2);
      if (cur.skating) { g.font = '30px serif'; g.fillText('🏃', sx(cur.x), cur.y - 30); }
    }
    // vitality bar
    g.textAlign = 'left'; g.fillStyle = '#00000066'; g.fillRect(14, 12, 220, 16);
    g.fillStyle = cur.vitality > 35 ? '#4ade80' : '#ef4444';
    g.fillRect(16, 14, 216 * Math.max(0, cur.vitality) / 100, 12);
    g.fillStyle = '#111827'; g.font = 'bold 13px sans-serif';
    g.fillText(`Vitality ${Math.ceil(cur.vitality)} · Stage ${cur.stage}/3 · ${Math.min(100, Math.round(cur.x / cur.stageLen * 100))}%`, 14, 48);
  };
  useEffect(draw);
  return (
    <div data-testid="wonder-boy-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-stage={s.stage} data-progress={Math.round(s.x / s.stageLen * 100)}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Stage', `${s.stage}/3`], ['Vitality', Math.ceil(s.vitality)]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-5" onPointerDown={() => keys.current.add('arrowleft')} onPointerUp={() => keys.current.delete('arrowleft')} onPointerLeave={() => keys.current.delete('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-5" onPointerDown={() => keys.current.add('arrowright')} onPointerUp={() => keys.current.delete('arrowright')} onPointerLeave={() => keys.current.delete('arrowright')}>▶</button>
        <button type="button" className="btn-primary !px-5" onPointerDown={() => { jumpQ.current = true; }}>▲ Jump</button>
        <button type="button" className="btn-primary !px-5" onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')}>🪓 Axe</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump (stomp enemies!) · hold Space to throw axes · vitality drains — eat fruit! · eggs hide axe & skateboard.</p>
    </div>
  );
}
