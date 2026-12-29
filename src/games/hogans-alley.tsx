import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Hogan's Alley: light-gun training range. Targets pop up in the windows —
// shoot the gangsters (🔫), never the innocents (🧑‍🤝‍🧑 citizens, 👮 officer,
// 👵 granny). Six shots per magazine, then reload. Rounds get faster.
const W = 720, H = 440;
interface Target { win: number; kind: 'gang' | 'citizen' | 'cop' | 'granny'; t: number; life: number; hit: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; targets: Target[]; spawnT: number;
  score: number; hits: number; shots: number; ammo: number; round: number; quota: number;
  lives: number; msg: string; flash: number;
}
const fresh = (): S => ({ phase: 'ready', targets: [], spawnT: 0, score: 0, hits: 0, shots: 0,
  ammo: 6, round: 1, quota: 8, lives: 3, flash: 0,
  msg: '🎯 Hogan\'s Alley training: shoot only the 🔫 gangsters! Innocents cost a life. Six shots, then R to reload.' });
const FACE: Record<Target['kind'], string> = { gang: '🦹', citizen: '🧑', cop: '👮', granny: '👵' };

export default function HogansAlley() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('hogans-alley'); const s = ref.current;

  const shoot = (x: number, y: number) => {
    const cur = ref.current;
    if (cur.phase !== 'play') return;
    if (cur.ammo <= 0) { cur.msg = '🔫 Click! Empty magazine — press R to reload!'; sfx.hit(); sync(); return; }
    cur.ammo--; cur.shots++; cur.flash = 0.08; sfx.click();
    // windows: 3 cols x 2 rows
    const col = Math.floor(x / (W / 3)), row = Math.floor((y - 60) / 170);
    const win = row * 3 + col;
    const t = cur.targets.find((tg) => tg.win === win && !tg.hit);
    if (t && y > 60) {
      t.hit = true;
      if (t.kind === 'gang') {
        cur.hits++; const pts = 300 + cur.round * 50; cur.score += pts; sfx.score();
        cur.msg = `💥 Gangster down! +${pts}. ${cur.quota - cur.hits} to quota.`;
        if (cur.hits >= cur.quota) {
          cur.round++; cur.hits = 0; cur.quota += 2; cur.ammo = 6; cur.targets = [];
          cur.msg = `🏆 Round clear! Round ${cur.round}: bag ${cur.quota} gangsters, they pop up faster!`;
          sfx.win();
        }
      } else {
        cur.lives--; cur.score = Math.max(0, cur.score - 500); sfx.hit();
        cur.msg = `😱 You shot an innocent ${FACE[t.kind]}! −500 and a life. ${cur.lives} lives left.`;
        if (cur.lives <= 0) { cur.phase = 'over'; submit(cur.score); sfx.over(); cur.msg = `🚨 Training failed — too many innocents hit. Final score ${cur.score}.`; }
      }
    } else cur.msg = '💨 Missed! Aim for the windows.';
    submit(cur.score); sync();
  };
  const reload = () => { const cur = ref.current; if (cur.phase === 'play' && cur.ammo < 6) { cur.ammo = 6; cur.msg = '🔄 Reloaded — 6 shots ready.'; sfx.click(); sync(); } };

  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.flash = Math.max(0, cur.flash - dt);
    cur.spawnT -= dt;
    for (const t of cur.targets) t.t += dt;
    const escaped = cur.targets.filter((t) => !t.hit && t.kind === 'gang' && t.t > t.life);
    if (escaped.length) { cur.msg = '🦹 A gangster slipped away! Shoot faster!'; }
    cur.targets = cur.targets.filter((t) => t.t < t.life + (t.hit ? 0.4 : 0));
    if (cur.spawnT <= 0 && cur.targets.filter((t) => !t.hit).length < 3) {
      cur.spawnT = Math.max(0.55, 1.25 - cur.round * 0.09);
      const free = [0, 1, 2, 3, 4, 5].filter((w) => !cur.targets.some((t) => t.win === w && !t.hit));
      if (free.length) {
        const win = free[Math.floor(Math.random() * free.length)];
        const roll = Math.random();
        const kind: Target['kind'] = roll < 0.62 ? 'gang' : roll < 0.78 ? 'citizen' : roll < 0.9 ? 'cop' : 'granny';
        cur.targets.push({ win, kind, t: 0, life: Math.max(0.85, 1.9 - cur.round * 0.13), hit: false });
      }
    }
    draw(); sync();
  });
  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, W, 60);
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 26px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('🎯 HOGAN\'S ALLEY 🎯', W / 2, 38);
    for (let win = 0; win < 6; win++) {
      const col = win % 3, row = Math.floor(win / 3);
      const x = col * (W / 3) + 26, y = 60 + row * 170 + 16, w = W / 3 - 52, h = 140;
      ctx.fillStyle = '#0f172a'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#b45309'; ctx.lineWidth = 7; ctx.strokeRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(180,83,9,.55)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.stroke();
      const t = cur.targets.find((tg) => tg.win === win);
      if (t) {
        const pop = Math.min(1, t.t / 0.16) * (t.t > t.life - 0.16 && !t.hit ? Math.max(0, (t.life - t.t) / 0.16) : 1);
        ctx.font = '74px system-ui';
        ctx.fillText(t.hit && t.kind === 'gang' ? '💥' : FACE[t.kind], x + w / 2, y + h - 26 - pop * 52);
        if (t.kind === 'gang' && !t.hit) { ctx.font = '34px system-ui'; ctx.fillText('🔫', x + w / 2 + 52, y + h - 52 - pop * 52); }
        if (!t.hit) {
          ctx.fillStyle = t.kind === 'gang' ? '#ef4444' : '#22c55e';
          ctx.fillRect(x + 8, y + h - 12, (w - 16) * Math.max(0, 1 - t.t / t.life), 6);
        }
      }
    }
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('🔫 ' + '●'.repeat(cur.ammo) + '○'.repeat(6 - cur.ammo), 16, H - 14);
    ctx.textAlign = 'right'; ctx.fillText('❤️'.repeat(Math.max(0, cur.lives)), W - 16, H - 14);
    if (cur.flash > 0) { ctx.fillStyle = 'rgba(250,204,21,.28)'; ctx.fillRect(0, 0, W, H); }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    if (e.key === 'r' || e.key === 'R') reload();
    else if (/^[1-6]$/.test(e.key)) {
      const win = Number(e.key) - 1;
      shoot((win % 3) * (W / 3) + W / 6, 60 + Math.floor(win / 3) * 170 + 90);
    } else if (e.key === ' ' && ref.current.phase === 'ready') { e.preventDefault(); ref.current.phase = 'play'; sync(); }
  }, []); // eslint-disable-line

  return (
    <div data-testid="hogans-board" data-phase={s.phase} data-score={s.score} data-hits={s.hits}
      data-shots={s.shots} data-ammo={s.ammo} data-round={s.round} data-lives={s.lives}
      data-gang-windows={s.targets.filter((t) => t.kind === 'gang' && !t.hit).map((t) => t.win).join(',')}>
      <Hud items={[['Score', s.score], ['Round', s.round], ['Bagged', `${s.hits}/${s.quota}`], ['Ammo', s.ammo], ['Lives', '❤️'.repeat(Math.max(0, s.lives))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-slate-100 px-4 py-2 text-sm font-medium dark:bg-slate-900" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Hogan's Alley shooting range"
        className="w-full cursor-crosshair rounded-2xl shadow-lg"
        onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); shoot(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H); }} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current.phase = 'play'; sync(); }}>▶ Start training</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); ref.current.phase = 'play'; sync(); }}>Train again ▶</button>}
        <button type="button" className="btn-secondary !px-6 !py-3" onClick={reload}>🔄 Reload (R)</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Click / tap windows or keys 1–6 · R reloads · shoot 🦹🔫 only — 🧑 👮 👵 are innocent!</p>
    </div>
  );
}
