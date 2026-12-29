import { useCallback, useEffect, useRef, useState } from 'react';
import { Layers, Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys } from '../lib/game';

type Tile = [number, number];
const pips = (t: Tile) => t[0] + t[1];
const handPips = (h: Tile[]) => h.reduce((s, t) => s + pips(t), 0);
const key = (t: Tile) => `${t[0]}-${t[1]}`;
const DOTS: Record<number, [number, number][]> = {
  0: [], 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
function Half({ n, small }: { n: number; small?: boolean }) {
  return (
    <span className={`relative block ${small ? 'h-7 w-7' : 'h-9 w-9'}`}>
      {DOTS[n].map(([x, y], i) => (
        <span key={i} className="absolute h-[18%] w-[18%] rounded-full bg-neutral-900"
          style={{ left: `${8 + x * 34}%`, top: `${8 + y * 34}%` }} />
      ))}
    </span>
  );
}
function DominoTile({ tile, vertical, small, dim }: { tile: Tile; vertical?: boolean; small?: boolean; dim?: boolean }) {
  return (
    <span className={`inline-flex ${vertical ? 'flex-col' : 'flex-row'} items-center rounded-lg border-2 border-neutral-300 bg-gradient-to-br from-white to-neutral-200 shadow ${dim ? 'opacity-45' : ''}`}>
      <Half n={tile[0]} small={small} />
      <span className={vertical ? 'h-0.5 w-4/5 bg-neutral-400' : 'h-4/5 w-0.5 bg-neutral-400'} />
      <Half n={tile[1]} small={small} />
    </span>
  );
}

interface Deal { player: Tile[]; cpu: Tile[]; yard: Tile[] }
function deal(): Deal {
  const all: Tile[] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) all.push([a, b]);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return { player: all.slice(0, 7), cpu: all.slice(7, 14), yard: all.slice(14) };
}
const canPlay = (t: Tile, ends: [number, number] | null) => !ends || t.includes(ends[0]) || t.includes(ends[1]);

