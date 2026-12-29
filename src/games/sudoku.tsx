import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pencil, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

type Grid = number[]; // 81, 0 = empty
const LEVELS = { Easy: 38, Medium: 46, Hard: 54 } as const; // cells removed
type LevelName = keyof typeof LEVELS;

function valid(g: Grid, i: number, v: number): boolean {
  const x = i % 9, y = Math.floor(i / 9);
  for (let k = 0; k < 9; k++) {
    if (g[y * 9 + k] === v || g[k * 9 + x] === v) return false;
    if (g[(Math.floor(y / 3) * 3 + Math.floor(k / 3)) * 9 + Math.floor(x / 3) * 3 + (k % 3)] === v) return false;
  }
  return true;
}
function solveCount(g: Grid, limit: number): number {
  const i = g.indexOf(0);
  if (i === -1) return 1;
  let count = 0;
  for (let v = 1; v <= 9; v++) {
    if (valid(g, i, v)) {
      g[i] = v; count += solveCount(g, limit); g[i] = 0;
      if (count >= limit) return count;
    }
  }
  return count;
}
function generate(remove: number): { puzzle: Grid; solution: Grid } {
  const g: Grid = Array(81).fill(0);
  const fill = (): boolean => {
    const i = g.indexOf(0);
    if (i === -1) return true;
    const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5);
    for (const v of nums) if (valid(g, i, v)) { g[i] = v; if (fill()) return true; g[i] = 0; }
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

export default function Sudoku() {
  const [level, setLevel] = useState<LevelName>('Easy');
  const [game, setGame] = useState(() => generate(LEVELS.Easy));
  const [entries, setEntries] = useState<Grid>(() => [...game.puzzle]);
  const [notes, setNotes] = useState<Set<number>[]>(() => Array.from({ length: 81 }, () => new Set()));
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(3);
  const [seconds, setSeconds] = useState(0);
  const { best, submit } = useHighScore('sudoku-wins');
  const won = entries.every((v, i) => v === game.solution[i]);
  const lost = mistakes >= 3;
  const over = won || lost;
  const wonRef = useRef(false);

  useEffect(() => {
    if (over) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [over]);
  useEffect(() => {
    if (won && !wonRef.current) { wonRef.current = true; submit(best + 1); sfx.win(); }
  }, [won, best, submit]);

  const newGame = useCallback((lv: LevelName = level) => {
    const g = generate(LEVELS[lv]);
    setLevel(lv); setGame(g); setEntries([...g.puzzle]);
    setNotes(Array.from({ length: 81 }, () => new Set()));
    setSelected(null); setMistakes(0); setHints(3); setSeconds(0); wonRef.current = false;
  }, [level]);

  const place = useCallback((v: number) => {
    if (selected === null || over || game.puzzle[selected] !== 0) return;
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
  }, [selected, over, game, notesMode]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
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
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [place, selected]);

  const hint = () => {
    if (hints <= 0 || over) return;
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

  return (
    <div>
      <Hud items={[['Mistakes', `${mistakes}/3`], ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Wins', best]]}>
        <button type="button" className={notesMode ? 'btn-primary' : 'btn-secondary'} aria-pressed={notesMode} onClick={() => setNotesMode((m) => !m)}><Pencil size={16} /> Notes {notesMode ? 'on' : 'off'}</button>
        <button type="button" className="btn-secondary" onClick={hint} disabled={hints <= 0}><Lightbulb size={16} /> Hint ({hints})</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={16} /> New game</button>
      </Hud>
      <div className="sudoku-layout">
        <div className="sudoku-board-wrap relative mx-auto w-full max-w-[470px]">
          <div className="grid grid-cols-9 overflow-hidden rounded-2xl border-2 border-neutral-700 dark:border-neutral-300" role="grid" aria-label="Sudoku board">
            {entries.map((v, i) => {
              const x = i % 9, y = Math.floor(i / 9);
              const given = game.puzzle[i] !== 0;
              const wrong = v !== 0 && v !== game.solution[i];
              const same = selected !== null && v !== 0 && entries[selected] === v;
              const peer = selected !== null && (x === selected % 9 || y === Math.floor(selected / 9) ||
                (Math.floor(x / 3) === Math.floor((selected % 9) / 3) && Math.floor(y / 3) === Math.floor(Math.floor(selected / 9) / 3)));
              return (
                <button key={i} type="button" data-cell={given ? 'given' : v ? 'filled' : 'empty'}
                  aria-label={`Row ${y + 1} column ${x + 1}${v ? ` value ${v}` : ' empty'}`}
                  onClick={() => setSelected(i)}
                  className={`relative grid aspect-square place-items-center text-lg font-bold sm:text-xl
                    ${x % 3 === 2 && x !== 8 ? 'border-r-2 border-r-neutral-700 dark:border-r-neutral-300' : 'border-r border-r-neutral-300 dark:border-r-neutral-700'}
                    ${y % 3 === 2 && y !== 8 ? 'border-b-2 border-b-neutral-700 dark:border-b-neutral-300' : 'border-b border-b-neutral-300 dark:border-b-neutral-700'}
                    ${selected === i ? 'bg-violet-300 dark:bg-violet-700' : same ? 'bg-violet-200 dark:bg-violet-900' : peer ? 'bg-violet-50 dark:bg-neutral-800' : 'bg-white dark:bg-neutral-900'}
                    ${wrong ? 'text-red-500' : given ? 'text-neutral-900 dark:text-white' : 'text-violet-600 dark:text-violet-300'}`}>
                  {v || (notes[i].size ? (
                    <span className="grid grid-cols-3 text-[9px] font-semibold leading-tight text-neutral-500">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n} className="w-3 text-center">{notes[i].has(n) ? n : ''}</span>)}
                    </span>
                  ) : '')}
                </button>
              );
            })}
          </div>
          {over && (
            <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
              <div>
                <p className="text-3xl font-black">{won ? '🎉 Puzzle solved!' : 'Game over — 3 mistakes'}</p>
                <p className="mt-1 opacity-85">{level} · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>
                <button type="button" className="btn-primary mt-4" onClick={() => newGame()}><RotateCcw size={16} /> New game</button>
              </div>
            </div>
          )}
        </div>
        <div className="sudoku-side">
          <div className="sudoku-diff mt-3 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Difficulty">
            {(Object.keys(LEVELS) as LevelName[]).map((lv) => (
              <button key={lv} type="button" aria-pressed={level === lv} onClick={() => newGame(lv)} className={`chip !px-3 !py-1 !text-xs ${level === lv ? 'chip-active' : ''}`}>{lv}</button>
            ))}
          </div>
          <div className="sudoku-pad mx-auto mt-2.5 grid max-w-[470px] grid-cols-5 gap-1.5" aria-label="Number pad">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button key={n} type="button" aria-label={String(n)} onClick={() => place(n)} disabled={remaining[n] >= 9}
                className="btn-secondary relative !px-0 !py-2 text-base font-black disabled:opacity-30 sm:!py-2.5 sm:text-lg">
                {n}<span className="absolute right-1.5 top-0.5 text-[10px] font-semibold opacity-50">{9 - remaining[n]}</span>
              </button>
            ))}
            <button type="button" aria-label="Erase" onClick={() => place(0)} className="btn-secondary !px-0 !py-2 sm:!py-2.5"><Eraser size={18} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
