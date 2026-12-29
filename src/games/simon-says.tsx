import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore } from '../lib/game';

// Simon memory sequence: watch the pattern, repeat it, each level adds one.
const PADS = [
  { name: 'Green', freq: 329.63, base: 'bg-emerald-500', lit: 'bg-emerald-300', ring: 'rounded-tl-full', key: 'q' },
  { name: 'Red', freq: 261.63, base: 'bg-rose-500', lit: 'bg-rose-300', ring: 'rounded-tr-full', key: 'w' },
  { name: 'Yellow', freq: 392.0, base: 'bg-amber-400', lit: 'bg-yellow-200', ring: 'rounded-bl-full', key: 'a' },
  { name: 'Blue', freq: 440.0, base: 'bg-sky-500', lit: 'bg-sky-300', ring: 'rounded-br-full', key: 's' },
];

export default function SimonSays() {
  const [phase, setPhase] = useState<'ready' | 'showing' | 'input' | 'over'>('ready');
  const [seq, setSeq] = useState<number[]>([]);
  const [lit, setLit] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [strict, setStrict] = useState(false);
  const [message, setMessage] = useState('Press Start and watch the pattern');
  const { best, submit } = useHighScore('simon-says');
  const timers = useRef<number[]>([]);
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const clearTimers = () => { timers.current.forEach((t) => clearTimeout(t)); timers.current = []; };
  useEffect(() => clearTimers, []);

  const flash = useCallback((pad: number, dur = 380) => {
    setLit(pad); beep(PADS[pad].freq, dur / 1000, 'sine', 0.09);
    timers.current.push(window.setTimeout(() => setLit(null), dur));
  }, []);

  const playSequence = useCallback((sequence: number[]) => {
    setPhase('showing'); setProgress(0); setMessage('Watch…');
    const gap = Math.max(300, 620 - sequence.length * 22);
    sequence.forEach((pad, i) => {
      timers.current.push(window.setTimeout(() => flash(pad, gap * 0.68), 550 + i * gap));
    });
    timers.current.push(window.setTimeout(() => { setPhase('input'); setMessage('Your turn — repeat it!'); }, 550 + sequence.length * gap + 120));
  }, [flash]);

  const start = () => {
    clearTimers();
    const first = [Math.floor(Math.random() * 4)];
    setSeq(first); sfx.click();
    playSequence(first);
  };
  const press = useCallback((pad: number) => {
    if (phaseRef.current !== 'input') return;
    flash(pad, 260);
    if (pad === seq[progress]) {
      const nextProgress = progress + 1;
      setProgress(nextProgress);
      if (nextProgress === seq.length) {
        submit(seq.length);
        setMessage(`Level ${seq.length} clear! 🎉`);
        const next = [...seq, Math.floor(Math.random() * 4)];
        setSeq(next);
        timers.current.push(window.setTimeout(() => playSequence(next), 950));
        setPhase('showing');
      }
    } else {
      sfx.over();
      if (strict) {
        setPhase('over'); setMessage(`Wrong pad! You reached level ${seq.length}.`);
      } else {
        setMessage('Oops — watch again 👀');
        timers.current.push(window.setTimeout(() => playSequence(seq), 1000));
        setPhase('showing');
      }
    }
  }, [seq, progress, strict, flash, playSequence, submit]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const i = PADS.findIndex((p) => p.key === e.key.toLowerCase());
      if (i >= 0) press(i);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [press]);

  return (
    <div>
      <Hud items={[['Level', Math.max(1, seq.length)], ['Best level', best], ['Progress', phase === 'input' ? `${progress}/${seq.length}` : '—']]}>
        <button type="button" aria-pressed={strict} onClick={() => setStrict((s) => !s)}
          className={strict ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>Strict {strict ? 'on' : 'off'}</button>
        <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {phase === 'ready' ? 'Start' : 'Restart'}</button>
        <button type="button" className="btn-secondary" onClick={() => { clearTimers(); setPhase('ready'); setSeq([]); setLit(null); setMessage('Press Start and watch the pattern'); }}>
          <RotateCcw size={16} /> Reset
        </button>
      </Hud>
      <p className="mb-4 text-center text-lg font-black" data-testid="simon-message" aria-live="polite">{message}</p>
      <div className="relative mx-auto grid w-full max-w-[400px] grid-cols-2 gap-3" data-testid="simon-board">
        {PADS.map((pad, i) => (
          <button key={pad.name} type="button" data-pad={i} aria-label={`${pad.name} pad (key ${pad.key.toUpperCase()})`}
            onPointerDown={(e) => { e.preventDefault(); press(i); }}
            className={`aspect-square ${pad.ring} ${lit === i ? `${pad.lit} scale-[1.03] brightness-125 shadow-[0_0_36px_rgba(255,255,255,0.65)]` : pad.base} shadow-lg transition-all duration-150 ${phase === 'input' ? 'cursor-pointer hover:brightness-110' : 'cursor-default'}`}>
            <span className="text-sm font-black uppercase tracking-widest text-black/35">{pad.key}</span>
          </button>
        ))}
        <div className="pointer-events-none absolute inset-0 m-auto grid h-24 w-24 place-items-center rounded-full bg-neutral-900 text-center text-white shadow-xl ring-4 ring-white/70 dark:ring-neutral-700">
          <span className="text-xs font-black uppercase leading-tight">Mika<br />Simon</span>
        </div>
      </div>
      <p className="mt-4 text-center text-xs opacity-60">Keys Q W A S also work. Strict mode: one mistake ends the game. Speed rises every level.</p>
    </div>
  );
}
