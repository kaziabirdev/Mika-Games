import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Queens (LinkedIn-style): place one queen in every row, column and colour
// region. Queens may not touch, not even diagonally. Regions are grown
// around a real solution, so every puzzle is solvable.
interface Puzzle { n: number; region: number[]; solution: number[] }
const COLORS = ['#fda4af', '#fdba74', '#fde68a', '#bef264', '#6ee7b7', '#67e8f9', '#93c5fd', '#c4b5fd', '#f0abfc', '#fca5a5'];
function generate(n: number): Puzzle {
  // random permutation with no diagonally-touching queens
  let solution: number[] = [];
  for (let attempt = 0; attempt < 4000; attempt++) {
    const cols = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5);
    if (cols.every((c, r) => r === 0 || Math.abs(c - cols[r - 1]) > 1)) { solution = cols; break; }
  }
  if (!solution.length) solution = Array.from({ length: n }, (_, i) => (i * 2) % n);
  // grow regions from each queen cell
  const region = Array(n * n).fill(-1);
  solution.forEach((c, r) => { region[r * n + c] = r; });
  let remaining = n * n - n;
  while (remaining > 0) {
    const frontier: [number, number][] = [];
    for (let i = 0; i < n * n; i++) {
      if (region[i] !== -1) continue;
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < n && cc >= 0 && cc < n && region[rr * n + cc] !== -1) frontier.push([i, region[rr * n + cc]]);
      }
    }
    const [cell, reg] = frontier[Math.floor(Math.random() * frontier.length)];
    region[cell] = reg; remaining--;
  }
  return { n, region, solution };
}

export default function Queens() {
  const [size, setSize] = useState(7);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(7));
  const [marks, setMarks] = useState<number[]>(Array(49).fill(0)); // 0 empty 1 X 2 queen
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('Tap once for ✕, again for 👑. One queen per row, column and colour — queens never touch!');
  const started = useRef(Date.now());
  const { best, submit } = useHighScore('queens');
  const n = puzzle.n;
  const queens = marks.map((m, i) => (m === 2 ? i : -1)).filter((i) => i >= 0);
  const conflicts = useMemo(() => {
    const bad = new Set<number>();
    for (let a = 0; a < queens.length; a++) for (let b = a + 1; b < queens.length; b++) {
      const i = queens[a], j = queens[b];
      const ri = Math.floor(i / n), ci = i % n, rj = Math.floor(j / n), cj = j % n;
      if (ri === rj || ci === cj || puzzle.region[i] === puzzle.region[j] || (Math.abs(ri - rj) <= 1 && Math.abs(ci - cj) <= 1)) { bad.add(i); bad.add(j); }
    }
    return bad;
  }, [marks, n, puzzle]); // eslint-disable-line react-hooks/exhaustive-deps
  const won = queens.length === n && conflicts.size === 0;
  const score = Math.max(100, n * 150 - hints * 60);

  const newGame = (sz: number) => {
    setSize(sz); setPuzzle(generate(sz)); setMarks(Array(sz * sz).fill(0));
    setHints(0); setPaused(false); started.current = Date.now();
    setMsg(`${sz}×${sz} — place ${sz} queens, one per row, column and colour region.`);
  };
  const tap = (i: number) => {
    if (paused || won) return;
    const next = [...marks];
    next[i] = (next[i] + 1) % 3;
    setMarks(next); sfx.click();
    const q = next.filter((m) => m === 2).length;
    if (q === n) {
      const idx = next.map((m, k) => (m === 2 ? k : -1)).filter((k) => k >= 0);
      const ok = idx.every((a, x) => idx.every((b, y) => x >= y ||
        (Math.floor(a / n) !== Math.floor(b / n) && a % n !== b % n && puzzle.region[a] !== puzzle.region[b] &&
          !(Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1))));
      if (ok) { submit(score); sfx.win(); }
      else setMsg('All queens placed but some conflict — red queens are breaking a rule.');
    }
  };
  const hint = () => {
    if (won) return;
    const row = puzzle.solution.findIndex((c, r) => marks[r * n + c] !== 2);
    if (row < 0) return;
    const next = [...marks];
    // clear queens in that row/column/region, then place the true queen
    const target = row * n + puzzle.solution[row];
    for (let i = 0; i < n * n; i++) {
      if (next[i] === 2 && (Math.floor(i / n) === row || i % n === puzzle.solution[row] || puzzle.region[i] === puzzle.region[target])) next[i] = 0;
    }
    next[target] = 2;
    setMarks(next); setHints((h) => h + 1); sfx.click();
    setMsg('Hint queen placed (−60).');
    if (next.filter((m) => m === 2).length === n) { submit(Math.max(100, score - 60)); sfx.win(); }
  };
  const autoX = () => {
    if (paused || won) return;
    const next = [...marks];
    for (const q of queens) {
      const r = Math.floor(q / n), c = q % n;
      for (let i = 0; i < n * n; i++) {
        if (next[i] !== 0) continue;
        const ri = Math.floor(i / n), ci = i % n;
        if (ri === r || ci === c || puzzle.region[i] === puzzle.region[q] || (Math.abs(ri - r) <= 1 && Math.abs(ci - c) <= 1)) next[i] = 1;
      }
    }
    setMarks(next); sfx.click(); setMsg('Auto-✕ marked every cell your queens rule out.');
  };
  return (
    <div data-testid="queens-board" data-queens={queens.length} data-won={won ? 1 : 0} data-size={n} data-conflicts={conflicts.size}>
      <Hud items={[['Board', `${n}×${n}`], ['Queens', `${queens.length}/${n}`], ['Conflicts', conflicts.size], ['Hints', hints], ['Best', best]]}>
        {[6, 7, 8].map((sz) => <button key={sz} type="button" className={size === sz ? 'btn-primary' : 'btn-secondary'} onClick={() => newGame(sz)}>{sz}×{sz}</button>)}
        <button type="button" className="btn-secondary" onClick={autoX}>Auto-✕</button>
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-fuchsia-50 px-4 py-2 text-sm font-medium dark:bg-fuchsia-950/40" aria-live="polite">
        {paused ? 'Paused.' : won ? `🎉 All ${n} queens placed in ${Math.round((Date.now() - started.current) / 1000)}s! Score ${score}.` : msg}
      </p>
      <div className="mx-auto grid w-full max-w-[480px] gap-0.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
        {marks.map((m, i) => (
          <button key={i} type="button" data-cell={i} aria-label={`Cell ${Math.floor(i / n) + 1},${(i % n) + 1}${m === 2 ? ' queen' : m === 1 ? ' crossed' : ''}`} onClick={() => tap(i)}
            className={`grid aspect-square place-items-center rounded-md text-2xl shadow-sm transition ${conflicts.has(i) ? 'ring-4 ring-inset ring-red-500' : ''}`}
            style={{ background: COLORS[puzzle.region[i] % COLORS.length] }}>
            {m === 2 ? '👑' : m === 1 ? <span className="text-lg font-black text-neutral-700/70">✕</span> : ''}
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">One 👑 per row, column and colour. Queens may not touch — not even diagonally.</p>
    </div>
  );
}
