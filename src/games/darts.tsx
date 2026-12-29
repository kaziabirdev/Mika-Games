import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Darts 501 vs CPU: aim with a swaying hand (mouse/touch/arrows), throw with
// click/Space. Real board: doubles, trebles, 25/bull. Exact finish wins
// (no double-out — labelled), bust if you overshoot or leave 1.
const SIZE = 560, CX = SIZE / 2, CY = SIZE / 2, R = 248;
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// ring radii as fractions of R
const RINGS = { bull: 0.07, outerBull: 0.16, trebleIn: 0.52, trebleOut: 0.60, doubleIn: 0.92, doubleOut: 1.0 };

export function scoreAt(x: number, y: number): { score: number; label: string } {
  const dx = x - CX, dy = y - CY;
  const r = Math.hypot(dx, dy) / R;
  if (r <= RINGS.bull) return { score: 50, label: 'Bullseye 50!' };
  if (r <= RINGS.outerBull) return { score: 25, label: 'Outer bull 25' };
  if (r > RINGS.doubleOut) return { score: 0, label: 'Miss' };
  let angle = Math.atan2(dy, dx) + Math.PI / 2; // 0 = top (20)
  if (angle < 0) angle += Math.PI * 2;
  const seg = Math.floor(((angle + Math.PI / 20) % (Math.PI * 2)) / (Math.PI / 10));
  const base = ORDER[seg];
  if (r >= RINGS.doubleIn) return { score: base * 2, label: `Double ${base}` };
  if (r >= RINGS.trebleIn && r <= RINGS.trebleOut) return { score: base * 3, label: `Treble ${base}!` };
  return { score: base, label: `${base}` };
}
function targetPoint(score: number): [number, number] {
  if (score === 50) return [CX, CY];
  if (score === 25) return [CX, CY - R * 0.115];
  for (const mult of [3, 2, 1]) {
    if (score % mult === 0 && ORDER.includes(score / mult)) {
      const seg = ORDER.indexOf(score / mult);
      const angle = seg * (Math.PI / 10) - Math.PI / 2;
      const rr = mult === 3 ? R * 0.56 : mult === 2 ? R * 0.96 : R * 0.76;
      return [CX + Math.cos(angle) * rr, CY + Math.sin(angle) * rr];
    }
  }
  return [CX, CY - R * 0.56]; // treble 20
}

interface Dart { x: number; y: number; label: string; cpu: boolean }

