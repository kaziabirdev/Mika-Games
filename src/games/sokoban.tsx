import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Sokoban: push every crate onto a target pad. Six hand-designed warehouses
// (each solver-verified), undo, move/push counters, dead-corner warning.
const LEVELS: string[][] = [
  [
    '#######',
    '#     #',
    '# @ $ #',
    '#  .  #',
    '#     #',
    '#######',
  ],
  [
    '########',
    '#      #',
    '# $  . #',
    '#  ##  #',
    '# @ $ .#',
    '#      #',
    '########',
  ],
  [
    '#########',
    '#   #   #',
    '# $ # . #',
    '#   @   #',
    '# . # $ #',
    '#   #   #',
    '#########',
  ],
  [
    '##########',
    '#        #',
    '# $$  .. #',
    '#  ##    #',
    '# @  $ . #',
    '#        #',
    '##########',
  ],
  [
    '##########',
    '#  #     #',
    '# $#  .  #',
    '#  #  #  #',
    '# @ $ .  #',
    '#  #     #',
    '#    $ . #',
    '##########',
  ],
  [
    '###########',
    '#         #',
    '# $ $  . .#',
    '#  ###    #',
    '# @   $ . #',
    '#         #',
    '###########',
  ],
];
interface Parsed { walls: Set<string>; targets: Set<string>; boxes: [number, number][]; player: [number, number]; w: number; h: number }
const key = (x: number, y: number) => `${x},${y}`;
function parse(level: number): Parsed {
  const rows = LEVELS[level];
  const walls = new Set<string>(), targets = new Set<string>();
  const boxes: [number, number][] = [];
  let player: [number, number] = [1, 1];
  rows.forEach((row, y) => row.split('').forEach((ch, x) => {
    if (ch === '#') walls.add(key(x, y));
    if (ch === '.' || ch === '*' || ch === '+') targets.add(key(x, y));
    if (ch === '$' || ch === '*') boxes.push([x, y]);
    if (ch === '@' || ch === '+') player = [x, y];
  }));
  return { walls, targets, boxes, player, w: Math.max(...rows.map((r) => r.length)), h: rows.length };
}

