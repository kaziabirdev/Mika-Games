import { useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Scoundrel: solo dungeon card game. 44-card deck (red face cards and
// red aces removed). Each room shows 4 cards; resolve 3, the 4th
// carries to the next room. Hearts heal (one potion per room),
// diamonds are weapons, clubs/spades are monsters. A weapon only
// slays monsters of value <= the last monster it slew. You may avoid
// a room, but never two rooms in a row. Survive the whole dungeon!
interface Card { suit: string; rank: number; label: string }
const SUITS = ['♠', '♥', '♦', '♣'];
function deck(): Card[] {
  const cards: Card[] = [];
  for (const suit of SUITS) for (let r = 2; r <= 14; r++) {
    const red = suit === '♥' || suit === '♦';
    if (red && r >= 11) continue; // no red face cards or red aces
    cards.push({ suit, rank: r, label: r <= 10 ? String(r) : 'JQKA'[r - 11] });
  }
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return cards;
}
interface S {
  phase: 'play' | 'paused' | 'over'; hp: number; weapon: number; weaponCap: number;
  room: (Card | null)[]; pile: Card[]; resolved: number; avoidedLast: boolean;
  potionUsed: boolean; rooms: number; kills: number; msg: string; score: number; won: boolean;
}
function dealRoom(s: S) {
  const carry = s.room.find((c) => c) ?? null;
  s.room = [carry, null, null, null];
  let i = carry ? 1 : 0;
  while (i < 4 && s.pile.length) s.room[i++] = s.pile.pop()!;
  s.resolved = 0; s.potionUsed = false; s.rooms++;
}
const fresh = (): S => {
  const s: S = { phase: 'play', hp: 20, weapon: 0, weaponCap: 99, room: [null, null, null, null], pile: deck(), resolved: 0, avoidedLast: false, potionUsed: false, rooms: 0, kills: 0, msg: 'Enter the dungeon! Resolve 3 of 4 cards — the last carries on. ♥ heal · ♦ weapon · ♠♣ monsters.', score: 0, won: false };
  dealRoom(s); return s;
};
const isMonster = (c: Card) => c.suit === '♠' || c.suit === '♣';

export default function Scoundrel() {
  const ref = useRef<S>(fresh()); const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('scoundrel'); const s = ref.current;
  const finish = (cur: S, won: boolean) => {
    cur.phase = 'over'; cur.won = won;
    cur.score = won ? 1000 + cur.hp * 25 : Math.max(0, cur.kills * 20 + cur.rooms * 10);
    submit(cur.score);
    cur.msg = won ? `🏆 You escaped the dungeon with ${cur.hp} HP! Score ${cur.score}.` : `💀 The dungeon claims another scoundrel in room ${cur.rooms}. Score ${cur.score}.`;
    if (won) sfx.win(); else sfx.over();
  };
  const afterResolve = (cur: S) => {
    if (cur.hp <= 0) { cur.hp = 0; finish(cur, false); return; }
    const left = cur.room.filter((c) => c).length;
    if (!cur.pile.length && left === 0) { finish(cur, true); return; }
    if (cur.resolved >= 3 || (left <= 1 && cur.pile.length)) {
      cur.avoidedLast = false;
      dealRoom(cur);
      cur.msg = `Room ${cur.rooms}: resolve 3 cards. ${cur.weapon ? `Weapon ♦${cur.weapon} (slays ≤ ${cur.weaponCap === 99 ? 'any' : cur.weaponCap}).` : 'You are unarmed!'}`;
    }
  };
  const playCard = (i: number, barehanded = false) => {
    const cur = ref.current; if (cur.phase !== 'play') return;
    const card = cur.room[i]; if (!card) return;
    cur.room[i] = null; cur.resolved++;
    if (card.suit === '♥') {
      if (cur.potionUsed) { cur.msg = `♥${card.rank} potion wasted — only one potion per room!`; sfx.hit(); }
      else { const heal = Math.min(card.rank, 20 - cur.hp); cur.hp += heal; cur.potionUsed = true; cur.msg = `🧪 Drank ♥${card.rank} potion, healed ${heal} HP.`; sfx.score(); }
    } else if (card.suit === '♦') {
      cur.weapon = card.rank; cur.weaponCap = 99;
      cur.msg = `🗡️ Equipped ♦${card.rank} weapon — it can slay any monster, then only weaker ones.`; sfx.score();
    } else {
      const canUse = !barehanded && cur.weapon > 0 && card.rank <= cur.weaponCap;
      const dmg = canUse ? Math.max(0, card.rank - cur.weapon) : card.rank;
      cur.hp -= dmg; cur.kills++;
      if (canUse) cur.weaponCap = card.rank;
      cur.msg = dmg === 0 ? `⚔️ Slew ${card.suit}${card.label} cleanly with your ♦${cur.weapon}!` : `⚔️ Fought ${card.suit}${card.label}${canUse ? ` with ♦${cur.weapon}` : ' barehanded'} — took ${dmg} damage.`;
      if (dmg) sfx.hit(); else sfx.eat();
    }
    afterResolve(cur); sync();
  };
  const avoid = () => {
    const cur = ref.current;
    if (cur.phase !== 'play' || cur.avoidedLast || cur.resolved > 0) return;
    const cards = cur.room.filter((c): c is Card => !!c);
    cur.pile.unshift(...cards); // room goes to the bottom of the dungeon
    cur.room = [null, null, null, null]; cur.avoidedLast = true;
    dealRoom(cur);
    cur.msg = `🏃 Avoided that room — but you cannot avoid the next one! Room ${cur.rooms}.`;
    sfx.click(); sync();
  };
  useKeys((e) => {
    if (['1', '2', '3', '4'].includes(e.key)) playCard(Number(e.key) - 1, e.shiftKey);
    else if (e.key.toLowerCase() === 'a') avoid();
  }, []); // eslint-disable-line
  const leftInDungeon = s.pile.length + s.room.filter((c) => c).length;
  return (
    <div data-testid="scoundrel-board" data-phase={s.phase} data-hp={s.hp} data-rooms={s.rooms} data-kills={s.kills} data-left={leftInDungeon} data-score={s.score}>
      <Hud items={[['❤️ HP', `${s.hp}/20`], ['🗡️ Weapon', s.weapon ? `♦${s.weapon} ≤${s.weaponCap === 99 ? 'any' : s.weaponCap}` : 'none'], ['Room', s.rooms], ['Cards left', leftInDungeon], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" disabled={s.phase !== 'play'} onClick={() => { ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 h-3 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" aria-label="Health bar">
        <div className={`h-full transition-all ${s.hp > 10 ? 'bg-emerald-500' : s.hp > 5 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${s.hp * 5}%` }} />
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="flex flex-wrap justify-center gap-3" aria-label="Dungeon room">
        {s.room.map((card, i) => card ? (
          <div key={i} className="flex flex-col items-center gap-1.5">
            <button type="button" disabled={s.phase !== 'play'} onClick={() => playCard(i)} aria-label={`Card ${card.label} of ${card.suit}`}
              className={`grid h-36 w-24 place-items-center rounded-2xl border-2 bg-white shadow-md transition hover:-translate-y-1 dark:bg-neutral-900 ${isMonster(card) ? 'border-neutral-800 dark:border-neutral-400' : card.suit === '♥' ? 'border-red-400' : 'border-sky-400'}`}>
              <span className={`text-center ${card.suit === '♥' || card.suit === '♦' ? 'text-red-600' : 'text-neutral-900 dark:text-white'}`}>
                <span className="block text-4xl font-black">{card.label}{card.suit}</span>
                <span className="mt-1 block text-xs font-bold opacity-70">{card.suit === '♥' ? '🧪 potion' : card.suit === '♦' ? '🗡️ weapon' : `👹 monster ${card.rank}`}</span>
              </span>
            </button>
            {isMonster(card) && s.weapon > 0 && card.rank <= s.weaponCap && (
              <button type="button" disabled={s.phase !== 'play'} onClick={() => playCard(i, true)} className="btn-secondary !px-3 !py-1 text-xs">✊ barehanded ({card.rank} dmg)</button>
            )}
            {isMonster(card) && s.weapon > 0 && card.rank > s.weaponCap && (
              <span className="text-xs font-bold text-red-600">weapon too dull!</span>
            )}
          </div>
        ) : (
          <div key={i} className="grid h-36 w-24 place-items-center rounded-2xl border-2 border-dashed border-neutral-300 text-2xl opacity-40 dark:border-neutral-700">·</div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-6 !py-2.5" disabled={s.phase !== 'play' || s.avoidedLast || s.resolved > 0} onClick={avoid}>🏃 Avoid room (A)</button>
        {s.phase === 'over' && <button type="button" className="btn-primary !px-8 !py-2.5" onClick={() => { ref.current = fresh(); sync(); }}>New dungeon ▶</button>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Resolve 3 of 4 cards, the 4th carries on · one potion per room · weapon only slays monsters ≤ last slain · never avoid twice in a row · keys 1–4, Shift+number = barehanded</p>
    </div>
  );
}
