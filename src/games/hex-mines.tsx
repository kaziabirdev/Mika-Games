import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flag, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Hex Mines: Minesweeper on a hexagonal honeycomb — every cell has up to
// 6 neighbours. First click is always safe (and opens a clearing). Flag
// mode for touch, right-click to flag, chord by clicking a satisfied number.
interface Cell { q: number; r: number; mine: boolean; open: boolean; flag: boolean; count: number }
const LEVELS = {
  Easy: { radius: 4, mines: 10 },
  Medium: { radius: 5, mines: 22 },
  Hard: { radius: 6, mines: 40 },
} as const;
type LevelName = keyof typeof LEVELS;
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;
const key = (q: number, r: number) => `${q},${r}`;

function buildBoard(radius: number): Cell[] {
  const cells: Cell[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
      cells.push({ q, r, mine: false, open: false, flag: false, count: 0 });
    }
  }
  return cells;
}
function neighbours(cells: Cell[], cell: Cell): Cell[] {
  const map = new Map(cells.map((c) => [key(c.q, c.r), c]));
  return DIRS.map(([dq, dr]) => map.get(key(cell.q + dq, cell.r + dr))).filter((c): c is Cell => !!c);
}
function plantMines(cells: Cell[], mines: number, safe: Cell): Cell[] {
  const next = cells.map((c) => ({ ...c }));
  const safeKeys = new Set([key(safe.q, safe.r), ...neighbours(next, safe).map((c) => key(c.q, c.r))]);
  const candidates = next.filter((c) => !safeKeys.has(key(c.q, c.r))).sort(() => Math.random() - 0.5);
  candidates.slice(0, mines).forEach((c) => { c.mine = true; });
  next.forEach((c) => { c.count = neighbours(next, c).filter((n) => n.mine).length; });
  return next;
}
const NUM_COLORS = ['', '#2563eb', '#16a34a', '#dc2626', '#7c3aed', '#b45309', '#0891b2'];

