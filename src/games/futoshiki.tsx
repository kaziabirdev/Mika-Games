import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eraser, Lightbulb, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Futoshiki 5x5: place 1-5 once in every row and column while obeying the
// inequality signs between cells (the open side faces the bigger number).
// Puzzles are built from a real Latin-square solution: givens are copied
// from it and every sign is derived from it, so a solution always exists.
// Winning is rule-based — any grid obeying every rule counts.
const N = 5;
type Difficulty = 'easy' | 'medium' | 'hard';
const SETTINGS: Record<Difficulty, { givens: number; signs: number; bonus: number; label: string }> = {
  easy: { givens: 9, signs: 6, bonus: 0, label: 'Easy' },
  medium: { givens: 6, signs: 8, bonus: 250, label: 'Medium' },
  hard: { givens: 4, signs: 11, bonus: 550, label: 'Hard' },
};

interface Sign { greater: number; lesser: number }
interface Puzzle { solution: number[]; given: boolean[]; signs: Sign[] }

function shuffled<T>(arr: T[]): T[] {
  const r = [...arr];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

function generate(difficulty: Difficulty): Puzzle {
  const { givens, signs: signCount } = SETTINGS[difficulty];
  const rows = shuffled([0, 1, 2, 3, 4]);
  const cols = shuffled([0, 1, 2, 3, 4]);
  const syms = shuffled([1, 2, 3, 4, 5]);
  const solution = Array.from({ length: N * N }, (_, i) =>
    syms[(rows[Math.floor(i / N)] + cols[i % N]) % N]);
  const given = Array(N * N).fill(false) as boolean[];
  for (const i of shuffled(Array.from({ length: N * N }, (_, i) => i)).slice(0, givens)) given[i] = true;
  // Every adjacent pair is a candidate; the sign direction comes straight
  // from the solution values, so it can never contradict the solution.
  const pairs: [number, number][] = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (c < N - 1) pairs.push([r * N + c, r * N + c + 1]);
    if (r < N - 1) pairs.push([r * N + c, (r + 1) * N + c]);
  }
  const signs: Sign[] = shuffled(pairs).slice(0, signCount).map(([a, b]) =>
    solution[a] > solution[b] ? { greater: a, lesser: b } : { greater: b, lesser: a });
  return { solution, given, signs };
}

