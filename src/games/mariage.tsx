import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Mariage (streamlined): German 32-card trick game. A=11, 10=10,
// K=4, Q=3, J=2. No obligation to follow while the talon is open;
// once it closes or runs out you must follow suit and beat if you can.
// Marriages (K+Q) score 20, trump marriage 40. First to 66 wins.
type Suit = '♠' | '♥' | '♦' | '♣';
interface Card { suit: Suit; rank: string }
const SUITS: Suit[] = ['♠', '♥', '♦', '♣'];
const RANKS = ['7', '8', '9', 'J', 'Q', 'K', '10', 'A'];
const PTS: Record<string, number> = { '7': 0, '8': 0, '9': 0, J: 2, Q: 3, K: 4, '10': 10, A: 11 };
const STR: Record<string, number> = { '7': 1, '8': 2, '9': 3, J: 4, Q: 5, K: 6, '10': 7, A: 8 };
const label = (c: Card) => `${c.rank}${c.suit}`;
interface S {
  phase: 'play' | 'paused' | 'round-over' | 'over';
  hand: Card[]; cpu: Card[]; talon: Card[]; trumpCard: Card | null; trump: Suit;
  lead: Card | null; leader: number; turn: number; closed: boolean; closedBy: number;
  myPts: number; cpuPts: number; myTricks: number; cpuTricks: number;
  myMatch: number; cpuMatch: number; round: number; tricks: number;
  marriages: string[]; pending: number[]; msg: string; lastTrick: string;
}
const sortHand = (h: Card[], trump: Suit) => h.sort((a, b) =>
  (a.suit === trump ? 0 : 1) - (b.suit === trump ? 0 : 1) || a.suit.localeCompare(b.suit) || STR[b.rank] - STR[a.rank]);
function deal(round: number, myMatch: number, cpuMatch: number): S {
  const deck: Card[] = SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank })));
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const trumpCard = deck[31];
  const hand = sortHand(deck.slice(0, 8), trumpCard.suit);
  return { phase: 'play', hand, cpu: deck.slice(8, 16), talon: deck.slice(16, 31), trumpCard, trump: trumpCard.suit,
    lead: null, leader: round % 2, turn: round % 2, closed: false, closedBy: -1,
    myPts: 0, cpuPts: 0, myTricks: 0, cpuTricks: 0, myMatch, cpuMatch, round, tricks: 0,
    marriages: [], pending: [0, 0], lastTrick: '',
    msg: `🃏 Mariage! Trump is ${trumpCard.suit} (${label(trumpCard)} under the talon). Reach 66 points — marriages K+Q score 20, trump marriage 40!` };
}
const fresh = (): S => deal(1, 0, 0);

