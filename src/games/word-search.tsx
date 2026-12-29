import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lightbulb, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Word search: themed lists, words hidden in 4 directions, drag to select, timer + hints.
const N = 12;
const THEMES: Record<string, string[]> = {
  Animals: ['TIGER', 'ELEPHANT', 'PENGUIN', 'DOLPHIN', 'GIRAFFE', 'MONKEY', 'RABBIT', 'TURTLE', 'FALCON', 'ZEBRA', 'PANDA', 'KOALA'],
  Space: ['PLANET', 'ROCKET', 'GALAXY', 'COMET', 'ORBIT', 'ASTEROID', 'NEBULA', 'ECLIPSE', 'METEOR', 'SATURN', 'VENUS', 'COSMOS'],
  Food: ['PIZZA', 'BURGER', 'MANGO', 'BANANA', 'CHEESE', 'PASTA', 'HONEY', 'LEMON', 'CARROT', 'PEPPER', 'WAFFLE', 'GRAPE'],
  Nature: ['RIVER', 'FOREST', 'MOUNTAIN', 'OCEAN', 'DESERT', 'ISLAND', 'VALLEY', 'MEADOW', 'CANYON', 'GLACIER', 'JUNGLE', 'HARBOR'],
};
const DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1]] as const;
const key = (r: number, c: number) => `${r},${c}`;

interface Placed { word: string; cells: string[] }
function generate(theme: string): { grid: string[][]; placed: Placed[] } {
  const words = [...THEMES[theme]].sort(() => Math.random() - 0.5).slice(0, 10).sort((a, b) => b.length - a.length);
  const grid: (string | null)[][] = Array.from({ length: N }, () => Array(N).fill(null));
  const placed: Placed[] = [];
  for (const word of words) {
    for (let attempt = 0; attempt < 300; attempt++) {
      const [dr, dc] = DIRS[Math.floor(Math.random() * DIRS.length)];
      const r0 = Math.floor(Math.random() * N), c0 = Math.floor(Math.random() * N);
      const cells: string[] = []; let ok = true;
      for (let i = 0; i < word.length; i++) {
        const r = r0 + dr * i, c = c0 + dc * i;
        if (r < 0 || r >= N || c < 0 || c >= N || (grid[r][c] && grid[r][c] !== word[i])) { ok = false; break; }
        cells.push(key(r, c));
      }
      if (!ok) continue;
      cells.forEach((k, i) => { const [r, c] = k.split(',').map(Number); grid[r][c] = word[i]; });
      placed.push({ word, cells });
      break;
    }
  }
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return { grid: grid.map((row) => row.map((ch) => ch ?? letters[Math.floor(Math.random() * 26)])), placed };
}

export default function WordSearch() {
  const [theme, setTheme] = useState('Animals');
  const [game, setGame] = useState(() => generate('Animals'));
  const [found, setFound] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<{ start: [number, number]; cells: string[] } | null>(null);
  const [secs, setSecs] = useState(0);
  const [hintCell, setHintCell] = useState<string | null>(null);
  const { best, submit } = useHighScore('word-search-wins');
  const won = found.size === game.placed.length && game.placed.length > 0;
  const counted = useRef(false);

  useEffect(() => {
    if (won) { if (!counted.current) { counted.current = true; submit(best + 1); sfx.win(); } return; }
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won, best, submit]);

  const reset = useCallback((t: string) => {
    setTheme(t); setGame(generate(t)); setFound(new Set()); setDrag(null); setSecs(0); setHintCell(null); counted.current = false;
  }, []);

  const foundCells = useMemo(() => {
    const set = new Set<string>();
    game.placed.forEach((p) => { if (found.has(p.word)) p.cells.forEach((c) => set.add(c)); });
    return set;
  }, [game, found]);

  const lineCells = (a: [number, number], b: [number, number]): string[] => {
    const dr = Math.sign(b[0] - a[0]), dc = Math.sign(b[1] - a[1]);
    const len = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    if (dr !== 0 && dc !== 0 && Math.abs(b[0] - a[0]) !== Math.abs(b[1] - a[1])) return [key(a[0], a[1])];
    return Array.from({ length: len + 1 }, (_, i) => key(a[0] + dr * i, a[1] + dc * i));
  };
  const finishDrag = () => {
    if (!drag) return;
    const sel = drag.cells.join('|'), rev = [...drag.cells].reverse().join('|');
    const hit = game.placed.find((p) => !found.has(p.word) && (p.cells.join('|') === sel || p.cells.join('|') === rev));
    if (hit) { setFound((f) => new Set(f).add(hit.word)); sfx.score(); setHintCell(null); }
    setDrag(null);
  };
  const hint = () => {
    const next = game.placed.find((p) => !found.has(p.word));
    if (next) { setHintCell(next.cells[0]); sfx.click(); }
  };
  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <div>
      <Hud items={[['Found', `${found.size}/${game.placed.length}`], ['Time', mm], ['Wins', best]]}>
        {Object.keys(THEMES).map((t) => (
          <button key={t} type="button" aria-pressed={theme === t} onClick={() => reset(t)}
            className={theme === t ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>{t}</button>
        ))}
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={16} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => reset(theme)}><RotateCcw size={16} /> New puzzle</button>
      </Hud>
      {won && <p className="mb-3 rounded-2xl bg-gradient-to-r from-pink-600 to-violet-600 p-4 text-center font-black text-white">🎉 All words found in {mm}!</p>}
      <div className="mx-auto grid max-w-[760px] gap-4 md:grid-cols-[1fr_170px]">
        <div className="grid touch-none select-none grid-cols-12 gap-0.5 rounded-2xl bg-gradient-to-br from-violet-100 to-pink-100 p-2 dark:from-violet-950 dark:to-neutral-900"
          data-testid="word-grid" role="grid" aria-label="Word search grid"
          onPointerUp={finishDrag} onPointerLeave={() => setDrag(null)}>
          {game.grid.map((row, r) => row.map((ch, c) => {
            const k = key(r, c);
            const isFound = foundCells.has(k);
            const isDrag = drag?.cells.includes(k);
            return (
              <button key={k} type="button" data-cell={k} aria-label={`Row ${r + 1} column ${c + 1} letter ${ch}`}
                onPointerDown={(e) => { e.preventDefault(); setDrag({ start: [r, c], cells: [k] }); }}
                onPointerEnter={() => { if (drag) setDrag({ start: drag.start, cells: lineCells(drag.start, [r, c]) }); }}
                className={`aspect-square rounded-md text-[clamp(13px,3.4vw,20px)] font-black transition ${
                  isFound ? 'bg-emerald-400 text-emerald-950' : isDrag ? 'bg-amber-300 text-amber-950 scale-110' : hintCell === k ? 'bg-pink-400 text-white animate-pulse' : 'bg-white/80 hover:bg-white dark:bg-neutral-800 dark:hover:bg-neutral-700'
                }`}>{ch}</button>
            );
          }))}
        </div>
        <div>
          <h3 className="mb-2 font-black">Find these words</h3>
          <ul className="flex flex-wrap gap-1.5 md:flex-col md:items-start">
            {game.placed.map((p) => (
              <li key={p.word} data-word={p.word}
                className={`rounded-full px-3 py-1 text-sm font-bold ${found.has(p.word) ? 'bg-emerald-100 text-emerald-700 line-through dark:bg-emerald-900/50 dark:text-emerald-300' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
                {found.has(p.word) ? '✓ ' : ''}{p.word}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs opacity-60">Drag across letters in a straight line — across, down or diagonal.</p>
        </div>
      </div>
    </div>
  );
}
