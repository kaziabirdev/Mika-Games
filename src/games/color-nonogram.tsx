import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eraser, Lightbulb, Pause, Play, RotateCcw, X } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Colour Nonogram: like a nonogram, but every clue is a run length
// PLUS its colour. Runs of the same colour need at least one blank
// between them; runs of different colours may touch directly.
const PALETTE: Record<string, { name: string; hex: string; text: string }> = {
  R: { name: 'Red', hex: '#ef4444', text: '#fff' },
  G: { name: 'Green', hex: '#22c55e', text: '#052e16' },
  B: { name: 'Blue', hex: '#3b82f6', text: '#fff' },
  Y: { name: 'Yellow', hex: '#eab308', text: '#422006' },
  P: { name: 'Pink', hex: '#ec4899', text: '#fff' },
  O: { name: 'Orange', hex: '#f97316', text: '#431407' },
  N: { name: 'Brown', hex: '#92400e', text: '#fff' },
  V: { name: 'Violet', hex: '#8b5cf6', text: '#fff' },
  W: { name: 'White', hex: '#f8fafc', text: '#334155' },
  K: { name: 'Black', hex: '#1f2937', text: '#fff' },
};
const PUZZLES: { name: string; emoji: string; rows: string[] }[] = [
  { name: 'Apple', emoji: '🍎', rows: ['...NG...', '..NGGG..', '.RRRRRR.', 'RRWRRRRR', 'RRRRRRRR', '.RRRRRR.', '.RRRRRR.', '..RR.RR.'] },
  { name: 'Tulip', emoji: '🌷', rows: ['.P.PP.P.', '.PPPPPP.', '.PPPPPP.', '..PPPP..', '...GG...', '.G.GG.G.', '..GGG...', '...GG...'] },
  { name: 'Pine Tree', emoji: '🌲', rows: ['...GG...', '..GGGG..', '.GGRGGG.', 'GGGGGGGG', '.GGRGGG.', '...NN...', '...NN...', '..NNNN..'] },
  { name: 'Butterfly', emoji: '🦋', rows: ['VV..KK..VV', 'VVV.KK.VVV', '.VVVKKVVV.', '..VVKKVV..', 'PPPPKKPPPP', '.PP.KK.PP.', '..P.KK.P..', '.PP.KK.PP.', 'PP..KK..PP', '....KK....'] },
  { name: 'Fish', emoji: '🐠', rows: ['.B........', '....BBBB..', '..BBBBBB.O', '.BWBBBBOO.', 'BBBBBBBBOO', 'BBBBBBBBOO', '.BBBBBBOO.', '..BBBBBB.O', '....BBBB..', '......B...'] },
  { name: 'House', emoji: '🏠', rows: ['....RR....', '...RRRR...', '..RRRRRR..', '.RRRRRRRR.', 'RRRRRRRRRR', '.YYYYYYYY.', '.YYBBYYNY.', '.YYBBYYNY.', '.YYYYYYNY.', '.GGGGGGGG.'] },
  { name: 'Rocket', emoji: '🚀', rows: ['....RR....', '...RRRR...', '...BYYB...', '...BYYB...', '...BBBB...', '..RBBBBR..', '.RRBBBBRR.', 'RRRBBBBRRR', '...OOOO...', '....OO....'] },
];
interface Clue { len: number; color: string }
function clues(line: string[]): Clue[] {
  // A run is a maximal block of one colour: adjacent different
  // colours form separate runs with no blank between them.
  const clean: Clue[] = []; let i = 0;
  while (i < line.length) {
    if (line[i] === '.') { i++; continue; }
    const color = line[i]; let len = 0;
    while (i < line.length && line[i] === color) { len++; i++; }
    clean.push({ len, color });
  }
  return clean.length ? clean : [{ len: 0, color: 'K' }];
}
type Cell = string; // '' empty, 'X' crossed, otherwise palette letter

