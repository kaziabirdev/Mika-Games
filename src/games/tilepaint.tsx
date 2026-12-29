import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Tilepaint (Nikoli): paint some cells black so that every region contains
// exactly the number of black cells shown by its clue, all black cells are
// orthogonally connected, and no 2x2 area is fully black.
// Generated from a real solution, so always solvable; win is rule-based.
const REGION_COLORS = ['bg-rose-100 dark:bg-rose-950/60', 'bg-sky-100 dark:bg-sky-950/60', 'bg-emerald-100 dark:bg-emerald-950/60',
  'bg-amber-100 dark:bg-amber-950/60', 'bg-violet-100 dark:bg-violet-950/60', 'bg-pink-100 dark:bg-pink-950/60',
  'bg-teal-100 dark:bg-teal-950/60', 'bg-orange-100 dark:bg-orange-950/60', 'bg-lime-100 dark:bg-lime-950/60',
  'bg-indigo-100 dark:bg-indigo-950/60', 'bg-fuchsia-100 dark:bg-fuchsia-950/60', 'bg-cyan-100 dark:bg-cyan-950/60'];
interface Puzzle { n: number; region: number[]; clueCell: number[]; clueVal: number[]; solution: boolean[] }
function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 200; attempt++) {
    // random connected black set, no 2x2, ~40% cells
    const total = n * n;
    const black = new Array(total).fill(false);
    let cur = Math.floor(Math.random() * total);
    black[cur] = true;
    const target = Math.round(total * 0.4);
    let count = 1, guard = 0;
    const neigh = (i: number) => {
      const r = Math.floor(i / n), c = i % n, out: number[] = [];
      if (r > 0) out.push(i - n); if (r < n - 1) out.push(i + n);
      if (c > 0) out.push(i - 1); if (c < n - 1) out.push(i + 1);
      return out;
    };
    const makes2x2 = (i: number) => {
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of [[0, 0], [0, -1], [-1, 0], [-1, -1]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= n - 1 || cc >= n - 1) continue;
        const cells = [rr * n + cc, rr * n + cc + 1, (rr + 1) * n + cc, (rr + 1) * n + cc + 1];
        if (cells.every((x) => x === i || black[x])) return true;
      }
      return false;
    };
    while (count < target && guard++ < 4000) {
      const frontier = [...new Set(black.flatMap((b, i) => (b ? neigh(i).filter((j) => !black[j]) : [])))];
      if (!frontier.length) break;
      const pick = frontier[Math.floor(Math.random() * frontier.length)];
      if (makes2x2(pick)) continue;
      black[pick] = true; count++;
    }
    if (count < target - 2) continue;
    // regions: grow from seeds
    const nRegions = n + 2;
    const region = new Array(total).fill(-1);
    const seeds = [...Array(total).keys()].sort(() => Math.random() - 0.5).slice(0, nRegions);
    seeds.forEach((cell, i) => { region[cell] = i; });
    let remaining = total - nRegions;
    guard = 0;
    while (remaining > 0 && guard++ < 20000) {
      const i = Math.floor(Math.random() * total);
      if (region[i] !== -1) continue;
      const ns = neigh(i).filter((j) => region[j] !== -1);
      if (!ns.length) continue;
      region[i] = region[ns[Math.floor(Math.random() * ns.length)]];
      remaining--;
    }
    if (remaining > 0) continue;
    const clueCell: number[] = [], clueVal: number[] = [];
    let ok = true;
    for (let rg = 0; rg < nRegions; rg++) {
      const cells = region.map((v, i) => (v === rg ? i : -1)).filter((i) => i >= 0);
      if (cells.length < 2) { ok = false; break; }
      clueCell.push(cells[0]);
      clueVal.push(cells.filter((i) => black[i]).length);
    }
    if (!ok) continue;
    return { n, region, clueCell, clueVal, solution: black };
  }
  // fallback 6x6 stripe (should never happen)
  const n2 = 6, region = Array.from({ length: 36 }, (_, i) => Math.floor(i / 6));
  const solution = Array.from({ length: 36 }, (_, i) => i % 6 < 2);
  return { n: n2, region, clueCell: [0, 6, 12, 18, 24, 30], clueVal: [2, 2, 2, 2, 2, 2], solution };
}
function validate(p: Puzzle, painted: boolean[]): { solved: boolean; regionOk: number; regions: number } {
  const { n, region, clueVal } = p;
  const regions = clueVal.length;
  let regionOk = 0;
  for (let rg = 0; rg < regions; rg++) {
    const cnt = region.filter((v, i) => v === rg && painted[i]).length;
    if (cnt === clueVal[rg]) regionOk++;
  }
  // no 2x2
  let no2x2 = true;
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
    const cells = [r * n + c, r * n + c + 1, (r + 1) * n + c, (r + 1) * n + c + 1];
    if (cells.every((i) => painted[i])) no2x2 = false;
  }
  // connectivity
  const blacks = painted.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);
  let connected = blacks.length > 0;
  if (connected) {
    const seen = new Set([blacks[0]]); const stack = [blacks[0]];
    while (stack.length) {
      const i = stack.pop()!; const r = Math.floor(i / n), c = i % n;
      for (const j of [r > 0 ? i - n : -1, r < n - 1 ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1])
        if (j >= 0 && painted[j] && !seen.has(j)) { seen.add(j); stack.push(j); }
    }
    connected = seen.size === blacks.length;
  }
  return { solved: regionOk === regions && no2x2 && connected, regionOk, regions };
}

