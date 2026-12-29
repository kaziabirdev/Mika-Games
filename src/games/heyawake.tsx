import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Heyawake — shade black cells inside bold-outlined rooms. Rules: black
// cells never touch orthogonally; all white cells form one connected group;
// a numbered room contains exactly that many black cells; and a straight
// line of white cells may cross at most one room border. Puzzles are
// generated from a verified solution, so they are always solvable.
interface Puzzle { n: number; rooms: number[]; roomCount: number; solution: boolean[]; clues: Map<number, number> }
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

function partition(n: number): { rooms: number[]; roomCount: number } {
  interface Rect { x: number; y: number; w: number; h: number }
  let rects: Rect[] = [{ x: 0, y: 0, w: n, h: n }];
  const target = n === 6 ? 5 : n === 8 ? 8 : 11;
  let guard = 0;
  while (rects.length < target && guard++ < 200) {
    const splittable = rects.map((r, i) => ({ r, i })).filter(({ r }) => r.w >= 6 || r.h >= 6);
    if (!splittable.length) break;
    const { r, i } = splittable[Math.floor(Math.random() * splittable.length)];
    const vertical = r.w >= 6 && (r.h < 6 || Math.random() < r.w / (r.w + r.h));
    rects.splice(i, 1);
    if (vertical) {
      const cut = 3 + Math.floor(Math.random() * (r.w - 5));
      rects.push({ x: r.x, y: r.y, w: cut, h: r.h }, { x: r.x + cut, y: r.y, w: r.w - cut, h: r.h });
    } else {
      const cut = 3 + Math.floor(Math.random() * (r.h - 5));
      rects.push({ x: r.x, y: r.y, w: r.w, h: cut }, { x: r.x, y: r.y + cut, w: r.w, h: r.h - cut });
    }
  }
  const rooms = Array(n * n).fill(0) as number[];
  rects.forEach((r, id) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) rooms[y * n + x] = id;
  });
  return { rooms, roomCount: rects.length };
}

function validateFull(n: number, rooms: number[], clues: Map<number, number>, black: boolean[]): string[] {
  const problems: string[] = [];
  // no orthogonal black neighbours
  let adj = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!black[y * n + x]) continue;
    if (x + 1 < n && black[y * n + x + 1]) adj++;
    if (y + 1 < n && black[(y + 1) * n + x]) adj++;
  }
  if (adj) problems.push(`${adj} pair${adj > 1 ? 's' : ''} of touching black cells`);
  // white connectivity
  const whites = black.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (whites.length) {
    const seen = new Set([whites[0]]);
    const queue = [whites[0]];
    while (queue.length) {
      const cur = queue.pop()!;
      const x = cur % n, y = Math.floor(cur / n);
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx, ny = y + dy, ni = ny * n + nx;
        if (nx >= 0 && nx < n && ny >= 0 && ny < n && !black[ni] && !seen.has(ni)) { seen.add(ni); queue.push(ni); }
      }
    }
    if (seen.size !== whites.length) problems.push('white cells are not one connected group');
  }
  // room clues
  let badRooms = 0;
  clues.forEach((count, room) => {
    let actual = 0;
    for (let i = 0; i < n * n; i++) if (rooms[i] === room && black[i]) actual++;
    if (actual !== count) badRooms++;
  });
  if (badRooms) problems.push(`${badRooms} numbered room${badRooms > 1 ? 's have' : ' has'} the wrong black count`);
  // white lines cross at most one room border
  let badLines = 0;
  for (let y = 0; y < n; y++) {
    let crossings = 0, prevRoom = -1, inRun = false;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (black[i]) { crossings = 0; prevRoom = -1; inRun = false; continue; }
      if (inRun && rooms[i] !== prevRoom) crossings++;
      if (crossings > 1) { badLines++; crossings = 0; }
      prevRoom = rooms[i]; inRun = true;
    }
  }
  for (let x = 0; x < n; x++) {
    let crossings = 0, prevRoom = -1, inRun = false;
    for (let y = 0; y < n; y++) {
      const i = y * n + x;
      if (black[i]) { crossings = 0; prevRoom = -1; inRun = false; continue; }
      if (inRun && rooms[i] !== prevRoom) crossings++;
      if (crossings > 1) { badLines++; crossings = 0; }
      prevRoom = rooms[i]; inRun = true;
    }
  }
  if (badLines) problems.push(`${badLines} white line${badLines > 1 ? 's cross' : ' crosses'} more than one room border`);
  return problems;
}

