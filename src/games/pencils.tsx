import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Pencils (Nikoli): divide the grid into pencils and the lines
// they draw. A pencil is a straight body of k cells with a tip in
// the next cell at one end, pointing away from the body; from the
// tip a line (trail) runs through k further cells, turning freely
// but never crossing. A number sits in a body and gives its
// length. Every cell is body, tip or trail. Puzzles are generated
// by exact-cover search; wins are validated by exact cover against
// your marks and the clues, not by matching one hidden answer.
type Mark = '' | 'B' | 'T' | 'L';
interface Pencil { k: number; body: number[]; tip: number; dir: [number, number]; trail: number[] }
interface Puzzle { n: number; solution: Mark[]; clues: Record<number, number>; givenTips: Record<number, [number, number]>; pencils: Pencil[] }

function allPencils(n: number): Pencil[] {
  const out: Pencil[] = [];
  const kmax = n > 5 ? 3 : 2;
  const id = (r: number, c: number) => r * n + c;
  for (let k = 1; k <= kmax; k++) {
    for (const horiz of [true, false]) {
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (horiz && c + k > n) continue;
        if (!horiz && r + k > n) continue;
        const body = Array.from({ length: k }, (_, i) => (horiz ? id(r, c + i) : id(r + i, c)));
        for (const end of [0, 1]) {
          const tr = horiz ? r : end === 0 ? r - 1 : r + k;
          const tc = horiz ? (end === 0 ? c - 1 : c + k) : c;
          if (tr < 0 || tr >= n || tc < 0 || tc >= n) continue;
          const dir: [number, number] = horiz ? [0, end === 0 ? -1 : 1] : [end === 0 ? -1 : 1, 0];
          const tip = id(tr, tc);
          const blocked = new Set([...body, tip]);
          const paths = (pos: number, path: number[]): number[][] => {
            if (path.length === k) return [path];
            const pr = Math.floor(pos / n), pc = pos % n;
            const res: number[][] = [];
            for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const nr = pr + dr, nc = pc + dc;
              if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
              const q = id(nr, nc);
              if (!blocked.has(q) && !path.includes(q)) res.push(...paths(q, [...path, q]));
            }
            return res;
          };
          for (const trail of paths(tip, [])) out.push({ k, body, tip, dir, trail });
        }
      }
    }
  }
  return out;
}
const cellsOf = (p: Pencil) => [...p.body, p.tip, ...p.trail];

function generate(n: number): Puzzle {
  const pencils = allPencils(n);
  const byCell: number[][] = Array.from({ length: n * n }, () => []);
  pencils.forEach((p, i) => cellsOf(p).forEach((cell) => byCell[cell].push(i)));
  for (let attempt = 0; attempt < 60; attempt++) {
    const used = Array(n * n).fill(false);
    const sol: Pencil[] = [];
    let nodes = 0;
    const bt = (): boolean => {
      if (++nodes > 60000) return false;
      const cell = used.indexOf(false);
      if (cell === -1) return true;
      const cand = byCell[cell]
        .filter((i) => cellsOf(pencils[i]).every((x) => !used[x]))
        .sort(() => Math.random() - 0.5);
      for (const i of cand) {
        cellsOf(pencils[i]).forEach((x) => { used[x] = true; });
        sol.push(pencils[i]);
        if (bt()) return true;
        sol.pop();
        cellsOf(pencils[i]).forEach((x) => { used[x] = false; });
      }
      return false;
    };
    if (!bt()) continue;
    const solution: Mark[] = Array(n * n).fill('');
    const clues: Record<number, number> = {};
    const givenTips: Record<number, [number, number]> = {};
    for (const p of sol) {
      p.body.forEach((x) => { solution[x] = 'B'; });
      solution[p.tip] = 'T';
      p.trail.forEach((x) => { solution[x] = 'L'; });
      clues[p.body[Math.floor(p.body.length / 2)]] = p.k;
      if (Math.random() < 0.5) givenTips[p.tip] = p.dir;
    }
    return { n, solution, clues, givenTips, pencils: sol };
  }
  throw new Error('pencils generation failed');
}

function validates(puzzle: Puzzle, marks: Mark[]): boolean {
  const { n, clues, givenTips } = puzzle;
  if (marks.some((m) => m === '')) return false;
  const cand = allPencils(n).filter((p) =>
    p.body.every((x) => marks[x] === 'B' && (clues[x] === undefined || clues[x] === p.k)) &&
    marks[p.tip] === 'T' &&
    (givenTips[p.tip] === undefined || (givenTips[p.tip][0] === p.dir[0] && givenTips[p.tip][1] === p.dir[1])) &&
    p.trail.every((x) => marks[x] === 'L'));
  const byCell: number[][] = Array.from({ length: n * n }, () => []);
  cand.forEach((p, i) => cellsOf(p).forEach((cell) => byCell[cell].push(i)));
  const used = Array(n * n).fill(false);
  const bt = (): boolean => {
    const cell = used.indexOf(false);
    if (cell === -1) return true;
    for (const i of byCell[cell]) {
      if (!cellsOf(cand[i]).every((x) => !used[x])) continue;
      cellsOf(cand[i]).forEach((x) => { used[x] = true; });
      if (bt()) return true;
      cellsOf(cand[i]).forEach((x) => { used[x] = false; });
    }
    return false;
  };
  return bt();
}

const ARROW = (d: [number, number]) => (d[0] === -1 ? '▲' : d[0] === 1 ? '▼' : d[1] === -1 ? '◀' : '▶');

