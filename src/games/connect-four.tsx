import { useEffect, useMemo, useState } from 'react';
import { Bot, RotateCcw, Users } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const ROWS = 6, COLS = 7;
type Cell = 0 | 1 | 2; // 1 = red (you), 2 = yellow
type Board = Cell[][];

const emptyBoard = (): Board => Array.from({ length: ROWS }, () => Array(COLS).fill(0) as Cell[]);
function dropRow(b: Board, c: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (b[r][c] === 0) return r;
  return -1;
}
function winnerOf(b: Board): { winner: Cell; line: [number, number][] } {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const v = b[r][c]; if (!v) continue;
    for (const [dr, dc] of dirs) {
      const line: [number, number][] = [[r, c]];
      for (let i = 1; i < 4; i++) {
        const nr = r + dr * i, nc = c + dc * i;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || b[nr][nc] !== v) break;
        line.push([nr, nc]);
      }
      if (line.length === 4) return { winner: v, line };
    }
  }
  return { winner: 0, line: [] };
}
function scoreWindow(w: Cell[], me: Cell): number {
  const opp: Cell = me === 1 ? 2 : 1;
  const mine = w.filter((v) => v === me).length;
  const theirs = w.filter((v) => v === opp).length;
  const empty = w.filter((v) => v === 0).length;
  if (mine === 4) return 100000;
  if (theirs === 4) return -100000;
  let s = 0;
  if (mine === 3 && empty === 1) s += 120;
  if (mine === 2 && empty === 2) s += 14;
  if (theirs === 3 && empty === 1) s -= 110;
  if (theirs === 2 && empty === 2) s -= 10;
  return s;
}
function evaluate(b: Board, me: Cell): number {
  let s = 0;
  for (let r = 0; r < ROWS; r++) if (b[r][3] === me) s += 8;
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const [dr, dc] of dirs) {
    const w: Cell[] = [];
    for (let i = 0; i < 4; i++) {
      const nr = r + dr * i, nc = c + dc * i;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) { w.length = 0; break; }
      w.push(b[nr][nc]);
    }
    if (w.length === 4) s += scoreWindow(w, me);
  }
  return s;
}
function minimax(b: Board, depth: number, alpha: number, beta: number, maximizing: boolean): number {
  const { winner } = winnerOf(b);
  if (winner === 2) return 1000000 + depth;
  if (winner === 1) return -1000000 - depth;
  const cols = [3, 2, 4, 1, 5, 0, 6].filter((c) => dropRow(b, c) >= 0);
  if (depth === 0 || cols.length === 0) return evaluate(b, 2);
  if (maximizing) {
    let best = -Infinity;
    for (const c of cols) {
      const r = dropRow(b, c); b[r][c] = 2;
      best = Math.max(best, minimax(b, depth - 1, alpha, beta, false));
      b[r][c] = 0; alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const c of cols) {
    const r = dropRow(b, c); b[r][c] = 1;
    best = Math.min(best, minimax(b, depth - 1, alpha, beta, true));
    b[r][c] = 0; beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}
function aiColumn(b: Board, difficulty: string): number {
  const cols = [3, 2, 4, 1, 5, 0, 6].filter((c) => dropRow(b, c) >= 0);
  if (difficulty === 'Easy' && Math.random() < 0.6) return cols[Math.floor(Math.random() * cols.length)];
  const depth = difficulty === 'Easy' ? 2 : difficulty === 'Medium' ? 4 : 6;
  let best = -Infinity, chosen = cols[0];
  const copy = b.map((r) => [...r]) as Board;
  for (const c of cols) {
    const r = dropRow(copy, c); copy[r][c] = 2;
    const s = minimax(copy, depth - 1, -Infinity, Infinity, false) + Math.random() * 4;
    copy[r][c] = 0;
    if (s > best) { best = s; chosen = c; }
  }
  return chosen;
}

export default function ConnectFour() {
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [turn, setTurn] = useState<Cell>(1);
  const [mode, setMode] = useState<'cpu' | '2p'>('cpu');
  const [difficulty, setDifficulty] = useState('Medium');
  const [hover, setHover] = useState<number | null>(null);
  const [lastDrop, setLastDrop] = useState<[number, number] | null>(null);
  const [tally, setTally] = useState({ red: 0, yellow: 0, draws: 0 });
  const { best, submit } = useHighScore('connect-four-wins');
  const { winner, line } = useMemo(() => winnerOf(board), [board]);
  const full = board[0].every((v) => v !== 0);
  const over = winner !== 0 || full;
  const humanTurn = mode === '2p' || turn === 1;

  useEffect(() => {
    if (!over) return;
    sfx.win();
    setTally((t) => {
      const next = winner === 1 ? { ...t, red: t.red + 1 } : winner === 2 ? { ...t, yellow: t.yellow + 1 } : { ...t, draws: t.draws + 1 };
      if (mode === 'cpu') submit(next.red);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const place = (b: Board, c: number, who: Cell) => {
    const r = dropRow(b, c);
    if (r < 0) return;
    const next = b.map((row) => [...row]) as Board;
    next[r][c] = who;
    setBoard(next); setLastDrop([r, c]);
    sfx.click();
    if (!winnerOf(next).winner && next[0].some((v) => v === 0)) setTurn(who === 1 ? 2 : 1);
  };

  useEffect(() => {
    if (mode !== 'cpu' || turn !== 2 || over) return;
    const t = setTimeout(() => place(board, aiColumn(board, difficulty), 2), 520);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, turn, over]);

  const clickCol = (c: number) => { if (!over && humanTurn) place(board, c, turn); };
  const restart = () => { setBoard(emptyBoard()); setTurn(1); setLastDrop(null); };
  const status = over
    ? winner === 0 ? '🤝 Draw!'
      : mode === 'cpu' ? (winner === 1 ? '🏆 You win!' : 'Computer wins')
      : winner === 1 ? '🏆 Red wins!' : '🏆 Yellow wins!'
    : mode === 'cpu' ? (turn === 1 ? 'Your turn (Red)' : 'Computer thinking…')
    : turn === 1 ? 'Red to move' : 'Yellow to move';
  const inLine = (r: number, c: number) => line.some(([lr, lc]) => lr === r && lc === c);

  return (
    <div>
      <Hud items={[['Status', status], ['Wins', `${tally.red}–${tally.yellow}`], ['Draws', tally.draws], ['Best wins', best]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Mode">
        <button type="button" className={`chip ${mode === 'cpu' ? 'chip-active' : ''}`} onClick={() => { setMode('cpu'); restart(); }}><Bot size={15} /> vs Computer</button>
        <button type="button" className={`chip ${mode === '2p' ? 'chip-active' : ''}`} onClick={() => { setMode('2p'); restart(); }}><Users size={15} /> 2 Players</button>
        {mode === 'cpu' && ['Easy', 'Medium', 'Hard'].map((d) => (
          <button key={d} type="button" className={`chip ${difficulty === d ? 'chip-active' : ''}`} onClick={() => setDifficulty(d)}>{d}</button>
        ))}
      </div>
      <div className="mx-auto w-full max-w-[560px]">
        {/* Drop preview row */}
        <div className="grid grid-cols-7 px-3" aria-hidden>
          {Array.from({ length: COLS }, (_, c) => (
            <div key={c} className="grid aspect-square place-items-center">
              {hover === c && !over && humanTurn && dropRow(board, c) >= 0 && (
                <span className={`h-4/5 w-4/5 animate-bounce rounded-full shadow ${turn === 1 ? 'bg-gradient-to-br from-rose-400 to-red-600' : 'bg-gradient-to-br from-yellow-300 to-amber-500'}`} />
              )}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5 rounded-3xl bg-gradient-to-b from-blue-600 to-blue-800 p-3 shadow-xl" data-testid="connect-board" role="grid" aria-label="Connect Four board"
          onMouseLeave={() => setHover(null)}>
          {board.map((row, r) => row.map((v, c) => (
            <button key={`${r}-${c}`} type="button" data-col={c} data-cell={`${r},${c}`}
              aria-label={`Column ${c + 1}${v ? `, ${v === 1 ? 'red' : 'yellow'} disc` : ''}`}
              onClick={() => clickCol(c)} onMouseEnter={() => setHover(c)}
              className="relative aspect-square rounded-full bg-blue-950/70 shadow-inner">
              {v !== 0 && (
                <span className={`absolute inset-[4%] rounded-full shadow-md ${v === 1 ? 'bg-gradient-to-br from-rose-400 to-red-600' : 'bg-gradient-to-br from-yellow-300 to-amber-500'} ${inLine(r, c) ? 'ring-4 ring-emerald-300' : ''} ${lastDrop?.[0] === r && lastDrop?.[1] === c ? 'animate-[c4drop_.35s_ease-in]' : ''}`} />
              )}
            </button>
          )))}
        </div>
        <style>{'@keyframes c4drop{from{transform:translateY(-260%)}60%{transform:translateY(4%)}to{transform:none}}'}</style>
        <div className="mt-3 grid grid-cols-7 gap-1.5 px-3">
          {Array.from({ length: COLS }, (_, c) => (
            <button key={c} type="button" className="btn-secondary !px-0 !py-2 text-xs" aria-label={`Drop in column ${c + 1}`}
              disabled={over || !humanTurn || dropRow(board, c) < 0} onClick={() => clickCol(c)}>⬇ {c + 1}</button>
          ))}
        </div>
        <p className="mt-3 text-center text-sm opacity-70">Drop discs into columns — first to connect four horizontally, vertically or diagonally wins.</p>
      </div>
    </div>
  );
}