export default function Mariage() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('mariage'); const s = ref.current;
  const strict = (cur: S) => cur.closed || (cur.talon.length === 0 && !cur.trumpCard);
  const legal = (cur: S, hand: Card[]): Card[] => {
    if (!cur.lead || !strict(cur)) return hand;
    const lead = cur.lead;
    const follow = hand.filter((c) => c.suit === lead.suit);
    if (follow.length) {
      const beat = follow.filter((c) => STR[c.rank] > STR[lead.rank]);
      return beat.length ? beat : follow;
    }
    const trumps = hand.filter((c) => c.suit === cur.trump);
    return trumps.length ? trumps : hand;
  };
  const declareMarriage = (cur: S, who: number, card: Card, hand: Card[]) => {
    if (card.rank !== 'K' && card.rank !== 'Q') return;
    const mate = card.rank === 'K' ? 'Q' : 'K';
    const key = `${who}:${card.suit}`;
    if (cur.marriages.includes(key) || !hand.some((c) => c.suit === card.suit && c.rank === mate)) return;
    cur.marriages.push(key);
    const pts = card.suit === cur.trump ? 40 : 20;
    const wonTrick = who === 0 ? cur.myTricks > 0 : cur.cpuTricks > 0;
    if (wonTrick) { if (who === 0) cur.myPts += pts; else cur.cpuPts += pts; }
    else cur.pending[who] += pts;
    cur.msg = `💍 ${who === 0 ? 'You declare' : 'CPU declares'} a ${card.suit} marriage — ${pts} points${wonTrick ? '!' : ' once a trick is won!'}`;
    sfx.score();
  };
  const endRound = (cur: S, winner: number, why: string) => {
    const loserPts = winner === 0 ? cur.cpuPts : cur.myPts;
    const loserTricks = winner === 0 ? cur.cpuTricks : cur.myTricks;
    const mp = loserTricks === 0 ? 3 : loserPts < 33 ? 2 : 1;
    if (winner === 0) cur.myMatch += mp; else cur.cpuMatch += mp;
    submit(cur.myMatch * 100 + cur.myPts);
    if (cur.myMatch >= 7 || cur.cpuMatch >= 7) {
      cur.phase = 'over';
      cur.msg = `🏁 ${why} Match points ${cur.myMatch}-${cur.cpuMatch} — ${cur.myMatch > cur.cpuMatch ? '🏆 You win the Bummerl!' : '🤖 CPU wins the Bummerl!'}`;
      if (cur.myMatch > cur.cpuMatch) sfx.win(); else sfx.over();
    } else {
      cur.phase = 'round-over';
      cur.msg = `🃏 ${why} ${winner === 0 ? 'You score' : 'CPU scores'} ${mp} match point${mp > 1 ? 's' : ''} (${cur.myMatch}-${cur.cpuMatch}, first to 7).`;
      sfx.score();
    }
  };
  const resolve = (cur: S, mine: Card, theirs: Card) => {
    const leadCard = cur.leader === 0 ? mine : theirs;
    const followCard = cur.leader === 0 ? theirs : mine;
    let leaderWins: boolean;
    if (followCard.suit === leadCard.suit) leaderWins = STR[leadCard.rank] > STR[followCard.rank];
    else leaderWins = followCard.suit !== cur.trump;
    const winner = leaderWins ? cur.leader : 1 - cur.leader;
    cur.tricks++;
    const pts = PTS[mine.rank] + PTS[theirs.rank];
    if (winner === 0) { cur.myTricks++; cur.myPts += pts + cur.pending[0]; cur.pending[0] = 0; }
    else { cur.cpuTricks++; cur.cpuPts += pts + cur.pending[1]; cur.pending[1] = 0; }
    cur.lastTrick = `${label(mine)} vs ${label(theirs)} — ${winner === 0 ? 'you take' : 'CPU takes'} ${pts} pts`;
    cur.msg = `${cur.lastTrick}. Points ${cur.myPts}-${cur.cpuPts}.`;
    cur.lead = null; cur.leader = winner; cur.turn = winner;
    // claim 66
    if (cur.myPts >= 66 || cur.cpuPts >= 66) { endRound(cur, cur.myPts >= 66 ? 0 : 1, `66 reached at ${cur.myPts}-${cur.cpuPts}!`); return; }
    // draw: winner first, trump card last
    if (!cur.closed) {
      const pile: Card[] = [...cur.talon];
      if (cur.trumpCard) pile.push(cur.trumpCard);
      const wCard = pile.shift(); const lCard = pile.shift();
      cur.trumpCard = pile.length && cur.trumpCard && pile[pile.length - 1] === cur.trumpCard ? cur.trumpCard : null;
      cur.talon = cur.trumpCard ? pile.slice(0, -1) : pile;
      if (wCard) (winner === 0 ? cur.hand : cur.cpu).push(wCard);
      if (lCard) (winner === 0 ? cur.cpu : cur.hand).push(lCard);
      sortHand(cur.hand, cur.trump);
    }
    if (cur.hand.length === 0 && cur.cpu.length === 0) {
      if (cur.closed && ((cur.closedBy === 0 && cur.myPts < 66) || (cur.closedBy === 1 && cur.cpuPts < 66))) {
        endRound(cur, 1 - cur.closedBy, `The talon was closed but 66 was not reached (${cur.myPts}-${cur.cpuPts})!`);
      } else {
        endRound(cur, cur.myPts >= cur.cpuPts ? 0 : 1, `Cards exhausted at ${cur.myPts}-${cur.cpuPts}.`);
      }
    }
  };
  const cpuPlay = (cur: S): Card => {
    const opts = legal(cur, cur.cpu);
    const byPts = [...opts].sort((a, b) => PTS[a.rank] - PTS[b.rank]);
    let pick: Card;
    if (!cur.lead) {
      // lead a marriage card if possible, else strongest non-trump, else trump jack
      const marriage = opts.find((c) => (c.rank === 'K' || c.rank === 'Q') &&
        cur.cpu.some((x) => x.suit === c.suit && x.rank === (c.rank === 'K' ? 'Q' : 'K')) &&
        !cur.marriages.includes(`1:${c.suit}`));
      pick = marriage ?? [...opts].sort((a, b) => (a.suit === cur.trump ? 1 : 0) - (b.suit === cur.trump ? 1 : 0) || STR[b.rank] - STR[a.rank])[0];
      declareMarriage(cur, 1, pick, cur.cpu);
    } else {
      const lead = cur.lead;
      const winners = opts.filter((c) => (c.suit === lead.suit && STR[c.rank] > STR[lead.rank]) ||
        (c.suit === cur.trump && lead.suit !== cur.trump)).sort((a, b) => PTS[a.rank] - PTS[b.rank]);
      pick = winners.length && PTS[lead.rank] >= 4 ? winners[0] : byPts[0];
    }
    cur.cpu = cur.cpu.filter((c) => c !== pick);
    return pick;
  };
  const playCard = (card: Card) => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.turn !== 0) return;
    if (!legal(cur, cur.hand).includes(card)) {
      cur.msg = strict(cur) ? `Talon closed — you must follow ${cur.lead!.suit} and beat it if you can!` : 'That card cannot be played now.';
      sync(); return;
    }
    if (cur.leader === 0) declareMarriage(cur, 0, card, cur.hand);
    cur.hand = cur.hand.filter((c) => c !== card); sfx.click();
    if (cur.leader === 0) { cur.lead = card; cur.turn = 1; cur.msg = `You lead ${label(card)}. CPU ponders…`; sync(); }
    else { resolve(cur, card, cur.lead!); sync(); }
  };
  useEffect(() => {
    if (s.phase !== 'play' || s.turn !== 1) return;
    const t = setTimeout(() => {
      const cur = ref.current;
      if (cur.phase !== 'play' || cur.turn !== 1) return;
      if (cur.leader === 1 && !cur.closed && cur.cpuPts >= 48 && cur.talon.length > 2) {
        cur.closed = true; cur.closedBy = 1; cur.msg = '🔒 CPU closes the talon! Now everyone must follow suit.';
      }
      const card = cpuPlay(cur);
      if (cur.leader === 1) { cur.lead = card; cur.turn = 0; cur.msg = `🤖 CPU leads ${label(card)} (trump ${cur.trump}). Your play!`; }
      else resolve(cur, cur.lead!, card);
      sync();
    }, 750);
    return () => clearTimeout(t);
  }); // eslint-disable-line
  useKeys((e) => { const n = Number(e.key); if (n >= 1 && n <= 9) { const c = ref.current.hand[n - 1]; if (c) playCard(c); } }, []); // eslint-disable-line
  const legalSet = new Set(legal(s, s.hand));
  const canExchange = s.phase === 'play' && s.turn === 0 && s.leader === 0 && !s.closed && s.trumpCard &&
    s.hand.some((c) => c.suit === s.trump && c.rank === 'J');
  const canClose = s.phase === 'play' && s.turn === 0 && s.leader === 0 && !s.closed && s.talon.length > 0;
  return (
    <div data-testid="mariage-board" data-phase={s.phase} data-tricks={s.tricks} data-turn={s.turn}
      data-my-pts={s.myPts} data-cpu-pts={s.cpuPts} data-talon={s.talon.length + (s.trumpCard ? 1 : 0)}
      data-round={s.round} data-my-match={s.myMatch} data-cpu-match={s.cpuMatch}>
      <Hud items={[['Round', s.round], ['Trump', s.trump], ['Points', `${s.myPts} – ${s.cpuPts} / 66`], ['Match', `${s.myMatch} – ${s.cpuMatch} / 7`], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="mb-3 flex items-center justify-center gap-6 text-center">
        <div><div className="text-5xl">🤖</div><div className="text-sm font-bold">CPU · {s.cpu.length} cards · {s.cpuPts} pts</div></div>
        <div className="min-h-20 min-w-28 rounded-2xl border-2 border-dashed border-rose-400 px-4 py-3">
          {s.lead ? <><div className="text-3xl font-black">{label(s.lead)}</div><div className="text-xs">led by {s.leader === 0 ? 'you' : 'CPU'}</div></>
            : <div className="text-sm opacity-80">{s.closed ? '🔒 Talon closed — follow suit!' : `🂠 Talon ${s.talon.length + (s.trumpCard ? 1 : 0)} · trump ${s.trumpCard ? label(s.trumpCard) : s.trump}`}<div className="text-xs">{s.lastTrick}</div></div>}
        </div>
        <div><div className="text-5xl">🧑</div><div className="text-sm font-bold">You · {s.hand.length} cards · {s.myPts} pts</div></div>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {s.hand.map((c, i) => (
          <button key={`${c.suit}${c.rank}`} type="button" aria-label={`Card ${label(c)}`}
            disabled={s.phase !== 'play' || s.turn !== 0 || !legalSet.has(c)} onClick={() => playCard(c)}
            className={`w-14 rounded-xl border-2 bg-white px-1 py-2.5 text-lg font-black shadow-sm transition hover:-translate-y-1 disabled:opacity-40 dark:bg-neutral-900 ${c.suit === s.trump ? 'border-amber-400' : 'border-neutral-300 dark:border-neutral-700'} ${c.suit === '♥' || c.suit === '♦' ? 'text-rose-600' : ''}`}>
            {label(c)}<span className="block text-[10px] font-bold opacity-50">{PTS[c.rank]} pts{i < 9 ? ` · key ${i + 1}` : ''}{c.suit === s.trump ? ' trump' : ''}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {canExchange && <button type="button" className="btn-secondary !px-5 !py-2.5" onClick={() => {
          const cur = ref.current;
          const jack = cur.hand.find((c) => c.suit === cur.trump && c.rank === 'J')!;
          cur.hand = cur.hand.filter((c) => c !== jack); cur.hand.push(cur.trumpCard!);
          cur.trumpCard = jack; sortHand(cur.hand, cur.trump);
          cur.msg = `🔄 Trump Jack exchanged for ${label(cur.hand[cur.hand.length - 1])}!`; sfx.score(); sync();
        }}>🔄 Exchange trump Jack</button>}
        {canClose && <button type="button" className="btn-secondary !px-5 !py-2.5" onClick={() => {
          const cur = ref.current; cur.closed = true; cur.closedBy = 0;
          cur.msg = '🔒 You close the talon! No more draws — follow suit and reach 66, or CPU scores.'; sfx.click(); sync();
        }}>🔒 Close talon</button>}
        {s.phase === 'round-over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { const cur = ref.current; ref.current = deal(cur.round + 1, cur.myMatch, cur.cpuMatch); sync(); }}>Next round ▶</button>}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Play again ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Streamlined Mariage (32 cards) · A 11 · 10 = 10 · K 4 · Q 3 · J 2 · marriage 20/40 · first to 66, match to 7</p>
    </div>
  );
}
