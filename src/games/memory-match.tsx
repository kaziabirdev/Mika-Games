import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

const EMOJI = ['🍎', '🚀', '🐶', '🌸', '⚽', '🎸', '🦋', '🍦', '🚗', '🌙', '🍓', '🐠', '🎈', '🍕', '🦁', '🌈', '🍇', '🐢'];
const LEVELS = { Easy: 6, Medium: 8, Hard: 12 } as const; // pairs
type LevelName = keyof typeof LEVELS;
interface Card { id: number; emoji: string; flipped: boolean; matched: boolean; }

function deal(pairs: number): Card[] {
  const chosen = [...EMOJI].sort(() => Math.random() - 0.5).slice(0, pairs);
  return [...chosen, ...chosen].sort(() => Math.random() - 0.5)
    .map((emoji, id) => ({ id, emoji, flipped: false, matched: false }));
}

export default function MemoryMatch() {
  const [level, setLevel] = useState<LevelName>('Medium');
  const [cards, setCards] = useState<Card[]>(() => deal(LEVELS.Medium));
  const [picked, setPicked] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [started, setStarted] = useState(false);
  const lock = useRef(false);
  const { best, submit } = useHighScore('memory-match-best-moves');
  const pairs = LEVELS[level];
  const matched = cards.filter((c) => c.matched).length / 2;
  const won = matched === pairs && pairs > 0;

  useEffect(() => {
    if (!started || won) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [started, won]);

  const restart = (lv: LevelName = level) => {
    setLevel(lv); setCards(deal(LEVELS[lv])); setPicked([]); setMoves(0); setSeconds(0); setStarted(false); lock.current = false;
  };

  const flip = (id: number) => {
    if (lock.current || won) return;
    const card = cards[id];
    if (card.flipped || card.matched) return;
    setStarted(true); sfx.click();
    const next = cards.map((c) => (c.id === id ? { ...c, flipped: true } : c));
    setCards(next);
    const nowPicked = [...picked, id];
    setPicked(nowPicked);
    if (nowPicked.length === 2) {
      const nm = moves + 1; setMoves(nm);
      const [a, b] = nowPicked;
      if (next[a].emoji === next[b].emoji) {
        sfx.score();
        const done = next.map((c) => (nowPicked.includes(c.id) ? { ...c, matched: true } : c));
        setCards(done); setPicked([]);
        if (done.every((c) => c.matched)) { sfx.win(); if (!best || nm < best) submit(nm); }
      } else {
        lock.current = true;
        setTimeout(() => {
          setCards((cs) => cs.map((c) => (nowPicked.includes(c.id) ? { ...c, flipped: false } : c)));
          setPicked([]); lock.current = false;
        }, 750);
      }
    }
  };

  const cols = pairs <= 6 ? 'grid-cols-4' : pairs <= 8 ? 'grid-cols-4' : 'grid-cols-6';
  return (
    <div>
      <Hud items={[['Moves', moves], ['Pairs', `${matched}/${pairs}`], ['Time', `${seconds}s`], ...(best ? [['Best moves', best] as [string, number]] : [])]}>
        <button type="button" className="btn-primary" onClick={() => restart()}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mb-4 flex flex-wrap justify-center gap-2" role="group" aria-label="Difficulty">
        {(Object.keys(LEVELS) as LevelName[]).map((lv) => (
          <button key={lv} type="button" aria-pressed={level === lv} onClick={() => restart(lv)} className={`chip ${level === lv ? 'chip-active' : ''}`}>{lv} · {LEVELS[lv]} pairs</button>
        ))}
      </div>
      <div className="relative mx-auto w-full max-w-[520px]">
        <div className={`grid ${cols} gap-2.5`} role="grid" aria-label="Memory cards">
          {cards.map((c) => (
            <button key={c.id} type="button" data-card={c.matched ? 'matched' : c.flipped ? 'flipped' : 'hidden'}
              aria-label={c.flipped || c.matched ? `Card ${c.emoji}` : 'Hidden card'}
              onClick={() => flip(c.id)}
              className={`grid aspect-[3/4] place-items-center rounded-2xl text-4xl shadow-sm transition-all duration-300 [transform-style:preserve-3d] ${
                c.matched ? 'bg-emerald-100 ring-2 ring-emerald-400 dark:bg-emerald-900/50'
                : c.flipped ? 'bg-white ring-2 ring-violet-400 dark:bg-neutral-800'
                : 'bg-gradient-to-br from-pink-500 to-violet-600 text-white hover:brightness-110 active:scale-95'}`}>
              {c.flipped || c.matched ? c.emoji : <span className="text-2xl font-black opacity-80">M</span>}
            </button>
          ))}
        </div>
        {won && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50 text-center text-white">
            <div>
              <p className="text-3xl font-black">🎉 All pairs found!</p>
              <p className="mt-1 opacity-85">{moves} moves · {seconds}s{best && moves <= best ? ' · 🏆 Best!' : ''}</p>
              <button type="button" className="btn-primary mt-4" onClick={() => restart()}><RotateCcw size={16} /> Play again</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