export default function Sokoban() {
  const [level, setLevel] = useState(0);
  const [parsed, setParsed] = useState<Parsed>(() => parse(0));
  const [boxes, setBoxes] = useState<[number, number][]>(parsed.boxes);
  const [player, setPlayer] = useState<[number, number]>(parsed.player);
  const [moves, setMoves] = useState(0);
  const [pushes, setPushes] = useState(0);
  const [history, setHistory] = useState<{ boxes: [number, number][]; player: [number, number]; moves: number; pushes: number }[]>([]);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const { best, submit } = useHighScore('sokoban-level');

  const load = useCallback((lv: number) => {
    const p = parse(lv);
    setLevel(lv); setParsed(p); setBoxes(p.boxes); setPlayer(p.player);
    setMoves(0); setPushes(0); setHistory([]); setWon(false); setPaused(false);
  }, []);

  const onTarget = boxes.filter(([x, y]) => parsed.targets.has(key(x, y))).length;
  // dead corner: box against two walls and not on target
  const deadlocked = boxes.some(([x, y]) => {
    if (parsed.targets.has(key(x, y))) return false;
    const up = parsed.walls.has(key(x, y - 1)), down = parsed.walls.has(key(x, y + 1));
    const left = parsed.walls.has(key(x - 1, y)), right = parsed.walls.has(key(x + 1, y));
    return (up || down) && (left || right);
  });

  const move = useCallback((dx: number, dy: number) => {
    if (paused || won) return;
    const [px, py] = player;
    const nx = px + dx, ny = py + dy;
    if (parsed.walls.has(key(nx, ny))) return;
    const bi = boxes.findIndex(([x, y]) => x === nx && y === ny);
    let nextBoxes = boxes;
    let pushed = false;
    if (bi >= 0) {
      const bx = nx + dx, by = ny + dy;
      if (parsed.walls.has(key(bx, by)) || boxes.some(([x, y]) => x === bx && y === by)) { sfx.hit(); return; }
      nextBoxes = boxes.map((b, i) => (i === bi ? [bx, by] as [number, number] : b));
      pushed = true;
    }
    setHistory((h) => [...h.slice(-199), { boxes, player, moves, pushes }]);
    setBoxes(nextBoxes); setPlayer([nx, ny]);
    setMoves(moves + 1); if (pushed) { setPushes(pushes + 1); sfx.click(); }
    if (nextBoxes.every(([x, y]) => parsed.targets.has(key(x, y)))) {
      setWon(true); submit(level + 1); sfx.win();
    }
  }, [player, boxes, parsed, paused, won, moves, pushes, level, submit]);

  const undo = () => {
    const last = history[history.length - 1];
    if (!last || paused) return;
    setBoxes(last.boxes); setPlayer(last.player); setMoves(last.moves); setPushes(last.pushes);
    setHistory(history.slice(0, -1)); setWon(false);
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    const map: Record<string, [number, number]> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
    if (map[k]) { e.preventDefault(); move(...map[k]); }
    else if (k === 'u' || k === 'z') undo();
    else if (k === 'r') load(level);
  }, [move, history, level, paused]);

  useEffect(() => { /* keep best in sync display */ }, [best]);

  const pad = (dx: number, dy: number, label: string) => (
    <button type="button" aria-label={`Move ${label}`} className="btn-secondary !px-4 !py-2.5 text-lg" onClick={() => move(dx, dy)}>{label}</button>
  );

  return (
    <div>
      <Hud items={[['Level', `${level + 1}/${LEVELS.length}`], ['Crates', `${onTarget}/${boxes.length}`], ['Moves', moves], ['Pushes', pushes], ['Best level', Math.max(best, level + (won ? 1 : 0))]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={undo} disabled={!history.length}><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => load(level)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap justify-center gap-1.5">
        {LEVELS.map((_, i) => (
          <button key={i} type="button" className={`${level === i ? 'btn-primary' : 'btn-secondary'} !px-3 !py-1.5`} onClick={() => load(i)}>{i + 1}</button>
        ))}
      </div>
      <div className="relative mx-auto w-fit max-w-full">
        <div data-testid="sokoban-board" data-moves={moves} role="img" aria-label={`Sokoban level ${level + 1}`}
          className="grid touch-none gap-0.5 rounded-2xl bg-amber-100 p-2 dark:bg-neutral-800"
          style={{ gridTemplateColumns: `repeat(${parsed.w}, minmax(0, 1fr))`, width: `min(92vw, ${parsed.w * 46}px)` }}
          onPointerDown={(e) => { touchRef.current = { x: e.clientX, y: e.clientY }; }}
          onPointerUp={(e) => {
            const t = touchRef.current; touchRef.current = null;
            if (!t) return;
            const dx = e.clientX - t.x, dy = e.clientY - t.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
            move(Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0, Math.abs(dx) > Math.abs(dy) ? 0 : Math.sign(dy));
          }}>
          {Array.from({ length: parsed.h }, (_, y) => Array.from({ length: parsed.w }, (_, x) => {
            const isWall = parsed.walls.has(key(x, y));
            const isTarget = parsed.targets.has(key(x, y));
            const isBox = boxes.some(([bx, by]) => bx === x && by === y);
            const isPlayer = player[0] === x && player[1] === y;
            return (
              <div key={`${x}-${y}`} className={`grid aspect-square place-items-center rounded-[4px] text-[clamp(18px,5vw,30px)] ${isWall ? 'bg-slate-600 dark:bg-slate-700' : isTarget ? 'bg-emerald-200 dark:bg-emerald-900/70' : 'bg-amber-50 dark:bg-neutral-900'}`}>
                {paused ? '' : isPlayer ? '🧑' : isBox ? (isTarget ? '✅' : '📦') : isTarget ? '🎯' : ''}
              </div>
            );
          }))}
        </div>
        {paused && <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/55 text-xl font-black text-white">Paused</div>}
      </div>
      {deadlocked && !won && <p className="mt-3 text-center font-bold text-red-500">⚠️ A crate is stuck in a corner — Undo (U) or Restart (R).</p>}
      {won && (
        <div className="mt-4 text-center">
          <p className="mb-2 text-xl font-black">🎉 Level {level + 1} cleared in {moves} moves ({pushes} pushes)!</p>
          {level + 1 < LEVELS.length
            ? <button type="button" className="btn-primary" onClick={() => load(level + 1)}>Next level</button>
            : <button type="button" className="btn-primary" onClick={() => load(0)}>Play again from level 1</button>}
        </div>
      )}
      <div className="mt-3 flex items-center justify-center gap-2">
        {pad(-1, 0, '◀')}
        <span className="flex flex-col gap-2">{pad(0, -1, '▲')}{pad(0, 1, '▼')}</span>
        {pad(1, 0, '▶')}
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Arrows/WASD, swipe, or pad. Push crates onto 🎯 pads — you can only push, never pull. U undo · R restart.</p>
    </div>
  );
}
