import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Word Strands: theme words snake through the 6×6 grid and together cover
// every letter. Tap letters in order (diagonals allowed) to spell each word.
const N = 6;
const THEMES: { name: string; clue: string; words: string[] }[] = [
  { name: 'Animals', clue: '🐘 Wild friends', words: ['ELEPHANT', 'GIRAFFE', 'MONKEY', 'TIGER', 'ZEBRA', 'PANDA'] },
  { name: 'Space', clue: '🔭 Beyond the sky', words: ['TELESCOPE', 'ASTEROID', 'JUPITER', 'GALAXY', 'PLANET'] },
  { name: 'Food', clue: '🍽️ Tasty things', words: ['SANDWICH', 'PANCAKE', 'BANANA', 'ORANGE', 'MANGO', 'PEAR'] },
  { name: 'Ocean', clue: '🌊 Under the waves', words: ['STARFISH', 'OCTOPUS', 'DOLPHIN', 'SHARK', 'WHALE', 'CRAB'] },
  { name: 'Music', clue: '🎵 Make some noise', words: ['CLARINET', 'TRUMPET', 'GUITAR', 'VIOLIN', 'DRUMS', 'HARP'] },
  { name: 'Sports', clue: '🏅 Game on', words: ['MARATHON', 'FOOTBALL', 'TENNIS', 'HOCKEY', 'GOLF', 'SWIM'] },
];

// Random Hamiltonian path over the 6×6 grid (Warnsdorff-guided backtracking)
function hamiltonian(): number[] {
  for (let attempt = 0; attempt < 40; attempt++) {
    const start = Math.floor(Math.random() * N * N);
    const path = [start];
    const used = new Set([start]);
    const neighbours = (i: number) => {
      const x = i % N, y = Math.floor(i / N);
      return [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => [x + dx, y + dy])
        .filter(([nx, ny]) => nx >= 0 && nx < N && ny >= 0 && ny < N)
        .map(([nx, ny]) => ny * N + nx)
        .filter((j) => !used.has(j));
    };
    let ok = true;
    while (path.length < N * N) {
      const opts = neighbours(path[path.length - 1])
        .map((j) => ({ j, deg: neighbours(j).length }))
        .sort((a, b) => a.deg - b.deg || Math.random() - 0.5);
      if (!opts.length) { ok = false; break; }
      // mostly take the most constrained neighbour, sometimes wander
      const pick = Math.random() < 0.85 ? opts[0].j : opts[Math.floor(Math.random() * opts.length)].j;
      path.push(pick); used.add(pick);
    }
    if (ok) return path;
  }
  // fallback: boustrophedon snake
  const path: number[] = [];
  for (let y = 0; y < N; y++) for (let xi = 0; xi < N; xi++) path.push(y * N + (y % 2 ? N - 1 - xi : xi));
  return path;
}

interface Puzzle { theme: number; letters: string[]; segments: { word: string; cells: number[] }[] }
function generate(themeIdx: number): Puzzle {
  const theme = THEMES[themeIdx % THEMES.length];
  const words = [...theme.words].sort(() => Math.random() - 0.5);
  const path = hamiltonian();
  const letters = Array(N * N).fill('');
  const segments: Puzzle['segments'] = [];
  let pos = 0;
  for (const word of words) {
    let cells = path.slice(pos, pos + word.length);
    if (Math.random() < 0.5) cells = [...cells].reverse();
    cells.forEach((cell, i) => { letters[cell] = word[i]; });
    segments.push({ word, cells });
    pos += word.length;
  }
  return { theme: themeIdx % THEMES.length, letters, segments };
}

