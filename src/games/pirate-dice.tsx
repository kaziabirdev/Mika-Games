import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Pirate Dice: the full Dudo/Perudo rules (the catalogue's Liar's Dice
// is the simpler version). Four pirates, five dice each, ones (aces)
// wild. Bidding on aces halves the quantity (rounded up); leaving
// aces needs double-plus-one. Call DUDO to challenge, or CALZA to claim
// the bid is EXACTLY right and win a die back. The first time a pirate
// drops to one die, the next round is PALAFICO: aces are not wild and
// the face is locked. Last pirate with dice wins the treasure.
const NAMES = ['You', 'Captain Red', 'Salty Sue', 'One-Eye Joe'];
const FACES = ['1', '2', '3', '4', '5', '6'];
// Dice drawn with pips (unicode dice glyphs tofu in some fonts)
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};
function Die({ value, small }: { value: number; small?: boolean }) {
  return (
    <span className={`relative inline-block rounded-md border-2 border-neutral-800 bg-white align-middle ${small ? 'h-6 w-6' : 'h-8 w-8'}`} aria-hidden>
      {PIPS[value].map(([r, c], i) => (
        <span key={i} className={`absolute rounded-full ${value === 1 ? 'bg-red-600' : 'bg-neutral-900'} ${small ? 'h-1 w-1' : 'h-1.5 w-1.5'}`}
          style={{ top: `${18 + r * 30}%`, left: `${18 + c * 30}%`, transform: 'translate(-50%,-50%)' }} />
      ))}
    </span>
  );
}
interface Bid { q: number; face: number; by: number }
interface G {
  dice: number[][]; counts: number[]; turn: number; bid: Bid | null;
  phase: 'bid' | 'reveal' | 'over'; palafico: boolean; palaficoDone: boolean[];
  opener: number; bids: number; rounds: number; message: string; revealMsg: string;
}
const roll = (n: number) => Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 6)).sort();
function newRound(counts: number[], opener: number, palafico: boolean, prev?: Partial<G>): G {
  return {
    dice: counts.map((c) => roll(c)), counts, turn: opener, bid: null,
    phase: 'bid', palafico, palaficoDone: prev?.palaficoDone ?? [false, false, false, false],
    opener, bids: prev?.bids ?? 0, rounds: (prev?.rounds ?? 0) + 1,
    message: palafico
      ? `🏴‍☠️ PALAFICO round! ${NAMES[opener]} open${opener === 0 ? '' : 's'} — aces NOT wild, face locked once bid.`
      : `${NAMES[opener]} open${opener === 0 ? '' : 's'} the bidding. Ones are wild!`,
    revealMsg: '',
  };
}
const newGame = (): G => newRound([5, 5, 5, 5], 0, false);
const alive = (g: G) => g.counts.map((c, i) => (c > 0 ? i : -1)).filter((i) => i >= 0);
const nextAlive = (g: G, from: number) => {
  for (let k = 1; k <= 4; k++) { const i = (from + k) % 4; if (g.counts[i] > 0) return i; }
  return from;
};
function validRaise(g: G, q: number, face: number): boolean {
  const total = g.counts.reduce((a, b) => a + b, 0);
  if (q < 1 || q > total || face < 1 || face > 6) return false;
  if (!g.bid) return g.palafico || face !== 1;
  const b = g.bid;
  if (g.palafico) return face === b.face && q > b.q;
  if (b.face !== 1) {
    if (face === 1) return q >= Math.ceil(b.q / 2);
    return q > b.q || (q === b.q && face > b.face);
  }
  if (face === 1) return q > b.q;
  return q >= 2 * b.q + 1;
}
function countFace(g: G, face: number): number {
  let n = 0;
  for (const hand of g.dice) for (const d of hand) {
    if (d === face) n++;
    else if (d === 1 && face !== 1 && !g.palafico) n++;
  }
  return n;
}
const ownMatch = (g: G, seat: number, face: number) =>
  g.dice[seat].filter((d) => d === face || (d === 1 && face !== 1 && !g.palafico)).length;

