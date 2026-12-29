import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

interface Tile { id: number; x: number; y: number; z: number; symbol: string; removed: boolean; }
const SYMBOLS = ['🀄','🌸','🎋','🍒','🐉','🦚','🌙','⭐','🍀','🔥','💎','🎐','🦋','🍑','🐢','🌺','🎎','🍇','🦉','🌊','🎏','🍋','🐼','🌻','🔔','🍓'];

function layoutPositions(): { x: number; y: number; z: number }[] {
  const pos: { x: number; y: number; z: number }[] = [];
  const layer = (cols: number, rows: number, ox: number, oy: number, z: number) => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pos.push({ x: ox + c * 2, y: oy + r * 2, z });
  };
  layer(10, 6, 0, 0, 0);      // 60
  layer(8, 4, 2, 2, 1);       // 32
  layer(6, 2, 4, 4, 2);       // 12  (total 104)
  return pos;
}
function isFree(tiles: Tile[], t: Tile): boolean {
  if (t.removed) return false;
  const alive = tiles.filter((o) => !o.removed && o.id !== t.id);
  const covered = alive.some((o) => o.z > t.z && Math.abs(o.x - t.x) < 2 && Math.abs(o.y - t.y) < 2);
  if (covered) return false;
  const leftBlocked = alive.some((o) => o.z === t.z && o.y === t.y && o.x === t.x - 2);
  const rightBlocked = alive.some((o) => o.z === t.z && o.y === t.y && o.x === t.x + 2);
  return !leftBlocked || !rightBlocked;
}
/** Assign symbols by reverse removal so the board is always solvable. */
function deal(seedTiles?: Tile[]): Tile[] {
  const base = seedTiles
    ? seedTiles.filter((t) => !t.removed).map((t) => ({ ...t, symbol: '', removed: false }))
    : layoutPositions().map((p, id) => ({ id, ...p, symbol: '', removed: false }));
  const work = base.map((t) => ({ ...t }));
  const symbols: string[] = [];
  for (let i = 0; i < work.length / 2; i++) symbols.push(SYMBOLS[i % SYMBOLS.length]);
  // shuffle symbol order
  for (let i = symbols.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [symbols[i], symbols[j]] = [symbols[j], symbols[i]]; }
  let si = 0;
  let remaining = work.filter((t) => !t.removed);
  while (remaining.length >= 2) {
    const free = remaining.filter((t) => isFree(work, t));
    if (free.length < 2) break; // should not happen with this layout
    const a = free[Math.floor(Math.random() * free.length)];
    let b = free[Math.floor(Math.random() * free.length)];
    if (b.id === a.id) b = free[(free.indexOf(a) + 1) % free.length];
    a.symbol = symbols[si]; b.symbol = symbols[si]; si++;
    a.removed = true; b.removed = true;
    remaining = work.filter((t) => !t.removed);
  }
  return work.map((t) => ({ ...t, removed: false }));
}

