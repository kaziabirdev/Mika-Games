import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Aqre: shade cells black so every numbered region holds exactly
// that many black cells, all black cells connect orthogonally, and
// no row/column has 4+ consecutive cells of either colour.
// Solutions are verified templates under random rotation/reflection;
// regions and clues are generated around them, win is rule-checked.
const TEMPLATES: Record<number, string[]> = {
  6: ['001000', '011000', '010111', '111010', '001110', '000100'],
  8: ['00100100', '01110111', '01011100', '11001000', '10011100', '01110111', '01100011', '01000111'],
  10: ['0001001100', '0011101000', '1110111000', '0001100011', '0001000111', '0001101100', '1110111000', '0011101100', '0001000111', '0001000100'],
};
interface Puzzle { n: number; solution: boolean[]; regions: number[]; clues: Map<number, number>; clueCell: Map<number, number> }
function transform(n: number, sol: boolean[]): boolean[] {
  let g = sol;
  const rot = (a: boolean[]) => a.map((_, i) => a[(n - 1 - (i % n)) * n + Math.floor(i / n)]);
  const flip = (a: boolean[]) => a.map((_, i) => a[Math.floor(i / n) * n + (n - 1 - (i % n))]);
  const turns = Math.floor(Math.random() * 4);
  for (let i = 0; i < turns; i++) g = rot(g);
  if (Math.random() < 0.5) g = flip(g);
  return g;
}
function makeRegions(n: number): number[] {
  const regions = Array(n * n).fill(-1);
  let next = 0;
  const split = (r0: number, c0: number, h: number, w: number) => {
    const area = h * w;
    if (area <= 4 || (area <= 7 && Math.random() < 0.45) || (h === 1 && w === 1)) {
      const id = next++;
      for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) regions[r * n + c] = id;
      return;
    }
    if (w >= h && w > 1) { const cut = 1 + Math.floor(Math.random() * (w - 1)); split(r0, c0, h, cut); split(r0, c0 + cut, h, w - cut); }
    else { const cut = 1 + Math.floor(Math.random() * (h - 1)); split(r0, c0, cut, w); split(r0 + cut, c0, h - cut, w); }
  };
  split(0, 0, n, n);
  return regions;
}
function generate(n: number): Puzzle {
  const base = TEMPLATES[n].join('').split('').map((ch) => ch === '1');
  const solution = transform(n, base);
  const regions = makeRegions(n);
  const counts = new Map<number, number>(); const sizes = new Map<number, number>();
  const clueCell = new Map<number, number>();
  regions.forEach((id, i) => {
    sizes.set(id, (sizes.get(id) ?? 0) + 1);
    if (solution[i]) counts.set(id, (counts.get(id) ?? 0) + 1);
    if (!clueCell.has(id)) clueCell.set(id, i);
  });
  const clues = new Map<number, number>();
  for (const id of sizes.keys()) if (Math.random() < 0.78) clues.set(id, counts.get(id) ?? 0);
  if (clues.size < 4) for (const id of sizes.keys()) { clues.set(id, counts.get(id) ?? 0); if (clues.size >= 6) break; }
  return { n, solution, regions, clues, clueCell };
}
function check(p: Puzzle, cells: number[]): { solved: boolean; cluesOk: number; connected: boolean; runsOk: boolean } {
  const n = p.n;
  const black = cells.map((v) => v === 1);
  let cluesOk = 0;
  for (const [id, want] of p.clues) {
    let got = 0;
    p.regions.forEach((rid, i) => { if (rid === id && black[i]) got++; });
    if (got === want) cluesOk++;
  }
  const blacks = black.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  let connected = blacks.length > 0;
  if (connected) {
    const seen = new Set([blacks[0]]); const q = [blacks[0]];
    while (q.length) {
      const x = q.pop()!; const r = Math.floor(x / n), c = x % n;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
        const ni = nr * n + nc;
        if (black[ni] && !seen.has(ni)) { seen.add(ni); q.push(ni); }
      }
    }
    connected = seen.size === blacks.length;
  }
  let runsOk = true;
  for (let r = 0; r < n; r++) { let run = 1; for (let c = 1; c < n; c++) { run = black[r * n + c] === black[r * n + c - 1] ? run + 1 : 1; if (run > 3) runsOk = false; } }
  for (let c = 0; c < n; c++) { let run = 1; for (let r = 1; r < n; r++) { run = black[r * n + c] === black[(r - 1) * n + c] ? run + 1 : 1; if (run > 3) runsOk = false; } }
  const allDecided = cells.every((v) => v !== 0);
  return { solved: allDecided && cluesOk === p.clues.size && connected && runsOk, cluesOk, connected, runsOk };
}

