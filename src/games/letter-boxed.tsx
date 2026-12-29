import { useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, Lightbulb, Delete } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Letter Boxed: build a word chain around the square — consecutive
// letters may never share a side, each word starts with the last letter
// of the one before, and every letter must be used.
interface Puzzle { sides: string[][]; words: string[]; par: number; solution: string[]; }
const PUZZLES: Puzzle[] = [
  { sides: [['P','E','W'],['L','T','R'],['A','I','S'],['N','G','O']], par: 3, solution: ['PLANET','TIGERS','SOW'],
    words: 'PLANET TIGERS SOW TIGER ROSE PINE PIER WINE WINTER PRINT PLANT PLANTS STAR STORE GLOW GLOWS SLOW TOWN TOWNS WATER LEARN LEARNS EARN EARNS GRANT GRANTS PLANE PLANES WINES WATERS SWORE SWORN SORE SORES ROSES LOSE LOSES'.split(' ') },
  { sides: [['J','N','I'],['O','A','G'],['U','L','H'],['R','S','T']], par: 2, solution: ['JOURNALS','SIGHT'],
    words: 'JOURNALS JOURNAL SIGHT LIGHT RIGHT TOUGH LAUGH JAIL JAILS SAIL SAILS RAIL RAILS LION LIONS JOLT SLOT SHOUT SOUTH LAUGHS NAIL NAILS SNAIL SNAILS AUNT HAUNT JAUNT SUN RUN RUNS TURN TURNS SUNG JAR JUG JUGS JUT AIL AILS AIR AURA AURAS HAIL HAILS HAIR HALT HAT HOUR'.split(' ') },
];
export default function LetterBoxed() {
  const [pi, setPi] = useState(0);
  const [chain, setChain] = useState<string[]>([]);
  const [cur, setCur] = useState('');
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('Tap letters to build a word. No two in a row from the same side!');
  const [hints, setHints] = useState(0);
  const { best, submit } = useHighScore('letter-boxed');
  const puzzle = PUZZLES[pi];
  const sideOf = (ch: string) => puzzle.sides.findIndex((s) => s.includes(ch));
  const used = useMemo(() => new Set((chain.join('') + cur).split('')), [chain, cur]);
  const allLetters = puzzle.sides.flat();
  const won = chain.length > 0 && allLetters.every((l) => chain.join('').includes(l));
  const score = won ? Math.max(100, 1000 - (chain.length - puzzle.par) * 150 - hints * 100) : used.size * 25;
  const tap = (ch: string) => {
    if (paused || won) return;
    if (cur.length === 0 && chain.length && chain[chain.length - 1].slice(-1) !== ch) {
      setMsg(`Next word must start with ${chain[chain.length - 1].slice(-1)}!`); sfx.hit(); return;
    }
    if (cur.length && sideOf(cur[cur.length - 1]) === sideOf(ch)) {
      setMsg('Same side twice in a row — not allowed!'); sfx.hit(); return;
    }
    setCur(cur + ch); sfx.click();
  };
  const submitWord = () => {
    if (cur.length < 3) { setMsg('Words need at least 3 letters.'); return; }
    if (!puzzle.words.includes(cur)) { setMsg(`"${cur}" is not in this puzzle's word list — try another.`); sfx.hit(); return; }
    const next = [...chain, cur];
    setChain(next); setCur('');
    const done = allLetters.every((l) => next.join('').includes(l));
    if (done) {
      const sc = Math.max(100, 1000 - (next.length - puzzle.par) * 150 - hints * 100);
      submit(sc); sfx.win();
      setMsg(`🎉 Boxed in ${next.length} words (par ${puzzle.par}) — score ${sc}!`);
    } else { setMsg(`✅ ${cur} accepted! Next word starts with ${cur.slice(-1)}.`); sfx.score(); }
  };
  const hint = () => {
    setHints(hints + 1);
    const nextSol = puzzle.solution[chain.length] || puzzle.solution[0];
    setMsg(`💡 Hint: a ${puzzle.solution.length}-word solution exists — try starting a word with ${nextSol[0]}… (${nextSol.length} letters)`);
    sfx.click();
  };
  const restart = (next = pi) => { setPi(next); setChain([]); setCur(''); setHints(0); setPaused(false);
    setMsg('Tap letters to build a word. No two in a row from the same side!'); };
  const sideBtn = (ch: string) => (
    <button key={ch} type="button" onClick={() => tap(ch)} aria-label={`Letter ${ch}`}
      className={`grid h-12 w-12 place-items-center rounded-full text-lg font-black shadow transition hover:scale-110 sm:h-14 sm:w-14 ${used.has(ch) ? 'bg-emerald-500 text-white' : 'bg-white text-neutral-900 ring-2 ring-neutral-300 dark:bg-neutral-800 dark:text-white'} ${cur.slice(-1) === ch ? 'ring-4 ring-amber-400' : ''}`}>
      {ch}
    </button>
  );
  return (
    <div data-testid="letter-boxed-board" data-phase={won ? 'over' : paused ? 'paused' : 'play'} data-words={chain.length} data-used={used.size} data-current={cur}>
      <Hud items={[['Words', chain.length], ['Letters used', `${used.size}/12`], ['Par', puzzle.par], ['Score', score], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => restart((pi + 1) % PUZZLES.length)}>Next puzzle</button>
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => restart()}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">
        {paused ? 'Paused.' : msg}
      </p>
      <div className="mx-auto grid w-full max-w-[430px] grid-cols-[3.5rem_1fr_3.5rem] items-center gap-2">
        <span />
        <div className="flex justify-around">{puzzle.sides[0].map(sideBtn)}</div>
        <span />
        <div className="flex flex-col items-center gap-3">{puzzle.sides[3].map(sideBtn)}</div>
        <div className="grid aspect-square place-items-center rounded-3xl border-4 border-emerald-600 bg-emerald-50 p-3 text-center dark:bg-emerald-950/30">
          <div>
            <div className="min-h-8 break-all text-2xl font-black tracking-widest">{cur || '···'}</div>
            <div className="mt-1 text-xs opacity-70">{chain.length ? chain.join(' → ') : 'Your chain appears here'}</div>
            <div className="mt-3 flex justify-center gap-2">
              <button type="button" className="btn-secondary !px-3" onClick={() => setCur(cur.slice(0, -1))}><Delete size={15} /></button>
              <button type="button" className="btn-primary !px-4" onClick={submitWord} disabled={paused || won}>Enter</button>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-center gap-3">{puzzle.sides[1].map(sideBtn)}</div>
        <span />
        <div className="flex justify-around">{puzzle.sides[2].map(sideBtn)}</div>
        <span />
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Chain words so every letter is used · consecutive letters never share a side · beat par {puzzle.par}.</p>
    </div>
  );
}
