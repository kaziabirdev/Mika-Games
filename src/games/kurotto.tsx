import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Kurotto (Nikoli): shade cells black; connected black cells form a
// group. A circled number equals the TOTAL size of all black groups
// orthogonally touching it — each group counted once, however many
// sides it touches. Circled cells are never shaded. 0 = nothing touches.
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
interface Puzzle { n: number; clues: Map<number, number>; solution: Set<number> }

function groupSizes(n: number, shaded: Set<number>): Map<number, number> {
  const sizeOf = new Map<number, number>();
  const seen = new Set<number>();
  for (const start of shaded) {
    if (seen.has(start)) continue;
    const group: number[] = []; const stack = [start]; seen.add(start);
    while (stack.length) {
      const i = stack.pop()!; group.push(i);
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of DIRS) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
        const j = nr * n + nc;
        if (shaded.has(j) && !seen.has(j)) { seen.add(j); stack.push(j); }
      }
    }
    for (const i of group) sizeOf.set(i, group.length);
  }
  return sizeOf;
}
function clueTotal(n: number, shaded: Set<number>, cell: number, sizes?: Map<number, number>): number {
  const sz = sizes ?? groupSizes(n, shaded);
  const r = Math.floor(cell / n), c = cell % n;
  const counted = new Set<number>(); let total = 0;
  // identify groups by their member sets: use size + a representative via flood fill ids
  const seen = new Set<number>();
  for (const [dr, dc] of DIRS) {
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
    const j = nr * n + nc;
    if (!shaded.has(j) || seen.has(j)) continue;
    // flood this group to mark it counted once
    const stack = [j]; seen.add(j); let size = 0;
    while (stack.length) {
      const i = stack.pop()!; size++;
      const ir = Math.floor(i / n), ic = i % n;
      for (const [drr, dcc] of DIRS) {
        const jr = ir + drr, jc = ic + dcc;
        if (jr < 0 || jr >= n || jc < 0 || jc >= n) continue;
        const k = jr * n + jc;
        if (shaded.has(k) && !seen.has(k)) { seen.add(k); stack.push(k); }
      }
    }
    void sz; void counted;
    total += size;
  }
  return total;
}
function generate(n: number): Puzzle {
  // grow random black blobs of size 1-6, ~38% coverage
  let solution = new Set<number>();
  for (let attempt = 0; attempt < 60; attempt++) {
    solution = new Set();
    const target = Math.floor(n * n * 0.38);
    let guard = 0;
    while (solution.size < target && guard++ < 300) {
      const seed = Math.floor(Math.random() * n * n);
      if (solution.has(seed)) continue;
      const size = 1 + Math.floor(Math.random() * 6);
      const blob = [seed]; const inBlob = new Set([seed]);
      while (blob.length < size) {
        const from = blob[Math.floor(Math.random() * blob.length)];
        const r = Math.floor(from / n), c = from % n;
        const opts = DIRS.map(([dr, dc]) => [r + dr, c + dc] as const)
          .filter(([nr, nc]) => nr >= 0 && nr < n && nc >= 0 && nc < n)
          .map(([nr, nc]) => nr * n + nc)
          .filter((j) => !inBlob.has(j) && !solution.has(j));
        if (!opts.length) break;
        const j = opts[Math.floor(Math.random() * opts.length)];
        blob.push(j); inBlob.add(j);
      }
      // keep blobs separated by at least a corner where possible: skip if touching existing
      const touches = blob.some((i) => {
        const r = Math.floor(i / n), c = i % n;
        return DIRS.some(([dr, dc]) => {
          const nr = r + dr, nc = c + dc;
          return nr >= 0 && nr < n && nc >= 0 && nc < n && solution.has(nr * n + nc);
        });
      });
      if (touches && Math.random() < 0.8) continue;
      blob.forEach((i) => solution.add(i));
    }
    if (solution.size >= target * 0.8) break;
  }
  const clues = new Map<number, number>();
  const whites = [...Array(n * n).keys()].filter((i) => !solution.has(i)).sort(() => Math.random() - 0.5);
  for (const i of whites) {
    const total = clueTotal(n, solution, i);
    // keep most informative clues; zeros are gold, keep some
    if (total === 0 ? Math.random() < 0.45 : Math.random() < 0.72) clues.set(i, total);
  }
  if (clues.size < n) for (const i of whites) { if (clues.size >= n + 4) break; clues.set(i, clueTotal(n, solution, i)); }
  return { n, clues, solution };
}

