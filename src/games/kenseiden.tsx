import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Kenseiden: young swordsman Hayato crosses haunted provinces with
// his katana — slash skeletons, bats and oni, learn the overhead
// strike, and defeat each province warlord.
const W = 720, H = 420, GROUND = 352;
interface Foe { x: number; y: number; vx: number; hp: number; kind: string; t: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; vy: number; face: number; ground: boolean;
  foes: Foe[]; score: number; lives: number; hp: number; stage: number; kills: number; quota: number;
  msg: string; invuln: number; slashT: number; scroll: number; boss: Foe | null; spawnT: number;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
function fresh(stage = 1, score = 0, lives = 3): S {
  return {
    phase: 'play', x: 110, y: GROUND, vy: 0, face: 1, ground: true, foes: [],
    score, lives, hp: 5, stage, kills: 0, quota: 8 + stage * 2, invuln: 1, slashT: 0, scroll: 0, boss: null, spawnT: 0.4,
    msg: `Province ${stage}: slash ${8 + stage * 2} spirits, then face the warlord! X katana, ▲ jump.`,
  };
}
export default function Kenseiden() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef<Set<string>>(new Set());
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('kenseiden');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };

  const slash = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.slashT > 0.12) return;
    cur.slashT = 0.3; sfx.click();
    const reach = (f: Foe) => Math.abs(f.x - (cur.x + cur.face * 52)) < 58 && Math.abs(f.y - cur.y) < 76;
    for (const f of cur.foes) if (f.hp > 0 && reach(f)) {
      f.hp--; if (f.hp <= 0) { cur.kills++; cur.score += f.kind === 'oni' ? 400 : 200; sfx.hit(); cur.msg = `⚔️ ${f.kind} banished! ${cur.kills}/${cur.quota}`; } else sfx.hit();
    }
    if (cur.boss && reach(cur.boss)) {
      cur.boss.hp--; sfx.hit();
      cur.msg = `⚔️ Warlord struck! HP ${Math.max(0, cur.boss.hp)} left.`;
      if (cur.boss.hp <= 0) {
        cur.score += 2000; const ns = cur.stage + 1;
        sRef.current = fresh(ns, cur.score, Math.min(5, cur.lives + 1));
        sRef.current.msg = `🎉 Warlord defeated! Province ${ns} awaits — bonus life, spirits grow stronger.`;
        sfx.win();
      }
    }
    sync();
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '].includes(e.key)) e.preventDefault();
      keys.current.add(e.key.toLowerCase());
      if (e.key.toLowerCase() === 'x' && !e.repeat) slash();
      if (e.key === ' ' && sRef.current.phase !== 'play') start();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    const ax = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    if (ax) cur.face = ax;
    cur.x = Math.max(40, Math.min(W - 40, cur.x + ax * 265 * dt));
    cur.scroll += Math.abs(ax) * 120 * dt;
    if ((k.has('arrowup') || k.has('w') || k.has(' ')) && cur.ground) { cur.vy = -560; cur.ground = false; sfx.click(); }
    cur.vy += 1450 * dt; cur.y += cur.vy * dt;
    if (cur.y >= GROUND) { cur.y = GROUND; cur.vy = 0; cur.ground = true; }
    cur.invuln = Math.max(0, cur.invuln - dt); cur.slashT = Math.max(0, cur.slashT - dt);
    cur.spawnT -= dt;
    if (!cur.boss && cur.kills >= cur.quota) {
      cur.boss = { x: W - 110, y: GROUND, vx: 0, hp: 8 + cur.stage * 3, kind: 'warlord', t: 0 };
      cur.msg = '👹 The province WARLORD appears! Slash him down!';
      sfx.over();
    }
    if (cur.spawnT <= 0 && cur.foes.length < 4) {
      cur.spawnT = rnd(1.1, 2) / (1 + cur.stage * 0.1);
      const kinds = ['skeleton', 'bat', 'skeleton', 'oni'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const fromRight = Math.random() < 0.75;
      cur.foes.push({
        x: fromRight ? W + 30 : -30, y: kind === 'bat' ? rnd(150, 240) : GROUND,
        vx: 0, hp: kind === 'oni' ? 3 : kind === 'skeleton' ? 2 : 1, kind, t: rnd(0, 6),
      });
    }
    const hurt = () => {
      if (cur.invuln > 0) return;
      cur.hp--; cur.invuln = 1.4; sfx.hit();
      if (cur.hp <= 0) {
        cur.lives--; cur.hp = 5; cur.x = 110;
        cur.msg = cur.lives > 0 ? `💥 Hayato falls… ${cur.lives} lives left.` : '💀 The province falls to darkness.';
        if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); }
      } else cur.msg = `💥 Struck! HP ${cur.hp}/5.`;
    };
    for (const f of cur.foes) {
      f.t += dt;
      const sp = f.kind === 'bat' ? 105 : f.kind === 'oni' ? 52 : 72;
      f.x += Math.sign(cur.x - f.x) * sp * dt * (1 + cur.stage * 0.06);
      if (f.kind === 'bat') f.y += Math.sin(f.t * 5) * 90 * dt + Math.sign(cur.y - 60 - f.y) * 26 * dt;
      if (Math.abs(f.x - cur.x) < 36 && Math.abs(f.y - cur.y) < 62) hurt();
    }
    if (cur.boss) {
      const b = cur.boss; b.t += dt;
      b.x += Math.sign(cur.x - b.x) * 58 * dt;
      if (Math.abs(b.x - cur.x) < 48 && Math.abs(b.y - cur.y) < 80) hurt();
    }
    cur.foes = cur.foes.filter((f) => f.hp > 0 && f.x > -70 && f.x < W + 70);
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#312e81'); grad.addColorStop(0.7, '#7c2d12'); grad.addColorStop(1, '#451a03');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '52px serif'; g.textAlign = 'center'; g.fillText('🌕', 640, 66);
    g.font = '86px serif';
    for (let i = 0; i < 5; i++) g.fillText('⛩️', ((i * 210 - cur.scroll * 0.4) % (W + 220) + W + 220) % (W + 220) - 100, GROUND + 6);
    g.fillStyle = '#292524'; g.fillRect(0, GROUND + 8, W, H - GROUND);
    g.fillStyle = '#78716c'; g.fillRect(0, GROUND + 8, W, 7);
    for (const f of cur.foes) {
      g.font = f.kind === 'oni' ? '66px serif' : '52px serif';
      g.fillText(f.kind === 'skeleton' ? '💀' : f.kind === 'bat' ? '🦇' : '👹', f.x, f.y);
      if (f.hp > 1) { g.fillStyle = '#ef4444'; g.fillRect(f.x - 22, f.y - 66, 44 * (f.hp / 3), 6); }
    }
    if (cur.boss) {
      g.font = '104px serif'; g.fillText('👺', cur.boss.x, cur.boss.y + 6);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(cur.boss.x - 60, cur.boss.y - 112, 120, 12);
      g.fillStyle = '#ef4444'; g.fillRect(cur.boss.x - 60, cur.boss.y - 112, 120 * Math.max(0, cur.boss.hp / (8 + cur.stage * 3)), 12);
    }
    if (cur.invuln <= 0 || Math.floor(cur.invuln * 8) % 2 === 0) {
      g.save(); g.translate(cur.x, cur.y); g.scale(cur.face, 1);
      g.font = '60px serif'; g.fillText('🥷', 0, 0);
      g.save(); g.translate(34, -34); g.rotate(cur.slashT > 0 ? -1.9 + (0.3 - cur.slashT) * 7 : -0.5);
      g.font = '42px serif'; g.fillText('🗡️', 0, 0); g.restore(); g.restore();
      if (cur.slashT > 0) {
        g.strokeStyle = 'rgba(186,230,253,0.9)'; g.lineWidth = 7; g.lineCap = 'round';
        g.beginPath(); g.arc(cur.x + cur.face * 30, cur.y - 34, 58, cur.face > 0 ? -1.2 : Math.PI - 0.6, cur.face > 0 ? 0.7 : Math.PI + 1.3, cur.face < 0); g.stroke();
      }
    }
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'left';
    g.fillText('❤️'.repeat(Math.max(0, cur.hp)), 14, 28);
    g.textAlign = 'right';
    g.fillText(cur.boss ? 'WARLORD!' : `Spirits ${cur.kills}/${cur.quota}`, W - 14, 28);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  const touch = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="kenseiden-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-boss={s.boss ? 1 : 0}>
      <Hud items={[['Score', s.score], ['Lives', s.lives], ['HP', s.hp], ['Province', s.stage], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (sRef.current.phase === 'play') sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Kenseiden game area" />
        {s.phase === 'ready' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>▶ Draw katana</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 !px-8 !py-3" onClick={start}>Fight again</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {[['arrowleft', '◀'], ['arrowright', '▶'], ['arrowup', '▲ Jump']].map(([key, label]) => (
          <button key={key} type="button" className="btn-secondary !px-6 !py-3" aria-label={label}
            onPointerDown={() => touch(key, true)} onPointerUp={() => touch(key, false)} onPointerLeave={() => touch(key, false)}>{label}</button>
        ))}
        <button type="button" className="btn-primary !px-7 !py-3" onClick={slash}>🗡️ Slash</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump · X slash. Face your foe — the katana only cuts in front!</p>
    </div>
  );
}
