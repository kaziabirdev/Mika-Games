import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dices, Pause, Play, RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

// Points 0..23. Player (pink, +) travels 23 -> 0, home 0..5, bears off past 0.
// CPU (dark, -) travels 0 -> 23, home 18..23, bears off past 23.
type Side = 1 | -1;
interface Move { from: number; to: number; die: number } // from/to: -1 = bar/off for player side encoding handled below
interface State { pts: number[]; bar: Record<string, number>; off: Record<string, number> }

const startState = (): State => {
  const pts = Array(24).fill(0);
  pts[23] = 2; pts[12] = 5; pts[7] = 3; pts[5] = 5;
  pts[0] = -2; pts[11] = -5; pts[16] = -3; pts[18] = -5;
  return { pts, bar: { '1': 0, '-1': 0 }, off: { '1': 0, '-1': 0 } };
};
const clone = (s: State): State => ({ pts: [...s.pts], bar: { ...s.bar }, off: { ...s.off } });
const dir = (side: Side) => (side === 1 ? -1 : 1);
const homeRange = (side: Side) => (side === 1 ? [0, 5] : [18, 23]);
const allHome = (s: State, side: Side) => {
  if (s.bar[String(side)] > 0) return false;
  const [a, b] = homeRange(side);
  return s.pts.every((v, i) => !(Math.sign(v) === side && (i < a || i > b)));
};
function legalMoves(s: State, side: Side, dice: number[]): Move[] {
  const out: Move[] = [];
  const uniq = [...new Set(dice)];
  for (const die of uniq) {
    const sources: number[] = [];
    if (s.bar[String(side)] > 0) sources.push(-1);
    else s.pts.forEach((v, i) => { if (Math.sign(v) === side) sources.push(i); });
    for (const from of sources) {
      let to: number;
      if (from === -1) to = side === 1 ? 24 - die : die - 1;
      else to = from + dir(side) * die;
      const bearing = side === 1 ? to < 0 : to > 23;
      if (bearing) {
        if (!allHome(s, side)) continue;
        const exact = side === 1 ? from === die - 1 : from === 24 - die;
        if (!exact) {
          // higher die allowed only if no checker farther from off
          const farther = s.pts.some((v, i) => Math.sign(v) === side && (side === 1 ? i > from : i < from));
          if (farther) continue;
        }
        out.push({ from, to: side === 1 ? -2 : 24, die });
        continue;
      }
      const v = s.pts[to];
      if (Math.sign(v) === -side && Math.abs(v) >= 2) continue; // blocked
      out.push({ from, to, die });
    }
  }
  return out;
}
function applyMove(s: State, side: Side, m: Move): State {
  const n = clone(s);
  if (m.from === -1) n.bar[String(side)]--; else n.pts[m.from] -= side;
  if (m.to === -2 || m.to === 24) n.off[String(side)]++;
  else {
    if (Math.sign(n.pts[m.to]) === -side && Math.abs(n.pts[m.to]) === 1) {
      n.pts[m.to] = 0; n.bar[String(-side)]++; // hit!
    }
    n.pts[m.to] += side;
  }
  return n;
}
const pip = (s: State, side: Side) =>
  s.pts.reduce((sum, v, i) => sum + (Math.sign(v) === side ? Math.abs(v) * (side === 1 ? i + 1 : 24 - i) : 0), 0) + s.bar[String(side)] * 25;