export default function Pencils() {
  const [size, setSize] = useState(5);
  const [puzzle, setPuzzle] = useState<Puzzle>(() => generate(5));
  const initialMarks = (p: Puzzle): Mark[] => {
    const m: Mark[] = Array(p.n * p.n).fill('');
    Object.keys(p.clues).forEach((x) => { m[Number(x)] = 'B'; });
    Object.keys(p.givenTips).forEach((x) => { m[Number(x)] = 'T'; });
    return m;
  };
  const [marks, setMarks] = useState<Mark[]>(() => initialMarks(puzzle));
  const [tool, setTool] = useState<Mark>('B');
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('✏️ Pencils! Mark every cell Body, Tip or Line. A body of length k has a tip at one end and draws a line through k more cells. Numbers give body length.');
  const { best, submit } = useHighScore('pencils');
  const solvedRef = useRef(false);
  const n = puzzle.n;
  const filled = marks.filter(Boolean).length;
  const correct = marks.filter((m, i) => m !== '' && m === puzzle.solution[i]).length;
  const solved = useMemo(() => filled === n * n && validates(puzzle, marks), [puzzle, marks, filled, n]);

  const newGame = (sz = size) => {
    const p = generate(sz);
    setSize(sz); setPuzzle(p); setMarks(initialMarks(p));
    setHints(0); setPaused(false); solvedRef.current = false;
    setMessage(`✏️ New ${sz}×${sz} Pencils — ${p.pencils.length} pencils to find. Numbers are body lengths; given tips point away from their body.`);
  };
  const apply = (next: Mark[]) => {
    setMarks(next);
    const f = next.filter(Boolean).length;
    if (f === n * n && validates(puzzle, next) && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, n * n * 20 - hints * 60);
      submit(score); sfx.win();
      setMessage(`🎉 Solved! Every pencil body, tip and line fits. Score ${score}.`);
    }
  };
  const tap = (i: number) => {
    if (paused || solved) return;
    if (puzzle.clues[i] !== undefined || puzzle.givenTips[i] !== undefined) return;
    const next = [...marks];
    next[i] = next[i] === tool ? '' : tool;
    sfx.click(); apply(next);
  };
  const hint = () => {
    if (paused || solved) return;
    const wrong = marks.map((m, i) => (m !== puzzle.solution[i] ? i : -1)).filter((i) => i >= 0);
    if (!wrong.length) return;
    const i = wrong[Math.floor(Math.random() * wrong.length)];
    const next = [...marks]; next[i] = puzzle.solution[i];
    setHints((h) => h + 1); sfx.score(); apply(next);
  };
  const check = () => {
    setMessage(filled < n * n
      ? `🔍 ${filled}/${n * n} cells marked, ${correct} match a solution. Keep going!`
      : solved ? '🎉 Every pencil fits — solved!' : `🔍 All cells marked but the pencils do not fit yet (${correct}/${n * n} match a solution).`);
    sfx.click();
  };

  useKeys((e) => {
    if (e.key === '1') setTool('B');
    if (e.key === '2') setTool('T');
    if (e.key === '3') setTool('L');
    if (e.key.toLowerCase() === 'h') hint();
    if (e.key.toLowerCase() === 'p') setPaused((p) => !p);
  }, [marks, paused, solved]);

  const cellStyle = (m: Mark) =>
    m === 'B' ? 'bg-amber-300 text-amber-950 dark:bg-amber-500' :
    m === 'T' ? 'bg-rose-300 text-rose-950 dark:bg-rose-500' :
    m === 'L' ? 'bg-sky-200 text-sky-900 dark:bg-sky-800 dark:text-sky-100' :
    'bg-white dark:bg-neutral-800';

  return (
    <div data-testid="pencils-board" data-solved={solved ? 1 : 0} data-filled={filled} data-correct={correct}
      data-size={n} data-hints={hints} data-pencils={puzzle.pencils.length}>
      <Hud items={[['Size', `${n}×${n}`], ['Pencils', puzzle.pencils.length], ['Marked', `${filled}/${n * n}`], ['Hints', hints], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={check}>Check</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newGame()}><RotateCcw size={15} /> New puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{paused ? 'Paused.' : message}</p>

      <div className="mb-3 flex flex-wrap justify-center gap-2">
        {([['B', '✏️ Body (1)'], ['T', '🔺 Tip (2)'], ['L', '〰️ Line (3)']] as [Mark, string][]).map(([t, label]) => (
          <button key={t} type="button" onClick={() => setTool(t)}
            className={tool === t ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>{label}</button>
        ))}
        <span className="mx-1 hidden sm:inline" />
        {[5, 7].map((sz) => (
          <button key={sz} type="button" onClick={() => newGame(sz)}
            className={size === sz ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>{sz}×{sz}</button>
        ))}
      </div>

      <div className="mx-auto grid w-fit gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {marks.map((m, i) => {
          const clue = puzzle.clues[i];
          const givenTip = puzzle.givenTips[i];
          return (
            <button key={i} type="button" onClick={() => tap(i)}
              aria-label={`Cell ${i + 1}${clue !== undefined ? ` clue ${clue}` : ''}${givenTip ? ' given tip' : ''} ${m || 'empty'}`}
              className={`flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-300 text-lg font-black shadow-sm dark:border-neutral-600 sm:h-12 sm:w-12 ${cellStyle(m)}`}>
              {clue !== undefined ? clue : givenTip ? ARROW(givenTip) : m === 'B' ? '✏️' : m === 'T' ? '🔺' : m === 'L' ? '•' : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Body length k → tip beyond one end → line through k more cells · lines may turn, never cross · every cell used once</p>
    </div>
  );
}
