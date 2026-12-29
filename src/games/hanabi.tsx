import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Hanabi (streamlined cooperative): you see both CPU hands, never your
// own cards — only the clues they give you. Play onto colour stacks
// 1→5, discard to regain clue tokens, or clue a teammate. 3 strikes
// ends the show; 25 is a perfect fireworks display.
const COLORS = [
  { name: 'Red', emoji: '🔴', cls: 'bg-red-500' },
  { name: 'Blue', emoji: '🔵', cls: 'bg-blue-500' },
  { name: 'Green', emoji: '🟢', cls: 'bg-green-500' },
  { name: 'Yellow', emoji: '🟡', cls: 'bg-yellow-400' },
  { name: 'White', emoji: '⚪', cls: 'bg-neutral-200' },
];
interface Card { color: number; rank: number; knowColor: boolean; knowRank: boolean }
interface S {
  phase: 'play' | 'cpu' | 'paused' | 'over'; deck: Card[]; mine: Card[]; cpu: Card[][];
  stacks: number[]; clues: number; strikes: number; discards: Card[]; turns: number;
  selected: number; msg: string; log: string[];
}
function buildDeck(): Card[] {
  const d: Card[] = [];
  for (let c = 0; c < 5; c++) for (const [rank, n] of [[1, 3], [2, 2], [3, 2], [4, 2], [5, 1]] as const)
    for (let i = 0; i < n; i++) d.push({ color: c, rank, knowColor: false, knowRank: false });
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
function fresh(): S {
  const deck = buildDeck();
  const mine = deck.splice(0, 5);
  const cpu = [deck.splice(0, 5), deck.splice(0, 5)];
  // Teammates open by clueing your playable / oldest cards.
  return { phase: 'play', deck, mine, cpu, stacks: [0, 0, 0, 0, 0], clues: 8, strikes: 0,
    discards: [], turns: 0, selected: 0, log: [],
    msg: '🎆 Your cards face away from you! Use clues from Mia & Leo, play 1s first, discard junk to regain clue tokens.' };
}
const score = (s: S) => s.stacks.reduce((a, b) => a + b, 0);
const playable = (s: S, c: Card) => c.rank === s.stacks[c.color] + 1;
const useless = (s: S, c: Card) => c.rank <= s.stacks[c.color];

export default function Hanabi() {
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('hanabi'); const s = ref.current;

  const drawInto = (cur: S, hand: Card[], idx: number) => {
    const [old] = hand.splice(idx, 1);
    const next = cur.deck.pop();
    if (next) hand.splice(idx, 0, next);
    return old;
  };
  const finishIf = (cur: S): boolean => {
    if (cur.strikes >= 3 || score(cur) >= 25 || (cur.deck.length === 0 && cur.turns > 40)) {
      cur.phase = 'over'; submit(score(cur));
      cur.msg = score(cur) >= 25 ? '🎆 PERFECT 25! The sky explodes in colour!' :
        cur.strikes >= 3 ? `💥 Three strikes — the show fizzles at ${score(cur)}/25.` :
        `🎆 Deck exhausted — final score ${score(cur)}/25.`;
      if (score(cur) >= 18) sfx.win(); else sfx.over();
      return true;
    }
    return false;
  };
  const doPlay = (cur: S, hand: Card[], idx: number, who: string) => {
    const card = hand[idx];
    const ok = playable(cur, card);
    drawInto(cur, hand, idx);
    if (ok) {
      cur.stacks[card.color]++;
      if (card.rank === 5) cur.clues = Math.min(8, cur.clues + 1);
      cur.log.unshift(`${who} played ${COLORS[card.color].emoji}${card.rank} ✔`);
      sfx.score();
    } else {
      cur.strikes++; cur.discards.push(card);
      cur.log.unshift(`${who} played ${COLORS[card.color].emoji}${card.rank} ✘ strike ${cur.strikes}/3`);
      sfx.hit();
    }
    return ok;
  };
  const doDiscard = (cur: S, hand: Card[], idx: number, who: string) => {
    const old = drawInto(cur, hand, idx);
    cur.discards.push(old); cur.clues = Math.min(8, cur.clues + 1);
    cur.log.unshift(`${who} discarded ${COLORS[old.color].emoji}${old.rank} (+1 clue)`);
    sfx.click();
  };
  const clueHand = (cur: S, hand: Card[], byColor: boolean, who: string, target: string): boolean => {
    if (cur.clues <= 0) return false;
    // Prefer clueing a playable card, else a 5, else the oldest card.
    let idx = hand.findIndex((c) => playable(cur, c) && !(byColor ? c.knowColor : c.knowRank));
    if (idx < 0) idx = hand.findIndex((c) => c.rank === 5 && !c.knowRank);
    if (idx < 0) idx = 0;
    const card = hand[idx];
    let touched = 0;
    for (const c of hand) {
      if (byColor && c.color === card.color) { c.knowColor = true; touched++; }
      if (!byColor && c.rank === card.rank) { c.knowRank = true; touched++; }
    }
    cur.clues--;
    cur.log.unshift(`${who} clues ${target}: ${byColor ? COLORS[card.color].name : `rank ${card.rank}`} (${touched} card${touched > 1 ? 's' : ''})`);
    sfx.click();
    return true;
  };
  const cpuTurn = (cur: S, p: number) => {
    const hand = cur.cpu[p]; const who = p === 0 ? 'Mia' : 'Leo';
    if (!hand.length) return;
    // Play a card they KNOW is playable (colour+rank known, or rank 1 known early).
    let idx = hand.findIndex((c) => c.knowColor && c.knowRank && playable(cur, c));
    if (idx < 0 && score(cur) < 5) idx = hand.findIndex((c) => c.knowRank && c.rank === 1);
    if (idx >= 0) { doPlay(cur, hand, idx, who); return; }
    // Clue you about a playable card if tokens allow.
    if (cur.clues > 1 && cur.mine.some((c) => playable(cur, c) && !(c.knowColor && c.knowRank))) {
      clueHand(cur, cur.mine, Math.random() < 0.5, who, 'you'); return;
    }
    // Discard known-useless or oldest unclued.
    idx = hand.findIndex((c) => c.knowColor && c.knowRank && useless(cur, c));
    if (idx < 0) idx = hand.findIndex((c) => !c.knowColor && !c.knowRank && c.rank !== 5);
    if (idx < 0) idx = 0;
    if (cur.clues < 8) doDiscard(cur, hand, idx, who);
    else clueHand(cur, cur.mine, true, who, 'you');
  };
  const afterPlayer = (cur: S) => {
    cur.turns++;
    if (finishIf(cur)) { sync(); return; }
    cur.phase = 'cpu'; sync();
  };
  useEffect(() => {
    if (s.phase !== 'cpu') return;
    const t = setTimeout(() => {
      const cur = ref.current;
      cpuTurn(cur, 0);
      if (!finishIf(cur)) cpuTurn(cur, 1);
      if (!finishIf(cur)) { cur.phase = 'play'; cur.msg = '🎆 Your turn — play, discard, or clue Mia/Leo.'; }
      sync();
    }, 900);
    return () => clearTimeout(t);
  }); // eslint-disable-line

  const act = (kind: 'play' | 'discard' | 'clueMia' | 'clueLeo') => {
    const cur = ref.current;
    if (cur.phase !== 'play') return;
    if (kind === 'play') {
      if (!cur.mine.length) return;
      const ok = doPlay(cur, cur.mine, Math.min(cur.selected, cur.mine.length - 1), 'You');
      cur.msg = ok ? '✨ Beautiful firework!' : '💥 That one fizzled — strike!';
    } else if (kind === 'discard') {
      if (cur.clues >= 8) { cur.msg = 'Clue tokens are full (8) — play or clue instead.'; sync(); return; }
      doDiscard(cur, cur.mine, Math.min(cur.selected, cur.mine.length - 1), 'You');
    } else {
      const p = kind === 'clueMia' ? 0 : 1;
      if (!clueHand(cur, cur.cpu[p], Math.random() < 0.5, 'You', p === 0 ? 'Mia' : 'Leo')) {
        cur.msg = 'No clue tokens left — discard a card to regain one.'; sync(); return;
      }
    }
    afterPlayer(cur);
  };
  useKeys((e) => {
    if (e.key >= '1' && e.key <= '5') { ref.current.selected = Number(e.key) - 1; sync(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act('play'); }
    else if (e.key === 'd' || e.key === 'D') act('discard');
  }, []); // eslint-disable-line

  const cardFace = (c: Card, hidden: boolean) => hidden
    ? <span className="text-center leading-tight"><span className="block text-2xl">🎴</span>
        <span className="block text-[11px] font-black">{c.knowColor ? COLORS[c.color].name : '? colour'} · {c.knowRank ? c.rank : '? rank'}</span></span>
    : <span className="text-center leading-none"><span className="block text-2xl">{COLORS[c.color].emoji}</span>
        <span className="block text-2xl font-black">{c.rank}</span>
        <span className="block text-[10px] font-bold opacity-60">{c.knowColor ? 'colour✓' : ''}{c.knowRank ? ' rank✓' : ''}</span></span>;
  return (
    <div data-testid="hanabi-board" data-phase={s.phase} data-score={score(s)} data-strikes={s.strikes}
      data-clues={s.clues} data-turns={s.turns} data-deck={s.deck.length} data-hand={s.mine.length}>
      <Hud items={[['Score', `${score(s)}/25`], ['Clues', '💡'.repeat(Math.min(s.clues, 8)) || '0'], ['Strikes', `${s.strikes}/3`], ['Deck', s.deck.length], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.phase === 'cpu' ? 'Mia & Leo are thinking…' : s.msg}</p>
      <div className="mb-3 flex justify-center gap-2" aria-label="Firework stacks">
        {COLORS.map((c, i) => (
          <div key={c.name} className={`grid h-16 w-14 place-items-center rounded-xl text-white shadow ${c.cls}`}>
            <span className="text-center leading-none"><span className="block text-xl">{c.emoji}</span>
            <span className="block text-2xl font-black">{s.stacks[i] || '–'}</span></span>
          </div>
        ))}
      </div>
      {s.cpu.map((hand, p) => (
        <div key={p} className="mb-2">
          <p className="mb-1 text-sm font-bold">{p === 0 ? '👩 Mia' : '👨 Leo'} <span className="font-medium opacity-60">(you can see these)</span></p>
          <div className="flex flex-wrap gap-1.5">
            {hand.map((c, i) => (
              <div key={i} aria-label={`${p === 0 ? 'Mia' : 'Leo'} card ${COLORS[c.color].name} ${c.rank}`}
                className={`grid h-20 w-14 place-items-center rounded-xl border-2 bg-white shadow dark:bg-neutral-900 ${playable(s, c) ? 'border-emerald-400' : 'border-neutral-300 dark:border-neutral-700'}`}>
                {cardFace(c, false)}
              </div>
            ))}
          </div>
        </div>
      ))}
      <p className="mb-1 mt-3 text-sm font-bold">🎴 Your hand <span className="font-medium opacity-60">(hidden from you — only clues show; select with click or keys 1–5)</span></p>
      <div className="flex flex-wrap gap-1.5">
        {s.mine.map((c, i) => (
          <button key={i} type="button" aria-label={`Your card ${i + 1}, ${c.knowColor ? COLORS[c.color].name : 'unknown colour'}, ${c.knowRank ? 'rank ' + c.rank : 'unknown rank'}`}
            onClick={() => { ref.current.selected = i; sync(); }}
            className={`grid h-20 w-14 place-items-center rounded-xl border-2 bg-indigo-100 shadow dark:bg-indigo-950 ${s.selected === i ? 'border-violet-500 ring-2 ring-violet-400 -translate-y-1' : 'border-indigo-300 dark:border-indigo-800'}`}>
            {cardFace(c, true)}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {s.phase === 'over'
          ? <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>New show ▶</button>
          : <>
              <button type="button" className="btn-primary !px-6 !py-3" disabled={s.phase !== 'play'} onClick={() => act('play')}>🎆 Play selected</button>
              <button type="button" className="btn-secondary !px-6 !py-3" disabled={s.phase !== 'play'} onClick={() => act('discard')}>🗑 Discard (+clue)</button>
              <button type="button" className="btn-secondary !px-4 !py-3" disabled={s.phase !== 'play' || s.clues <= 0} onClick={() => act('clueMia')}>💡 Clue Mia</button>
              <button type="button" className="btn-secondary !px-4 !py-3" disabled={s.phase !== 'play' || s.clues <= 0} onClick={() => act('clueLeo')}>💡 Clue Leo</button>
            </>}
      </div>
      {s.log.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-sm opacity-80" aria-label="Recent actions">
          {s.log.slice(0, 5).map((l, i) => <li key={i}>· {l}</li>)}
        </ul>
      )}
      <p className="mt-3 text-center text-xs opacity-60">Cooperative Hanabi (streamlined) · stacks build 1→5 per colour · playing a 5 restores a clue · 3 strikes ends the show · 25 = perfect</p>
    </div>
  );
}
