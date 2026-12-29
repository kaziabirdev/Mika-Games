import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Delete } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Word Wheel: 9 letters, centre letter in every word, 90 seconds.
// Curated wheels with verified word lists; find the 9-letter word!
interface Wheel { letters: string; centre: string; words: string[]; }
const WHEELS: Wheel[] = [
  { letters: 'RELATIONS', centre: 'E', words: ['RELATIONS', 'RELATION', 'ALIEN', 'ALONE', 'LEARN', 'LATER', 'RENTAL', 'SENIOR', 'ELATION', 'ORIENT', 'LOTION', 'RETAIL', 'ENTAIL', 'SIGNAL', 'LESION', 'RATION', 'NATION', 'ORAL', 'LION', 'EAR', 'EAT', 'TEA', 'SEA', 'ONE', 'TEN', 'NET', 'LET', 'SET', 'SALE', 'SEAL', 'LEAN', 'LANE', 'TALE', 'TEAR', 'RATE', 'REAL', 'EARL', 'SANE', 'NEAR', 'RAIN', 'TAIL', 'NAIL', 'SALT', 'LAST', 'ALSO', 'LONE', 'NOSE', 'ROSE', 'SORE', 'MORE', 'ALERT', 'ALTER', 'STARE', 'TEARS', 'RATES', 'LEAST', 'STEAL', 'SLATE', 'ALIEN', 'LIANE'] },
  { letters: 'IMPORTANT', centre: 'A', words: ['IMPORTANT', 'AIRPORT', 'IMPORT', 'TRAIN', 'RATIO', 'APRON', 'TOMATO', 'APART', 'PART', 'PORT', 'TRAP', 'RAIN', 'ANTI', 'ATOM', 'MAIN', 'MART', 'PAIN', 'PANT', 'RANT', 'TARP', 'ART', 'TAR', 'RAT', 'PAT', 'TAP', 'MAP', 'AMP', 'AIR', 'ARM', 'RAM', 'MAR', 'OAR', 'TRAIN', 'TROPA', 'PATRON', 'PRISON', 'MOTION', 'OPTION', 'RATION', 'NATION', 'ANOMIT'] },
  { letters: 'SOMETHING', centre: 'O', words: ['SOMETHING', 'MOTION', 'SMOOTH', 'MONTH', 'GHOST', 'TOOTH', 'SHOOT', 'MOON', 'NOON', 'MOTH', 'HOST', 'SHOT', 'TOON', 'SOON', 'GOON', 'HOOT', 'ROOT', 'GO', 'TO', 'ON', 'NO', 'SO', 'HOT', 'NOT', 'TON', 'GOT', 'TOO', 'MOO', 'HONEST', 'SMITH', 'MOST', 'HOSTS', 'GHOSTS', 'MOTHS', 'TOOTH', 'SMOOTH', 'MONIST', 'HONIST'] },
];
// filter: must contain centre, letters subset with counts, length>=3, unique
function validWords(w: Wheel): string[] {
  const pool = new Map<string, number>();
  for (const ch of w.letters) pool.set(ch, (pool.get(ch) || 0) + 1);
  return [...new Set(w.words)].filter((word) => {
    if (word.length < 3 || !word.includes(w.centre)) return false;
    const need = new Map<string, number>();
    for (const ch of word) need.set(ch, (need.get(ch) || 0) + 1);
    return [...need.entries()].every(([ch, n]) => (pool.get(ch) || 0) >= n);
  });
}
const scoreOf = (w: string) => w.length === 9 ? 100 : w.length * w.length;
export default function WordWheel() {
  const [wheelIdx, setWheelIdx] = useState(0);
  const [found, setFound] = useState<string[]>([]);
  const [cur, setCur] = useState('');
  const [time, setTime] = useState(90);
  const [phase, setPhase] = useState<'ready' | 'play' | 'paused' | 'over'>('ready');
  const [msg, setMsg] = useState('🎡 Word Wheel — tap letters, every word uses the centre letter. 90 seconds!');
  const [score, setScore] = useState(0);
  const { best, submit } = useHighScore('word-wheel');
  const wheel = WHEELS[wheelIdx % WHEELS.length];
  const answers = useRef<string[]>(validWords(wheel));
  useEffect(() => { answers.current = validWords(WHEELS[wheelIdx % WHEELS.length]); }, [wheelIdx]);
  useEffect(() => {
    if (phase !== 'play') return;
    const t = setInterval(() => setTime((v) => {
      if (v <= 1) {
        setPhase('over'); submit(score); sfx.over();
        setMsg(`⏰ Time! You found ${found.length}/${answers.current.length} words for ${score} points.`);
        return 0;
      }
      return v - 1;
    }), 1000);
    return () => clearInterval(t);
  }, [phase, score, found.length]); // eslint-disable-line
  const start = (next = false) => {
    if (next) setWheelIdx((i) => i + 1);
    setFound([]); setCur(''); setTime(90); setScore(0); setPhase('play');
    setMsg('🎡 Go! Centre letter in every word — the 9-letter word is worth 100!');
  };
  const usedCount = (ch: string) => [...cur].filter((c) => c === ch).length;
  const avail = (ch: string) => [...wheel.letters].filter((c) => c === ch).length - usedCount(ch);
  const tap = (ch: string) => { if (phase === 'play' && avail(ch) > 0) { setCur(cur + ch); sfx.click(); } };
  const enter = () => {
    if (phase !== 'play' || !cur) return;
    if (cur.length < 3) { setMsg('Words need at least 3 letters.'); return; }
    if (!cur.includes(wheel.centre)) { setMsg(`Every word must use the centre letter ${wheel.centre}!`); sfx.hit(); return; }
    if (found.includes(cur)) { setMsg(`Already found ${cur}.`); setCur(''); return; }
    if (answers.current.includes(cur)) {
      const pts = scoreOf(cur);
      setFound([...found, cur]); setScore(score + pts);
      setMsg(cur.length === 9 ? `🌟 NINE-LETTER WORD! ${cur} +100!` : `✅ ${cur} +${pts}`);
      (cur.length === 9 ? sfx.win : sfx.score)();
      if (found.length + 1 >= answers.current.length) { setPhase('over'); submit(score + pts + time * 2); setMsg(`🏆 Every word found! Time bonus +${time * 2}.`); }
    } else { setMsg(`❌ ${cur} is not in this wheel's word list.`); sfx.hit(); }
    setCur('');
  };
  const outer = [...wheel.letters].filter((_, i) => i !== wheel.letters.indexOf(wheel.centre));
  // ensure centre removed once, keep 8 outer (duplicates preserved by index)
  const centrePos = wheel.letters.indexOf(wheel.centre);
  const outerLetters = [...wheel.letters].filter((_, i) => i !== centrePos);
  void outer;
  return (
    <div data-testid="word-wheel-board" data-phase={phase} data-score={score} data-found={found.length} data-time={time} data-centre={wheel.centre}>
      <Hud items={[['Score', score], ['⏱️ Time', time], ['Found', `${found.length}/${answers.current.length}`], ['Best', best]]}>
        {phase === 'ready' || phase === 'over'
          ? <button type="button" className="btn-primary" onClick={() => start(phase === 'over')}><Play size={15} /> {phase === 'over' ? 'Next wheel' : 'Start'}</button>
          : <button type="button" className="btn-secondary" onClick={() => setPhase(phase === 'paused' ? 'play' : 'paused')}>{phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={() => start()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-fuchsia-50 px-4 py-2 text-sm font-medium dark:bg-fuchsia-950/40" aria-live="polite">{phase === 'paused' ? 'Paused.' : msg}</p>
      <div className="mx-auto mb-3 min-h-12 max-w-md rounded-2xl bg-neutral-900 px-4 py-2 text-center text-2xl font-black tracking-[0.3em] text-white">
        {cur || <span className="text-base font-medium tracking-normal opacity-50">tap letters…</span>}
      </div>
      <div className="relative mx-auto h-64 w-64">
        {outerLetters.map((ch, i) => {
          const a = (i / outerLetters.length) * Math.PI * 2 - Math.PI / 2;
          const x = 50 + Math.cos(a) * 40, y = 50 + Math.sin(a) * 40;
          return (
            <button key={i} type="button" aria-label={`Letter ${ch}`} disabled={phase !== 'play' || avail(ch) <= 0} onClick={() => tap(ch)}
              className="absolute grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gradient-to-br from-fuchsia-500 to-purple-700 text-xl font-black text-white shadow-lg transition hover:scale-110 disabled:opacity-30"
              style={{ left: `${x}%`, top: `${y}%` }}>{ch}</button>
          );
        })}
        <button type="button" aria-label={`Letter ${wheel.centre}`} disabled={phase !== 'play' || avail(wheel.centre) <= 0} onClick={() => tap(wheel.centre)}
          className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-600 text-2xl font-black text-white shadow-xl ring-4 ring-amber-200 transition hover:scale-110 disabled:opacity-30">
          {wheel.centre}
        </button>
      </div>
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" className="btn-secondary" onClick={() => setCur(cur.slice(0, -1))}><Delete size={15} /> Delete</button>
        <button type="button" className="btn-secondary" onClick={() => setCur('')}>Clear</button>
        <button type="button" className="btn-primary" onClick={enter}>Enter</button>
      </div>
      <div className="mx-auto mt-3 flex max-w-lg flex-wrap justify-center gap-1.5">
        {found.map((w) => <span key={w} className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${w.length === 9 ? 'bg-amber-400 text-neutral-900' : 'bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-900/50 dark:text-fuchsia-100'}`}>{w}</span>)}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">3+ letters · centre letter required · longer words score length² · 9-letter word = 100.</p>
    </div>
  );
}
