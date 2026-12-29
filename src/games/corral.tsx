import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Corral (Nikoli's Bag / Cave): draw one loop enclosing every number.
// A number counts the cells visible from it horizontally and vertically
// inside the loop, including itself — the loop wall blocks the view.
// Here you shade cells inside (pale) or outside (dark); you win when
// every cell is decided, the inside is one connected region, the outside
// is one connected region, no 2x2 checkerboard pinches the loop, and
// every clue sees exactly its number. Any layout satisfying the rules
// wins. Puzzles are generated from a real loop, so a solution exists.
interface Puzzle { n: number; inside: Set<number>; clues: Map<number, number> }
function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 300; attempt++) {
    const inside = new Set([Math.floor(n / 2) * n + Math.floor(n / 2)]);
    const target = Math.floor(n * n * 0.46);
    while (inside.size < target) {
      const frontier: number[] = [];
      for (const i of inside) {
        const r = Math.floor(i / n), c = i % n;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < n && cc >= 0 && cc < n && !inside.has(rr * n + cc)) frontier.push(rr * n + cc);
        }
      }
      if (!frontier.length) break;
      inside.add(frontier[Math.floor(Math.random() * frontier.length)]);
    }
    const outside = [...Array(n * n).keys()].filter((i) => !inside.has(i));
    const seen = new Set([outside[0]]);
    const q = [outside[0]];
    while (q.length) {
      const i = q.pop()!;
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < n && cc >= 0 && cc < n && !inside.has(rr * n + cc) && !seen.has(rr * n + cc)) { seen.add(rr * n + cc); q.push(rr * n + cc); }
      }
    }
    if (seen.size !== outside.length) continue;
    let bad = false;
    for (let r = 0; r < n - 1 && !bad; r++) for (let c = 0; c < n - 1; c++) {
      const a = inside.has(r * n + c), b = inside.has(r * n + c + 1), d = inside.has((r + 1) * n + c), e = inside.has((r + 1) * n + c + 1);
      if (a === e && b === d && a !== b) bad = true;
    }
    if (bad) continue;
    const clues = new Map<number, number>();
    for (const i of inside) {
      if (Math.random() < 0.38) clues.set(i, visibility(inside, n, i));
    }
    if (clues.size < Math.max(4, n - 2)) continue;
    return { n, inside, clues };
  }
  // fallback: solid block (always valid)
  const inside = new Set<number>();
  for (let r = 1; r < n - 1; r++) for (let c = 1; c < n - 1; c++) inside.add(r * n + c);
  const clues = new Map<number, number>();
  for (const i of inside) if (Math.random() < 0.4) clues.set(i, visibility(inside, n, i));
  return { n, inside, clues };
}
function visibility(inside: Set<number>, n: number, i: number): number {
  const r = Math.floor(i / n), c = i % n;
  let count = 1;
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr < n && cc >= 0 && cc < n && inside.has(rr * n + cc)) { count++; rr += dr; cc += dc; }
  }
  return count;
}
function connected(cells: Set<number>, n: number): boolean {
  if (!cells.size) return false;
  const start = [...cells][0];
  const seen = new Set([start]);
  const q = [start];
  while (q.length) {
    const i = q.pop()!;
    const r = Math.floor(i / n), c = i % n;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n && cells.has(rr * n + cc) && !seen.has(rr * n + cc)) { seen.add(rr * n + cc); q.push(rr * n + cc); }
    }
  }
  return seen.size === cells.size;
}
const SIZES = [6, 8, 10];