export default function WordStrands() {
  const [themeIdx, setThemeIdx] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(0));
  const [found, setFound] = useState<string[]>([]);
  const [sel, setSel] = useState<number[]>([]);
  const [hintCells, setHintCells] = useState<number[]>([]);
  const [hints, setHints] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [message, setMessage] = useState('Tap letters in order to spell a theme word. Every letter is used exactly once!');
  const { best, submit } = useHighScore('word-strands');
  const theme = THEMES[puzzle.theme];
  const won = found.length === puzzle.segments.length;
  const score = found.length * 150 - hints * 40 + (won ? Math.max(0, 600 - seconds * 2) : 0);

  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);
  useEffect(() => { if (won) { submit(score); sfx.win(); } }, [won]); // eslint-disable-line

  const foundCells = useMemo(() => new Set(puzzle.segments.filter((s) => found.includes(s.word)).flatMap((s) => s.cells)), [puzzle, found]);
  const currentWord = sel.map((i) => puzzle.letters[i]).join('');

  const newGame = (idx: number) => {
    setThemeIdx(idx); setPuzzle(generate(idx)); setFound([]); setSel([]); setHintCells([]);
    setHints(0); setSeconds(0); setPaused(false);
    setMessage('Tap letters in order to spell a theme word. Every letter is used exactly once!');
  };

  const clickCell = (i: number) => {
    if (paused || won || foundCells.has(i)) return;
    if (sel.length && sel[sel.length - 1] === i) { setSel(sel.slice(0, -1)); return; }
    if (sel.includes(i)) { setSel(sel.slice(0, sel.indexOf(i) + 1)); return; }
    if (sel.length) {
      const last = sel[sel.length - 1];
      const dx = Math.abs((i % N) - (last % N)), dy = Math.abs(Math.floor(i / N) - Math.floor(last / N));
      if (dx > 1 || dy > 1) { setSel([i]); return; }
    }
    const next = [...sel, i];
    const word = next.map((c) => puzzle.letters[c]).join('');
    const seg = puzzle.segments.find((s) => !found.includes(s.word) && s.word === word
      && s.cells.length === next.length && s.cells.every((c) => next.includes(c)));
    if (seg) {
      setFound([...found, seg.word]); setSel([]); setHintCells([]); sfx.score();
      setMessage(found.length + 1 === puzzle.segments.length ? '🎉 Theme complete — every letter used!' : `✅ ${seg.word} found! ${puzzle.segments.length - found.length - 1} to go.`);
      return;
    }
    const spelled = puzzle.segments.find((s) => !found.includes(s.word) && s.word === word);
    if (spelled) setMessage(`"${word}" is a theme word, but not along that path — try another route.`);
    else if (next.length >= 10) { setMessage('Too long — no theme word is that long. Selection cleared.'); setSel([]); return; }
    setSel(next); sfx.click();
  };

  const hint = () => {
    if (paused || won) return;
    const seg = puzzle.segments.find((s) => !found.includes(s.word));
    if (!seg) return;
    setHints(hints + 1); setHintCells(seg.cells); sfx.score();
    setMessage(`Hint: a ${seg.word.length}-letter word starting with ${seg.word[0]} is highlighted.`);
  };

  return (
    <div data-testid="strands-board" data-found={found.length} data-won={won ? 1 : 0} data-theme={theme.name}>
      <Hud items={[['Score', score], ['Best', best], ['Found', `${found.length}/${puzzle.segments.length}`], ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => newGame(themeIdx)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {THEMES.map((t, i) => (
          <button key={t.name} type="button" onClick={() => newGame(i)} className={themeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{t.name}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={() => setSel([])}>Clear</button>
      </div>
      <p className="mb-1 text-lg font-black">{theme.clue} <span className="text-sm font-semibold opacity-60">— {puzzle.segments.length} words hidden</span></p>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-semibold dark:bg-violet-900/30" role="status">
        {paused ? 'Paused.' : currentWord ? `Spelling: ${currentWord}` : message}
      </p>
      <div className="mx-auto grid w-full max-w-[420px] grid-cols-6 gap-1.5" role="grid" aria-label="Letter grid">
        {puzzle.letters.map((letter, i) => {
          const isFound = foundCells.has(i);
          const isSel = sel.includes(i);
          const isHint = hintCells.includes(i);
          return (
            <button key={i} type="button" onClick={() => clickCell(i)} aria-label={`Letter ${letter}`}
              className={`grid aspect-square place-items-center rounded-xl border text-2xl font-black transition ${isFound ? 'border-emerald-600 bg-emerald-500 text-white' : isSel ? 'border-violet-600 bg-violet-500 text-white scale-105' : isHint ? 'border-amber-500 bg-amber-200 dark:bg-amber-800' : 'border-neutral-300 bg-white hover:bg-violet-50 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800'}`}>
              {letter}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-1.5">
        {puzzle.segments.map((s) => (
          <span key={s.word} className={`rounded-full px-3 py-1 text-sm font-bold ${found.includes(s.word) ? 'bg-emerald-500 text-white' : 'bg-neutral-100 opacity-60 dark:bg-neutral-800'}`}>
            {found.includes(s.word) ? s.word : `${s.word[0]}${'·'.repeat(s.word.length - 1)} (${s.word.length})`}
          </span>
        ))}
      </div>
      {won && <div className="mt-4 text-center"><button type="button" className="btn-primary" onClick={() => newGame(themeIdx + 1)}>Next theme</button></div>}
      <p className="mt-3 text-center text-sm opacity-70">Tap adjacent letters (diagonals count) · tap the last letter again to undo · words snake and cover the whole grid</p>
    </div>
  );
}
