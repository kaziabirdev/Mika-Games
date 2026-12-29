import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Ring of Destruction: mech-armour wrestling! Wrestlers wear
// powered armour that cracks and breaks as health falls, raising
// damage taken. Strike Space, grapple-throw X, jump W. Drain
// their health, then PIN them — mash Space to kick out when pinned!
const W = 760, H = 440, FLOOR = 368, RING_L = 90, RING_R = W - 90;
const HEROES = [
  { name: 'Mike Haggar', face: '🦸', hp: 34, dmg: 3, speed: 235 },
  { name: 'Gunloc', face: '🤠', hp: 30, dmg: 3, speed: 260 },
  { name: 'Biff Slamkovich', face: '🐻', hp: 32, dmg: 4, speed: 225 },
  { name: 'Titan the Great', face: '👺', hp: 36, dmg: 4, speed: 210 },
];
const LADDER = [
  { name: 'El Stingray', face: '🦂', hp: 22, dmg: 2, speed: 205 },
  { name: 'The Great Oni', face: '👹', hp: 27, dmg: 3, speed: 215 },
  { name: 'Alexander the Grater', face: '🦬', hp: 32, dmg: 3, speed: 200 },
  { name: 'King Rasta Mon', face: '🦁', hp: 36, dmg: 4, speed: 220 },
  { name: 'Jumbo Flapjack', face: '🥞', hp: 42, dmg: 4, speed: 195 },
  { name: 'Scorpion', face: '🦂', hp: 50, dmg: 5, speed: 235 },
];
interface S {
  phase: 'ready' | 'fight' | 'pin' | 'paused' | 'over' | 'champion';
  hero: number; rung: number;
  x: number; y: number; vy: number; face: number; hp: number; maxHp: number;
  ex: number; ey: number; evy: number; ehp: number; emaxHp: number;
  score: number; throws: number; strikes: number; pins: number;
  atkCd: number; eatkCd: number; invuln: number; einvuln: number;
  pinWho: number; pinCount: number; pinTimer: number; mash: number; armorBreaks: number;
  keys: Set<string>; msg: string; swing: number; eswing: number; queued: string;
}
const fresh = (): S => ({
  phase: 'ready', hero: 0, rung: 0,
  x: 220, y: FLOOR, vy: 0, face: 1, hp: 34, maxHp: 34,
  ex: W - 220, ey: FLOOR, evy: 0, ehp: LADDER[0].hp, emaxHp: LADDER[0].hp,
  score: 0, throws: 0, strikes: 0, pins: 0,
  atkCd: 0, eatkCd: 0, invuln: 0, einvuln: 0,
  pinWho: -1, pinCount: 0, pinTimer: 0, mash: 0, armorBreaks: 0,
  keys: new Set(), swing: 0, eswing: 0, queued: '',
  msg: '🤖 Ring of Destruction! Choose your mech wrestler — armour cracks as health falls. Climb the ladder to Scorpion!',
});
function setupBout(cur: S) {
  const foe = LADDER[Math.min(cur.rung, LADDER.length - 1)];
  cur.x = 220; cur.y = FLOOR; cur.vy = 0; cur.face = 1;
  cur.ex = W - 220; cur.ey = FLOOR; cur.evy = 0;
  cur.hp = cur.maxHp; cur.ehp = foe.hp; cur.emaxHp = foe.hp;
  cur.pinWho = -1; cur.pinCount = 0; cur.armorBreaks = 0;
  cur.phase = 'fight';
  cur.msg = `🔔 Bout ${cur.rung + 1}: ${HEROES[cur.hero].name} vs ${foe.face} ${foe.name}! Space strike · X grapple · W jump!`;
}

