import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Gyruss-style tube shooter: your ship orbits the rim of a warp tunnel,
// firing into the centre. Enemy squadrons spiral out from the core to
// the rim, then dive at your position. Clear each squadron to warp to
// the next planet; satellites drift by for bonus points.
const W = 720, H = 520, CX = W / 2, CY = H / 2 + 6, RIM = 196;
const PLANETS = ['Neptune', 'Uranus', 'Saturn', 'Jupiter', 'Mars', 'Earth'];
interface Enemy { ang: number; r: number; spin: number; state: 'spiral' | 'rim' | 'dive'; t: number; hp: number; kind: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; ang: number; enemies: Enemy[]; shots: { ang: number; r: number }[];
  eShots: { ang: number; r: number }[]; score: number; lives: number; wave: number; kills: number;
  spawnLeft: number; spawnT: number; sat: { ang: number; r: number } | null; msg: string; invuln: number; stars: { ang: number; r: number; sp: number }[];
}
const fresh = (): S => ({
  phase: 'play', ang: Math.PI / 2, enemies: [], shots: [], eShots: [], score: 0, lives: 3, wave: 1, kills: 0,
  spawnLeft: 12, spawnT: 0.4, sat: null, msg: '🌀 Gyruss — orbit the rim with ◀ ▶, fire into the core with Space!', invuln: 0,
  stars: Array.from({ length: 70 }, () => ({ ang: Math.random() * Math.PI * 2, r: Math.random() * RIM, sp: 30 + Math.random() * 70 })),
});
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export default function Gyruss() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const keys = useRef<Set<string>>(new Set());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('gyruss');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); keys.current.add(e.key.toLowerCase()); };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const loseLife = (cur: S, why: string) => {
    cur.lives--; sfx.hit();
    if (cur.lives <= 0) {
      cur.phase = 'over'; cur.msg = `💥 ${why} Game over — score ${cur.score}, reached ${PLANETS[Math.min(cur.wave - 1, 5)]}.`;
      submit(cur.score); sfx.over();
    } else {
      cur.msg = `💥 ${why} ${cur.lives} ${cur.lives === 1 ? 'life' : 'lives'} left!`;
      cur.enemies = cur.enemies.filter((e) => e.state !== 'dive');
      cur.eShots = []; cur.invuln = 2;
    }
    sync();
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current;
    cur.invuln = Math.max(0, cur.invuln - dt);
    // orbit
    const orbitSp = 2.6;
    if (keys.current.has('arrowleft') || keys.current.has('a')) cur.ang -= orbitSp * dt;
    if (keys.current.has('arrowright') || keys.current.has('d')) cur.ang += orbitSp * dt;
    // fire into the core
    if ((keys.current.has(' ') || keys.current.has('z')) && cur.shots.length < 4
      && (cur.shots.length === 0 || cur.shots[cur.shots.length - 1].r < RIM - 46)) {
      cur.shots.push({ ang: cur.ang, r: RIM - 14 }); sfx.click();
    }
    cur.shots = cur.shots.filter((sh) => (sh.r -= 430 * dt) > 6);
    // spawn squadrons spiralling out
    cur.spawnT -= dt;
    if (cur.spawnLeft > 0 && cur.spawnT <= 0) {
      cur.spawnT = 0.55;
      cur.spawnLeft--;
      const base = Math.random() * Math.PI * 2;
      cur.enemies.push({ ang: base, r: 12, spin: (Math.random() < 0.5 ? -1 : 1) * (1.1 + cur.wave * 0.12), state: 'spiral', t: 0, hp: cur.wave >= 3 && Math.random() < 0.25 ? 2 : 1, kind: Math.floor(Math.random() * 3) });
      if (cur.spawnLeft === 5 && !cur.sat) cur.sat = { ang: Math.random() * Math.PI * 2, r: 10 };
    }
    // satellite bonus drifts out slowly
    if (cur.sat) { cur.sat.r += 26 * dt; cur.sat.ang += 0.5 * dt; if (cur.sat.r > RIM + 30) cur.sat = null; }
    // enemies
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.state === 'spiral') {
        e.r += (52 + cur.wave * 7) * dt;
        e.ang += e.spin * dt * (1.6 - e.r / RIM);
        if (e.r >= RIM - 34) { e.r = RIM - 34; e.state = 'rim'; e.t = 0; }
      } else if (e.state === 'rim') {
        e.ang += Math.sign(angDiff(cur.ang, e.ang) || 1) * 0.35 * dt;
        if (e.t > 1.6 + Math.random() * 2 && Math.abs(angDiff(cur.ang, e.ang)) < 1.1) { e.state = 'dive'; e.t = 0; }
        else if (Math.random() < dt * 0.25 && cur.wave >= 2) cur.eShots.push({ ang: e.ang, r: e.r });
      } else { // dive outward toward the rim at the player
        e.r += 150 * dt;
        e.ang += angDiff(cur.ang, e.ang) * 1.7 * dt;
        if (e.r > RIM + 26) { e.state = 'spiral'; e.r = 14; e.t = 0; }
      }
    }
    cur.eShots = cur.eShots.filter((sh) => (sh.r += 190 * dt) < RIM + 24);
    // shots vs enemies / satellite
    const deadShots = new Set<number>();
    cur.shots.forEach((sh, si) => {
      const ei = cur.enemies.findIndex((e) => Math.abs(e.r - sh.r) < 20 && Math.abs(angDiff(e.ang, sh.ang)) * Math.max(30, e.r) < 26);
      if (ei >= 0) {
        deadShots.add(si);
        const e = cur.enemies[ei];
        e.hp--;
        if (e.hp <= 0) {
          cur.enemies.splice(ei, 1);
          cur.kills++;
          cur.score += e.state === 'dive' ? 200 : e.state === 'rim' ? 100 : 50;
          sfx.eat();
        } else sfx.click();
        return;
      }
      if (cur.sat && Math.abs(cur.sat.r - sh.r) < 20 && Math.abs(angDiff(cur.sat.ang, sh.ang)) * Math.max(30, cur.sat.r) < 28) {
        deadShots.add(si); cur.sat = null; cur.score += 500; cur.msg = '🛰️ Satellite bonus +500!'; sfx.score();
      }
    });
    cur.shots = cur.shots.filter((_, i) => !deadShots.has(i));
    // player collisions
    if (cur.invuln <= 0) {
      const hitE = cur.enemies.some((e) => e.r > RIM - 30 && Math.abs(angDiff(e.ang, cur.ang)) < 0.13);
      const hitS = cur.eShots.some((sh) => sh.r > RIM - 26 && Math.abs(angDiff(sh.ang, cur.ang)) < 0.1);
      if (hitE || hitS) { loseLife(cur, hitE ? 'An enemy rammed your ship!' : 'Shot down!'); draw(); return; }
    }
    // wave clear
    if (cur.spawnLeft === 0 && cur.enemies.length === 0) {
      cur.wave++;
      cur.score += 300;
      cur.spawnLeft = 10 + cur.wave * 3;
      cur.msg = cur.wave <= 6 ? `🚀 Warp! Approaching ${PLANETS[cur.wave - 1]} — squadron ${cur.wave}.` : `🚀 Squadron ${cur.wave} — they keep coming!`;
      sfx.win();
    }
    for (const st of cur.stars) { st.r += st.sp * dt; if (st.r > RIM + 60) { st.r = 4; st.ang = Math.random() * Math.PI * 2; } }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#050816'; g.fillRect(0, 0, W, H);
    // tunnel rings
    for (let i = 1; i <= 6; i++) {
      g.beginPath();
      g.strokeStyle = `rgba(99,102,241,${0.12 + i * 0.05})`;
      g.lineWidth = 2;
      g.ellipse(CX, CY, RIM * i / 6 * 1.28, RIM * i / 6, 0, 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      g.beginPath(); g.strokeStyle = 'rgba(99,102,241,0.18)';
      g.moveTo(CX, CY);
      g.lineTo(CX + Math.cos(a) * RIM * 1.28, CY + Math.sin(a) * RIM);
      g.stroke();
    }
    g.fillStyle = '#e0e7ff';
    for (const st of cur.stars) g.fillRect(CX + Math.cos(st.ang) * st.r * 1.28 - 1, CY + Math.sin(st.ang) * st.r - 1, 2, 2);
    const pos = (ang: number, r: number) => [CX + Math.cos(ang) * r * 1.28, CY + Math.sin(ang) * r] as const;
    g.textAlign = 'center';
    if (cur.sat) { const [x, y] = pos(cur.sat.ang, cur.sat.r); g.font = '24px serif'; g.fillText('🛰️', x, y + 8); }
    for (const e of cur.enemies) {
      const [x, y] = pos(e.ang, e.r);
      const scale = 12 + e.r / RIM * 22;
      g.font = `${scale}px serif`;
      g.fillText(['👾', '🛸', '🦟'][e.kind], x, y + scale / 3);
      if (e.hp > 1) { g.beginPath(); g.strokeStyle = '#f472b6'; g.arc(x, y, scale * 0.62, 0, Math.PI * 2); g.stroke(); }
    }
    g.fillStyle = '#fde68a';
    for (const sh of cur.shots) { const [x, y] = pos(sh.ang, sh.r); g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#fb7185';
    for (const sh of cur.eShots) { const [x, y] = pos(sh.ang, sh.r); g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
    // player ship on the rim, nose to centre
    const [px, py] = pos(cur.ang, RIM);
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 8) % 2 === 0)) {
      g.save(); g.translate(px, py); g.rotate(cur.ang + Math.PI / 2);
      g.font = '38px serif'; g.fillText('🚀', 0, 13);
      g.restore();
    }
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif';
    g.fillText(`${PLANETS[Math.min(cur.wave - 1, 5)]} · squadron ${cur.wave} · left ${cur.spawnLeft + cur.enemies.length}`, 14, 26);
  };
  useEffect(draw);
  const pointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width * W;
    const y = (e.clientY - rect.top) / rect.height * H;
    sRef.current.ang = Math.atan2((y - CY), (x - CX) / 1.28);
    if (e.buttons) keys.current.add(' ');
  };
  return (
    <div data-testid="gyruss-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-lives={s.lives} data-wave={s.wave}>
      <Hud items={[['Score', s.score], ['Best', best], ['Lives', '❤️'.repeat(Math.max(0, s.lives)) || '—'], ['Planet', PLANETS[Math.min(s.wave - 1, 5)]]]}>
        {s.phase !== 'play'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        {s.phase === 'paused' && <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="game-canvas mx-auto w-full max-w-[720px] rounded-2xl shadow"
        onPointerMove={pointer} onPointerDown={pointer} onPointerUp={() => keys.current.delete(' ')} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-5" onPointerDown={() => keys.current.add('arrowleft')} onPointerUp={() => keys.current.delete('arrowleft')} onPointerLeave={() => keys.current.delete('arrowleft')}>⟲ Orbit</button>
        <button type="button" className="btn-primary !px-5" onPointerDown={() => keys.current.add(' ')} onPointerUp={() => keys.current.delete(' ')}>🔫 Fire</button>
        <button type="button" className="btn-secondary !px-5" onPointerDown={() => keys.current.add('arrowright')} onPointerUp={() => keys.current.delete('arrowright')} onPointerLeave={() => keys.current.delete('arrowright')}>Orbit ⟳</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ orbit the rim (or drag) · hold Space to fire into the core · spiral 50, rim 100, diving 200, satellite 500.</p>
    </div>
  );
}
