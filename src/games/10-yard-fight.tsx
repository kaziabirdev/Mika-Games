import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// 10-Yard Fight: carry the football up the field. Gain 10 yards in
// 4 downs to keep the drive alive, dodge or stiff-arm tacklers, and
// reach the end zone. Quarters get faster and denser.
const W = 720, H = 420;
interface Tackler { x: number; y: number; vx: number; down: number }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'tackled' | 'over';
  x: number; yards: number; toGo: number; down: number; driveStart: number;
  score: number; touchdowns: number; quarter: number; tacklers: Tackler[];
  spawnT: number; stiffCd: number; keys: Set<string>; msg: string; gained: number;
}
const fresh = (): S => ({ phase: 'ready', x: W / 2, yards: 20, toGo: 10, down: 1, driveStart: 20,
  score: 0, touchdowns: 0, quarter: 1, tacklers: [], spawnT: 0.6, stiffCd: 0, keys: new Set(), gained: 0,
  msg: '🏈 10-Yard Fight! You have the ball at your 20. Gain 10 yards in 4 downs, dodge tacklers, stiff-arm with Space, reach the end zone!' });

export default function TenYardFight() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('10-yard-fight'); const s = ref.current;
  const start = () => { const cur = ref.current; if (cur.phase === 'ready') { cur.phase = 'play'; sync(); } };
  const newPlay = (cur: S) => { cur.tacklers = []; cur.x = W / 2; cur.spawnT = 0.7; cur.phase = 'play'; };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    const left = cur.keys.has('arrowleft') || cur.keys.has('a');
    const right = cur.keys.has('arrowright') || cur.keys.has('d');
    const boost = cur.keys.has('arrowup') || cur.keys.has('w');
    cur.x = Math.max(60, Math.min(W - 60, cur.x + ((right ? 300 : 0) - (left ? 300 : 0)) * dt));
    const speed = (boost ? 7.5 : 4.6) + cur.quarter * 0.35;
    cur.yards += speed * dt; cur.gained += speed * dt;
    cur.score += Math.round(speed * dt * 2);
    cur.stiffCd -= dt;
    cur.spawnT -= dt;
    if (cur.spawnT <= 0) {
      cur.spawnT = Math.max(0.55, 1.25 - cur.quarter * 0.13);
      cur.tacklers.push({ x: 70 + Math.random() * (W - 140), y: -30, vx: 0, down: 0 });
    }
    const stiff = (cur.keys.has(' ') || cur.keys.has('x')) && cur.stiffCd <= 0;
    if (stiff) { cur.stiffCd = 1.1; sfx.click(); }
    let tackled = false;
    for (const t of cur.tacklers) {
      if (t.down > 0) { t.down -= dt; t.y += 190 * dt; continue; }
      t.y += (165 + cur.quarter * 16) * dt;
      t.vx = Math.max(-130, Math.min(130, (cur.x - t.x) * 1.15));
      t.x += t.vx * dt;
      const d = Math.hypot(t.x - cur.x, t.y - (H - 92));
      if (stiff && d < 92) { t.down = 1.6; cur.score += 150; sfx.hit(); cur.msg = '💪 Stiff-arm! Tackler down, keep running!'; }
      else if (d < 38) tackled = true;
    }
    cur.tacklers = cur.tacklers.filter((t) => t.y < H + 50);
    if (cur.yards >= 100) {
      cur.touchdowns++; cur.score += 1000; sfx.win();
      cur.quarter = Math.min(4, cur.quarter + 1);
      cur.yards = 20; cur.toGo = 10; cur.down = 1; cur.driveStart = 20; cur.gained = 0;
      cur.msg = `🏆 TOUCHDOWN! ${cur.touchdowns} so far. Quarter ${cur.quarter} — faster tacklers! New drive from your 20.`;
      newPlay(cur);
    } else if (tackled) {
      sfx.hit();
      const gain = Math.floor(cur.yards - cur.driveStart);
      if (gain >= cur.toGo) {
        cur.down = 1; cur.toGo = 10; cur.driveStart = Math.floor(cur.yards);
        cur.msg = `✅ Tackled after ${gain} yards — FIRST DOWN at the ${Math.floor(cur.yards)}!`;
      } else {
        cur.down++; cur.toGo -= Math.max(0, gain); cur.driveStart = Math.floor(cur.yards);
        if (cur.down > 4) {
          cur.phase = 'over'; submit(cur.score); sfx.over();
          cur.msg = `🏈 Turnover on downs at the ${Math.floor(cur.yards)}! Touchdowns ${cur.touchdowns}, score ${cur.score}.`;
        } else cur.msg = `🏈 Tackled! Gain ${gain}. Down ${cur.down}, ${cur.toGo} yards to go from the ${Math.floor(cur.yards)}.`;
      }
      if (cur.phase === 'play') { cur.phase = 'tackled'; }
    }
    submit(cur.score); draw(); sync();
  });
  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    ctx.fillStyle = '#15803d'; ctx.fillRect(0, 0, W, H);
    // yard lines scrolling
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
    const off = (cur.yards * 14) % 70;
    for (let y = -70 + off; y < H; y += 70) { ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(W - 40, y); ctx.stroke(); }
    ctx.fillStyle = '#fff';
    for (let y = -70 + off; y < H; y += 70) for (let i = 0; i < 9; i++) ctx.fillRect(90 + i * 68, y - 8, 4, 16);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.strokeRect(40, 8, W - 80, H - 16);
    // end zone hint
    if (cur.yards > 82) { ctx.fillStyle = '#1d4ed8'; ctx.fillRect(40, 8, W - 80, 54); ctx.fillStyle = '#fff'; ctx.font = 'bold 28px system-ui'; ctx.textAlign = 'center'; ctx.fillText('TOUCHDOWN!', W / 2, 46); }
    ctx.font = '46px system-ui'; ctx.textAlign = 'center';
    for (const t of cur.tacklers) ctx.fillText(t.down > 0 ? '💫' : '🏃', t.x, t.y);
    ctx.font = '58px system-ui';
    ctx.fillText('🏃', cur.x, H - 58);
    ctx.font = '24px system-ui';
    ctx.fillText('🏈', cur.x + 30, H - 70);
    if (cur.stiffCd > 0.85) { ctx.font = '40px system-ui'; ctx.fillText('💪', cur.x + 58, H - 104); }
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(12, 12, 330, 34);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`Ball on ${Math.min(99, Math.floor(cur.yards))} · Down ${cur.down} · ${cur.toGo} to go`, 22, 35);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', ' '].includes(k)) e.preventDefault();
    cur.keys.add(k);
    if (k === ' ' && cur.phase === 'ready') start();
    if (k === ' ' && cur.phase === 'tackled') { newPlay(cur); sync(); }
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const touch = (k: string, down: boolean) => { if (down) ref.current.keys.add(k); else ref.current.keys.delete(k); };
  return (
    <div data-testid="yard-board" data-phase={s.phase} data-score={s.score} data-yards={Math.floor(s.yards)}
      data-down={s.down} data-to-go={s.toGo} data-touchdowns={s.touchdowns} data-quarter={s.quarter} data-gained={Math.floor(s.gained)}>
      <Hud items={[['Quarter', s.quarter], ['Ball on', Math.min(99, Math.floor(s.yards))], ['Down', `${s.down} · ${s.toGo} to go`], ['Touchdowns', s.touchdowns], ['Score', s.score], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-green-50 px-4 py-2 text-sm font-medium dark:bg-green-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="10-Yard Fight football field" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>▶ Take the snap</button>}
        {s.phase === 'tackled' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { newPlay(ref.current); sync(); }}>Next play ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); ref.current.phase = 'play'; sync(); }}>New drive ▶</button>}
        {[['◀', 'arrowleft'], ['▶', 'arrowright'], ['▲ Sprint', 'arrowup'], ['💪 Stiff-arm', ' ']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => touch(k, true)} onPointerUp={() => touch(k, false)} onPointerLeave={() => touch(k, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ dodge · ▲ sprint · Space stiff-arm · gain 10 yards in 4 downs · touchdown = +1000</p>
    </div>
  );
}