export default function Kurotto() {
  const [diff, setDiff] = useState(1); // 6 / 8 / 10
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(8));
  const [shaded, setShaded] = useState<Set<number>>(new Set());
  const [dots, setDots] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('Shade black groups — each circled number totals the WHOLE groups touching it.');
  const { best, submit } = useHighScore('kurotto');
  const solvedRef = useRef(false);
  const n = puzzle.n;

  const totals = useMemo(() => {
    const m = new Map<number, number>();
    for (const cell of puzzle.clues.keys()) m.set(cell, clueTotal(n, shaded, cell));
    return m;
  }, [puzzle, shaded, n]);
  const satisfied = [...puzzle.clues.entries()].filter(([cell, v]) => totals.get(cell) === v).length;
  const solved = shaded.size > 0 && satisfied === puzzle.clues.size;
  const correct = [...shaded].filter((i) => puzzle.solution.has(i)).length;

  const finishIfSolved = (next: Set<number>, hintCount: number) => {
    const ok = [...puzzle.clues.entries()].every(([cell, v]) => clueTotal(n, next, cell) === v) && next.size > 0;
    if (ok && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, 900 + n * 60 - hintCount * 45);
      submit(score); sfx.win();
      setMsg(`🎉 Perfect Kurotto! Every circle totals its touching groups. Score ${score}.`);
      return true;
    }
    return false;
  };
  const newGame = (d = diff) => {
    const size = [6, 8, 10][d];
    setPuzzle(generate(size)); setShaded(new Set()); setDots(new Set());
    setHints(0); solvedRef.current = false; setPaused(false);
    setMsg(`New ${size}×${size} puzzle — a 0 means no black cell may touch that circle.`);
  };
  const tap = (i: number) => {
    if (paused || solved || puzzle.clues.has(i)) return;
    if (shaded.has(i)) {
      const next = new Set(shaded); next.delete(i); setShaded(next);
      setDots(new Set(dots).add(i)); sfx.click();
    } else if (dots.has(i)) {
      const nd = new Set(dots); nd.delete(i); setDots(nd); sfx.click();
    } else {
      const next = new Set(shaded); next.add(i); setShaded(next); sfx.click();
      finishIfSolved(next, hints);
    }
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = [...shaded].filter((i) => !puzzle.solution.has(i));
    const missing = [...puzzle.solution].filter((i) => !shaded.has(i) && !puzzle.clues.has(i));
    const next = new Set(shaded);
    if (wrong.length) { next.delete(wrong[0]); setMsg('💡 Removed a wrongly shaded cell.'); }
    else if (missing.length) {
      next.add(missing[0]);
      const nd = new Set(dots); nd.delete(missing[0]); setDots(nd);
      setMsg('💡 Shaded one correct cell.');
    } else return;
    setShaded(next); setHints((h) => h + 1); sfx.score();
    finishIfSolved(next, hints + 1);
  };
  const check = () => {
    if (solved) return;
    const over = [...puzzle.clues.entries()].filter(([cell, v]) => (totals.get(cell) ?? 0) > v).length;
    setMsg(over
      ? `❌ ${over} circle${over > 1 ? 's are' : ' is'} OVER its number — a touching group is too big.`
      : `🔍 ${satisfied}/${puzzle.clues.size} circles satisfied. Keep shading!`);
    sfx.click();
  };
  useKeys((e) => { if (e.key.toLowerCase() === 'h') hint(); }, [shaded, puzzle, paused, hints]); // eslint-disable-line
  return (
    <div data-testid="kurotto-board" data-solved={solved ? 1 : 0} data-shaded={shaded.size} data-correct={correct} data-clues={puzzle.clues.size} data-satisfied={satisfied}>
      <Hud items={[['Shaded', shaded.size], ['Circles', `${satisfied}/${puzzle.clues.size}`], ['Hints', hints], ['Best', best]]}>
        <div className="flex gap-1" role="group" aria-label="Difficulty">
          {['Easy 6', 'Medium 8', 'Hard 10'].map((label, d) => (
            <button key={label} type="button" className={diff === d ? 'btn-primary' : 'btn-secondary'} onClick={() => { setDiff(d); newGame(d); }}>{label}</button>
          ))}
        </div>
        {paused
          ? <button type="button" className="btn-primary" onClick={() => setPaused(false)}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused(true)}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={check}>✓ Check</button>
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-neutral-100 px-4 py-2 text-sm font-medium dark:bg-neutral-800" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="relative mx-auto w-full max-w-[520px]">
        <div className="grid overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
          style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Kurotto grid">
          {[...Array(n * n).keys()].map((i) => {
            const r = Math.floor(i / n), c = i % n;
            const clue = puzzle.clues.get(i);
            const isShaded = shaded.has(i);
            const total = clue !== undefined ? totals.get(i) ?? 0 : 0;
            return (
              <button key={i} type="button" onClick={() => tap(i)}
                aria-label={`Row ${r + 1} column ${c + 1}${clue !== undefined ? ` circle ${clue}` : isShaded ? ' shaded' : dots.has(i) ? ' marked white' : ' empty'}`}
                className={`relative aspect-square border border-neutral-300 dark:border-neutral-700 transition hover:brightness-95 ${isShaded ? 'bg-neutral-900 dark:bg-neutral-100' : 'bg-white dark:bg-neutral-900'}`}>
                {clue !== undefined && (
                  <span className={`absolute inset-[12%] grid place-items-center rounded-full border-[3px] text-[clamp(12px,3.6vw,20px)] font-black ${
                    total === clue && shaded.size > 0 ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                    : total > clue ? 'border-red-500 text-red-600'
                    : 'border-neutral-700 text-neutral-800 dark:border-neutral-300 dark:text-neutral-100'}`}>
                    {clue}
                  </span>
                )}
                {dots.has(i) && !isShaded && <span className="absolute inset-0 grid place-items-center text-lg opacity-40">·</span>}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/50 text-xl font-black text-white">Paused</div>}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Tap = shade · tap again = white dot · again = clear. A group touching a circle on two sides still counts ONCE, by its whole size. H = hint.</p>
    </div>
  );
}