export default function HexMines() {
  const [level, setLevel] = useState<LevelName>('Easy');
  const [cells, setCells] = useState<Cell[]>(() => buildBoard(LEVELS.Easy.radius));
  const [started, setStarted] = useState(false);
  const [flagMode, setFlagMode] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [outcome, setOutcome] = useState<'playing' | 'won' | 'lost'>('playing');
  const [cursor, setCursor] = useState(0);
  const { best, submit } = useHighScore('hex-mines-wins');
  const winsRef = useRef(best);
  const cfg = LEVELS[level];
  const flags = cells.filter((c) => c.flag).length;
  const opened = cells.filter((c) => c.open).length;

  useEffect(() => {
    if (!started || outcome !== 'playing' || paused) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [started, outcome, paused]);

  const reset = useCallback((lv: LevelName = level) => {
    setLevel(lv);
    setCells(buildBoard(LEVELS[lv].radius));
    setStarted(false); setSeconds(0); setOutcome('playing'); setPaused(false); setCursor(0);
  }, [level]);

  const reveal = useCallback((board: Cell[], start: Cell): Cell[] => {
    const next = board.map((c) => ({ ...c }));
    const map = new Map(next.map((c) => [key(c.q, c.r), c]));
    const queue = [map.get(key(start.q, start.r))!];
    while (queue.length) {
      const cell = queue.pop()!;
      if (cell.open || cell.flag) continue;
      cell.open = true;
      if (cell.count === 0 && !cell.mine) {
        for (const [dq, dr] of DIRS) {
          const n = map.get(key(cell.q + dq, cell.r + dr));
          if (n && !n.open && !n.flag) queue.push(n);
        }
      }
    }
    return next;
  }, []);

  const checkEnd = useCallback((board: Cell[]) => {
    const safeTotal = board.filter((c) => !c.mine).length;
    const safeOpen = board.filter((c) => c.open && !c.mine).length;
    if (safeOpen === safeTotal) {
      setOutcome('won'); winsRef.current += 1; submit(winsRef.current); sfx.win();
      return board.map((c) => (c.mine ? { ...c, flag: true } : c));
    }
    return board;
  }, [submit]);

  const tap = useCallback((index: number, forceFlag = false) => {
    if (outcome !== 'playing' || paused) return;
    setCursor(index);
    let board = cells;
    let cell = board[index];
    if (!started && !forceFlag && !flagMode) {
      board = plantMines(board, cfg.mines, cell);
      cell = board[index];
      setStarted(true);
    }
    if (forceFlag || flagMode) {
      if (cell.open) return;
      setCells(board.map((c, i) => (i === index ? { ...c, flag: !c.flag } : c)));
      sfx.click();
      return;
    }
    if (cell.flag) return;
    if (cell.open) {
      // chord: if flags around equal the number, open the rest
      const around = neighbours(board, cell);
      if (cell.count > 0 && around.filter((c) => c.flag).length === cell.count) {
        let next = board;
        for (const n of around) {
          if (!n.open && !n.flag) {
            if (n.mine) {
              setOutcome('lost'); sfx.over();
              setCells(next.map((c) => (c.mine ? { ...c, open: true } : c)));
              return;
            }
            next = reveal(next, n);
          }
        }
        setCells(checkEnd(next)); sfx.click();
      }
      return;
    }
    if (cell.mine) {
      setOutcome('lost'); sfx.over();
      setCells(board.map((c) => (c.mine ? { ...c, open: true } : c)));
      return;
    }
    setCells(checkEnd(reveal(board, cell)));
    sfx.click();
  }, [cells, cfg.mines, flagMode, outcome, paused, started, reveal, checkEnd]);

  useKeys((e) => {
    if (e.key.toLowerCase() === 'f') setFlagMode((m) => !m);
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(cursor); }
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const cell = cells[cursor];
      const dirMap: Record<string, readonly [number, number]> = {
        ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
      };
      const [dq, dr] = dirMap[e.key];
      const target = cells.findIndex((c) => c.q === cell.q + dq && c.r === cell.r + dr);
      if (target >= 0) setCursor(target);
    }
  }, [cursor, cells, tap]);

  // hex layout (pointy-top axial)
  const size = cfg.radius === 4 ? 30 : cfg.radius === 5 ? 26 : 22;
  const layout = useMemo(() => cells.map((c) => ({
    x: size * Math.sqrt(3) * (c.q + c.r / 2),
    y: size * 1.5 * c.r,
  })), [cells, size]);
  const minX = Math.min(...layout.map((p) => p.x)) - size;
  const minY = Math.min(...layout.map((p) => p.y)) - size;
  const width = Math.max(...layout.map((p) => p.x)) - minX + size;
  const height = Math.max(...layout.map((p) => p.y)) - minY + size;
  const hexPoints = (cx: number, cy: number) => Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${cx + size * 0.94 * Math.cos(a)},${cy + size * 0.94 * Math.sin(a)}`;
  }).join(' ');

  return (
    <div data-testid="hex-mines-board" data-opened={opened} data-flags={flags} data-outcome={outcome} data-cells={cells.length}>
      <Hud items={[['💣 Mines', `${cfg.mines - flags} left`], ['Opened', `${opened}/${cells.length - cfg.mines}`], ['Time', `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`], ['Wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={16} /> : <Pause size={16} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className={flagMode ? 'btn-primary' : 'btn-secondary'} aria-pressed={flagMode} onClick={() => setFlagMode((m) => !m)}><Flag size={16} /> Flag {flagMode ? 'on' : 'off'} (F)</button>
        <button type="button" className="btn-primary" onClick={() => reset()}><RotateCcw size={16} /> New game</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-2" role="group" aria-label="Difficulty">
        {(Object.keys(LEVELS) as LevelName[]).map((lv) => (
          <button key={lv} type="button" aria-pressed={level === lv} onClick={() => reset(lv)} className={`chip ${level === lv ? 'chip-active' : ''}`}>{lv} · {LEVELS[lv].mines} mines</button>
        ))}
      </div>
      <p className="mb-3 text-center text-sm font-medium" role="status">
        {paused ? '⏸ Paused — board hidden.' : outcome === 'won' ? `🎉 Honeycomb cleared in ${seconds}s!` : outcome === 'lost' ? '💥 Boom! That was a mine. New game?' : started ? 'Numbers count mines in the 6 neighbouring hexes. Right-click / Flag mode to flag.' : 'Tap any hex to start — the first click is always safe.'}
      </p>
      <div className="relative mx-auto w-full max-w-xl">
        <svg viewBox={`0 0 ${width} ${height}`} className={`w-full ${paused ? 'invisible' : ''}`} role="grid" aria-label="Hex Mines board">
          {cells.map((cell, i) => {
            const cx = layout[i].x - minX, cy = layout[i].y - minY;
            return (
              <g key={key(cell.q, cell.r)}>
                <polygon points={hexPoints(cx, cy)} data-cell={i} data-open={cell.open ? 1 : 0}
                  role="button" aria-label={`Hex ${cell.q},${cell.r}${cell.open ? (cell.mine ? ' mine' : ` count ${cell.count}`) : cell.flag ? ' flagged' : ''}`}
                  onClick={() => tap(i)}
                  onContextMenu={(e) => { e.preventDefault(); tap(i, true); }}
                  className="cursor-pointer"
                  fill={cell.open ? (cell.mine ? '#ef4444' : '#e7e5e4') : (cell.q + cell.r) % 2 === 0 ? '#f59e0b' : '#fbbf24'}
                  stroke={cursor === i ? '#7c3aed' : '#92400e'} strokeWidth={cursor === i ? 3.5 : 1.6} />
                <text x={cx} y={cy + size * 0.34} textAnchor="middle" pointerEvents="none"
                  fontSize={size * 0.92} fontWeight={900}
                  fill={cell.open && !cell.mine ? NUM_COLORS[cell.count] : '#1c1917'}>
                  {cell.flag && !cell.open ? '🚩' : cell.open ? (cell.mine ? '💣' : cell.count > 0 ? cell.count : '') : ''}
                </text>
              </g>
            );
          })}
        </svg>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-xl bg-amber-100 text-5xl dark:bg-neutral-800" aria-hidden>⏸</div>}
      </div>
    </div>
  );
}
