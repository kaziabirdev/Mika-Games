import { useMemo, useState } from 'react';
import { Delete, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Word Guess: find the hidden 5-letter word in 6 tries.
// Green = right letter, right place. Amber = in the word, wrong place.
const WORDS = ('APPLE BRAVE CRANE DELTA EAGLE FLAME GRAPE HAPPY IGLOO JUMBO KOALA LEMON MANGO NOBLE OCEAN PIANO QUEEN RIVER SOLAR TIGER VIVID WATER YOUTH ZEBRA ABOUT ABOVE ACTOR ADMIT ADOPT ADORE ADULT AFTER AGAIN AGENT AGILE AGREE AHEAD ALARM ALBUM ALERT ALIEN ALIGN ALIKE ALIVE ALLEY ALLOW ALONE ALOUD ALPHA ALTAR ALTER AMBER AMEND AMONG AMPLE AMUSE ANGEL ANGER ANGLE ANGRY ANKLE ANNOY ANVIL APART APPLY APRON ARBOR ARENA ARGUE ARISE ARMOR AROMA ARRAY ARROW ASHEN ASIDE ASSET ATLAS ATOLL ATONE ATTIC AUDIO AUDIT AVOID AWAIT AWAKE AWARD AWARE AWFUL AXIOM AZURE BACON BADGE BADLY BAGEL BAKER BALDY BANAL BANJO BARGE BARON BASIC BASIL BASIN BASIS BATCH BATON BAYOU BEACH BEAST BEGAN BEGIN BEGUN BEIGE BEING BELCH BELIE BELLE BELLY BELOW BENCH BERRY BERTH BESET BEVEL BIBLE BICEP BIDET BIGOT BILGE BINGE BINGO BIRCH BIRTH BISON BLADE BLAME BLAND BLANK BLARE BLAST BLAZE BLEAK BLEAT BLEED BLEEP BLEND BLESS BLIMP BLIND BLINK BLISS BLITZ BLOAT BLOCK BLOND BLOOD BLOOM BLUFF BLUNT BLURT BLUSH BOARD BOAST BOBBY BOGUS BONGO BONUS BOOST BOOTH BOOTY BOOZE BOUGH BOUND BOWEL BOWER BOXER BRACE BRAID BRAIN BRAKE BRAND BRASH BRASS BRAVO BRAWL BRAWN BREAD BREAK BREED BRIAR BRIBE BRICK BRIDE BRIEF BRINE BRING BRINK BRINY BRISK BROAD BROIL BROKE BROOD BROOK BROOM BROTH BROWN BRUNT BRUSH BRUTE BUDDY BUDGE BUGGY BUGLE BUILD BUILT BULGE BULLY BUNCH BUNNY BURNT BURST BUSHY BUTCH BUTTE BUXOM BUYER BYLAW CABAL CABBY CABIN CABLE CACAO CACHE CADET CADRE CAGEY CAIRN CALVE').split(' ');
const ANSWERS = [...new Set(WORDS)].filter((w) => /^[A-Z]{5}$/.test(w));
const VALID = new Set(ANSWERS);
const ROWS = 'QWERTYUIOP ASDFGHJKL ZXCVBNM'.split(' ');
type Mark = 'hit' | 'near' | 'miss';

function judge(guess: string, answer: string): Mark[] {
  const marks: Mark[] = Array(5).fill('miss');
  const rest: Record<string, number> = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) marks[i] = 'hit';
    else rest[answer[i]] = (rest[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (marks[i] === 'hit') continue;
    if (rest[guess[i]] > 0) { marks[i] = 'near'; rest[guess[i]]--; }
  }
  return marks;
}
const pick = () => ANSWERS[Math.floor(Math.random() * ANSWERS.length)];

export default function WordGuess() {
  const [answer, setAnswer] = useState(pick);
  const [guesses, setGuesses] = useState<string[]>([]);
  const [current, setCurrent] = useState('');
  const [msg, setMsg] = useState('Guess the 5-letter word in 6 tries.');
  const [streak, setStreak] = useState(0);
  const { best, submit } = useHighScore('word-guess-streak');
  const won = guesses[guesses.length - 1] === answer;
  const over = won || guesses.length >= 6;

  const keyState = useMemo(() => {
    const m: Record<string, Mark> = {};
    const rank: Record<Mark, number> = { miss: 0, near: 1, hit: 2 };
    for (const g of guesses) judge(g, answer).forEach((mark, i) => {
      const ch = g[i];
      if (!m[ch] || rank[mark] > rank[m[ch]]) m[ch] = mark;
    });
    return m;
  }, [guesses, answer]);

  const submitGuess = () => {
    if (over) return;
    if (current.length < 5) { setMsg('Type a full 5-letter word first.'); sfx.hit(); return; }
    if (!VALID.has(current)) { setMsg(`“${current}” is not in my word list — try another.`); sfx.hit(); return; }
    const next = [...guesses, current];
    setGuesses(next); setCurrent('');
    if (current === answer) {
      const s = streak + 1; setStreak(s); submit(s);
      setMsg(`🎉 Got it in ${next.length}! Streak ${s}.`);
      sfx.win();
    } else if (next.length >= 6) {
      setStreak(0); setMsg(`Out of tries — the word was ${answer}.`); sfx.over();
    } else {
      setMsg(`${6 - next.length} ${6 - next.length === 1 ? 'try' : 'tries'} left.`);
      sfx.click();
    }
  };
  const type = (ch: string) => {
    if (over) return;
    if (ch === 'ENTER') submitGuess();
    else if (ch === 'DEL') setCurrent((c) => c.slice(0, -1));
    else if (/^[A-Z]$/.test(ch) && current.length < 5) setCurrent((c) => c + ch);
  };
  const reset = () => { setAnswer(pick()); setGuesses([]); setCurrent(''); setMsg('New word! Guess the 5-letter word in 6 tries.'); sfx.click(); };
  useKeys((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter') type('ENTER');
    else if (e.key === 'Backspace') type('DEL');
    else if (/^[a-zA-Z]$/.test(e.key)) type(e.key.toUpperCase());
  }, [current, guesses, over, answer, streak]);

  const cellClass = (mark?: Mark, filled?: boolean) =>
    mark === 'hit' ? 'border-green-600 bg-green-500 text-white'
    : mark === 'near' ? 'border-amber-500 bg-amber-400 text-white'
    : mark === 'miss' ? 'border-neutral-400 bg-neutral-400 text-white dark:border-neutral-600 dark:bg-neutral-700'
    : filled ? 'border-neutral-500 bg-white dark:bg-neutral-800'
    : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900';

  return (
    <div>
      <Hud items={[['Tries', `${guesses.length}/6`], ['Streak', streak], ['Best streak', best]]}>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={reset}><RotateCcw size={15} /> New word</button>
      </Hud>
      <p className="mb-3 text-center text-sm font-medium opacity-80" data-testid="word-message" aria-live="polite">{msg}</p>
      <div className="mx-auto grid w-full max-w-[330px] gap-1.5" data-testid="word-board">
        {Array.from({ length: 6 }, (_, r) => {
          const guess = guesses[r];
          const marks = guess ? judge(guess, answer) : undefined;
          const letters = guess ?? (r === guesses.length ? current : '');
          return (
            <div key={r} className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: 5 }, (_, c) => (
                <div key={c} data-cell={`${r}-${c}`} data-mark={marks?.[c] ?? ''}
                  className={`grid aspect-square place-items-center rounded-lg border-2 text-2xl font-black uppercase ${cellClass(marks?.[c], !!letters[c])}`}>
                  {letters[c] ?? ''}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="mx-auto mt-4 grid max-w-[520px] gap-1.5">
        {ROWS.map((row, ri) => (
          <div key={row} className="flex justify-center gap-1.5">
            {ri === 2 && <button type="button" className="btn-primary !px-3 !py-3 text-xs" onClick={() => type('ENTER')}>Enter</button>}
            {row.split('').map((ch) => (
              <button key={ch} type="button" data-key={ch} aria-label={`Letter ${ch}`} onClick={() => type(ch)}
                className={`h-12 flex-1 rounded-lg text-sm font-black transition sm:text-base ${keyState[ch] === 'hit'
                  ? 'bg-green-500 text-white' : keyState[ch] === 'near' ? 'bg-amber-400 text-white'
                  : keyState[ch] === 'miss' ? 'bg-neutral-300 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-500'
                  : 'bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:hover:bg-neutral-600'}`}>
                {ch}
              </button>
            ))}
            {ri === 2 && <button type="button" className="btn-secondary !px-3 !py-3" aria-label="Delete letter" onClick={() => type('DEL')}><Delete size={17} /></button>}
          </div>
        ))}
      </div>
      {over && <div className="mt-4 text-center"><button type="button" className="btn-primary" onClick={reset}>Play again</button></div>}
    </div>
  );
}
