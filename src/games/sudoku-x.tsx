import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Pencil, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Sudoku X: classic Sudoku plus both main diagonals must contain 1–9.
// Puzzles are generated with a unique solution (verified by solver).
type Grid = number[];
const LEVELS = { Easy: 36, Medium: 44, Hard: 52 } as const;
type LevelName = keyof typeof LEVELS;

function valid(g: Grid, i: number, v: number): boolean {
  const x = i % 9, y = Math.floor(i / 9);
  for (let k = 0; k < 9; k++) {
    if (g[y * 9 + k] === v || g[k * 9 + x] === v) return false;
    if (g[(Math.floor(y / 3) * 3 + Math.floor(k / 3)) * 9 + Math.floor(x / 3) * 3 + (k % 3)] === v) return false;
  }
  if (x === y) for (let k = 0; k < 9; k++) if (g[k * 9 + k] === v) return false;
  if (x + y === 8) for (let k = 0; k < 9; k++) if (g[k * 9 + (8 - k)] === v) return false;
  return true;
}
function solveCount(g: Grid, limit: number): number {
  // pick empty cell with fewest candidates (fast uniqueness checks)
  let best = -1; let bestCands: number[] = [];
  for (let i = 0; i < 81; i++) {
    if (g[i] !== 0) continue;
    const cands: number[] = [];
    for (let v = 1; v <= 9; v++) if (valid(g, i, v)) cands.push(v);
    if (!cands.length) return 0;
    if (best === -1 || cands.length < bestCands.length) { best = i; bestCands = cands; if (cands.length === 1) break; }
  }
  if (best === -1) return 1;
  let count = 0;
  for (const v of bestCands) {
    g[best] = v; count += solveCount(g, limit); g[best] = 0;
    if (count >= limit) return count;
  }
  return count;
}
function generate(remove: number): { puzzle: Grid; solution: Grid } {
  const g: Grid = Array(81).fill(0);
  const fill = (): boolean => {
    let best = -1; let bestCands: number[] = [];
    for (let i = 0; i < 81; i++) {
      if (g[i] !== 0) continue;
      const cands: number[] = [];
      for (let v = 1; v <= 9; v++) if (valid(g, i, v)) cands.push(v);
      if (!cands.length) return false;
      if (best === -1 || cands.length < bestCands.length) { best = i; bestCands = cands; }
    }
    if (best === -1) return true;
    for (const v of bestCands.sort(() => Math.random() - 0.5)) {
      g[best] = v; if (fill()) return true; g[best] = 0;
    }
    return false;
  };
  fill();
  const solution = [...g];
  const order = [...Array(81).keys()].sort(() => Math.random() - 0.5);
  let removed = 0;
  for (const i of order) {
    if (removed >= remove) break;
    const backup = g[i]; g[i] = 0;
    if (solveCount([...g], 2) !== 1) g[i] = backup; else removed++;
  }
  return { puzzle: g, solution };
}

