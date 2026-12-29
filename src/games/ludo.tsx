import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

// Standard 52-square Ludo track on a 15x15 board, [row, col].
const PATH: [number, number][] = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0],
];
const HOME_COL: [number, number][][] = [
  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  [[1,7],[2,7],[3,7],[4,7],[5,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9]],
  [[13,7],[12,7],[11,7],[10,7],[9,7]],
];
const START = [0, 13, 26, 39];
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const PLAYERS = [
  { name: 'Red', emoji: '🔴', color: '#ef4444', soft: '#fecaca', base: [0, 0] },
  { name: 'Green', emoji: '🟢', color: '#22c55e', soft: '#bbf7d0', base: [0, 9] },
  { name: 'Yellow', emoji: '🟡', color: '#eab308', soft: '#fef08a', base: [9, 9] },
  { name: 'Blue', emoji: '🔵', color: '#3b82f6', soft: '#bfdbfe', base: [9, 0] },
] as const;
const FINISH = 56; // progress: -1 base, 0..50 track, 51..55 home column, 56 finished
type Mode = 'cpu2' | 'cpu4' | 'local2' | 'local4';
const MODE_PLAYERS: Record<Mode, number> = { cpu2: 2, cpu4: 4, local2: 2, local4: 4 };

function cellOf(player: number, progress: number, token: number): [number, number] {
  if (progress === -1) {
    const [br, bc] = PLAYERS[player].base;
    return [br + 1.6 + Math.floor(token / 2) * 2.6, bc + 1.6 + (token % 2) * 2.6];
  }
  if (progress >= FINISH) return [7 + (player - 1.5) * 0.55, 7 + (token - 1.5) * 0.55];
  if (progress > 50) return HOME_COL[player][progress - 51];
  return PATH[(START[player] + progress) % 52];
}

