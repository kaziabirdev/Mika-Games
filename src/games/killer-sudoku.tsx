import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Killer Sudoku: standard Sudoku rules plus dashed cages — digits in a
// cage sum to the small number and never repeat inside a cage. Base
// puzzle verified unique; new games are symmetry transforms of it.
const BASE_CAGES: number[][] = [[41,40],[6,5],[14,13,23],[71,80],[15,16,24],[38,37],[9,18,10],[11,12,3],[4],[2,1,0],[48,57],[60,51,69],[63,64,54],[45,36],[67,58],[61,62,52,43],[65,56,47],[42,33],[34,35],[79,78,77],[27,28,19],[50,59,68],[21,22,30],[76,75],[44,53],[72,73,74],[66],[25,26,17],[31,32],[39],[55,46],[7,8],[29,20],[70],[49]];
const BASE_GIVENS = [7,13,24,28,30,43,44,52,69,72];
const BASE_SOL = [1,2,3,4,5,6,7,8,9,4,5,6,7,8,9,1,2,3,7,8,9,1,2,3,4,5,6,2,3,4,5,6,7,8,9,1,5,6,7,8,9,1,2,3,4,8,9,1,2,3,4,5,6,7,3,4,5,6,7,8,9,1,2,6,7,8,9,1,2,3,4,5,9,1,2,3,4,5,6,7,8];
interface Puzzle { solution: number[]; cages: number[][]; cageOf: number[]; sums: number[]; givens: boolean[] }
const shuffled = <T,>(a: T[]): T[] => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
function generate(extraGivens: number): Puzzle {
  const digits = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const bandOrder = shuffled([0, 1, 2]);
  const rows: number[] = [];
  for (const b of bandOrder) rows.push(...shuffled([0, 1, 2]).map((r) => b * 3 + r));
  const stackOrder = shuffled([0, 1, 2]);
  const cols: number[] = [];
  for (const s of stackOrder) cols.push(...shuffled([0, 1, 2]).map((c) => s * 3 + c));
  const transpose = Math.random() < 0.5;
  const mapCell = (i: number) => {
    let r = Math.floor(i / 9), c = i % 9;
    r = rows[r]; c = cols[c];
    if (transpose) [r, c] = [c, r];
    return r * 9 + c;
  };
  const solution = Array(81).fill(0);
  BASE_SOL.forEach((v, i) => { solution[mapCell(i)] = digits[v - 1]; });
  const cages = BASE_CAGES.map((cage) => cage.map(mapCell));
  const cageOf = Array(81).fill(0);
  cages.forEach((cage, idx) => cage.forEach((i) => { cageOf[i] = idx; }));
  const sums = cages.map((cage) => cage.reduce((s, i) => s + solution[i], 0));
  const givens = Array(81).fill(false);
  BASE_GIVENS.forEach((i) => { givens[mapCell(i)] = true; });
  const rest = shuffled(Array.from({ length: 81 }, (_, i) => i).filter((i) => !givens[i]));
  rest.slice(0, extraGivens).forEach((i) => { givens[i] = true; });
  return { solution, cages, cageOf, sums, givens };
}