export default function Corral() {
  const [sizeIdx, setSizeIdx] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  // 0 unknown, 1 inside, 2 outside
  const [marks, setMarks] = useState<number[]>(() => Array(36).fill(0));
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [msg, setMsg] = useState('🐎 Corral — shade the inside of the loop so every number sees exactly that many cells.');
  const paintRef = useRef<number | null>(null);
  const { best, submit } = useHighScore('corral');
  const n = puzzle.n;
  const decided = marks.filter((m) => m !== 0).length;
  const solved = useMemo(() => {
    if (marks.some((m) => m === 0)) return false;
    const inside = new Set(marks.map((m, i) => m === 1 ? i : -1).filter((i) => i >= 0));
    const outside = new Set(marks.map((m, i) => m === 2 ? i : -1).filter((i) => i >= 0));
    if (!connected(inside, n) || !connected(outside, n)) return false;
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
      const a = inside.has(r * n + c), b = inside.has(r * n + c + 1), d = inside.has((r + 1) * n + c), e = inside.has((r + 1) * n + c + 1);
      if (a === e && b === d && a !== b) return false;
    }
    for (const [i, clue] of puzzle.clues) {
      if (!inside.has(i)) return false;
      if (visibility(inside, n, i) !== clue) return false;
    }
    return true;
  }, [marks, puzzle, n]);
  const score = Math.max(0, decided * 5 - hints * 30 + (solved ? 400 + n * 40 : 0));
  const submitted = useRef(false);
  useEffect(() => {
    if (solved && !submitted.current) {
      submitted.current = true;
      submit(score); sfx.win();
      setMsg(`🎉 Corral closed in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} with ${hints} hints! Every number sees exactly its count.`);
    }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  // clue status: red if already seeing too many inside cells
  const clueBad = useMemo(() => {
    const bad = new Set<number>();
    const insideNow = new Set(marks.map((m, i) => m === 1 ? i : -1).filter((i) => i >= 0));
    for (const [i, clue] of puzzle.clues) {
      if (marks[i] === 2) { bad.add(i); continue; }
      if (visibility(insideNow, n, i) > clue) bad.add(i);
    }
    return bad;
  }, [marks, puzzle, n]);
  const newGame = (idx: number) => {
    const p = generate(SIZES[idx]);
    setPuzzle(p);
    setMarks(Array(p.n * p.n).fill(0));
    setHints(0); setSeconds(0); setPaused(false);
    submitted.current = false;
    setMsg('🐎 One loop, every number inside, each seeing exactly its count.');
  };
  const setCell = (i: number, v: number) => {
    if (paused || solved) return;
    if (puzzle.clues.has(i) && v === 2) { setMsg('Numbers must stay inside the loop!'); return; }
    setMarks((ms) => ms.map((m, k) => k === i ? v : m));
  };
  const clickCell = (i: number) => {
    const next = (marks[i] + 1) % 3;
    paintRef.current = next;
    setCell(i, next);
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = marks.map((m, i) => {
      const truth = puzzle.inside.has(i) ? 1 : 2;
      return m !== truth ? i : -1;
    }).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    setCell(i, puzzle.inside.has(i) ? 1 : 2);
    setHints((h) => h + 1);
    setMsg(`💡 Hint: that cell is ${puzzle.inside.has(i) ? 'inside' : 'outside'} the loop.`);
    sfx.score();
  };
  useKeys((e) => {
    if (e.key === 'h' || e.key === 'H') hint();
  }, [marks, puzzle, paused, solved]); // eslint-disable-line
  return (
    <div data-testid="corral-board" data-solved={solved ? 1 : 0} data-decided={decided} data-hints={hints} data-score={score} data-size={n}>
      <Hud items={[['Score', score], ['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Decided', `${decided}/${n * n}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(sizeIdx)}><RotateCcw size={15} /> New</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {SIZES.map((sz, i) => (
          <button key={sz} type="button" onClick={() => { setSizeIdx(i); newGame(i); }} className={sizeIdx === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz}×{sz}</button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={hint}><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[480px] overflow-hidden rounded-xl border-4 border-amber-900 shadow-lg"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Corral board"
        onPointerLeave={() => { paintRef.current = null; }} onPointerUp={() => { paintRef.current = null; }}>
        {marks.map((m, i) => {
          const clue = puzzle.clues.get(i);
          return (
            <button key={i} type="button" data-cell={i}
              aria-label={`Cell ${Math.floor(i / n) + 1},${i % n + 1}${clue ? ` clue ${clue}` : ''} ${m === 1 ? 'inside' : m === 2 ? 'outside' : 'undecided'}`}
              onPointerDown={(e) => { e.preventDefault(); clickCell(i); }}
              onPointerEnter={(e) => { if (e.buttons && paintRef.current !== null) setCell(i, paintRef.current); }}
              className={`relative aspect-square border border-amber-900/25 text-[clamp(14px,4vw,22px)] font-black transition
                ${m === 1 ? 'bg-amber-100 text-amber-900' : m === 2 ? 'bg-stone-700 text-stone-200' : 'bg-white text-neutral-800 dark:bg-neutral-900 dark:text-neutral-100'}
                ${clue !== undefined && clueBad.has(i) ? '!text-red-600' : ''}`}>
              {paused ? '' : clue ?? (m === 2 ? '·' : '')}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-4 text-sm">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded bg-amber-100 ring-1 ring-amber-900/40" /> Inside loop</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded bg-stone-700" /> Outside</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-4 w-4 rounded bg-white ring-1 ring-neutral-400 dark:bg-neutral-900" /> Undecided</span>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Tap cycles undecided → inside → outside (drag to paint) · H = hint · a clue counts itself plus straight-line inside cells until the wall.</p>
    </div>
  );
}
