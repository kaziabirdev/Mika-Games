import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

type MoleKind = 'mole' | 'golden' | 'bomb';
interface Mole { kind: MoleKind; until: number; hit: boolean }
const HOLES = 9;
const GAME_SECONDS = 45;

export default function WhackAMole() {
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [moles, setMoles] = useState<(Mole | null)[]>(Array(HOLES).fill(null));
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS);
  const [level, setLevel] = useState(1);
  const [whacked, setWhacked] = useState(0);
  const { best, submit } = useHighScore('whack-a-mole');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const scoreRef = useRef(0);

  useEffect(() => { submit(score); }, [score, submit]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };

  const start = () => {
    clearTimers();
    setScore(0); scoreRef.current = 0; setCombo(0); setWhacked(0);
    setTimeLeft(GAME_SECONDS); setLevel(1);
    setMoles(Array(HOLES).fill(null));
    setState('playing');
    sfx.click();
  };
  const pause = () => { clearTimers(); setState('paused'); setMoles(Array(HOLES).fill(null)); };
  const resume = () => { setState('playing'); };

  // Clock + level
  useEffect(() => {
    if (state !== 'playing') return;
    const t = setInterval(() => {
      setTimeLeft((s) => {
        if (s <= 1) { clearTimers(); setMoles(Array(HOLES).fill(null)); setState('over'); sfx.win(); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [state]);
  useEffect(() => { setLevel(1 + Math.floor((GAME_SECONDS - timeLeft) / 12)); }, [timeLeft]);

  // Spawner
  useEffect(() => {
    if (state !== 'playing') return;
    let alive = true;
    const spawn = () => {
      if (!alive || stateRef.current !== 'playing') return;
      const lvl = 1 + Math.floor((GAME_SECONDS - timeLeft) / 12);
      setMoles((prev) => {
        const free = prev.map((m, i) => (m ? -1 : i)).filter((i) => i >= 0);
        if (!free.length) return prev;
        const hole = free[Math.floor(Math.random() * free.length)];
        const roll = Math.random();
        const kind: MoleKind = roll < 0.07 ? 'golden' : roll < 0.07 + Math.min(0.16, 0.05 + lvl * 0.025) ? 'bomb' : 'mole';
        const next = [...prev];
        const life = Math.max(620, 1250 - lvl * 130) * (kind === 'golden' ? 0.75 : 1);
        next[hole] = { kind, until: Date.now() + life, hit: false };
        later(() => {
          setMoles((cur) => {
            if (!cur[hole] || cur[hole]!.hit) return cur;
            const n = [...cur]; n[hole] = null;
            if (kind === 'mole') setCombo(0);
            return n;
          });
        }, life);
        return next;
      });
      const gap = Math.max(330, 780 - lvl * 95) * (0.7 + Math.random() * 0.6);
      later(spawn, gap);
    };
    later(spawn, 350);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const whack = (i: number) => {
    if (state !== 'playing') return;
    const mole = moles[i];
    if (!mole || mole.hit) { setCombo(0); beep(160, 0.06, 'square', 0.03); return; }
    setMoles((prev) => { const n = [...prev]; n[i] = { ...mole, hit: true }; return n; });
    later(() => setMoles((prev) => { const n = [...prev]; if (n[i]?.hit) n[i] = null; return n; }), 260);
    if (mole.kind === 'bomb') {
      setScore((s) => { scoreRef.current = Math.max(0, s - 50); return scoreRef.current; });
      setCombo(0); sfx.over(); beep(90, 0.3, 'sawtooth', 0.06);
    } else {
      const pts = mole.kind === 'golden' ? 50 : 10 + Math.min(20, combo * 2);
      setScore((s) => { scoreRef.current = s + pts; return scoreRef.current; });
      setCombo((c) => c + 1);
      setWhacked((w) => w + 1);
      beep(mole.kind === 'golden' ? 1250 : 620 + combo * 40, 0.07, 'triangle', 0.06);
    }
  };
  useKeys((e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= 9) whack(n - 1);
    if (e.key === ' ') { e.preventDefault(); if (state === 'playing') pause(); else if (state === 'paused') resume(); else start(); }
  }, [state, moles, combo]);

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Time', `${timeLeft}s`], ['Level', level], ['Combo', combo >= 2 ? `×${combo}` : '—']]}>
        {state === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={pause}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={state === 'paused' ? resume : start}><Play size={15} /> Play</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-hidden>
        <div className={`h-full rounded-full transition-all duration-1000 ${timeLeft <= 10 ? 'bg-red-500' : 'bg-gradient-to-r from-emerald-400 to-teal-500'}`} style={{ width: `${(timeLeft / GAME_SECONDS) * 100}%` }} />
      </div>
      <div className="relative mx-auto w-full max-w-[560px] overflow-hidden rounded-3xl bg-gradient-to-b from-sky-300 via-emerald-300 to-emerald-500 p-5 shadow-inner dark:from-sky-900 dark:via-emerald-900 dark:to-emerald-950 sm:p-7" data-testid="mole-field">
        <div className="grid grid-cols-3 gap-4 sm:gap-6">
          {moles.map((mole, i) => (
            <button key={i} type="button" data-hole={i} onPointerDown={(e) => { e.preventDefault(); whack(i); }}
              aria-label={`Hole ${i + 1}${mole ? `, ${mole.kind}` : ''}`}
              className="relative aspect-square touch-none overflow-hidden rounded-full bg-gradient-to-b from-amber-900 to-amber-950 shadow-inner ring-4 ring-amber-800/50">
              <span className="absolute inset-x-3 bottom-2 h-4 rounded-full bg-black/50 blur-[2px]" />
              {mole && (
                <span className={`absolute inset-0 grid place-items-center text-6xl transition-transform duration-150 sm:text-7xl ${mole.hit ? 'translate-y-8 scale-90 opacity-60' : 'animate-[moleup_.18s_ease-out]'}`}>
                  {mole.hit ? (mole.kind === 'bomb' ? '💥' : '💫') : mole.kind === 'bomb' ? '💣' : mole.kind === 'golden' ? '🌟' : '🐹'}
                  {mole.kind === 'golden' && !mole.hit && <span className="absolute right-2 top-2 rounded-full bg-yellow-400 px-1.5 text-[11px] font-black text-yellow-900">+50</span>}
                </span>
              )}
              <span className="absolute left-2 top-2 rounded-full bg-black/25 px-1.5 text-[11px] font-bold text-white">{i + 1}</span>
            </button>
          ))}
        </div>
        <style>{'@keyframes moleup{from{transform:translateY(70%)}to{transform:none}}'}</style>
        {state !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">{state === 'over' ? '⏰ Time Up!' : state === 'paused' ? 'Paused' : '🐹 Whack-a-Mole'}</p>
              <p className="mt-2 font-medium">{state === 'over' ? `Score ${score} · ${whacked} moles whacked` : '45 seconds. Golden mole +50, bombs −50!'}</p>
              <button type="button" className="btn-primary mt-4 !px-7 !py-3" onClick={state === 'paused' ? resume : start}><Play size={16} /> {state === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Tap moles (or press 1–9) before they duck. Combo hits score more; missing resets your combo. Speed rises every level.</p>
    </div>
  );
}
