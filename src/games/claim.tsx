import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Claim! (streamlined): two-player trick-taking in two phases.
// Phase 1: 13 tricks — winner CLAIMS the face-up card, loser takes a
// blind card. Phase 2: play the claimed hands; most tricks + suit
// majorities score. Trump is the suit of the last claimed card.
type Suit = '♠' | '♥' | '♦' | '♣';
interface Card { suit: Suit; rank: number }
const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const label = (c: Card) => `${RANKS[c.rank]}${c.suit}`;
const val = (c: Card) => (c.rank === 1 ? 14 : c.rank);
interface S {
  phase: 'play' | 'paused' | 'round-over' | 'over'; stage: number;
  hand: Card[]; cpu: Card[]; claimed: Card[]; cpuClaimed: Card[]; pile: Card[];
  trump: Suit; lead: Card | null; leader: number; turn: number;
  myTricks: number; cpuTricks: number; myScore: number; cpuScore: number;
  round: number; tricksPlayed: number; msg: string; lastTrick: string;
}
function deal(round: number, myScore: number, cpuScore: number): S {
  const deck: Card[] = SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, i) => ({ suit, rank: i + 1 })));
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hand = deck.slice(0, 13).sort((a, b) => a.suit.localeCompare(b.suit) || val(b) - val(a));
  return { phase: 'play', stage: 1, hand, cpu: deck.slice(13, 26), claimed: [], cpuClaimed: [], pile: deck.slice(26),
    trump: '♠', lead: null, leader: round % 2, turn: round % 2, myTricks: 0, cpuTricks: 0,
    myScore, cpuScore, round, tricksPlayed: 0, lastTrick: '',
    msg: `🃏 Claim! Phase 1: win tricks to CLAIM the face-up card ${label(deck[26])} — the loser takes a blind card. Build your phase-2 hand!` };
}
const fresh = (): S => deal(1, 0, 0);

