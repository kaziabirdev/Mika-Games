import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Simplified 2-player Pinochle (labelled in-game): 24-card double deck
// (9,J,Q,K,10,A ×2 per suit), meld scoring, choose trump, 12 tricks.
// Full auction/partnership rules are intentionally simplified.
const SUITS = ['♠', '♥', '♦', '♣'] as const;
const RANKS = ['9', 'J', 'Q', 'K', '10', 'A'] as const;
type Suit = typeof SUITS[number];
interface Card { id: number; suit: Suit; rank: typeof RANKS[number] }
const power = (c: Card) => RANKS.indexOf(c.rank);
const counter = (c: Card) => (c.rank === 'A' || c.rank === '10' || c.rank === 'K' ? 1 : 0);
const red = (s: Suit) => s === '♥' || s === '♦';
function deck(): Card[] {
  const d: Card[] = []; let id = 0;
  for (let copy = 0; copy < 2; copy++) for (const suit of SUITS) for (const rank of RANKS) d.push({ id: id++, suit, rank });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
const sortHand = (h: Card[]) => [...h].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || power(b) - power(a));
function meld(hand: Card[], trump: Suit): { total: number; parts: string[] } {
  const has = (s: Suit, r: string) => hand.filter((c) => c.suit === s && c.rank === r).length;
  let total = 0; const parts: string[] = [];
  // Run in trump A-10-K-Q-J
  if (['A', '10', 'K', 'Q', 'J'].every((r) => has(trump, r) > 0)) { total += 15; parts.push('Run 15'); }
  else if (has(trump, 'K') && has(trump, 'Q')) { total += 4; parts.push('Royal marriage 4'); }
  for (const s of SUITS) if (s !== trump && has(s, 'K') && has(s, 'Q')) { total += 2; parts.push(`${s} marriage 2`); }
  if (has('♦', 'J') && has('♠', 'Q')) { total += 4; parts.push('Pinochle 4'); }
  for (const r of ['A', 'K', 'Q', 'J'] as const) if (SUITS.every((s) => has(s, r) > 0)) { const v = r === 'A' ? 10 : r === 'K' ? 8 : r === 'Q' ? 6 : 4; total += v; parts.push(`${r}s around ${v}`); }
  if (has(trump, '9')) { total += has(trump, '9'); parts.push(`Trump 9 ×${has(trump, '9')}`); }
  return { total, parts };
}
function legal(hand: Card[], lead: Card | null, trump: Suit): Card[] {
  if (!lead) return hand;
  const follow = hand.filter((c) => c.suit === lead.suit);
  if (follow.length) {
    const higher = follow.filter((c) => power(c) > power(lead));
    return higher.length ? higher : follow; // must head the trick if able
  }
  const trumps = hand.filter((c) => c.suit === trump);
  return trumps.length ? trumps : hand;
}
function cpuChoose(hand: Card[], lead: Card | null, trump: Suit): Card {
  const opts = legal(hand, lead, trump);
  if (!lead) return [...opts].sort((a, b) => counter(a) - counter(b) || power(a) - power(b))[0];
  const wins = opts.filter((c) => (c.suit === trump && lead.suit !== trump) || (c.suit === lead.suit && power(c) > power(lead)));
  if (wins.length && (counter(lead) || Math.random() < 0.6)) return wins.sort((a, b) => power(a) - power(b))[0];
  return [...opts].sort((a, b) => counter(a) - counter(b) || power(a) - power(b))[0];
}

