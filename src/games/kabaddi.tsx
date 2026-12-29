import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Kabaddi: raid into enemy territory on one breath — tag defenders and
// cross back over the midline to score; cross the bonus line for +1.
// Then defend: time your tackle as the CPU raider lunges. First to 21,
// all-out bonus when a team is wiped.
const W = 720, H = 400, MID = W / 2, BONUS = W - 120;
interface Def { x: number; y: number; alive: boolean; t: number }
interface S {
  phase: 'ready' | 'raid' | 'defend' | 'over';
  x: number; y: number; breath: number; tagged: Set<number>; crossedBonus: boolean;
  defs: Def[]; you: number; cpu: number; yourTeam: number; cpuTeam: number;
  keys: Set<string>; msg: string; raidT: number; cpuRaider: { x: number; y: number; tagged: number; state: string; t: number };
  tackleCd: number; raids: number;
}
function fresh(): S {
  return { phase: 'ready', x: MID - 60, y: H / 2, breath: 100, tagged: new Set(), crossedBonus: false,
    defs: [], you: 0, cpu: 0, yourTeam: 7, cpuTeam: 7, keys: new Set(),
    msg: 'Raid! Cross the midline, tag defenders (touch), and get back before your breath runs out!',
    raidT: 0, cpuRaider: { x: MID + 60, y: H / 2, tagged: 0, state: 'enter', t: 0 }, tackleCd: 0, raids: 0 };
}
function makeDefs(n: number): Def[] {
  return Array.from({ length: n }, (_, i) => ({
    x: MID + 90 + (i % 3) * 105, y: 80 + Math.floor(i / 3) * 105 + (i % 2) * 34, alive: true, t: Math.random() * 4,
  }));
}
export default function Kabaddi() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused); pausedRef.current = paused;
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('kabaddi');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const startRaid = (cur: S) => {
    cur.phase = 'raid'; cur.x = MID - 60; cur.y = H / 2; cur.breath = 100;
    cur.tagged = new Set(); cur.crossedBonus = false; cur.raidT = 0;
    cur.defs = makeDefs(Math.max(1, cur.cpuTeam));
    cur.msg = `Your raid! ${cur.cpuTeam} defenders. Tag and return — breath is ticking!`;
  };
  const startDefend = (cur: S) => {
    cur.phase = 'defend'; cur.raidT = 0; cur.tackleCd = 0;
    cur.cpuRaider = { x: MID + 60, y: 90 + Math.random() * (H - 180), tagged: 0, state: 'enter', t: 0 };
    cur.msg = 'CPU raid! Move your defender (arrows) and press Space to tackle when he lunges!';
  };
  const checkEnd = (cur: S): boolean => {
    if (cur.you >= 21 || cur.cpu >= 21) {
      cur.phase = 'over';
      if (cur.you > cur.cpu) { submit(500 + cur.you * 40); sfx.win(); } else sfx.over();
      return true;
    }
    return false;
  };
  const start = () => { const cur = fresh(); sRef.current = cur; startRaid(cur); setPaused(false); sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      const cur = sRef.current;
      if (!e.repeat && e.key === ' ' && cur.phase === 'defend' && cur.tackleCd <= 0) {
        cur.tackleCd = 0.9;
        const d = Math.hypot(cur.cpuRaider.x - cur.x, cur.cpuRaider.y - cur.y);
        if (d < 78) {
          cur.you += 1 + cur.cpuRaider.tagged;
          cur.cpuTeam = Math.max(1, cur.cpuTeam - 0); // tackled raider out, revive one of yours
          cur.yourTeam = Math.min(7, cur.yourTeam + 1);
          cur.msg = `🤼 TACKLE! CPU raider caught — you +${1 + cur.cpuRaider.tagged}.`;
          sfx.score();
          if (!checkEnd(cur)) startRaid(cur);
        } else { cur.msg = 'Missed tackle! Wait until he is close…'; sfx.hit(); }
        sync();
      }
      cur.keys.add(e.key.toLowerCase());
      if (e.key === ' ' && cur.phase === 'ready') start();
    };
    const up = (e: KeyboardEvent) => sRef.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useRaf(!paused && (s.phase === 'raid' || s.phase === 'defend'), (dt) => {
    const cur = sRef.current;
    cur.raidT += dt; cur.tackleCd = Math.max(0, cur.tackleCd - dt);
    const moveX = (cur.keys.has('arrowright') || cur.keys.has('d') ? 1 : 0) - (cur.keys.has('arrowleft') || cur.keys.has('a') ? 1 : 0);
    const moveY = (cur.keys.has('arrowdown') || cur.keys.has('s') ? 1 : 0) - (cur.keys.has('arrowup') || cur.keys.has('w') ? 1 : 0);
    if (cur.phase === 'raid') {
      const sp = 255;
      cur.x += moveX * sp * dt; cur.y += moveY * sp * dt;
      cur.x = Math.max(26, Math.min(W - 26, cur.x)); cur.y = Math.max(36, Math.min(H - 30, cur.y));
      if (cur.x > MID) cur.breath -= dt * 9.5;
      if (cur.x > BONUS && !cur.crossedBonus && cur.cpuTeam >= 6) { cur.crossedBonus = true; cur.msg = '⭐ Bonus line crossed! Get home for the extra point!'; }
      for (let i = 0; i < cur.defs.length; i++) {
        const d = cur.defs[i]; d.t += dt;
        if (!d.alive) continue;
        // defenders shadow the raider but keep a respectful distance
        const dx = cur.x - d.x, dy = cur.y - d.y, m = Math.hypot(dx, dy) || 1;
        if (m > 86) { d.x += dx / m * 88 * dt; d.y += dy / m * 88 * dt; }
        else if (m < 52 && !cur.tagged.has(i)) { d.x -= dx / m * 130 * dt; d.y -= dy / m * 130 * dt; }
        d.x = Math.max(MID + 24, Math.min(W - 30, d.x)); d.y = Math.max(40, Math.min(H - 34, d.y));
        if (m < 40 && !cur.tagged.has(i)) {
          cur.tagged.add(i); sfx.score();
          cur.msg = `✋ Tagged ${cur.tagged.size}! Now cross back over the midline!`;
        }
        // grapple danger: two close defenders can hold you
        const close = cur.defs.filter((o) => o.alive && Math.hypot(o.x - cur.x, o.y - cur.y) < 58).length;
        if (close >= 2 && cur.x > MID) cur.breath -= dt * 14;
      }
      if (cur.x <= MID && cur.raidT > 0.6 && (cur.tagged.size > 0 || cur.crossedBonus)) {
        const pts = cur.tagged.size + (cur.crossedBonus ? 1 : 0);
        cur.you += pts; cur.raids++;
        cur.cpuTeam -= cur.tagged.size;
        cur.yourTeam = Math.min(7, cur.yourTeam + cur.tagged.size);
        if (cur.cpuTeam <= 0) { cur.you += 2; cur.cpuTeam = 7; cur.msg = `🔥 ALL-OUT! +${pts + 2} total. CPU team revived.`; }
        else cur.msg = `🏃 Safe home! +${pts} point${pts > 1 ? 's' : ''}.`;
        sfx.win();
        if (!checkEnd(cur)) startDefend(cur);
      } else if (cur.breath <= 0) {
        cur.cpu += 1; cur.yourTeam = Math.max(1, cur.yourTeam - 1); cur.cpuTeam = Math.min(7, cur.cpuTeam + 1);
        cur.msg = '😮‍💨 Breath gone — raid failed! CPU +1.';
        sfx.hit();
        if (!checkEnd(cur)) startDefend(cur);
      }
    } else if (cur.phase === 'defend') {
      const sp = 265;
      cur.x += moveX * sp * dt; cur.y += moveY * sp * dt;
      cur.x = Math.max(26, Math.min(MID - 16, cur.x)); cur.y = Math.max(36, Math.min(H - 30, cur.y));
      const r = cur.cpuRaider; r.t += dt;
      if (r.state === 'enter') {
        r.x -= 150 * dt; r.y += Math.sin(r.t * 3) * 90 * dt;
        if (r.x < MID - 130) { r.state = 'lunge'; r.t = 0; }
      } else if (r.state === 'lunge') {
        // dart at the defender, tag chance, then retreat
        const dx = cur.x - r.x, dy = cur.y - r.y, m = Math.hypot(dx, dy) || 1;
        r.x += dx / m * 215 * dt; r.y += dy / m * 215 * dt;
        if (m < 46 && r.tagged === 0) { r.tagged = 1 + Math.floor(Math.random() * 2); cur.msg = `✋ CPU tagged ${r.tagged}! Tackle him before he crosses back!`; }
        if (r.t > 1.5) { r.state = 'retreat'; }
      } else {
        r.x += 240 * dt;
        if (r.x > MID + 30) {
          const pts = Math.max(1, r.tagged);
          cur.cpu += pts;
          cur.yourTeam -= Math.min(cur.yourTeam - 1, pts);
          cur.cpuTeam = Math.min(7, cur.cpuTeam + pts);
          if (cur.yourTeam <= 1 && pts >= 3) { cur.cpu += 2; cur.yourTeam = 7; cur.msg = `🔥 ALL-OUT against you! CPU +${pts + 2}.`; }
          else cur.msg = `CPU raider escaped with +${pts}. Your raid next!`;
          sfx.hit();
          if (!checkEnd(cur)) startRaid(cur);
        }
      }
      r.y = Math.max(40, Math.min(H - 34, r.y));
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    g.fillStyle = '#fef3c7'; g.fillRect(0, 0, MID, H);
    g.fillStyle = '#dbeafe'; g.fillRect(MID, 0, MID, H);
    g.strokeStyle = '#92400e'; g.lineWidth = 4;
    g.strokeRect(14, 14, W - 28, H - 28);
    g.strokeStyle = '#dc2626'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(MID, 14); g.lineTo(MID, H - 14); g.stroke();
    g.strokeStyle = '#f59e0b'; g.lineWidth = 3; g.setLineDash([8, 6]);
    g.beginPath(); g.moveTo(BONUS, 14); g.lineTo(BONUS, H - 14); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#92400e'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center';
    g.fillText('YOUR HALF', MID / 2, 34);
    g.fillText('CPU HALF', MID + MID / 2, 34);
    g.fillStyle = '#b45309'; g.fillText('BONUS LINE', BONUS, H - 20);
    g.font = '36px serif';
    if (cur.phase === 'raid' || cur.phase === 'ready') {
      cur.defs.forEach((d, i) => { if (d.alive) g.fillText(cur.tagged.has(i) ? '😵' : '🧍', d.x, d.y + 13); });
      g.fillText('🏃', cur.x, cur.y + 13);
      g.fillStyle = '#e7e5e4'; g.fillRect(16, H - 26, 220, 13);
      g.fillStyle = cur.breath < 30 ? '#dc2626' : '#16a34a'; g.fillRect(16, H - 26, 220 * Math.max(0, cur.breath) / 100, 13);
      g.fillStyle = '#1c1917'; g.font = 'bold 11px sans-serif'; g.textAlign = 'left'; g.fillText('BREATH (kabaddi-kabaddi…)', 20, H - 16);
    } else {
      g.fillText('🧍', cur.x, cur.y + 13);
      g.fillText('🏃', cur.cpuRaider.x, cur.cpuRaider.y + 13);
      if (cur.tackleCd <= 0) { g.strokeStyle = '#16a34a'; g.lineWidth = 3; g.beginPath(); g.arc(cur.x, cur.y, 44, 0, 7); g.stroke(); }
    }
  };
  const press = (k: string, d: boolean) => {
    if (d) window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    else window.dispatchEvent(new KeyboardEvent('keyup', { key: k }));
  };
  const btn = (k: string, label: string, primary = false) => (
    <button type="button" className={`${primary ? 'btn-primary' : 'btn-secondary'} min-w-0 !py-3`}
      onPointerDown={() => press(k, true)} onPointerUp={() => press(k, false)} onPointerLeave={() => press(k, false)}>{label}</button>
  );
  return (
    <div data-testid="kabaddi-board" data-phase={s.phase} data-you={s.you} data-cpu={s.cpu} data-breath={Math.round(s.breath)} data-tagged={s.tagged.size}>
      <Hud items={[['You', s.you], ['CPU', s.cpu], ['Teams', `${s.yourTeam}v${s.cpuTeam}`], ['Phase', s.phase === 'raid' ? '🏃 Raid' : s.phase === 'defend' ? '🤼 Defend' : s.phase], ['Best', best]]}>
        {s.phase === 'ready' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start match</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Play again</button>}
        {(s.phase === 'raid' || s.phase === 'defend') && <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {s.phase === 'over' ? `🏟️ Full time: You ${s.you} – ${s.cpu} CPU. ${s.you > s.cpu ? '🏆 Champions!' : 'CPU takes it.'}` : paused ? 'Paused.' : s.msg}
      </p>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-2xl shadow" aria-label="Kabaddi game canvas" />
      <div className="mt-3 grid grid-cols-5 gap-2">
        {btn('ArrowLeft', '◀')}{btn('ArrowRight', '▶')}{btn('ArrowUp', '▲')}{btn('ArrowDown', '▼')}{btn(' ', '🤼 Tackle', true)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Raid: tag defenders and cross back before breath ends. Defend: Space tackles when the raider is in your green ring. First to 21!</p>
    </div>
  );
}