export default function Claim() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('claim'); const s = ref.current;
  const legal = (cur: S, hand: Card[]) => {
    if (!cur.lead) return hand;
    const follow = hand.filter((c) => c.suit === cur.lead!.suit);
    return follow.length ? follow : hand;
  };
  const resolve = (cur: S, mine: Card, theirs: Card) => {
    const leadCard = cur.leader === 0 ? mine : theirs;
    const followCard = cur.leader === 0 ? theirs : mine;
    let leaderWins: boolean;
    if (followCard.suit === leadCard.suit) leaderWins = val(leadCard) > val(followCard);
    else leaderWins = cur.stage === 1 || followCard.suit !== cur.trump;
    const winner = leaderWins ? cur.leader : 1 - cur.leader;
    cur.tricksPlayed++;
    cur.lastTrick = `${label(mine)} vs ${label(theirs)} — ${winner === 0 ? 'you take' : 'CPU takes'} the trick`;
    if (cur.stage === 1) {
      const faceUp = cur.pile.shift()!; const blind = cur.pile.shift()!;
      if (winner === 0) { cur.claimed.push(faceUp); cur.cpuClaimed.push(blind); cur.msg = `✅ You claimed ${label(faceUp)}! CPU took a blind card. Next face-up: ${cur.pile[0] ? label(cur.pile[0]) : '—'}`; }
      else { cur.cpuClaimed.push(faceUp); cur.claimed.push(blind); cur.msg = `🙈 CPU claimed ${label(faceUp)} — you took a blind card. Next face-up: ${cur.pile[0] ? label(cur.pile[0]) : '—'}`; }
      if (cur.tricksPlayed >= 13) {
        cur.stage = 2; cur.tricksPlayed = 0; cur.myTricks = 0; cur.cpuTricks = 0;
        cur.trump = faceUp.suit;
        cur.hand = cur.claimed.sort((a, b) => a.suit.localeCompare(b.suit) || val(b) - val(a));
        cur.cpu = cur.cpuClaimed; cur.claimed = []; cur.cpuClaimed = [];
        cur.msg = `⚔️ Phase 2! Trump is ${cur.trump} (last claimed suit). Win tricks — suit majorities in your tricks score bonus!`;
        sfx.score();
      }
    } else {
      if (winner === 0) cur.myTricks++; else cur.cpuTricks++;
      cur.msg = `${cur.lastTrick} (${cur.myTricks}-${cur.cpuTricks}).`;
      if (cur.tricksPlayed >= 13) {
        const mp = cur.myTricks, cp = cur.cpuTricks;
        cur.myScore += mp; cur.cpuScore += cp; submit(cur.myScore);
        if (cur.myScore >= 25 || cur.cpuScore >= 25) {
          cur.phase = 'over';
          cur.msg = `🏁 Tricks ${mp}-${cp}. Final ${cur.myScore}-${cur.cpuScore} — ${cur.myScore > cur.cpuScore ? '🏆 You claimed the crown!' : '🤖 CPU wins the claim!'}`;
          if (cur.myScore > cur.cpuScore) sfx.win(); else sfx.over();
        } else {
          cur.phase = 'round-over';
          cur.msg = `🃏 Round ${cur.round}: phase-2 tricks ${mp}-${cp}. Score ${cur.myScore}-${cur.cpuScore}, first to 25.`;
          sfx.score();
        }
      }
    }
    cur.lead = null; cur.leader = winner; cur.turn = winner;
  };
  const cpuPlay = (cur: S): Card => {
    const opts = legal(cur, cur.cpu);
    const sorted = [...opts].sort((a, b) => val(a) - val(b));
    let pick: Card;
    if (!cur.lead) pick = sorted[sorted.length - 1];
    else {
      const lead = cur.lead;
      const winners = opts.filter((c) => (c.suit === lead.suit && val(c) > val(lead)) || (cur.stage === 2 && c.suit === cur.trump && lead.suit !== cur.trump))
        .sort((a, b) => val(a) - val(b));
      // phase 1: only fight for a face-up card worth having
      const prize = cur.stage === 1 && cur.pile[0] ? val(cur.pile[0]) : 14;
      pick = winners.length && prize >= 8 ? winners[0] : sorted[0];
    }
    cur.cpu = cur.cpu.filter((c) => c !== pick);
    return pick;
  };
  const playCard = (card: Card) => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.turn !== 0) return;
    if (!legal(cur, cur.hand).includes(card)) { cur.msg = `You must follow suit ${cur.lead!.suit} if you can!`; sync(); return; }
    cur.hand = cur.hand.filter((c) => c !== card); sfx.click();
    if (cur.leader === 0) { cur.lead = card; cur.turn = 1; cur.msg = `You lead ${label(card)}. CPU ponders…`; sync(); }
    else { resolve(cur, card, cur.lead!); sync(); }
  };
  useEffect(() => {
    if (s.phase !== 'play' || s.turn !== 1) return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'play' || cur.turn !== 1) return;
      const card = cpuPlay(cur);
      if (cur.leader === 1) { cur.lead = card; cur.turn = 0; cur.msg = `🤖 CPU leads ${label(card)}${cur.stage === 2 ? ` (trump ${cur.trump})` : ''}. Your play!`; }
      else resolve(cur, cur.lead!, card);
      sync();
    }, 750);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => { const n = Number(e.key); if (n >= 1 && n <= 9) { const c = ref.current.hand[n - 1]; if (c) playCard(c); } }, []); // eslint-disable-line
  const legalSet = new Set(legal(s, s.hand));
  return (
    <div data-testid="claim-board" data-phase={s.phase} data-stage={s.stage} data-tricks={s.tricksPlayed}
      data-my-tricks={s.myTricks} data-cpu-tricks={s.cpuTricks} data-claimed={s.claimed.length}
      data-score={s.myScore} data-cpu-score={s.cpuScore} data-turn={s.turn} data-round={s.round}>
      <Hud items={[['Round', s.round], ['Phase', s.stage === 1 ? '1 · Claim' : `2 · Trump ${s.trump}`], ['Tricks', `${s.myTricks} – ${s.cpuTricks}`], ['Score', `${s.myScore} – ${s.cpuScore}`], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-sky-50 px-4 py-2 text-sm font-medium dark:bg-sky-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 flex items-center justify-center gap-6 text-center">
        <div><div className="text-5xl">🤖</div><div className="text-sm font-bold">CPU · {s.cpu.length} cards{s.stage === 1 ? ` · claimed ${s.cpuClaimed.length}` : ` · ${s.cpuTricks} tricks`}</div></div>
        <div className="min-h-20 min-w-28 rounded-2xl border-2 border-dashed border-sky-400 px-4 py-3">
          {s.lead ? <><div className="text-3xl font-black">{label(s.lead)}</div><div className="text-xs">led by {s.leader === 0 ? 'you' : 'CPU'}</div></>
            : s.stage === 1 && s.pile[0] ? <><div className="text-3xl font-black">{label(s.pile[0])}</div><div className="text-xs">face-up prize 🏆</div></>
            : <div className="text-sm opacity-70">{s.lastTrick || '🃏 Claim your hand…'}</div>}
        </div>
        <div><div className="text-5xl">🧑</div><div className="text-sm font-bold">You · {s.hand.length} cards{s.stage === 1 ? ` · claimed ${s.claimed.length}` : ` · ${s.myTricks} tricks`}</div></div>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {s.hand.map((c, i) => (
          <button key={`${c.suit}${c.rank}`} type="button" aria-label={`Card ${label(c)}`}
            disabled={s.phase !== 'play' || s.turn !== 0 || !legalSet.has(c)} onClick={() => playCard(c)}
            className={`w-14 rounded-xl border-2 bg-white px-1 py-2.5 text-lg font-black shadow-sm transition hover:-translate-y-1 disabled:opacity-40 dark:bg-neutral-900 ${s.stage === 2 && c.suit === s.trump ? 'border-amber-400' : 'border-neutral-300 dark:border-neutral-700'} ${c.suit === '♥' || c.suit === '♦' ? 'text-rose-600' : ''}`}>
            {label(c)}<span className="block text-[10px] font-bold opacity-50">{i < 9 ? `key ${i + 1}` : ''}{s.stage === 2 && c.suit === s.trump ? ' trump' : ''}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex justify-center gap-2">
        {s.phase === 'round-over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; ref.current = deal(cur.round + 1, cur.myScore, cur.cpuScore); sync(); }}>Next round ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Play again ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Streamlined Claim! · phase 1 win tricks to claim face-up cards · phase 2 trump tricks score · first to 25</p>
    </div>
  );
}
