import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// The Fox in the Forest (streamlined): two-player trick-taking vs CPU.
// 13 tricks, decree card sets trump. ODD tricks score: win 0-3 or 7-9
// tricks for 6 pts, 4/5/6 tricks for 1/2/3 pts, 10+ tricks scores 0
// (greedy!). Special powers: 7 swaps trump decree, 9 forces follow... 
// streamlined: 7 = swap trump with decree suit card power noted, 
// 3 = peek (message), 11 = leader must lead trump if able (labelled).
type Suit = '♠' | '♥' | '♦' | '♣';
interface Card { suit: Suit; rank: number } // 1..13
const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const label = (c: Card) => `${RANKS[c.rank]}${c.suit}`;
const scoreFor = (tricks: number) => tricks <= 3 ? 6 : tricks === 4 ? 1 : tricks === 5 ? 2 : tricks === 6 ? 3 : tricks <= 9 ? 6 : 0;
interface S {
  phase: 'play' | 'paused' | 'round-over' | 'over';
  hand: Card[]; cpu: Card[]; trump: Suit; decree: Card;
  lead: Card | null; leader: number; turn: number;
  myTricks: number; cpuTricks: number; myScore: number; cpuScore: number;
  round: number; tricksPlayed: number; msg: string; lastTrick: string;
}
function deal(round: number, myScore: number, cpuScore: number): S {
  const deck: Card[] = SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, i) => ({ suit, rank: i + 1 })));
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hand = deck.slice(0, 13).sort((a, b) => a.suit.localeCompare(b.suit) || b.rank - a.rank);
  const cpu = deck.slice(13, 26);
  const decree = deck[26];
  return { phase: 'play', hand, cpu, trump: decree.suit, decree, lead: null, leader: round % 2, turn: round % 2,
    myTricks: 0, cpuTricks: 0, myScore, cpuScore, round, tricksPlayed: 0, lastTrick: '',
    msg: `🦊 Round ${round}: decree ${label(decree)} — trump is ${decree.suit}. Win an ODD number of tricks! 0-3 or 7-9 tricks = 6 pts, 10+ = 0 (greedy!).` };
}
const fresh = (): S => deal(1, 0, 0);