export default function Darts() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const aimRef = useRef<[number, number]>([CX, CY - R * 0.56]);
  const [scores, setScores] = useState<[number, number]>([501, 501]);
  const [turn, setTurn] = useState<0 | 1>(0);
  const [dartsLeft, setDartsLeft] = useState(3);
  const [roundStart, setRoundStart] = useState(501);
  const [darts, setDarts] = useState<Dart[]>([]);
  const [message, setMessage] = useState('Your throw — aim for treble 20!');
  const [level, setLevel] = useState(2);
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState<0 | 1 | null>(null);
  const [thrown, setThrown] = useState(0);
  const { best, submit } = useHighScore('darts-wins');
  const winsRef = useRef(0);
  const stateRef = useRef({ scores, turn, dartsLeft, roundStart, winner, paused, level });
  stateRef.current = { scores, turn, dartsLeft, roundStart, winner, paused, level };

  const reset = (lv = level) => {
    setLevel(lv); setScores([501, 501]); setTurn(0); setDartsLeft(3); setRoundStart(501);
    setDarts([]); setWinner(null); setThrown(0); setPaused(false);
    setMessage('Your throw — aim for treble 20!');
  };

  const applyThrow = (who: 0 | 1, x: number, y: number) => {
    const st = stateRef.current;
    if (st.winner !== null || st.paused) return;
    const { score, label } = scoreAt(x, y);
    setDarts((d) => [...d.slice(-5), { x, y, label, cpu: who === 1 }]);
    const remaining = st.scores[who] - score;
    const name = who === 0 ? 'You' : 'CPU';
    if (remaining === 0) {
      setScores((s) => (who === 0 ? [0, s[1]] : [s[0], 0]));
      setWinner(who);
      setMessage(who === 0 ? `🎯 ${label} — checkout! You win!` : `CPU checks out with ${label}.`);
      if (who === 0) { winsRef.current += 1; submit(winsRef.current); sfx.win(); } else sfx.over();
      return;
    }
    if (remaining < 0 || remaining === 1) {
      // bust: whole round void
      setScores((s) => (who === 0 ? [st.roundStart, s[1]] : [s[0], st.roundStart]));
      setMessage(`💥 Bust! ${name} needed ${st.scores[who]}, hit ${label}. Round void.`);
      sfx.hit();
      endRound(who, st.scores[1 - who]);
      return;
    }
    const nextScores: [number, number] = who === 0 ? [remaining, st.scores[1]] : [st.scores[0], remaining];
    setScores(nextScores);
    sfx.click();
    if (st.dartsLeft <= 1) {
      setMessage(`${name}: ${label}. ${remaining} left.`);
      endRound(who, nextScores[1 - who]);
    } else {
      setDartsLeft(st.dartsLeft - 1);
      setMessage(`${name}: ${label}. ${remaining} left, ${st.dartsLeft - 1} darts to go.`);
    }
  };
  const endRound = (who: 0 | 1, nextPlayerScore: number) => {
    const next = (1 - who) as 0 | 1;
    setTimeout(() => {
      setTurn(next); setDartsLeft(3); setRoundStart(nextPlayerScore); setDarts([]);
      setMessage(next === 0 ? `Your throw — ${nextPlayerScore} to go.` : 'CPU is throwing…');
    }, 900);
  };

  const throwPlayer = () => {
    const st = stateRef.current;
    if (st.turn !== 0 || st.winner !== null || st.paused) return;
    const t = performance.now() / 1000;
    const sway = 13 - Math.min(6, (501 - st.scores[0]) / 90); // steadier as you settle? keep lively
    const x = aimRef.current[0] + Math.sin(t * 2.3) * sway + Math.sin(t * 5.1) * sway * 0.35;
    const y = aimRef.current[1] + Math.cos(t * 1.9) * sway + Math.cos(t * 4.3) * sway * 0.35;
    setThrown((n) => n + 1);
    applyThrow(0, x, y);
  };

  // CPU throws
  useEffect(() => {
    if (turn !== 1 || winner !== null || paused) return;
    const t = setTimeout(() => {
      const remaining = scores[1];
      let target = 60; // treble 20
      if (remaining <= 170) {
        // find a checkout-ish target: exact if possible with one dart
        if (remaining === 50 || remaining === 25 || (remaining <= 60 && (ORDER.includes(remaining) || (remaining % 2 === 0 && ORDER.includes(remaining / 2)) || (remaining % 3 === 0 && ORDER.includes(remaining / 3))))) target = remaining;
        else if (remaining > 60) target = Math.min(60, remaining - 40);
        else target = remaining - 16 > 0 ? remaining - 16 : 20;
      }
      const [tx, ty] = targetPoint(target);
      const sigma = [46, 30, 19][level - 1];
      const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      applyThrow(1, tx + gauss() * sigma, ty + gauss() * sigma);
    }, 950);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, dartsLeft, winner, paused, scores, level]);

  useKeys((e) => {
    const step = 14;
    if (e.key === 'ArrowLeft') aimRef.current[0] -= step;
    else if (e.key === 'ArrowRight') aimRef.current[0] += step;
    else if (e.key === 'ArrowUp') aimRef.current[1] -= step;
    else if (e.key === 'ArrowDown') aimRef.current[1] += step;
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); throwPlayer(); return; }
    else return;
    e.preventDefault();
  }, []);

  useRaf(!paused, () => draw());

  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.fillStyle = '#1c1917'; ctx.fillRect(0, 0, SIZE, SIZE);
    // segments
    for (let i = 0; i < 20; i++) {
      const a0 = i * (Math.PI / 10) - Math.PI / 2 - Math.PI / 20;
      const a1 = a0 + Math.PI / 10;
      const dark = i % 2 === 0;
      const wedge = (r0: number, r1: number, color: string) => {
        ctx.fillStyle = color; ctx.beginPath();
        ctx.arc(CX, CY, r1, a0, a1); ctx.arc(CX, CY, r0, a1, a0, true); ctx.closePath(); ctx.fill();
      };
      wedge(R * RINGS.outerBull, R * RINGS.doubleOut, dark ? '#171717' : '#e7d8b7');
      wedge(R * RINGS.trebleIn, R * RINGS.trebleOut, dark ? '#dc2626' : '#16a34a');
      wedge(R * RINGS.doubleIn, R * RINGS.doubleOut, dark ? '#dc2626' : '#16a34a');
      // number
      const na = i * (Math.PI / 10) - Math.PI / 2;
      ctx.fillStyle = '#f5f5f4'; ctx.font = 'bold 19px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(ORDER[i]), CX + Math.cos(na) * (R + 21), CY + Math.sin(na) * (R + 21));
    }
    ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.arc(CX, CY, R * RINGS.outerBull, 0, 7); ctx.fill();
    ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(CX, CY, R * RINGS.bull, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(CX, CY, R, 0, 7); ctx.stroke();
    // darts
    for (const d of darts) {
      ctx.font = '24px serif'; ctx.textAlign = 'center';
      ctx.fillText(d.cpu ? '📌' : '🎯', d.x, d.y);
    }
    // aim crosshair with sway
    if (turn === 0 && winner === null && !paused) {
      const t = performance.now() / 1000;
      const sway = 13 - Math.min(6, (501 - scores[0]) / 90);
      const x = aimRef.current[0] + Math.sin(t * 2.3) * sway + Math.sin(t * 5.1) * sway * 0.35;
      const y = aimRef.current[1] + Math.cos(t * 1.9) * sway + Math.cos(t * 4.3) * sway * 0.35;
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 20, y); ctx.lineTo(x - 6, y); ctx.moveTo(x + 6, y); ctx.lineTo(x + 20, y);
      ctx.moveTo(x, y - 20); ctx.lineTo(x, y - 6); ctx.moveTo(x, y + 6); ctx.lineTo(x, y + 20);
      ctx.stroke();
    }
  };
  useEffect(() => { draw(); });

  return (
    <div>
      <Hud items={[['You', scores[0]], ['CPU', scores[1]], ['Darts', winner !== null ? '—' : '🎯'.repeat(dartsLeft)], ['Wins', Math.max(best, winsRef.current)]]}>
        {[1, 2, 3].map((l) => (
          <button key={l} type="button" className={`${level === l ? 'btn-primary' : 'btn-secondary'} !px-3 !py-2`} onClick={() => reset(l)}>{['Easy', 'Medium', 'Hard'][l - 1]}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => reset()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p data-testid="darts-message" data-thrown={thrown} className="mb-3 min-h-6 text-center font-semibold" aria-live="polite">{paused ? 'Paused' : message}</p>
      <div className="mx-auto w-full max-w-[520px]">
        <canvas ref={canvasRef} width={SIZE} height={SIZE} data-testid="darts-board"
          className="w-full touch-none rounded-2xl shadow-lg select-none" role="img" aria-label="Dartboard. Move to aim, click to throw."
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            aimRef.current = [(e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE];
          }}
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            aimRef.current = [(e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE];
            throwPlayer();
          }} />
      </div>
      {winner !== null && (
        <div className="mt-4 text-center">
          <button type="button" className="btn-primary" onClick={() => reset()}>Play again</button>
        </div>
      )}
      <p className="mt-3 text-center text-sm opacity-70">501 countdown, 3 darts per round. Aim with mouse/touch/arrows — your hand sways! Click or Space to throw. Exact finish wins (no double-out); overshooting busts the round.</p>
    </div>
  );
}
