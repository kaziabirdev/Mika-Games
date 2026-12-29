import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

type Board = number[][];
const empty = (): Board => Array.from({ length: 4 }, () => [0, 0, 0, 0]);
function spawn(b: Board): Board {
  const cells: [number, number][] = [];
  b.forEach((row, y) => row.forEach((v, x) => { if (!v) cells.push([x, y]); }));
  if (!cells.length) return b;
  const [x, y] = cells[Math.floor(Math.random() * cells.length)];
  const next = b.map((r) => [...r]); next[y][x] = Math.random() < 0.9 ? 2 : 4; return next;
}
function slideRow(row: number[]): { row: number[]; gained: number } {
  const vals = row.filter(Boolean); const out: number[] = []; let gained = 0;
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] === vals[i + 1]) { out.push(vals[i] * 2); gained += vals[i] * 2; i++; }
    else out.push(vals[i]);
  }
  while (out.length < 4) out.push(0);
  return { row: out, gained };
}
function move(b: Board, dir: 'left' | 'right' | 'up' | 'down'): { board: Board; gained: number; moved: boolean } {
  let gained = 0;
  const rot = (m: Board) => m[0].map((_, i) => m.map((r) => r[i]).reverse()); // clockwise
  let m = b.map((r) => [...r]);
  const turns = dir === 'left' ? 0 : dir === 'down' ? 1 : dir === 'right' ? 2 : 3;
  for (let i = 0; i < turns; i++) m = rot(m);
  m = m.map((row) => { const s = slideRow(row); gained += s.gained; return s.row; });
  for (let i = 0; i < (4 - turns) % 4; i++) m = rot(m);
  const moved = JSON.stringify(m) !== JSON.stringify(b);
  return { board: m, gained, moved };
}
function canMove(b: Board): boolean {
  return (['left', 'right', 'up', 'down'] as const).some((d) => move(b, d).moved);
}
const TILE: Record<number, string> = {
  2: 'bg-amber-100 text-amber-900', 4: 'bg-amber-200 text-amber-900', 8: 'bg-orange-300 text-white',
  16: 'bg-orange-400 text-white', 32: 'bg-orange-500 text-white', 64: 'bg-red-500 text-white',
  128: 'bg-yellow-400 text-white', 256: 'bg-yellow-500 text-white', 512: 'bg-lime-500 text-white',
  1024: 'bg-emerald-500 text-white', 2048: 'bg-violet-600 text-white',
};

export default function Game2048() {
  const [board, setBoard] = useState<Board>(() => spawn(spawn(empty())));
  const [score, setScore] = useState(0);
  const [won, setWon] = useState(false);
  const [keepGoing, setKeepGoing] = useState(false);
  const history = useRef<{ board: Board; score: number }[]>([]);
  const { best, submit } = useHighScore('game-2048');
  const over = !canMove(board);
  const showWin = won && !keepGoing;

  const doMove = useCallback((dir: 'left' | 'right' | 'up' | 'down') => {
    setBoard((b) => {
      const { board: next, gained, moved } = move(b, dir);
      if (!moved) return b;
      history.current.push({ board: b, score });
      if (history.current.length > 30) history.current.shift();
      const withTile = spawn(next);
      setScore((s) => { const ns = s + gained; submit(ns); return ns; });
      if (gained) sfx.score(); else sfx.click();
      if (withTile.flat().includes(2048)) setWon(true);
      if (!canMove(withTile)) sfx.over();
      return withTile;
    });
  }, [score, submit]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const map: Record<string, 'left' | 'right' | 'up' | 'down'> = { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down' };
      const d = map[e.key.toLowerCase()];
      if (d) { e.preventDefault(); doMove(d); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [doMove]);

  const restart = () => { setBoard(spawn(spawn(empty()))); setScore(0); setWon(false); setKeepGoing(false); history.current = []; };
  const undo = () => {
    const prev = history.current.pop();
    if (prev) { setBoard(prev.board); setScore(prev.score); }
  };
  const touch = useRef<{ x: number; y: number } | null>(null);

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)]]}>
        <button type="button" className="btn-secondary" onClick={undo} disabled={!history.current.length}><Undo2 size={16} /> Undo</button>
        <button type="button" className="btn-primary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[440px]">
        <div data-board className="grid grid-cols-4 gap-2.5 rounded-2xl bg-amber-900/80 p-2.5 dark:bg-neutral-800"
          onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchEnd={(e) => {
            if (!touch.current) return;
            const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y;
            if (Math.hypot(dx, dy) > 24) doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
            touch.current = null;
          }}>
          {board.flat().map((v, i) => (
            <div key={i} data-tile={v || undefined} className={`grid aspect-square place-items-center rounded-xl text-2xl font-black transition-all sm:text-3xl ${v ? TILE[v] || 'bg-violet-700 text-white' : 'bg-white/15'}`}>
              {v || ''}
            </div>
          ))}
        </div>
        {(over || showWin) && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">{showWin ? '🎉 You made 2048!' : 'Game over'}</p>
              <p className="mt-1 opacity-85">Score {score}{score >= best && score > 0 ? ' · 🏆 New best!' : ''}</p>
              <div className="mt-4 flex justify-center gap-2">
                {showWin && <button type="button" className="btn-secondary" onClick={() => setKeepGoing(true)}>Keep going</button>}
                <button type="button" className="btn-primary" onClick={restart}><RotateCcw size={16} /> Play again</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="mt-4 text-center text-sm opacity-60">Arrow keys / WASD / swipe to slide tiles. Merge equal tiles to double them.</p>
    </div>
  );
}
