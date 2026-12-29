import { useMemo, useRef, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Word Ladder: turn the start word into the target by changing ONE
// letter at a time — every step must be a real word from the pool.
// Par is the BFS-shortest ladder; hints show the next rung.
interface Puzzle { start: string; target: string; pool: string[]; }
const PUZZLES: Puzzle[] = [
  { start: 'CAT', target: 'DOG', pool: ['CAT', 'COT', 'DOT', 'DOG', 'BAT', 'BOT', 'COG', 'CAR', 'BAR', 'FAR', 'FAT', 'HAT', 'MAT', 'RAT', 'CAB', 'CAP', 'CUP', 'CUT', 'DIG', 'FIG', 'PIG', 'LOG', 'FOG', 'HOG', 'COW', 'HOW', 'LOW'] },
  { start: 'COLD', target: 'WARM', pool: ['COLD', 'CORD', 'CARD', 'WARD', 'WARM', 'GOLD', 'HOLD', 'TOLD', 'FOLD', 'COLT', 'BOLT', 'WORD', 'WORK', 'CORK', 'FORK', 'CARE', 'DARE', 'FARE', 'HARE', 'WORE', 'WORM', 'FARM', 'HARM', 'WAVE', 'WAGE'] },
  { start: 'HEAD', target: 'TAIL', pool: ['HEAD', 'HEAL', 'TEAL', 'TELL', 'TALL', 'TAIL', 'HEAR', 'BEAR', 'DEAR', 'FEAR', 'GEAR', 'HEAT', 'BEAT', 'MEAT', 'SEAT', 'HEEL', 'FEEL', 'PEEL', 'HELL', 'BELL', 'FELL', 'SELL', 'WELL', 'BALL', 'CALL', 'FALL', 'HALL', 'WALL', 'FAIL', 'HAIL', 'MAIL', 'NAIL', 'SAIL'] },
  { start: 'LOVE', target: 'HATE', pool: ['LOVE', 'COVE', 'CAVE', 'HAVE', 'HATE', 'DOVE', 'MOVE', 'ROVE', 'WOVE', 'LIVE', 'LIFE', 'LIME', 'LINE', 'LONE', 'LOSE', 'LOST', 'CANE', 'CARE', 'CASE', 'GAVE', 'PAVE', 'SAVE', 'WAVE', 'DATE', 'FATE', 'GATE', 'LATE', 'MATE', 'RATE'] },
];
const adjacent = (a: string, b: string) => a.length === b.length && [...a].filter((ch, i) => ch !== b[i]).length === 1;
function bfsPath(p: Puzzle, from: string): string[] | null {
  if (from === p.target) return [from];
  const prev = new Map<string, string>([[from, '']]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const w of p.pool) {
      if (prev.has(w) || !adjacent(cur, w)) continue;
      prev.set(w, cur);
      if (w === p.target) {
        const path = [w];
        let at = cur;
        while (at) { path.unshift(at); at = prev.get(at)!; }
        return path;
      }
      queue.push(w);
    }
  }
  return null;
}
export default function WordLadder() {
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const puzzle = PUZZLES[puzzleIdx];
  const par = useMemo(() => (bfsPath(puzzle, puzzle.start)?.length ?? 1) - 1, [puzzle]);
  const [chain, setChain] = useState<string[]>([puzzle.start]);
  const [input, setInput] = useState('');
  const [hints, setHints] = useState(0);
  const [paused, setPaused] = useState(false);
  const [msg, setMsg] = useState('🪜 Change one letter at a time. Every rung must be a real word!');
  const solvedRef = useRef(false);
  const { best, submit } = useHighScore('word-ladder');
  const current = chain[chain.length - 1];
  const moves = chain.length - 1;
  const solved = current === puzzle.target;
  const reset = (idx: number) => {
    setPuzzleIdx(idx);
    setChain([PUZZLES[idx].start]);
    setInput(''); setHints(0); setPaused(false);
    solvedRef.current = false;
    setMsg(`🪜 ${PUZZLES[idx].start} → ${PUZZLES[idx].target}. Change one letter at a time!`);
  };
  const submitWord = (raw: string) => {
    if (paused || solved) return;
    const word = raw.trim().toUpperCase();
    if (word.length !== puzzle.start.length) { setMsg(`⚠️ Words here are ${puzzle.start.length} letters.`); sfx.hit(); return; }
    if (!adjacent(current, word)) { setMsg(`⚠️ ${word} must differ from ${current} by exactly one letter.`); sfx.hit(); return; }
    if (!puzzle.pool.includes(word)) { setMsg(`⚠️ ${word} is not in this ladder's word pool.`); sfx.hit(); return; }
    if (chain.includes(word)) { setMsg(`⚠️ ${word} is already on your ladder.`); sfx.hit(); return; }
    const next = [...chain, word];
    setChain(next);
    setInput('');
    if (word === puzzle.target) {
      const score = Math.max(100, 1000 - Math.max(0, next.length - 1 - par) * 100 - hints * 75);
      if (!solvedRef.current) { solvedRef.current = true; submit(score); }
      setMsg(`🎉 Ladder complete in ${next.length - 1} moves (par ${par}) — score ${score}!`);
      sfx.win();
    } else {
      const remaining = bfsPath(puzzle, word);
      setMsg(remaining ? `✅ ${word} — ${remaining.length - 1} rung${remaining.length > 2 ? 's' : ''} from ${puzzle.target} on the shortest path.` : `🤔 ${word} is a dead end from here — undo and try another rung!`);
      sfx.score();
    }
  };
  const hint = () => {
    const path = bfsPath(puzzle, current);
    if (!path || path.length < 2) { setMsg('🤔 No path from here — undo a rung or two.'); return; }
    setHints((h) => h + 1);
    setInput(path[1]);
    setMsg(`💡 Next rung: ${path[1]} (−75 score). Press Climb!`);
    sfx.click();
  };
  const diffIndex = (a: string, b: string) => [...a].findIndex((ch, i) => ch !== b[i]);
  return (
    <div data-testid="word-ladder-board" data-puzzle={puzzleIdx} data-current={current} data-target={puzzle.target} data-moves={moves} data-par={par} data-solved={solved ? 1 : 0}>
      <Hud items={[['🪜 Ladder', `${puzzle.start} → ${puzzle.target}`], ['Moves', `${moves} (par ${par})`], ['💡 Hints', hints], ['Best score', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-secondary" onClick={() => reset(puzzleIdx)}><RotateCcw size={15} /> Restart</button>
        <button type="button" className="btn-secondary" onClick={() => reset((puzzleIdx + 1) % PUZZLES.length)}>Next ladder ➡</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mx-auto max-w-md">
        <div className="mb-3 flex items-center justify-center gap-3 text-center">
          <span className="rounded-xl bg-indigo-600 px-4 py-2 text-xl font-black tracking-widest text-white">{puzzle.start}</span>
          <span className="text-2xl">🪜➡</span>
          <span className={`rounded-xl px-4 py-2 text-xl font-black tracking-widest text-white ${solved ? 'bg-green-600' : 'bg-neutral-500'}`}>{puzzle.target}</span>
        </div>
        <ol className="mb-3 space-y-1.5">
          {chain.map((word, i) => {
            const changed = i > 0 ? diffIndex(chain[i - 1], word) : -1;
            return (
              <li key={`${word}-${i}`} className="flex items-center justify-center gap-2">
                <span className="w-8 text-right text-xs opacity-50">{i === 0 ? 'start' : i}</span>
                <span className="flex gap-1">
                  {[...word].map((ch, j) => (
                    <span key={j} className={`grid h-11 w-11 place-items-center rounded-lg text-xl font-black ${
                      i === chain.length - 1 ? 'bg-amber-300 text-neutral-900 ring-2 ring-amber-500'
                      : j === changed ? 'bg-teal-200 text-teal-900 dark:bg-teal-800 dark:text-teal-50'
                      : 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100'}`}>{ch}</span>
                  ))}
                </span>
                {word === puzzle.target && <span>🏆</span>}
              </li>
            );
          })}
        </ol>
        {!solved && (
          <form className="flex justify-center gap-2" onSubmit={(e) => { e.preventDefault(); submitWord(input); }}>
            <input value={input} onChange={(e) => setInput(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, puzzle.start.length))}
              placeholder={current} aria-label="Next word" autoCapitalize="characters"
              className="w-36 rounded-xl border-2 border-indigo-300 bg-white px-3 py-2 text-center text-xl font-black uppercase tracking-widest text-neutral-900 dark:bg-neutral-800 dark:text-white" />
            <button type="submit" className="btn-primary">🪜 Climb</button>
          </form>
        )}
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn-secondary" disabled={chain.length <= 1} onClick={() => { setChain(chain.slice(0, -1)); setMsg('↩️ Rung removed.'); }}>
            <Undo2 size={15} /> Undo rung
          </button>
          <button type="button" className="btn-secondary" onClick={hint}><Lightbulb size={15} /> Hint</button>
          {solved && <button type="button" className="btn-primary" onClick={() => reset((puzzleIdx + 1) % PUZZLES.length)}>Next ladder ➡</button>}
        </div>
        <p className="mt-3 text-center text-xs opacity-60">
          Word pool for this ladder: {puzzle.pool.length} words · par {par} moves · changed letter highlights teal.
        </p>
      </div>
    </div>
  );
}
