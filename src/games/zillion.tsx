import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Zillion: run-and-gun rescue in the Norsa base — laser the robots,
// grab keycards to open force doors, free the hostages and reach the
// exit lift across three sectors. Morph-ball roll under low barriers!
const W = 720, H = 440, WORLD = 2600;
interface Plat { x: number; y: number; w: number }
interface Foe { x: number; y: number; vx: number; hp: number; kind: string; t: number; base: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; x: number; y: number; vx: number; vy: number;
  face: number; onGround: boolean; keys: Set<string>; cam: number; stage: number;
  foes: Foe[]; shots: { x: number; y: number; vx: number; foe: boolean }[];
  hostages: { x: number; y: number; free: boolean }[]; cards: { x: number; y: number; got: boolean }[];
  doors: { x: number; open: boolean }[]; plats: Plat[];
  score: number; kills: number; lives: number; hp: number; keycards: number; rescued: number;
  fireCd: number; invuln: number; msg: string; progress: number;
}
function buildStage(stage: number): Pick<S, 'foes' | 'hostages' | 'cards' | 'doors' | 'plats'> {
  const plats: Plat[] = [{ x: 0, y: 392, w: WORLD }];
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  for (let x = 260; x < WORLD - 300; x += rnd(210, 330)) {
    plats.push({ x, y: [300, 252, 204][Math.floor(Math.random() * 3)], w: rnd(130, 210) });
  }
  const foes: Foe[] = [];
  for (let i = 0; i < 7 + stage * 2; i++) {
    const x = 420 + i * ((WORLD - 700) / (7 + stage * 2)) + rnd(-40, 40);
    foes.push({ x, y: 356, vx: (Math.random() < 0.5 ? -1 : 1) * (42 + stage * 9), hp: stage >= 2 && i % 3 === 0 ? 3 : 2, kind: i % 4 === 3 ? 'turret' : 'robot', t: Math.random() * 4, base: x });
  }
  return {
    plats, foes,
    hostages: [0, 1, 2].map((i) => ({ x: 700 + i * 720 + stage * 60, y: 356, free: false })),
    cards: [0, 1].map((i) => ({ x: 520 + i * 1050, y: 240 - (i % 2) * 48, got: false })),
    doors: [0, 1].map((i) => ({ x: 980 + i * 1050, open: false })),
  };
}
const fresh = (stage = 1, score = 0, lives = 3): S => ({
  phase: 'play', x: 70, y: 340, vx: 0, vy: 0, face: 1, onGround: false, keys: new Set(), cam: 0,
  stage, ...buildStage(stage), shots: [], score, kills: 0, lives, hp: 5, keycards: 0, rescued: 0,
  fireCd: 0, invuln: 0, progress: 0,
  msg: `Sector ${stage} — rescue 3 hostages 🧑, grab keycards 🪪 for force doors, reach the lift 🛗!`,
});
export default function Zillion() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('zillion');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      sRef.current.keys.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);

  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = cur.keys;
    const roll = k.has('arrowdown') || k.has('s');
    const speed = roll ? 330 : 245;
    cur.vx = 0;
    if (k.has('arrowleft') || k.has('a')) { cur.vx = -speed; cur.face = -1; }
    if (k.has('arrowright') || k.has('d')) { cur.vx = speed; cur.face = 1; }
    if ((k.has(' ') || k.has('arrowup') || k.has('w')) && cur.onGround && !roll) { cur.vy = -640; cur.onGround = false; sfx.click(); }
    cur.vy += 1650 * dt;
    cur.x += cur.vx * dt; cur.y += cur.vy * dt;
    cur.x = Math.max(24, Math.min(WORLD - 30, cur.x));
    for (const d of cur.doors) {
      if (!d.open && Math.abs(cur.x - d.x) < 34 && cur.y > 250) {
        if (cur.keycards > 0) { d.open = true; cur.keycards--; cur.msg = '🪪 Force door opened with a keycard!'; sfx.score(); }
        else { cur.x = cur.x < d.x ? d.x - 34 : d.x + 34; cur.msg = '🔒 Force door — find a keycard 🪪 (on the platforms)!'; }
      }
    }
    cur.onGround = false;
    for (const p of cur.plats) {
      if (cur.x > p.x - 12 && cur.x < p.x + p.w + 12 && cur.vy >= 0 && cur.y + 36 >= p.y && cur.y + 36 <= p.y + 30) {
        cur.y = p.y - 36; cur.vy = 0; cur.onGround = true;
      }
    }
    if (cur.y > H + 60) { cur.y = 330; cur.hp--; }
    cur.fireCd -= dt; cur.invuln -= dt;
    if ((k.has('x') || k.has('j')) && cur.fireCd <= 0 && !roll) {
      cur.fireCd = 0.22;
      cur.shots.push({ x: cur.x + cur.face * 24, y: cur.y + 6, vx: cur.face * 620, foe: false });
      sfx.click();
    }
    for (const f of cur.foes) {
      if (f.hp <= 0) continue;
      f.t += dt;
      if (f.kind === 'robot') {
        f.x += f.vx * dt;
        if (Math.abs(f.x - f.base) > 130) f.vx *= -1;
        if (Math.abs(f.x - cur.x) < 330 && Math.random() < dt * 0.55) {
          cur.shots.push({ x: f.x, y: f.y, vx: Math.sign(cur.x - f.x) * 300, foe: true });
        }
      } else if (Math.abs(f.x - cur.x) < 420 && Math.random() < dt * 0.8) {
        cur.shots.push({ x: f.x, y: f.y - 8, vx: Math.sign(cur.x - f.x) * 340, foe: true });
      }
      if (Math.hypot(f.x - cur.x, f.y - cur.y) < 42 && cur.invuln <= 0) {
        cur.hp--; cur.invuln = 1.2; sfx.hit(); cur.msg = '💥 Robot contact! Watch your hearts.';
      }
    }
    cur.shots = cur.shots.filter((sh) => sh.x > cur.cam - 80 && sh.x < cur.cam + W + 80);
    for (const sh of cur.shots) {
      sh.x += sh.vx * dt;
      if (!sh.foe) {
        for (const f of cur.foes) {
          if (f.hp > 0 && Math.abs(sh.x - f.x) < 30 && Math.abs(sh.y - f.y) < 38) {
            sh.x = -9999; f.hp--;
            if (f.hp <= 0) { cur.kills++; cur.score += 150; sfx.eat(); }
            break;
          }
        }
      } else if (Math.abs(sh.x - cur.x) < 22 && Math.abs(sh.y - cur.y) < 34 && cur.invuln <= 0) {
        sh.x = -9999; cur.hp--; cur.invuln = 1.2; sfx.hit();
      }
    }
    for (const c of cur.cards) if (!c.got && Math.hypot(c.x - cur.x, c.y - cur.y) < 44) {
      c.got = true; cur.keycards++; cur.score += 100; cur.msg = '🪪 Keycard collected!'; sfx.score();
    }
    for (const h of cur.hostages) if (!h.free && Math.hypot(h.x - cur.x, h.y - cur.y) < 48) {
      h.free = true; cur.rescued++; cur.score += 400; cur.msg = `🧑 Hostage rescued! ${cur.rescued}/3 in this sector.`; sfx.win();
    }
    cur.progress = Math.round(cur.x / WORLD * 100);
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.x - W * 0.38));
    if (cur.hp <= 0) {
      cur.lives--;
      if (cur.lives <= 0) {
        cur.phase = 'over'; submit(cur.score); sfx.over();
        cur.msg = `💥 J.J. is down in Sector ${cur.stage}. Score ${cur.score}.`;
      } else {
        const keep = { score: cur.score, lives: cur.lives, stage: cur.stage };
        sRef.current = { ...fresh(keep.stage, keep.score, keep.lives), msg: `💥 Down! ${keep.lives} lives left — Sector ${keep.stage} again.` };
      }
      sync(); return;
    }
    if (cur.x > WORLD - 90) {
      if (cur.rescued < 3) { cur.x = WORLD - 90; cur.msg = `🛗 The lift waits — rescue all hostages first (${cur.rescued}/3)!`; }
      else if (cur.stage >= 3) {
        cur.phase = 'over'; cur.score += 2000; submit(cur.score); sfx.win();
        cur.msg = `🏆 BASE CLEARED! All hostages rescued. Final score ${cur.score}!`;
      } else {
        sRef.current = fresh(cur.stage + 1, cur.score + 500, cur.lives);
        sRef.current.msg = `🎉 Sector ${cur.stage} clear! +500. Sector ${cur.stage + 1} — more robots!`;
      }
    }
    draw(); sync();
  });

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = sRef.current; const cam = cur.cam;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#111827'); bg.addColorStop(1, '#312e81');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(129,140,248,.22)'; ctx.lineWidth = 1;
    for (let x = -(cam % 72); x < W; x += 72) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (const p of cur.plats) {
      ctx.fillStyle = '#475569'; ctx.fillRect(p.x - cam, p.y, p.w, 16);
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(p.x - cam, p.y, p.w, 4);
    }
    ctx.textAlign = 'center';
    for (const d of cur.doors) if (!d.open) {
      ctx.fillStyle = 'rgba(244,114,182,.75)'; ctx.fillRect(d.x - cam - 8, 252, 16, 140);
      ctx.font = '26px serif'; ctx.fillText('🔒', d.x - cam, 240);
    }
    ctx.font = '52px serif'; ctx.fillText('🛗', WORLD - 55 - cam, 372);
    for (const c of cur.cards) if (!c.got) { ctx.font = '30px serif'; ctx.fillText('🪪', c.x - cam, c.y); }
    for (const h of cur.hostages) if (!h.free) { ctx.font = '40px serif'; ctx.fillText('🧑', h.x - cam, h.y + 22); ctx.font = '18px serif'; ctx.fillText('🆘', h.x - cam, h.y - 26); }
    for (const f of cur.foes) if (f.hp > 0) {
      ctx.font = '44px serif';
      ctx.fillText(f.kind === 'turret' ? '🗼' : '🤖', f.x - cam, f.y + 24);
      if (f.hp > 1) { ctx.fillStyle = '#f87171'; ctx.fillRect(f.x - cam - 18, f.y - 30, 36 * f.hp / 3, 5); }
    }
    for (const sh of cur.shots) {
      ctx.fillStyle = sh.foe ? '#f87171' : '#fde68a';
      ctx.fillRect(sh.x - cam - 9, sh.y - 2, 18, 4);
    }
    const roll = cur.keys.has('arrowdown') || cur.keys.has('s');
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 10) % 2)) {
      ctx.font = roll ? '36px serif' : '46px serif';
      ctx.fillText(roll ? '🔵' : '🦸', cur.x - cam, cur.y + 30);
    }
    ctx.textAlign = 'left'; ctx.font = 'bold 15px system-ui'; ctx.fillStyle = '#e0e7ff';
    ctx.fillText(`Sector ${cur.stage}/3 · Hostages ${cur.rescued}/3 · Keycards ${cur.keycards} · ${cur.progress}%`, 14, 24);
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(14, 34, 220, 9);
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(14, 34, 220 * cur.progress / 100, 9);
  };
  useEffect(() => { draw(); });
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); sRef.current.keys.add(key); },
    onPointerUp: () => sRef.current.keys.delete(key),
    onPointerLeave: () => sRef.current.keys.delete(key),
  });
  return (
    <div data-testid="zillion-board" data-phase={s.phase} data-score={s.score} data-progress={s.progress} data-rescued={s.rescued} data-kills={s.kills} data-stage={s.stage}>
      <Hud items={[['Score', s.score], ['Best', best], ['Sector', `${s.stage}/3`], ['HP', '❤️'.repeat(Math.max(0, s.hp))], ['Lives', s.lives]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow" aria-label="Zillion base" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move left" {...hold('arrowleft')}>◀</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Roll" {...hold('arrowdown')}>🔵 Roll</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Jump" {...hold(' ')}>▲ Jump</button>
        <button type="button" className="btn-primary !px-6 !py-3" aria-label="Laser" {...hold('x')}>🔫 Laser</button>
        <button type="button" className="btn-secondary !px-6 !py-3" aria-label="Move right" {...hold('arrowright')}>▶</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · Space jump · X laser · ▼ morph-ball roll (faster, no shooting).</p>
    </div>
  );
}
