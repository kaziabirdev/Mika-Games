import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Shuffle } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Sliding puzzle (8 / 15): shuffled by random valid moves so always solvable.
function shuffled(n: number): number[] {
  const board = Array.from({ length: n * n }, (_, i) => (i + 1) % (n * n));
  let blank = n * n - 1, prev = -1;
  for (let i = 0; i < n * n * 28; i++) {
    const r = Math.floor(blank / n), c = blank % n;
    const opts = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
      .filter(([nr, nc]) => nr >= 0 && nr < n && nc >= 0 && nc < n)
      .map(([nr, nc]) => nr * n + nc).filter((x) => x !== prev);
    const pick = opts[Math.floor(Math.random() * opts.length)];
    [board[blank], board[pick]] = [board[pick], board[blank]];
    prev = blank; blank = pick;
  }
  return board;
}
const TILE_COLORS = ['from-pink-500 to-rose-500', 'from-violet-500 to-purple-600', 'from-sky-500 to-blue-600', 'from-emerald-500 to-teal-600'];

export default function SlidingPuzzle() {
  const [n, setN] = useState(4);
  const [board, setBoard] = useState<number[]>(() => shuffled(4));
  const [moves, setMoves] = useState(0);
  const [secs, setSecs] = useState(0);
  const [started, setStarted] = useState(false);
  const { best: wins, submit } = useHighScore('sliding-wins');
  const won = board.every((v, i) => v === (i + 1) % (n * n)) && moves > 0;
  const counted = useRef(false);

  useEffect(() => {
    if (!started || won) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [started, won]);
  useEffect(() => { if (won && !counted.current) { counted.current = true; submit(wins + 1); sfx.win(); } }, [won, wins, submit]);

  const reset = useCallback((size: number) => {
    setN(size); setBoard(shuffled(size)); setMoves(0); setSecs(0); setStarted(false); counted.current = false; sfx.click();
  }, []);

  const slide = useCallback((idx: number) => {
    if (won) return;
    const blank = board.indexOf(0);
    const r = Math.floor(idx / n), c = idx % n, br = Math.floor(blank / n), bc = blank % n;
    if (r !== br && c !== bc) return;
    if (idx === blank) return;
    const next = [...board];
    const step = r === br ? Math.sign(bc - c) : Math.sign(br - r) * n;
    let cur = blank;
    while (cur !== idx) { const from = cur - step; next[cur] = next[from]; cur = from; }
    next[idx] = 0;
    setBoard(next); setMoves((m) => m + 1); setStarted(true); sfx.click();
  }, [board, n, won]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const blank = board.indexOf(0);
      const r = Math.floor(blank / n), c = blank % n;
      const map: Record<string, [number, number]> = {
        arrowup: [r + 1, c], w: [r + 1, c], arrowdown: [r - 1, c], s: [r - 1, c],
        arrowleft: [r, c + 1], a: [r, c + 1], arrowright: [r, c - 1], d: [r, c - 1],
      };
      const target = map[e.key.toLowerCase()];
      if (target) {
        e.preventDefault();
        const [tr, tc] = target;
        if (tr >= 0 && tr < n && tc >= 0 && tc < n) slide(tr * n + tc);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [board, n, slide]);

  const correct = board.filter((v, i) => v === i + 1).length;
  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const touch = useRef<{ x: number; y: number } | null>(null);

  return (
    <div>
      <Hud items={[['Moves', moves], ['Time', mm], ['In place', `${correct}/${n * n - 1}`], ['Wins', wins]]}>
        {[3, 4].map((size) => (
          <button key={size} type="button" aria-pressed={n === size} onClick={() => reset(size)}
            className={n === size ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>{size}×{size}</button>
        ))}
        <button type="button" className="btn-secondary" onClick={() => reset(n)}><Shuffle size={16} /> Shuffle</button>
        <button type="button" className="btn-secondary" onClick={() => reset(n)}><RotateCcw size={16} /> Restart</button>
      </Hud>
      {won && <p className="mb-3 rounded-2xl bg-gradient-to-r from-pink-600 to-violet-600 p-4 text-center font-black text-white">🎉 Solved in {moves} moves · {mm}!</p>}
      <div className="mx-auto w-full max-w-[440px] rounded-3xl bg-gradient-to-br from-violet-100 to-pink-100 p-2.5 dark:from-violet-950 dark:to-neutral-900"
        data-testid="sliding-board"
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          if (!touch.current) return;
          const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.hypot(dx, dy) < 28) return;
          const blank = board.indexOf(0), r = Math.floor(blank / n), c = blank % n;
          const [tr, tc] = Math.abs(dx) > Math.abs(dy) ? [r, c - Math.sign(dx)] : [r - Math.sign(dy), c];
          if (tr >= 0 && tr < n && tc >= 0 && tc < n) slide(tr * n + tc);
        }}>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
          {board.map((v, i) => v === 0 ? (
            <div key={i} data-tile="blank" className="aspect-square rounded-2xl bg-black/10 dark:bg-white/5" aria-hidden />
          ) : (
            <button key={i} type="button" data-tile={v} aria-label={`Tile ${v}`} onClick={() => slide(i)}
              className={`aspect-square rounded-2xl bg-gradient-to-br text-[clamp(22px,7vw,36px)] font-black text-white shadow transition hover:brightness-110 active:scale-95 ${
                v === i + 1 ? 'from-emerald-500 to-green-600 ring-2 ring-emerald-300' : TILE_COLORS[(v - 1) % 4]
              }`}>{v}</button>
          ))}
        </div>
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Tap a tile in the blank's row or column to slide it (whole rows slide too). Arrow keys and swipe work as well. Green = already in place.</p>
    </div>
  );
}