function generate(n: number): Puzzle {
  for (let attempt = 0; attempt < 120; attempt++) {
    const { rooms, roomCount } = partition(n);
    const [a, b] = Math.random() < 0.5 ? [1, 2] : [2, 1];
    const offset = Math.floor(Math.random() * 5);
    let black = Array.from({ length: n * n }, (_, i) => (a * (i % n) + b * Math.floor(i / n) + offset) % 5 === 0);
    const allClues = new Map<number, number>();
    for (let room = 0; room < roomCount; room++) {
      let count = 0;
      for (let i = 0; i < n * n; i++) if (rooms[i] === room && black[i]) count++;
      allClues.set(room, count);
    }
    if (validateFull(n, rooms, allClues, black).length) continue;
    // Mutate randomly while every rule still holds, to break the pattern.
    for (let m = 0; m < n * 7; m++) {
      const i = Math.floor(Math.random() * n * n);
      const trial = [...black];
      trial[i] = !trial[i];
      const trialClues = new Map<number, number>();
      for (let room = 0; room < roomCount; room++) {
        let count = 0;
        for (let j = 0; j < n * n; j++) if (rooms[j] === room && trial[j]) count++;
        trialClues.set(room, count);
      }
      if (!validateFull(n, rooms, trialClues, trial).length) {
        black = trial;
        trialClues.forEach((v, k) => allClues.set(k, v));
      }
    }
    // Number most rooms; a few stay unnumbered for deduction.
    const clues = new Map<number, number>();
    allClues.forEach((count, room) => { if (Math.random() < 0.78) clues.set(room, count); });
    if (clues.size < Math.ceil(roomCount / 2)) continue;
    if (validateFull(n, rooms, clues, black).length) continue;
    return { n, rooms, roomCount, solution: black, clues };
  }
  // Defensive fallback (never expected): one room, sparse pattern.
  const rooms = Array(n * n).fill(0) as number[];
  const black = Array.from({ length: n * n }, (_, i) => ((i % n) + 2 * Math.floor(i / n)) % 5 === 0);
  const count = black.filter(Boolean).length;
  return { n, rooms, roomCount: 1, solution: black, clues: new Map([[0, count]]) };
}

