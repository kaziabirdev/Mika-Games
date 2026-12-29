import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Mochikoro (Nikoli): shade cells black so every white area is a
// rectangle. A number gives the area of its rectangle (at most one
// number per rectangle; some rectangles are unnumbered). Rectangles
// never share an edge but all connect through corners, and no 2x2
// block is fully black. Generated from verified solution templates.
type Rect = [number, number, number, number]; // row, col, height, width
const TEMPLATES: Record<number, Rect[]> = {
  6: [[2, 5, 3, 1], [0, 1, 2, 4], [3, 1, 2, 3], [2, 0, 1, 1]],
  8: [[0, 0, 2, 3], [0, 4, 2, 3], [2, 3, 1, 1], [3, 0, 2, 3], [3, 4, 2, 4], [5, 3, 1, 1], [6, 0, 2, 3], [6, 4, 2, 3]],
  10: [[0, 0, 2, 4], [0, 5, 2, 4], [2, 4, 1, 1], [3, 0, 2, 2], [3, 3, 2, 1], [3, 5, 2, 5], [5, 4, 1, 1], [6, 0, 2, 4], [6, 5, 2, 4], [8, 4, 1, 1], [9, 0, 1, 4], [9, 5, 1, 5]],
};
interface Puzzle { n: number; solution: boolean[]; clues: Map<number, number> }
function transform(rects: Rect[], n: number, mode: number): Rect[] {
  return rects.map(([r, c, h, w]) => {
    if (mode === 1) return [c, n - r - h, w, h]; // rotate 90
    if (mode === 2) return [n - r - h, n - c - w, h, w]; // rotate 180
    if (mode === 3) return [n - c - w, r, w, h]; // rotate 270
    if (mode === 4) return [r, n - c - w, h, w]; // flip horizontal
    if (mode === 5) return [n - r - h, c, h, w]; // flip vertical
    return [r, c, h, w];
  });
}
function generate(n: number): Puzzle {
  const rects = transform(TEMPLATES[n], n, Math.floor(Math.random() * 6));
  const solution = new Array(n * n).fill(true); // true = black
  for (const [r, c, h, w] of rects)
    for (let dr = 0; dr < h; dr++) for (let dc = 0; dc < w; dc++) solution[(r + dr) * n + c + dc] = false;
  const clues = new Map<number, number>();
  const shuffled = [...rects].sort(() => Math.random() - 0.5);
  const omit = new Set(shuffled.slice(0, Math.min(2, rects.length - 3)));
  for (const rect of rects) {
    if (omit.has(rect)) continue;
    const [r, c, h, w] = rect;
    const cell = (r + Math.floor(Math.random() * h)) * n + c + Math.floor(Math.random() * w);
    clues.set(cell, h * w);
  }
  return { n, solution, clues };
}
function validate(p: Puzzle, state: number[]): { solved: boolean; cluesOk: number; rectangles: number } {
  const n = p.n;
  const allDecided = state.every((v) => v !== 0);
  // white components (orthogonal)
  const seen = new Set<number>(); let rectangles = 0; let ok = allDecided; let cluesOk = 0;
  const clueCells = new Set(p.clues.keys());
  for (let i = 0; i < n * n; i++) {
    if (state[i] !== 2 || seen.has(i)) continue;
    rectangles++;
    const comp: number[] = []; const stack = [i]; seen.add(i);
    while (stack.length) {
      const j = stack.pop()!; comp.push(j);
      const r = Math.floor(j / n), c = j % n;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
        const k = nr * n + nc;
        if (state[k] === 2 && !seen.has(k)) { seen.add(k); stack.push(k); }
      }
    }
    const rows = comp.map((j) => Math.floor(j / n)), cols = comp.map((j) => j % n);
    const area = (Math.max(...rows) - Math.min(...rows) + 1) * (Math.max(...cols) - Math.min(...cols) + 1);
    if (area !== comp.length) ok = false; // not a filled rectangle
    const inside = comp.filter((j) => clueCells.has(j));
    if (inside.length > 1) ok = false;
    if (inside.length === 1 && p.clues.get(inside[0]) === comp.length && area === comp.length) cluesOk++;
    else if (inside.length === 1) ok = false;
  }
  // no 2x2 black
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++)
    if ([0, 1].every((dr) => [0, 1].every((dc) => state[(r + dr) * n + c + dc] === 1))) ok = false;
  // diagonal connectivity of all white cells (king moves)
  const whites = state.map((v, i) => (v === 2 ? i : -1)).filter((i) => i >= 0);
  if (!whites.length) ok = false;
  else {
    const reach = new Set([whites[0]]); const stack = [whites[0]];
    while (stack.length) {
      const j = stack.pop()!; const r = Math.floor(j / n), c = j % n;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
        const k = nr * n + nc;
        if (state[k] === 2 && !reach.has(k)) { reach.add(k); stack.push(k); }
      }
    }
    if (reach.size !== whites.length) ok = false;
  }
  return { solved: ok && cluesOk === p.clues.size, cluesOk, rectangles };
}

