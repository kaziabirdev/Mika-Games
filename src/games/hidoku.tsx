import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Hidoku (Hidato): fill the grid with 1..N so consecutive numbers
// touch horizontally, vertically or diagonally — one unbroken chain
// like a king's path in chess. Any valid chain wins (checked by the
// rules, not one fixed answer). 5x5, 6x6 and 7x7, hints included.
function generatePath(n: number): number[] {
  // boustrophedon snake, then random segment reversals that keep
  // king-adjacency, giving a tangled Hamiltonian path.
  let path: number[] = [];
  for (let r = 0; r < n; r++) {
    const cols = [...Array(n).keys()];
    if (r % 2) cols.reverse();
    for (const c of cols) path.push(r * n + c);
  }
  const adj = (a: number, b: number) =>
    Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1 && a !== b;
  for (let k = 0; k < n * n * 30; k++) {
    const i = Math.floor(Math.random() * (path.length - 2));
    const j = i + 2 + Math.floor(Math.random() * (path.length - i - 2));
    const beforeOk = i === 0 || adj(path[i - 1], path[j]);
    const afterOk = j === path.length - 1 || adj(path[i], path[j + 1]);
    if (beforeOk && afterOk) path = [...path.slice(0, i), ...path.slice(i, j + 1).reverse(), ...path.slice(j + 1)];
  }
  // random rotation/reflection
  const transforms = [
    (r: number, c: number) => [r, c], (r: number, c: number) => [c, n - 1 - r],
    (r: number, c: number) => [n - 1 - r, n - 1 - c], (r: number, c: number) => [n - 1 - c, r],
    (r: number, c: number) => [r, n - 1 - c], (r: number, c: number) => [n - 1 - r, c],
  ];
  const t = transforms[Math.floor(Math.random() * transforms.length)];
  return path.map((cell) => { const [r, c] = t(Math.floor(cell / n), cell % n); return r * n + c; });
}
interface Puzzle { givens: number[]; solution: number[]; n: number }
function generate(n: number): Puzzle {
  const path = generatePath(n);
  const solution = Array(n * n).fill(0);
  path.forEach((cell, i) => { solution[cell] = i + 1; });
  const givens = Array(n * n).fill(0);
  const revealCount = Math.round(n * n * 0.38);
  const order = [...Array(n * n).keys()].sort(() => Math.random() - 0.5);
  const reveal = new Set([path[0], path[path.length - 1]]);
  for (const i of order) { if (reveal.size >= revealCount) break; reveal.add(i); }
  reveal.forEach((i) => { givens[i] = solution[i]; });
  return { givens, solution, n };
}

