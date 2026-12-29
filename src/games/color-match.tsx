import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

const COLORS = [
  { name: 'RED', css: '#ef4444' }, { name: 'BLUE', css: '#3b82f6' },
  { name: 'GREEN', css: '#22c55e' }, { name: 'YELLOW', css: '#eab308' },
  { name: 'PURPLE', css: '#a855f7' }, { name: 'ORANGE', css: '#f97316' },
];
const GAME_SECONDS = 45;

export default function ColorMatch() {
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [word, setWord] = useState(0);
  const [ink, setInk] = useState(1);
  const [options, setOptions] = useState<number[]>([0, 1, 2, 3]);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS);
  const [flash, setFlash] = useState<'good' | 'bad' | ''>('');
  const [roundStarted, setRoundStarted] = useState(0);
  const { best, submit } = useHighScore('color-match');
  const scoreRef = useRef(0);
  const statusRef = useRef(status); statusRef.current = status;

  const nextRound = useCallback(() => {
    const w = Math.floor(Math.random() * COLORS.length);
    let i = Math.floor(Math.random() * COLORS.length);
    if (Math.random() < 0.82) { while (i === w) i = Math.floor(Math.random() * COLORS.length); }
    const opts = new Set<number>([i]);
    while (opts.size < 4) opts.add(Math.floor(Math.random() * COLORS.length));
    setWord(w); setInk(i);
    setOptions([...opts].sort(() => Math.random() - 0.5));
    setRoundStarted(performance.now());
  }, []);

  const start = useCallback(() => {
    scoreRef.current = 0; setScore(0); setStreak(0); setBestStreak(0);
    setCorrect(0); setWrong(0); setTimeLeft(GAME_SECONDS); setFlash('');
    setStatus('playing');
    nextRound();
    sfx.click();
  }, [nextRound]);

  useEffect(() => {
    if (status !== 'playing') return;
    const t = setInterval(() => {
      setTimeLeft((s) => {
        if (s <= 1) { setStatus('over'); submit(scoreRef.current); sfx.win(); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [status, submit]);

  const answer = useCallback((choice: number) => {
    if (statusRef.current !== 'playing') return;
    if (choice === ink) {
      const elapsed = (performance.now() - roundStarted) / 1000;
      const speedBonus = Math.max(0, Math.round(10 - elapsed * 6));
      const pts = 10 + speedBonus + Math.min(20, streak * 2);
      scoreRef.current += pts; setScore(scoreRef.current);
      const ns = streak + 1;
      setStreak(ns); setBestStreak((b) => Math.max(b, ns));
      setCorrect((c) => c + 1);
      setFlash('good');
      beep(720 + Math.min(400, ns * 30), 0.07);
    } else {
      scoreRef.current = Math.max(0, scoreRef.current - 15); setScore(scoreRef.current);
      setStreak(0); setWrong((w) => w + 1);
      setFlash('bad');
      sfx.hit();
    }
    setTimeout(() => setFlash(''), 180);
    nextRound();
  }, [ink, roundStarted, streak, nextRound]);

  useKeys((e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && options[n - 1] !== undefined) answer(options[n - 1]);
    if (e.code === 'Space') { e.preventDefault(); if (status !== 'playing') start(); }
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [options, answer, status, start]);

  const accuracy = correct + wrong ? Math.round((correct / (correct + wrong)) * 100) : 100;

  return (
    <div>
      <Hud items={[['Score', score], ['Streak', streak ? `🔥 ${streak}` : '0'], ['Time', `${timeLeft}s`], ['Accuracy', `${accuracy}%`], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className={`mx-auto max-w-[560px] rounded-3xl border p-6 text-center shadow-lg transition-colors sm:p-8
        ${flash === 'good' ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950' : flash === 'bad' ? 'border-red-400 bg-red-50 dark:bg-red-950' : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'}`}
        data-testid="color-board">
        <div className="mx-auto mb-5 h-2.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
          <div className={`h-full rounded-full transition-all duration-1000 ${timeLeft <= 10 ? 'bg-red-500' : 'bg-violet-500'}`}
            style={{ width: `${(timeLeft / GAME_SECONDS) * 100}%` }} />
        </div>
        {status === 'ready' && (
          <>
            <p className="text-5xl">🎨</p>
            <h2 className="mt-3 text-2xl font-black">Tap the INK colour, not the word!</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm opacity-70">
              The word will try to trick your brain. If it says <b style={{ color: COLORS[1].css }}>RED</b> in blue ink, tap <b>BLUE</b>.
              45 seconds — faster answers and streaks score more. Wrong = −15.
            </p>
          </>
        )}
        {status === 'over' && (
          <>
            <p className="text-5xl">🏁</p>
            <h2 className="mt-3 text-3xl font-black">Score: {score}</h2>
            <p className="mt-2 text-sm opacity-75">
              {correct} correct · {wrong} wrong · best streak 🔥 {bestStreak} · accuracy {accuracy}%
            </p>
            <p className="mt-1 font-semibold">{score >= 700 ? 'Brain on fire! 🧠🔥' : score >= 450 ? 'Sharp reflexes! ⚡' : 'The Stroop effect is sneaky — go again!'}</p>
          </>
        )}
        {(status === 'playing' || status === 'paused') && (
          <>
            <p className="text-sm font-bold uppercase tracking-widest opacity-55">Tap the ink colour</p>
            <p className="my-4 select-none text-6xl font-black tracking-wide sm:text-7xl" data-word={COLORS[word].name} data-ink={ink}
              style={{ color: COLORS[ink].css }}>
              {pausedLabel(status) || COLORS[word].name}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {options.map((opt, i) => (
                <button key={opt} type="button" data-option={opt} disabled={status !== 'playing'}
                  onClick={() => answer(opt)}
                  className="rounded-2xl px-4 py-4 text-lg font-black text-white shadow-md transition hover:scale-[1.03] active:scale-95 disabled:opacity-50"
                  style={{ background: COLORS[opt].css, textShadow: '0 1px 3px rgba(0,0,0,.45)' }}>
                  {i + 1}. {COLORS[opt].name}
                </button>
              ))}
            </div>
          </>
        )}
        {(status === 'ready' || status === 'over') && (
          <button type="button" className="btn-primary mt-6 !px-8 !py-3 text-base" onClick={start}>
            {status === 'ready' ? '▶ Start' : 'Play again'}
          </button>
        )}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Keys 1–4 answer too. Trust the colour, ignore the word!</p>
    </div>
  );
}
function pausedLabel(status: string) { return status === 'paused' ? '⏸' : ''; }
