import { useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Turn-based roguelike: generated rooms + corridors, fog of war, monsters
// that hunt you, potions, gold, a sword upgrade, stairs to deeper levels.
// Death is permanent — your score is gold + depth.
const W = 21, H = 15;
interface Foe { x: number; y: number; hp: number; kind: 'rat' | 'skeleton' | 'wraith' | 'brute' }
interface Item { x: number; y: number; kind: 'potion' | 'gold' | 'sword' }
interface Level {
  walls: boolean[]; seen: boolean[]; px: number; py: number; stairs: { x: number; y: number };
  foes: Foe[]; items: Item[];
}
const idx = (x: number, y: number) => y * W + x;
const FOE = { rat: { hp: 4, dmg: 2, xp: 10, emoji: '🐀' }, skeleton: { hp: 8, dmg: 4, xp: 25, emoji: '💀' }, wraith: { hp: 7, dmg: 6, xp: 40, emoji: '👻' }, brute: { hp: 16, dmg: 8, xp: 70, emoji: '👹' } } as const;

function generate(depth: number): Level {
  const walls = Array(W * H).fill(true);
  const rooms: { x: number; y: number; w: number; h: number }[] = [];
  let tries = 0;
  while (rooms.length < 7 && tries++ < 200) {
    const w = 3 + Math.floor(Math.random() * 4), h = 3 + Math.floor(Math.random() * 3);
    const x = 1 + Math.floor(Math.random() * (W - w - 2)), y = 1 + Math.floor(Math.random() * (H - h - 2));
    if (rooms.some((r) => x < r.x + r.w + 1 && x + w + 1 > r.x && y < r.y + r.h + 1 && y + h + 1 > r.y)) continue;
    rooms.push({ x, y, w, h });
    for (let ry = y; ry < y + h; ry++) for (let rx = x; rx < x + w; rx++) walls[idx(rx, ry)] = false;
  }
  const centers = rooms.map((r) => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) }));
  for (let i = 1; i < centers.length; i++) {
    let { x, y } = centers[i - 1];
    const tx = centers[i].x, ty = centers[i].y;
    while (x !== tx) { walls[idx(x, y)] = false; x += Math.sign(tx - x); }
    while (y !== ty) { walls[idx(x, y)] = false; y += Math.sign(ty - y); }
    walls[idx(x, y)] = false;
  }
  const start = centers[0];
  const far = centers.reduce((a, b) => (Math.abs(b.x - start.x) + Math.abs(b.y - start.y) > Math.abs(a.x - start.x) + Math.abs(a.y - start.y) ? b : a), centers[0]);
  const free = (x: number, y: number, taken: Set<string>) => !walls[idx(x, y)] && !taken.has(`${x},${y}`) && !(x === start.x && y === start.y);
  const taken = new Set<string>([`${far.x},${far.y}`]);
  const place = () => {
    for (let t = 0; t < 300; t++) {
      const x = 1 + Math.floor(Math.random() * (W - 2)), y = 1 + Math.floor(Math.random() * (H - 2));
      if (free(x, y, taken) && Math.abs(x - start.x) + Math.abs(y - start.y) > 4) { taken.add(`${x},${y}`); return { x, y }; }
    }
    return { x: start.x + 1, y: start.y };
  };
  const kinds: Foe['kind'][] = depth >= 3 ? ['rat', 'skeleton', 'wraith', 'brute', 'skeleton', 'wraith'] : depth >= 2 ? ['rat', 'skeleton', 'skeleton', 'wraith'] : ['rat', 'rat', 'skeleton'];
  const foes = kinds.slice(0, 3 + depth).map((kind) => ({ ...place(), hp: FOE[kind].hp + depth, kind }));
  const items: Item[] = [
    { ...place(), kind: 'potion' }, { ...place(), kind: 'potion' },
    { ...place(), kind: 'gold' }, { ...place(), kind: 'gold' }, { ...place(), kind: 'gold' },
    ...(depth % 2 === 1 ? [{ ...place(), kind: 'sword' as const }] : []),
  ];
  const lvl: Level = { walls, seen: Array(W * H).fill(false), px: start.x, py: start.y, stairs: far, foes, items };
  reveal(lvl);
  return lvl;
}
function reveal(l: Level) {
  for (let y = l.py - 3; y <= l.py + 3; y++) for (let x = l.px - 3; x <= l.px + 3; x++) {
    if (x >= 0 && x < W && y >= 0 && y < H && Math.hypot(x - l.px, y - l.py) <= 3.4) l.seen[idx(x, y)] = true;
  }
}
// BFS next step toward player (monsters pathfind through corridors)
function stepToward(l: Level, f: Foe): { x: number; y: number } | null {
  const prev = new Map<string, string>();
  const q = [`${f.x},${f.y}`]; prev.set(q[0], '');
  while (q.length) {
    const cur = q.shift()!;
    const [x, y] = cur.split(',').map(Number);
    if (x === l.px && y === l.py) {
      let node = cur;
      while (prev.get(node) && prev.get(node) !== `${f.x},${f.y}`) node = prev.get(node)!;
      const [nx, ny] = node.split(',').map(Number);
      return { x: nx, y: ny };
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H || l.walls[idx(nx, ny)] || prev.has(key)) continue;
      prev.set(key, cur); q.push(key);
    }
  }
  return null;
}

