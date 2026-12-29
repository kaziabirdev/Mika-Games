import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Shut the Box: roll the dice and flip down tiles that add up to the
// roll. When no combination matches, your score is the sum of the tiles
// still up — lowest wins the round. Flip every tile to SHUT THE BOX!
// One die may be rolled once the remaining total is 6 or less. Match
// vs the CPU: first to win 3 rounds.
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9];
function subsetsFor(open: number[], target: number): number[][] {
  const out: number[][] = [];
  const rec = (i: number, left: number, acc: number[]) => {
    if (left === 0) { out.push([...acc]); return; }
    if (i >= open.length || left < 0) return;
    acc.push(open[i]); rec(i + 1, left - open[i], acc); acc.pop();
    rec(i + 1, left, acc);
  };
  rec(0, target, []);
  return out;
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

interface S {
  phase: 'ready' | 'roll' | 'flip' | 'cpu' | 'round-over' | 'over';
  open: number[]; dice: number[]; round: number; youWins: number; cpuWins: number;
  youScore: number | null; cpuScore: number | null; cpuOpen: number[]; cpuDice: number[];
  rolls: number; msg: string;
}
const fresh = (): S => ({
  phase: 'roll', open: [...ALL], dice: [], round: 1, youWins: 0, cpuWins: 0,
  youScore: null, cpuScore: null, cpuOpen: [...ALL], cpuDice: [], rolls: 0,
  msg: '🎲 Shut the Box — roll, then flip tiles adding up to the roll. Lowest leftover wins the round!',
});

export default function ShutTheBox() {
  const [s, setS] = useState<S>(() => ({ ...fresh(), phase: 'ready' }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('shut-the-box');
  const stateRef = useRef(s); stateRef.current = s;
  const score = s.youWins * 300 + (s.phase === 'over' && s.youWins > s.cpuWins ? 500 : 0) + Math.max(0, 45 - sum(s.open)) * 2;
  const rollTotal = sum(s.dice);
  const canFlip = s.phase === 'flip' && sum([...selected]) === rollTotal && selected.size > 0;
  const options = useMemo(() => s.phase === 'flip' ? subsetsFor(s.open, rollTotal) : [], [s.phase, s.open, rollTotal]);

  const endYourRound = (cur: S, open: number[], shut: boolean) => {
    const youScore = shut ? 0 : sum(open);
    setS({
      ...cur, phase: 'cpu', open, youScore, cpuOpen: [...ALL], cpuDice: [], dice: cur.dice,
      msg: shut ? '🎉 SHUT THE BOX! Perfect round — now the CPU tries to match 0…' : `Your round ends with ${youScore} still up. CPU's turn…`,
    });
    setSelected(new Set());
    (shut ? sfx.win : sfx.over)();
  };
  const roll = (oneDie: boolean) => {
    const cur = stateRef.current;
    if (cur.phase !== 'roll' || paused) return;
    const dice = oneDie ? [1 + Math.floor(Math.random() * 6)] : [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    const total = sum(dice);
    const opts = subsetsFor(cur.open, total);
    sfx.click();
    if (!opts.length) {
      endYourRound({ ...cur, dice, rolls: cur.rolls + 1 }, cur.open, false);
      return;
    }
    setS({ ...cur, phase: 'flip', dice, rolls: cur.rolls + 1, msg: `Rolled ${dice.join(' + ')} = ${total}. Flip tiles adding to ${total}.` });
    setSelected(new Set());
  };
  const flip = () => {
    const cur = stateRef.current;
    if (!canFlip) return;
    const open = cur.open.filter((t) => !selected.has(t));
    sfx.eat();
    if (!open.length) { endYourRound(cur, open, true); return; }
    setS({ ...cur, phase: 'roll', open, dice: [], msg: `Flipped ${[...selected].sort((a, b) => a - b).join(' + ')}. ${sum(open)} still up — roll again!` });
    setSelected(new Set());
  };
  const hint = () => {
    if (!options.length) return;
    // prefer the subset that leaves the most flexible remainder (fewest high tiles)
    const pick = [...options].sort((a, b) => sum(b) - sum(a) || b.length - a.length)[0];
    setSelected(new Set(pick));
    sfx.click();
  };
  // CPU round, one roll at a time
  useEffect(() => {
    if (s.phase !== 'cpu' || paused) return;
    const t = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.phase !== 'cpu') return;
      const oneDie = sum(cur.cpuOpen) <= 6;
      const dice = oneDie ? [1 + Math.floor(Math.random() * 6)] : [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
      const total = sum(dice);
      const opts = subsetsFor(cur.cpuOpen, total);
      if (!opts.length) {
        const cpuScore = sum(cur.cpuOpen);
        const youScore = cur.youScore ?? 99;
        let { youWins, cpuWins } = cur;
        let msg: string;
        if (youScore < cpuScore) { youWins++; msg = `🏆 Round ${cur.round}: you ${youScore} vs CPU ${cpuScore} — you win the round!`; }
        else if (cpuScore < youScore) { cpuWins++; msg = `Round ${cur.round}: you ${youScore} vs CPU ${cpuScore} — CPU wins the round.`; }
        else msg = `Round ${cur.round} tied at ${youScore} — replay it!`;
        const over = youWins >= 3 || cpuWins >= 3;
        if (over) {
          msg += youWins > cpuWins ? ' 🏆 You win the match!' : ' CPU wins the match.';
          submit(youWins * 300 + (youWins > cpuWins ? 500 : 0));
          (youWins > cpuWins ? sfx.win : sfx.over)();
        }
        setS({ ...cur, phase: over ? 'over' : 'round-over', cpuDice: dice, cpuScore, youWins, cpuWins, msg });
        return;
      }
      // CPU flips the subset leaving the lowest, most flexible remainder
      const pick = [...opts].sort((a, b) => {
        const ra = cur.cpuOpen.filter((x) => !a.includes(x));
        const rb = cur.cpuOpen.filter((x) => !b.includes(x));
        return sum(ra) - sum(rb) || rb.length - ra.length;
      })[0];
      const cpuOpen = cur.cpuOpen.filter((x) => !pick.includes(x));
      sfx.click();
      if (!cpuOpen.length) {
        const youScore = cur.youScore ?? 99;
        let { youWins, cpuWins } = cur;
        let msg: string;
        if (youScore === 0) msg = `Round ${cur.round}: both shut the box — tied, replay!`;
        else { cpuWins++; msg = `🎉 CPU SHUT THE BOX! Round ${cur.round}: you ${youScore} vs CPU 0.`; }
        const over = youWins >= 3 || cpuWins >= 3;
        if (over) {
          msg += youWins > cpuWins ? ' 🏆 You win the match!' : ' CPU wins the match.';
          submit(youWins * 300 + (youWins > cpuWins ? 500 : 0));
          (youWins > cpuWins ? sfx.win : sfx.over)();
        }
        setS({ ...cur, phase: over ? 'over' : 'round-over', cpuDice: dice, cpuOpen, cpuScore: 0, youWins, cpuWins, msg });
        return;
      }
      setS({ ...cur, cpuDice: dice, cpuOpen, msg: `CPU rolled ${dice.join(' + ')} = ${total}, flips ${pick.join(' + ')}. ${sum(cpuOpen)} still up…` });
    }, 850);
    return () => clearTimeout(t);
  }, [s, paused]); // eslint-disable-line

  const nextRound = () => {
    const cur = stateRef.current;
    setS({ ...cur, phase: 'roll', open: [...ALL], dice: [], round: cur.round + 1, youScore: null, cpuScore: null, cpuOpen: [...ALL], cpuDice: [], msg: `Round ${cur.round + 1} — roll! First to 3 round wins takes the match.` });
    setSelected(new Set());
  };
  const start = () => { setS(fresh()); setSelected(new Set()); setPaused(false); };
  useKeys((e) => {
    if (paused) return;
    if ((e.key === 'r' || e.key === 'R') && s.phase === 'roll') roll(sum(s.open) <= 6);
    if (e.key === 'Enter' && canFlip) flip();
    if ((e.key === 'h' || e.key === 'H') && s.phase === 'flip') hint();
    const num = Number(e.key);
    if (num >= 1 && num <= 9 && s.phase === 'flip' && s.open.includes(num)) {
      const n = new Set(selected);
      if (n.has(num)) n.delete(num); else n.add(num);
      setSelected(n);
    }
  }, [s, selected, canFlip, paused]);
  const dieFace = (d: number) => ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][d - 1] ?? '';
  const tileRow = (open: number[], interactive: boolean) => (
    <div className="flex flex-wrap justify-center gap-1.5">
      {ALL.map((t) => {
        const up = open.includes(t);
        const sel = interactive && selected.has(t);
        return (
          <button key={t} type="button" disabled={!interactive || !up}
            aria-pressed={sel} aria-label={`Tile ${t}${up ? '' : ' flipped down'}`}
            onClick={() => {
              const n = new Set(selected);
              if (n.has(t)) n.delete(t); else n.add(t);
              setSelected(n); sfx.click();
            }}
            className={`h-16 w-11 rounded-lg border-2 text-2xl font-black shadow transition sm:w-12
              ${!up ? 'rotate-3 border-neutral-400 bg-neutral-300 text-neutral-400 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-600'
                : sel ? '-translate-y-2 border-violet-500 bg-violet-200 text-violet-900 dark:bg-violet-800 dark:text-white'
                : 'border-amber-700 bg-gradient-to-b from-amber-100 to-amber-300 text-amber-900'}`}>
            {up ? t : '·'}
          </button>
        );
      })}
    </div>
  );
  return (
    <div data-testid="shut-box-board" data-phase={s.phase} data-score={score} data-round={s.round} data-you-wins={s.youWins} data-cpu-wins={s.cpuWins} data-open-sum={sum(s.open)} data-rolls={s.rolls}>
      <Hud items={[['Score', score], ['Best', best], ['Round', s.round], ['You', `${s.youWins} 🏆`], ['CPU', `${s.cpuWins} 🏆`]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {paused ? 'Paused.' : s.phase === 'ready' ? '🎲 Shut the Box — flip tiles matching each roll; lowest leftover wins the round. First to 3 rounds!' : s.msg}
      </p>
      <div className="rounded-2xl bg-gradient-to-br from-emerald-700 to-teal-900 p-4 shadow">
        <div className="mb-1 text-center text-sm font-bold text-white/85">Your box — {sum(s.open)} still up{s.youScore !== null ? ` · round score ${s.youScore}` : ''}</div>
        {tileRow(s.open, s.phase === 'flip' && !paused)}
        <div className="mt-3 text-center text-5xl text-white" aria-label={s.dice.length ? `Dice ${s.dice.join(' and ')}` : 'No dice'}>
          {s.dice.length ? s.dice.map(dieFace).join(' ') : '🎲'}
        </div>
        {(s.phase === 'cpu' || s.phase === 'round-over' || s.phase === 'over') && (
          <>
            <div className="mb-1 mt-4 text-center text-sm font-bold text-white/85">CPU box — {sum(s.cpuOpen)} still up{s.cpuScore !== null ? ` · round score ${s.cpuScore}` : ''}</div>
            {tileRow(s.cpuOpen, false)}
            <div className="mt-2 text-center text-4xl text-white/90">{s.cpuDice.length ? s.cpuDice.map(dieFace).join(' ') : ''}</div>
          </>
        )}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {s.phase === 'roll' && (
          <>
            <button type="button" className="btn-primary" disabled={paused} onClick={() => roll(false)}>🎲 Roll two dice</button>
            {sum(s.open) <= 6 && <button type="button" className="btn-secondary" disabled={paused} onClick={() => roll(true)}>Roll one die</button>}
          </>
        )}
        {s.phase === 'flip' && (
          <>
            <button type="button" className="btn-primary" disabled={!canFlip || paused} onClick={flip}>
              Flip {selected.size ? [...selected].sort((a, b) => a - b).join(' + ') + ` = ${sum([...selected])}` : ''} / {rollTotal}
            </button>
            <button type="button" className="btn-secondary" disabled={paused} onClick={hint}>💡 Hint</button>
          </>
        )}
        {s.phase === 'round-over' && <button type="button" className="btn-primary" onClick={nextRound}>Next round ▶</button>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">R = roll · number keys pick tiles · Enter = flip · H = hint · remaining total ≤ 6 may roll one die · shut every tile for a perfect 0.</p>
    </div>
  );
}