export default function SudokuX() {
  const [level, setLevel] = useState<LevelName>('Easy');
  const [game, setGame] = useState(() => generate(LEVELS.Easy));
  const [entries, setEntries] = useState<Grid>(() => [...game.puzzle]);
  const [notes, setNotes] = useState<Set<number>[]>(() => Array.from({ length: 81 }, () => new Set()));
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(3);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('sudoku-x-wins');
  const winsRef = useRef(best);
  const won = entries.every((v, i) => v === game.solution[i]);
  const lost = mistakes >= 3;
  const over = won || lost;
  const wonRef = useRef(false);

  useEffect(() => {
    if (over || paused) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [over, paused]);
  useEffect(() => {
    if (won && !wonRef.current) { wonRef.current = true; winsRef.current += 1; submit(winsRef.current); sfx.win(); }
    if (lost) sfx.over();
  }, [won, lost, submit]);

  const newGame = useCallback((lv: LevelName = level) => {
    const g = generate(LEVELS[lv]);
    setLevel(lv); setGame(g); setEntries([...g.puzzle]);
    setNotes(Array.from({ length: 81 }, () => new Set()));
    setSelected(null); setMistakes(0); setHints(3); setSeconds(0); setPaused(false); wonRef.current = false;
  }, [level]);

  const place = useCallback((v: number) => {
    if (selected === null || over || paused || game.puzzle[selected] !== 0) return;
    if (notesMode && v !== 0) {
      setNotes((ns) => ns.map((s, i) => { if (i !== selected) return s; const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; }));
      sfx.click(); return;
    }
    if (v !== 0 && v !== game.solution[selected]) {
      setMistakes((m) => m + 1); sfx.hit();
      setEntries((e) => e.map((x, i) => (i === selected ? v : x)));
      return;
    }
    setEntries((e) => e.map((x, i) => (i === selected ? v : x)));
    if (v) { sfx.score(); setNotes((ns) => ns.map((s, i) => (i === selected ? new Set() : s))); }
  }, [selected, over, paused, game, notesMode]);

  useKeys((e) => {
    if (/^[1-9]$/.test(e.key)) place(Number(e.key));
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    if (e.key.toLowerCase() === 'n') setNotesMode((m) => !m);
    if (selected !== null && e.key.startsWith('Arrow')) {
      e.preventDefault();
      const x = selected % 9, y = Math.floor(selected / 9);
      const nx = e.key === 'ArrowLeft' ? Math.max(0, x - 1) : e.key === 'ArrowRight' ? Math.min(8, x + 1) : x;
      const ny = e.key === 'ArrowUp' ? Math.max(0, y - 1) : e.key === 'ArrowDown' ? Math.min(8, y + 1) : y;
      setSelected(ny * 9 + nx);
    }
  }, [place, selected]);

  const hint = () => {
    if (hints <= 0 || over || paused) return;
    const empties = entries.map((v, i) => (v !== game.solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!empties.length) return;
    const i = selected !== null && entries[selected] !== game.solution[selected] ? selected : empties[0];
    setEntries((e) => e.map((x, j) => (j === i ? game.solution[i] : x)));
    setSelected(i); setHints((h) => h - 1); sfx.score();
  };

  const remaining = useMemo(() => {
    const counts = Array(10).fill(0);
    entries.forEach((v, i) => { if (v && v === game.solution[i]) counts[v]++; });
    return counts;
  }, [entries, game]);
  const filled = entries.filter((v, i) => v === game.solution[i]).length;

  return (
    <div data-testid="sudoku-x-board" data-won={won ? 1 : 0} data-filled={filled} data-mistakes={mistakes}>
      <Hud items={[['Mistakes', `${mistakes}/3`], ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className={notesMode ? 'btn-primary' : 'btn-secondary'} aria-pressed={notesMode} onClick={() => setNotesMode((m) => !m)}><Pencil size={16} /> Notes {notesMode ? 'on' : 'off'}</button>
        <button type="button" className="btn-secondary" onClick={hint} disabled={hints <= 0}><Lightbulb size={16} /> Hint ({hints})</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={16} /> New game</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Difficulty">
        {(Object.keys(LEVELS) as LevelName[]).map((lv) => (
          <button key={lv} type="button" aria-pressed={level === lv} onClick={() => newGame(lv)} className={`chip ${level === lv ? 'chip-active' : ''}`}>{lv}</button>
        ))}
      </div>
      <p className="mb-3 text-center text-sm font-medium" role="status">
        {paused ? '⏸ Paused — board hidden.' : won ? '🎉 Solved! Both diagonals perfect too!' : lost ? '💥 Three mistakes — game over. Start a new game!' : 'Rows, columns, 3×3 boxes AND both ✕ diagonals must hold 1–9.'}
      </p>
      <div className="relative mx-auto w-full max-w-md">
        <div className={`grid grid-cols-9 overflow-hidden rounded-xl border-4 border-neutral-800 dark:border-neutral-200 ${paused ? 'invisible' : ''}`} role="grid" aria-label="Sudoku X board">
          {entries.map((v, i) => {
            const x = i % 9, y = Math.floor(i / 9);
            const given = game.puzzle[i] !== 0;
            const wrong = v !== 0 && v !== game.solution[i];
            const onDiag = x === y || x + y === 8;
            const sameValue = selected !== null && v !== 0 && entries[selected] === v;
            return (
              <button key={i} type="button" data-cell={i} data-given={given ? 1 : 0}
                aria-label={`Row ${y + 1} column ${x + 1}${onDiag ? ' diagonal' : ''}${v ? ` value ${v}` : ' empty'}`}
                onClick={() => setSelected(i)}
                className={`relative grid aspect-square place-items-center text-lg font-bold sm:text-2xl
                  ${x % 3 === 2 && x !== 8 ? 'border-r-2 border-r-neutral-800 dark:border-r-neutral-200' : 'border-r border-r-neutral-300 dark:border-r-neutral-700'}
                  ${y % 3 === 2 && y !== 8 ? 'border-b-2 border-b-neutral-800 dark:border-b-neutral-200' : 'border-b border-b-neutral-300 dark:border-b-neutral-700'}
                  ${selected === i ? 'bg-violet-300 dark:bg-violet-700' : sameValue ? 'bg-violet-100 dark:bg-violet-900/60' : onDiag ? 'bg-amber-100 dark:bg-amber-900/50' : 'bg-white dark:bg-neutral-900'}
                  ${wrong ? 'text-red-600' : given ? 'text-neutral-900 dark:text-white' : 'text-violet-700 dark:text-violet-300'}`}>
                {v !== 0 ? v : notes[i].size > 0 && (
                  <span className="grid grid-cols-3 text-[9px] font-semibold leading-tight text-neutral-500 sm:text-[10px]">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n}>{notes[i].has(n) ? n : '·'}</span>)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-xl bg-neutral-200 text-5xl dark:bg-neutral-800" aria-hidden>⏸</div>}
      </div>
      <div className="mx-auto mt-4 grid max-w-md grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} type="button" data-num={n} disabled={remaining[n] >= 9} onClick={() => place(n)}
            className="rounded-xl bg-violet-100 py-3 text-xl font-black text-violet-800 transition hover:bg-violet-200 disabled:opacity-30 dark:bg-violet-900/50 dark:text-violet-200">
            {n}<span className="block text-[10px] font-bold opacity-60">{9 - remaining[n]} left</span>
          </button>
        ))}
        <button type="button" aria-label="Erase" onClick={() => place(0)} className="grid place-items-center rounded-xl bg-neutral-200 py-3 dark:bg-neutral-800"><Eraser size={22} /></button>
      </div>
    </div>
  );
}