export default function CryptDelver() {
  const [depth, setDepth] = useState(1);
  const [lvl, setLvl] = useState<Level>(() => generate(1));
  const [hp, setHp] = useState(30);
  const [maxHp, setMaxHp] = useState(30);
  const [gold, setGold] = useState(0);
  const [atk, setAtk] = useState(4);
  const [xp, setXp] = useState(0);
  const [level, setLevel] = useState(1);
  const [potions, setPotions] = useState(1);
  const [turns, setTurns] = useState(0);
  const [paused, setPaused] = useState(false);
  const [dead, setDead] = useState(false);
  const [log, setLog] = useState('Find the stairs 🪜. Bump monsters to attack. Death is permanent!');
  const { best, submit } = useHighScore('crypt-delver');
  const score = gold + (depth - 1) * 150 + xp;

  const restart = () => {
    setDepth(1); setLvl(generate(1)); setHp(30); setMaxHp(30); setGold(0); setAtk(4);
    setXp(0); setLevel(1); setPotions(1); setTurns(0); setDead(false); setPaused(false);
    setLog('Find the stairs 🪜. Bump monsters to attack. Death is permanent!');
  };

  const move = (dx: number, dy: number) => {
    if (paused || dead) return;
    const l: Level = { ...lvl, walls: lvl.walls, seen: [...lvl.seen], foes: lvl.foes.map((f) => ({ ...f })), items: [...lvl.items] };
    const nx = l.px + dx, ny = l.py + dy;
    let msg = '';
    let newHp = hp, newGold = gold, newAtk = atk, newXp = xp, newLevel = level, newMax = maxHp, newPotions = potions;
    const foe = l.foes.find((f) => f.x === nx && f.y === ny);
    if (foe) {
      const dmg = atk + Math.floor(Math.random() * 3);
      foe.hp -= dmg; sfx.hit();
      if (foe.hp <= 0) {
        l.foes = l.foes.filter((f) => f !== foe);
        newXp += FOE[foe.kind].xp; newGold += 5 + Math.floor(Math.random() * 15);
        msg = `You slay the ${foe.kind} (+${FOE[foe.kind].xp} XP)!`;
        if (newXp >= newLevel * 60) { newLevel++; newMax += 6; newHp = Math.min(newMax, newHp + 10); newAtk += 1; msg += ` ⭐ Level ${newLevel}! Attack and health up.`; sfx.score(); }
      } else msg = `You hit the ${foe.kind} for ${dmg} (HP ${foe.hp} left).`;
    } else if (nx < 0 || nx >= W || ny < 0 || ny >= H || l.walls[idx(nx, ny)]) {
      return; // bump into wall: no turn spent
    } else {
      l.px = nx; l.py = ny;
      const item = l.items.find((i) => i.x === nx && i.y === ny);
      if (item) {
        l.items = l.items.filter((i) => i !== item);
        if (item.kind === 'potion') { newPotions++; msg = 'Picked up a potion 🧪 (press Q to drink).'; }
        if (item.kind === 'gold') { const g = 20 + Math.floor(Math.random() * 40); newGold += g; msg = `Found ${g} gold!`; }
        if (item.kind === 'sword') { newAtk += 2; msg = '⚔️ Better sword! Attack +2.'; }
        sfx.eat();
      }
      if (nx === l.stairs.x && ny === l.stairs.y) {
        const nd = depth + 1;
        setDepth(nd); setLvl(generate(nd)); setHp(Math.min(newMax, newHp + 4)); setGold(newGold); setAtk(newAtk);
        setXp(newXp); setLevel(newLevel); setMaxHp(newMax); setPotions(newPotions); setTurns(turns + 1);
        setLog(`You descend to depth ${nd}… the monsters grow stronger. (+4 HP)`);
        sfx.score();
        return;
      }
    }
    // monsters act
    for (const f of l.foes) {
      const dist = Math.abs(f.x - l.px) + Math.abs(f.y - l.py);
      if (dist > 7) continue; // asleep / unaware
      if (dist === 1) {
        const dmg = Math.max(1, FOE[f.kind].dmg + Math.floor(Math.random() * 3) - 1);
        newHp -= dmg;
        msg += ` The ${f.kind} hits you for ${dmg}!`;
      } else if (f.kind !== 'rat' || turns % 2 === 0) {
        const step = stepToward(l, f);
        if (step && !l.foes.some((o) => o !== f && o.x === step.x && o.y === step.y) && !(step.x === l.px && step.y === l.py)) { f.x = step.x; f.y = step.y; }
      }
    }
    reveal(l);
    setLvl(l); setTurns(turns + 1);
    setGold(newGold); setAtk(newAtk); setXp(newXp); setLevel(newLevel); setMaxHp(newMax); setPotions(newPotions);
    if (newHp <= 0) {
      setHp(0); setDead(true); submit(score); sfx.over();
      setLog(`💀 You died on depth ${depth}. Final score ${score}.`);
    } else {
      setHp(newHp);
      setLog(msg || 'You creep through the crypt…');
    }
  };

  const drink = () => {
    if (paused || dead || potions <= 0 || hp >= maxHp) return;
    setPotions(potions - 1); setHp(Math.min(maxHp, hp + 14)); sfx.score();
    setLog('You drink a potion 🧪 (+14 HP).');
  };

  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowup' || k === 'w') { e.preventDefault(); move(0, -1); }
    else if (k === 'arrowdown' || k === 's') { e.preventDefault(); move(0, 1); }
    else if (k === 'arrowleft' || k === 'a') { e.preventDefault(); move(-1, 0); }
    else if (k === 'arrowright' || k === 'd') { e.preventDefault(); move(1, 0); }
    else if (k === 'q') drink();
    else if (k === '.') move(0, 0);
  }, [lvl, hp, gold, atk, xp, level, maxHp, potions, turns, paused, dead, depth]);

  const cellContent = (x: number, y: number) => {
    if (!lvl.seen[idx(x, y)]) return { ch: '', cls: 'bg-neutral-950' };
    const visible = Math.hypot(x - lvl.px, y - lvl.py) <= 3.4;
    if (lvl.walls[idx(x, y)]) return { ch: '', cls: visible ? 'bg-stone-600' : 'bg-stone-800' };
    const foe = visible ? lvl.foes.find((f) => f.x === x && f.y === y) : undefined;
    if (x === lvl.px && y === lvl.py) return { ch: '🧙', cls: 'bg-violet-500/40' };
    if (foe) return { ch: FOE[foe.kind].emoji, cls: 'bg-red-500/25' };
    const item = lvl.items.find((i) => i.x === x && i.y === y);
    if (item) return { ch: item.kind === 'potion' ? '🧪' : item.kind === 'gold' ? '🪙' : '⚔️', cls: visible ? 'bg-stone-700' : 'bg-stone-800' };
    if (x === lvl.stairs.x && y === lvl.stairs.y) return { ch: '🪜', cls: 'bg-emerald-500/30' };
    return { ch: '', cls: visible ? 'bg-stone-700' : 'bg-stone-800' };
  };
  const hpPct = useMemo(() => Math.max(0, (hp / maxHp) * 100), [hp, maxHp]);

  return (
    <div data-testid="crypt-board" data-depth={depth} data-hp={hp} data-gold={gold} data-turns={turns} data-dead={dead ? 1 : 0}>
      <Hud items={[['Score', score], ['Best', best], ['Depth', depth], ['Level', level], ['Gold', gold], ['Attack', atk]]}>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>
        <button type="button" className="btn-secondary !px-3 !py-1.5" onClick={restart}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="h-4 w-44 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800" role="progressbar" aria-label="Health" aria-valuenow={hp} aria-valuemax={maxHp}>
          <div className={`h-full transition-all ${hpPct > 40 ? 'bg-emerald-500' : 'bg-red-500'}`} style={{ width: `${hpPct}%` }} />
        </div>
        <span className="text-sm font-bold">HP {hp}/{maxHp}</span>
        <button type="button" className="btn-secondary !px-4 !py-1.5" onClick={drink} disabled={potions <= 0}>🧪 Drink potion ({potions})</button>
      </div>
      <p className="mb-3 rounded-xl bg-violet-50 px-4 py-2 text-sm font-semibold dark:bg-violet-900/30" role="status">{paused ? 'Paused.' : log}</p>
      <div className="mx-auto grid w-full max-w-[640px] gap-px overflow-hidden rounded-xl bg-neutral-950 p-1" style={{ gridTemplateColumns: `repeat(${W}, minmax(0,1fr))` }} role="grid" aria-label="Crypt map">
        {Array.from({ length: W * H }, (_, i) => {
          const x = i % W, y = Math.floor(i / W);
          const { ch, cls } = cellContent(x, y);
          return (
            <button key={i} type="button" aria-label={`Cell ${x},${y}`}
              onClick={() => { const dx = Math.sign(x - lvl.px), dy = Math.sign(y - lvl.py); if (Math.abs(x - lvl.px) + Math.abs(y - lvl.py) === 1) move(dx, dy); }}
              className={`grid aspect-square place-items-center text-[clamp(9px,2.6vw,18px)] leading-none ${cls}`}>{ch}</button>
          );
        })}
      </div>
      <div className="mx-auto mt-3 grid max-w-[220px] grid-cols-3 gap-1.5 sm:hidden">
        <span /><button type="button" className="btn-secondary !py-2.5" aria-label="Move up" onClick={() => move(0, -1)}>▲</button><span />
        <button type="button" className="btn-secondary !py-2.5" aria-label="Move left" onClick={() => move(-1, 0)}>◀</button>
        <button type="button" className="btn-secondary !py-2.5" aria-label="Wait" onClick={() => move(0, 0)}>·</button>
        <button type="button" className="btn-secondary !py-2.5" aria-label="Move right" onClick={() => move(1, 0)}>▶</button>
        <span /><button type="button" className="btn-secondary !py-2.5" aria-label="Move down" onClick={() => move(0, 1)}>▼</button><span />
      </div>
      {dead && <button type="button" className="btn-primary mt-4" onClick={restart}>Delve again</button>}
      <p className="mt-3 text-center text-sm opacity-70">Arrows / WASD / tap adjacent cell to move &amp; attack · Q drink potion · . wait</p>
    </div>
  );
}
