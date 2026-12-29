import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bomb, Flag, RotateCcw, Timer } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const LEVELS = {
  Beginner: { w: 9, h: 9, mines: 10 },
  Intermediate: { w: 16, h: 16, mines: 40 },
  Expert: { w: 24, h: 16, mines: 80 },
} as const;
type LevelName = keyof typeof LEVELS;
interface Cell { mine: boolean; open: boolean; flag: boolean; n: number; }

function build(level: LevelName, safe: number): Cell[] {
  const { w, h, mines } = LEVELS[level];
  const cells: Cell[] = Array.from({ length: w * h }, () => ({ mine: false, open: false, flag: false, n: 0 }));
  const banned = new Set([safe, ...neighbors(safe, w, h)]);
  let placed = 0;
  while (placed < mines) {
    const i = Math.floor(Math.random() * cells.length);
    if (!cells[i].mine && !banned.has(i)) { cells[i].mine = true; placed++; }
  }
  cells.forEach((c, i) => { c.n = neighbors(i, w, h).filter((j) => cells[j].mine).length; });
  return cells;
}
function neighbors(i: number, w: number, h: number): number[] {
  const x = i % w, y = Math.floor(i / w); const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < w && ny < h) out.push(ny * w + nx);
  }
  return out;
}
const NUM_COLOR = ['', 'text-blue-600', 'text-green-600', 'text-red-500', 'text-indigo-700', 'text-amber-700', 'text-teal-600', 'text-neutral-800 dark:text-neutral-100', 'text-neutral-500'];

export default function Minesweeper() {
  const [level, setLevel] = useState<LevelName>('Beginner');
  const { w, h, mines } = LEVELS[level];
  const [cells, setCells] = useState<Cell[] | null>(null); // null until first click (safe start)
  const [status, setStatus] = useState<'ready' | 'playing' | 'won' | 'lost'>('ready');
  const [flagMode, setFlagMode] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const { best, submit } = useHighScore('minesweeper-wins');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (status === 'playing') timer.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer.current);
  }, [status]);

  const restart = useCallback((lv: LevelName = level) => {
    setLevel(lv); setCells(null); setStatus('ready'); setSeconds(0);
  }, [level]);

  const flags = cells?.filter((c) => c.flag).length || 0;
  const opened = cells?.filter((c) => c.open).length || 0;

  const reveal = (start: number, board: Cell[]): Cell[] => {
    const next = board.map((c) => ({ ...c }));
    const stack = [start];
    while (stack.length) {
      const i = stack.pop()!;
      if (next[i].open || next[i].flag) continue;
      next[i].open = true;
      if (next[i].n === 0 && !next[i].mine) stack.push(...neighbors(i, w, h));
    }
    return next;
  };

  const click = (i: number) => {
    if (status === 'won' || status === 'lost') return;
    if (flagMode) { toggleFlag(i); return; }
    let board = cells;
    if (!board) { board = build(level, i); setStatus('playing'); }
    if (board[i].flag || board[i].open) return;
    if (board[i].mine) {
      setCells(board.map((c) => ({ ...c, open: c.open || c.mine })));
      setStatus('lost'); sfx.over(); return;
    }
    const next = reveal(i, board);
    setCells(next); sfx.click();
    if (next.filter((c) => c.open).length === w * h - mines) {
      setStatus('won'); submit(best + 1); sfx.win();
    }
  };
  const toggleFlag = (i: number) => {
    if (!cells || status === 'won' || status === 'lost' || cells[i].open) return;
    setCells(cells.map((c, j) => (j === i ? { ...c, flag: !c.flag } : c)));
    sfx.click();
  };
  const display = useMemo(() => cells || Array.from({ length: w * h }, () => ({ mine: false, open: false, flag: false, n: 0 })), [cells, w, h]);

  return (
    <div>
      <Hud items={[['Mines left', mines - flags], ['Time', `${seconds}s`], ['Wins', best]]}>
        <button type="button" className={flagMode ? 'btn-primary' : 'btn-secondary'} aria-pressed={flagMode} onClick={() => setFlagMode((v) => !v)}><Flag size={16} /> Flag mode</button>
        <button type="button" className="btn-primary" onClick={() => restart()}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap justify-center gap-2" role="group" aria-label="Difficulty">
        {(Object.keys(LEVELS) as LevelName[]).map((lv) => (
          <button key={lv} type="button" aria-pressed={level === lv} onClick={() => restart(lv)} className={`chip ${level === lv ? 'chip-active' : ''}`}>
            {lv} {LEVELS[lv].w}×{LEVELS[lv].h} · {LEVELS[lv].mines}💣
          </button>
        ))}
      </div>
      <div className="relative mx-auto w-fit max-w-full overflow-x-auto">
        <div className="grid gap-1 rounded-2xl bg-neutral-300 p-2 dark:bg-neutral-800" style={{ gridTemplateColumns: `repeat(${w}, minmax(0,1fr))`, width: `min(92vw, ${w * 38}px)` }} role="grid" aria-label="Minesweeper board">
          {display.map((c, i) => (
            <button key={i} type="button" data-cell={c.open ? 'open' : 'closed'} aria-label={c.open ? (c.mine ? 'Mine' : `${c.n} neighbouring mines`) : c.flag ? 'Flagged cell' : 'Hidden cell'}
              onClick={() => click(i)}
              onContextMenu={(e) => { e.preventDefault(); toggleFlag(i); }}
              className={`grid aspect-square place-items-center rounded-md text-sm font-black transition sm:text-base ${
                c.open
                  ? c.mine ? 'bg-red-500 text-white' : `bg-neutral-100 dark:bg-neutral-900 ${NUM_COLOR[c.n]}`
                  : 'bg-gradient-to-br from-violet-400 to-violet-600 text-white shadow-sm hover:brightness-110 active:scale-95'}`}>
              {c.open ? (c.mine ? '💣' : c.n || '') : c.flag ? '🚩' : ''}
            </button>
          ))}
        </div>
        {(status === 'won' || status === 'lost') && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'won' ? '🎉 You win!' : '💥 Boom! Game over'}</p>
              <p className="mt-1 inline-flex items-center gap-1 opacity-85"><Timer size={15} /> {seconds}s · {opened} cells opened</p>
              <div><button type="button" className="btn-primary mt-4" onClick={() => restart()}><RotateCcw size={16} /> Play again</button></div>
            </div>
          </div>
        )}
      </div>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-sm opacity-60"><Bomb size={15} /> First click is always safe. Right-click or Flag mode to mark mines.</p>
    </div>
  );
}
