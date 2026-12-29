import { useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, Delete, Shuffle } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Spelling Bee: seven letters, every word must use the centre letter.
// Four letters = 1 point, longer = a point per letter, pangram +7.
interface Hive { center: string; outer: string[]; words: string[]; }
const HIVES: Hive[] = [
  { center: 'R', outer: ['C','E','L','M','P','A'],
    words: 'RECLAMP CLAMPER REPLACER REPLACE CAMPER CAMERA CREAM CREPE PAPER PARCEL PLACER CLEAR CARPEL CAPER CRAMP REALM EARL PEARL REAP REPEAL REPEALER CARREL CELLAR CALLER RECALL CREEPER PREPARE CARE PEAR PARE RARE REAR'.split(' ') },
  { center: 'E', outer: ['A','I','L','N','P','T'],
    words: 'PANTILE ALPINE PLANE PLANET PINE LINE LANE LEAN LEANT LEAP LEAPT PEAL LENT PENT TALE TEAL LATE PALE PILE TILE ANTE ELAN ELITE LINEAL ALIEN ALIENATE PANTIE PLEAT PLEA NEAT NEATEN'.split(' ') },
  { center: 'O', outer: ['B','E','L','M','R','S'],
    words: 'BLOOMERS BLOOMER BLOOM BLOOMS SOMBER SOBER BORE BORES BORER BORERS ROBE ROBES MORE MORSEL MORSELS SOLE SOLES LOSE LOSER LOSERS SORE SORER ROSE ROSES BOLE BOLES LOBE LOBES MOLE MOLES ROLE ROLES ORES ROES SOBS BOBS BOOM BOOMS ROOM ROOMS BROOM BROOMS'.split(' ') },
];
const RANKS: [number, string][] = [[0, 'Beginner'], [8, 'Good Start'], [18, 'Moving Up'], [32, 'Good'], [50, 'Solid'], [72, 'Nice'], [98, 'Great'], [130, 'Amazing'], [170, 'Genius']];
export default function SpellingBee() {
  const [hi, setHi] = useState(0);
  const [found, setFound] = useState<string[]>([]);
  const [cur, setCur] = useState('');
  const [paused, setPaused] = useState(false);
  const [order, setOrder] = useState([0, 1, 2, 3, 4, 5]);
  const [msg, setMsg] = useState('Every word must use the centre letter. Find the pangram!');
  const { best, submit } = useHighScore('spelling-bee');
  const hive = HIVES[hi];
  const letters = [hive.center, ...hive.outer];
  const points = (w: string) => (w.length === 4 ? 1 : w.length) + (letters.every((l) => w.includes(l)) ? 7 : 0);
  const score = found.reduce((a, w) => a + points(w), 0);
  const maxScore = useMemo(() => hive.words.reduce((a, w) => a + points(w), 0), [hi]); // eslint-disable-line
  const rank = [...RANKS].reverse().find(([min]) => score >= min)?.[1] || 'Beginner';
  const done = found.length >= hive.words.length;
  const enter = () => {
    if (paused || done) return;
    const w = cur;
    if (w.length < 4) { setMsg('Too short — four letters minimum.'); sfx.hit(); return; }
    if (!w.includes(hive.center)) { setMsg(`Missing centre letter ${hive.center}!`); sfx.hit(); return; }
    if (found.includes(w)) { setMsg('Already found.'); sfx.hit(); return; }
    if (!hive.words.includes(w)) { setMsg(`"${w}" is not in this hive's word list.`); sfx.hit(); return; }
    const next = [...found, w];
    setFound(next); setCur('');
    const pangram = letters.every((l) => w.includes(l));
    const sc = next.reduce((a, x) => a + points(x), 0);
    submit(sc);
    setMsg(pangram ? `🐝 PANGRAM! ${w} +${points(w)}` : `✅ ${w} +${points(w)}`);
    (pangram ? sfx.win : sfx.score)();
    if (next.length >= hive.words.length) setMsg(`🏆 Hive complete! All ${next.length} words, score ${sc}.`);
  };
  const restart = (next = hi) => { setHi(next); setFound([]); setCur(''); setPaused(false);
    setMsg('Every word must use the centre letter. Find the pangram!'); };
  const hex = (ch: string, center = false) => (
    <button key={ch} type="button" aria-label={`Letter ${ch}`} disabled={paused}
      onClick={() => { setCur(cur + ch); sfx.click(); }}
      className={`grid h-16 w-16 place-items-center text-2xl font-black shadow transition hover:scale-105 sm:h-[4.5rem] sm:w-[4.5rem] ${center ? 'bg-amber-400 text-neutral-900' : 'bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white'}`}
      style={{ clipPath: 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)' }}>
      {ch}
    </button>
  );
  const outer = order.map((i) => hive.outer[i]);
  return (
    <div data-testid="spelling-bee-board" data-phase={done ? 'over' : paused ? 'paused' : 'play'} data-found={found.length} data-score={score} data-current={cur}>
      <Hud items={[['Score', score], ['Rank', rank], ['Found', `${found.length}/${hive.words.length}`], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => restart((hi + 1) % HIVES.length)}>Next hive</button>
        <button type="button" className="btn-secondary" onClick={() => setOrder([...order].sort(() => Math.random() - 0.5))}><Shuffle size={15} /> Shuffle</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => restart()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">
        {paused ? 'Paused.' : msg}
      </p>
      <div className="mx-auto w-full max-w-[420px] text-center">
        <div className="min-h-10 text-3xl font-black tracking-[0.3em]">
          {cur.split('').map((ch, i) => <span key={i} className={ch === hive.center ? 'text-amber-500' : ''}>{ch}</span>)}
          {!cur && <span className="text-neutral-300 dark:text-neutral-600">····</span>}
        </div>
        <div className="mt-2 flex flex-col items-center gap-1">
          <div className="flex gap-1">{hex(outer[0])}{hex(outer[1])}</div>
          <div className="flex gap-1">{hex(outer[2])}{hex(hive.center, true)}{hex(outer[3])}</div>
          <div className="flex gap-1">{hex(outer[4])}{hex(outer[5])}</div>
        </div>
        <div className="mt-4 flex justify-center gap-2">
          <button type="button" className="btn-secondary" onClick={() => setCur(cur.slice(0, -1))}><Delete size={15} /> Delete</button>
          <button type="button" className="btn-primary !px-6" onClick={enter} disabled={paused || done}>Enter</button>
        </div>
        <div className="mt-4 rounded-2xl bg-neutral-100 p-3 text-left dark:bg-neutral-900">
          <div className="text-xs font-bold uppercase tracking-wide opacity-60">Found {found.length} · max {maxScore} pts</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {found.map((w) => <span key={w} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${letters.every((l) => w.includes(l)) ? 'bg-amber-400 text-neutral-900' : 'bg-white dark:bg-neutral-800'}`}>{w}</span>)}
            {!found.length && <span className="text-sm opacity-60">Your words will appear here.</span>}
          </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">4 letters = 1 pt · longer = 1 pt per letter · pangram (all 7 letters) +7 bonus.</p>
    </div>
  );
}