export default function KillerSudoku() {
  const [level, setLevel] = useState(2);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [grid, setGrid] = useState<number[]>(() => puzzle.solution.map((v, i) => (puzzle.givens[i] ? v : 0)));
  const [sel, setSel] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [notes, setNotes] = useState<Set<number>[]>(() => Array.from({ length: 81 }, () => new Set()));
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [msg, setMsg] = useState('Cage digits sum to the small number and never repeat in a cage. Tap a cell, then a digit!');
  const started = useRef(Date.now());
  const { best, submit } = useHighScore('killer-sudoku');
  const filled = grid.filter(Boolean).length;
  const won = filled === 81 && grid.every((v, i) => v === puzzle.solution[i]);
  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    const line = (cells: number[]) => {
      const seen = new Map<number, number>();
      for (const i of cells) {
        if (!grid[i]) continue;
        if (seen.has(grid[i])) { bad.add(i); bad.add(seen.get(grid[i])!); }
        else seen.set(grid[i], i);
      }
    };
    for (let r = 0; r < 9; r++) line(Array.from({ length: 9 }, (_, c) => r * 9 + c));
    for (let c = 0; c < 9; c++) line(Array.from({ length: 9 }, (_, r) => r * 9 + c));
    for (let br = 0; br < 3; br++) for (let bc = 0; bc < 3; bc++) {
      line(Array.from({ length: 9 }, (_, k) => (br * 3 + Math.floor(k / 3)) * 9 + bc * 3 + (k % 3)));
    }
    puzzle.cages.forEach((cage, idx) => {
      line(cage);
      const vals = cage.map((i) => grid[i]);
      if (vals.every(Boolean) && vals.reduce((a, b) => a + b, 0) !== puzzle.sums[idx]) cage.forEach((i) => bad.add(i));
      if (vals.reduce((a, b) => a + b, 0) > puzzle.sums[idx]) cage.forEach((i) => { if (grid[i]) bad.add(i); });
    });
    return bad;
  }, [grid, puzzle]);
  const newGame = (lv = level) => {
    const p = generate(lv === 1 ? 16 : lv === 2 ? 6 : 0);
    setPuzzle(p); setGrid(p.solution.map((v, i) => (p.givens[i] ? v : 0)));
    setSel(null); setNotes(Array.from({ length: 81 }, () => new Set()));
    setHints(0); setMistakes(0); setPaused(false); started.current = Date.now();
    setMsg(lv === 3 ? 'Hard: almost no givens — the cages must do the talking!' : 'New puzzle! Cage sums are your best friends.');
  };
  const finishIfWon = (next: number[], hintUsed: boolean) => {
    if (next.every((v, i) => v === puzzle.solution[i])) {
      submit(Math.max(150, 1200 + level * 300 - hints * 90 - (hintUsed ? 90 : 0) - mistakes * 40));
      sfx.win();
      setMsg(`🎉 Solved in ${Math.round((Date.now() - started.current) / 1000)}s with ${hints + (hintUsed ? 1 : 0)} hints!`);
    }
  };
  const place = (d: number) => {
    if (paused || won || sel === null || puzzle.givens[sel]) return;
    if (notesMode && d > 0) {
      const next = notes.map((s) => new Set(s));
      if (next[sel].has(d)) next[sel].delete(d); else next[sel].add(d);
      setNotes(next); sfx.click(); return;
    }
    const next = [...grid]; next[sel] = d;
    setGrid(next);
    if (d > 0 && d !== puzzle.solution[sel]) { setMistakes((m) => m + 1); sfx.hit(); setMsg('That digit breaks a rule somewhere — check the red cells.'); }
    else { sfx.click(); finishIfWon(next, false); }
  };
  const hint = () => {
    if (won || paused) return;
    const i = grid.findIndex((v, k) => v !== puzzle.solution[k]);
    if (i < 0) return;
    const next = [...grid]; next[i] = puzzle.solution[i];
    setGrid(next); setSel(i); setHints((h) => h + 1); sfx.click();
    setMsg('Hint placed (−90).');
    finishIfWon(next, true);
  };
  const cageLabelCell = (idx: number) => puzzle.cages[idx].reduce((a, b) => (Math.floor(a / 9) * 9 + (a % 9) < Math.floor(b / 9) * 9 + (b % 9) ? a : b));
  return (
    <div data-testid="killer-board" data-filled={filled} data-won={won ? 1 : 0} data-conflicts={conflicts.size}>
      <Hud items={[['Filled', `${filled}/81`], ['Conflicts', conflicts.size], ['Hints', hints], ['Best', best]]}>
        {[1, 2, 3].map((l) => <button key={l} type="button" className={level === l ? 'btn-primary' : 'btn-secondary'} onClick={() => { setLevel(l); newGame(l); }}>{['Easy', 'Medium', 'Hard'][l - 1]}</button>)}
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[480px] grid-cols-9 overflow-hidden rounded-xl border-4 border-teal-900 shadow-lg">
        {grid.map((v, i) => {
          const r = Math.floor(i / 9), c = i % 9;
          const cage = puzzle.cageOf[i];
          const sameCage = (j: number) => j >= 0 && j < 81 && puzzle.cageOf[j] === cage;
          const labelHere = cageLabelCell(cage) === i;
          return (
            <button key={i} type="button" data-cell={i}
              aria-label={`Cell ${r + 1},${c + 1}${v ? ` ${v}` : ' empty'} cage sum ${puzzle.sums[cage]}${puzzle.givens[i] ? ' given' : ''}`}
              onClick={() => { setSel(i); sfx.click(); }}
              className={`relative aspect-square w-full text-lg font-black sm:text-xl
                ${puzzle.givens[i] ? 'bg-teal-100 text-teal-900 dark:bg-teal-900/60 dark:text-teal-100' : 'bg-white text-neutral-900 dark:bg-neutral-800 dark:text-white'}
                ${sel === i ? 'ring-4 ring-inset ring-teal-500' : ''}
                ${conflicts.has(i) ? '!bg-red-200 dark:!bg-red-900' : ''}
                ${c % 3 === 2 && c < 8 ? 'border-r-2 border-r-teal-900' : ''}
                ${r % 3 === 2 && r < 8 ? 'border-b-2 border-b-teal-900' : ''}`}
              style={{
                boxShadow: [
                  !sameCage(i - 9) ? 'inset 0 2px 0 #0f766e' : '',
                  !sameCage(i + 9) ? 'inset 0 -2px 0 #0f766e' : '',
                  c === 0 || !sameCage(i - 1) ? 'inset 2px 0 0 #0f766e' : '',
                  c === 8 || !sameCage(i + 1) ? 'inset -2px 0 0 #0f766e' : '',
                ].filter(Boolean).join(', ') || undefined,
              }}>
              {labelHere && <span className="absolute left-0.5 top-0 text-[10px] font-bold text-teal-700 dark:text-teal-300">{puzzle.sums[cage]}</span>}
              {v > 0 ? v : notes[i].size ? <span className="text-[9px] font-semibold leading-none opacity-60">{[...notes[i]].sort().join('')}</span> : ''}
            </button>
          );
        })}
      </div>
      <div className="mx-auto mt-3 grid max-w-[480px] grid-cols-6 gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <button key={d} type="button" className="btn-secondary min-w-0 !py-3 text-lg" onClick={() => place(d)}>{d}</button>
        ))}
        <button type="button" className="btn-secondary min-w-0 !py-3" onClick={() => place(0)}>⌫</button>
        <button type="button" className={`${notesMode ? 'btn-primary' : 'btn-secondary'} col-span-2 min-w-0 !py-3`} onClick={() => setNotesMode((n) => !n)}>✏️ Notes {notesMode ? 'ON' : 'OFF'}</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Rows, columns, boxes AND cages: no repeats. Cage digits add up to the small corner number.</p>
    </div>
  );
}
