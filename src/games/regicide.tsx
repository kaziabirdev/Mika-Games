import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Regicide (streamlined solo rules, labelled): the castle deck holds
// 4 Jacks (20 HP / 10 ATK), 4 Queens (30/15) and 4 Kings (40/20).
// Play cards to attack — suit powers: ♥ heal (shuffle discard into
// deck), ♦ draw, ♣ double damage, ♠ shield. Combos: same rank with
// total ≤ 10, or an Ace (Animal Companion) plus one other card.
// Then suffer damage: discard cards totalling the enemy's attack
// (minus shield). Defeat all 12 royals to win. Exact kill recruits
// the royal into your deck!
type Suit = '♥' | '♦' | '♣' | '♠';
interface Card { id: number; rank: number; suit: Suit; label: string }
interface Enemy { rank: number; suit: Suit; label: string; hp: number; atk: number }
const SUITS: Suit[] = ['♥', '♦', '♣', '♠'];
const shuffle = <T,>(a: T[]): T[] => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let nextId = 1;
function tavernDeck(): Card[] {
  const cards: Card[] = [];
  for (const suit of SUITS) for (let r = 1; r <= 10; r++)
    cards.push({ id: nextId++, rank: r, suit, label: r === 1 ? 'A' : String(r) });
  return shuffle(cards);
}
function castleDeck(): Enemy[] {
  const tier = (rank: number, label: string, hp: number, atk: number) =>
    shuffle(SUITS.map((suit) => ({ rank, suit, label, hp, atk })));
  return [...tier(11, 'J', 20, 10), ...tier(12, 'Q', 30, 15), ...tier(13, 'K', 40, 20)];
}
interface S {
  phase: 'play' | 'discard' | 'paused' | 'over'; prev: string;
  hand: Card[]; deck: Card[]; discard: Card[]; castle: Enemy[];
  enemyHp: number; shield: number; selected: number[]; defeated: number;
  plays: number; msg: string; won: boolean;
}
const fresh = (): S => {
  const deck = tavernDeck(); const castle = castleDeck();
  return {
    phase: 'play', prev: '', hand: deck.splice(0, 8), deck, discard: [], castle,
    enemyHp: castle[0].hp, shield: 0, selected: [], defeated: 0, plays: 0, won: false,
    msg: 'The castle awaits! Select cards and attack the Jack. ♥ heal · ♦ draw · ♣ double · ♠ shield.',
  };
};
const validCombo = (cards: Card[]): boolean => {
  if (!cards.length) return false;
  if (cards.length === 1) return true;
  if (cards.length === 2 && cards.some((c) => c.rank === 1)) return true; // Animal Companion
  return cards.every((c) => c.rank === cards[0].rank) && cards.reduce((a, c) => a + c.rank, 0) <= 10;
};
export default function Regicide() {
  const ref = useRef<S>(fresh()); const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('regicide'); const s = ref.current;
  const enemy = s.castle[0];
  const selCards = s.hand.filter((c) => s.selected.includes(c.id));
  const selSum = selCards.reduce((a, c) => a + c.rank, 0);
  const damageDue = enemy ? Math.max(0, enemy.atk - s.shield) : 0;

  const endCheck = (cur: S) => {
    if (!cur.castle.length) {
      cur.phase = 'over'; cur.won = true;
      const score = 1200 + cur.hand.length * 25 + cur.deck.length * 5;
      submit(score); sfx.win();
      cur.msg = `👑 REGICIDE! All 12 royals defeated! Score ${score}. The kingdom is free!`;
      return true;
    }
    return false;
  };
  const attack = () => {
    const cur = ref.current; if (cur.phase !== 'play' || !enemy) return;
    const cards = cur.hand.filter((c) => cur.selected.includes(c.id));
    if (!validCombo(cards)) { cur.msg = 'Invalid combo — single card, same-rank total ≤ 10, or Ace + one card.'; sync(); return; }
    const value = cards.reduce((a, c) => a + c.rank, 0);
    const suits = new Set(cards.map((c) => c.suit));
    // suit powers (immune suit = enemy's own suit does nothing)
    const notes: string[] = [];
    if (suits.has('♥') && enemy.suit !== '♥' && cur.discard.length) {
      const healed = shuffle(cur.discard).slice(0, value);
      cur.discard = cur.discard.filter((c) => !healed.includes(c));
      cur.deck = shuffle([...cur.deck, ...healed]); notes.push(`♥ healed ${healed.length}`);
    }
    if (suits.has('♦') && enemy.suit !== '♦') {
      const drawn = cur.deck.splice(0, Math.min(value, 8 - (cur.hand.length - cards.length)));
      cur.hand.push(...drawn); if (drawn.length) notes.push(`♦ drew ${drawn.length}`);
    }
    if (suits.has('♠') && enemy.suit !== '♠') { cur.shield += value; notes.push(`♠ shield ${cur.shield}`); }
    const dmg = suits.has('♣') && enemy.suit !== '♣' ? value * 2 : value;
    if (dmg > value) notes.push('♣ double damage');
    cur.hand = cur.hand.filter((c) => !cur.selected.includes(c.id));
    cur.discard.push(...cards);
    cur.selected = []; cur.plays++;
    cur.enemyHp -= dmg; sfx.hit();
    if (cur.enemyHp <= 0) {
      const exact = cur.enemyHp === 0;
      const fallen = cur.castle.shift()!;
      cur.defeated++; cur.shield = 0;
      if (exact) { // recruit the royal into your deck
        cur.deck.unshift({ id: nextId++, rank: fallen.rank, suit: fallen.suit, label: fallen.label });
        notes.push('exact kill — royal recruited!');
      }
      if (endCheck(cur)) { sync(); return; }
      cur.enemyHp = cur.castle[0].hp;
      cur.msg = `⚔️ ${fallen.label}${fallen.suit} defeated for ${dmg}! ${notes.join(' · ')} Next: ${cur.castle[0].label}${cur.castle[0].suit} (${cur.enemyHp} HP, ${cur.castle[0].atk} ATK). No damage suffered!`;
      sfx.score(); sync(); return;
    }
    const due = Math.max(0, enemy.atk - cur.shield);
    if (due === 0) {
      if (!cur.hand.length) {
        cur.phase = 'over'; submit(cur.defeated * 100); sfx.over();
        cur.msg = `💀 Your hand is empty — no cards left to fight with. ${cur.defeated}/12 royals defeated.`;
        sync(); return;
      }
      cur.msg = `Hit for ${dmg} (${notes.join(' · ') || 'no suit power'}). Enemy at ${cur.enemyHp} HP — shield blocks all damage. Attack again!`;
      sync(); return;
    }
    if (cur.hand.reduce((a, c) => a + c.rank, 0) < due) {
      cur.phase = 'over'; submit(cur.defeated * 100); sfx.over();
      cur.msg = `💀 The ${enemy.label}${enemy.suit} strikes for ${due} and your hand cannot pay. ${cur.defeated}/12 royals defeated.`;
      sync(); return;
    }
    cur.phase = 'discard';
    cur.msg = `Hit for ${dmg} (${notes.join(' · ') || 'no suit power'}). Enemy at ${cur.enemyHp} HP strikes back — discard cards totalling at least ${due}!`;
    sync();
  };
  const yieldTurn = () => {
    const cur = ref.current; if (cur.phase !== 'play' || !enemy) return;
    cur.selected = []; cur.plays++;
    const due = Math.max(0, enemy.atk - cur.shield);
    if (due === 0) { cur.msg = 'You yield — shield blocks the blow. Attack when ready!'; sync(); return; }
    if (cur.hand.reduce((a, c) => a + c.rank, 0) < due) {
      cur.phase = 'over'; submit(cur.defeated * 100); sfx.over();
      cur.msg = `💀 You yield and cannot pay ${due} damage. ${cur.defeated}/12 royals defeated.`;
      sync(); return;
    }
    cur.phase = 'discard';
    cur.msg = `You yield. Discard cards totalling at least ${due} to survive the blow!`;
    sync();
  };
  const discardSelected = () => {
    const cur = ref.current; if (cur.phase !== 'discard') return;
    const cards = cur.hand.filter((c) => cur.selected.includes(c.id));
    if (cards.reduce((a, c) => a + c.rank, 0) < damageDue) return;
    cur.hand = cur.hand.filter((c) => !cur.selected.includes(c.id));
    cur.discard.push(...cards); cur.selected = [];
    if (!cur.hand.length) {
      cur.phase = 'over'; submit(cur.defeated * 100); sfx.over();
      cur.msg = `💀 Your hand is empty — no cards left to fight with. ${cur.defeated}/12 royals defeated.`;
      sync(); return;
    }
    cur.phase = 'play';
    cur.msg = `You survive the blow. ${enemy ? `${enemy.label}${enemy.suit} at ${cur.enemyHp} HP.` : ''} Attack again!`;
    sfx.click(); sync();
  };
  const toggle = (id: number) => {
    const cur = ref.current;
    cur.selected = cur.selected.includes(id) ? cur.selected.filter((x) => x !== id) : [...cur.selected, id];
    sync();
  };
  const red = (suit: Suit) => suit === '♥' || suit === '♦';
  return (
    <div data-testid="regicide-board" data-phase={s.phase} data-defeated={s.defeated} data-enemyhp={Math.max(0, s.enemyHp)} data-hand={s.hand.length} data-deck={s.deck.length} data-plays={s.plays} data-shield={s.shield}>
      <Hud items={[['Royals', `${s.defeated}/12`], ['Enemy HP', enemy ? Math.max(0, s.enemyHp) : 0], ['Shield', s.shield], ['Deck', s.deck.length], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = (ref.current.prev as S['phase']) || 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play' || ref.current.phase === 'discard') { ref.current.prev = ref.current.phase; ref.current.phase = 'paused'; } sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-rose-50 px-4 py-2 text-sm font-medium dark:bg-rose-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      {enemy && (
        <div className="mx-auto mb-4 flex max-w-md items-center justify-center gap-4 rounded-2xl bg-gradient-to-br from-neutral-800 to-rose-950 p-4 text-white shadow-lg">
          <span className={`grid h-24 w-20 place-items-center rounded-xl bg-white text-4xl font-black ${red(enemy.suit) ? 'text-red-600' : 'text-neutral-900'}`}>{enemy.label}{enemy.suit}</span>
          <div className="text-left">
            <div className="text-lg font-black">{enemy.label === 'J' ? 'Jack' : enemy.label === 'Q' ? 'Queen' : 'King'} of {enemy.suit}</div>
            <div className="text-sm opacity-85">❤️ {Math.max(0, s.enemyHp)}/{enemy.hp} HP · ⚔️ {enemy.atk} ATK{damageDue < enemy.atk ? ` (shielded to ${damageDue})` : ''}</div>
            <div className="mt-1 h-2.5 w-44 overflow-hidden rounded-full bg-white/25">
              <div className="h-full bg-rose-400 transition-all" style={{ width: `${Math.max(0, s.enemyHp) / enemy.hp * 100}%` }} />
            </div>
            <div className="mt-1 text-xs opacity-70">Immune to {enemy.suit} powers · {s.castle.length} royals remain</div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2" aria-label="Your hand">
        {s.hand.map((c) => (
          <button key={c.id} type="button" aria-label={`Card ${c.label}${c.suit}`}
            disabled={s.phase !== 'play' && s.phase !== 'discard'}
            onClick={() => toggle(c.id)}
            className={`grid h-24 w-[4.2rem] place-items-center rounded-xl border-2 bg-white text-2xl font-black shadow dark:bg-neutral-900 ${red(c.suit) ? 'text-red-600' : 'text-neutral-900 dark:text-white'} ${s.selected.includes(c.id) ? '-translate-y-3 border-rose-500 ring-2 ring-rose-400' : 'border-neutral-300 dark:border-neutral-700'}`}>
            {c.label}{c.suit}
          </button>
        ))}
        {!s.hand.length && s.phase !== 'over' && <p className="text-sm opacity-60">Hand empty — yield or restart.</p>}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'play' && <>
          <button type="button" className="btn-primary !px-8 !py-3" disabled={!validCombo(selCards)} onClick={attack}>
            ⚔️ Attack{selSum ? ` (${selSum}${selCards.some((c) => c.suit === '♣') && enemy?.suit !== '♣' ? ` → ${selSum * 2}` : ''})` : ''}
          </button>
          <button type="button" className="btn-secondary !px-6 !py-3" onClick={yieldTurn}>Yield</button>
        </>}
        {s.phase === 'discard' && (
          <button type="button" className="btn-primary !px-8 !py-3" disabled={selSum < damageDue} onClick={discardSelected}>
            Discard {selSum}/{damageDue}
          </button>
        )}
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Storm the castle again ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Streamlined solo Regicide · ♥ heal · ♦ draw · ♣ double damage · ♠ shield · enemy immune to its own suit · combos: same rank ≤ 10 total, or Ace + one card · exact kill recruits the royal</p>
    </div>
  );
}
