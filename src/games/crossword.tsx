import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eraser, Eye, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Mini Crossword: three hand-made themed 7x7 puzzles. Each puzzle is defined
// purely as placed answer words with clues; the grid, numbering and clue
// lists are derived from those placements, so crossing letters always agree
// (verified: the entries derivable from each grid are exactly the placed
// words — no accidental extra entries).
const N = 7;
type Dir = 'A' | 'D';
interface Placement { word: string; clue: string; row: number; col: number; dir: Dir }
interface PuzzleDef { title: string; placements: Placement[] }

const PUZZLES: PuzzleDef[] = [
  {
    title: 'Nature Walk',
    placements: [
      { word: 'RAINBOW', clue: 'Colourful arc after rain', row: 0, col: 0, dir: 'A' },
      { word: 'RIVER', clue: 'Flowing watercourse', row: 0, col: 0, dir: 'D' },
      { word: 'BISON', clue: 'Shaggy North American grazer', row: 0, col: 4, dir: 'D' },
      { word: 'WANDERS', clue: 'Roams without a fixed route', row: 0, col: 6, dir: 'D' },
      { word: 'VINES', clue: 'Climbing plants', row: 2, col: 0, dir: 'A' },
      { word: 'OLD', clue: 'Not new', row: 3, col: 4, dir: 'A' },
      { word: 'ROBIN', clue: 'Red-breasted songbird', row: 4, col: 0, dir: 'A' },
      { word: 'FLOWERS', clue: 'Blooms in a garden', row: 6, col: 0, dir: 'A' },
    ],
  },
  {
    title: 'In the Kitchen',
    placements: [
      { word: 'PANCAKE', clue: 'Flat breakfast cake from a pan', row: 0, col: 0, dir: 'A' },
      { word: 'PIZZA', clue: 'Cheesy Italian pie', row: 0, col: 0, dir: 'D' },
      { word: 'NUTS', clue: 'Almonds and walnuts, collectively', row: 0, col: 2, dir: 'D' },
      { word: 'APRICOT', clue: 'Small orange stone fruit', row: 0, col: 4, dir: 'D' },
      { word: 'EASY', clue: 'Not difficult', row: 0, col: 6, dir: 'D' },
      { word: 'SPICY', clue: 'Hot with chilli', row: 3, col: 2, dir: 'A' },
      { word: 'OIL', clue: 'Cooking fat from olives, say', row: 5, col: 4, dir: 'A' },
      { word: 'SWEET', clue: 'Sugary', row: 6, col: 0, dir: 'A' },
    ],
  },
  {
    title: 'Around the World',
    placements: [
      { word: 'JOURNEY', clue: 'Long trip', row: 0, col: 0, dir: 'A' },
      { word: 'JAPAN', clue: 'Island nation east of Korea', row: 0, col: 0, dir: 'D' },
      { word: 'ROUTE', clue: 'Planned way to get somewhere', row: 0, col: 3, dir: 'D' },
      { word: 'EVEREST', clue: "World's highest mountain", row: 0, col: 5, dir: 'D' },
      { word: 'SUPER', clue: 'Excellent, informally', row: 2, col: 2, dir: 'A' },
      { word: 'NILE', clue: 'Long river through Egypt', row: 4, col: 0, dir: 'A' },
      { word: 'FLIGHTS', clue: 'Plane trips', row: 6, col: 0, dir: 'A' },
    ],
  },
];

interface Entry extends Placement { number: number; cells: number[] }
interface Built { solution: (string | null)[]; entries: Entry[]; numberAt: Map<number, number> }

