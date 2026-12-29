import { useCallback, useEffect, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

const WORDS: Record<string, string[]> = {
  Animals: ['ELEPHANT', 'PENGUIN', 'GIRAFFE', 'OCTOPUS', 'BUTTERFLY', 'KANGAROO', 'DOLPHIN', 'CHEETAH', 'OWL', 'ZEBRA', 'PANDA', 'TIGER'],
  Countries: ['BANGLADESH', 'BRAZIL', 'CANADA', 'JAPAN', 'EGYPT', 'FRANCE', 'MEXICO', 'NORWAY', 'INDIA', 'SPAIN', 'KENYA', 'ITALY'],
  Food: ['PIZZA', 'BURGER', 'MANGO', 'CHOCOLATE', 'PANCAKE', 'SANDWICH', 'BANANA', 'CHEESE', 'NOODLES', 'STRAWBERRY'],
  Space: ['PLANET', 'ROCKET', 'GALAXY', 'ASTRONAUT', 'TELESCOPE', 'COMET', 'ORBIT', 'ECLIPSE', 'NEBULA', 'SATURN'],
  Sports: ['FOOTBALL', 'CRICKET', 'TENNIS', 'BOXING', 'SWIMMING', 'ARCHERY', 'BOWLING', 'GOLF', 'RUGBY', 'KARATE'],
  Tech: ['COMPUTER', 'KEYBOARD', 'INTERNET', 'ROBOT', 'SOFTWARE', 'CAMERA', 'BATTERY', 'PRINTER', 'LAPTOP', 'DRONE'],
};
const CATS = Object.keys(WORDS);
const MAX_WRONG = 6;

export default function Hangman() {
  const [category, setCategory] = useState('Animals');
  const [word, setWord] = useState('ELEPHANT');
  const [guessed, setGuessed] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<'playing' | 'paused' | 'won' | 'lost'>('playing');
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [wins, setWins] = useState(0);
  const [message, setMessage] = useState('Guess the hidden word, one letter at a time!');
  const usedWords = useRef<Set<string>>(new Set());
  const { best, submit } = useHighScore('hangman');
  const wrong = [...guessed].filter((ch) => !word.includes(ch)).length;

  const newWord = useCallback((cat: string) => {
    const pool = WORDS[cat].filter((w) => !usedWords.current.has(w));
    const list = pool.length ? pool : WORDS[cat];
    if (!pool.length) usedWords.current.clear();
    const w = list[Math.floor(Math.random() * list.length)];
    usedWords.current.add(w);
    setWord(w); setGuessed(new Set()); setStatus('playing');
    setMessage(`Category: ${cat}. ${w.length} letters. Good luck!`);
  }, []);
  useEffect(() => { newWord('Animals'); }, [newWord]);

  const guess = useCallback((ch: string) => {
    if (status !== 'playing' || guessed.has(ch)) return;
    const next = new Set(guessed); next.add(ch);
    setGuessed(next);
    const wrongNow = [...next].filter((c) => !word.includes(c)).length;
    const wonNow = word.split('').every((c) => next.has(c));
    if (word.includes(ch)) {
      beep(760, 0.07);
      const count = word.split('').filter((c) => c === ch).length;
      setMessage(`✅ Yes! ${ch} appears ${count} time${count > 1 ? 's' : ''}.`);
    } else {
      beep(190, 0.13, 'square', 0.04);
      setMessage(`❌ No ${ch}. ${MAX_WRONG - wrongNow} mistakes left.`);
    }
    if (wonNow) {
      const gained = 100 + (MAX_WRONG - wrongNow) * 25 + word.length * 5;
      setScore((s) => { const ns = s + gained; submit(ns); return ns; });
      setStreak((s) => s + 1); setWins((w) => w + 1);
      setStatus('won'); sfx.win();
      setMessage(`🎉 You got it: ${word}! +${gained} points.`);
    } else if (wrongNow >= MAX_WRONG) {
      setStreak(0); setStatus('lost'); sfx.over();
      setMessage(`💀 Out of guesses! The word was ${word}.`);
    }
  }, [status, guessed, word, submit]);

  const hint = () => {
    if (status !== 'playing') return;
    const missing = [...new Set(word.split('').filter((ch) => !guessed.has(ch)))];
    if (!missing.length) return;
    const ch = missing[Math.floor(Math.random() * missing.length)];
    setScore((s) => Math.max(0, s - 30));
    guess(ch);
    setMessage(`💡 Hint revealed ${ch} (−30 points).`);
  };
  const restart = () => { setScore(0); setStreak(0); setWins(0); usedWords.current.clear(); newWord(category); };
  useKeys((e) => {
    if (e.key === 'p' || e.key === 'Escape') { setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s)); return; }
    if (/^[a-zA-Z]$/.test(e.key)) guess(e.key.toUpperCase());
  }, [status, guessed, word]);

  const parts = [
    <circle key="head" cx="150" cy="62" r="20" fill="#fde68a" stroke="#92400e" strokeWidth="4" />,
    <line key="body" x1="150" y1="82" x2="150" y2="140" stroke="#2563eb" strokeWidth="9" strokeLinecap="round" />,
    <line key="armL" x1="150" y1="98" x2="118" y2="124" stroke="#2563eb" strokeWidth="8" strokeLinecap="round" />,
    <line key="armR" x1="150" y1="98" x2="182" y2="124" stroke="#2563eb" strokeWidth="8" strokeLinecap="round" />,
    <line key="legL" x1="150" y1="140" x2="124" y2="182" stroke="#1e293b" strokeWidth="9" strokeLinecap="round" />,
    <line key="legR" x1="150" y1="140" x2="176" y2="182" stroke="#1e293b" strokeWidth="9" strokeLinecap="round" />,
  ];

  return (
    <div>
      <Hud items={[['Score', score], ['Wrong', `${wrong}/${MAX_WRONG}`], ['Streak', streak ? `🔥 ${streak}` : '0'], ['Wins', wins], ['Best', Math.max(best, score)]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : () => newWord(category)}>
              <Play size={15} /> {status === 'paused' ? 'Resume' : 'Next word'}
            </button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint −30</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2">
        {CATS.map((c) => (
          <button key={c} type="button" onClick={() => { setCategory(c); newWord(c); }}
            className={c === category ? 'btn-primary !px-3.5 !py-1.5 !text-xs' : 'btn-secondary !px-3.5 !py-1.5 !text-xs'}>{c}</button>
        ))}
      </div>
      <p className="mb-3 text-center font-semibold" data-testid="hang-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>

      <div className="relative mx-auto max-w-[640px] rounded-2xl bg-gradient-to-b from-sky-200 to-emerald-100 p-4 shadow-xl dark:from-slate-800 dark:to-slate-900">
        {status === 'paused' && <div className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-black/55 text-2xl font-black text-white">⏸ Paused</div>}
        <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-center sm:gap-8">
          <svg viewBox="0 0 220 210" className="w-44 shrink-0 sm:w-52" role="img" aria-label={`Hangman drawing, ${wrong} of ${MAX_WRONG} parts`}>
            <line x1="20" y1="200" x2="200" y2="200" stroke="#78350f" strokeWidth="9" strokeLinecap="round" />
            <line x1="55" y1="200" x2="55" y2="18" stroke="#92400e" strokeWidth="9" strokeLinecap="round" />
            <line x1="55" y1="18" x2="150" y2="18" stroke="#92400e" strokeWidth="9" strokeLinecap="round" />
            <line x1="55" y1="52" x2="92" y2="18" stroke="#92400e" strokeWidth="6" strokeLinecap="round" />
            <line x1="150" y1="18" x2="150" y2="42" stroke="#57534e" strokeWidth="4" strokeDasharray="5 4" />
            {parts.slice(0, wrong)}
            {status === 'won' && <text x="150" y="66" textAnchor="middle" fontSize="22">😄</text>}
            {status === 'lost' && <text x="150" y="66" textAnchor="middle" fontSize="20">😵</text>}
          </svg>
          <div className="text-center">
            <p className="text-sm font-bold uppercase tracking-widest opacity-60">{category} · {word.length} letters</p>
            <p className="mt-2 font-mono text-4xl font-black tracking-[0.18em] sm:text-5xl" data-testid="hang-word" aria-label="Hidden word">
              {word.split('').map((ch, i) => (
                <span key={i} className={guessed.has(ch) ? 'text-violet-600 dark:text-violet-400' : status === 'lost' ? 'text-red-500' : 'opacity-40'}>
                  {guessed.has(ch) || status === 'lost' ? ch : '_'}
                </span>
              ))}
            </p>
            <p className="mt-3 text-2xl" aria-label={`${MAX_WRONG - wrong} lives left`}>
              {'❤️'.repeat(Math.max(0, MAX_WRONG - wrong))}{'🖤'.repeat(Math.min(MAX_WRONG, wrong))}
            </p>
            {(status === 'won' || status === 'lost') && (
              <p className="mt-1 text-lg font-black">{status === 'won' ? '🎉 Saved!' : `The word was ${word}`}</p>
            )}
          </div>
        </div>
        <div className="mx-auto mt-4 flex max-w-[560px] flex-wrap justify-center gap-1.5">
          {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((ch) => {
            const used = guessed.has(ch);
            const good = used && word.includes(ch);
            return (
              <button key={ch} type="button" data-letter={ch} disabled={used || status !== 'playing'}
                onClick={() => guess(ch)} aria-label={`Guess letter ${ch}`}
                className={`h-11 w-10 rounded-lg text-base font-black shadow transition sm:w-11
                  ${good ? 'bg-emerald-500 text-white' : used ? 'bg-red-400/70 text-white line-through' : 'bg-white text-neutral-800 hover:-translate-y-0.5 hover:bg-violet-100 dark:bg-neutral-800 dark:text-white dark:hover:bg-violet-900'}`}>
                {ch}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Type letters on your keyboard or tap them. Six wrong guesses and the drawing is complete!</p>
    </div>
  );
}
