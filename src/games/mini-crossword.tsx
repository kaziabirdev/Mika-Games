import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eraser, Eye, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Daily Mini Crossword: 5x5 puzzles (a fresh one by date, or cycle
// through all four). Defined as placed words; grid and numbering are
// derived, so crossings always agree and there are no accidental entries.
const N = 5;
type Dir = 'A' | 'D';
interface Placement { word: string; clue: string; row: number; col: number; dir: Dir }
interface PuzzleDef { title: string; placements: Placement[] }
const PUZZLES: PuzzleDef[] = [
  { title: 'Time & Music', placements: [
    { word: 'TIMES', clue: 'Multiplied by, in maths', row: 0, col: 0, dir: 'A' },
    { word: 'RACER', clue: 'Speed competitor', row: 4, col: 0, dir: 'A' },
    { word: 'TIGER', clue: 'Striped big cat', row: 0, col: 0, dir: 'D' },
    { word: 'MUSIC', clue: 'Tunes and songs', row: 0, col: 2, dir: 'D' },
    { word: 'SNAKE', clue: 'Legless reptile', row: 0, col: 4, dir: 'D' },
  ] },
  { title: 'Ocean Post', placements: [
    { word: 'OCEAN', clue: 'Vast sea', row: 0, col: 0, dir: 'A' },
    { word: 'RULES', clue: 'Regulations', row: 4, col: 0, dir: 'A' },
    { word: 'OTTER', clue: 'Playful river mammal', row: 0, col: 0, dir: 'D' },
    { word: 'EMAIL', clue: 'Digital letter', row: 0, col: 2, dir: 'D' },
    { word: 'NOTES', clue: 'Jotted reminders', row: 0, col: 4, dir: 'D' },
  ] },
  { title: 'Grape Giant', placements: [
    { word: 'GRAPE', clue: 'Vine fruit for wine', row: 0, col: 0, dir: 'A' },
    { word: 'THEME', clue: 'Main topic', row: 4, col: 0, dir: 'A' },
    { word: 'GIANT', clue: 'Huge being of folklore', row: 0, col: 0, dir: 'D' },
    { word: 'APPLE', clue: 'Orchard fruit', row: 0, col: 2, dir: 'D' },
    { word: 'EAGLE', clue: 'Majestic bird of prey', row: 0, col: 4, dir: 'D' },
  ] },
  { title: 'Magic Music', placements: [
    { word: 'MUSIC', clue: 'Melodies and harmony', row: 0, col: 0, dir: 'A' },
    { word: 'CLEAR', clue: 'Easy to see through', row: 4, col: 0, dir: 'A' },
    { word: 'MAGIC', clue: 'Spells and illusions', row: 0, col: 0, dir: 'D' },
    { word: 'SNAKE', clue: 'It slithers', row: 0, col: 2, dir: 'D' },
    { word: 'CHAIR', clue: 'Seat with a back', row: 0, col: 4, dir: 'D' },
  ] },
];
interface Entry extends Placement { number: number; cells: number[] }
function build(def: PuzzleDef) {
  const solution: (string | null)[] = Array(N * N).fill(null);
  for (const p of def.placements) {
    [...p.word].forEach((ch, i) => {
      const r = p.row + (p.dir === 'D' ? i : 0);
      const c = p.col + (p.dir === 'A' ? i : 0);
      solution[r * N + c] = ch;
    });
  }
  let num = 0;
  const numbers = new Map<number, number>();
  const entries: Entry[] = def.placements.map((p) => {
    const start = p.row * N + p.col;
    if (!numbers.has(start)) numbers.set(start, ++num);
    const cells = [...p.word].map((_, i) => (p.row + (p.dir === 'D' ? i : 0)) * N + p.col + (p.dir === 'A' ? i : 0));
    return { ...p, number: numbers.get(start)!, cells };
  });
  return { solution, entries, numbers };
}
const dailyIndex = () => Math.floor(Date.now() / 86400000) % PUZZLES.length;
export default function MiniCrossword() {
  const [puzzleIdx, setPuzzleIdx] = useState(dailyIndex);
  const built = useMemo(() => build(PUZZLES[puzzleIdx]), [puzzleIdx]);
  const [grid, setGrid] = useState<string[]>(() => Array(N * N).fill(''));
  const [sel, setSel] = useState(0);
  const [dir, setDir] = useState<Dir>('A');
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [msg, setMsg] = useState('📰 Today\'s mini — tap a square and type. Click again to switch direction.');
  const solvedRef = useRef(false);
  // Refs mirror state for fast typing; never assign them during render,
  // or a lagging render would overwrite letters typed in the meantime.
  const gridRef = useRef(grid);
  const selRef = useRef(sel);
  const dirRef = useRef(dir);
  const applyGrid = (g: string[]) => { gridRef.current = g; setGrid(g); };
  const applySel = (i: number) => { selRef.current = i; setSel(i); };
  const applyDir = (d: Dir) => { dirRef.current = d; setDir(d); };
  const { best, submit } = useHighScore('mini-crossword');
  const filled = grid.filter(Boolean).length;
  const total = built.solution.filter(Boolean).length;
  const correct = grid.filter((ch, i) => ch && ch === built.solution[i]).length;
  const solved = correct === total;
  useEffect(() => {
    if (solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, 1000 - seconds * 2 - hints * 75);
      submit(score);
      setMsg(`🎉 Mini solved in ${seconds}s with ${hints} hints — score ${score}!`);
      sfx.win();
    }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  const reset = (idx: number) => {
    setPuzzleIdx(idx);
    applyGrid(Array(N * N).fill(''));
    applySel(0); applyDir('A'); setSeconds(0); setHints(0); setChecked(new Set()); setPaused(false);
    solvedRef.current = false;
    setMsg(`📰 ${PUZZLES[idx].title} — tap a square and type.`);
  };
  const entryAt = (cell: number, d: Dir) => built.entries.find((e) => e.dir === d && e.cells.includes(cell));
  const moveSel = (from: number, step: number, d: Dir) => {
    const entry = entryAt(from, d);
    if (!entry) return;
    const pos = entry.cells.indexOf(from) + step;
    if (pos >= 0 && pos < entry.cells.length) applySel(entry.cells[pos]);
  };
  const typeLetter = (ch: string) => {
    const at = selRef.current;
    if (paused || solved || !built.solution[at]) return;
    const next = [...gridRef.current];
    next[at] = ch;
    applyGrid(next);
    setChecked((c) => { const n = new Set(c); n.delete(at); return n; });
    sfx.click();
    moveSel(at, 1, dirRef.current);
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (/^[a-zA-Z]$/.test(e.key)) typeLetter(e.key.toUpperCase());
      else if (e.key === 'Backspace') {
        e.preventDefault();
        const next = [...grid];
        if (next[sel]) next[sel] = '';
        else { moveSel(sel, -1, dir); }
        applyGrid(next);
      } else if (e.key === 'ArrowRight') { applyDir('A'); moveSel(sel, 1, 'A'); }
      else if (e.key === 'ArrowLeft') { applyDir('A'); moveSel(sel, -1, 'A'); }
      else if (e.key === 'ArrowDown') { applyDir('D'); moveSel(sel, 1, 'D'); }
      else if (e.key === 'ArrowUp') { applyDir('D'); moveSel(sel, -1, 'D'); }
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  });
  const clickCell = (i: number) => {
    if (!built.solution[i]) return;
    if (i === sel) applyDir(dir === 'A' ? 'D' : 'A');
    else {
      applySel(i);
      if (!entryAt(i, dir)) applyDir(dir === 'A' ? 'D' : 'A');
    }
  };
  const hint = () => {
    const wrong = built.solution.map((ch, i) => (ch && grid[i] !== ch ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong.includes(sel) ? sel : wrong[0];
    const next = [...grid];
    next[i] = built.solution[i]!;
    applyGrid(next);
    applySel(i);
    setHints((h) => h + 1);
    setMsg('💡 Hint revealed a letter (−75 score).');
    sfx.score();
  };
  const check = () => {
    const wrong = new Set<number>();
    grid.forEach((ch, i) => { if (ch && ch !== built.solution[i]) wrong.add(i); });
    setChecked(wrong);
    setMsg(wrong.size ? `✏️ ${wrong.size} letter${wrong.size > 1 ? 's' : ''} wrong — marked red.` : '✅ Everything filled so far is correct!');
    sfx.click();
  };
  const reveal = () => {
    applyGrid(built.solution.map((ch) => ch ?? ''));
    setHints((h) => h + 5);
    setMsg('👁️ Solution revealed.');
  };
  const activeEntry = entryAt(sel, dir) ?? entryAt(sel, dir === 'A' ? 'D' : 'A');
  const fmt = (v: number) => `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
  return (
    <div data-testid="mini-crossword-board" data-puzzle={puzzleIdx} data-filled={filled} data-correct={correct} data-total={total} data-solved={solved ? 1 : 0}>
      <Hud items={[['📰 Puzzle', PUZZLES[puzzleIdx].title], ['⏱️ Time', fmt(seconds)], ['✏️ Filled', `${filled}/${total}`], ['💡 Hints', hints], ['Best score', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => reset(puzzleIdx)}><RotateCcw size={15} /> Restart</button>
        <button type="button" className="btn-secondary" onClick={() => reset((puzzleIdx + 1) % PUZZLES.length)}>Next mini ➡</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" aria-live="polite">
        {paused ? 'Paused — timer stopped.' : activeEntry && !solved ? `${activeEntry.number}${activeEntry.dir === 'A' ? ' Across' : ' Down'}: ${activeEntry.clue}` : msg}
      </p>
      <div className="flex flex-wrap items-start justify-center gap-5">
        <div className="grid grid-cols-5 overflow-hidden rounded-xl shadow" style={{ width: 'min(92vw, 340px)' }}>
          {built.solution.map((ch, i) => ch === null
            ? <div key={i} className="aspect-square bg-neutral-900" />
            : (
              <button key={i} type="button" data-cell={i} onClick={() => clickCell(i)}
                aria-label={`row ${Math.floor(i / N) + 1} column ${i % N + 1}`}
                className={`relative aspect-square border border-neutral-300 text-2xl font-black uppercase dark:border-neutral-700 ${
                  checked.has(i) ? 'bg-red-200 text-red-800'
                  : i === sel ? 'bg-amber-300 text-neutral-900'
                  : activeEntry?.cells.includes(i) ? 'bg-teal-100 text-neutral-900 dark:bg-teal-900'
                  : 'bg-white text-neutral-900 dark:bg-neutral-800 dark:text-white'}`}>
                {built.numbers.has(i) && <span className="absolute left-0.5 top-0.5 text-[10px] font-bold opacity-60">{built.numbers.get(i)}</span>}
                {paused ? '' : grid[i]}
              </button>
            ))}
        </div>
        <div className="min-w-52 flex-1 text-sm sm:max-w-64">
          {(['A', 'D'] as Dir[]).map((d) => (
            <div key={d} className="mb-3">
              <h3 className="mb-1 font-bold">{d === 'A' ? 'Across' : 'Down'}</h3>
              <ul className="space-y-1">
                {built.entries.filter((e) => e.dir === d).map((e) => (
                  <li key={`${e.number}${d}`}>
                    <button type="button" className={`text-left ${activeEntry === e ? 'font-bold text-teal-600 dark:text-teal-300' : ''}`}
                      onClick={() => { applyDir(d); applySel(e.cells.find((c) => !grid[c]) ?? e.cells[0]); }}>
                      {e.number}. {e.clue} ({e.word.length})
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
            <button type="button" className="btn-secondary" onClick={check}><CheckCircle2 size={15} /> Check</button>
            <button type="button" className="btn-secondary" onClick={() => { applyGrid(Array(N * N).fill('')); setChecked(new Set()); }}><Eraser size={15} /> Clear</button>
            <button type="button" className="btn-secondary" onClick={reveal}><Eye size={15} /> Reveal</button>
          </div>
        </div>
      </div>
      <div className="mx-auto mt-3 grid max-w-md grid-cols-9 gap-1">
        {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((ch) => (
          <button key={ch} type="button" aria-label={`Letter ${ch}`} className="btn-secondary min-w-0 px-0 py-1.5 text-sm" onClick={() => typeLetter(ch)}>{ch}</button>
        ))}
        <button type="button" className="btn-secondary min-w-0 px-0 py-1.5 text-sm" onClick={() => { const next = [...grid]; next[sel] = ''; applyGrid(next); }}>⌫</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">A new mini by date · tap a clue to jump · click a square twice to switch Across/Down · keyboard works too.</p>
    </div>
  );
}