type CellState = 0 | 1 | 2; // unknown, black, white dot
export default function Heyawake() {
  const [size, setSize] = useState(8);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(8));
  const [cells, setCells] = useState<CellState[]>(() => Array(64).fill(0));
  const [mode, setMode] = useState<'black' | 'white'>('black');
  const [cursor, setCursor] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [message, setMessage] = useState('Shade black cells: no touching, whites connected, room numbers exact.');
  const { best, submit } = useHighScore('heyawake-wins');
  const winsRef = useRef(best);
  const decided = cells.filter((c) => c !== 0).length;
  const blacks = cells.filter((c) => c === 1).length;
  const clueCellOfRoom = useMemo(() => {
    const map = new Map<number, number>();
    puzzle.rooms.forEach((room, i) => { if (!map.has(room)) map.set(room, i); });
    return map;
  }, [puzzle]);

  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const apply = useCallback((next: CellState[]) => {
    setCells(next);
    if (next.every((c) => c !== 0)) {
      const black = next.map((c) => c === 1);
      const problems = validateFull(puzzle.n, puzzle.rooms, puzzle.clues, black);
      if (!problems.length && !won) {
        setWon(true);
        winsRef.current += 1;
        submit(winsRef.current);
        sfx.win();
        setMessage(`🎉 Solved in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} — every Heyawake rule satisfied!`);
      }
    }
  }, [puzzle, won, seconds, submit]);

  const newPuzzle = useCallback((n: number) => {
    setSize(n);
    setPuzzle(generate(n));
    setCells(Array(n * n).fill(0));
    setSeconds(0); setWon(false); setPaused(false); setCursor(0);
    setMessage('New puzzle — shade black cells inside the rooms.');
  }, []);

  const tap = (i: number, force?: CellState) => {
    if (paused || won) return;
    setCursor(i);
    const next = [...cells];
    if (force !== undefined) next[i] = next[i] === force ? 0 : force;
    else if (mode === 'black') next[i] = next[i] === 1 ? 0 : 1;
    else next[i] = next[i] === 2 ? 0 : 2;
    sfx.click();
    apply(next);
  };
  const hint = () => {
    if (paused || won) return;
    const next = [...cells];
    for (let i = 0; i < cells.length; i++) {
      const correct: CellState = puzzle.solution[i] ? 1 : 2;
      if (next[i] !== correct) {
        next[i] = correct;
        setCursor(i);
        setMessage(correct === 1 ? 'Hint: this cell is black. ⬛' : 'Hint: this cell stays white. ·');
        sfx.score();
        apply(next);
        return;
      }
    }
    setMessage('Everything matches a solution.');
  };
  const check = () => {
    const n = puzzle.n;
    const black = cells.map((c) => c === 1);
    const problems: string[] = [];
    let adj = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!black[y * n + x]) continue;
      if (x + 1 < n && black[y * n + x + 1]) adj++;
      if (y + 1 < n && black[(y + 1) * n + x]) adj++;
    }
    if (adj) problems.push(`${adj} touching black pair${adj > 1 ? 's' : ''}`);
    let badRooms = 0;
    puzzle.clues.forEach((count, room) => {
      let actual = 0, unknown = 0;
      for (let i = 0; i < n * n; i++) if (puzzle.rooms[i] === room) {
        if (cells[i] === 1) actual++;
        else if (cells[i] === 0) unknown++;
      }
      if (actual > count || actual + unknown < count) badRooms++;
    });
    if (badRooms) problems.push(`${badRooms} room${badRooms > 1 ? 's' : ''} can no longer match its number`);
    if (decided === n * n) problems.push(...validateFull(n, puzzle.rooms, puzzle.clues, black));
    if (problems.length) setMessage(`⚠️ ${[...new Set(problems)].join('; ')}.`);
    else setMessage(`So far so good — ${decided}/${n * n} cells decided.`);
    sfx.click();
  };

  useKeys((e) => {
    const n = puzzle.n;
    const x = cursor % n, y = Math.floor(cursor / n);
    if (e.key === 'ArrowLeft') { setCursor(y * n + Math.max(0, x - 1)); e.preventDefault(); }
    if (e.key === 'ArrowRight') { setCursor(y * n + Math.min(n - 1, x + 1)); e.preventDefault(); }
    if (e.key === 'ArrowUp') { setCursor(Math.max(0, y - 1) * n + x); e.preventDefault(); }
    if (e.key === 'ArrowDown') { setCursor(Math.min(n - 1, y + 1) * n + x); e.preventDefault(); }
    if (e.key === 'Enter' || e.key === ' ') { tap(cursor, e.shiftKey ? 2 : 1); e.preventDefault(); }
  }, [cursor, cells, puzzle, paused, won, mode]);

  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div data-testid="heyawake-board" data-size={puzzle.n} data-decided={decided} data-blacks={blacks} data-won={won ? '1' : '0'}>
      <Hud items={[['Size', `${puzzle.n}×${puzzle.n}`], ['Rooms', puzzle.roomCount], ['Decided', `${decided}/${puzzle.n * puzzle.n}`], ['Time', time], ['Solved', Math.max(best, winsRef.current)]]}>
        {[6, 8, 10].map((n) => (
          <button key={n} type="button" aria-pressed={size === n} onClick={() => newPuzzle(n)}
            className={`btn-secondary !px-3 !py-2 ${size === n ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>
            {n === 6 ? 'Easy 6' : n === 8 ? 'Medium 8' : 'Hard 10'}
          </button>
        ))}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newPuzzle(size)}><RotateCcw size={15} /> New</button>
      </Hud>

      <div className="relative mx-auto w-full max-w-[520px]">
        <div className="grid overflow-hidden rounded-2xl border-4 border-neutral-900 bg-neutral-900 shadow-inner dark:border-neutral-100"
          style={{ gridTemplateColumns: `repeat(${puzzle.n}, minmax(0,1fr))` }} role="grid" aria-label="Heyawake board">
          {cells.map((state, i) => {
            const n = puzzle.n;
            const x = i % n, y = Math.floor(i / n);
            const room = puzzle.rooms[i];
            const clue = clueCellOfRoom.get(room) === i ? puzzle.clues.get(room) : undefined;
            const border = (nx: number, ny: number) => (
              nx < 0 || nx >= n || ny < 0 || ny >= n || puzzle.rooms[ny * n + nx] !== room ? '3px solid #171717' : '1px solid #a3a3a3'
            );
            return (
              <button key={i} type="button" data-cell={i}
                aria-label={`Cell ${x + 1},${y + 1}${clue !== undefined ? ` room needs ${clue} black` : ''}${state === 1 ? ' black' : state === 2 ? ' white' : ''}`}
                onClick={() => tap(i)}
                onContextMenu={(e) => { e.preventDefault(); tap(i, 2); }}
                style={{ borderTop: border(x, y - 1), borderBottom: border(x, y + 1), borderLeft: border(x - 1, y), borderRight: border(x + 1, y) }}
                className={`relative grid aspect-square place-items-center font-black transition ${state === 1
                  ? 'bg-neutral-950 text-white'
                  : state === 2 ? 'bg-white dark:bg-neutral-200'
                  : 'bg-neutral-100 hover:bg-amber-50 dark:bg-neutral-300'} ${cursor === i ? 'ring-2 ring-violet-500 ring-inset' : ''}`}>
                {clue !== undefined && (
                  <span className={`absolute left-1 top-0.5 text-xs font-black sm:text-sm ${state === 1 ? 'text-amber-300' : 'text-neutral-900'}`}>{clue}</span>
                )}
                {state === 2 && <span className="text-neutral-400">·</span>}
              </button>
            );
          })}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60 text-2xl font-black text-white">⏸ Paused</div>}
      </div>

      <p className="mt-4 min-h-6 text-center font-semibold" aria-live="polite">{message}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" aria-pressed={mode === 'black'} onClick={() => setMode('black')}
          className={`btn-secondary ${mode === 'black' ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>⬛ Shade black</button>
        <button type="button" aria-pressed={mode === 'white'} onClick={() => setMode('white')}
          className={`btn-secondary ${mode === 'white' ? '!border-violet-500 !text-violet-700 dark:!text-violet-300' : ''}`}>· Mark white</button>
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={16} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={check}>Check</button>
        {won && <button type="button" className="btn-primary" onClick={() => newPuzzle(size)}>Next puzzle</button>}
      </div>
      <p className="mx-auto mt-3 max-w-xl text-center text-sm opacity-70">
        Black cells never touch side-by-side, all white cells connect into one group, a numbered room holds exactly
        that many blacks, and any straight white line crosses at most one bold room border. Right-click marks white.
      </p>
    </div>
  );
}
