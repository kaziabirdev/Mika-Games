import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Users, Bot } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx } from '../lib/game';

type Mark = 'X' | 'O' | null;
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function winnerOf(b: Mark[]): { mark: Mark; line: number[] } {
  for (const line of LINES) {
    const [a, c, d] = line;
    if (b[a] && b[a] === b[c] && b[a] === b[d]) return { mark: b[a], line };
  }
  return { mark: null, line: [] };
}
function minimax(b: Mark[], isMax: boolean, depth: number): number {
  const w = winnerOf(b).mark;
  if (w === 'O') return 10 - depth;
  if (w === 'X') return depth - 10;
  if (b.every(Boolean)) return 0;
  let best = isMax ? -Infinity : Infinity;
  b.forEach((v, i) => {
    if (!v) {
      b[i] = isMax ? 'O' : 'X';
      const s = minimax(b, !isMax, depth + 1);
      b[i] = null;
      best = isMax ? Math.max(best, s) : Math.min(best, s);
    }
  });
  return best;
}
function bestMove(b: Mark[]): number {
  let best = -Infinity, move = -1;
  b.forEach((v, i) => {
    if (!v) { b[i] = 'O'; const s = minimax(b, false, 0); b[i] = null; if (s > best) { best = s; move = i; } }
  });
  return move;
}

export default function TicTacToe() {
  const [board, setBoard] = useState<Mark[]>(Array(9).fill(null));
  const [mode, setMode] = useState<'cpu' | '2p'>('cpu');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [tally, setTally] = useState({ X: 0, O: 0, draws: 0 });
  const { mark: winMark, line: winLine } = useMemo(() => winnerOf(board), [board]);
  const draw = !winMark && board.every(Boolean);
  const over = !!winMark || draw;

  useEffect(() => {
    if (mode !== 'cpu' || turn !== 'O' || over) return;
    const t = setTimeout(() => {
      const empties = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
      let move: number;
      const r = Math.random();
      if (difficulty === 'Easy' && r < 0.75) move = empties[Math.floor(Math.random() * empties.length)];
      else if (difficulty === 'Medium' && r < 0.35) move = empties[Math.floor(Math.random() * empties.length)];
      else move = bestMove([...board]);
      place(move, 'O');
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, turn, board, over, difficulty]);

  const place = (i: number, mark: 'X' | 'O') => {
    if (board[i] || over) return;
    const next = [...board]; next[i] = mark;
    setBoard(next); sfx.click();
    const w = winnerOf(next).mark;
    if (w) { setTally((t) => ({ ...t, [w]: t[w] + 1 })); if (mode === '2p' || w === 'X') sfx.win(); else sfx.over(); }
    else if (next.every(Boolean)) setTally((t) => ({ ...t, draws: t.draws + 1 }));
    else setTurn(mark === 'X' ? 'O' : 'X');
  };
  const click = (i: number) => {
    if (over || board[i]) return;
    if (mode === 'cpu' && turn !== 'X') return;
    place(i, turn);
  };
  const restart = () => { setBoard(Array(9).fill(null)); setTurn('X'); };

  const status = winMark
    ? mode === 'cpu' ? (winMark === 'X' ? '🎉 You win!' : '🤖 Computer wins') : `🎉 ${winMark} wins!`
    : draw ? "🤝 It's a draw"
    : mode === 'cpu' ? (turn === 'X' ? 'Your turn (✕)' : 'Computer thinking…') : `${turn === 'X' ? '✕' : '◯'} to play`;

  return (
    <div>
      <Hud items={[['✕ Wins', tally.X], ['◯ Wins', tally.O], ['Draws', tally.draws]]}>
        <button type="button" className="btn-primary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap justify-center gap-2">
        <button type="button" aria-pressed={mode === 'cpu'} onClick={() => { setMode('cpu'); restart(); }} className={`chip ${mode === 'cpu' ? 'chip-active' : ''}`}><Bot size={15} /> Vs Computer</button>
        <button type="button" aria-pressed={mode === '2p'} onClick={() => { setMode('2p'); restart(); }} className={`chip ${mode === '2p' ? 'chip-active' : ''}`}><Users size={15} /> 2 Players</button>
        {mode === 'cpu' && (['Easy', 'Medium', 'Hard'] as const).map((d) => (
          <button key={d} type="button" aria-pressed={difficulty === d} onClick={() => setDifficulty(d)} className={`chip ${difficulty === d ? 'chip-active' : ''}`}>{d}</button>
        ))}
      </div>
      <p className="mb-4 text-center text-lg font-bold" role="status">{status}</p>
      <div className="mx-auto grid w-full max-w-[380px] grid-cols-3 gap-2.5" role="grid" aria-label="Tic-Tac-Toe board">
        {board.map((v, i) => (
          <button key={i} type="button" data-cell aria-label={v ? `Cell ${i + 1}: ${v}` : `Cell ${i + 1}: empty`} onClick={() => click(i)}
            className={`grid aspect-square place-items-center rounded-2xl text-5xl font-black shadow-sm transition ${
              winLine.includes(i) ? 'bg-emerald-400 text-white scale-[1.03]'
              : 'bg-neutral-100 hover:bg-violet-100 dark:bg-neutral-800 dark:hover:bg-violet-900/50'} ${v === 'X' ? 'text-violet-600 dark:text-violet-400' : 'text-pink-500'} ${winLine.includes(i) ? '!text-white' : ''}`}>
            {v === 'X' ? '✕' : v === 'O' ? '◯' : ''}
          </button>
        ))}
      </div>
      {over && <div className="mt-5 text-center"><button type="button" className="btn-primary" onClick={restart}><RotateCcw size={16} /> Play again</button></div>}
    </div>
  );
}
