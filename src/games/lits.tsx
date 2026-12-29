import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// LITS (Nikoli): shade exactly one tetromino (4 connected cells) in
// every region. All shaded cells form one connected group, no 2x2
// block is fully shaded, and identical tetromino shapes may not touch
// orthogonally across regions. Puzzles are solver-generated.
const N = 8;
const TETS = [[[0,0],[0,1],[0,2],[0,3]],[[0,0],[1,0],[2,0],[3,0]],[[0,0],[0,1],[1,0],[1,1]],[[0,0],[0,1],[0,2],[1,1]],[[0,0],[1,0],[1,1],[1,2]],[[0,1],[1,0],[1,1],[1,2]],[[0,0],[0,1],[1,1],[1,2]],[[0,1],[0,2],[1,0],[1,1]],[[0,0],[1,0],[1,1],[2,1]],[[0,1],[1,0],[1,1],[2,0]],[[0,0],[0,1],[0,2],[1,0]],[[0,0],[0,1],[0,2],[1,2]],[[0,0],[1,0],[2,0],[2,1]],[[0,1],[1,1],[2,0],[2,1]],[[0,0],[1,0],[1,1],[1,2]],[[0,2],[1,0],[1,1],[1,2]],[[0,0],[0,1],[1,0],[2,0]],[[0,0],[0,1],[1,1],[2,1]],[[0,1],[1,1],[2,1],[2,0]]] as const;
const REGION_COLORS = ['bg-rose-100 dark:bg-rose-900/50', 'bg-sky-100 dark:bg-sky-900/50', 'bg-emerald-100 dark:bg-emerald-900/50', 'bg-amber-100 dark:bg-amber-900/50', 'bg-violet-100 dark:bg-violet-900/50', 'bg-cyan-100 dark:bg-cyan-900/50', 'bg-orange-100 dark:bg-orange-900/50', 'bg-lime-100 dark:bg-lime-900/50', 'bg-pink-100 dark:bg-pink-900/50'];
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
function partition(R: number): number[] {
  const reg = Array(N * N).fill(-1);
  const cells = [...Array(N * N).keys()].sort(() => Math.random() - 0.5);
  for (let i = 0; i < R; i++) reg[cells[i]] = i;
  let left = N * N - R;
  while (left > 0) {
    let progressed = false;
    for (const i of [...Array(N * N).keys()].sort(() => Math.random() - 0.5)) {
      if (reg[i] >= 0) continue;
      const r = Math.floor(i / N), c = i % N; const ns: number[] = [];
      for (const [dr, dc] of DIRS) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < N && nc >= 0 && nc < N && reg[nr * N + nc] >= 0) ns.push(reg[nr * N + nc]); }
      if (ns.length) { reg[i] = ns[Math.floor(Math.random() * ns.length)]; left--; progressed = true; }
    }
    if (!progressed) break;
  }
  return reg;
}
const shapeKey = (cells: number[]) => {
  const rs = cells.map((i) => Math.floor(i / N)), cs = cells.map((i) => i % N);
  const mr = Math.min(...rs), mc = Math.min(...cs);
  return cells.map((i) => `${Math.floor(i / N) - mr},${i % N - mc}`).sort().join(';');
};
function placements(reg: number[], rid: number): number[][] {
  const out: number[][] = []; const seen = new Set<string>();
  for (const t of TETS) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (t.some(([dr, dc]) => r + dr >= N || c + dc >= N)) continue;
    const cells = t.map(([dr, dc]) => (r + dr) * N + (c + dc));
    if (!cells.every((i) => reg[i] === rid)) continue;
    const key = [...cells].sort((a, b) => a - b).join(',');
    if (seen.has(key)) continue; seen.add(key); out.push(cells);
  }
  return out.sort(() => Math.random() - 0.5);
}
interface Puzzle { reg: number[]; solution: Set<number>; regions: number }
function solve(reg: number[], R: number): Set<number> | null {
  const pls = [...Array(R).keys()].map((rid) => placements(reg, rid));
  if (pls.some((p) => !p.length)) return null;
  const order = [...Array(R).keys()].sort((a, b) => pls[a].length - pls[b].length);
  const chosen: (number[] | null)[] = Array(R).fill(null);
  const shaded = new Set<number>();
  const okPartial = (cells: number[]) => {
    const all = new Set([...shaded, ...cells]);
    for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
      const q = [r * N + c, r * N + c + 1, (r + 1) * N + c, (r + 1) * N + c + 1];
      if (q.every((i) => all.has(i))) return false;
    }
    const sk = shapeKey(cells);
    for (let o = 0; o < R; o++) {
      if (!chosen[o] || shapeKey(chosen[o]!) !== sk) continue;
      for (const i of cells) {
        const r = Math.floor(i / N), c = i % N;
        for (const [dr, dc] of DIRS) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < N && nc >= 0 && nc < N && chosen[o]!.includes(nr * N + nc)) return false; }
      }
    }
    return true;
  };
  const bt = (k: number): boolean => {
    if (k === R) {
      const start = [...shaded][0]; const seen = new Set([start]); const stack = [start];
      while (stack.length) {
        const i = stack.pop()!; const r = Math.floor(i / N), c = i % N;
        for (const [dr, dc] of DIRS) { const nr = r + dr, nc = c + dc; if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue; const j = nr * N + nc; if (shaded.has(j) && !seen.has(j)) { seen.add(j); stack.push(j); } }
      }
      return seen.size === shaded.size;
    }
    const rid = order[k];
    for (const cells of pls[rid]) {
      if (!okPartial(cells)) continue;
      chosen[rid] = cells; cells.forEach((i) => shaded.add(i));
      if (bt(k + 1)) return true;
      chosen[rid] = null; cells.forEach((i) => shaded.delete(i));
    }
    return false;
  };
  return bt(0) ? new Set(shaded) : null;
}
function generate(R: number): Puzzle {
  for (let a = 0; a < 300; a++) {
    const reg = partition(R);
    const sol = solve(reg, R);
    if (sol) return { reg, solution: sol, regions: R };
  }
  return generate(8);
}
function validate(reg: number[], R: number, shaded: Set<number>): { ok: boolean; why: string } {
  for (let rid = 0; rid < R; rid++) {
    const cells = [...shaded].filter((i) => reg[i] === rid);
    if (cells.length !== 4) return { ok: false, why: `Every region needs exactly 4 shaded cells.` };
    // tetromino connectivity
    const seen = new Set([cells[0]]); const stack = [cells[0]];
    while (stack.length) { const i = stack.pop()!; const r = Math.floor(i / N), c = i % N; for (const [dr, dc] of DIRS) { const nr = r + dr, nc = c + dc; if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue; const j = nr * N + nc; if (cells.includes(j) && !seen.has(j)) { seen.add(j); stack.push(j); } } }
    if (seen.size !== 4) return { ok: false, why: 'Each region\'s 4 cells must connect as one tetromino.' };
  }
  for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
    const q = [r * N + c, r * N + c + 1, (r + 1) * N + c, (r + 1) * N + c + 1];
    if (q.every((i) => shaded.has(i))) return { ok: false, why: 'No 2×2 block may be fully shaded.' };
  }
  // same shape adjacency
  const byRegion = [...Array(R).keys()].map((rid) => [...shaded].filter((i) => reg[i] === rid));
  for (let a = 0; a < R; a++) for (let b = a + 1; b < R; b++) {
    if (shapeKey(byRegion[a]) !== shapeKey(byRegion[b])) continue;
    for (const i of byRegion[a]) { const r = Math.floor(i / N), c = i % N; for (const [dr, dc] of DIRS) { const nr = r + dr, nc = c + dc; if (nr >= 0 && nr < N && nc >= 0 && nc < N && byRegion[b].includes(nr * N + nc)) return { ok: false, why: 'Identical tetromino shapes may not touch across regions.' }; } }
  }
  const start = [...shaded][0]; const seen = new Set([start]); const stack = [start];
  while (stack.length) { const i = stack.pop()!; const r = Math.floor(i / N), c = i % N; for (const [dr, dc] of DIRS) { const nr = r + dr, nc = c + dc; if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue; const j = nr * N + nc; if (shaded.has(j) && !seen.has(j)) { seen.add(j); stack.push(j); } } }
  if (seen.size !== shaded.size) return { ok: false, why: 'All shaded cells must form ONE connected group.' };
  return { ok: true, why: 'Perfect LITS!' };
}

