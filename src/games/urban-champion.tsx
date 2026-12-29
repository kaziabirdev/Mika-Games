import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Urban Champion: street brawler. High and low punches, block, and
// push your rival down the street — knock him into the open manhole
// or drain his stamina. Watch for falling flowerpots!
const W = 720, H = 420, GROUND = 348;
interface S {
  phase: 'ready' | 'play' | 'paused' | 'round-over' | 'over';
  x: number; ox: number; hp: number; ohp: number; face: number;
  punch: number; opunch: number; block: boolean; oblock: number;
  aiT: number; pot: { x: number; y: number; vy: number } | null; potT: number;
  score: number; hits: number; round: number; wins: number; losses: number;
  keys: Set<string>; cd: number; ocd: number; msg: string;
}
const fresh = (): S => ({ phase: 'ready', x: 250, ox: 430, hp: 10, ohp: 10, face: 1,
  punch: 0, opunch: 0, block: false, oblock: 0, aiT: 0, pot: null, potT: 7,
  score: 0, hits: 0, round: 1, wins: 0, losses: 0, keys: new Set(), cd: 0, ocd: 0,
  msg: '🥊 Urban Champion! Punch high (X) and low (Z), block with ▼, and push your rival into the manhole 🕳️ at the end of the street!' });
const resetRound = (cur: S) => { cur.x = 250; cur.ox = 430; cur.hp = 10; cur.ohp = 10; cur.pot = null; cur.potT = 7; cur.phase = 'play'; };