export default function Ludo() {
  const [mode, setMode] = useState<Mode>('cpu4');
  const [tokens, setTokens] = useState<number[][]>(() => PLAYERS.map(() => [-1, -1, -1, -1]));
  const [turn, setTurn] = useState(0);
  const [dice, setDice] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState(-1);
  const [message, setMessage] = useState('Red to roll — you need a 6 to leave base!');
  const [captures, setCaptures] = useState(0);
  const { best, submit } = useHighScore('ludo');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stateRef = useRef({ tokens, turn, dice, paused, winner, mode });
  stateRef.current = { tokens, turn, dice, paused, winner, mode };

  const nPlayers = MODE_PLAYERS[mode];
  const isCpu = useCallback((p: number) => mode.startsWith('cpu') && p !== 0, [mode]);
  const score = tokens[0].filter((t) => t >= FINISH).length * 100 + captures * 25;
  useEffect(() => { submit(score); }, [score, submit]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };

  const legalMoves = useCallback((board: number[][], player: number, roll: number) =>
    board[player].map((t, i) => ({ t, i })).filter(({ t }) =>
      (t === -1 && roll === 6) || (t >= 0 && t + roll <= FINISH)).map(({ i }) => i), []);

  const reset = useCallback((m: Mode) => {
    timers.current.forEach(clearTimeout); timers.current = [];
    setTokens(PLAYERS.map(() => [-1, -1, -1, -1]));
    setTurn(0); setDice(0); setRolling(false); setMoving(false);
    setPaused(false); setWinner(-1); setCaptures(0);
    setMessage('Red to roll — you need a 6 to leave base!');
    void m;
  }, []);

  const nextTurn = useCallback((board: number[][], player: number, extra: boolean) => {
    setDice(0);
    if (board[player].every((t) => t >= FINISH)) {
      setWinner(player);
      setMessage(`${PLAYERS[player].emoji} ${PLAYERS[player].name} wins the game! 🎉`);
      if (player === 0) sfx.win(); else sfx.over();
      return;
    }
    const next = extra ? player : (player + 1) % MODE_PLAYERS[stateRef.current.mode];
    setTurn(next);
    setMessage(extra
      ? `${PLAYERS[player].name} rolls again!`
      : `${PLAYERS[next].emoji} ${PLAYERS[next].name} to roll.`);
  }, []);

  const doMove = useCallback((player: number, tokenIdx: number, roll: number) => {
    const board = stateRef.current.tokens.map((row) => [...row]);
    const from = board[player][tokenIdx];
    const to = from === -1 ? 0 : from + roll;
    setMoving(true);
    const steps: number[] = [];
    if (from === -1) steps.push(0);
    else for (let p = from + 1; p <= to; p++) steps.push(p);
    steps.forEach((p, k) => {
      later(() => {
        setTokens((prev) => {
          const b = prev.map((row) => [...row]);
          b[player][tokenIdx] = p;
          stateRef.current.tokens = b;
          return b;
        });
        beep(500 + k * 40, 0.05);
      }, 190 * (k + 1));
    });
    later(() => {
      const b = stateRef.current.tokens.map((row) => [...row]);
      let captured = false;
      if (to >= 0 && to <= 50) {
        const abs = (START[player] + to) % 52;
        if (!SAFE.has(abs)) {
          for (let op = 0; op < MODE_PLAYERS[stateRef.current.mode]; op++) {
            if (op === player) continue;
            b[op] = b[op].map((t) => {
              if (t >= 0 && t <= 50 && (START[op] + t) % 52 === abs) { captured = true; return -1; }
              return t;
            });
          }
        }
      }
      setTokens(b); stateRef.current.tokens = b;
      if (captured) {
        sfx.hit();
        if (player === 0) setCaptures((c) => c + 1);
        setMessage(`${PLAYERS[player].name} captured a token! 💥`);
      }
      if (to >= FINISH) sfx.score();
      setMoving(false);
      later(() => nextTurn(b, player, roll === 6 || captured || to >= FINISH), captured ? 650 : 250);
    }, 190 * steps.length + 120);
  }, [nextTurn]);

  const aiPick = useCallback((board: number[][], player: number, roll: number, moves: number[]) => {
    let bestMove = moves[0]; let bestScore = -Infinity;
    for (const i of moves) {
      const t = board[player][i];
      const to = t === -1 ? 0 : t + roll;
      let s = to;
      if (t === -1) s += 30;
      if (to >= FINISH) s += 60;
      if (to > 50 && to < FINISH) s += 25;
      if (to >= 0 && to <= 50) {
        const abs = (START[player] + to) % 52;
        if (SAFE.has(abs)) s += 18;
        for (let op = 0; op < MODE_PLAYERS[stateRef.current.mode]; op++) {
          if (op === player) continue;
          if (board[op].some((ot) => ot >= 0 && ot <= 50 && (START[op] + ot) % 52 === abs) && !SAFE.has(abs)) s += 80;
        }
      }
      if (s > bestScore) { bestScore = s; bestMove = i; }
    }
    return bestMove;
  }, []);

  const roll = useCallback(() => {
    const s = stateRef.current;
    if (rolling || moving || s.paused || s.winner >= 0 || s.dice !== 0) return;
    setRolling(true);
    let ticks = 0;
    const iv = setInterval(() => {
      setDice(1 + Math.floor(Math.random() * 6));
      beep(300 + Math.random() * 300, 0.03);
      if (++ticks >= 8) {
        clearInterval(iv);
        const value = 1 + Math.floor(Math.random() * 6);
        setDice(value); setRolling(false);
        const player = stateRef.current.turn;
        const moves = legalMoves(stateRef.current.tokens, player, value);
        if (moves.length === 0) {
          setMessage(`${PLAYERS[player].name} rolled ${value} — no move possible.`);
          later(() => nextTurn(stateRef.current.tokens, player, value === 6), 900);
        } else if (isCpu(player)) {
          setMessage(`${PLAYERS[player].name} rolled ${value}.`);
          later(() => doMove(player, aiPick(stateRef.current.tokens, player, value, moves), value), 650);
        } else {
          setMessage(`${PLAYERS[player].name} rolled ${value} — tap a glowing token.`);
        }
      }
    }, 70);
    timers.current.push(iv as unknown as ReturnType<typeof setTimeout>);
  }, [rolling, moving, legalMoves, nextTurn, isCpu, doMove, aiPick]);

  // CPU auto-roll
  useEffect(() => {
    if (paused || winner >= 0 || dice !== 0 || rolling || moving) return;
    if (isCpu(turn)) { const t = setTimeout(roll, 800); return () => clearTimeout(t); }
  }, [turn, dice, paused, winner, rolling, moving, isCpu, roll]);

  const movable = useMemo(() => {
    if (dice === 0 || rolling || moving || winner >= 0 || isCpu(turn)) return new Set<number>();
    return new Set(legalMoves(tokens, turn, dice));
  }, [dice, rolling, moving, winner, turn, tokens, legalMoves, isCpu]);

  useKeys((e) => {
    if (e.code === 'Space') { e.preventDefault(); if (!isCpu(turn)) roll(); }
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && movable.has(n - 1)) doMove(turn, n - 1, dice);
  }, [roll, turn, movable, dice, doMove, isCpu]);

  const cellColor = (r: number, c: number): string => {
    for (let p = 0; p < 4; p++) {
      const [br, bc] = PLAYERS[p].base;
      if (r >= br && r < br + 6 && c >= bc && c < bc + 6) return PLAYERS[p].soft;
      if (HOME_COL[p].some(([hr, hc]) => hr === r && hc === c)) return PLAYERS[p].color;
      const [sr, sc] = PATH[START[p]];
      if (sr === r && sc === c) return PLAYERS[p].color;
    }
    if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return '#f5f3ff';
    const idx = PATH.findIndex(([pr, pc]) => pr === r && pc === c);
    if (idx >= 0 && SAFE.has(idx)) return '#fef3c7';
    if (idx >= 0) return '#ffffff';
    return 'transparent';
  };
  const isStar = (r: number, c: number) => {
    const idx = PATH.findIndex(([pr, pc]) => pr === r && pc === c);
    return idx >= 0 && SAFE.has(idx) && !START.includes(idx);
  };
  const DICE_FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

  return (
    <div>
      <Hud items={[['Turn', `${PLAYERS[turn].emoji} ${PLAYERS[turn].name}${isCpu(turn) ? ' (CPU)' : ''}`], ['Dice', dice ? DICE_FACE[dice] : '—'], ['Score', score], ['Best', Math.max(best, score)]]}>
        <select aria-label="Game mode" value={mode} onChange={(e) => { const m = e.target.value as Mode; setMode(m); reset(m); }}
          className="rounded-full border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold dark:border-neutral-700 dark:bg-neutral-900">
          <option value="cpu4">You vs 3 CPU</option>
          <option value="cpu2">You vs 1 CPU</option>
          <option value="local2">2 players</option>
          <option value="local4">4 players</option>
        </select>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>
          {paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => reset(mode)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="ludo-message" aria-live="polite">
        {paused ? '⏸ Paused' : message}
      </p>
      <div className="mx-auto w-full max-w-[560px]">
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl border-2 border-neutral-300 bg-neutral-100 shadow-inner dark:border-neutral-700 dark:bg-neutral-800"
          data-testid="ludo-board">
          {Array.from({ length: 225 }, (_, i) => {
            const r = Math.floor(i / 15); const c = i % 15;
            const bg = cellColor(r, c);
            if (bg === 'transparent') return null;
            const inBase = PLAYERS.some((p) => r >= p.base[0] && r < p.base[0] + 6 && c >= p.base[1] && c < p.base[1] + 6);
            return (
              <div key={i} className="absolute grid place-items-center text-[10px]"
                style={{
                  left: `${(c / 15) * 100}%`, top: `${(r / 15) * 100}%`,
                  width: `${100 / 15}%`, height: `${100 / 15}%`, background: bg,
                  border: inBase ? 'none' : '1px solid rgba(0,0,0,.14)',
                }}>
                {isStar(r, c) ? '⭐' : ''}
                {r === 7 && c === 7 ? '🏠' : ''}
              </div>
            );
          })}
          {PLAYERS.map((p) => (
            <div key={p.name} className="absolute rounded-2xl bg-white/85 shadow-inner"
              style={{ left: `${((p.base[1] + 1) / 15) * 100}%`, top: `${((p.base[0] + 1) / 15) * 100}%`, width: `${(4 / 15) * 100}%`, height: `${(4 / 15) * 100}%` }} />
          ))}
          {PLAYERS.slice(0, nPlayers).map((p, pi) => tokens[pi].map((prog, ti) => {
            const [r, c] = cellOf(pi, prog, ti);
            const canMove = pi === turn && movable.has(ti);
            // fan out tokens sharing a cell
            const sharing = PLAYERS.slice(0, nPlayers).flatMap((_, pj) => tokens[pj].map((t, tj) => ({ pj, tj, cell: cellOf(pj, t, tj) })))
              .filter((x) => x.cell[0] === r && x.cell[1] === c && prog >= 0 && prog < FINISH);
            const sIdx = sharing.findIndex((x) => x.pj === pi && x.tj === ti);
            const off = sharing.length > 1 ? (sIdx - (sharing.length - 1) / 2) * 0.22 : 0;
            return (
              <button key={`${pi}-${ti}`} type="button"
                data-token={`${pi}-${ti}`}
                aria-label={`${p.name} token ${ti + 1}${canMove ? ' — tap to move' : ''}`}
                disabled={!canMove}
                onClick={() => doMove(pi, ti, dice)}
                className={`absolute z-10 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white font-black text-white shadow-md transition-all duration-200 ${canMove ? 'animate-pulse cursor-pointer ring-4 ring-amber-300' : ''}`}
                style={{
                  left: `${((c + 0.5 + off) / 15) * 100}%`, top: `${((r + 0.5 + off) / 15) * 100}%`,
                  width: '5.4%', height: '5.4%', background: p.color, fontSize: 'clamp(8px, 2vw, 13px)',
                }}>
                {ti + 1}
              </button>
            );
          }))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        <button type="button" className="btn-primary !px-8 !py-3 text-base" disabled={dice !== 0 || rolling || moving || paused || winner >= 0 || isCpu(turn)} onClick={roll}>
          🎲 {winner >= 0 ? 'Game over' : isCpu(turn) ? `${PLAYERS[turn].name} is thinking…` : `Roll dice (${PLAYERS[turn].name})`}
        </button>
        <span className="text-sm opacity-70">Space = roll · keys 1–4 = move token · ⭐ = safe square</span>
      </div>
      {winner >= 0 && (
        <p className="mt-3 text-center text-lg font-black">
          {PLAYERS[winner].emoji} {PLAYERS[winner].name} wins!{' '}
          <button type="button" className="btn-primary ml-2" onClick={() => reset(mode)}>Play again</button>
        </p>
      )}
    </div>
  );
}