function cpuTurn(s0: State, dice0: number[]): { state: State; moves: Move[] } {
  let s = clone(s0); let dice = [...dice0]; const moves: Move[] = [];
  while (dice.length) {
    const options = legalMoves(s, -1, dice);
    if (!options.length) break;
    let best = options[0]; let bestScore = -Infinity;
    for (const m of options) {
      const ns = applyMove(s, -1, m);
      let score = -pip(ns, -1) * 2 + pip(ns, 1) * 0.6 + ns.off['-1'] * 30;
      if (ns.bar['1'] > s.bar['1']) score += 26; // hit
      ns.pts.forEach((v) => { if (v === -1) score -= 7; if (v <= -2) score += 4; }); // blot penalty / made points
      score += Math.random() * 3;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    s = applyMove(s, -1, best); moves.push(best);
    dice.splice(dice.indexOf(best.die), 1);
  }
  return { state: s, moves };
}

export default function Backgammon() {
  const [state, setState] = useState<State>(startState);
  const [dice, setDice] = useState<number[]>([]);
  const [turn, setTurn] = useState<Side>(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [message, setMessage] = useState('Roll the dice. Race all 15 checkers home and bear them off!');
  const [wins, setWins] = useState(0);
  const history = useRef<{ state: State; dice: number[] }[]>([]);
  const timers = useRef<number[]>([]);
  const { best, submit } = useHighScore('backgammon');
  const stateRef = useRef(state); stateRef.current = state;

  const moves = useMemo(() => (status === 'playing' && turn === 1 ? legalMoves(state, 1, dice) : []), [state, dice, turn, status]);
  const dests = selected === null ? [] : moves.filter((m) => m.from === selected);

  const endCheck = useCallback((s: State): boolean => {
    if (s.off['1'] >= 15) {
      setStatus('over'); setWins((w) => w + 1); submit(100 + Math.max(0, 15 - s.off['-1']) * 10);
      setMessage('🏆 You win! All 15 checkers borne off.'); sfx.win(); return true;
    }
    if (s.off['-1'] >= 15) {
      setStatus('over'); submit(s.off['1'] * 5);
      setMessage('🤖 Computer wins this time. Rematch?'); sfx.over(); return true;
    }
    return false;
  }, [submit]);

  const runCpu = useCallback((s: State) => {
    setTurn(-1); setMessage('🤖 Computer is thinking…');
    const t = window.setTimeout(() => {
      const d1 = 1 + Math.floor(Math.random() * 6); const d2 = 1 + Math.floor(Math.random() * 6);
      const roll = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
      setDice(roll); beep(300, 0.08, 'square', 0.03);
      const { state: ns, moves: cm } = cpuTurn(s, roll);
      const t2 = window.setTimeout(() => {
        setState(ns); setDice([]); setSelected(null);
        if (endCheck(ns)) return;
        setTurn(1);
        setMessage(cm.length ? `Computer rolled ${d1} & ${d2}. Your turn — roll!` : `Computer rolled ${d1} & ${d2} but had no move. Your turn!`);
      }, 650);
      timers.current.push(t2);
    }, 600);
    timers.current.push(t);
  }, [endCheck]);

  const roll = () => {
    if (status !== 'playing' || turn !== 1 || dice.length) return;
    const d1 = 1 + Math.floor(Math.random() * 6); const d2 = 1 + Math.floor(Math.random() * 6);
    const rollDice = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
    beep(300, 0.08, 'square', 0.03);
    if (!legalMoves(state, 1, rollDice).length) {
      setDice(rollDice); setMessage(`Rolled ${d1} & ${d2} — no legal move! Turn passes…`); sfx.hit();
      const t = window.setTimeout(() => { setDice([]); runCpu(stateRef.current); }, 1100);
      timers.current.push(t); return;
    }
    setDice(rollDice); history.current = [];
    setMessage(d1 === d2 ? `🎲 Doubles ${d1}! Four moves. Tap a pink checker.` : `🎲 Rolled ${d1} & ${d2}. Tap a pink checker.`);
  };

  const doMove = (m: Move) => {
    history.current.push({ state: clone(state), dice: [...dice] });
    const hit = m.to >= 0 && m.to <= 23 && state.pts[m.to] === -1;
    const ns = applyMove(state, 1, m);
    const nd = [...dice]; nd.splice(nd.indexOf(m.die), 1);
    setState(ns); setDice(nd); setSelected(null);
    if (hit) { setMessage('💥 Hit! Computer checker sent to the bar.'); sfx.score(); } else beep(520, 0.05);
    if (endCheck(ns)) return;
    if (!nd.length) { setMessage('Turn complete.'); runCpu(ns); }
    else if (!legalMoves(ns, 1, nd).length) {
      setMessage('No more legal moves. Turn passes…');
      const t = window.setTimeout(() => { setDice([]); runCpu(ns); }, 1000);
      timers.current.push(t);
    }
  };

  const clickPoint = (i: number) => {
    if (status !== 'playing' || turn !== 1 || !dice.length) return;
    const dest = dests.find((m) => m.to === i);
    if (dest) { doMove(dest); return; }
    if (moves.some((m) => m.from === i)) { setSelected(i === selected ? null : i); sfx.click(); }
  };
  const clickBar = () => {
    if (status === 'playing' && turn === 1 && moves.some((m) => m.from === -1)) setSelected(selected === -1 ? null : -1);
  };
  const clickOff = () => {
    const dest = dests.find((m) => m.to === -2);
    if (dest) doMove(dest);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (!prev || turn !== 1) return;
    setState(prev.state); setDice(prev.dice); setSelected(null); sfx.click();
  };
  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout); timers.current = [];
    setState(startState()); setDice([]); setTurn(1); setSelected(null); history.current = [];
    setMessage('Roll the dice. Race all 15 checkers home and bear them off!');
  }, []);
  const start = () => { reset(); setStatus('playing'); sfx.click(); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useKeys((e) => {
    if (e.code === 'Space') { e.preventDefault(); if (status === 'playing' && turn === 1 && !dice.length) roll(); else if (status !== 'playing') start(); }
    if (e.key === 'u') undo();
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [status, turn, dice, state]);

  const renderPoint = (i: number, top: boolean) => {
    const v = state.pts[i]; const n = Math.abs(v);
    const isDest = dests.some((m) => m.to === i);
    const movable = moves.some((m) => m.from === i);
    return (
      <button key={i} type="button" data-point={i} data-movable={movable ? 1 : 0} data-dest={isDest ? 1 : 0} onClick={() => clickPoint(i)}
        aria-label={`Point ${i + 1}${n ? `, ${n} ${v > 0 ? 'pink' : 'dark'} checkers` : ''}`}
        className={`relative flex h-28 flex-1 flex-col items-center sm:h-36 ${top ? 'justify-start pt-1' : 'justify-end pb-1'} ${isDest ? 'bg-emerald-400/40' : ''} ${selected === i ? 'bg-amber-300/50' : ''} rounded-md transition`}>
        <span aria-hidden className={`absolute inset-x-1 ${top ? 'top-0' : 'bottom-0'} h-24 sm:h-32 ${i % 2 ? 'bg-amber-700/70' : 'bg-amber-200/80'}`}
          style={{ clipPath: top ? 'polygon(0 0,100% 0,50% 100%)' : 'polygon(0 100%,100% 100%,50% 0)' }} />
        <span className={`relative z-10 flex flex-col ${top ? '' : 'flex-col-reverse'} items-center`}>
          {Array.from({ length: Math.min(n, 5) }).map((_, k) => (
            <span key={k} className={`grid h-5 w-5 place-items-center rounded-full border-2 text-[9px] font-black shadow sm:h-7 sm:w-7 sm:text-[10px] ${v > 0 ? 'border-pink-700 bg-pink-500 text-white' : 'border-neutral-900 bg-neutral-800 text-white'} ${movable && k === Math.min(n, 5) - 1 ? 'ring-2 ring-amber-300' : ''}`}>
              {k === Math.min(n, 5) - 1 && n > 5 ? n : ''}
            </span>
          ))}
        </span>
        <span className={`absolute ${top ? 'bottom-0.5' : 'top-0.5'} text-[9px] font-bold text-amber-100/80`}>{i + 1}</span>
      </button>
    );
  };

  return (
    <div>
      <Hud items={[['Off', `${state.off['1']} / 15`], ['CPU off', state.off['-1']], ['Pips', pip(state, 1)], ['Wins', wins], ['Best', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : start}><Play size={15} /> {status === 'paused' ? 'Resume' : status === 'over' ? 'Play again' : 'Play'}</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={undo} disabled={!history.current.length || turn !== 1}><Undo2 size={15} /> Undo</button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="bg-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>

      <div className="relative mx-auto max-w-[760px] rounded-2xl bg-gradient-to-b from-amber-900 to-amber-950 p-2 shadow-xl sm:p-3" data-testid="bg-board">
        {status === 'paused' && <div className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-black/55 text-2xl font-black text-white">⏸ Paused</div>}
        <div className="flex gap-1">
          <div className="flex flex-1 gap-0.5">{[12, 13, 14, 15, 16, 17].map((i) => renderPoint(i, true))}</div>
          <button type="button" data-testid="bg-bar" onClick={clickBar} aria-label="Bar"
            className={`flex w-9 flex-col items-center justify-center gap-1 rounded-md bg-amber-950/80 text-white ${selected === -1 ? 'ring-2 ring-amber-300' : ''}`}>
            <span className="text-[9px] font-black tracking-widest [writing-mode:vertical-rl]">BAR</span>
            {state.bar['1'] > 0 && <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-pink-700 bg-pink-500 text-[10px] font-black">{state.bar['1']}</span>}
            {state.bar['-1'] > 0 && <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-neutral-900 bg-neutral-800 text-[10px] font-black">{state.bar['-1']}</span>}
          </button>
          <div className="flex flex-1 gap-0.5">{[18, 19, 20, 21, 22, 23].map((i) => renderPoint(i, true))}</div>
          <div className="flex w-9 flex-col items-center justify-center gap-1 rounded-md bg-black/35 text-white" aria-label={`Computer borne off ${state.off['-1']}`}>
            <span className="text-[9px] font-black">CPU</span><span className="text-lg font-black">{state.off['-1']}</span>
          </div>
        </div>
        <div className="my-1.5 flex items-center justify-center gap-3 rounded-lg bg-black/30 py-1.5">
          <span className="text-sm font-bold text-amber-100">{turn === 1 ? '🩷 Your turn' : '🤖 CPU turn'}</span>
          <span className="flex gap-1.5" aria-label={`Dice ${dice.join(' ')}`}>
            {dice.length ? dice.map((d, i) => <span key={i} data-die={d} className="grid h-8 w-8 place-items-center rounded-lg bg-white text-lg font-black text-neutral-900 shadow">{['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][d - 1]}</span>)
              : <span className="text-amber-100/60">🎲 🎲</span>}
          </span>
          <button type="button" className="btn-primary !px-4 !py-1.5" onClick={roll} disabled={status !== 'playing' || turn !== 1 || dice.length > 0}>
            <Dices size={15} /> Roll
          </button>
        </div>
        <div className="flex gap-1">
          <div className="flex flex-1 gap-0.5">{[11, 10, 9, 8, 7, 6].map((i) => renderPoint(i, false))}</div>
          <div className="w-9 rounded-md bg-amber-950/80" />
          <div className="flex flex-1 gap-0.5">{[5, 4, 3, 2, 1, 0].map((i) => renderPoint(i, false))}</div>
          <button type="button" data-testid="bg-off" onClick={clickOff} aria-label={`Your borne off ${state.off['1']}, tap to bear off`}
            className={`flex w-9 flex-col items-center justify-center gap-1 rounded-md text-white ${dests.some((m) => m.to === -2) ? 'bg-emerald-500/70 ring-2 ring-emerald-300' : 'bg-black/35'}`}>
            <span className="text-[9px] font-black">OFF</span><span className="text-lg font-black">{state.off['1']}</span>
          </button>
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Pink moves right-to-left along the bottom home board. Land on a lone dark checker to hit it to the bar. Two or more dark checkers block a point. Space rolls, U undoes.</p>
    </div>
  );
}