export default function MahjongSolitaire() {
  const [tiles, setTiles] = useState<Tile[]>(() => deal());
  const [selected, setSelected] = useState(-1);
  const [hintPair, setHintPair] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [message, setMessage] = useState('Match two free tiles with the same picture.');
  const history = useRef<Tile[][]>([]);
  const { best, submit } = useHighScore('mahjong-solitaire');

  const remaining = tiles.filter((t) => !t.removed).length;
  const won = remaining === 0;
  const score = Math.max(0, (104 - remaining) * 10 - seconds);
  useEffect(() => { if (won) { submit(score); sfx.win(); } }, [won, score, submit]);
  useEffect(() => {
    if (paused || won) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, won]);

  const freeIds = useMemo(() => new Set(tiles.filter((t) => isFree(tiles, t)).map((t) => t.id)), [tiles]);
  const availablePairs = useMemo(() => {
    const free = tiles.filter((t) => freeIds.has(t.id));
    let n = 0;
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) if (free[i].symbol === free[j].symbol) n++;
    return n;
  }, [tiles, freeIds]);

  const reset = useCallback(() => {
    setTiles(deal()); setSelected(-1); setHintPair([]); setMoves(0); setSeconds(0);
    setPaused(false); history.current = [];
    setMessage('Match two free tiles with the same picture.');
  }, []);

  const clickTile = (t: Tile) => {
    if (paused || won || t.removed) return;
    if (!freeIds.has(t.id)) { setMessage('That tile is blocked — it needs a free left or right side and nothing on top.'); return; }
    setHintPair([]);
    if (selected === -1) { setSelected(t.id); sfx.click(); return; }
    if (selected === t.id) { setSelected(-1); return; }
    const first = tiles.find((x) => x.id === selected);
    if (first && first.symbol === t.symbol) {
      history.current.push(tiles);
      setTiles(tiles.map((x) => (x.id === t.id || x.id === selected ? { ...x, removed: true } : x)));
      setSelected(-1); setMoves((m) => m + 1);
      sfx.score();
      setMessage(remaining === 2 ? '🎉 Board cleared!' : 'Pair matched! ✨');
    } else {
      setSelected(t.id);
      setMessage('Those do not match — try another free tile.');
    }
  };

  const hint = () => {
    const free = tiles.filter((t) => freeIds.has(t.id));
    for (let i = 0; i < free.length; i++) {
      const match = free.find((t, j) => j > i && t.symbol === free[i].symbol);
      if (match) {
        setHintPair([free[i].id, match.id]);
        setSeconds((s) => s + 10);
        setMessage('Hint shown (+10s). Tap the two glowing tiles.');
        return;
      }
    }
    setMessage('No pairs available — shuffle the remaining tiles!');
  };
  const shuffle = () => {
    history.current.push(tiles);
    const redealt = deal(tiles);
    setTiles(tiles.map((t) => {
      const r = redealt.find((x) => x.id === t.id);
      return r ? { ...t, symbol: r.symbol } : t;
    }));
    setSelected(-1); setHintPair([]); setSeconds((s) => s + 15);
    setMessage('Remaining tiles shuffled (+15s). Still solvable!');
    sfx.click();
  };
  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    setTiles(prev); setSelected(-1); setHintPair([]);
    setMoves((m) => Math.max(0, m - 1));
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div>
      <Hud items={[['Tiles left', remaining], ['Pairs open', availablePairs], ['Time', `${mm}:${ss}`], ['Score', score], ['Best', Math.max(best, score)]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={hint}>💡 Hint</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={shuffle}>🔀 Shuffle</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={undo} disabled={history.current.length === 0}>↩ Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="mahjong-message" aria-live="polite">
        {paused ? '⏸ Paused' : won ? `🎉 You cleared the board in ${mm}:${ss} with ${moves} pairs!` : availablePairs === 0 ? 'No pairs open — use Shuffle!' : message}
      </p>
      <div className="mx-auto w-full max-w-[640px] rounded-2xl bg-gradient-to-br from-teal-800 to-emerald-900 p-3 shadow-lg sm:p-4">
        <div className="relative w-full" style={{ aspectRatio: '20 / 12.6' }} data-testid="mahjong-board">
          {paused && <div className="absolute inset-0 z-30 grid place-items-center rounded-xl bg-black/60 text-2xl font-black text-white">⏸ Paused</div>}
          {tiles.filter((t) => !t.removed).sort((a, b) => a.z - b.z).map((t) => {
            const free = freeIds.has(t.id);
            const isSel = selected === t.id;
            const isHint = hintPair.includes(t.id);
            return (
              <button key={t.id} type="button" data-tile={t.id} data-symbol={t.symbol} data-free={free ? '1' : '0'}
                aria-label={`Tile ${t.symbol}${free ? ' (free)' : ' (blocked)'}`}
                onClick={() => clickTile(t)}
                className={`absolute grid place-items-center rounded-[18%] border text-[clamp(15px,4.2vw,30px)] shadow transition
                  ${isSel ? 'z-20 border-amber-400 bg-amber-100 ring-4 ring-amber-300' : isHint ? 'z-20 animate-pulse border-pink-400 bg-pink-100 ring-4 ring-pink-300' : free ? 'border-amber-200 bg-amber-50 hover:bg-amber-100' : 'border-neutral-300 bg-neutral-200 brightness-[.82]'}`}
                style={{
                  left: `${(t.x / 20) * 100}%`, top: `${(t.y / 12.6) * 100}%`,
                  width: `${(2 / 20) * 100}%`, height: `${(2.1 / 12.6) * 100}%`,
                  transform: `translate(${-t.z * 3}px, ${-t.z * 4}px)`,
                  boxShadow: `${2 + t.z * 2}px ${3 + t.z * 2}px 0 rgba(0,0,0,.28)`,
                  zIndex: t.z * 10 + (isSel || isHint ? 5 : 0),
                }}>
                {t.symbol}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">A tile is free when nothing sits on top and its left or right side is open. Every board is guaranteed solvable.</p>
      {won && <p className="mt-2 text-center"><button type="button" className="btn-primary" onClick={reset}>Play again</button></p>}
    </div>
  );
}
