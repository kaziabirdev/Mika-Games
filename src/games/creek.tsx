import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Creek (Nikoli): paint cells black or white. A circled number at a
// grid intersection counts the black cells touching that point.
// All white cells must form one connected creek. Generated from a
// real solution; rule-based win check, hints included.
interface Puzzle { n: number; solution: boolean[]; clues: Map<number, number> }
function whiteConnected(n: number, black: boolean[]): boolean {
  const whites = black.map((b, i) => (b ? -1 : i)).filter((i) => i >= 0);
  if (!whites.length) return false;
  const seen = new Set([whites[0]]); const stack = [whites[0]];
  while (stack.length) {
    const i = stack.pop()!; const r = Math.floor(i / n), c = i % n;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
      const j = nr * n + nc;
      if (!black[j] && !seen.has(j)) { seen.add(j); stack.push(j); }
    }
  }
  return seen.size === whites.length;
}
function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 400; attempt++) {
    const solution = Array.from({ length: n * n }, () => Math.random() < 0.34);
    if (!whiteConnected(n, solution)) continue;
    const clues = new Map<number, number>();
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
      let count = 0;
      for (const [dr, dc] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && cc >= 0 && rr < n && cc < n && solution[rr * n + cc]) count++;
      }
      if (Math.random() < 0.62) clues.set(r * (n + 1) + c, count);
    }
    if (clues.size >= n * 2) return { n, solution, clues };
  }
  const solution = new Array(n * n).fill(false);
  return { n, solution, clues: new Map([[0, 0]]) };
}
function validate(p: Puzzle, state: number[]): { solved: boolean; cluesOk: number } {
  const n = p.n; let cluesOk = 0;
  for (const [pt, want] of p.clues) {
    const r = Math.floor(pt / (n + 1)), c = pt % (n + 1); let count = 0; let decided = true;
    for (const [dr, dc] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const v = state[rr * n + cc];
      if (v === 0) decided = false;
      if (v === 1) count++;
    }
    if (decided && count === want) cluesOk++;
  }
  const allDecided = state.every((v) => v !== 0);
  const solved = allDecided && cluesOk === p.clues.size && whiteConnected(n, state.map((v) => v === 1));
  return { solved, cluesOk };
}

export default function Creek() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [state, setState] = useState<number[]>(() => new Array(36).fill(0)); // 0 ?, 1 black, 2 white
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('🏞️ Creek: click cells to cycle black → white. Circled numbers count black cells touching that corner. All white cells must connect into one creek!');
  const wonRef = useRef(false);
  const { best, submit } = useHighScore('creek');
  const check = useMemo(() => validate(puzzle, state), [puzzle, state]);
  const decided = state.filter((v) => v !== 0).length;

  const finish = (next: number[], usedHints: number) => {
    const st = validate(puzzle, next);
    if (st.solved && !wonRef.current) {
      wonRef.current = true;
      const score = Math.max(100, puzzle.n * puzzle.n * 20 - usedHints * 50);
      submit(score); sfx.win();
      setMsg(`🏆 Creek solved! Every corner count matches and the white creek flows as one. Score ${score}.`);
    } else setMsg(`Corner clues satisfied: ${st.cluesOk}/${puzzle.clues.size}. Decided ${next.filter((v) => v !== 0).length}/${puzzle.n * puzzle.n} cells.`);
  };
  const newGame = (n: number) => {
    setSize(n); setPuzzle(generate(n)); setState(new Array(n * n).fill(0));
    setHints(0); wonRef.current = false; setPaused(false);
    setMsg(`🏞️ New ${n}×${n} Creek! Numbers at corners count touching black cells.`);
  };
  const toggle = (i: number) => {
    if (paused || check.solved) return;
    const next = [...state]; next[i] = (next[i] + 1) % 3;
    setState(next); sfx.click(); finish(next, hints);
  };
  const hint = () => {
    if (paused || check.solved) return;
    const wrong = puzzle.solution.map((sol, i) => ((sol ? 1 : 2) !== state[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    const next = [...state]; next[i] = puzzle.solution[i] ? 1 : 2;
    setState(next); setHints((h) => h + 1); sfx.score(); finish(next, hints + 1);
  };
  useKeys((e) => { if (e.key.toLowerCase() === 'h') hint(); }, [puzzle, state, paused, hints]); // eslint-disable-line

  const cell = 100 / size;
  return (
    <div data-testid="creek-board" data-solved={check.solved ? 1 : 0} data-decided={decided}
      data-clues-ok={check.cluesOk} data-clues={puzzle.clues.size} data-size={size} data-hints={hints}>
      <Hud items={[['Size', `${size}×${size}`], ['Clues', `${check.cluesOk}/${puzzle.clues.size}`], ['Decided', `${decided}/${size * size}`], ['Hints', hints], ['Best', best]]}>
        {paused
          ? <button type="button" className="btn-primary" onClick={() => setPaused(false)}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused(true)}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-cyan-50 px-4 py-2 text-sm font-medium dark:bg-cyan-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mb-3 flex justify-center gap-2">
        {[6, 8, 10].map((n) => (
          <button key={n} type="button" aria-label={`Size ${n}`} onClick={() => newGame(n)}
            className={size === n ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}×{n}</button>
        ))}
      </div>
      <div className="relative mx-auto w-full max-w-[520px]" role="grid" aria-label="Creek grid">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))` }}>
          {state.map((v, i) => {
            const r = Math.floor(i / size), c = i % size;
            return (
              <button key={i} type="button" disabled={paused}
                aria-label={`Row ${r + 1} column ${c + 1} ${v === 1 ? 'black' : v === 2 ? 'white' : 'undecided'}`}
                onClick={() => toggle(i)}
                className={`aspect-square rounded-md text-lg shadow-sm transition ${v === 1 ? 'bg-neutral-900 dark:bg-neutral-100' : v === 2 ? 'bg-sky-200 dark:bg-sky-800' : 'bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700'}`}>
                {v === 2 ? '💧' : ''}
              </button>
            );
          })}
        </div>
        {[...puzzle.clues.entries()].map(([pt, want]) => {
          const r = Math.floor(pt / (size + 1)), c = pt % (size + 1);
          return (
            <span key={pt} aria-label={`Corner clue ${want}`}
              className="pointer-events-none absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-cyan-600 bg-white text-xs font-black text-cyan-800 shadow dark:bg-neutral-900 dark:text-cyan-300"
              style={{ left: `${c * cell}%`, top: `${r * cell}%` }}>{want}</span>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Click cycles ? → black → white · corner numbers count touching black cells · all white connected · H hint</p>
    </div>
  );
}