export default function Tilepaint() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [painted, setPainted] = useState<boolean[]>(() => new Array(36).fill(false));
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('🎨 Paint cells black: each region must contain exactly its clue number of black cells, all black cells connected, no 2×2 fully black!');
  const wonRef = useRef(false);
  const { best, submit } = useHighScore('tilepaint');
  const state = useMemo(() => validate(puzzle, painted), [puzzle, painted]);
  const paintedCount = painted.filter(Boolean).length;

  const newGame = (n: number) => {
    setSize(n); const p = generate(n); setPuzzle(p);
    setPainted(new Array(n * n).fill(false)); setHints(0); wonRef.current = false; setPaused(false);
    setMsg(`🎨 New ${n}×${n} Tilepaint! Region clues show how many black cells each colour needs.`);
  };
  const toggle = (i: number) => {
    if (paused || state.solved) return;
    const next = [...painted]; next[i] = !next[i];
    setPainted(next); sfx.click();
    const st = validate(puzzle, next);
    if (st.solved && !wonRef.current) {
      wonRef.current = true;
      const score = Math.max(100, puzzle.n * puzzle.n * 20 - hints * 50);
      submit(score); sfx.win();
      setMsg(`🏆 Solved! Every region matches its clue, black cells connected, no 2×2. Score ${score}.`);
    } else {
      setMsg(`Regions correct: ${st.regionOk}/${st.regions}. Painted ${next.filter(Boolean).length} cells.`);
    }
  };
  const hint = () => {
    if (paused || state.solved) return;
    const wrong = puzzle.solution.map((sol, i) => (sol !== painted[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    const next = [...painted]; next[i] = puzzle.solution[i];
    setPainted(next); setHints((h) => h + 1); sfx.score();
    const st = validate(puzzle, next);
    if (st.solved && !wonRef.current) {
      wonRef.current = true;
      const score = Math.max(100, puzzle.n * puzzle.n * 20 - (hints + 1) * 50);
      submit(score); sfx.win();
      setMsg(`🏆 Solved with hints! Score ${score}.`);
    } else setMsg(`💡 Hint: one cell fixed. Regions correct: ${st.regionOk}/${st.regions}.`);
  };
  useKeys((e) => { if (e.key.toLowerCase() === 'h') hint(); }, [puzzle, painted, paused, hints]); // eslint-disable-line
  const clueAt = new Map(puzzle.clueCell.map((cell, i) => [cell, puzzle.clueVal[i]]));

  return (
    <div data-testid="tilepaint-board" data-solved={state.solved ? 1 : 0} data-painted={paintedCount}
      data-regions-ok={state.regionOk} data-regions={state.regions} data-size={size} data-hints={hints}>
      <Hud items={[['Size', `${size}×${size}`], ['Regions', `${state.regionOk}/${state.regions}`], ['Painted', paintedCount], ['Hints', hints], ['Best', best]]}>
        {paused
          ? <button type="button" className="btn-primary" onClick={() => setPaused(false)}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused(true)}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => newGame(size)}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-fuchsia-50 px-4 py-2 text-sm font-medium dark:bg-fuchsia-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mb-3 flex justify-center gap-2">
        {[6, 8, 10].map((n) => (
          <button key={n} type="button" aria-label={`Size ${n}`} onClick={() => newGame(n)}
            className={size === n ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}×{n}</button>
        ))}
      </div>
      <div className="mx-auto grid w-full max-w-[520px] gap-1" style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))` }} role="grid" aria-label="Tilepaint grid">
        {painted.map((b, i) => {
          const r = Math.floor(i / size), c = i % size;
          const clue = clueAt.get(i);
          return (
            <button key={i} type="button" disabled={paused}
              aria-label={`Row ${r + 1} column ${c + 1}${b ? ' painted' : ''}${clue !== undefined ? ` clue ${clue}` : ''}`}
              onClick={() => toggle(i)}
              className={`relative aspect-square rounded-md text-base font-black shadow-sm transition ${b ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : REGION_COLORS[puzzle.region[i] % REGION_COLORS.length]}`}>
              {clue !== undefined && <span className={`absolute left-1 top-0.5 text-xs ${b ? 'text-amber-300 dark:text-amber-600' : 'opacity-70'}`}>{clue}</span>}
              {b ? '⬛' : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Click to paint · each region needs exactly its clue count of black cells · all black connected · no 2×2 black · H hint</p>
    </div>
  );
}