export default function Aqre() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [cells, setCells] = useState<number[]>(() => Array(36).fill(0));
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('Shade cells black: numbered regions need exactly that many black cells, all black connects, never 4 in a row of either colour!');
  const { best, submit } = useHighScore('aqre');
  const solvedRef = useRef(false);
  const status = useMemo(() => check(puzzle, cells), [puzzle, cells]);
  const blackCount = cells.filter((v) => v === 1).length;

  const newGame = (n = size) => {
    const p = generate(n);
    setSize(n); setPuzzle(p); setCells(Array(n * n).fill(0));
    setHints(0); setPaused(false); solvedRef.current = false;
    setMessage(`New ${n}×${n} Aqre — numbered regions show their exact black count. Connect all black, break every 4-in-a-row!`);
  };
  const apply = (next: number[]) => {
    setCells(next);
    const st = check(puzzle, next);
    if (st.solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, puzzle.n * 220 - hints * 60);
      submit(score); sfx.win();
      setMessage(`🎉 Aqre solved! Every region count exact, black connected, no 4-in-a-row. Score ${score}.`);
    }
  };
  const cycle = (i: number) => {
    if (paused || status.solved) return;
    const next = [...cells];
    next[i] = (next[i] + 1) % 3; // undecided -> black -> white
    sfx.click(); apply(next);
  };
  const hint = () => {
    if (paused || status.solved) return;
    const wrong = cells.map((v, i) => ((v === 1) !== puzzle.solution[i] || v === 0 ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    const next = [...cells]; next[i] = puzzle.solution[i] ? 1 : 2;
    setHints((h) => h + 1); sfx.score();
    setMessage(`💡 Hint set one cell ${puzzle.solution[i] ? 'black' : 'white'} (−60 score).`);
    apply(next);
  };
  useKeys((e) => { if (e.key.toLowerCase() === 'h') hint(); }, [cells, puzzle, paused]); // eslint-disable-line

  const n = puzzle.n;
  const regionHue = (id: number) => `hsl(${(id * 47) % 360} 70% 88%)`;
  return (
    <div data-testid="aqre-board" data-solved={status.solved ? 1 : 0} data-black={blackCount}
      data-clues-ok={status.cluesOk} data-clues={puzzle.clues.size} data-size={n} data-hints={hints}>
      <Hud items={[['Size', `${n}×${n}`], ['Black', blackCount], ['Regions ✓', `${status.cluesOk}/${puzzle.clues.size}`], ['Connected', status.connected ? '✓' : '✗'], ['No 4-run', status.runsOk ? '✓' : '✗'], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {[6, 8, 10].map((sz) => (
          <button key={sz} type="button" onClick={() => newGame(sz)} className={size === sz ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz}×{sz}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
      </div>
      <p className="mb-3 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" role="status">{paused ? 'Paused.' : message}</p>
      <div className="mx-auto grid w-full max-w-[520px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }} role="grid" aria-label="Aqre grid">
        {cells.map((v, i) => {
          const r = Math.floor(i / n), c = i % n;
          const id = puzzle.regions[i];
          const clue = puzzle.clueCell.get(id) === i ? puzzle.clues.get(id) : undefined;
          const edge = (j: number) => puzzle.regions[j] !== id;
          return (
            <button key={i} type="button" onClick={() => cycle(i)}
              aria-label={`Row ${r + 1} column ${c + 1}${v === 1 ? ' black' : v === 2 ? ' white' : ''}${clue !== undefined ? ` region clue ${clue}` : ''}`}
              className="relative aspect-square text-[clamp(13px,3.6vw,20px)] font-black"
              style={{
                background: paused ? '#e5e7eb' : v === 1 ? '#1f2937' : v === 2 ? '#ffffff' : regionHue(id),
                color: v === 1 ? '#fbbf24' : '#374151',
                borderTop: r === 0 || edge(i - n) ? '3px solid #374151' : '1px solid #d1d5db',
                borderLeft: c === 0 || edge(i - 1) ? '3px solid #374151' : '1px solid #d1d5db',
                borderRight: c === n - 1 ? '3px solid #374151' : undefined,
                borderBottom: r === n - 1 ? '3px solid #374151' : undefined,
              }}>
              {paused ? '' : clue !== undefined ? clue : v === 2 ? '·' : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Click cycles undecided → black → white. A number tells how many black cells its whole region needs. All black must connect, and no row or column may hold 4+ consecutive cells of either colour.</p>
    </div>
  );
}