export default function Lits() {
  const [diff, setDiff] = useState(1); // regions 7/8/9
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(8));
  const [shaded, setShaded] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('Shade one tetromino (4 connected cells) in every coloured region.');
  const { best, submit } = useHighScore('lits');
  const solvedRef = useRef(false);
  const check = useMemo(() => shaded.size === puzzle.regions * 4 ? validate(puzzle.reg, puzzle.regions, shaded) : null, [shaded, puzzle]);
  const solved = !!check?.ok;
  const correct = [...shaded].filter((i) => puzzle.solution.has(i)).length;

  const newGame = (d = diff) => {
    const R = [7, 8, 9][d];
    setPuzzle(generate(R)); setShaded(new Set()); setHints(0); solvedRef.current = false;
    setMsg(`New puzzle — ${R} regions, shade ${R * 4} cells total.`);
  };
  const toggle = (i: number) => {
    if (paused || solved) return;
    const next = new Set(shaded);
    if (next.has(i)) next.delete(i); else next.add(i);
    setShaded(next); sfx.click();
    if (next.size === puzzle.regions * 4) {
      const v = validate(puzzle.reg, puzzle.regions, next);
      if (v.ok && !solvedRef.current) {
        solvedRef.current = true;
        const score = Math.max(100, 1000 - hints * 60);
        submit(score); sfx.win();
        setMsg(`🎉 ${v.why} Score ${score}.`);
      } else setMsg(`❌ ${v.why}`);
    }
  };
  const hint = () => {
    if (paused || solved) return;
    const missing = [...puzzle.solution].filter((i) => !shaded.has(i));
    const wrong = [...shaded].filter((i) => !puzzle.solution.has(i));
    const next = new Set(shaded);
    if (wrong.length) next.delete(wrong[0]);
    else if (missing.length) next.add(missing[0]);
    setShaded(next); setHints((h) => h + 1); sfx.score();
    setMsg(wrong.length ? '💡 Removed a wrongly shaded cell.' : '💡 Shaded one correct cell.');
    if (next.size === puzzle.regions * 4 && validate(puzzle.reg, puzzle.regions, next).ok && !solvedRef.current) {
      solvedRef.current = true; submit(Math.max(100, 1000 - (hints + 1) * 60)); sfx.win(); setMsg('🎉 Perfect LITS!');
    }
  };
  useKeys((e) => { if (e.key.toLowerCase() === 'h') hint(); }, [shaded, puzzle, paused, hints]); // eslint-disable-line
  const counts = [...Array(puzzle.regions).keys()].map((rid) => [...shaded].filter((i) => puzzle.reg[i] === rid).length);
  return (
    <div data-testid="lits-board" data-solved={solved ? 1 : 0} data-shaded={shaded.size} data-correct={correct} data-regions={puzzle.regions}>
      <Hud items={[['Shaded', `${shaded.size}/${puzzle.regions * 4}`], ['Regions done', `${counts.filter((c) => c === 4).length}/${puzzle.regions}`], ['Hints', hints], ['Best', best]]}>
        <div className="flex gap-1" role="group" aria-label="Difficulty">
          {['Easy 7', 'Medium 8', 'Hard 9'].map((label, d) => (
            <button key={label} type="button" className={diff === d ? 'btn-primary' : 'btn-secondary'} onClick={() => { setDiff(d); newGame(d); }}>{label}</button>
          ))}
        </div>
        {paused
          ? <button type="button" className="btn-primary" onClick={() => setPaused(false)}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused(true)}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="relative mx-auto w-full max-w-[520px]">
        <div className="grid grid-cols-8 overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200" role="grid" aria-label="LITS grid">
          {puzzle.reg.map((rid, i) => {
            const r = Math.floor(i / N), c = i % N;
            const border = [
              r === 0 || puzzle.reg[i - N] !== rid ? 'border-t-[3px] border-t-neutral-800 dark:border-t-neutral-200' : 'border-t border-t-neutral-300/60',
              c === 0 || puzzle.reg[i - 1] !== rid ? 'border-l-[3px] border-l-neutral-800 dark:border-l-neutral-200' : 'border-l border-l-neutral-300/60',
            ].join(' ');
            return (
              <button key={i} type="button" onClick={() => toggle(i)}
                aria-label={`Row ${r + 1} column ${c + 1} region ${rid + 1}${shaded.has(i) ? ' shaded' : ''}`}
                className={`aspect-square ${border} ${shaded.has(i) ? 'bg-neutral-800 dark:bg-neutral-100' : REGION_COLORS[rid % REGION_COLORS.length]} transition hover:brightness-95`} />
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-xl bg-black/50 text-xl font-black text-white">Paused</div>}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-xs font-bold">
        {counts.map((c, rid) => (
          <span key={rid} className={`rounded-full px-2.5 py-1 ${c === 4 ? 'bg-emerald-500 text-white' : c > 4 ? 'bg-red-500 text-white' : 'bg-neutral-200 dark:bg-neutral-800'}`}>R{rid + 1}: {c}/4</span>
        ))}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">One tetromino per region · all shaded connected · no shaded 2×2 · identical shapes never touch across regions. H = hint.</p>
    </div>
  );
}
