import { useMemo, useState } from 'react';
import { Dices, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Yahtzee: 5 dice, 3 rolls per turn, hold dice, fill 13 categories.
// Upper section bonus +35 at 63; extra Yahtzees +100 when the Yahtzee box holds 50.
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
interface Cat { key: string; name: string; hint: string; score: (d: number[]) => number }
const count = (d: number[], v: number) => d.filter((x) => x === v).length;
const sum = (d: number[]) => d.reduce((a, b) => a + b, 0);
const sorted = (d: number[]) => [...d].sort((a, b) => a - b).join('');
const CATS: Cat[] = [
  ...[1, 2, 3, 4, 5, 6].map((v): Cat => ({
    key: `u${v}`, name: `${['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes'][v - 1]}`,
    hint: `Sum of ${v}s`, score: (d) => count(d, v) * v,
  })),
  { key: '3k', name: 'Three of a Kind', hint: 'Sum of all dice', score: (d) => ([1, 2, 3, 4, 5, 6].some((v) => count(d, v) >= 3) ? sum(d) : 0) },
  { key: '4k', name: 'Four of a Kind', hint: 'Sum of all dice', score: (d) => ([1, 2, 3, 4, 5, 6].some((v) => count(d, v) >= 4) ? sum(d) : 0) },
  { key: 'fh', name: 'Full House', hint: '25 points', score: (d) => { const c = [1, 2, 3, 4, 5, 6].map((v) => count(d, v)); return c.includes(3) && c.includes(2) || c.includes(5) ? 25 : 0; } },
  { key: 'ss', name: 'Small Straight', hint: '30 points', score: (d) => { const u = [...new Set(d)].sort().join(''); return /1234|2345|3456/.test(u) ? 30 : 0; } },
  { key: 'ls', name: 'Large Straight', hint: '40 points', score: (d) => (['12345', '23456'].includes(sorted(d)) ? 40 : 0) },
  { key: 'yz', name: 'Yahtzee!', hint: '50 points', score: (d) => (d.every((x) => x === d[0]) ? 50 : 0) },
  { key: 'ch', name: 'Chance', hint: 'Sum of all dice', score: sum },
];

export default function Yahtzee() {
  const [dice, setDice] = useState<number[]>([1, 2, 3, 4, 5]);
  const [held, setHeld] = useState<boolean[]>(Array(5).fill(false));
  const [rolls, setRolls] = useState(0); // rolls used this turn
  const [scores, setScores] = useState<Record<string, number>>({});
  const [bonus, setBonus] = useState(0); // extra-yahtzee bonus points
  const [rolling, setRolling] = useState(false);
  const { best, submit } = useHighScore('yahtzee');

  const upper = CATS.slice(0, 6).reduce((a, c) => a + (scores[c.key] ?? 0), 0);
  const upperDone = CATS.slice(0, 6).every((c) => c.key in scores);
  const total = Object.values(scores).reduce((a, b) => a + b, 0) + bonus + (upper >= 63 ? 35 : 0);
  const done = Object.keys(scores).length === 13;
  const turn = Object.keys(scores).length + 1;
  const isYahtzee = rolls > 0 && dice.every((x) => x === dice[0]);

  const roll = () => {
    if (done || rolls >= 3 || rolling) return;
    setRolling(true); sfx.click();
    let ticks = 0;
    const iv = setInterval(() => {
      setDice((d) => d.map((v, i) => (held[i] && rolls > 0 ? v : 1 + Math.floor(Math.random() * 6))));
      if (++ticks >= 6) {
        clearInterval(iv); setRolling(false); setRolls((r) => r + 1); sfx.eat();
      }
    }, 70);
  };
  const pick = (cat: Cat) => {
    if (rolls === 0 || cat.key in scores || rolling) return;
    const pts = cat.score(dice);
    const extra = isYahtzee && scores.yz === 50 && cat.key !== 'yz' ? 100 : 0;
    const next = { ...scores, [cat.key]: pts };
    setScores(next); setBonus((b) => b + extra);
    setHeld(Array(5).fill(false)); setRolls(0);
    if (pts > 0) sfx.score(); else sfx.hit();
    if (Object.keys(next).length === 13) {
      const up = CATS.slice(0, 6).reduce((a, c) => a + (next[c.key] ?? 0), 0);
      const final = Object.values(next).reduce((a, b) => a + b, 0) + bonus + extra + (up >= 63 ? 35 : 0);
      submit(final); sfx.win();
    }
  };
  const reset = () => { setDice([1, 2, 3, 4, 5]); setHeld(Array(5).fill(false)); setRolls(0); setScores({}); setBonus(0); sfx.click(); };
  useKeys((e) => {
    if (e.code === 'Space') { e.preventDefault(); roll(); }
    const n = Number(e.key);
    if (n >= 1 && n <= 5 && rolls > 0) setHeld((h) => h.map((v, i) => (i === n - 1 ? !v : v)));
  }, [rolls, held, done, rolling]);

  const potential = useMemo(() => Object.fromEntries(CATS.map((c) => [c.key, rolls ? c.score(dice) : null])), [dice, rolls]);

  return (
    <div>
      <Hud items={[['Score', total], ['Best', best], ['Turn', done ? '—' : `${turn}/13`], ['Rolls left', done ? 0 : 3 - rolls]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 text-sm font-medium opacity-80" data-testid="yahtzee-message" aria-live="polite">
        {done ? `🏆 Final score ${total}${total >= best && total > 0 ? ' — new best!' : ''} Play again to beat it.`
          : isYahtzee ? '🎉 YAHTZEE! Pick a category to bank it.'
          : rolls === 0 ? 'Roll the dice to start your turn.'
          : rolls < 3 ? 'Tap dice to hold them, roll again, or pick a category.'
          : 'No rolls left — pick a category.'}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-2" data-testid="yahtzee-dice">
          {dice.map((v, i) => (
            <button key={i} type="button" data-die={v} aria-label={`Die ${i + 1}: ${v}${held[i] && rolls ? ', held' : ''}`}
              aria-pressed={held[i] && rolls > 0}
              onClick={() => rolls > 0 && setHeld((h) => h.map((x, j) => (j === i ? !x : x)))}
              className={`grid h-16 w-16 place-items-center rounded-2xl border-2 text-5xl shadow-sm transition sm:h-[72px] sm:w-[72px] ${held[i] && rolls
                ? 'border-pink-500 bg-pink-50 -translate-y-1.5 dark:bg-pink-950'
                : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-800'} ${rolling && !held[i] ? 'animate-pulse' : ''}`}>
              <span className={held[i] && rolls ? 'text-pink-600' : ''}>{FACES[v - 1]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn-primary !px-6 !py-3 text-base" onClick={roll} disabled={done || rolls >= 3 || rolling}>
          <Dices size={18} /> {rolls === 0 ? 'Roll dice' : `Roll again (${3 - rolls} left)`}
        </button>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {[CATS.slice(0, 6), CATS.slice(6)].map((group, gi) => (
          <div key={gi} className="overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <p className="bg-neutral-100 px-4 py-2 text-xs font-black uppercase tracking-wider dark:bg-neutral-800">
              {gi === 0 ? `Upper section — ${upper}/63 for +35 bonus${upperDone && upper < 63 ? ' (missed)' : upper >= 63 ? ' ✓' : ''}` : 'Lower section'}
            </p>
            {group.map((cat) => {
              const taken = cat.key in scores;
              const pot = potential[cat.key];
              return (
                <button key={cat.key} type="button" data-cat={cat.key} disabled={taken || rolls === 0}
                  onClick={() => pick(cat)}
                  className={`flex w-full items-center gap-2 border-t border-neutral-100 px-4 py-2.5 text-left text-sm transition dark:border-neutral-800 ${taken
                    ? 'opacity-55' : rolls ? 'hover:bg-violet-50 dark:hover:bg-violet-950/40 cursor-pointer' : 'opacity-70'}`}>
                  <span className="font-bold">{cat.name}</span>
                  <span className="text-xs opacity-55">{cat.hint}</span>
                  <span className={`ml-auto rounded-full px-2.5 py-0.5 font-black ${taken ? 'bg-neutral-200 dark:bg-neutral-700' : pot ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
                    {taken ? scores[cat.key] : pot ?? '–'}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {bonus > 0 && <p className="mt-3 text-sm font-bold text-violet-600 dark:text-violet-400">Extra Yahtzee bonus: +{bonus}</p>}
    </div>
  );
}
