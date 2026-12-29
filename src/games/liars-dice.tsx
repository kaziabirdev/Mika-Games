import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Liar's Dice (Perudo-style, ones wild — labelled house rules): you +
// 3 CPUs, 5 dice each under cups. Bid how many of a face hide across
// ALL cups (1s count as wild), raise the bid, or call the previous
// bidder a liar. Wrong caller / caught bluffer loses a die. Last
// player with dice wins. Palafico rounds are not used.
const NAMES = ['You', 'CPU Ana', 'CPU Ben', 'CPU Cleo'];
const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
interface S {
  phase: 'ready' | 'bid' | 'paused' | 'reveal' | 'over';
  dice: number[][]; counts: number[]; turn: number;
  bidQ: number; bidF: number; bidder: number; rounds: number; bids: number;
  score: number; msg: string; revealMsg: string; winner: number;
}
const roll = (n: number) => Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 6)).sort();
function freshRound(counts: number[], starter: number, score: number, rounds: number, bids = 0): S {
  return {
    phase: 'bid', dice: counts.map((c) => roll(c)), counts, turn: starter,
    bidQ: 0, bidF: 0, bidder: -1, rounds, bids, score,
    msg: starter === 0 ? '🎲 Your dice are rolled — open the bidding!' : `🎲 New round — ${NAMES[starter]} opens the bidding…`,
    revealMsg: '', winner: -1,
  };
}
const fresh = (): S => freshRound([5, 5, 5, 5], 0, 0, 1);
const countFace = (s: S, face: number) =>
  s.dice.flat().filter((d) => d === face || d === 1).length;
const totalDice = (s: S) => s.counts.reduce((a, b) => a + b, 0);
// Is bid (q,f) a legal raise over current?
const legalBid = (s: S, q: number, f: number) =>
  q >= 1 && q <= totalDice(s) && f >= 2 && f <= 6 &&
  (s.bidQ === 0 || q > s.bidQ || (q === s.bidQ && f > s.bidF));

