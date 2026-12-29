import { useMemo, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw, Shuffle } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Connections: 16 words, four hidden groups of four. Four mistakes
// allowed. Yellow easiest, purple trickiest.
interface Group { name: string; words: string[]; color: string; }
const PUZZLES: Group[][] = [
  [
    { name: 'Things with keys', words: ['PIANO', 'MAP', 'LOCK', 'KEYBOARD'], color: 'bg-yellow-300 text-yellow-950' },
    { name: '___ ball', words: ['FOOT', 'BASKET', 'BASE', 'SNOW'], color: 'bg-green-300 text-green-950' },
    { name: 'Chess pieces', words: ['KING', 'QUEEN', 'ROOK', 'BISHOP'], color: 'bg-sky-300 text-sky-950' },
    { name: 'Can follow "fire"', words: ['FLY', 'WORK', 'PLACE', 'WALL'], color: 'bg-violet-300 text-violet-950' },
  ],
  [
    { name: 'Fruits', words: ['APPLE', 'PEAR', 'PLUM', 'PEACH'], color: 'bg-yellow-300 text-yellow-950' },
    { name: '___ house', words: ['LIGHT', 'TREE', 'DOG', 'GREEN'], color: 'bg-green-300 text-green-950' },
    { name: 'Planets', words: ['MARS', 'VENUS', 'SATURN', 'MERCURY'], color: 'bg-sky-300 text-sky-950' },
    { name: 'Silent-letter starters', words: ['KNEE', 'GNOME', 'WRIST', 'PNEUMONIA'], color: 'bg-violet-300 text-violet-950' },
  ],
  [
    { name: 'Colours', words: ['RED', 'BLUE', 'PINK', 'GOLD'], color: 'bg-yellow-300 text-yellow-950' },
    { name: 'Card suits & ranks', words: ['ACE', 'JACK', 'HEART', 'CLUB'], color: 'bg-green-300 text-green-950' },
    { name: 'Things that fly', words: ['KITE', 'EAGLE', 'PLANE', 'BEE'], color: 'bg-sky-300 text-sky-950' },
    { name: '___ cake', words: ['PAN', 'CUP', 'CHEESE', 'SHORT'], color: 'bg-violet-300 text-violet-950' },
  ],
  [
    { name: 'Body parts', words: ['ELBOW', 'ANKLE', 'WRIST', 'SHOULDER'], color: 'bg-yellow-300 text-yellow-950' },
    { name: '___ fish', words: ['STAR', 'JELLY', 'CAT', 'GOLD'], color: 'bg-green-300 text-green-950' },
    { name: 'Board games', words: ['CHESS', 'LUDO', 'SCRABBLE', 'MONOPOLY'], color: 'bg-sky-300 text-sky-950' },
    { name: 'Palindromes', words: ['LEVEL', 'RADAR', 'KAYAK', 'CIVIC'], color: 'bg-violet-300 text-violet-950' },
  ],
  [
    { name: 'Weather', words: ['RAIN', 'SNOW', 'HAIL', 'FOG'], color: 'bg-yellow-300 text-yellow-950' },
    { name: '___ room', words: ['BED', 'BATH', 'CLASS', 'MUSH'], color: 'bg-green-300 text-green-950' },
    { name: 'Gemstones', words: ['RUBY', 'OPAL', 'PEARL', 'JADE'], color: 'bg-sky-300 text-sky-950' },
    { name: 'Anagrams of "listen"', words: ['SILENT', 'ENLIST', 'TINSEL', 'INLETS'], color: 'bg-violet-300 text-violet-950' },
  ],
  [
    { name: 'Musical instruments', words: ['DRUM', 'FLUTE', 'HARP', 'CELLO'], color: 'bg-yellow-300 text-yellow-950' },
    { name: '___ park', words: ['THEME', 'WATER', 'CAR', 'SKATE'], color: 'bg-green-300 text-green-950' },
    { name: 'Oceans & seas', words: ['PACIFIC', 'ATLANTIC', 'ARCTIC', 'INDIAN'], color: 'bg-sky-300 text-sky-950' },
    { name: '___ berry', words: ['STRAW', 'BLUE', 'BLACK', 'RASPBERRY'.slice(0, 4) === 'RASP' ? 'RASP' : 'RASP'], color: 'bg-violet-300 text-violet-950' },
  ],
];
function shuffled<T>(a: T[]): T[] { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
export default function Connections() {
  const [puzzleNo, setPuzzleNo] = useState(() => Math.floor(Math.random() * PUZZLES.length));
  const groups = PUZZLES[puzzleNo];
  const [order, setOrder] = useState<string[]>(() => shuffled(groups.flatMap((g) => g.words)));
  const [sel, setSel] = useState<string[]>([]);
  const [solved, setSolved] = useState<Group[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('Find four groups of four connected words. Select 4, then Submit!');
  const { best, submit } = useHighScore('connections');
  const remaining = useMemo(() => order.filter((w) => !solved.some((g) => g.words.includes(w))), [order, solved]);
  const over = solved.length === 4 || mistakes >= 4;
  const won = solved.length === 4;
  const newPuzzle = (next?: number) => {
    const n = next ?? (puzzleNo + 1) % PUZZLES.length;
    setPuzzleNo(n); setOrder(shuffled(PUZZLES[n].flatMap((g) => g.words)));
    setSel([]); setSolved([]); setMistakes(0); setHints(0); setPaused(false);
    setMsg('New puzzle! Find four groups of four.');
  };
  const toggle = (w: string) => {
    if (paused || over) return;
    setSel((cur) => (cur.includes(w) ? cur.filter((x) => x !== w) : cur.length < 4 ? [...cur, w] : cur));
    sfx.click();
  };
  const submitGuess = () => {
    if (sel.length !== 4) return;
    const group = groups.find((g) => g.words.every((w) => sel.includes(w)));
    if (group) {
      const next = [...solved, group];
      setSolved(next); setSel([]); sfx.score();
      if (next.length === 4) {
        submit(Math.max(200, 1000 - mistakes * 150 - hints * 60));
        setMsg(`🎉 Perfect connections! ${mistakes} mistakes, ${hints} hints.`);
        sfx.win();
      } else setMsg(`✅ "${group.name}" — ${4 - next.length} groups to go!`);
      return;
    }
    const near = groups.some((g) => g.words.filter((w) => sel.includes(w)).length === 3);
    const m = mistakes + 1;
    setMistakes(m); sfx.hit();
    if (m >= 4) {
      setSolved(groups);
      setMsg('💔 Out of mistakes — here are the groups. Try the next puzzle!');
      sfx.over();
    } else setMsg(near ? `One away! ${4 - m} mistakes left.` : `Not a group. ${4 - m} mistakes left.`);
  };
  const hint = () => {
    const g = groups.find((x) => !solved.includes(x));
    if (!g || over) return;
    setHints((h) => h + 1);
    setMsg(`💡 Hint: one group is "${g.name}" — it includes ${g.words[0]}.`);
    sfx.click();
  };
  return (
    <div data-testid="connections-board" data-solved={solved.length} data-mistakes={mistakes} data-won={won ? 1 : 0} data-selected={sel.length}>
      <Hud items={[['Puzzle', `${puzzleNo + 1}/${PUZZLES.length}`], ['Groups', `${solved.length}/4`], ['Mistakes', `${mistakes}/4`], ['Best', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setOrder(shuffled(remaining))}><Shuffle size={15} /> Shuffle</button>
        <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => newPuzzle()}><RotateCcw size={15} /> Next puzzle</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto max-w-[560px] space-y-2">
        {solved.map((g) => (
          <div key={g.name} className={`rounded-2xl px-4 py-3 text-center ${g.color}`}>
            <p className="font-black uppercase tracking-wide">{g.name}</p>
            <p className="text-sm font-semibold">{g.words.join(' · ')}</p>
          </div>
        ))}
        {!over && (
          <div className="grid grid-cols-4 gap-2">
            {remaining.map((w) => (
              <button key={w} type="button" data-word={w} onClick={() => toggle(w)} disabled={paused}
                className={`min-h-16 rounded-2xl px-1 py-3 text-sm font-black uppercase tracking-wide shadow-sm transition sm:text-base ${sel.includes(w) ? 'bg-neutral-800 text-white dark:bg-white dark:text-neutral-900 scale-[0.97]' : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700'}`}>
                {paused ? '•' : w}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center justify-center gap-2 pt-2">
          <span className="text-sm opacity-70">Mistakes left: {'●'.repeat(Math.max(0, 4 - mistakes))}{'○'.repeat(Math.min(4, mistakes))}</span>
          <button type="button" className="btn-secondary" onClick={() => setSel([])} disabled={!sel.length}>Deselect</button>
          <button type="button" className="btn-primary" onClick={submitGuess} disabled={sel.length !== 4 || over}>Submit</button>
          {over && <button type="button" className="btn-primary" onClick={() => newPuzzle()}>Next puzzle</button>}
        </div>
      </div>
    </div>
  );
}