/** Cells breaking a rule: row/column duplicates or a violated inequality. */
function findConflicts(grid: number[], signs: Sign[]): Set<number> {
  const bad = new Set<number>();
  for (let i = 0; i < N * N; i++) {
    const v = grid[i]; if (!v) continue;
    const r = Math.floor(i / N), c = i % N;
    for (let k = 0; k < N; k++) {
      if (k !== c && grid[r * N + k] === v) bad.add(i);
      if (k !== r && grid[k * N + c] === v) bad.add(i);
    }
  }
  for (const s of signs) {
    const g = grid[s.greater], l = grid[s.lesser];
    if (g && l && g < l) { bad.add(s.greater); bad.add(s.lesser); }
  }
  return bad;
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export default function Futoshiki() {
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate('medium'));
  const [grid, setGrid] = useState<number[]>(() => puzzle.solution.map((v, i) => (puzzle.given[i] ? v : 0)));
  const [sel, setSel] = useState(() => puzzle.given.findIndex((g) => !g));
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [note, setNote] = useState('');
  const [solved, setSolved] = useState(0);
  const { best, submit } = useHighScore('futoshiki');
  const countedRef = useRef<Puzzle | null>(null);

  const conflicts = useMemo(() => findConflicts(grid, puzzle.signs), [grid, puzzle]);
  const filled = grid.filter((v) => v > 0).length;
  const won = filled === N * N && conflicts.size === 0;
  const points = Math.max(100, 1000 + SETTINGS[difficulty].bonus - seconds * 2 - mistakes * 25 - hints * 60);

  useEffect(() => {
    if (won) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [won, puzzle]);

  useEffect(() => {
    if (won && countedRef.current !== puzzle) {
      countedRef.current = puzzle;
      setSolved((n) => n + 1);
      submit(points);
      sfx.win();
    }
    // points is final once won (timer stops), so this fires exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [won, puzzle]);

  const newPuzzle = useCallback((d: Difficulty) => {
    const p = generate(d);
    setPuzzle(p);
    setGrid(p.solution.map((v, i) => (p.given[i] ? v : 0)));
    setSel(Math.max(0, p.given.findIndex((g) => !g)));
    setMistakes(0); setHints(0); setSeconds(0); setNote('');
    sfx.click();
  }, []);

  const place = useCallback((v: number) => {
    if (won || puzzle.given[sel]) return;
    const next = grid.map((x, i) => (i === sel ? v : x));
    setGrid(next);
    setNote('');
    if (v !== 0 && findConflicts(next, puzzle.signs).has(sel)) {
      setMistakes((m) => m + 1); sfx.hit();
    } else sfx.click();
    // Advance to the next empty editable cell for fast entry.
    if (v !== 0) {
      for (let k = 1; k <= N * N; k++) {
        const i = (sel + k) % (N * N);
        if (!puzzle.given[i] && next[i] === 0) { setSel(i); break; }
      }
    }
  }, [won, puzzle, sel, grid]);

  const hint = () => {
    if (won) return;
    // Only offer a hint that does not clash with what is already placed,
    // so a valid alternative solution path is never sabotaged.
    const candidates = shuffled(grid.map((_v, i) => i).filter((i) => !puzzle.given[i] && grid[i] !== puzzle.solution[i]));
    for (const i of candidates) {
      const next = grid.map((x, k) => (k === i ? puzzle.solution[i] : x));
      if (!findConflicts(next, puzzle.signs).has(i)) {
        setGrid(next); setSel(i); setHints((h) => h + 1); setNote('Hint placed — that cell is now correct.'); sfx.score();
        return;
      }
    }
    setNote('No safe hint: a red conflicting entry is blocking it. Erase a red cell first.');
    sfx.hit();
  };

  const check = () => {
    if (won) { setNote('Perfect — every row, column and sign checks out!'); return; }
    if (conflicts.size > 0) {
      setMistakes((m) => m + 1);
      setNote(`Check: ${conflicts.size} cell${conflicts.size === 1 ? '' : 's'} break a rule (shown red).`);
      sfx.hit();
    } else if (filled < N * N) {
      setNote(`Check: no rule broken so far — ${N * N - filled} cells still empty. Keep going!`);
      sfx.click();
    }
  };

  useKeys((e) => {
    const r = Math.floor(sel / N), c = sel % N;
    if (e.key >= '1' && e.key <= '5') place(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(0, r - 1) * N + c); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(N - 1, r + 1) * N + c); }
    else if (e.key === 'ArrowLeft') setSel(r * N + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setSel(r * N + Math.min(N - 1, c + 1));
  }, [sel, place]);

  // Sign lookup for the gutters: key "a-b" (a = left/top cell).
  const signGlyph = (a: number, b: number, horizontal: boolean): string => {
    const s = puzzle.signs.find((x) => (x.greater === a && x.lesser === b) || (x.greater === b && x.lesser === a));
    if (!s) return '';
    if (horizontal) return s.greater === a ? '>' : '<';
    return s.greater === a ? 'v' : '^';
  };

  const message = won
    ? `🎉 Solved in ${fmt(seconds)} — ${points} points${mistakes ? `, ${mistakes} mistake${mistakes === 1 ? '' : 's'}` : ', flawless'}!`
    : note || 'Place 1–5 once in every row and column. The open side of each sign faces the bigger number.';

  // Build the 9x9 interleaved layout: cells, horizontal signs, vertical signs.
  const layout: React.ReactNode[] = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const i = r * N + c;
      const v = grid[i];
      layout.push(
        <button key={`c${i}`} type="button" data-cell={i} data-value={v} data-given={puzzle.given[i] || undefined}
          aria-label={`Row ${r + 1} column ${c + 1}${v ? `, ${v}` : ', empty'}${puzzle.given[i] ? ', given' : ''}`}
          onClick={() => setSel(i)}
          className={`aspect-square rounded-lg border-2 text-2xl font-black transition sm:text-3xl ${
            sel === i ? 'border-violet-500 bg-violet-200 dark:bg-violet-800'
            : puzzle.given[i] ? 'border-neutral-300 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800'
            : 'border-neutral-300 bg-white hover:bg-violet-50 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800'
          } ${conflicts.has(i) ? 'text-red-500' : puzzle.given[i] ? 'opacity-70' : 'text-violet-700 dark:text-violet-300'}`}>
          {v || ''}
        </button>,
      );
      if (c < N - 1) {
        const glyph = signGlyph(i, i + 1, true);
        layout.push(
          <span key={`h${i}`} data-sign={glyph || undefined} aria-hidden
            className="grid place-items-center text-lg font-black text-violet-600 dark:text-violet-400">{glyph}</span>,
        );
      }
    }
    if (r < N - 1) {
      for (let c = 0; c < N; c++) {
        const i = r * N + c;
        const glyph = signGlyph(i, i + N, false);
        layout.push(
          <span key={`v${i}`} data-sign={glyph || undefined} aria-hidden
            className="grid h-5 place-items-center text-base font-black leading-none text-violet-600 dark:text-violet-400">{glyph}</span>,
        );
        if (c < N - 1) layout.push(<span key={`x${i}`} aria-hidden />);
      }
    }
  }

  return (
    <div>
      <Hud items={[['Time', fmt(seconds)], ['Mistakes', mistakes], ['Hints', hints], ['Solved', solved], ['Best', best]]}>
        <select aria-label="Difficulty" value={difficulty}
          onChange={(e) => { const d = e.target.value as Difficulty; setDifficulty(d); newPuzzle(d); }}
          className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold dark:border-neutral-700 dark:bg-neutral-900">
          {(Object.keys(SETTINGS) as Difficulty[]).map((d) => <option key={d} value={d}>{SETTINGS[d].label}</option>)}
        </select>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={check}><CheckCircle2 size={15} /> Check</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newPuzzle(difficulty)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="futoshiki-message" aria-live="polite">{message}</p>
      <div className="mx-auto grid w-full max-w-[440px]" data-testid="futoshiki-board" role="grid" aria-label="Futoshiki board"
        style={{ gridTemplateColumns: '1fr 20px 1fr 20px 1fr 20px 1fr 20px 1fr' }}>
        {layout}
      </div>
      <div className="mx-auto mt-4 flex max-w-[440px] gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className="btn-primary flex-1 !py-3 text-lg" onClick={() => place(n)} aria-label={`Place ${n}`}>{n}</button>
        ))}
        <button type="button" className="btn-secondary flex-1 !py-3" onClick={() => place(0)} aria-label="Erase cell"><Eraser size={18} /></button>
      </div>
      {won && <div className="mt-4 text-center"><button type="button" className="btn-primary" onClick={() => newPuzzle(difficulty)}>Next puzzle →</button></div>}
    </div>
  );
}