export default function Mochikoro() {
  const [size, setSize] = useState(6);
  const [initial] = useState<Puzzle>(() => generate(6));
  const [puzzle, setPuzzle] = useState<Puzzle>(initial);
  const [state, setState] = useState<number[]>(() => initial.solution.map((_, i) => (initial.clues.has(i) ? 2 : 0)));
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('⬛ Mochikoro: shade cells so every white area is a rectangle. Numbers give their rectangle area. Rectangles connect only at corners — no 2×2 black!');
  const wonRef = useRef(false);
  const { best, submit } = useHighScore('mochikoro');
  const check = useMemo(() => validate(puzzle, state), [puzzle, state]);
  const decided = state.filter((v) => v !== 0).length;

  const finish = (next: number[], usedHints: number) => {
    const st = validate(puzzle, next);
    if (st.solved && !wonRef.current) {
      wonRef.current = true;
      const score = Math.max(100, puzzle.n * puzzle.n * 20 - usedHints * 50);
      submit(score); sfx.win();
      setMsg(`🏆 Mochikoro solved! ${st.rectangles} white rectangles, corner-connected, no 2×2 black. Score ${score}.`);
    } else setMsg(`Rectangles so far: ${st.rectangles} · area clues satisfied: ${st.cluesOk}/${puzzle.clues.size} · decided ${next.filter((v) => v !== 0).length}/${puzzle.n * puzzle.n}.`);
  };
  const newGame = (n: number) => {
    const p = generate(n);
    setSize(n); setPuzzle(p);
    setState(p.solution.map((_, i) => (p.clues.has(i) ? 2 : 0)));
    setHints(0); wonRef.current = false; setPaused(false);
    setMsg(`⬛ New ${n}×${n} Mochikoro! White rectangles, corner connections, no 2×2 black.`);
  };
  const toggle = (i: number) => {
    if (paused || check.solved || puzzle.clues.has(i)) return;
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

  return (
    <div data-testid="mochikoro-board" data-solved={check.solved ? 1 : 0} data-decided={decided}
      data-clues-ok={check.cluesOk} data-clues={puzzle.clues.size} data-size={size} data-hints={hints} data-rectangles={check.rectangles}>
      <Hud items={[['Size', `${size}×${size}`], ['Area clues', `${check.cluesOk}/${puzzle.clues.size}`], ['Rectangles', check.rectangles], ['Hints', hints], ['Best', best]]}>
        {paused
          ? <button type="button" className="btn-primary" onClick={() => setPaused(false)}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused(true)}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-stone-100 px-4 py-2 text-sm font-medium dark:bg-stone-800/60" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mb-3 flex justify-center gap-2">
        {[6, 8, 10].map((n) => (
          <button key={n} type="button" aria-label={`Size ${n}`} onClick={() => newGame(n)}
            className={size === n ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}×{n}</button>
        ))}
      </div>
      <div className="mx-auto grid w-full max-w-[520px] gap-1" role="grid" aria-label="Mochikoro grid"
        style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))` }}>
        {state.map((v, i) => {
          const r = Math.floor(i / size), c = i % size;
          const clue = puzzle.clues.get(i);
          return (
            <button key={i} type="button" disabled={paused || clue !== undefined}
              aria-label={`Row ${r + 1} column ${c + 1} ${clue !== undefined ? `clue ${clue}` : v === 1 ? 'black' : v === 2 ? 'white' : 'undecided'}`}
              onClick={() => toggle(i)}
              className={`aspect-square rounded-md text-lg font-black shadow-sm transition ${v === 1 ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : v === 2 ? 'bg-amber-100 text-amber-900 dark:bg-amber-200' : 'bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700'}`}>
              {clue ?? ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Click cycles ? → black → white · white areas must be rectangles · number = rectangle area · corner-connected · no 2×2 black · H hint</p>
    </div>
  );
}
