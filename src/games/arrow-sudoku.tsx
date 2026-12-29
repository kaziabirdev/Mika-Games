import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Arrow Sudoku: digits along each arrow must sum to the digit in the
// circled bulb. Digits may repeat along an arrow if the normal Sudoku
// rules allow. Puzzles are generated with a solver-verified unique
// solution (prototype-checked in Node before shipping).
interface Arrow { bulb: number; path: number[] }
interface Puzzle { solution: number[]; givens: boolean[]; arrows: Arrow[] }
function makeSolution(): number[] {
  const sh = (a: number[]) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const rows = [0, 1, 2].flatMap((b) => sh([0, 1, 2]).map((r) => b * 3 + r));
  const cols = [0, 1, 2].flatMap((b) => sh([0, 1, 2]).map((c) => b * 3 + c));
  const nums = sh([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const g = Array(81).fill(0);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) g[r * 9 + c] = nums[(rows[r] * 3 + Math.floor(rows[r] / 3) + cols[c]) % 9];
  return g;
}
function placeArrows(sol: number[], count: number): Arrow[] {
  const arrows: Arrow[] = [];
  const used = new Set<number>();
  let tries = 0;
  while (arrows.length < count && tries++ < 500) {
    const bulb = Math.floor(Math.random() * 81);
    if (used.has(bulb) || sol[bulb] < 4) continue;
    const len = 2 + Math.floor(Math.random() * 3);
    const path: number[] = [];
    let cur = bulb;
    const seen = new Set([bulb]);
    let ok = true;
    for (let i = 0; i < len; i++) {
      const r = Math.floor(cur / 9), c = cur % 9;
      const opts = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
        .filter(([rr, cc]) => rr >= 0 && rr < 9 && cc >= 0 && cc < 9 && !seen.has(rr * 9 + cc) && !used.has(rr * 9 + cc));
      if (!opts.length) { ok = false; break; }
      const [rr, cc] = opts[Math.floor(Math.random() * opts.length)];
      cur = rr * 9 + cc; seen.add(cur); path.push(cur);
    }
    if (!ok) continue;
    if (path.reduce((a, i) => a + sol[i], 0) !== sol[bulb]) continue;
    arrows.push({ bulb, path });
    used.add(bulb); path.forEach((i) => used.add(i));
  }
  return arrows;
}
function countSolutions(givensIn: number[], arrows: Arrow[], limit = 2): number {
  const grid = [...givensIn];
  let count = 0;
  const bulbOf = new Map<number, number>();
  const pathOf = new Map<number, number>();
  arrows.forEach((a, ai) => { bulbOf.set(a.bulb, ai); a.path.forEach((i) => pathOf.set(i, ai)); });
  const arrowOk = (ai: number) => {
    const a = arrows[ai];
    const bulb = grid[a.bulb];
    let sum = 0, empty = 0;
    for (const i of a.path) { if (grid[i]) sum += grid[i]; else empty++; }
    if (bulb) {
      if (sum > bulb) return false;
      if (empty === 0 && sum !== bulb) return false;
      if (empty > 0 && sum + empty > bulb) return false;
      if (empty > 0 && sum + empty * 9 < bulb) return false;
    } else if (sum > 9 || (empty === 0 && sum < 1)) return false;
    return true;
  };
  const candidates = (i: number) => {
    const r = Math.floor(i / 9), c = i % 9;
    const used = new Set<number>();
    for (let k = 0; k < 9; k++) { used.add(grid[r * 9 + k]); used.add(grid[k * 9 + c]); }
    const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) used.add(grid[(br + dr) * 9 + bc + dc]);
    const out: number[] = [];
    for (let d = 1; d <= 9; d++) if (!used.has(d)) out.push(d);
    return out;
  };
  const solve = () => {
    if (count >= limit) return;
    let best = -1, bestC: number[] | null = null;
    for (let i = 0; i < 81; i++) if (!grid[i]) {
      const cs = candidates(i);
      if (!cs.length) return;
      if (!bestC || cs.length < bestC.length) { best = i; bestC = cs; if (cs.length === 1) break; }
    }
    if (best === -1) { count++; return; }
    for (const d of bestC!) {
      grid[best] = d;
      let ok = true;
      if (bulbOf.has(best) && !arrowOk(bulbOf.get(best)!)) ok = false;
      if (ok && pathOf.has(best) && !arrowOk(pathOf.get(best)!)) ok = false;
      if (ok) solve();
      grid[best] = 0;
      if (count >= limit) return;
    }
  };
  solve();
  return count;
}
function makePuzzle(targetGivens: number): Puzzle {
  for (let attempt = 0; attempt < 80; attempt++) {
    const solution = makeSolution();
    const arrows = placeArrows(solution, 7);
    if (arrows.length < 5) continue;
    const givens = [...solution];
    const order = [...Array(81).keys()].sort(() => Math.random() - 0.5);
    let left = 81;
    for (const i of order) {
      if (left <= targetGivens) break;
      const keep = givens[i];
      givens[i] = 0;
      if (countSolutions(givens, arrows) !== 1) givens[i] = keep;
      else left--;
    }
    if (left <= targetGivens + 3) return { solution, givens: givens.map((v) => v !== 0), arrows };
  }
  const solution = makeSolution();
  return { solution, givens: Array(81).fill(true), arrows: placeArrows(solution, 7) };
}
const DIFFS = [{ name: 'Easy', givens: 42 }, { name: 'Medium', givens: 34 }, { name: 'Hard', givens: 29 }];