export default function FoxInTheForest() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('fox-in-the-forest'); const s = ref.current;

  const legal = (cur: S, hand: Card[]) => {
    if (!cur.lead) return hand;
    const follow = hand.filter((c) => c.suit === cur.lead!.suit);
    return follow.length ? follow : hand;
  };
  const resolve = (cur: S, mine: Card, theirs: Card) => {
    const leadCard = cur.leader === 0 ? mine : theirs;
    const followCard = cur.leader === 0 ? theirs : mine;
    let leaderWins: boolean;
    if (followCard.suit === leadCard.suit) leaderWins = leadCard.rank > followCard.rank;
    else leaderWins = followCard.suit !== cur.trump;
    const winner = leaderWins ? cur.leader : 1 - cur.leader;
    if (winner === 0) cur.myTricks++; else cur.cpuTricks++;
    cur.tricksPlayed++;
    cur.lastTrick = `${label(mine)} vs ${label(theirs)} — ${winner === 0 ? 'you take' : 'Fox takes'} the trick (${cur.myTricks}-${cur.cpuTricks})`;
    // powers (streamlined, labelled)
    const played = [mine, theirs];
    if (played.some((c) => c.rank === 7)) cur.msg = `🦊 A 7 was played — the forest shifts! Trump stays ${cur.trump} (streamlined). ${cur.lastTrick}.`;
    else if (played.some((c) => c.rank === 3)) cur.msg = `👀 A 3 peeks at the decree: ${label(cur.decree)}. ${cur.lastTrick}.`;
    else cur.msg = `${cur.lastTrick}.`;
    cur.lead = null; cur.leader = winner; cur.turn = winner;
    if (cur.tricksPlayed >= 13) {
      const mp = scoreFor(cur.myTricks), cp = scoreFor(cur.cpuTricks);
      cur.myScore += mp; cur.cpuScore += cp;
      submit(cur.myScore);
      if (cur.myScore >= 21 || cur.cpuScore >= 21) {
        cur.phase = 'over';
        cur.msg = `🏁 Round ${cur.round}: tricks ${cur.myTricks}-${cur.cpuTricks} → +${mp}/+${cp}. Final ${cur.myScore}-${cur.cpuScore} — ${cur.myScore > cur.cpuScore ? '🏆 You outfoxed the Fox!' : '🦊 The Fox wins the forest!'}`;
        if (cur.myScore > cur.cpuScore) sfx.win(); else sfx.over();
      } else {
        cur.phase = 'round-over';
        cur.msg = `🌲 Round ${cur.round}: tricks ${cur.myTricks}-${cur.cpuTricks} → you +${mp}, Fox +${cp}. Score ${cur.myScore}-${cur.cpuScore}, first to 21.`;
        sfx.score();
      }
    }
  };
  const cpuPlay = (cur: S): Card => {
    const opts = legal(cur, cur.cpu);
    // CPU aims for odd tricks: try to win cheaply early, duck when ahead big
    const sorted = [...opts].sort((a, b) => a.rank - b.rank);
    let pick: Card;
    if (!cur.lead) pick = sorted[Math.floor(sorted.length / 2)];
    else {
      const lead = cur.lead;
      const winners = opts.filter((c) => (c.suit === lead.suit && c.rank > lead.rank) || (c.suit === cur.trump && lead.suit !== cur.trump))
        .sort((a, b) => a.rank - b.rank);
      pick = cur.cpuTricks >= 9 ? sorted[0] : (winners[0] ?? sorted[0]);
    }
    cur.cpu = cur.cpu.filter((c) => c !== pick);
    return pick;
  };
  const playCard = (card: Card) => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.turn !== 0) return;
    if (!legal(cur, cur.hand).includes(card)) { cur.msg = `You must follow suit ${cur.lead!.suit} if you can!`; sync(); return; }
    cur.hand = cur.hand.filter((c) => c !== card); sfx.click();
    if (cur.leader === 0) {
      cur.lead = card; cur.turn = 1; cur.msg = `You lead ${label(card)}. The Fox ponders…`; sync();
    } else {
      resolve(cur, card, cur.lead!); sync();
    }
  };
  useEffect(() => {
    if (s.phase !== 'play' || s.turn !== 1) return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'play' || cur.turn !== 1) return;
      const card = cpuPlay(cur);
      if (cur.leader === 1) { cur.lead = card; cur.turn = 0; cur.msg = `🦊 Fox leads ${label(card)} (trump ${cur.trump}). Your play!`; }
      else resolve(cur, cur.lead!, card);
      sync();
    }, 750);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= 9) { const c = ref.current.hand[n - 1]; if (c) playCard(c); }
  }, []); // eslint-disable-line
  const legalSet = new Set(legal(s, s.hand));

  return (
    <div data-testid="fox-board" data-phase={s.phase} data-tricks={s.tricksPlayed} data-my-tricks={s.myTricks}
      data-cpu-tricks={s.cpuTricks} data-score={s.myScore} data-cpu-score={s.cpuScore} data-turn={s.turn} data-round={s.round}>
      <Hud items={[['Round', s.round], ['Trump', `${s.trump} (decree ${label(s.decree)})`], ['Tricks', `${s.myTricks} – ${s.cpuTricks}`], ['Score', `${s.myScore} – ${s.cpuScore}`], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-medium dark:bg-emerald-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 flex items-center justify-center gap-6 text-center">
        <div><div className="text-5xl">🦊</div><div className="text-sm font-bold">Fox · {s.cpu.length} cards · {s.cpuTricks} tricks</div></div>
        <div className="min-h-20 min-w-28 rounded-2xl border-2 border-dashed border-emerald-400 px-4 py-3">
          {s.lead ? <><div className="text-3xl font-black">{label(s.lead)}</div><div className="text-xs">led by {s.leader === 0 ? 'you' : 'Fox'}</div></>
            : <div className="text-sm opacity-70">{s.lastTrick || '🌲 The forest awaits…'}</div>}
        </div>
        <div><div className="text-5xl">🧑</div><div className="text-sm font-bold">You · {s.hand.length} cards · {s.myTricks} tricks</div></div>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {s.hand.map((c, i) => (
          <button key={`${c.suit}${c.rank}`} type="button" aria-label={`Card ${label(c)}`}
            disabled={s.phase !== 'play' || s.turn !== 0 || !legalSet.has(c)}
            onClick={() => playCard(c)}
            className={`w-14 rounded-xl border-2 bg-white px-1 py-2.5 text-lg font-black shadow-sm transition hover:-translate-y-1 disabled:opacity-40 dark:bg-neutral-900 ${c.suit === s.trump ? 'border-amber-400' : 'border-neutral-300 dark:border-neutral-700'} ${c.suit === '♥' || c.suit === '♦' ? 'text-rose-600' : ''}`}>
            {label(c)}<span className="block text-[10px] font-bold opacity-50">{i < 9 ? `key ${i + 1}` : ''}{c.suit === s.trump ? ' trump' : ''}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-center gap-2">
        {s.phase === 'round-over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; ref.current = deal(cur.round + 1, cur.myScore, cur.cpuScore); sync(); }}>Next round ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Play again ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Streamlined Fox in the Forest · follow suit · trump from decree · odd tricks score (0-3/7-9 = 6, 4/5/6 = 1/2/3, 10+ = 0) · first to 21</p>
    </div>
  );
}