export default function Dominoes() {
  const [player, setPlayer] = useState<Tile[]>([]);
  const [cpu, setCpu] = useState<Tile[]>([]);
  const [yard, setYard] = useState<Tile[]>([]);
  const [chain, setChain] = useState<Tile[]>([]); // oriented left->right
  const [selected, setSelected] = useState<number | null>(null);
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'roundOver'>('ready');
  const [message, setMessage] = useState('Match the open ends. Empty your hand first!');
  const [score, setScore] = useState(0);
  const [cpuScore, setCpuScore] = useState(0);
  const [round, setRound] = useState(1);
  const timers = useRef<number[]>([]);
  const { best, submit } = useHighScore('dominoes');
  const ends: [number, number] | null = chain.length ? [chain[0][0], chain[chain.length - 1][1]] : null;
  const playable = player.map((t) => canPlay(t, ends));
  const anyPlayable = playable.some(Boolean);

  const newRound = useCallback((keepScore = true) => {
    timers.current.forEach(clearTimeout); timers.current = [];
    const d = deal();
    setPlayer(d.player); setCpu(d.cpu); setYard(d.yard); setChain([]); setSelected(null);
    if (!keepScore) { setScore(0); setCpuScore(0); setRound(1); }
    setStatus('playing');
    setMessage('Your lead — tap any domino to start the chain.');
  }, []);
  useEffect(() => { const d = deal(); setPlayer(d.player); setCpu(d.cpu); setYard(d.yard); }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const finishRound = useCallback((pHand: Tile[], cHand: Tile[], blocked: boolean) => {
    const pp = handPips(pHand); const cp = handPips(cHand);
    setStatus('roundOver');
    if (pp < cp) {
      const gain = cp - pp;
      setScore((s) => { const ns = s + gain; submit(ns); return ns; });
      setMessage(blocked ? `🔒 Blocked! You win the round +${gain} (${pp} vs ${cp} pips).` : `🏆 Domino! You win the round +${gain}.`);
      sfx.win();
    } else if (cp < pp) {
      const gain = pp - cp;
      setCpuScore((s) => s + gain);
      setMessage(blocked ? `🔒 Blocked — computer wins +${gain} (${cp} vs ${pp} pips).` : `🤖 Computer dominoes first and wins +${gain}.`);
      sfx.over();
    } else { setMessage('🤝 Blocked and tied on pips — no score this round.'); beep(440, 0.15); }
  }, [submit]);

  const cpuMove = useCallback((pHand: Tile[], cHand0: Tile[], yard0: Tile[], chain0: Tile[]) => {
    setMessage('🤖 Computer is thinking…');
    const t = window.setTimeout(() => {
      let cHand = [...cHand0]; let yardNow = [...yard0]; const chainNow = [...chain0];
      const curEnds: [number, number] | null = chainNow.length ? [chainNow[0][0], chainNow[chainNow.length - 1][1]] : null;
      let options = cHand.filter((tile) => canPlay(tile, curEnds));
      let drew = 0;
      while (!options.length && yardNow.length) {
        cHand.push(yardNow.pop()!); drew++;
        options = cHand.filter((tile) => canPlay(tile, curEnds));
      }
      if (!options.length) {
        setCpu(cHand); setYard(yardNow);
        const playerStuck = !pHand.some((tile) => canPlay(tile, curEnds));
        if (playerStuck) { finishRound(pHand, cHand, true); return; }
        setMessage('🤖 Computer cannot play and passes. Your turn!');
        return;
      }
      options.sort((a, b) => pips(b) - pips(a));
      const tile = options[0];
      cHand = cHand.filter((x) => key(x) !== key(tile));
      if (!chainNow.length) chainNow.push(tile);
      else if (tile.includes(curEnds![1])) chainNow.push(tile[0] === curEnds![1] ? tile : [tile[1], tile[0]]);
      else chainNow.unshift(tile[1] === curEnds![0] ? tile : [tile[1], tile[0]]);
      setCpu(cHand); setYard(yardNow); setChain(chainNow);
      beep(380, 0.07, 'triangle');
      if (!cHand.length) { finishRound(pHand, cHand, false); return; }
      setMessage(drew ? `Computer drew ${drew} and played ${tile[0]}-${tile[1]}. Your turn!` : `Computer played ${tile[0]}-${tile[1]}. Your turn!`);
    }, 750);
    timers.current.push(t);
  }, [finishRound]);

  const place = (idx: number, side: 'left' | 'right') => {
    const tile = player[idx];
    const pHand = player.filter((_, i) => i !== idx);
    const chainNow = [...chain];
    if (!chainNow.length) chainNow.push(tile);
    else if (side === 'right') chainNow.push(tile[0] === ends![1] ? tile : [tile[1], tile[0]]);
    else chainNow.unshift(tile[1] === ends![0] ? tile : [tile[1], tile[0]]);
    setPlayer(pHand); setChain(chainNow); setSelected(null);
    beep(560, 0.06);
    if (!pHand.length) { finishRound(pHand, cpu, false); return; }
    cpuMove(pHand, cpu, yard, chainNow);
  };

  const clickTile = (idx: number) => {
    if (status !== 'playing' || !playable[idx]) return;
    if (!ends) { place(idx, 'right'); return; }
    const t = player[idx];
    const leftOk = t.includes(ends[0]); const rightOk = t.includes(ends[1]);
    if (leftOk && rightOk && ends[0] !== ends[1]) { setSelected(selected === idx ? null : idx); sfx.click(); return; }
    place(idx, rightOk ? 'right' : 'left');
  };
  const draw = () => {
    if (status !== 'playing' || anyPlayable) return;
    if (yard.length) {
      const y = [...yard]; const tile = y.pop()!;
      setYard(y); setPlayer([...player, tile]); beep(300, 0.06);
      setMessage(canPlay(tile, ends) ? `Drew ${tile[0]}-${tile[1]} — you can play it!` : `Drew ${tile[0]}-${tile[1]} — still stuck, draw again.`);
    } else {
      setMessage('Boneyard empty — you pass.');
      cpuMove(player, cpu, yard, chain);
    }
  };
  useKeys((e) => {
    if (e.key >= '1' && e.key <= '9') { const i = Number(e.key) - 1; if (i < player.length) clickTile(i); }
    if (e.key === 'd') draw();
    if (e.key === 'p' || e.key === 'Escape') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
  }, [status, player, chain, yard, selected]);

  return (
    <div>
      <Hud items={[['Round', round], ['Score', score], ['CPU score', cpuScore], ['Chain', chain.length], ['Best', best]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setStatus('paused')}><Pause size={15} /> Pause</button>
          : <button type="button" className="btn-primary !px-4 !py-2" onClick={status === 'paused' ? () => setStatus('playing') : status === 'roundOver' ? () => { setRound((r) => r + 1); newRound(true); } : () => newRound(false)}>
              <Play size={15} /> {status === 'paused' ? 'Resume' : status === 'roundOver' ? 'Next round' : 'Play'}
            </button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => newRound(false)}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 text-center font-semibold" data-testid="dom-message" aria-live="polite">{status === 'paused' ? '⏸ Paused' : message}</p>

      <div className="relative mx-auto max-w-[760px] rounded-2xl bg-gradient-to-b from-emerald-700 to-emerald-900 p-4 shadow-xl">
        {status === 'paused' && <div className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-black/55 text-2xl font-black text-white">⏸ Paused</div>}
        <div className="mb-3 flex items-center justify-between text-white">
          <span className="font-bold">🤖 Computer</span>
          <span className="flex gap-1" aria-label={`Computer has ${cpu.length} dominoes`}>
            {cpu.map((_, i) => <span key={i} className="block h-9 w-5 rounded border border-neutral-300 bg-gradient-to-br from-violet-500 to-pink-600 shadow" />)}
          </span>
          <span className="text-sm font-semibold">{cpu.length} tiles · {handPips(cpu)} pips</span>
        </div>

        <div className="flex min-h-[104px] items-center gap-2 overflow-x-auto rounded-xl bg-black/25 px-3 py-3" data-testid="dom-chain">
          {selected !== null && ends && (
            <button type="button" data-end="left" onClick={() => place(selected, 'left')}
              className="shrink-0 rounded-xl bg-amber-400 px-3 py-4 text-sm font-black text-neutral-900 shadow hover:bg-amber-300">
              ◀ {ends[0]}
            </button>
          )}
          {chain.length === 0
            ? <p className="w-full text-center font-semibold text-emerald-100/80">The chain starts here — play any domino.</p>
            : chain.map((t, i) => (
              <span key={i} className="shrink-0"><DominoTile tile={t} vertical={t[0] === t[1]} small /></span>
            ))}
          {selected !== null && ends && (
            <button type="button" data-end="right" onClick={() => place(selected, 'right')}
              className="shrink-0 rounded-xl bg-amber-400 px-3 py-4 text-sm font-black text-neutral-900 shadow hover:bg-amber-300">
              {ends[1]} ▶
            </button>
          )}
        </div>
        {ends && <p className="mt-2 text-center text-sm font-bold text-emerald-100">Open ends: {ends[0]} and {ends[1]}</p>}

        <div className="mt-4 flex flex-wrap items-end justify-center gap-2">
          {player.map((t, i) => (
            <button key={key(t)} type="button" data-tile={key(t)} data-playable={playable[i] ? 1 : 0}
              onClick={() => clickTile(i)} disabled={status !== 'playing' || !playable[i]}
              aria-label={`Domino ${t[0]} ${t[1]}${playable[i] ? ', playable' : ''}`}
              className={`rounded-lg transition ${selected === i ? '-translate-y-2 ring-4 ring-amber-300' : playable[i] && status === 'playing' ? 'hover:-translate-y-1.5 ring-2 ring-emerald-300' : ''}`}>
              <DominoTile tile={t} vertical dim={status === 'playing' && !playable[i]} />
            </button>
          ))}
          {player.length === 0 && status !== 'ready' && <p className="py-4 text-xl font-black text-white">🎉 Hand empty!</p>}
        </div>
        <div className="mt-4 flex items-center justify-center gap-3">
          <button type="button" className="btn-primary !px-5 !py-2" onClick={draw} disabled={status !== 'playing' || anyPlayable}>
            <Layers size={15} /> {yard.length ? `Draw (${yard.length} in boneyard)` : 'Pass'}
          </button>
          <span className="text-sm font-semibold text-emerald-100">Your pips: {handPips(player)}</span>
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">Glowing dominoes can be played. If a tile fits both ends, pick a side. No move? Draw from the boneyard. Keys 1–9 play, D draws.</p>
    </div>
  );
}