export default function UrbanChampion() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('urban-champion'); const s = ref.current;
  const start = () => { const cur = ref.current; if (cur.phase === 'ready') { cur.phase = 'play'; sync(); } };
  const endRound = (cur: S, won: boolean, why: string) => {
    if (won) { cur.wins++; cur.score += 1000; } else cur.losses++;
    submit(cur.score);
    if (cur.wins >= 2 || cur.losses >= 2) {
      cur.phase = 'over';
      cur.msg = `${why} Rounds ${cur.wins}-${cur.losses} — ${cur.wins > cur.losses ? '🏆 Urban Champion!' : '🤖 Your rival takes the street!'}`;
      if (cur.wins > cur.losses) sfx.win(); else sfx.over();
    } else {
      cur.phase = 'round-over';
      cur.msg = `${why} Rounds ${cur.wins}-${cur.losses} — first to 2.`;
      sfx.score();
    }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.cd -= dt; cur.ocd -= dt; cur.punch -= dt; cur.opunch -= dt; cur.oblock -= dt;
    cur.block = cur.keys.has('arrowdown') || cur.keys.has('s');
    const left = cur.keys.has('arrowleft') || cur.keys.has('a');
    const right = cur.keys.has('arrowright') || cur.keys.has('d');
    if (!cur.block) cur.x += ((right ? 230 : 0) - (left ? 230 : 0)) * dt;
    cur.x = Math.max(50, Math.min(665, cur.x));
    if (cur.x > cur.ox - 52) cur.x = cur.ox - 52;
    // player punch
    const dist = cur.ox - cur.x;
    if ((cur.keys.has('x') || cur.keys.has('z')) && cur.cd <= 0 && !cur.block) {
      cur.cd = 0.42; cur.punch = 0.22; sfx.click();
      if (dist < 96) {
        if (cur.oblock > 0) { cur.msg = '🛡️ Blocked! Mix high and low punches.'; cur.ox += 8; }
        else {
          cur.ohp--; cur.hits++; cur.score += 100; cur.ox += 26; sfx.hit();
          cur.msg = `👊 ${cur.keys.has('x') ? 'High' : 'Low'} punch lands! Rival stamina ${Math.max(0, cur.ohp)}. Push him to the manhole!`;
        }
      }
    }
    // rival AI
    cur.aiT -= dt;
    if (cur.aiT <= 0) {
      cur.aiT = 0.45 + Math.random() * 0.5;
      const r = Math.random();
      if (dist > 92) cur.ox -= 34 + cur.round * 6;
      else if (r < 0.42 && cur.ocd <= 0) {
        cur.ocd = 0.8; cur.opunch = 0.22;
        if (cur.block) { cur.msg = '🛡️ You block the punch! Counter now!'; cur.x -= 6; }
        else { cur.hp--; cur.x -= 24; sfx.hit(); cur.msg = `💥 Rival punches you! Stamina ${Math.max(0, cur.hp)} — block with ▼!`; }
      } else if (r < 0.62) cur.oblock = 0.7;
      else cur.ox += Math.random() < 0.5 ? -22 : 18;
    }
    cur.ox = Math.max(cur.x + 52, Math.min(690, cur.ox));
    // falling flowerpot
    cur.potT -= dt;
    if (!cur.pot && cur.potT <= 0) { cur.pot = { x: cur.x + (Math.random() * 160 - 80), y: 40, vy: 60 }; cur.potT = 8 + Math.random() * 6; cur.msg = '🪴 A flowerpot falls from the window — move!'; }
    if (cur.pot) {
      cur.pot.vy += 900 * dt; cur.pot.y += cur.pot.vy * dt;
      if (cur.pot.y > GROUND - 70 && Math.abs(cur.pot.x - cur.x) < 34) {
        cur.hp -= 2; cur.pot = null; sfx.hit(); cur.msg = '🪴 Flowerpot on the head! −2 stamina.';
      } else if (cur.pot.y > GROUND) { cur.pot = null; cur.score += 50; }
    }
    if (cur.ox >= 682) endRound(cur, true, '🕳️ Into the manhole he goes!');
    else if (cur.ohp <= 0) endRound(cur, true, '🥊 Knockout!');
    else if (cur.hp <= 0) endRound(cur, false, '💫 You are knocked out!');
    submit(cur.score); draw(); sync();
  });
  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#312e81'); grad.addColorStop(0.65, '#7c3aed'); grad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '58px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 6; i++) ctx.fillText(i % 2 ? '🏢' : '🏬', 70 + i * 125, GROUND - 66);
    ctx.fillStyle = '#292524'; ctx.fillRect(0, GROUND + 26, W, H - GROUND);
    ctx.fillStyle = '#facc15'; for (let i = 0; i < 9; i++) ctx.fillRect(30 + i * 82, GROUND + 52, 44, 6);
    ctx.font = '40px system-ui'; ctx.fillText('🕳️', 676, GROUND + 34);
    ctx.font = '15px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText('manhole!', 676, GROUND + 58);
    if (cur.pot) { ctx.font = '36px system-ui'; ctx.fillText('🪴', cur.pot.x, cur.pot.y); }
    // fighters
    ctx.font = '54px system-ui';
    ctx.fillText('🧍', cur.x, GROUND + 16);
    ctx.font = '34px system-ui';
    ctx.fillText(cur.block ? '🛡️' : '👊', cur.x + 26, GROUND - 28);
    if (cur.punch > 0) { ctx.font = '40px system-ui'; ctx.fillText('👊', cur.x + 52, GROUND - 42); }
    ctx.font = '54px system-ui';
    ctx.fillText('🧍', cur.ox, GROUND + 16);
    ctx.font = '34px system-ui';
    ctx.fillText(cur.oblock > 0 ? '🛡️' : '👊', cur.ox - 26, GROUND - 28);
    if (cur.opunch > 0) { ctx.font = '44px system-ui'; ctx.fillText('👊', cur.ox - 52, GROUND - 42); }
    // stamina bars
    ctx.fillStyle = '#22c55e'; ctx.fillRect(24, 18, 24 * Math.max(0, cur.hp), 14);
    ctx.fillStyle = '#ef4444'; ctx.fillRect(W - 24 - 24 * Math.max(0, cur.ohp), 18, 24 * Math.max(0, cur.ohp), 14);
    ctx.strokeStyle = '#fff'; ctx.strokeRect(24, 18, 240, 14); ctx.strokeRect(W - 264, 18, 240, 14);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('YOU', 24, 52); ctx.textAlign = 'right'; ctx.fillText('RIVAL', W - 24, 52);
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowdown', ' '].includes(k)) e.preventDefault();
    cur.keys.add(k);
    if (k === ' ' && cur.phase === 'ready') start();
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const touch = (k: string, down: boolean) => { if (down) ref.current.keys.add(k); else ref.current.keys.delete(k); };
  return (
    <div data-testid="urban-board" data-phase={s.phase} data-score={s.score} data-hits={s.hits}
      data-hp={s.hp} data-opp-hp={s.ohp} data-round={s.round} data-wins={s.wins} data-x={Math.round(s.x)} data-opp-x={Math.round(s.ox)}>
      <Hud items={[['Round', s.round], ['Rounds won', `${s.wins} – ${s.losses}`], ['Score', s.score], ['Hits', s.hits], ['Stamina', '❤️'.repeat(Math.max(0, s.hp))], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Urban Champion street" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'ready' && <button type="button" className="btn-primary !px-8 !py-3" onClick={start}>▶ Start the brawl</button>}
        {s.phase === 'round-over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; cur.round++; resetRound(cur); cur.msg = `Round ${cur.round} — fight!`; sync(); }}>Round {s.round + 1} ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); ref.current.phase = 'play'; sync(); }}>Fight again ▶</button>}
        {[['◀', 'arrowleft'], ['▶', 'arrowright'], ['▼ Block', 'arrowdown'], ['👊 Low', 'z'], ['👊 High', 'x']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => touch(k, true)} onPointerUp={() => touch(k, false)} onPointerLeave={() => touch(k, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · Z low punch · X high punch · ▼ block · push him into the 🕳️ manhole · dodge 🪴 flowerpots</p>
    </div>
  );
}
