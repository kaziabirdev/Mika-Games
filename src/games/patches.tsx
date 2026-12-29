import { useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Patches (LinkedIn-style): divide the 6×6 board into rectangles. Each
// numbered clue belongs to exactly one rectangle whose area equals the
// number; the symbol hints its shape (■ square, ▮ tall, ▬ wide, ✦ any).
const N = 6;
interface Rect { r: number; c: number; h: number; w: number }
interface Clue { cell: number; area: number; shape: 'square' | 'tall' | 'wide' | 'any'; rect: Rect }
interface Puzzle { clues: Clue[] }
const COLORS = ['#fca5a5', '#fdba74', '#fcd34d', '#bef264', '#6ee7b7', '#67e8f9', '#93c5fd', '#c4b5fd', '#f0abfc', '#fda4af', '#a5b4fc', '#5eead4'];
function generate(): Puzzle {
  // recursive guillotine partition into rectangles of area 2..9
  const rects: Rect[] = [];
  const split = (r: number, c: number, h: number, w: number) => {
    const area = h * w;
    if (area <= 4 || (area <= 9 && Math.random() < 0.55)) { rects.push({ r, c, h, w }); return; }
    if (w >= h && w > 1) {
      const cut = 1 + Math.floor(Math.random() * (w - 1));
      split(r, c, h, cut); split(r, c + cut, h, w - cut);
    } else if (h > 1) {
      const cut = 1 + Math.floor(Math.random() * (h - 1));
      split(r, c, cut, w); split(r + cut, c, h - cut, w);
    } else rects.push({ r, c, h, w });
  };
  split(0, 0, N, N);
  const clues = rects.map((rect) => {
    const cell = (rect.r + Math.floor(Math.random() * rect.h)) * N + rect.c + Math.floor(Math.random() * rect.w);
    const shape: Clue['shape'] = Math.random() < 0.22 ? 'any' : rect.h === rect.w ? 'square' : rect.h > rect.w ? 'tall' : 'wide';
    return { cell, area: rect.h * rect.w, shape, rect };
  });
  return { clues };
}
const shapeIcon = (s: Clue['shape']) => (s === 'square' ? '■' : s === 'tall' ? '▮' : s === 'wide' ? '▬' : '✦');
const shapeOk = (s: Clue['shape'], h: number, w: number) =>
  s === 'any' || (s === 'square' && h === w) || (s === 'tall' && h > w) || (s === 'wide' && w > h);

export default function Patches() {
  const [puzzle, setPuzzle] = useState<Puzzle>(generate);
  const [placed, setPlaced] = useState<(Rect | null)[]>(() => puzzle.clues.map(() => null));
  const [sel, setSel] = useState<number | null>(null);
  const [corner, setCorner] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [hints, setHints] = useState(0);
  const [msg, setMsg] = useState('Tap a clue, then tap two opposite corners of its rectangle. Area must match the number!');
  const started = useRef(Date.now());
  const { best, submit } = useHighScore('patches');
  const owner = useMemo(() => {
    const o = Array(N * N).fill(-1);
    placed.forEach((rect, idx) => {
      if (!rect) return;
      for (let r = rect.r; r < rect.r + rect.h; r++) for (let c = rect.c; c < rect.c + rect.w; c++) o[r * N + c] = idx;
    });
    return o;
  }, [placed]);
  const covered = owner.filter((v) => v >= 0).length;
  const won = covered === N * N && placed.every(Boolean);
  const newGame = () => {
    const p = generate();
    setPuzzle(p); setPlaced(p.clues.map(() => null)); setSel(null); setCorner(null);
    setHints(0); setPaused(false); started.current = Date.now();
    setMsg('New board! ■ square · ▮ tall · ▬ wide · ✦ any shape.');
  };
  const tryPlace = (idx: number, a: number, b: number) => {
    const r1 = Math.min(Math.floor(a / N), Math.floor(b / N)), r2 = Math.max(Math.floor(a / N), Math.floor(b / N));
    const c1 = Math.min(a % N, b % N), c2 = Math.max(a % N, b % N);
    const rect: Rect = { r: r1, c: c1, h: r2 - r1 + 1, w: c2 - c1 + 1 };
    const clue = puzzle.clues[idx];
    const contains = (cell: number) => {
      const r = Math.floor(cell / N), c = cell % N;
      return r >= rect.r && r < rect.r + rect.h && c >= rect.c && c < rect.c + rect.w;
    };
    if (!contains(clue.cell)) { setMsg('⚠️ The rectangle must contain its own clue.'); sfx.hit(); return; }
    if (puzzle.clues.some((cl, k) => k !== idx && contains(cl.cell))) { setMsg('⚠️ That rectangle swallows another clue — not allowed.'); sfx.hit(); return; }
    if (rect.h * rect.w !== clue.area) { setMsg(`⚠️ Area is ${rect.h * rect.w}, clue needs ${clue.area}.`); sfx.hit(); return; }
    if (!shapeOk(clue.shape, rect.h, rect.w)) { setMsg(`⚠️ Shape must be ${clue.shape} ${shapeIcon(clue.shape)}.`); sfx.hit(); return; }
    const next = placed.map((p, k) => {
      if (k === idx) return rect;
      if (!p) return p;
      const overlap = !(p.r + p.h <= rect.r || rect.r + rect.h <= p.r || p.c + p.w <= rect.c || rect.c + rect.w <= p.c);
      return overlap ? null : p;
    });
    setPlaced(next); setSel(null); setCorner(null); sfx.click();
    const cov = next.reduce((sum, p) => sum + (p ? p.h * p.w : 0), 0);
    if (cov === N * N && next.every(Boolean)) {
      submit(Math.max(100, 900 - hints * 90)); sfx.win();
      setMsg(`🎉 Board perfectly patched in ${Math.round((Date.now() - started.current) / 1000)}s!`);
    } else setMsg(`Placed! ${cov}/36 cells covered.`);
  };
  const tap = (i: number) => {
    if (paused || won) return;
    const clueIdx = puzzle.clues.findIndex((cl) => cl.cell === i);
    if (sel === null) {
      if (clueIdx >= 0) { setSel(clueIdx); setCorner(null); sfx.click(); setMsg(`Clue ${puzzle.clues[clueIdx].area} ${shapeIcon(puzzle.clues[clueIdx].shape)} selected — tap two opposite corners.`); }
      else if (owner[i] >= 0) { setSel(owner[i]); setCorner(null); setMsg('Patch selected — tap two corners to redraw it, or tap its clue to clear.'); }
      return;
    }
    if (clueIdx === sel && corner === null) {
      const next = [...placed]; next[sel] = null; setPlaced(next); setSel(null); setMsg('Patch cleared.');
      return;
    }
    if (corner === null) { setCorner(i); sfx.click(); return; }
    tryPlace(sel, corner, i);
  };
  const hint = () => {
    if (won || paused) return;
    const idx = placed.findIndex((p, k) => !p || p.r !== puzzle.clues[k].rect.r || p.c !== puzzle.clues[k].rect.c || p.h !== puzzle.clues[k].rect.h || p.w !== puzzle.clues[k].rect.w);
    if (idx < 0) return;
    const rect = puzzle.clues[idx].rect;
    const next = placed.map((p, k) => {
      if (k === idx) return rect;
      if (!p) return p;
      const overlap = !(p.r + p.h <= rect.r || rect.r + rect.h <= p.r || p.c + p.w <= rect.c || rect.c + rect.w <= p.c);
      return overlap ? null : p;
    });
    setPlaced(next); setHints((h) => h + 1); setSel(null); setCorner(null); sfx.click();
    setMsg('Hint patch placed (−90).');
    const cov = next.reduce((sum, p) => sum + (p ? p.h * p.w : 0), 0);
    if (cov === N * N && next.every(Boolean)) { submit(Math.max(100, 900 - (hints + 1) * 90)); sfx.win(); setMsg('🎉 Board perfectly patched!'); }
  };
  return (
    <div data-testid="patches-board" data-covered={covered} data-won={won ? 1 : 0} data-clues={puzzle.clues.length}>
      <Hud items={[['Covered', `${covered}/36`], ['Patches', `${placed.filter(Boolean).length}/${puzzle.clues.length}`], ['Hints', hints], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={newGame}><RotateCcw size={15} /> New board</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto grid w-full max-w-[440px] grid-cols-6 gap-1">
        {Array.from({ length: N * N }, (_, i) => {
          const clueIdx = puzzle.clues.findIndex((cl) => cl.cell === i);
          const own = owner[i];
          return (
            <button key={i} type="button" data-cell={i}
              aria-label={`Cell ${Math.floor(i / N) + 1},${(i % N) + 1}${clueIdx >= 0 ? ` clue ${puzzle.clues[clueIdx].area} ${puzzle.clues[clueIdx].shape}` : ''}`}
              onClick={() => tap(i)}
              style={{ backgroundColor: own >= 0 ? COLORS[own % COLORS.length] : undefined }}
              className={`grid aspect-square w-full place-items-center rounded-md text-lg font-black shadow-sm transition ${own >= 0 ? 'text-neutral-900' : 'bg-white hover:bg-rose-50 dark:bg-neutral-800'} ${sel !== null && clueIdx === sel ? 'ring-4 ring-inset ring-rose-500' : ''} ${corner === i ? 'ring-4 ring-inset ring-sky-500' : ''}`}>
              {clueIdx >= 0 ? `${puzzle.clues[clueIdx].area}${shapeIcon(puzzle.clues[clueIdx].shape)}` : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Each rectangle holds exactly one clue and its area equals the number. Cover all 36 cells with no overlaps!</p>
    </div>
  );
}