export default function Hidoku() {
  const [size, setSize] = useState(6);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [grid, setGrid] = useState<number[]>(puzzle.givens);
  const [selected, setSelected] = useState<number | null>(null);
  const [entry, setEntry] = useState('');
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('Chain 1 to 36: each next number touches the last, even diagonally.');
  const { best, submit } = useHighScore('hidoku');
  const solvedRef = useRef(false);
  const n = puzzle.n, total = n * n;

  const { solved, bad, filled } = useMemo(() => {
    const pos = new Map<number, number>();
    const dup = new Set<number>();
    grid.forEach((v, i) => { if (v) { if (pos.has(v)) { dup.add(i); dup.add(pos.get(v)!); } pos.set(v, i); } });
    const badSet = new Set<number>(dup);
    let chainOk = pos.size === total && dup.size === 0;
    for (let v = 1; v < total; v++) {
      const a = pos.get(v), b = pos.get(v + 1);
      if (a === undefined || b === undefined) { chainOk = false; continue; }
      const okAdj = Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1;
      if (!okAdj) { chainOk = false; badSet.add(a); badSet.add(b); }
    }
    return { solved: chainOk, bad: badSet, filled: grid.filter(Boolean).length };
  }, [grid, n, total]);

  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  useEffect(() => {
    if (solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, total * 60 - seconds * 3 - hints * 120);
      submit(score); sfx.win();
      setMessage(`🎉 Chain complete 1→${total} in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}! Score ${score}.`);
    }
  }, [solved]); // eslint-disable-line

  const newGame = (sz = size) => {
    const p = generate(sz);
    setSize(sz); setPuzzle(p); setGrid(p.givens); setSelected(null); setEntry('');
    setSeconds(0); setHints(0); setPaused(false); solvedRef.current = false;
    setMessage(`Chain 1 to ${sz * sz}: each next number touches the last, even diagonally.`);
  };
  const commit = (value: number) => {
    if (selected === null || paused || solved || puzzle.givens[selected]) return;
    if (value < 0 || value > total) { setMessage(`Numbers run 1 to ${total}.`); return; }
    setGrid((g) => g.map((v, i) => (i === selected ? value : v)));
    setEntry('');
    if (value) sfx.click();
  };
  const typeDigit = (d: string) => {
    if (selected === null || puzzle.givens[selected]) return;
    const next = (entry + d).slice(-2);
    setEntry(next);
    const value = Number(next);
    if (value >= 10 || total < 10 || value * 10 > total) commit(value);
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((v, i) => (v !== puzzle.solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = selected !== null && wrong.includes(selected) ? selected : wrong[0];
    setGrid((g) => g.map((v, j) => (j === i ? puzzle.solution[i] : v)));
    setSelected(i); setHints((h) => h + 1); sfx.score();
    setMessage(`💡 Hint placed ${puzzle.solution[i]} (−120 score).`);
  };
  useKeys((e) => {
    if (selected === null) return;
    const r = Math.floor(selected / n), c = selected % n;
    if (e.key === 'ArrowUp') setSelected(Math.max(0, r - 1) * n + c);
    else if (e.key === 'ArrowDown') setSelected(Math.min(n - 1, r + 1) * n + c);
    else if (e.key === 'ArrowLeft') setSelected(r * n + Math.max(0, c - 1));
    else if (e.key === 'ArrowRight') setSelected(r * n + Math.min(n - 1, c + 1));
    else if (/^[0-9]$/.test(e.key)) typeDigit(e.key);
    else if (e.key === 'Enter' && entry) commit(Number(entry));
    else if (e.key === 'Backspace' || e.key === 'Delete') { setEntry(''); commit(0); }
  }, [selected, entry, grid, paused, puzzle]); // eslint-disable-line

  const posOf = (v: number) => grid.indexOf(v);
  return (
    <div data-testid="hidoku-board" data-solved={solved ? 1 : 0} data-filled={filled} data-size={n} data-hints={hints}>
      <Hud items={[['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Filled', `${filled}/${total}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {[5, 6, 7].map((sz) => (
          <button key={sz} type="button" onClick={() => newGame(sz)} className={size === sz ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{sz}×{sz}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint</button>
        {entry && <span className="chip chip-active" aria-live="polite">Typing: {entry}…</span>}
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" role="status">{paused ? 'Paused.' : message}</p>
      <div className="relative mx-auto w-full max-w-[500px]">
        <div className="grid overflow-hidden rounded-xl border-4 border-teal-800 shadow-lg dark:border-teal-300" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }} role="grid" aria-label="Hidoku grid">
          {grid.map((v, i) => {
            const given = puzzle.givens[i] !== 0;
            const isEnd = v === 1 || v === total;
            return (
              <button key={i} type="button" onClick={() => { setSelected(i); setEntry(''); }}
                aria-label={`Cell ${Math.floor(i / n) + 1},${(i % n) + 1}${v ? ` value ${v}` : ' empty'}`}
                className={`aspect-square border border-teal-200 text-[clamp(14px,4vw,22px)] font-black dark:border-teal-900
                  ${given ? 'bg-teal-100 dark:bg-teal-900/60' : 'bg-white dark:bg-neutral-900'}
                  ${selected === i ? 'ring-4 ring-inset ring-violet-500' : ''}
                  ${bad.has(i) ? 'text-red-600' : isEnd ? 'text-teal-700 dark:text-teal-300' : given ? 'text-neutral-900 dark:text-white' : 'text-violet-700 dark:text-violet-300'}`}>
                {paused ? '' : v || ''}
                {!paused && isEnd && <span className="block text-[8px] leading-none">{v === 1 ? 'START' : 'END'}</span>}
              </button>
            );
          })}
        </div>
        {/* chain overlay */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${n} ${n}`} aria-hidden>
          {Array.from({ length: total - 1 }, (_, k) => {
            const a = posOf(k + 1), b = posOf(k + 2);
            if (a < 0 || b < 0) return null;
            const okAdj = Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1;
            return <line key={k} x1={(a % n) + 0.5} y1={Math.floor(a / n) + 0.5} x2={(b % n) + 0.5} y2={Math.floor(b / n) + 0.5}
              stroke={okAdj ? 'rgba(20,184,166,.55)' : 'rgba(239,68,68,.8)'} strokeWidth={0.07} strokeLinecap="round" />;
          })}
        </svg>
      </div>
      <div className="mx-auto mt-3 flex max-w-[500px] flex-wrap justify-center gap-1.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => (
          <button key={d} type="button" onClick={() => typeDigit(d)} aria-label={`Digit ${d}`} className="btn-secondary !px-4 !py-2.5 text-lg font-black">{d}</button>
        ))}
        <button type="button" onClick={() => entry && commit(Number(entry))} aria-label="Confirm number" className="btn-primary !px-4 !py-2.5">✓</button>
        <button type="button" onClick={() => { setEntry(''); commit(0); }} aria-label="Erase" className="btn-secondary !px-4 !py-2.5">⌫</button>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Tap a cell, type its number (two digits type in sequence). The teal line traces your chain — red means a broken link.</p>
    </div>
  );
}
