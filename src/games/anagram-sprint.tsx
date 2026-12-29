import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Delete, Lightbulb } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Anagram Sprint: unscramble words against the clock. Words grow longer
// each level; streaks multiply points; hints reveal a letter for -15.
const LEVELS: string[][] = [
  ['CAT', 'DOG', 'SUN', 'MAP', 'EGG', 'BUS', 'ICE', 'SKY', 'RED', 'BOX', 'KEY', 'FOX'],
  ['FISH', 'BIRD', 'CAKE', 'MOON', 'STAR', 'BOOK', 'TREE', 'RAIN', 'SNOW', 'FIRE', 'WIND', 'GOLD'],
  ['APPLE', 'HOUSE', 'WATER', 'LIGHT', 'MUSIC', 'HAPPY', 'TIGER', 'OCEAN', 'PIANO', 'CLOUD', 'GRAPE', 'LEMON'],
  ['BANANA', 'ORANGE', 'PURPLE', 'JUNGLE', 'ROCKET', 'CASTLE', 'DRAGON', 'SILVER', 'GARDEN', 'MONKEY', 'WINTER', 'SUMMER'],
  ['RAINBOW', 'DOLPHIN', 'PYRAMID', 'JOURNEY', 'MYSTERY', 'CAPTAIN', 'DIAMOND', 'VOLCANO', 'LIBRARY', 'PENGUIN'],
  ['ELEPHANT', 'COMPUTER', 'MOUNTAIN', 'TREASURE', 'BUTTERFLY', 'ADVENTURE', 'CHOCOLATE', 'SOMETHING'],
];
function scramble(word: string): string {
  const a = [...word];
  for (let tries = 0; tries < 24; tries++) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (a.join('') !== word) break;
  }
  return a.join('');
}
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; level: number; word: string; tiles: { ch: string; used: boolean }[];
  cur: number[]; score: number; streak: number; solved: number; time: number; msg: string; hinted: number; }
function nextWord(level: number): { word: string; tiles: { ch: string; used: boolean }[] } {
  const list = LEVELS[Math.min(level - 1, LEVELS.length - 1)];
  const word = list[Math.floor(Math.random() * list.length)];
  return { word, tiles: [...scramble(word)].map((ch) => ({ ch, used: false })) };
}
const fresh = (): S => ({ phase: 'ready', level: 1, ...nextWord(1), cur: [], score: 0, streak: 0, solved: 0, time: 60, hinted: 0,
  msg: '🔤 Anagram Sprint — unscramble as many words as you can in 60 seconds!' });
export default function AnagramSprint() {
  const sRef = useRef<S>(fresh());
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('anagram-sprint');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    if (s.phase !== 'play') return;
    const t = setInterval(() => {
      const cur = sRef.current;
      if (cur.phase !== 'play') return;
      cur.time--;
      if (cur.time <= 0) {
        cur.time = 0; cur.phase = 'over'; submit(cur.score);
        cur.msg = `⏰ Time! ${cur.solved} words solved, score ${cur.score}, level ${cur.level}.`;
        sfx.over();
      }
      sync();
    }, 1000);
    return () => clearInterval(t);
  }, [s.phase]); // eslint-disable-line
  const guess = () => s.cur.map((i) => s.tiles[i].ch).join('');
  const tapTile = (i: number) => {
    const cur = sRef.current;
    if (cur.phase !== 'play' || cur.tiles[i].used) return;
    cur.tiles[i].used = true; cur.cur.push(i); sfx.click();
    if (cur.cur.length === cur.word.length) {
      if (guess() === cur.word) {
        cur.streak++; cur.solved++;
        const pts = cur.word.length * 10 + Math.min(50, cur.streak * 5);
        cur.score += pts; cur.time = Math.min(75, cur.time + 3);
        cur.msg = `✅ ${cur.word}! +${pts} (+3s)${cur.streak >= 3 ? ` 🔥 streak ×${cur.streak}` : ''}`;
        sfx.score();
        if (cur.solved % 5 === 0 && cur.level < LEVELS.length) { cur.level++; cur.msg += ` Level ${cur.level} — longer words!`; sfx.win(); }
        const nw = nextWord(cur.level);
        cur.word = nw.word; cur.tiles = nw.tiles; cur.cur = []; cur.hinted = 0;
      } else {
        cur.streak = 0; cur.msg = `❌ ${guess()} is not it — try again!`;
        sfx.hit();
        cur.tiles.forEach((t) => { t.used = false; }); cur.cur = [];
      }
    }
    sync();
  };
  const back = () => {
    const cur = sRef.current;
    const i = cur.cur.pop();
    if (i !== undefined) cur.tiles[i].used = false;
    sync();
  };
  const hint = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    cur.score = Math.max(0, cur.score - 15);
    cur.hinted++;
    cur.msg = `💡 Hint (-15): the word starts with "${cur.word.slice(0, cur.hinted)}…"`;
    sfx.click(); sync();
  };
  const skip = () => {
    const cur = sRef.current;
    if (cur.phase !== 'play') return;
    cur.streak = 0; cur.time = Math.max(1, cur.time - 5);
    cur.msg = `⏭️ Skipped — it was ${cur.word}. (-5s)`;
    const nw = nextWord(cur.level);
    cur.word = nw.word; cur.tiles = nw.tiles; cur.cur = []; cur.hinted = 0;
    sync();
  };
  return (
    <div data-testid="anagram-board" data-phase={s.phase} data-score={s.score} data-solved={s.solved} data-level={s.level} data-time={s.time} data-word={s.word}>
      <Hud items={[['Score', s.score], ['⏱️ Time', s.time], ['Level', s.level], ['✅ Solved', s.solved], ['🔥 Streak', s.streak], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-teal-50 px-4 py-2 text-sm font-medium dark:bg-teal-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mx-auto mb-4 flex min-h-16 max-w-lg flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-neutral-900 p-3">
        {s.word.split('').map((_, i) => (
          <span key={i} className={`grid h-12 w-10 place-items-center rounded-lg text-xl font-black ${s.cur[i] !== undefined ? 'bg-teal-400 text-neutral-900' : 'bg-white/10 text-white/30'}`}>
            {s.cur[i] !== undefined ? s.tiles[s.cur[i]].ch : '·'}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {s.tiles.map((t, i) => (
          <button key={i} type="button" aria-label={`Tile ${t.ch}`} disabled={s.phase !== 'play' || t.used} onClick={() => tapTile(i)}
            className="grid h-14 w-12 place-items-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-700 text-2xl font-black text-white shadow-lg transition hover:-translate-y-1 disabled:opacity-25">
            {t.ch}
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-center gap-2">
        <button type="button" className="btn-secondary" onClick={back}><Delete size={15} /> Delete</button>
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint -15</button>
        <button type="button" className="btn-secondary" onClick={skip}>Skip -5s</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Tap tiles to spell the word · solve = +3 seconds · every 5 words levels up to longer words.</p>
    </div>
  );
}