export default function RingOfDestruction() {
  const ref = useRef<S>(fresh());
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('ring-of-destruction'); const s = ref.current;

  const start = (hero: number) => {
    const cur = fresh();
    cur.hero = hero; cur.maxHp = HEROES[hero].hp; cur.hp = cur.maxHp;
    ref.current = cur;
    setupBout(cur);
    sync();
  };

  useRaf(s.phase === 'fight' || s.phase === 'pin', (dt) => {
    const cur = ref.current;
    const hero = HEROES[cur.hero];
    const foe = LADDER[Math.min(cur.rung, LADDER.length - 1)];
    cur.atkCd -= dt; cur.eatkCd -= dt; cur.invuln -= dt; cur.einvuln -= dt;
    cur.swing = Math.max(0, cur.swing - dt); cur.eswing = Math.max(0, cur.eswing - dt);
    if (cur.phase === 'fight') {
      const breaks = cur.ehp <= cur.emaxHp * 0.33 ? 2 : cur.ehp <= cur.emaxHp * 0.66 ? 1 : 0;
      if (breaks > cur.armorBreaks) {
        cur.armorBreaks = breaks; cur.score += 300; sfx.hit();
        cur.msg = breaks === 2 ? '💥 Armour shattered! The mech is exposed (+300)!' : '⚡ Armour cracked! Sparks fly (+300)!';
      }
    }

    if (cur.phase === 'pin') {
      cur.pinTimer += dt;
      const need = cur.pinWho === 0 ? 2.6 : 2.6 - cur.mash * 0.35;
      const count = Math.min(3, Math.floor(cur.pinTimer / (need / 3)) + 1);
      if (count !== cur.pinCount) { cur.pinCount = count; sfx.hit(); cur.msg = `📌 ${count}!…`; }
      if (cur.pinTimer >= need) {
        if (cur.pinWho === 0) {
          cur.pins++; cur.score += 2000 + cur.rung * 500; sfx.win();
          if (cur.rung >= LADDER.length - 1) {
            cur.phase = 'champion'; submit(cur.score);
            cur.msg = `🏆🏆 CHAMPION! Scorpion pinned — ${hero.name} takes the Ring of Destruction crown! Score ${cur.score}.`;
          } else {
            cur.rung++;
            cur.msg = `🏆 PIN! ${foe.name} is down! Next rung…`;
            setupBout(cur);
            cur.msg = `🏆 PIN! Up the ladder — bout ${cur.rung + 1} vs ${LADDER[cur.rung].face} ${LADDER[cur.rung].name}!`;
          }
        } else {
          cur.phase = 'over'; submit(cur.score); sfx.over();
          cur.msg = `📌 3! Pinned by ${foe.name} on bout ${cur.rung + 1}. Score ${cur.score}.`;
        }
      }
      draw(); sync(); return;
    }

    // player movement
    const vx = ((cur.keys.has('arrowright') || cur.keys.has('d')) ? 1 : 0) - ((cur.keys.has('arrowleft') || cur.keys.has('a')) ? 1 : 0);
    if (vx) cur.face = vx;
    cur.x = Math.max(RING_L, Math.min(RING_R, cur.x + vx * hero.speed * dt));
    if (cur.vy !== 0 || cur.y < FLOOR) {
      cur.vy += 1700 * dt; cur.y += cur.vy * dt;
      if (cur.y >= FLOOR) { cur.y = FLOOR; cur.vy = 0; }
    }
    // enemy AI
    const dx = cur.x - cur.ex;
    if (Math.abs(dx) > 64) cur.ex += Math.sign(dx) * foe.speed * dt;
    cur.ex = Math.max(RING_L, Math.min(RING_R, cur.ex));
    if (cur.evy !== 0 || cur.ey < FLOOR) {
      cur.evy += 1700 * dt; cur.ey += cur.evy * dt;
      if (cur.ey >= FLOOR) { cur.ey = FLOOR; cur.evy = 0; }
    }
    const close = Math.abs(cur.ex - cur.x) < 78 && Math.abs(cur.ey - cur.y) < 70;
    // player attacks
    if ((cur.keys.has(' ') || cur.keys.has('z') || cur.queued === 'strike') && cur.atkCd <= 0) {
      cur.queued = '';
      cur.atkCd = 0.42; cur.swing = 0.2; sfx.click();
      if (close && cur.einvuln <= 0) {
        cur.ehp -= hero.dmg; cur.strikes++; cur.score += 100; cur.einvuln = 0.35;
        cur.ex = Math.max(RING_L, Math.min(RING_R, cur.ex + cur.face * 26));
        sfx.hit();
        cur.msg = `👊 ${hero.name} strikes! ${foe.name} HP ${Math.max(0, cur.ehp)}`;
      }
    }
    if ((cur.keys.has('x') || cur.queued === 'grapple') && cur.atkCd <= 0) {
      cur.queued = '';
      cur.atkCd = 0.8; cur.swing = 0.3;
      if (close && cur.einvuln <= 0) {
        cur.ehp -= hero.dmg + 3; cur.throws++; cur.score += 350; cur.einvuln = 0.6;
        cur.evy = -560; cur.ex = Math.max(RING_L, Math.min(RING_R, cur.ex + cur.face * 120));
        cur.msg = `🤼 SUPLEX! ${foe.name} flies! HP ${Math.max(0, cur.ehp)}`;
        sfx.score();
      } else cur.msg = '🤼 Grapple whiffs — get closer!';
    }
    // enemy attacks
    if (close && cur.eatkCd <= 0 && cur.invuln <= 0) {
      cur.eatkCd = 1.2 - Math.min(0.35, cur.rung * 0.06); cur.eswing = 0.2;
      if (Math.random() < 0.62) {
        const throwMove = Math.random() < 0.3;
        cur.hp -= foe.dmg + (throwMove ? 2 : 0);
        cur.invuln = 0.55;
        if (throwMove) { cur.vy = -520; cur.x = Math.max(RING_L, Math.min(RING_R, cur.x - Math.sign(dx || 1) * 110)); }
        cur.msg = throwMove ? `💥 ${foe.name} throws you! HP ${Math.max(0, cur.hp)}` : `👊 ${foe.name} strikes! HP ${Math.max(0, cur.hp)}`;
        sfx.hit();
      }
    }
    // pin checks
    if (cur.ehp <= 0 && cur.phase === 'fight') {
      cur.phase = 'pin'; cur.pinWho = 0; cur.pinTimer = 0; cur.pinCount = 0; cur.mash = 0;
      cur.msg = `📌 ${foe.name} is down — PIN! 1…`;
      sfx.score();
    } else if (cur.hp <= 0 && cur.phase === 'fight') {
      cur.phase = 'pin'; cur.pinWho = 1; cur.pinTimer = 0; cur.pinCount = 0; cur.mash = 0;
      cur.msg = '📌 You are down! MASH Space to kick out!';
      sfx.over();
    }
    submit(cur.score);
    draw(); sync();
  });

  const draw = () => {
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const foe = LADDER[Math.min(cur.rung, LADDER.length - 1)];
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#111827'); grad.addColorStop(0.6, '#1f2937'); grad.addColorStop(1, '#030712');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.font = '26px system-ui'; ctx.textAlign = 'center';
    for (let i = 0; i < 11; i++) ctx.fillText(i % 2 ? '🎉' : '👏', 44 + i * 68, 42);
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 15px system-ui';
    ctx.fillText('★ SATURDAY NIGHT SLAM MASTERS ★', W / 2, 70);
    // ring
    ctx.fillStyle = '#1d4ed8'; ctx.fillRect(RING_L - 34, FLOOR + 14, W - (RING_L - 34) * 2, 44);
    ctx.fillStyle = '#93c5fd'; ctx.fillRect(RING_L - 34, FLOOR + 14, W - (RING_L - 34) * 2, 7);
    for (const rx of [RING_L - 34, RING_R + 26]) {
      ctx.fillStyle = '#dc2626'; ctx.fillRect(rx, FLOOR - 150, 10, 168);
    }
    ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 4;
    for (const ry of [FLOOR - 140, FLOOR - 100, FLOOR - 60]) {
      ctx.beginPath(); ctx.moveTo(RING_L - 30, ry); ctx.lineTo(RING_R + 30, ry); ctx.stroke();
    }
    // health bars
    const bar = (x: number, frac: number, col: string, label: string) => {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, 86, 250, 18);
      ctx.fillStyle = col; ctx.fillRect(x + 2, 88, 246 * Math.max(0, frac), 14);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = x < W / 2 ? 'left' : 'right';
      ctx.fillText(label, x < W / 2 ? x : x + 250, 122);
      ctx.textAlign = 'center';
    };
    bar(40, cur.hp / cur.maxHp, '#22c55e', `${HEROES[cur.hero].face} ${HEROES[cur.hero].name}`);
    bar(W - 290, cur.ehp / cur.emaxHp, '#ef4444', `${foe.face} ${foe.name}`);
    // wrestlers
    const pinned = cur.phase === 'pin';
    ctx.font = '58px system-ui';
    if (!(cur.invuln > 0 && Math.floor(cur.invuln * 10) % 2)) {
      ctx.fillText(pinned && cur.pinWho === 1 ? '😵' : HEROES[cur.hero].face, cur.x, (pinned && cur.pinWho === 1 ? FLOOR + 8 : cur.y) - 8);
    }
    if (cur.swing > 0) { ctx.font = '34px system-ui'; ctx.fillText('💥', cur.x + cur.face * 52, cur.y - 48); }
    ctx.font = '58px system-ui';
    if (!(cur.einvuln > 0 && Math.floor(cur.einvuln * 10) % 2)) {
      ctx.fillText(pinned && cur.pinWho === 0 ? '😵' : foe.face, cur.ex, (pinned && cur.pinWho === 0 ? FLOOR + 8 : cur.ey) - 8);
    }
    if (cur.eswing > 0) { ctx.font = '34px system-ui'; ctx.fillText('💥', cur.ex - Math.sign(cur.ex - cur.x || 1) * 52, cur.ey - 48); }
    if (pinned) {
      ctx.fillStyle = '#facc15'; ctx.font = 'black 90px system-ui';
      ctx.font = '900 90px system-ui';
      ctx.fillText(String(Math.max(1, cur.pinCount)), W / 2, 230);
    }
  };
  useEffect(() => { draw(); }); // eslint-disable-line

  useKeys((e) => {
    const cur = ref.current; const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', ' '].includes(k)) e.preventDefault();
    if (k === ' ' && cur.phase === 'pin' && cur.pinWho === 1 && !e.repeat) cur.mash++;
    if ((k === ' ' || k === 'z') && cur.phase === 'fight' && !e.repeat) cur.queued = 'strike';
    if (k === 'x' && cur.phase === 'fight' && !e.repeat) cur.queued = 'grapple';
    if ((k === 'w' || k === 'arrowup') && cur.phase === 'fight' && cur.y >= FLOOR && !e.repeat) { cur.vy = -720; sfx.click(); }
    if (k === 'p') { cur.phase = cur.phase === 'paused' ? 'fight' : 'paused'; sync(); }
    cur.keys.add(k);
  }, []); // eslint-disable-line
  useEffect(() => {
    const up = (e: KeyboardEvent) => ref.current.keys.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const hold = (k: string, down: boolean) => {
    const cur = ref.current;
    if (down && k === ' ' && cur.phase === 'pin' && cur.pinWho === 1) cur.mash++;
    if (down && k === ' ' && cur.phase === 'fight') cur.queued = 'strike';
    if (down && k === 'x' && cur.phase === 'fight') cur.queued = 'grapple';
    if (down && k === 'w' && cur.phase === 'fight' && cur.y >= FLOOR) cur.vy = -720;
    if (down) cur.keys.add(k); else cur.keys.delete(k);
  };

  return (
    <div data-testid="ring-destruction-board" data-phase={s.phase} data-score={s.score} data-rung={s.rung}
      data-hp={s.hp} data-ehp={s.ehp} data-throws={s.throws} data-strikes={s.strikes} data-pins={s.pins} data-armor-breaks={s.armorBreaks}>
      <Hud items={[['Bout', `${Math.min(6, s.rung + 1)}/6`], ['Wrestler', HEROES[s.hero].name], ['Your HP', Math.max(0, s.hp)], ['Foe HP', Math.max(0, s.ehp)], ['Score', s.score], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'fight'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'fight') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={() => { ref.current = fresh(); sync(); }}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-neutral-100 px-4 py-2 text-sm font-medium dark:bg-neutral-800/60" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} aria-label="Wrestling ring" className="w-full rounded-2xl shadow-lg" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {s.phase === 'ready' && HEROES.map((h, i) => (
          <button key={h.name} type="button" className="btn-primary !px-4 !py-3" onClick={() => start(i)}>{h.face} {h.name}</button>
        ))}
        {(s.phase === 'over' || s.phase === 'champion') && (
          <button type="button" className="btn-primary !px-8 !py-3" onClick={() => { ref.current = fresh(); sync(); }}>Choose wrestler again ▶</button>
        )}
        {[['◀', 'arrowleft'], ['▶', 'arrowright'], ['W Jump', 'w'], ['👊 Strike', ' '], ['🤼 Grapple', 'x']].map(([label, k]) => (
          <button key={k} type="button" aria-label={label} className="btn-secondary !px-5 !py-3"
            onPointerDown={() => hold(k, true)} onPointerUp={() => hold(k, false)} onPointerLeave={() => hold(k, false)}>{label}</button>
        ))}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ move · W jump · Space strike · X grapple-throw up close · drain HP then PIN · mash Space to kick out · 6-bout ladder to Scorpion</p>
    </div>
  );
}