export default function PirateDice() {
  const [g, setG] = useState<G>(newGame);
  const [q, setQ] = useState(3);
  const [face, setFace] = useState(6);
  const [paused, setPaused] = useState(false);
  const { best, submit } = useHighScore('pirate-dice-wins');
  const winsRef = useRef(best);
  const countedRef = useRef(false);
  const gRef = useRef(g); gRef.current = g;

  const reset = useCallback(() => { setG(newGame()); setPaused(false); countedRef.current = false; }, []);
  const apply = useCallback((fn: (d: G) => void) => {
    setG((prev) => {
      const d: G = { ...prev, dice: prev.dice.map((h) => [...h]), counts: [...prev.counts], palaficoDone: [...prev.palaficoDone], bid: prev.bid ? { ...prev.bid } : null };
      fn(d);
      if (d.phase === 'over' && alive(d)[0] === 0 && !countedRef.current) {
        countedRef.current = true; winsRef.current += 1; submit(winsRef.current); sfx.win();
      } else if (d.phase === 'over') sfx.over();
      return d;
    });
  }, [submit]);

  const endRound = (d: G, loser: number, calzaCaller: number | null, text: string) => {
    d.phase = 'reveal';
    d.revealMsg = text;
    if (calzaCaller !== null) {
      // exact: caller regains a die; wrong: caller loses one (handled by loser param)
      if (loser === -1) d.counts[calzaCaller] = Math.min(5, d.counts[calzaCaller] + 1);
      else d.counts[loser]--;
    } else if (loser >= 0) d.counts[loser]--;
    const left = alive(d);
    if (left.length === 1) {
      d.phase = 'over';
      d.message = left[0] === 0 ? '🏆 Last pirate standing — the treasure is yours!' : `🏴‍☠️ ${NAMES[left[0]]} takes the treasure. Rematch?`;
    }
  };
  const doBid = (seat: number, bq: number, bface: number) => apply((d) => {
    d.bid = { q: bq, face: bface, by: seat };
    d.bids++;
    d.turn = nextAlive(d, seat);
    d.message = `${NAMES[seat]} bid${seat === 0 ? '' : 's'} ${bq} × ${FACES[bface - 1]}${bface === 1 ? ' (aces!)' : ''}. ${NAMES[d.turn]} to raise, DUDO or CALZA.`;
    sfx.click();
  });
  const doDudo = (seat: number) => apply((d) => {
    if (!d.bid) return;
    const actual = countFace(d, d.bid.face);
    const bidder = d.bid.by;
    const loser = actual >= d.bid.q ? seat : bidder;
    endRound(d, loser, null,
      `🎲 DUDO! There were ${actual} × ${FACES[d.bid.face - 1]}${d.palafico ? ' (aces not wild)' : ' counting wild ones'} — bid was ${d.bid.q}. ${NAMES[loser]} lose${loser === 0 ? '' : 's'} a die!`);
    d.opener = d.counts[loser] > 0 ? loser : nextAlive(d, loser);
    sfx.hit();
  });
  const doCalza = (seat: number) => apply((d) => {
    if (!d.bid) return;
    const actual = countFace(d, d.bid.face);
    const exact = actual === d.bid.q;
    endRound(d, exact ? -1 : seat, seat,
      exact
        ? `🎯 CALZA! Exactly ${actual} × ${FACES[d.bid.face - 1]} — ${NAMES[seat]} win${seat === 0 ? '' : 's'} a die back!`
        : `🎲 CALZA missed: there were ${actual}, bid was ${d.bid.q}. ${NAMES[seat]} lose${seat === 0 ? '' : 's'} a die.`);
    d.opener = d.counts[seat] > 0 ? seat : nextAlive(d, seat);
    if (exact) sfx.win(); else sfx.hit();
  });
  const continueRound = () => apply((d) => {
    // palafico trigger: first pirate at exactly one die who hasn't had it
    let palafico = false; let opener = d.opener;
    for (const i of alive(d)) {
      if (d.counts[i] === 1 && !d.palaficoDone[i]) { palafico = true; opener = i; d.palaficoDone[i] = true; break; }
    }
    const next = newRound(d.counts, opener, palafico, d);
    Object.assign(d, next);
  });

  const myTurn = g.phase === 'bid' && g.turn === 0 && !paused;
  const canCalza = myTurn && g.bid !== null && !g.palafico && alive(g).length > 2;

  // CPU driver
  useEffect(() => {
    if (paused || g.phase !== 'bid' || g.turn === 0) return;
    const t = window.setTimeout(() => {
      const cur = gRef.current;
      if (cur.phase !== 'bid' || cur.turn === 0) return;
      const seat = cur.turn;
      const total = cur.counts.reduce((a, b) => a + b, 0);
      const others = total - cur.counts[seat];
      const expect = (f: number) => ownMatch(cur, seat, f) + others * (f === 1 || cur.palafico ? 1 / 6 : 2 / 6);
      if (cur.bid) {
        const exp = expect(cur.bid.face);
        if (!cur.palafico && alive(cur).length > 2 && Math.abs(exp - cur.bid.q) < 0.45 && Math.random() < 0.4) { doCalza(seat); return; }
        if (cur.bid.q > exp + 1.35) { doDudo(seat); return; }
      }
      // choose a raise near expectation on best face
      let bestFace = 6; let bestExp = -1;
      for (let f = 1; f <= 6; f++) { const e = expect(f); if (e > bestExp) { bestExp = e; bestFace = f; } }
      const options: [number, number][] = [];
      for (let f = 1; f <= 6; f++) for (let qq = 1; qq <= total; qq++) if (validRaise(cur, qq, f)) options.push([qq, f]);
      if (!options.length) { doDudo(seat); return; }
      options.sort((a, b) => {
        const score = ([qq, f]: [number, number]) => Math.abs(qq - expect(f)) + (f === bestFace ? -0.4 : 0) + Math.random() * 0.5;
        return score(a) - score(b);
      });
      const [bq, bf] = options[0];
      if (cur.bid && bq > expect(bf) + 2.2) { doDudo(seat); return; }
      doBid(seat, bq, bf);
    }, 820);
    return () => window.clearTimeout(t);
  }, [g, paused]); // eslint-disable-line

  useKeys((e) => {
    if (!myTurn) return;
    if (e.key === 'ArrowUp') setQ((v) => Math.min(20, v + 1));
    else if (e.key === 'ArrowDown') setQ((v) => Math.max(1, v - 1));
    else if (/^[1-6]$/.test(e.key)) setFace(Number(e.key));
    else if (e.key === 'Enter' && validRaise(g, q, face)) doBid(0, q, face);
    else if ((e.key === 'd' || e.key === 'D') && g.bid) doDudo(0);
    else if ((e.key === 'c' || e.key === 'C') && canCalza) doCalza(0);
  }, [g, q, face, myTurn, canCalza]); // eslint-disable-line

  const totalDice = g.counts.reduce((a, b) => a + b, 0);
  return (
    <div data-testid="pirate-dice-board" data-phase={g.phase} data-bids={g.bids} data-rounds={g.rounds}
      data-you={g.counts[0]} data-turn={g.turn} data-bid={g.bid?.q ?? 0} data-palafico={g.palafico ? 1 : 0}>
      <Hud items={[['Round', g.rounds], ['Dice on table', totalDice], ['Your dice', g.counts[0]], ['Treasure wins', best]]}>
        <button type="button" className="btn-secondary" onClick={() => setPaused((p) => !p)}>{paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Resume' : 'Pause'}</button>
        <button type="button" className="btn-primary" onClick={reset}><RotateCcw size={15} /> New game</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" role="status">
        {paused ? 'Paused.' : g.phase === 'reveal' || g.phase === 'over' ? g.revealMsg + ' ' + (g.phase === 'over' ? g.message : '') : g.message}
      </p>
      {g.bid && g.phase === 'bid' && (
        <p className="mb-3 text-center text-lg font-black">Standing bid: {g.bid.q} × {FACES[g.bid.face - 1]} by {NAMES[g.bid.by]}{g.palafico ? ' · PALAFICO' : ''}</p>
      )}
      <div className="mx-auto grid max-w-2xl grid-cols-2 gap-2 sm:grid-cols-4">
        {NAMES.map((name, seat) => (
          <div key={name} className={`rounded-xl border p-3 text-center ${g.turn === seat && g.phase === 'bid' ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40' : 'border-neutral-200 dark:border-neutral-800'} ${g.counts[seat] === 0 ? 'opacity-40' : ''}`}>
            <p className="text-sm font-black">{seat === 0 ? '🧑' : '🏴‍☠️'} {name}</p>
            <p className="mt-1 text-3xl leading-none" aria-label={seat === 0 || g.phase !== 'bid' ? `${name} dice ${g.dice[seat].join(' ')}` : `${name} hidden dice`}>
              {g.counts[seat] === 0 ? '💀' : seat === 0 || g.phase !== 'bid' ? <span className="inline-flex gap-1">{g.dice[seat].map((d, i) => <Die key={i} value={d} />)}</span> : '🎲'.repeat(g.counts[seat])}
            </p>
            <p className="mt-1 text-xs opacity-70">{g.counts[seat]} dice</p>
          </div>
        ))}
      </div>
      {g.phase === 'bid' && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span className="flex items-center gap-1" aria-label={`Quantity ${q}`}>
            <button type="button" className="btn-secondary !px-3 !py-2" aria-label="Fewer" onClick={() => setQ((v) => Math.max(1, v - 1))}>−</button>
            <span className="min-w-8 text-center text-xl font-black">{q}</span>
            <button type="button" className="btn-secondary !px-3 !py-2" aria-label="More" onClick={() => setQ((v) => Math.min(totalDice, v + 1))}>+</button>
          </span>
          <span className="text-lg font-bold">×</span>
          {[1, 2, 3, 4, 5, 6].map((f) => (
            <button key={f} type="button" aria-label={`Face ${f}`} aria-pressed={face === f} onClick={() => setFace(f)}
              className={`${face === f ? 'btn-primary' : 'btn-secondary'} !px-3 !py-2`}><Die value={f} small /></button>
          ))}
          <button type="button" className="btn-primary !px-5 !py-2.5" disabled={!myTurn || !validRaise(g, q, face)} onClick={() => doBid(0, q, face)}>Bid {q} × {FACES[face - 1]}</button>
          <button type="button" className="btn-primary !px-5 !py-2.5" disabled={!myTurn || !g.bid} onClick={() => doDudo(0)}>DUDO! (D)</button>
          <button type="button" className="btn-secondary !px-5 !py-2.5" disabled={!canCalza} onClick={() => doCalza(0)}>CALZA exact! (C)</button>
        </div>
      )}
      {g.phase === 'reveal' && (
        <div className="mt-4 text-center">
          <button type="button" className="btn-primary !px-6 !py-3" onClick={continueRound}>Next round ▶</button>
        </div>
      )}
      {g.phase === 'over' && (
        <div className="mt-4 text-center">
          <button type="button" className="btn-primary !px-6 !py-3" onClick={reset}>Play again</button>
        </div>
      )}
      <p className="mt-3 text-center text-xs opacity-65">Full Dudo rules: ones wild · bid aces at half (rounded up), leave aces at double+1 · CALZA = bid exactly right, win a die back · first pirate to one die triggers a PALAFICO round (aces not wild, face locked).</p>
    </div>
  );
}
