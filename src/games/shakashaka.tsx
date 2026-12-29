import { useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Shakashaka (streamlined, labelled): place right triangles in cells.
// A numbered black cell counts the triangles touching it (up/down/
// left/right). Win by satisfying EVERY numbered clue using exactly the
// target number of triangles. Tap a cell to cycle triangle direction.
type Cell = { black: boolean; clue: number | null; sol: number }; // sol 0 empty, 1-4 triangle dir
interface Puzzle { size: number; cells: Cell[]; target: number }
function generate(size: number): Puzzle {
  const cells: Cell[] = Array.from({ length: size * size }, () => ({ black: false, clue: null, sol: 0 }));
  for (let i = 0; i < cells.length; i++) if (Math.random() < 0.2) cells[i].black = true;
  let target = 0;
  for (const c of cells) if (!c.black && Math.random() < 0.38) { c.sol = 1 + Math.floor(Math.random() * 4); target++; }
  const adj = (i: number) => {
    const r = Math.floor(i / size), c = i % size, out: number[] = [];
    if (r > 0) out.push(i - size); if (r < size - 1) out.push(i + size);
    if (c > 0) out.push(i - 1); if (c < size - 1) out.push(i + 1);
    return out;
  };
  cells.forEach((c, i) => {
    if (c.black && Math.random() < 0.82) c.clue = adj(i).filter((j) => cells[j].sol > 0).length;
  });
  if (!cells.some((c) => c.clue !== null)) return generate(size);
  return { size, cells, target };
}
const TRI = ['', '◣', '◢', '◤', '◥'];
export default function Shakashaka() {
  const [diff, setDiff] = useState(0);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(6));
  const [grid, setGrid] = useState<number[]>(() => puzzle.cells.map(() => 0));
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('Tap cells to place triangles. Numbered black cells count touching triangles!');
  const { best, submit } = useHighScore('shakashaka');
  const solvedRef = useRef(false);
  const size = puzzle.size;
  const adj = (i: number) => {
    const r = Math.floor(i / size), c = i % size, out: number[] = [];
    if (r > 0) out.push(i - size); if (r < size - 1) out.push(i + size);
    if (c > 0) out.push(i - 1); if (c < size - 1) out.push(i + 1);
    return out;
  };
  const clueCells = puzzle.cells.map((c, i) => (c.clue !== null ? i : -1)).filter((i) => i >= 0);
  const satisfied = clueCells.filter((i) => adj(i).filter((j) => grid[j] > 0).length === puzzle.cells[i].clue).length;
  const triangles = grid.filter((v) => v > 0).length;
  const solved = satisfied === clueCells.length && triangles === puzzle.target;
  const exact = useMemo(() => grid.filter((v, i) => v === puzzle.cells[i].sol).length, [grid, puzzle]);

  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved]);
  useEffect(() => {
    if (solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, 2200 - seconds * 3 - hints * 150 + diff * 600);
      submit(score); sfx.win();
      setMessage(`🎉 Solved! Every clue satisfied with ${triangles} triangles. Score ${score}.`);
    }
  }, [solved]); // eslint-disable-line

  const newGame = (d = diff) => {
    const p = generate([6, 8, 10][d]);
    setDiff(d); setPuzzle(p); setGrid(p.cells.map(() => 0));
    setSeconds(0); setHints(0); setPaused(false); solvedRef.current = false;
    setMessage(`New ${p.size}×${p.size} puzzle — use exactly ${p.target} triangles.`);
  };
  const tap = (i: number) => {
    if (paused || solved || puzzle.cells[i].black) return;
    setGrid((g) => g.map((v, j) => (j === i ? (v + 1) % 5 : v)));
    sfx.click();
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = grid.map((v, i) => (!puzzle.cells[i].black && v !== puzzle.cells[i].sol ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    setGrid((g) => g.map((v, j) => (j === i ? puzzle.cells[i].sol : v)));
    setHints((h) => h + 1); sfx.score();
    setMessage('💡 Hint set one cell correctly (−150 score).');
  };
  useKeys((e) => { if (e.key.toLowerCase() === 'h') hint(); }, [grid, paused, puzzle]); // eslint-disable-line

  return (
    <div data-testid="shakashaka-board" data-solved={solved ? 1 : 0} data-clues={`${satisfied}/${clueCells.length}`}
      data-triangles={triangles} data-target={puzzle.target} data-size={size} data-exact={exact} data-hints={hints}>
      <Hud items={[['Best', best], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`],
        ['Clues', `${satisfied}/${clueCells.length}`], ['Triangles', `${triangles}/${puzzle.target}`], ['Hints', hints]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <div className="mb-3 flex flex-wrap gap-2">
        {['6×6', '8×8', '10×10'].map((n, i) => (
          <button key={n} type="button" onClick={() => newGame(i)} className={diff === i ? 'btn-primary !px-4 !py-1.5' : 'btn-secondary !px-4 !py-1.5'}>{n}</button>
        ))}
        <button type="button" onClick={hint} className="btn-secondary !px-4 !py-1.5"><Lightbulb size={15} /> Hint (H)</button>
      </div>
      <p className="mb-3 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" role="status">{paused ? 'Paused.' : message}</p>
      <div className="mx-auto grid w-full max-w-[520px] overflow-hidden rounded-xl border-4 border-neutral-800 shadow-lg dark:border-neutral-200"
        style={{ gridTemplateColumns: `repeat(${size}, minmax(0,1fr))` }} role="grid" aria-label="Shakashaka grid">
        {grid.map((v, i) => {
          const cell = puzzle.cells[i];
          const clueOk = cell.clue !== null && adj(i).filter((j) => grid[j] > 0).length === cell.clue;
          return (
            <button key={i} type="button" onClick={() => tap(i)} disabled={cell.black}
              aria-label={cell.black ? (cell.clue !== null ? `Black clue ${cell.clue}` : 'Black cell') : `Cell ${v ? `triangle ${TRI[v]}` : 'empty'}`}
              className={`aspect-square border border-neutral-300 text-[clamp(18px,5vw,34px)] leading-none dark:border-neutral-700
                ${cell.black ? 'bg-neutral-900 text-white dark:bg-black' : 'bg-white text-teal-700 hover:bg-teal-50 dark:bg-neutral-900 dark:text-teal-300'}`}>
              {paused ? '' : cell.black ? (cell.clue !== null
                ? <span className={`text-[clamp(14px,4vw,22px)] font-black ${clueOk ? 'text-emerald-400' : 'text-white'}`}>{cell.clue}</span> : '')
                : TRI[v]}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">
        Tap a cell to cycle ◣ ◢ ◤ ◥ triangles. A numbered black cell counts triangles touching it
        (up/down/left/right) — green means satisfied. Use exactly {puzzle.target} triangles. (Streamlined rules)
      </p>
    </div>
  );
}
