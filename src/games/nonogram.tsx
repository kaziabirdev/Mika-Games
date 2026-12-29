import { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Lightbulb, Paintbrush, RotateCcw, X } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Hand-designed pictures. # = filled.
const PUZZLES: { name: string; emoji: string; rows: string[] }[] = [
  { name: 'Heart', emoji: '❤️', rows: ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....', '.........'] },
  { name: 'Rocket', emoji: '🚀', rows: ['....#....', '...###...', '...###...', '..#####..', '..#.#.#..', '..#####..', '.#######.', '.##.#.##.', '....#....', '...#.#...'] },
  { name: 'Cat', emoji: '🐱', rows: ['#.......#', '##.....##', '#########', '#.#####.#', '#########', '###.#.###', '.#######.', '..#####..', '..#...#..'] },
  { name: 'House', emoji: '🏠', rows: ['....#....', '...###...', '..#####..', '.#######.', '#########', '.##...##.', '.##.#.##.', '.##...##.', '.#######.'] },
  { name: 'Fish', emoji: '🐠', rows: ['......##.', '..#...###', '.###.####', '#########', '#########', '.###.####', '..#...###', '......##.', '.........'] },
  { name: 'Star', emoji: '⭐', rows: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..##.##..', '.##...##.', '##.....##'] },
  { name: 'Mushroom', emoji: '🍄', rows: ['..#####..', '.#######.', '##.###.##', '#########', '.#######.', '...###...', '...###...', '..#####..', '.........'] },
  { name: 'Boat', emoji: '⛵', rows: ['....#....', '....##...', '....###..', '....####.', '....#....', '#########', '.#######.', '..#####..', '.........'] },
];
type Cell = 0 | 1 | 2; // empty, filled, crossed

function clues(line: boolean[]): number[] {
  const out: number[] = []; let run = 0;
  for (const v of line) { if (v) run++; else if (run) { out.push(run); run = 0; } }
  if (run) out.push(run);
  return out.length ? out : [0];
}

export default function Nonogram() {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const puzzle = PUZZLES[puzzleIdx];
  const R = puzzle.rows.length, C = puzzle.rows[0].length;
  const solution = useMemo(() => puzzle.rows.map((r) => [...r].map((ch) => ch === '#')), [puzzle]);
  const [grid, setGrid] = useState<Cell[][]>(() => solution.map((r) => r.map(() => 0 as Cell)));
  const [mode, setMode] = useState<'fill' | 'cross' | 'erase'>('fill');
  const [mistakes, setMistakes] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [won, setWon] = useState(false);
  const [message, setMessage] = useState('');
  const painting = useRef<Cell | null>(null);
  const { best, submit } = useHighScore('nonogram-solved');
  const [solvedCount, setSolvedCount] = useState(() => {
    try { return JSON.parse(localStorage.getItem('mika-games:nonogram-done') || '[]').length as number; } catch { return 0; }
  });

  const rowClues = useMemo(() => solution.map((r) => clues(r)), [solution]);
  const colClues = useMemo(() => Array.from({ length: C }, (_, c) => clues(solution.map((r) => r[c]))), [solution, C]);
  const maxRowClue = Math.max(...rowClues.map((c) => c.length));
  const maxColClue = Math.max(...colClues.map((c) => c.length));
  const filledCount = grid.flat().filter((v) => v === 1).length;
  const targetCount = solution.flat().filter(Boolean).length;

  useEffect(() => {
    if (won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won, puzzleIdx]);

  const load = (i: number) => {
    setPuzzleIdx(i);
    setGrid(PUZZLES[i].rows.map((r) => [...r].map(() => 0 as Cell)));
    setMistakes(0); setSeconds(0); setWon(false); setMessage('');
  };
  const restart = () => load(puzzleIdx);

  const checkWin = (next: Cell[][]) => {
    const done = next.every((row, r) => row.every((v, c) => (v === 1) === solution[r][c]));
    if (done && !won) {
      setWon(true); sfx.win();
      setMessage(`🎉 Solved! It's a ${puzzle.name} ${puzzle.emoji} — ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}, ${mistakes} mistakes.`);
      try {
        const doneList = JSON.parse(localStorage.getItem('mika-games:nonogram-done') || '[]') as string[];
        if (!doneList.includes(puzzle.name)) {
          doneList.push(puzzle.name);
          localStorage.setItem('mika-games:nonogram-done', JSON.stringify(doneList));
          setSolvedCount(doneList.length); submit(doneList.length);
        }
      } catch { /* ignore */ }
    }
  };

  const paint = (r: number, c: number, value: Cell) => {
    if (won) return;
    setGrid((prev) => {
      if (prev[r][c] === value) return prev;
      const next = prev.map((row) => [...row]);
      next[r][c] = value;
      if (value === 1 && !solution[r][c]) { setMistakes((m) => m + 1); sfx.hit(); }
      else if (value === 1) sfx.click();
      checkWin(next);
      return next;
    });
  };
  const cellDown = (r: number, c: number, e: React.PointerEvent) => {
    e.preventDefault();
    const value: Cell = e.button === 2 ? (grid[r][c] === 2 ? 0 : 2) : mode === 'fill' ? (grid[r][c] === 1 ? 0 : 1) : mode === 'cross' ? (grid[r][c] === 2 ? 0 : 2) : 0;
    painting.current = value;
    paint(r, c, value);
  };
  const cellEnter = (r: number, c: number) => { if (painting.current !== null) paint(r, c, painting.current); };
  useEffect(() => {
    const up = () => { painting.current = null; };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  const hint = () => {
    if (won) return;
    const missing: [number, number][] = [];
    solution.forEach((row, r) => row.forEach((v, c) => { if (v && grid[r][c] !== 1) missing.push([r, c]); }));
    if (!missing.length) return;
    const [r, c] = missing[Math.floor(Math.random() * missing.length)];
    setSeconds((s) => s + 15);
    setMessage('💡 Hint used (+15s). One correct cell filled.');
    paint(r, c, 1);
  };
  const clearWrong = () => {
    setGrid((prev) => prev.map((row, r) => row.map((v, c) => (v === 1 && !solution[r][c] ? 0 : v)) as Cell[]));
    setMessage('Wrong fills cleared.');
    sfx.click();
  };

  const rowDone = (r: number) => grid[r].every((v, c) => (v === 1) === solution[r][c]);
  const colDone = (c: number) => grid.every((row, r) => (row[c] === 1) === solution[r][c]);
  const cellSize = C <= 9 ? 'h-9 w-9 sm:h-11 sm:w-11' : 'h-8 w-8';

  return (
    <div>
      <Hud items={[['Picture', won ? `${puzzle.emoji} ${puzzle.name}` : '???'], ['Filled', `${filledCount}/${targetCount}`], ['Mistakes', mistakes], ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Solved', `${Math.max(solvedCount, best)}/${PUZZLES.length}`]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Puzzle">
        {PUZZLES.map((p, i) => (
          <button key={p.name} type="button" className={`chip ${i === puzzleIdx ? 'chip-active' : ''}`} onClick={() => load(i)}>{i + 1}</button>
        ))}
        <span className="mx-1 hidden border-l border-neutral-300 dark:border-neutral-700 sm:block" />
        <button type="button" className={`chip ${mode === 'fill' ? 'chip-active' : ''}`} onClick={() => setMode('fill')}><Paintbrush size={14} /> Fill</button>
        <button type="button" className={`chip ${mode === 'cross' ? 'chip-active' : ''}`} onClick={() => setMode('cross')}><X size={14} /> Cross</button>
        <button type="button" className={`chip ${mode === 'erase' ? 'chip-active' : ''}`} onClick={() => setMode('erase')}><Eraser size={14} /> Erase</button>
        <button type="button" className="chip" onClick={clearWrong}>Clear wrong</button>
      </div>
      {message && <p className="mb-3 rounded-xl bg-violet-100 px-4 py-2.5 font-semibold text-violet-900 dark:bg-violet-900/40 dark:text-violet-100" data-testid="nonogram-message" aria-live="polite">{message}</p>}
      <div className="overflow-x-auto pb-2">
        <div className="mx-auto w-fit select-none" data-testid="nonogram-board" onContextMenu={(e) => e.preventDefault()}>
          {/* Column clues */}
          <div className="flex">
            <div style={{ width: maxRowClue * 22 }} />
            {colClues.map((cl, c) => (
              <div key={c} className={`${cellSize} flex flex-col items-center justify-end pb-1 text-[13px] font-bold leading-tight ${colDone(c) ? 'text-emerald-500 line-through opacity-60' : 'opacity-80'}`}>
                {Array.from({ length: maxColClue - cl.length }).map((_, i) => <span key={i} className="invisible">0</span>)}
                {cl.map((n, i) => <span key={i}>{n}</span>)}
              </div>
            ))}
          </div>
          {grid.map((row, r) => (
            <div key={r} className="flex items-center">
              <div className={`flex items-center justify-end gap-1.5 pr-2 text-[13px] font-bold ${rowDone(r) ? 'text-emerald-500 line-through opacity-60' : 'opacity-80'}`} style={{ width: maxRowClue * 22 }}>
                {rowClues[r].map((n, i) => <span key={i}>{n}</span>)}
              </div>
              {row.map((v, c) => (
                <button key={c} type="button" data-cell={`${r},${c}`}
                  aria-label={`Row ${r + 1} column ${c + 1}${v === 1 ? ' filled' : v === 2 ? ' crossed' : ''}`}
                  onPointerDown={(e) => cellDown(r, c, e)} onPointerEnter={() => cellEnter(r, c)}
                  className={`${cellSize} touch-none border border-neutral-300 text-lg font-black transition dark:border-neutral-700 ${
                    v === 1 ? (won ? 'bg-gradient-to-br from-pink-500 to-violet-600 text-white' : 'bg-violet-600 text-white')
                    : (r + c) % 2 ? 'bg-neutral-100 hover:bg-violet-100 dark:bg-neutral-800 dark:hover:bg-violet-900/50' : 'bg-white hover:bg-violet-100 dark:bg-neutral-900 dark:hover:bg-violet-900/50'
                  } ${c % 5 === 4 && c !== C - 1 ? 'border-r-2 border-r-neutral-400 dark:border-r-neutral-500' : ''} ${r % 5 === 4 && r !== R - 1 ? 'border-b-2 border-b-neutral-400 dark:border-b-neutral-500' : ''}`}>
                  {v === 2 ? <span className="text-rose-400">✕</span> : ''}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 text-center text-sm opacity-70">Numbers tell you the lengths of filled runs in that row/column, in order. Drag to paint, right-click to cross out. Solve to reveal the picture!</p>
    </div>
  );
}
