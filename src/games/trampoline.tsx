import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Trampoline: Olympic trampolining. Build height by pressing Space
// at the bottom of each bounce, throw tricks with the arrow keys
// at the top, and land centred on the cross. Ten-bounce routine,
// then a final — form, difficulty and travel all score.
const W = 720, H = 470, BED = 400;
const TRICKS: Record<string, { name: string; diff: number }> = {
  arrowup: { name: 'Back Somersault', diff: 0.8 },
  arrowdown: { name: 'Front Somersault', diff: 0.8 },
  arrowleft: { name: 'Barani', diff: 1.0 },
  arrowright: { name: 'Full Twist', diff: 1.1 },
};
interface S {
  phase: 'ready' | 'bounce' | 'paused' | 'between' | 'over';
  program: number; bounce: number;
  y: number; vy: number; x: number; vx: number; height: number;
  score: number; clean: number; falls: number; tricks: number;
  spin: number; msg: string; rivals: number[]; flash: string;
  trickThisBounce: boolean; keys: Set<string>;
}
const fresh = (): S => ({
  phase: 'ready', program: 1, bounce: 0,
  y: BED, vy: 0, x: W / 2, vx: 0, height: 0,
  score: 0, clean: 0, falls: 0, tricks: 0, spin: 0, flash: '',
  rivals: [0, 0, 0], trickThisBounce: false, keys: new Set(),
  msg: '🤸 Trampoline! Press Space at the BOTTOM of each bounce to build height, tricks (▲▼◀▶) at the top, land on the ✚ cross. 10 bounces!',
});
const NAMES = ['🇨🇳 Li', '🇬🇧 Bryony', '🇧🇾 Ivan'];