export default function LiarsDice() {
  const sRef = useRef<S>({ ...fresh(), phase: 'ready' });
  const [, setTick] = useState(0);
  const [selQ, setSelQ] = useState(3);
  const [selF, setSelF] = useState(4);
  const { best, submit } = useHighScore('liars-dice');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); setSelQ(3); setSelF(4); sync(); };

  const nextAlive = (cur: S, from: number) => {
    let t = from;
    do { t = (t + 1) % 4; } while (cur.counts[t] === 0);
    return t;
  };
  const placeBid = (cur: S, p: number, q: number, f: number) => {
    cur.bidQ = q; cur.bidF = f; cur.bidder = p; cur.bids++;
    cur.turn = nextAlive(cur, p);
    cur.msg = `${NAMES[p]} bid${p === 0 ? '' : 's'} ${q} × ${FACES[f - 1]}${f === 1 ? '' : ` (${f}s, 1s wild)`}. ${cur.turn === 0 ? 'Raise or call LIAR!' : `${NAMES[cur.turn]} thinking…`}`;
    sfx.click();
  };
  const callLiar = (cur: S, caller: number) => {
    const actual = countFace(cur, cur.bidF);
    const bidTrue = actual >= cur.bidQ;
    const loser = bidTrue ? caller : cur.bidder;
    cur.phase = 'reveal';
    cur.counts[loser]--;
    if (loser !== 0 && caller === 0) cur.score += 300;
    if (bidTrue && cur.bidder === 0) cur.score += 200;
    cur.revealMsg = `🔍 Revealed: ${actual} × ${cur.bidF}s (1s wild) vs bid ${cur.bidQ}. ` +
      (bidTrue
        ? `The bid was TRUE — ${NAMES[caller]} wrongly called liar and loses a die!`
        : `${NAMES[cur.bidder]} was bluffing — loses a die!`);
    cur.msg = cur.revealMsg;
    if (cur.counts[0] === 0) {
      cur.phase = 'over'; cur.winner = -2;
      cur.msg = `${cur.revealMsg} 💀 You are out of dice — game over. Score ${cur.score}.`;
      submit(cur.score); sfx.over();
    } else if (cur.counts.filter((c) => c > 0).length === 1) {
      cur.phase = 'over'; cur.winner = 0;
      cur.score += 1500;
      cur.msg = `${cur.revealMsg} 🏆 Last cup standing — you win! Final score ${cur.score}.`;
      submit(cur.score); sfx.win();
    } else if (loser === 0) sfx.hit(); else sfx.score();
    sync();
    if (cur.phase === 'reveal') {
      setTimeout(() => {
        const c2 = sRef.current;
        if (c2.phase !== 'reveal') return;
        const starter = c2.counts[loser] > 0 ? loser : nextAlive(c2, loser);
        sRef.current = freshRound(c2.counts, starter, c2.score, c2.rounds + 1, c2.bids);
        setSelQ(3); setSelF(4);
        sync();
      }, 3400);
    }
  };
  // CPU: estimate probability the current bid is true from own dice +
  // expected wilds/faces among hidden dice; call liar when unlikely,
  // otherwise raise towards its own strongest face.
  const cpuAct = (cur: S, p: number) => {
    const hidden = totalDice(cur) - cur.counts[p];
    const own = (f: number) => cur.dice[p].filter((d) => d === f || d === 1).length;
    if (cur.bidQ > 0) {
      const expected = own(cur.bidF) + hidden / 3; // face or wild = 2/6
      const pTrue = 1 / (1 + Math.exp(-(expected - cur.bidQ + 0.5) * 1.15));
      if (pTrue < 0.34 || cur.bidQ >= totalDice(cur)) { callLiar(cur, p); return; }
    }
    // choose raise: strongest face, quantity near expectation
    let bestF = 2, bestOwn = -1;
    for (let f = 2; f <= 6; f++) if (own(f) > bestOwn) { bestOwn = own(f); bestF = f; }
    const honestQ = Math.max(1, Math.round(bestOwn + hidden / 3));
    const options: [number, number][] = [];
    for (let q = 1; q <= totalDice(cur); q++) for (let f = 2; f <= 6; f++) {
      if (!legalBid(cur, q, f)) continue;
      const stretch = q - (own(f) + hidden / 3);
      if (stretch > 2.2) continue;
      options.push([q, f]);
    }
    if (!options.length) { callLiar(cur, p); return; }
    options.sort((a, b) => {
      const sa = Math.abs(a[0] - honestQ) + (a[1] === bestF ? 0 : 0.7) + Math.random() * 0.8;
      const sb = Math.abs(b[0] - honestQ) + (b[1] === bestF ? 0 : 0.7) + Math.random() * 0.8;
      return sa - sb;
    });
    // occasional bluff
    const pick = Math.random() < 0.14 && options.length > 2
      ? options[Math.min(options.length - 1, 2)]
      : options[0];
    placeBid(cur, p, pick[0], pick[1]);
  };
  useEffect(() => {
    if (s.phase !== 'bid' || s.turn === 0) return;
    const t = setTimeout(() => {
      const cur = sRef.current;
      if (cur.phase !== 'bid' || cur.turn === 0) return;
      cpuAct(cur, cur.turn);
      sync();
    }, 850);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  const myBid = () => {
    const cur = sRef.current;
    if (cur.phase !== 'bid' || cur.turn !== 0) return;
    if (!legalBid(cur, selQ, selF)) {
      cur.msg = `🚫 Illegal bid — raise the quantity, or keep quantity and raise the face (max ${totalDice(cur)} dice).`;
      sync(); return;
    }
    placeBid(cur, 0, selQ, selF);
    sync();
  };
  const myCall = () => {
    const cur = sRef.current;
    if (cur.phase !== 'bid' || cur.turn !== 0 || cur.bidQ === 0) return;
    callLiar(cur, 0);
  };
  useKeys((e) => {
    if (e.key === 'Enter') myBid();
    else if (e.key === 'l' || e.key === 'L') myCall();
    else if (e.key >= '2' && e.key <= '6') setSelF(Number(e.key));
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelQ((q) => Math.min(totalDice(sRef.current), q + 1)); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSelQ((q) => Math.max(1, q - 1)); }
  }, [s.phase, s.turn, selQ, selF, s.bids]);
  const reveal = s.phase === 'reveal' || s.phase === 'over';
  return (
    <div data-testid="liars-dice-board" data-phase={s.phase} data-bids={s.bids} data-rounds={s.rounds}
      data-turn={s.turn} data-you={s.counts[0]} data-score={s.score} data-bid={s.bidQ}>
      <Hud items={[['Score', s.score], ['Best', best], ['Round', s.rounds], ['Your dice', s.counts[0]], ['Bid', s.bidQ ? `${s.bidQ}×${s.bidF}` : '—']]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={(e) => { e.currentTarget.blur(); start(); }}><Play size={15} /> Start</button>
          : s.phase === 'paused'
            ? <button type="button" className="btn-primary" onClick={() => { sRef.current.phase = 'bid'; sync(); }}><Play size={15} /> Resume</button>
            : <button type="button" className="btn-secondary" onClick={() => { sRef.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={(e) => { e.currentTarget.blur(); start(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">
        {s.phase === 'paused' ? 'Paused.' : s.phase === 'ready' ? '🎲 Liar\'s Dice — bid, bluff, or call LIAR. Ones are wild. Press Start!' : s.msg}
      </p>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map((p) => (
          <div key={p} className={`rounded-2xl px-3 py-3 text-center ${s.turn === p && s.phase === 'bid' ? 'bg-violet-200 ring-2 ring-violet-400 dark:bg-violet-800' : 'bg-neutral-100 dark:bg-neutral-800'} ${s.counts[p] === 0 ? 'opacity-40' : ''}`}>
            <div className="text-sm font-bold">{NAMES[p]}{s.bidder === p && s.bidQ > 0 ? ' · bid' : ''}</div>
            <div className="mt-1 text-3xl leading-none" aria-label={p === 0 || reveal ? `${NAMES[p]} dice ${s.dice[p].join(' ')}` : `${NAMES[p]} has ${s.counts[p]} hidden dice`}>
              {s.counts[p] === 0 ? '💀' : p === 0 || reveal ? s.dice[p].map((d) => FACES[d - 1]).join(' ') : '🥤'.repeat(Math.min(1, s.counts[p])) + ` ×${s.counts[p]}`}
            </div>
            <div className="mt-1 text-xs opacity-70">{s.counts[p]} dice</div>
          </div>
        ))}
      </div>
      {s.phase === 'bid' && s.turn === 0 && (
        <div className="rounded-2xl bg-neutral-100 p-3 dark:bg-neutral-800">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-sm font-bold">Your bid:</span>
            <button type="button" className="btn-secondary !px-3 !py-1.5" aria-label="Fewer" onClick={() => setSelQ((q) => Math.max(1, q - 1))}>−</button>
            <span className="min-w-8 text-center text-xl font-black" aria-label={`Quantity ${selQ}`}>{selQ}</span>
            <button type="button" className="btn-secondary !px-3 !py-1.5" aria-label="More" onClick={() => setSelQ((q) => Math.min(totalDice(s), q + 1))}>+</button>
            <span className="font-bold">×</span>
            {[2, 3, 4, 5, 6].map((f) => (
              <button key={f} type="button" aria-label={`Face ${f}`} onClick={() => setSelF(f)}
                className={`${selF === f ? 'btn-primary' : 'btn-secondary'} !px-3 !py-1.5 text-xl`}>{FACES[f - 1]}</button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-primary !px-6" onClick={myBid} disabled={!legalBid(s, selQ, selF)}>
              Bid {selQ} × {selF}s
            </button>
            <button type="button" className="btn-secondary !px-6 !bg-red-100 font-black text-red-700 dark:!bg-red-900/50 dark:text-red-300"
              onClick={myCall} disabled={s.bidQ === 0}>
              🤥 LIAR!
            </button>
          </div>
          <p className="mt-2 text-center text-xs opacity-70">
            {s.bidQ === 0 ? 'Open the bidding — count your dice plus wild 1s, then guess the hidden cups.'
              : `Current bid ${s.bidQ} × ${s.bidF}s by ${NAMES[s.bidder]}. Raise quantity, or same quantity higher face — or call it.`}
          </p>
        </div>
      )}
      <p className="mt-3 text-center text-xs opacity-60">1s are wild · bids cover ALL cups ({totalDice(s)} dice) · wrong call or caught bluff loses a die · last cup standing wins · Enter bid, L liar, ↑↓ quantity, 2-6 face.</p>
    </div>
  );
}