function build(def: PuzzleDef): Built {
  const solution: (string | null)[] = Array(N * N).fill(null);
  for (const p of def.placements) {
    [...p.word].forEach((ch, i) => {
      const r = p.dir === 'A' ? p.row : p.row + i;
      const c = p.dir === 'A' ? p.col + i : p.col;
      solution[r * N + c] = ch;
    });
  }
  // Standard numbering: scan row-major, number each cell that starts a word.
  const starts = new Set(def.placements.map((p) => p.row * N + p.col));
  const numberAt = new Map<number, number>();
  let n = 0;
  for (let i = 0; i < N * N; i++) if (starts.has(i)) numberAt.set(i, ++n);
  const entries: Entry[] = def.placements.map((p) => ({
    ...p,
    number: numberAt.get(p.row * N + p.col) ?? 0,
    cells: [...p.word].map((_, i) => (p.dir === 'A' ? p.row * N + p.col + i : (p.row + i) * N + p.col)),
  })).sort((a, b) => a.number - b.number || (a.dir < b.dir ? -1 : 1));
  return { solution, entries, numberAt };
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export default function Crossword() {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [gameId, setGameId] = useState(0);
  const built = useMemo(() => build(PUZZLES[puzzleIdx]), [puzzleIdx]);
  const [letters, setLetters] = useState<string[]>(Array(N * N).fill(''));
  const [sel, setSel] = useState(0);
  const [dir, setDir] = useState<Dir>('A');
  const [seconds, setSeconds] = useState(0);
  const [reveals, setReveals] = useState(0);
  const [wrongChecks, setWrongChecks] = useState(0);
  const [wrong, setWrong] = useState<Set<number>>(new Set());
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(0);
  const { best, submit } = useHighScore('crossword');
  const countedRef = useRef(-1);

  const playable = built.solution.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
  const filled = playable.filter((i) => letters[i]).length;
  const won = playable.every((i) => letters[i] === built.solution[i]);
  const points = Math.max(100, 800 - seconds - reveals * 40 - wrongChecks * 15);

  const entryAt = (cell: number, d: Dir) => built.entries.find((e) => e.dir === d && e.cells.includes(cell));
  const activeEntry = entryAt(sel, dir) ?? entryAt(sel, dir === 'A' ? 'D' : 'A');

  useEffect(() => {
    if (won) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [won, gameId]);

  useEffect(() => {
    if (won && countedRef.current !== gameId) {
      countedRef.current = gameId;
      setSolved((n) => n + 1);
      submit(points);
      sfx.win();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, gameId]);

  const load = (idx: number) => {
    setPuzzleIdx(idx);
    setGameId((g) => g + 1);
    setLetters(Array(N * N).fill(''));
    setSel(0); setDir('A'); setSeconds(0); setReveals(0); setWrongChecks(0);
    setWrong(new Set()); setRevealed(new Set()); setNote('');
    sfx.click();
  };

  const selectCell = (cell: number) => {
    if (!built.solution[cell]) return;
    if (cell === sel) {
      const other: Dir = dir === 'A' ? 'D' : 'A';
      if (entryAt(cell, other)) setDir(other);
    } else {
      setSel(cell);
      if (!entryAt(cell, dir)) setDir(dir === 'A' ? 'D' : 'A');
    }
  };

  const moveInEntry = (from: number, step: number) => {
    if (!activeEntry) return;
    const idx = activeEntry.cells.indexOf(from);
    const next = activeEntry.cells[idx + step];
    if (next !== undefined) setSel(next);
  };

  const typeLetter = (ch: string) => {
    if (won || !built.solution[sel] || revealed.has(sel)) return;
    setLetters((ls) => ls.map((x, i) => (i === sel ? ch : x)));
    setWrong((w) => { const n = new Set(w); n.delete(sel); return n; });
    setNote('');
    sfx.click();
    moveInEntry(sel, 1);
  };

  const erase = () => {
    if (won || revealed.has(sel)) return;
    if (letters[sel]) {
      setLetters((ls) => ls.map((x, i) => (i === sel ? '' : x)));
      setWrong((w) => { const n = new Set(w); n.delete(sel); return n; });
    } else moveInEntry(sel, -1);
    sfx.click();
  };

  const check = () => {
    if (won) { setNote('Perfect — every letter is correct!'); return; }
    const bad = new Set(playable.filter((i) => letters[i] && letters[i] !== built.solution[i]));
    setWrong(bad);
    if (bad.size > 0) {
      setWrongChecks((c) => c + bad.size);
      setNote(`Check: ${bad.size} letter${bad.size === 1 ? '' : 's'} wrong (shown red).`);
      sfx.hit();
    } else {
      setNote(filled === playable.length ? 'All correct!' : `Check: everything filled so far is right — ${playable.length - filled} cells to go.`);
      sfx.score();
    }
  };

  const reveal = () => {
    if (won || !built.solution[sel]) return;
    if (letters[sel] === built.solution[sel]) { setNote('That letter is already correct.'); return; }
    setLetters((ls) => ls.map((x, i) => (i === sel ? built.solution[i]! : x)));
    setRevealed((r) => new Set(r).add(sel));
    setWrong((w) => { const n = new Set(w); n.delete(sel); return n; });
    setReveals((r) => r + 1);
    setNote('Letter revealed (−40 points).');
    sfx.score();
    moveInEntry(sel, 1);
  };

  useKeys((e) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'SELECT' || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (/^[a-zA-Z]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) typeLetter(e.key.toUpperCase());
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); erase(); }
    else if (e.key === ' ') {
      e.preventDefault();
      const other: Dir = dir === 'A' ? 'D' : 'A';
      if (entryAt(sel, other)) setDir(other);
    } else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const r = Math.floor(sel / N), c = sel % N;
      const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      const dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < N && nc >= 0 && nc < N && !built.solution[nr * N + nc]) { nr += dr; nc += dc; }
      if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
        const cell = nr * N + nc;
        setSel(cell);
        const want: Dir = dr !== 0 ? 'D' : 'A';
        if (entryAt(cell, want)) setDir(want);
      }
    }
  }, [sel, dir, letters, won, built, revealed, activeEntry]);

  const message = won
    ? `🎉 "${PUZZLES[puzzleIdx].title}" solved in ${fmt(seconds)} — ${points} points!`
    : note || (activeEntry
      ? `${activeEntry.number}${activeEntry.dir === 'A' ? ' Across' : ' Down'}: ${activeEntry.clue} (${activeEntry.word.length})`
      : 'Pick a cell and type.');

  const clueList = (d: Dir, label: string) => (
    <div className="min-w-0 flex-1">
      <h3 className="mb-1.5 text-sm font-black uppercase tracking-wide opacity-70">{label}</h3>
      <ul className="space-y-1">
        {built.entries.filter((e) => e.dir === d).map((e) => {
          const done = e.cells.every((i) => letters[i] === built.solution[i]);
          const active = activeEntry === e;
          return (
            <li key={`${e.number}${e.dir}`}>
              <button type="button" data-clue={`${e.number}${e.dir}`}
                aria-label={`${e.number} ${label}: ${e.clue}`}
                onClick={() => { setSel(e.cells[0]); setDir(e.dir); }}
                className={`w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition ${
                  active ? 'bg-violet-200 font-semibold dark:bg-violet-800' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
                } ${done ? 'opacity-50 line-through' : ''}`}>
                <span className="font-black">{e.number}.</span> {e.clue} <span className="opacity-60">({e.word.length})</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <div>
      <Hud items={[['Puzzle', PUZZLES[puzzleIdx].title], ['Time', fmt(seconds)], ['Filled', `${filled}/${playable.length}`], ['Solved', solved], ['Best', best]]}>
        <select aria-label="Choose puzzle" value={puzzleIdx} onChange={(e) => load(Number(e.target.value))}
          className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold dark:border-neutral-700 dark:bg-neutral-900">
          {PUZZLES.map((p, i) => <option key={p.title} value={i}>{i + 1}. {p.title}</option>)}
        </select>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={check}><CheckCircle2 size={15} /> Check</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reveal}><Eye size={15} /> Reveal letter</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => load(puzzleIdx)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="crossword-message" aria-live="polite">{message}</p>

      <div className="flex flex-col gap-5 lg:flex-row">
        <div className="mx-auto w-full max-w-[420px] shrink-0">
          <div className="grid grid-cols-7 gap-[3px]" data-testid="crossword-board" role="grid" aria-label={`Crossword grid — ${PUZZLES[puzzleIdx].title}`}>
            {built.solution.map((sol, i) => {
              if (!sol) return <span key={i} aria-hidden className="aspect-square rounded-md bg-neutral-800 dark:bg-neutral-950" />;
              const inActive = activeEntry?.cells.includes(i);
              return (
                <button key={i} type="button" data-cell={i} data-value={letters[i]}
                  aria-label={`Row ${Math.floor(i / N) + 1} column ${(i % N) + 1}${letters[i] ? `, ${letters[i]}` : ', empty'}`}
                  onClick={() => selectCell(i)}
                  className={`relative aspect-square rounded-md border-2 text-xl font-black uppercase transition sm:text-2xl ${
                    sel === i ? 'border-violet-600 bg-violet-300 dark:bg-violet-700'
                    : inActive ? 'border-violet-300 bg-violet-100 dark:border-violet-800 dark:bg-violet-900/60'
                    : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900'
                  } ${wrong.has(i) ? 'text-red-500' : revealed.has(i) ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
                  {built.numberAt.has(i) && (
                    <span className="absolute left-0.5 top-0 text-[10px] font-bold leading-tight opacity-60">{built.numberAt.get(i)}</span>
                  )}
                  {letters[i]}
                </button>
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1" aria-label="On-screen keyboard">
            {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((ch) => (
              <button key={ch} type="button" aria-label={`Type ${ch}`} onClick={() => typeLetter(ch)}
                className="rounded-lg bg-neutral-100 py-2 text-sm font-bold transition hover:bg-violet-200 dark:bg-neutral-800 dark:hover:bg-violet-800">
                {ch}
              </button>
            ))}
            <button type="button" aria-label="Erase letter" onClick={erase}
              className="col-span-2 grid place-items-center rounded-lg bg-neutral-100 py-2 transition hover:bg-violet-200 dark:bg-neutral-800 dark:hover:bg-violet-800">
              <Eraser size={16} />
            </button>
          </div>
          <p className="mt-2 text-center text-xs opacity-60">Tap a cell twice (or press Space) to switch Across/Down.</p>
          {won && (
            <div className="mt-3 text-center">
              <button type="button" className="btn-primary" onClick={() => load((puzzleIdx + 1) % PUZZLES.length)}>
                Next puzzle: {PUZZLES[(puzzleIdx + 1) % PUZZLES.length].title} →
              </button>
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row">
          {clueList('A', 'Across')}
          {clueList('D', 'Down')}
        </div>
      </div>
    </div>
  );
}
