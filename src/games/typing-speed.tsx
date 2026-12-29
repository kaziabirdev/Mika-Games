import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

const WORDS = ('time people way day man thing woman life child world school state family student group country problem hand part place case week company system program question work government number night point home water room mother area money story fact month lot right study book eye job word business issue side kind head house service friend father power hour game line end member law car city community name team minute idea kid body information back parent face others level office door health person art war history party result change morning reason research girl boy moment air teacher force education cat dog sun moon star fish bird tree rain snow wind fire earth happy quick jump run fast slow big small red blue green gold silver happy brave clever gentle honest kind funny sunny cloudy winter summer spring autumn river mountain ocean island forest garden market bridge castle dragon wizard knight pirate robot rocket planet comet galaxy nebula thunder lightning rainbow crystal emerald ruby sapphire velvet marble copper iron steel wooden plastic paper glass mirror candle lantern basket blanket pillow window kitchen bedroom village harbour meadow valley desert jungle savanna glacier volcano lagoon waterfall breeze stormy frosty golden silent rapid vivid lucid merry jolly witty zesty').split(' ');
const GAME_SECONDS = 60;
interface FallingWord { id: number; text: string; x: number; y: number; speed: number }

export default function TypingSpeed() {
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [words, setWords] = useState<FallingWord[]>([]);
  const [input, setInput] = useState('');
  const [score, setScore] = useState(0);
  const [typed, setTyped] = useState(0);
  const [correctChars, setCorrectChars] = useState(0);
  const [totalKeys, setTotalKeys] = useState(0);
  const [missed, setMissed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS);
  const [flash, setFlash] = useState<'good' | 'bad' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const spawnT = useRef(0);
  const elapsed = useRef(0);
  const { best, submit } = useHighScore('typing-speed-wpm');

  const wpm = useMemo(() => {
    const mins = Math.max(1, GAME_SECONDS - timeLeft) / 60;
    return Math.round((correctChars / 5) / mins);
  }, [correctChars, timeLeft]);
  const accuracy = totalKeys ? Math.round((correctChars / Math.max(1, totalKeys)) * 100) : 100;
  const target = useMemo(() => {
    const sorted = [...words].sort((a, b) => b.y - a.y);
    return sorted.find((w) => w.text.startsWith(input.toLowerCase())) || sorted[0];
  }, [words, input]);

  useEffect(() => { if (state === 'over') submit(wpm); }, [state, wpm, submit]);

  const start = () => {
    setWords([]); setInput(''); setScore(0); setTyped(0); setCorrectChars(0);
    setTotalKeys(0); setMissed(0); setTimeLeft(GAME_SECONDS);
    elapsed.current = 0; spawnT.current = 0;
    setState('playing'); sfx.click();
    setTimeout(() => inputRef.current?.focus(), 60);
  };
  const pause = () => setState('paused');
  const resume = () => { setState('playing'); setTimeout(() => inputRef.current?.focus(), 60); };

  useEffect(() => {
    if (state !== 'playing') return;
    const t = setInterval(() => {
      setTimeLeft((s) => {
        if (s <= 1) { setState('over'); sfx.win(); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [state]);

  const spawn = useCallback(() => {
    const lvl = Math.floor(elapsed.current / 15);
    const pool = WORDS.filter((w) => w.length <= 5 + lvl * 2);
    const text = pool[Math.floor(Math.random() * pool.length)];
    setWords((prev) => [...prev, {
      id: nextId.current++, text,
      x: 4 + Math.random() * 78, y: -6,
      speed: 7.5 + Math.random() * 4 + lvl * 2.2,
    }]);
  }, []);

  useRaf(state === 'playing', (dt) => {
    elapsed.current += dt;
    spawnT.current -= dt;
    if (spawnT.current <= 0) { spawn(); spawnT.current = Math.max(0.85, 1.9 - elapsed.current * 0.016); }
    setWords((prev) => {
      const next: FallingWord[] = [];
      let lost = 0;
      for (const w of prev) {
        const y = w.y + w.speed * dt;
        if (y > 96) lost++;
        else next.push({ ...w, y });
      }
      if (lost) { setMissed((m) => m + lost); setScore((s) => Math.max(0, s - lost * 15)); sfx.hit(); }
      return next;
    });
  });

  const onChange = (value: string) => {
    if (state !== 'playing') return;
    const v = value.toLowerCase().replace(/[^a-z]/g, '');
    if (v.length > input.length) {
      setTotalKeys((k) => k + 1);
      const match = words.some((w) => w.text.startsWith(v));
      if (match) { setCorrectChars((c) => c + 1); beep(740, 0.03, 'sine', 0.02); }
      else { setFlash('bad'); setTimeout(() => setFlash(null), 160); beep(180, 0.06, 'square', 0.03); }
    }
    const exact = words.filter((w) => w.text === v).sort((a, b) => b.y - a.y)[0];
    if (exact) {
      setWords((prev) => prev.filter((w) => w.id !== exact.id));
      setScore((s) => s + exact.text.length * 10 + Math.max(0, Math.round(96 - exact.y)));
      setTyped((t) => t + 1);
      setInput('');
      setFlash('good'); setTimeout(() => setFlash(null), 180);
      sfx.score();
      return;
    }
    setInput(v);
  };

  return (
    <div>
      <Hud items={[['Score', score], ['WPM', state === 'ready' ? 0 : wpm], ['Best WPM', Math.max(best, state === 'over' ? wpm : 0)], ['Accuracy', `${accuracy}%`], ['Time', `${timeLeft}s`]]}>
        {state === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={pause}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={state === 'paused' ? resume : start}><Play size={15} /> Play</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-hidden>
        <div className={`h-full rounded-full transition-all duration-1000 ${timeLeft <= 10 ? 'bg-red-500' : 'bg-gradient-to-r from-cyan-400 to-violet-500'}`} style={{ width: `${(timeLeft / GAME_SECONDS) * 100}%` }} />
      </div>
      <div className="relative mx-auto h-[430px] w-full max-w-[680px] overflow-hidden rounded-3xl bg-gradient-to-b from-slate-900 via-indigo-950 to-violet-950 shadow-inner" data-testid="typing-field"
        onClick={() => inputRef.current?.focus()}>
        {Array.from({ length: 40 }, (_, i) => (
          <span key={i} className="absolute rounded-full bg-white/50" style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`, width: 2, height: 2 }} />
        ))}
        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-red-600/50 to-transparent" aria-hidden />
        <p className="absolute bottom-1.5 left-0 right-0 text-center text-xs font-bold uppercase tracking-widest text-red-300">⚠ Danger zone — words that land cost 15 points</p>
        {words.map((w) => {
          const isTarget = target?.id === w.id;
          const matched = isTarget && input ? Math.min(input.length, w.text.length) : 0;
          return (
            <span key={w.id} data-word={w.text}
              className={`absolute -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1 font-mono text-lg font-bold shadow-lg transition-colors ${isTarget ? 'bg-amber-400 text-neutral-900 ring-2 ring-white' : 'bg-white/12 text-white backdrop-blur-sm'}`}
              style={{ left: `${w.x}%`, top: `${w.y}%` }}>
              <span className={isTarget ? 'text-emerald-700' : ''}>{w.text.slice(0, matched)}</span>{w.text.slice(matched)}
            </span>
          );
        })}
        {state !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center bg-black/55 text-center text-white">
            <div className="px-6">
              <p className="text-3xl font-black">{state === 'over' ? '⏰ Time Up!' : state === 'paused' ? 'Paused' : '⌨️ Typing Speed'}</p>
              <p className="mt-2 font-medium">
                {state === 'over'
                  ? `${wpm} WPM · ${accuracy}% accuracy · ${typed} words typed · score ${score}`
                  : 'Type the falling words before they land. 60 seconds!'}
              </p>
              <button type="button" className="btn-primary mt-4 !px-7 !py-3" onClick={state === 'paused' ? resume : start}><Play size={16} /> {state === 'paused' ? 'Resume' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mx-auto mt-4 w-full max-w-[680px]">
        <input ref={inputRef} value={input} onChange={(e) => onChange(e.target.value)}
          placeholder={state === 'playing' ? 'Type the highlighted word…' : 'Press Play, then type here'}
          disabled={state !== 'playing'} autoComplete="off" autoCapitalize="none" spellCheck={false}
          aria-label="Type the falling word"
          className={`input !py-3.5 text-center font-mono !text-xl font-bold tracking-wider ${flash === 'good' ? '!border-emerald-400 ring-2 ring-emerald-400/40' : flash === 'bad' ? '!border-red-400 ring-2 ring-red-400/40' : ''}`} />
        <p className="mt-3 text-center text-sm opacity-70">Words typed: {typed} · Missed: {missed}. Longer words and early finishes score more. Speed rises every 15 seconds.</p>
      </div>
    </div>
  );
}