export default function Pinochle() {
  const [phase, setPhase] = useState<'ready' | 'trump' | 'play' | 'paused' | 'handEnd' | 'over'>('ready');
  const [you, setYou] = useState<Card[]>([]); const [cpu, setCpu] = useState<Card[]>([]);
  const [trump, setTrump] = useState<Suit>('♠');
  const [lead, setLead] = useState<{ who: 'you' | 'cpu'; card: Card } | null>(null);
  const [reply, setReply] = useState<Card | null>(null);
  const [leader, setLeader] = useState<'you' | 'cpu'>('you');
  const [counters, setCounters] = useState({ you: 0, cpu: 0 });
  const [tricks, setTricks] = useState({ you: 0, cpu: 0 });
  const [scores, setScores] = useState({ you: 0, cpu: 0 });
  const [melds, setMelds] = useState({ you: 0, cpu: 0 });
  const [msg, setMsg] = useState('Simplified 2-player Pinochle — meld, pick trump, win counters. First to 100.');
  const timer = useRef<number>(0);
  const { best, submit } = useHighScore('pinochle');
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const suggested = useMemo(() => SUITS.map((s) => ({ s, v: meld(you, s).total + you.filter((c) => c.suit === s).length })).sort((a, b) => b.v - a.v)[0]?.s ?? '♠', [you]);

  const deal = (keep = scores) => {
    const d = deck();
    setYou(sortHand(d.slice(0, 12))); setCpu(sortHand(d.slice(12, 24)));
    setLead(null); setReply(null); setLeader('you'); setCounters({ you: 0, cpu: 0 }); setTricks({ you: 0, cpu: 0 });
    setScores(keep); setPhase('trump');
    setMsg('Choose trump — your meld for each suit is shown. Suggested suit is highlighted.');
  };
  const chooseTrump = (s: Suit) => {
    setTrump(s);
    const my = meld(you, s); const cp = meld(cpu, s);
    setMelds({ you: my.total, cpu: cp.total }); setPhase('play');
    setMsg(`Trump ${s}. Your meld ${my.total}${my.parts.length ? ` (${my.parts.join(', ')})` : ''} · CPU meld ${cp.total}. You lead — counters are A, 10, K.`);
    sfx.click();
  };
  const resolve = (leadCard: Card, leadWho: 'you' | 'cpu', replyCard: Card, youHand: Card[], cpuHand: Card[]) => {
    const replyWins = (replyCard.suit === trump && leadCard.suit !== trump) || (replyCard.suit === leadCard.suit && power(replyCard) > power(leadCard));
    const winner = replyWins ? (leadWho === 'you' ? 'cpu' : 'you') : leadWho;
    const pts = counter(leadCard) + counter(replyCard);
    const nc = { ...counters, [winner]: counters[winner] + pts };
    const nt = { ...tricks, [winner]: tricks[winner] + 1 };
    setCounters(nc); setTricks(nt); setLeader(winner);
    if (winner === 'you') sfx.score(); else sfx.hit();
    timer.current = window.setTimeout(() => {
      setLead(null); setReply(null);
      if (!youHand.length && !cpuHand.length) {
        const lastYou = winner === 'you' ? 1 : 0;
        const handYou = melds.you + nc.you + lastYou;
        const handCpu = melds.cpu + nc.cpu + (1 - lastYou);
        const ns = { you: scores.you + handYou, cpu: scores.cpu + handCpu };
        setScores(ns); submit(ns.you);
        if (ns.you >= 100 || ns.cpu >= 100) { setPhase('over'); setMsg(ns.you >= ns.cpu ? `🏆 You win the match ${ns.you}–${ns.cpu}!` : `CPU wins the match ${ns.cpu}–${ns.you}.`); if (ns.you >= ns.cpu) sfx.win(); else sfx.over(); }
        else { setPhase('handEnd'); setMsg(`Hand over: you +${handYou} (meld ${melds.you} + counters ${nc.you + lastYou}), CPU +${handCpu}. Match ${ns.you}–${ns.cpu} — first to 100.`); }
      } else if (winner === 'cpu') {
        cpuLead(cpuHand, youHand);
      } else setMsg(`You take the trick (+${pts} counters). Lead again.`);
    }, 950);
  };
  const cpuLead = (cpuHand: Card[], youHand: Card[]) => {
    const card = cpuChoose(cpuHand, null, trump);
    const nh = cpuHand.filter((c) => c.id !== card.id);
    setCpu(nh); setLead({ who: 'cpu', card }); setReply(null);
    setMsg(`CPU leads ${card.rank}${card.suit}. Follow suit and head it if you can!`);
    // store pending hands via closure on your reply
    pending.current = { cpuHand: nh, youHand };
  };
  const pending = useRef<{ cpuHand: Card[]; youHand: Card[] }>({ cpuHand: [], youHand: [] });
  const play = (card: Card) => {
    if (phase !== 'play' || reply) return;
    if (!lead) {
      if (leader !== 'you') return;
      const nh = you.filter((c) => c.id !== card.id); setYou(nh);
      setLead({ who: 'you', card });
      timer.current = window.setTimeout(() => {
        const rc = cpuChoose(cpu, card, trump);
        const ch = cpu.filter((c) => c.id !== rc.id); setCpu(ch); setReply(rc);
        resolve(card, 'you', rc, nh, ch);
      }, 650);
    } else if (lead.who === 'cpu') {
      const nh = you.filter((c) => c.id !== card.id); setYou(nh); setReply(card);
      resolve(lead.card, 'cpu', card, nh, pending.current.cpuHand.length ? pending.current.cpuHand : cpu);
    }
  };
  const legalIds = phase === 'play' && !reply && (!lead ? leader === 'you' : lead.who === 'cpu')
    ? new Set(legal(you, lead?.card ?? null, trump).map((c) => c.id)) : new Set<number>();
  const cardBtn = (c: Card) => (
    <button key={c.id} type="button" aria-label={`Play ${c.rank}${c.suit}`} disabled={!legalIds.has(c.id)} onClick={() => play(c)}
      className={`h-20 w-12 shrink-0 rounded-lg border bg-white text-lg font-black shadow sm:w-14 ${red(c.suit) ? 'text-red-600' : 'text-neutral-900'} ${legalIds.has(c.id) ? 'border-violet-400 ring-2 ring-violet-300 hover:-translate-y-1' : 'opacity-70'} transition`}>
      {c.rank}<br />{c.suit}
    </button>
  );
  return (
    <div data-testid="pinochle-board" data-phase={phase} data-tricks={tricks.you + tricks.cpu} data-score={scores.you}>
      <Hud items={[['Match', `${scores.you}–${scores.cpu}`], ['Trump', phase === 'trump' || phase === 'ready' ? '—' : trump], ['Counters', `${counters.you}–${counters.cpu}`], ['Tricks', `${tricks.you}–${tricks.cpu}`], ['Best', best]]}>
        {phase === 'ready' && <button type="button" className="btn-primary" onClick={() => deal({ you: 0, cpu: 0 })}><Play size={15} /> Play</button>}
        {phase === 'play' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('play')}><Play size={15} /> Resume</button>}
        {(phase === 'handEnd') && <button type="button" className="btn-primary" onClick={() => deal()}>Next hand</button>}
        {phase !== 'ready' && <button type="button" className="btn-secondary" onClick={() => deal({ you: 0, cpu: 0 })}><RotateCcw size={15} /> Restart</button>}
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{msg}</p>
      {phase === 'trump' && (
        <div className="mb-4 flex flex-wrap gap-2">
          {SUITS.map((s) => (
            <button key={s} type="button" onClick={() => chooseTrump(s)} className={`rounded-xl px-4 py-2 font-bold ${s === suggested ? 'bg-violet-600 text-white' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
              Trump {s} · meld {meld(you, s).total}{s === suggested ? ' ⭐' : ''}
            </button>
          ))}
        </div>
      )}
      <div className="rounded-2xl bg-emerald-800 p-4 text-white">
        <div className="flex items-center justify-between text-sm font-bold"><span>🤖 CPU · {cpu.length} cards · meld {melds.cpu}</span><span>Trump {trump}</span></div>
        <div className="my-4 flex min-h-24 items-center justify-center gap-6">
          {lead ? <div className="text-center"><div className="text-xs opacity-80">{lead.who === 'you' ? 'You led' : 'CPU led'}</div><div className={`grid h-24 w-16 place-items-center rounded-lg bg-white text-2xl font-black ${red(lead.card.suit) ? 'text-red-600' : 'text-neutral-900'}`}>{lead.card.rank}{lead.card.suit}</div></div> : <span className="opacity-70">Trick area</span>}
          {reply && <div className="text-center"><div className="text-xs opacity-80">Reply</div><div className={`grid h-24 w-16 place-items-center rounded-lg bg-white text-2xl font-black ${red(reply.suit) ? 'text-red-600' : 'text-neutral-900'}`}>{reply.rank}{reply.suit}</div></div>}
        </div>
        <div className="text-sm font-bold">🧑 You · meld {melds.you}</div>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">{you.map(cardBtn)}</div>
      </div>
      <p className="mt-2 text-xs opacity-60">Simplified 2-player Pinochle: no auction or partnerships. Meld + counters (A/10/K) + last trick. First to 100.</p>
    </div>
  );
}
