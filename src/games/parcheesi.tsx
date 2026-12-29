import { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Parcheesi (streamlined one-die edition): race four pawns around the
// cross board, enter on 1 or 6, capture on unsafe squares, hide on
// safe stars, build blockades, and bring every pawn home exactly.
const TRACK: [number, number][] = [];
{
  // 52-square loop around a 15x15 cross board (row, col)
  const path: [number, number][] = [];
  for (let r = 5; r >= 0; r--) path.push([r, 6]);
  path.push([0, 7]);
  for (let r = 0; r <= 5; r++) path.push([r, 8]);
  for (let c = 9; c <= 14; c++) path.push([6, c]);
  path.push([7, 14]);
  for (let c = 14; c >= 9; c--) path.push([8, c]);
  for (let r = 9; r <= 14; r++) path.push([r, 8]);
  path.push([14, 7]);
  for (let r = 14; r >= 9; r--) path.push([r, 6]);
  for (let c = 5; c >= 0; c--) path.push([8, c]);
  path.push([7, 0]);
  for (let c = 0; c <= 5; c++) path.push([6, c]);
  TRACK.push(...path);
}
const START = [47, 21];
const SAFE = new Set([47, 8, 21, 34, 0, 13, 26, 39]);
const HOME_COL: [number, number][][] = [
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];
type Phase = 'ready' | 'roll' | 'move' | 'over';

export default function Parcheesi() {
  const [pawns, setPawns] = useState<number[][]>([[-1, -1, -1, -1], [-1, -1, -1, -1]]);
  const [turn, setTurn] = useState(0);
  const [dice, setDice] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [paused, setPaused] = useState(false);
  const [rolls, setRolls] = useState(0);
  const [captures, setCaptures] = useState(0);
  const [msg, setMsg] = useState('Race all 4 pawns home! Roll a 1 or 6 to enter a pawn.');
  const { best, submit } = useHighScore('parcheesi');
  const finished = pawns.map((ps) => ps.filter((p) => p >= 56).length);
  const score = finished[0] * 250 + pawns[0].reduce((a, p) => a + Math.max(0, p), 0) * 3 + captures * 60 + (phase === 'over' && finished[0] === 4 ? 500 : 0);

  const legal = (player: number, roll: number, state: number[][]): number[] => {
    const out: number[] = [];
    state[player].forEach((p, i) => {
      if (p >= 56) return;
      if (p === -1) { if (roll === 1 || roll === 6) out.push(i); return; }
      const dest = p + roll;
      if (dest > 56) return;
      if (dest < 51) {
        const sq = (START[player] + dest) % 52;
        const foes = state[1 - player].filter((q) => q >= 0 && q < 51 && (START[1 - player] + q) % 52 === sq).length;
        if (foes >= 2) return; // blockade cannot be landed on
      }
      out.push(i);
    });
    return out;
  };
  const movable = useMemo(() => (phase === 'move' ? legal(turn, dice, pawns) : []), [phase, turn, dice, pawns]);

  const start = () => {
    setPawns([[-1, -1, -1, -1], [-1, -1, -1, -1]]); setTurn(0); setDice(0);
    setPhase('roll'); setPaused(false); setRolls(0); setCaptures(0);
    setMsg('Your roll — 1 or 6 brings a pawn out!');
  };

  const applyMove = (player: number, pawnIdx: number, roll: number, state: number[][]) => {
    const next = state.map((ps) => [...ps]);
    const from = next[player][pawnIdx];
    const dest = from === -1 ? 0 : from + roll;
    next[player][pawnIdx] = dest;
    let note = '';
    let bonus = roll === 6;
    if (dest < 51) {
      const sq = (START[player] + dest) % 52;
      if (!SAFE.has(sq)) {
        next[1 - player] = next[1 - player].map((q) => {
          if (q >= 0 && q < 51 && (START[1 - player] + q) % 52 === sq) {
            note = player === 0 ? '💥 Capture! CPU pawn sent back to base. Bonus roll!' : '💥 CPU captured your pawn!';
            if (player === 0) setCaptures((c) => c + 1);
            bonus = true;
            return -1;
          }
          return q;
        });
      } else note = '⭐ Safe square — cannot be captured here.';
    }
    if (dest === 56) { note = player === 0 ? '🏠 Pawn home! Bonus roll!' : 'CPU brought a pawn home.'; bonus = true; }
    if (from === -1) note = player === 0 ? 'Pawn entered the board!' : 'CPU entered a pawn.';
    setPawns(next);
    sfx[note.includes('Capture') ? 'score' : 'click']();
    if (next[player].every((p) => p >= 56)) {
      setPhase('over');
      setMsg(player === 0 ? '🏆 All four pawns home — Parcheesi champion!' : 'CPU got all four pawns home first.');
      if (player === 0) { submit(score + 500); sfx.win(); } else sfx.over();
      return;
    }
    if (bonus) {
      setPhase('roll');
      setMsg(`${note} ${player === 0 ? 'Roll again!' : 'CPU rolls again…'}`);
    } else {
      setTurn(1 - player); setPhase('roll');
      setMsg(`${note} ${player === 0 ? 'CPU is rolling…' : 'Your roll!'}`);
    }
  };

  const rollDice = () => {
    if (phase !== 'roll' || paused) return;
    const roll = 1 + Math.floor(Math.random() * 6);
    setDice(roll); setRolls((r) => r + 1); sfx.click();
    const moves = legal(turn, roll, pawns);
    if (!moves.length) {
      setMsg(`${turn === 0 ? 'You' : 'CPU'} rolled ${roll} — no legal move. ${turn === 0 ? 'CPU next.' : 'Your roll!'}`);
      setTurn(1 - turn);
      return;
    }
    setPhase('move');
    setMsg(turn === 0 ? `You rolled ${roll} — tap a highlighted pawn.` : `CPU rolled ${roll}…`);
  };

  // CPU: roll, then pick the best move (capture > home > enter > advance)
  useEffect(() => {
    if (paused || turn !== 1 || phase === 'ready' || phase === 'over') return;
    const t = setTimeout(() => {
      if (phase === 'roll') rollDice();
      else if (phase === 'move') {
        const moves = legal(1, dice, pawns);
        if (!moves.length) { setTurn(0); setPhase('roll'); return; }
        const rank = (i: number) => {
          const p = pawns[1][i];
          const dest = p === -1 ? 0 : p + dice;
          let v = dest;
          if (p === -1) v += 30;
          if (dest === 56) v += 80;
          if (dest < 51) {
            const sq = (START[1] + dest) % 52;
            if (!SAFE.has(sq) && pawns[0].some((q) => q >= 0 && q < 51 && (START[0] + q) % 52 === sq)) v += 90;
            if (SAFE.has(sq)) v += 18;
          }
          return v;
        };
        applyMove(1, moves.sort((a, b) => rank(b) - rank(a))[0], dice, pawns);
      }
    }, 780);
    return () => clearTimeout(t);
  }, [turn, phase, paused, pawns, dice]); // eslint-disable-line

  useKeys((e) => { if (e.key === ' ') { e.preventDefault(); if (turn === 0) rollDice(); } }, [phase, turn, paused, pawns]);

  const cellOf = (player: number, p: number, i: number): [number, number] => {
    if (p === -1) return player === 0 ? [[1, 1], [1, 3], [3, 1], [3, 3]][i] as [number, number] : [[11, 11], [11, 13], [13, 11], [13, 13]][i] as [number, number];
    if (p >= 56) return [7, 7];
    if (p >= 51) return HOME_COL[player][p - 51];
    return TRACK[(START[player] + p) % 52];
  };
  const boardCells = useMemo(() => {
    const map = new Map<string, { player: number; i: number }[]>();
    pawns.forEach((ps, player) => ps.forEach((p, i) => {
      const [r, c] = cellOf(player, p, i);
      const key = `${r},${c}`;
      map.set(key, [...(map.get(key) ?? []), { player, i }]);
    }));
    return map;
  }, [pawns]);

  return (
    <div data-testid="parcheesi-board" data-phase={phase} data-turn={turn} data-rolls={rolls} data-home={finished[0]} data-cpu-home={finished[1]} data-captures={captures}>
      <Hud items={[['Score', score], ['Best', best], ['🏠 Home', `${finished[0]}/4`], ['🤖 CPU home', `${finished[1]}/4`], ['Dice', dice ? '⚀⚁⚂⚃⚄⚅'[dice - 1] : '—']]}>
        {phase === 'ready' || phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{paused ? 'Paused.' : msg}</p>
      <div className="mb-3 flex justify-center">
        <button type="button" className="btn-primary !px-8 !py-3 text-lg" disabled={phase !== 'roll' || turn !== 0 || paused} onClick={rollDice}>
          🎲 Roll dice {dice ? `· last ${dice}` : ''}
        </button>
      </div>
      <div className="mx-auto grid w-full max-w-[520px] grid-cols-[repeat(15,minmax(0,1fr))] gap-[2px] rounded-2xl bg-amber-100 p-2 dark:bg-amber-950">
        {Array.from({ length: 225 }, (_, idx) => {
          const r = Math.floor(idx / 15), c = idx % 15;
          const trackIdx = TRACK.findIndex(([tr, tc]) => tr === r && tc === c);
          const isHome0 = HOME_COL[0].some(([hr, hc]) => hr === r && hc === c);
          const isHome1 = HOME_COL[1].some(([hr, hc]) => hr === r && hc === c);
          const here = boardCells.get(`${r},${c}`) ?? [];
          const centre = r === 7 && c === 7;
          return (
            <div key={idx} className={`relative aspect-square rounded-[3px] text-center ${centre ? 'bg-amber-400' : isHome0 ? 'bg-red-300' : isHome1 ? 'bg-sky-300' : trackIdx >= 0 ? (SAFE.has(trackIdx) ? 'bg-emerald-300' : 'bg-white dark:bg-neutral-700') : 'bg-amber-200/60 dark:bg-amber-900/50'}`}>
              {trackIdx >= 0 && SAFE.has(trackIdx) && here.length === 0 && <span className="text-[9px] leading-none">⭐</span>}
              {centre && <span className="text-[10px] font-black">🏠</span>}
              <div className="absolute inset-0 flex flex-wrap items-center justify-center">
                {here.map(({ player, i }) => {
                  const canMove = turn === 0 && player === 0 && phase === 'move' && movable.includes(i) && !paused;
                  return (
                    <button key={`${player}-${i}`} type="button" data-pawn={`${player}-${i}`} disabled={!canMove}
                      aria-label={`${player === 0 ? 'Your' : 'CPU'} pawn ${i + 1}${canMove ? ' — tap to move' : ''}`}
                      onClick={() => applyMove(0, i, dice, pawns)}
                      className={`grid h-[78%] w-[78%] place-items-center rounded-full border-2 text-[11px] font-black text-white shadow ${player === 0 ? 'border-red-200 bg-red-600' : 'border-sky-200 bg-sky-600'} ${canMove ? 'ring-4 ring-amber-500' : ''} ${here.length > 1 ? '!h-[52%] !w-[52%] text-[8px]' : ''}`}>
                      {player === 0 ? '●' : '◆'}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">🔴 you vs 🔵 CPU · enter on 1/6 · ⭐ safe squares · capture for a bonus roll · two pawns together = blockade · exact roll home.</p>
    </div>
  );
}