export default function ArrowSudoku() {
  const [diff, setDiff] = useState(1);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => makePuzzle(DIFFS[1].givens));
  const [grid, setGrid] = useState<number[]>(() => puzzle.givens.map((g, i) => g ? puzzle.solution[i] : 0));
  const [notes, setNotes] = useState<Set<number>[]>(() => Array.from({ length: 81 }, () => new Set()));
  const [notesMode, setNotesMode] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [hints, setHints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('➡️ Digits along each arrow sum to the circled bulb!');
  const { best, submit } = useHighScore('arrow-sudoku');
  const solved = grid.every((v, i) => v === puzzle.solution[i]);
  const correct = grid.filter((v, i) => v === puzzle.solution[i]).length;
  const score = Math.max(0, correct * 10 - hints * 25 - mistakes * 15 + (solved ? 500 : 0));
  const submitted = useRef(false);
  useEffect(() => {
    if (solved && !submitted.current) { submitted.current = true; submit(score); sfx.win(); setMsg(`🎉 Solved in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} with ${hints} hints!`); }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    for (let i = 0; i < 81; i++) {
      const v = grid[i]; if (!v) continue;
      const r = Math.floor(i / 9), c = i % 9;
      for (let k = 0; k < 9; k++) {
        if (k !== c && grid[r * 9 + k] === v) bad.add(i);
        if (k !== r && grid[k * 9 + c] === v) bad.add(i);
      }
      const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
      for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) {
        const j = (br + dr) * 9 + bc + dc;
        if (j !== i && grid[j] === v) bad.add(i);
      }
    }
    for (const a of puzzle.arrows) {
      const bulb = grid[a.bulb];
      const filled = a.path.filter((i) => grid[i]);
      const sum = filled.reduce((x, i) => x + grid[i], 0);
      if (bulb && (sum > bulb || (filled.length === a.path.length && sum !== bulb))) {
        bad.add(a.bulb); a.path.forEach((i) => bad.add(i));
      }
      if (!bulb && sum > 9) a.path.forEach((i) => bad.add(i));
    }
    return bad;
  }, [grid, puzzle]);
  const newGame = (d: number) => {
    const p = makePuzzle(DIFFS[d].givens);
    setPuzzle(p);
    setGrid(p.givens.map((g, i) => g ? p.solution[i] : 0));
    setNotes(Array.from({ length: 81 }, () => new Set()));
    setSel(null); setHints(0); setMistakes(0); setSeconds(0); setPaused(false);
    submitted.current = false;
    setMsg('➡️ Arrow digits sum to the bulb. Unique solution guaranteed.');
  };
  const place = (v: number) => {
    if (sel === null || paused || solved || puzzle.givens[sel]) return;
    if (notesMode && v !== 0) {
      setNotes((ns) => ns.map((set, i) => { if (i !== sel) return set; const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; }));
      sfx.click(); return;
    }
    if (v !== 0 && v !== puzzle.solution[sel] && grid[sel] !== v) setMistakes((m) => m + 1);
    setGrid((g) => g.map((x, i) => i === sel ? v : x));
    if (v) sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((v, i) => v !== puzzle.solution[i] ? i : -1).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = sel !== null && wrong.includes(sel) ? sel : wrong[0];
    setGrid((g) => g.map((x, k) => k === i ? puzzle.solution[i] : x));
    setSel(i); setHints((h) => h + 1);
    setMsg(`💡 Hint: that cell is ${puzzle.solution[i]}.`);
    sfx.score();
  };
  useKeys((e) => {
    if (e.key >= '1' && e.key <= '9') place(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') place(0);
    else if (e.key.startsWith('Arrow') && sel !== null) {
      e.preventDefault();
      const r = Math.floor(sel / 9), c = sel % 9;
      const nr = e.key === 'ArrowUp' ? Math.max(0, r - 1) : e.key === 'ArrowDown' ? Math.min(8, r + 1) : r;
      const nc = e.key === 'ArrowLeft' ? Math.max(0, c - 1) : e.key === 'ArrowRight' ? Math.min(8, c + 1) : c;
      setSel(nr * 9 + nc);
    }
  }, [sel, grid, notesMode, paused, solved, puzzle]); // eslint-disable-line
  const center = (i: number) => [(i % 9) * 100 + 50, Math.floor(i / 9) * 100 + 50] as const;
  return (
    <div data-testid="arrow-board" data-solved={solved ? 1 : 0} data-correct={correct} data-hints={hints} data-score={score} data-arrows={puzzle.arrows.length}>
      <Hud items={[['Score', score], ['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Mistakes', mistakes], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(diff)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {DIFFS.map((d, i) => (
          <button key={d.name} type="button" onClick={() => { setDiff(i); newGame(i); }} className={diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{d.name}</button>
        ))}
        <button type="button" onClick={() => setNotesMode((n) => !n)} className={notesMode ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>✏️ Notes {notesMode ? 'on' : 'off'}</button>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="relative mx-auto w-full max-w-[500px]">
        <div className="grid grid-cols-9 overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200" role="grid" aria-label="Arrow Sudoku board">
          {grid.map((v, i) => {
            const r = Math.floor(i / 9), c = i % 9;
            const given = puzzle.givens[i];
            return (
              <button key={i} type="button" onClick={() => setSel(i)} data-cell={i}
                aria-label={`Row ${r + 1} column ${c + 1}${v ? ` ${v}` : ''}${given ? ' given' : ''}`}
                className={`relative aspect-square border-neutral-300 text-[clamp(15px,4.5vw,24px)] font-bold dark:border-neutral-700
                  ${c % 3 === 2 && c < 8 ? 'border-r-[3px] border-r-neutral-700 dark:border-r-neutral-300' : 'border-r'}
                  ${r % 3 === 2 && r < 8 ? 'border-b-[3px] border-b-neutral-700 dark:border-b-neutral-300' : 'border-b'}
                  ${sel === i ? 'bg-violet-300 dark:bg-violet-700' : given ? 'bg-neutral-100 dark:bg-neutral-800' : 'bg-white dark:bg-neutral-900'}
                  ${conflicts.has(i) ? 'text-red-600' : given ? 'text-neutral-900 dark:text-neutral-100' : 'text-violet-700 dark:text-violet-300'}`}>
                <span className="relative z-20">{paused ? '' : v || (notes[i].size ? <span className="grid grid-cols-3 text-[9px] leading-tight opacity-70">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <span key={n}>{notes[i].has(n) ? n : ''}</span>)}</span> : '')}</span>
              </button>
            );
          })}
        </div>
        {!paused && (
          <svg viewBox="0 0 900 900" className="pointer-events-none absolute inset-0 z-10 h-full w-full" aria-hidden>
            <defs>
              <marker id="arrowhead" markerWidth="7" markerHeight="7" refX="4" refY="3.5" orient="auto">
                <polygon points="0 0, 7 3.5, 0 7" fill="rgba(13,148,136,0.85)" />
              </marker>
            </defs>
            {puzzle.arrows.map((a, ai) => (
              <g key={ai}>
                <polyline points={[a.bulb, ...a.path].map((i) => center(i).join(',')).join(' ')} fill="none"
                  stroke="rgba(13,148,136,0.55)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" markerEnd="url(#arrowhead)" />
                <circle cx={center(a.bulb)[0]} cy={center(a.bulb)[1]} r="41" fill="rgba(13,148,136,0.16)" stroke="rgba(13,148,136,0.85)" strokeWidth="6" />
              </g>
            ))}
          </svg>
        )}
      </div>
      <div className="mx-auto mt-4 flex max-w-[500px] flex-wrap justify-center gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <button key={n} type="button" className="btn-secondary !px-4 !py-2 text-base" onClick={() => place(n)}>{n}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => place(0)} aria-label="Erase"><Eraser size={16} /></button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">➡️ The circled bulb equals the sum of its arrow. A 3-cell arrow summing to 6 must be 1+2+3 in some order; a bulb of 9 with two cells means pairs like 4+5.</p>
    </div>
  );
}