export default function Trampoline() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('trampoline'); const s = ref.current;

  const start = () => {
    const cur = fresh();
    cur.phase = 'bounce';
    cur.vy = -520;
    cur.msg = '🤸 Routine started! Space at the bottom for height…';
    ref.current = cur;
    sync();
  };

  const press = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase === 'between') {
      cur.program = 2; cur.bounce = 0; cur.phase = 'bounce';
      cur.y = BED; cur.vy = -560; cur.x = W / 2; cur.vx = 0;
      cur.msg = '🏆 Final routine! Bigger tricks, same cross — go!';
      sync(); return;
    }
    if (cur.phase !== 'bounce') return;
    // timing: best at the very bottom of the bounce (y near BED, vy turning)
    const depth = Math.max(0, 1 - Math.abs(BED - cur.y) / 130);
    if (cur.y > BED - 96) {
      const boost = 130 + depth * 260;
      cur.vy = Math.max(cur.vy - boost, -1150);
      cur.flash = depth > 0.82 ? '⭐ PERFECT PUSH!' : depth > 0.5 ? '👍 Good push' : 'Push';
      if (depth > 0.82) { cur.score += 15; sfx.score(); } else sfx.click();
    } else {
      cur.flash = 'Too early!';
      sfx.hit();
    }
    sync();
  };

  const trick = (k: string) => {
    const cur = ref.current;
    if (cur.phase !== 'bounce' || cur.trickThisBounce) return;
    const t = TRICKS[k];
    if (!t) return;
    if (cur.height < 88) {
      cur.msg = '⚠️ Not enough height for a trick — build higher first!';
      sfx.hit(); sync(); return;
    }
    cur.trickThisBounce = true;
    cur.tricks++;
    cur.spin += (k === 'arrowleft' || k === 'arrowdown' ? -1 : 1) * Math.PI * 2;
    const pts = Math.round(t.diff * (cur.height / 14) * (cur.program === 2 ? 1.3 : 1));
    cur.score += pts;
    cur.flash = `${t.name}! +${pts}`;
    cur.msg = `🌀 ${t.name} at ${Math.round(cur.height / 28)}m — difficulty ${t.diff.toFixed(1)}, +${pts}!`;
    sfx.score();
    sync();
  };

  useRaf(s.phase === 'bounce', (dt) => {
    const cur = ref.current;
    cur.vy += 1150 * dt;
    cur.y += cur.vy * dt;
    cur.x += cur.vx * dt;
    cur.height = Math.max(0, BED - cur.y);
    // gentle drift toward edges if tricks throw you off-centre
    if (cur.y >= BED && cur.vy > 0) {
      cur.bounce++;
      const travel = Math.abs(cur.x - W / 2);
      if (travel > 215) {
        cur.falls++;
        cur.score = Math.max(0, cur.score - 120);
        cur.msg = '💥 Off the trampoline! −120. Back to the cross…';
        cur.x = W / 2; cur.vx = 0;
        sfx.over();
      } else if (travel < 42) {
        cur.clean++;
        cur.score += 25;
        cur.flash = '✚ Centred landing +25';
        sfx.eat();
      } else {
        cur.score += 8;
        cur.flash = 'Landing ok +8';
      }
      cur.trickThisBounce = false;
      // rebound: keep most energy, small random travel
      cur.y = BED;
      cur.vy = -Math.max(430, Math.abs(cur.vy) * 0.94);
      cur.vx = (Math.random() - 0.5) * 46 + (W / 2 - cur.x) * 0.12;
      if (cur.bounce >= 10) {
        for (let i = 0; i < 3; i++) cur.rivals[i] += Math.round(300 + Math.random() * 260 + cur.program * 40);
        if (cur.program === 1) {
          cur.phase = 'between';
          cur.msg = `🤸 Routine done! Score so far ${cur.score}. Rivals: ${NAMES.map((n, i) => `${n} ${cur.rivals[i]}`).join(' · ')}. Press Space for the final!`;
          sfx.win();
        } else {
          cur.phase = 'over';
          submit(cur.score);
          const place = 1 + cur.rivals.filter((r) => r > cur.score).length;
          cur.msg = place === 1
            ? `🏆 GOLD! ${cur.score} points — Olympic trampoline champion!`
            : `🤸 Finished ${place}${place === 2 ? 'nd' : place === 3 ? 'rd' : 'th'} with ${cur.score}. Rivals: ${NAMES.map((n, i) => `${n} ${cur.rivals[i]}`).join(' · ')}`;
          if (place === 1) sfx.win(); else sfx.over();
        }
      }
      submit(cur.score);
    }
    draw(); sync();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#082f49'); grad.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '26px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 10; i++) ctx.fillText(i % 2 ? '🎉' : '👏', 46 + i * 70, 40);
    // height markers
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'left';
    for (let m = 2; m <= 10; m += 2) {
      const y = BED - m * 28;
      ctx.fillText(`${m}m`, 18, y + 4);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.moveTo(52, y); ctx.lineTo(W - 30, y); ctx.stroke();
    }
    // trampoline
    const dip = Math.max(0, Math.min(26, (cur.y - (BED - 10)) * 0.7));
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 230, BED + 12);
    ctx.quadraticCurveTo(W / 2, BED + 12 + dip * 2, W / 2 + 230, BED + 12);
    ctx.stroke();
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(W / 2 - 250, BED + 12); ctx.lineTo(W / 2 - 230, BED + 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W / 2 + 230, BED + 12); ctx.lineTo(W / 2 + 250, BED + 12); ctx.stroke();
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 26px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('✚', W / 2, BED + 10);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 7;
    for (const lx of [W / 2 - 210, W / 2 + 210]) {
      ctx.beginPath(); ctx.moveTo(lx, BED + 14); ctx.lineTo(lx - 16, H - 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(lx, BED + 14); ctx.lineTo(lx + 16, H - 8); ctx.stroke();
    }
    // gymnast
    ctx.save();
    ctx.translate(cur.x, cur.y - 26);
    ctx.rotate(cur.spin % (Math.PI * 2));
    ctx.font = '52px system-ui';
    ctx.fillText(cur.vy < -60 ? '🤸' : '🧑', 0, 18);
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui';
    ctx.fillText(`${cur.program === 1 ? 'Routine' : 'FINAL'} · Bounce ${Math.min(10, cur.bounce + (cur.phase === 'bounce' ? 1 : 0))}/10 · Height ${(cur.height / 28).toFixed(1)}m`, W / 2, 66);
    if (cur.flash) {
      ctx.fillStyle = '#fde047'; ctx.font = 'bold 22px system-ui';
      ctx.fillText(cur.flash, W / 2, 96);
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === ' ' && !e.repeat) press();
    if (TRICKS[k] && !e.repeat) trick(k);
    if (k === 'p') { const cur = ref.current; cur.phase = cur.phase === 'paused' ? 'bounce' : 'paused'; sync(); }
  }, []); // eslint-disable-line

  return (
    <div data-testid="trampoline-board" data-phase={s.phase} data-score={s.score} data-bounce={s.bounce}
      data-program={s.program} data-clean={s.clean} data-tricks={s.tricks} data-falls={s.falls}>
      <Hud items={[['Routine', s.program === 1 ? 'Qualifying' : 'FINAL'], ['Bounce', `${Math.min(10, s.bounce)}/10`], ['Score', s.score], ['Tricks', s.tricks], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'bounce'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'bounce') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Trampoline arena" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {(s.phase === 'ready' || s.phase === 'over' || s.phase === 'between') && (
          <button type="button" className="btn-primary !px-8 !py-3" onClick={press}>
            🤸 {s.phase === 'between' ? 'Start final routine' : s.phase === 'over' ? 'Compete again' : 'Start routine'} ▶
          </button>
        )}
        <button type="button" aria-label="Push" className="btn-primary !px-6 !py-3" onPointerDown={press}>⬆️ Push (Space)</button>
        {[['▲ Back Somersault', 'arrowup'], ['▼ Front Somersault', 'arrowdown'], ['◀ Barani', 'arrowleft'], ['▶ Full Twist', 'arrowright']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-4 !py-3" onPointerDown={() => trick(k)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Space at the bottom = height · ▲▼◀▶ tricks at the top (one per bounce) · land on ✚ · 10 bounces + final vs 3 rivals</p>
    </div>
  );
}