export default function ColorNonogram() {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const puzzle = PUZZLES[puzzleIdx];
  const R = puzzle.rows.length, C = puzzle.rows[0].length;
  const solution = useMemo(() => puzzle.rows.map((r) => [...r]), [puzzle]);
  const colors = useMemo(() => [...new Set(puzzle.rows.join('').replace(/\./g, ''))], [puzzle]);
  const [grid, setGrid] = useState<Cell[][]>(() => solution.map((r) => r.map(() => '')));
  const [tool, setTool] = useState<string>(colors[0]);
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const [paused, setPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [message, setMessage] = useState('Paint each run in its clue colour. Same-colour runs need a blank gap — different colours may touch!');
  const [wrongCells, setWrongCells] = useState<Set<string>>(new Set());
  const painting = useRef<Cell | null>(null);
  const solvedRef = useRef(false);
  const { best, submit } = useHighScore('color-nonogram');

  const rowClues = useMemo(() => solution.map((r) => clues(r)), [solution]);
  const colClues = useMemo(() => Array.from({ length: C }, (_, c) => clues(solution.map((r) => r[c]))), [solution, C]);
  const maxRowClue = Math.max(...rowClues.map((c) => c.length));
  const maxColClue = Math.max(...colClues.map((c) => c.length));
  const correct = grid.flat().filter((v, i) => v !== '' && v !== 'X' && v === solution.flat()[i]).length;
  const target = solution.flat().filter((v) => v !== '.').length;
  const solved = grid.every((row, r) => row.every((v, c) => (solution[r][c] === '.' ? v === '' || v === 'X' : v === solution[r][c])));

  useEffect(() => {
    if (paused || solved) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, solved, puzzleIdx]);
  useEffect(() => {
    if (solved && !solvedRef.current) {
      solvedRef.current = true;
      const score = Math.max(100, (R * C) * 18 - seconds * 2 - hints * 120 - mistakes * 25);
      submit(score); sfx.win();
      setMessage(`🎉 Solved! It's a ${puzzle.name} ${puzzle.emoji} — ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}, score ${score}.`);
    }
  }, [solved]); // eslint-disable-line
  useEffect(() => {
    const up = () => { painting.current = null; };
    window.addEventListener('pointerup', up);
    return () => window.removeEventListener('pointerup', up);
  }, []);

  const load = (i: number) => {
    const p = PUZZLES[i];
    setPuzzleIdx(i);
    setGrid(p.rows.map((r) => [...r].map(() => '')));
    setTool([...new Set(p.rows.join('').replace(/\./g, ''))][0]);
    setCursor([0, 0]); setSeconds(0); setMistakes(0); setHints(0); setPaused(false);
    setWrongCells(new Set()); solvedRef.current = false;
    setMessage(`New ${p.rows.length}×${p.rows[0].length} picture — clues show run length in the run's colour.`);
    sfx.click();
  };
  const paint = (r: number, c: number, value: Cell) => {
    if (paused || solved) return;
    setCursor([r, c]);
    setWrongCells((w) => { const n = new Set(w); n.delete(`${r},${c}`); return n; });
    setGrid((prev) => {
      if (prev[r][c] === value) return prev;
      const next = prev.map((row) => [...row]);
      next[r][c] = value;
      if (value !== '' && value !== 'X') {
        if (value === solution[r][c]) sfx.click();
        else { setMistakes((m) => m + 1); sfx.hit(); }
      }
      return next;
    });
  };
  const cellDown = (r: number, c: number, e: React.PointerEvent) => {
    e.preventDefault();
    const value: Cell = e.button === 2 ? (grid[r][c] === 'X' ? '' : 'X')
      : tool === 'X' ? (grid[r][c] === 'X' ? '' : 'X')
      : tool === '' ? ''
      : grid[r][c] === tool ? '' : tool;
    painting.current = value;
    paint(r, c, value);
  };
  const hint = () => {
    if (paused || solved) return;
    const missing: [number, number][] = [];
    solution.forEach((row, r) => row.forEach((v, c) => { if (v !== '.' && grid[r][c] !== v) missing.push([r, c]); }));
    if (!missing.length) return;
    const [r, c] = missing[Math.floor(Math.random() * missing.length)];
    setHints((h) => h + 1); setSeconds((s) => s + 15);
    setMessage(`💡 Hint: row ${r + 1}, column ${c + 1} is ${PALETTE[solution[r][c]].name} (+15s).`);
    sfx.score();
    paint(r, c, solution[r][c]);
  };
  const check = () => {
    if (paused) return;
    const wrong = new Set<string>();
    grid.forEach((row, r) => row.forEach((v, c) => {
      if (v !== '' && v !== 'X' && v !== solution[r][c]) wrong.add(`${r},${c}`);
    }));
    setWrongCells(wrong);
    if (solved) setMessage(`🎉 Perfect — the ${puzzle.name} is complete!`);
    else if (wrong.size) { setMessage(`🔍 Check: ${wrong.size} painted cell${wrong.size > 1 ? 's are' : ' is'} the wrong colour (outlined red). ${correct}/${target} correct so far.`); sfx.hit(); }
    else { setMessage(`✅ Check: no wrong colours! ${correct}/${target} cells correct — keep going.`); sfx.score(); }
  };
  useKeys((e) => {
    const [r, c] = cursor;
    if (e.key.startsWith('Arrow')) e.preventDefault();
    if (e.key === 'ArrowUp') setCursor([Math.max(0, r - 1), c]);
    else if (e.key === 'ArrowDown') setCursor([Math.min(R - 1, r + 1), c]);
    else if (e.key === 'ArrowLeft') setCursor([r, Math.max(0, c - 1)]);
    else if (e.key === 'ArrowRight') setCursor([r, Math.min(C - 1, c + 1)]);
    else if (/^[1-9]$/.test(e.key) && colors[Number(e.key) - 1]) setTool(colors[Number(e.key) - 1]);
    else if (e.key === ' ') { e.preventDefault(); paint(r, c, grid[r][c] === tool ? '' : tool); }
    else if (e.key.toLowerCase() === 'x') paint(r, c, grid[r][c] === 'X' ? '' : 'X');
    else if (e.key.toLowerCase() === 'e' || e.key === 'Backspace') paint(r, c, '');
  }, [cursor, grid, tool, colors, paused, solved, R, C]); // eslint-disable-line

  const rowDone = (r: number) => grid[r].every((v, c) => (solution[r][c] === '.' ? v === '' || v === 'X' : v === solution[r][c]));
  const colDone = (c: number) => grid.every((row, r) => (solution[r][c] === '.' ? row[c] === '' || row[c] === 'X' : row[c] === solution[r][c]));
  const clueW = maxRowClue * 24 + 6;
  const cellStyle = { width: `min(42px, calc((100vw - ${clueW + 56}px) / ${C}))`, height: `min(42px, calc((100vw - ${clueW + 56}px) / ${C}))` } as React.CSSProperties;
  const clueChip = (cl: Clue, i: number) => (
    <span key={i} className="grid h-5 w-5 shrink-0 place-items-center rounded text-[12px] font-black"
      style={cl.len === 0 ? { background: 'transparent', color: 'inherit', opacity: 0.5 } : { background: PALETTE[cl.color].hex, color: PALETTE[cl.color].text, boxShadow: cl.color === 'W' ? 'inset 0 0 0 1px #94a3b8' : undefined }}>
      {cl.len}
    </span>
  );

  return (
    <div data-testid="color-nonogram-board" data-solved={solved ? 1 : 0} data-correct={correct} data-target={target} data-size={`${R}x${C}`} data-hints={hints} data-mistakes={mistakes} data-paused={paused ? 1 : 0}>
      <Hud items={[['Picture', solved ? `${puzzle.emoji} ${puzzle.name}` : `${R}×${C} ???`], ['Correct', `${correct}/${target}`], ['⏱', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Mistakes', mistakes], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={() => load(puzzleIdx)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Puzzle">
        {PUZZLES.map((p, i) => (
          <button key={p.name} type="button" className={`chip ${i === puzzleIdx ? 'chip-active' : ''}`} onClick={() => load(i)}>{i + 1} · {p.rows.length}×{p.rows[0].length}</button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Colour palette">
        {colors.map((ch, i) => (
          <button key={ch} type="button" aria-label={`Paint ${PALETTE[ch].name} (key ${i + 1})`} aria-pressed={tool === ch}
            onClick={() => { setTool(ch); sfx.click(); }}
            className={`flex items-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-sm font-bold ${tool === ch ? 'border-violet-500 ring-2 ring-violet-300' : 'border-neutral-300 dark:border-neutral-700'}`}>
            <span className="h-4 w-4 rounded-full border border-black/20" style={{ background: PALETTE[ch].hex }} />
            {PALETTE[ch].name}
          </button>
        ))}
        <button type="button" aria-pressed={tool === 'X'} onClick={() => setTool('X')} className={`chip ${tool === 'X' ? 'chip-active' : ''}`}><X size={14} /> Cross</button>
        <button type="button" aria-pressed={tool === ''} onClick={() => setTool('')} className={`chip ${tool === '' ? 'chip-active' : ''}`}><Eraser size={14} /> Erase</button>
        <button type="button" className="chip" onClick={hint}><Lightbulb size={14} /> Hint</button>
        <button type="button" className="chip" onClick={check}><Check size={14} /> Check</button>
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" role="status" aria-live="polite">{paused ? 'Paused — picture hidden.' : message}</p>
      <div className="mx-auto w-fit max-w-full select-none" onContextMenu={(e) => e.preventDefault()}>
        <div className="flex">
          <div style={{ width: clueW }} className="shrink-0" />
          {colClues.map((cl, c) => (
            <div key={c} style={{ width: cellStyle.width }} className={`flex shrink-0 flex-col items-center justify-end gap-0.5 pb-1 ${colDone(c) ? 'opacity-40' : ''}`}>
              {Array.from({ length: maxColClue - cl.length }).map((_, i) => <span key={i} className="h-5 w-5" />)}
              {cl.map(clueChip)}
            </div>
          ))}
        </div>
        {grid.map((row, r) => (
          <div key={r} className="flex items-center">
            <div className={`flex shrink-0 items-center justify-end gap-0.5 pr-1.5 ${rowDone(r) ? 'opacity-40' : ''}`} style={{ width: clueW }}>
              {rowClues[r].map(clueChip)}
            </div>
            {row.map((v, c) => (
              <button key={c} type="button" data-cell={`${r},${c}`} data-value={v}
                aria-label={`Row ${r + 1} column ${c + 1}${v === 'X' ? ' crossed' : v ? ` ${PALETTE[v].name}` : ' empty'}`}
                onPointerDown={(e) => cellDown(r, c, e)}
                onPointerEnter={() => { if (painting.current !== null) paint(r, c, painting.current); }}
                style={{ ...cellStyle, background: paused ? '#334155' : v && v !== 'X' ? PALETTE[v].hex : undefined }}
                className={`shrink-0 touch-none border text-sm font-black transition ${wrongCells.has(`${r},${c}`) ? 'border-2 border-red-500 ring-2 ring-inset ring-red-400' : 'border-neutral-300 dark:border-neutral-700'} ${cursor[0] === r && cursor[1] === c ? 'ring-2 ring-inset ring-violet-500' : ''} ${!v || v === 'X' ? ((r + c) % 2 ? 'bg-neutral-100 dark:bg-neutral-800' : 'bg-white dark:bg-neutral-900') : ''} ${c % 5 === 4 && c !== C - 1 ? 'border-r-2 border-r-neutral-400' : ''} ${r % 5 === 4 && r !== R - 1 ? 'border-b-2 border-b-neutral-400' : ''}`}>
                {!paused && v === 'X' ? <span className="text-rose-400">✕</span> : ''}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Each clue chip is a run: its number is the length, its colour is the paint. Same-colour runs need ≥1 blank between them; different colours may touch. Drag to paint, right-click crosses, keys 1–{colors.length} pick a colour, Space paints, X crosses.</p>
    </div>
  );
}
