import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Black Tiger: chain-axe barbarian platformer — leap the ruined castle,
// collect zenny, buy armour from the old sage, slay the stage dragon.
const W = 720, H = 460, GY = 392, WORLD = 2600;
interface Plat { x: number; y: number; w: number; }
interface Foe { x: number; y: number; hp: number; kind: 'skeleton' | 'goblin' | 'bat' | 'dragon'; dir: number; t: number; }
interface S { phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; vx: number; vy: number; dir: number;
  onGround: boolean; foes: Foe[]; coins: { x: number; y: number; taken: boolean }[]; score: number; zenny: number;
  hp: number; maxHp: number; armour: number; stage: number; kills: number; swing: number; inv: number; msg: string; }
const PLATS: Plat[] = [
  { x: 300, y: 300, w: 150 }, { x: 560, y: 238, w: 140 }, { x: 820, y: 306, w: 170 },
  { x: 1120, y: 242, w: 150 }, { x: 1400, y: 308, w: 180 }, { x: 1700, y: 240, w: 150 },
  { x: 1980, y: 304, w: 170 }, { x: 2260, y: 246, w: 150 },
];
function stageSetup(stage: number): Pick<S, 'foes' | 'coins'> {
  const foes: Foe[] = [];
  for (let i = 0; i < 7 + stage; i++) {
    const kind = i % 3 === 2 ? 'bat' : i % 2 ? 'goblin' : 'skeleton';
    foes.push({ x: 420 + i * 260, y: kind === 'bat' ? 210 : GY, hp: kind === 'skeleton' ? 2 : 1, kind, dir: -1, t: i });
  }
  foes.push({ x: WORLD - 220, y: GY, hp: 14 + stage * 6, kind: 'dragon', dir: -1, t: 0 });
  const coins = PLATS.map((p, i) => ({ x: p.x + p.w / 2, y: p.y - 26, taken: false, i })).map(({ x, y, taken }) => ({ x, y, taken }));
  for (let i = 0; i < 8; i++) coins.push({ x: 260 + i * 290, y: GY - 44, taken: false });
  return { foes, coins };
}
const fresh = (): S => ({ phase: 'ready', px: 70, py: GY, vx: 0, vy: 0, dir: 1, onGround: true,
  ...stageSetup(1), score: 0, zenny: 0, hp: 6, maxHp: 6, armour: 0, stage: 1, kills: 0, swing: 0, inv: 0,
  msg: '🐯 Black Tiger — chain-axe ready. Slay the dragon at the castle gate!' });
export default function BlackTiger() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sRef = useRef<S>(fresh());
  const keys = useRef<Set<string>>(new Set());
  const jumpQ = useRef(false);
  const swingQ = useRef(false);
  const [, setTick] = useState(0);
  const { best, submit } = useHighScore('black-tiger');
  const s = sRef.current;
  const sync = () => setTick((t) => t + 1);
  const start = () => { sRef.current = fresh(); sRef.current.phase = 'play'; sync(); };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (!e.repeat && (e.key === 'ArrowUp' || e.key === 'w')) jumpQ.current = true;
      if (!e.repeat && e.key === ' ') swingQ.current = true;
      keys.current.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []);
  const hurt = (cur: S, dmg: number) => {
    if (cur.inv > 0) return;
    const real = Math.max(1, dmg - cur.armour);
    cur.hp -= real; cur.inv = 1.1; sfx.hit();
    if (cur.hp <= 0) { cur.phase = 'over'; submit(cur.score); cur.msg = `💀 The Black Tiger falls in stage ${cur.stage} — score ${cur.score}.`; sfx.over(); }
    else cur.msg = `💥 Hit for ${real}! HP ${cur.hp}/${cur.maxHp}. The sage at mid-castle sells healing (X).`;
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = sRef.current; const k = keys.current;
    cur.inv = Math.max(0, cur.inv - dt);
    cur.swing = Math.max(0, cur.swing - dt);
    const sp = 265;
    cur.vx = 0;
    if (k.has('arrowleft') || k.has('a')) { cur.vx = -sp; cur.dir = -1; }
    if (k.has('arrowright') || k.has('d')) { cur.vx = sp; cur.dir = 1; }
    if (jumpQ.current && cur.onGround) { cur.vy = -560; cur.onGround = false; sfx.click(); }
    jumpQ.current = false;
    cur.vy += 1450 * dt;
    cur.px = Math.max(26, Math.min(WORLD - 26, cur.px + cur.vx * dt));
    const prevY = cur.py;
    cur.py += cur.vy * dt;
    cur.onGround = false;
    if (cur.py >= GY) { cur.py = GY; cur.vy = 0; cur.onGround = true; }
    for (const p of PLATS) {
      if (cur.vy >= 0 && prevY <= p.y + 2 && cur.py >= p.y && cur.px > p.x - 8 && cur.px < p.x + p.w + 8) {
        cur.py = p.y; cur.vy = 0; cur.onGround = true;
      }
    }
    if (swingQ.current && cur.swing <= 0) {
      cur.swing = 0.34;
      sfx.click();
      for (const f of cur.foes) {
        const dx = (f.x - cur.px) * cur.dir;
        const fy = f.kind === 'bat' ? f.y : f.y - 30;
        if (f.hp > 0 && dx > -14 && dx < 104 && Math.abs(fy - (cur.py - 30)) < 76) {
          f.hp -= 2;
          if (f.hp <= 0) {
            cur.kills++;
            const pts = f.kind === 'dragon' ? 3000 : f.kind === 'skeleton' ? 300 : 200;
            cur.score += pts;
            cur.zenny += f.kind === 'dragon' ? 200 : 30;
            cur.msg = f.kind === 'dragon' ? '🐲 Dragon slain! Reach the gate! ➡' : `⚔️ ${f.kind} slain +${pts}, +30 zenny.`;
            sfx.score();
          } else sfx.hit();
        }
      }
    }
    swingQ.current = false;
    for (const coin of cur.coins) {
      if (!coin.taken && Math.abs(coin.x - cur.px) < 34 && Math.abs(coin.y - (cur.py - 30)) < 52) {
        coin.taken = true; cur.zenny += 50; cur.score += 100; sfx.score();
      }
    }
    // sage shop at x=1300: X buys heal/armour when standing there
    if ((k.has('x')) && Math.abs(cur.px - 1300) < 60 && cur.py === GY) {
      k.delete('x');
      if (cur.hp < cur.maxHp && cur.zenny >= 100) { cur.zenny -= 100; cur.hp = cur.maxHp; cur.msg = '🧙 Sage: healed to full for 100 zenny!'; sfx.win(); }
      else if (cur.armour < 1 && cur.zenny >= 300) { cur.zenny -= 300; cur.armour = 1; cur.msg = '🧙 Sage: steel armour fitted! Damage reduced.'; sfx.win(); }
      else cur.msg = '🧙 Sage: heal 100 zenny · armour 300 zenny. Come back richer!';
    }
    for (const f of cur.foes) {
      if (f.hp <= 0) continue;
      f.t += dt;
      const dist = cur.px - f.x;
      if (f.kind === 'bat') {
        f.x += Math.sign(dist) * 105 * dt;
        f.y = 205 + Math.sin(f.t * 3.4) * 42;
        if (Math.abs(dist) < 36 && Math.abs(f.y - (cur.py - 30)) < 42) hurt(cur, 1);
      } else if (f.kind === 'dragon') {
        if (Math.abs(dist) < 520) {
          f.x += Math.sign(dist) * 62 * dt;
          f.dir = Math.sign(dist) || -1;
          if (Math.abs(dist) < 66 && cur.py > GY - 70) hurt(cur, 2);
        }
      } else if (Math.abs(dist) < 460) {
        f.x += Math.sign(dist) * (f.kind === 'goblin' ? 118 : 82) * dt;
        f.dir = Math.sign(dist) || -1;
        if (Math.abs(dist) < 38 && cur.py > GY - 64) hurt(cur, 1);
      }
    }
    cur.foes = cur.foes.filter((f) => f.hp > 0 || f.kind === 'dragon');
    const dragonDead = !cur.foes.some((f) => f.kind === 'dragon' && f.hp > 0);
    if (dragonDead && cur.px > WORLD - 90) {
      cur.stage++;
      cur.score += 1500;
      Object.assign(cur, stageSetup(cur.stage));
      cur.px = 70; cur.py = GY; cur.hp = Math.min(cur.maxHp, cur.hp + 2);
      cur.msg = `🏰 Stage ${cur.stage}! A stronger dragon guards the next gate.`;
      sfx.win();
    }
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const g = cv.getContext('2d'); if (!g) return;
    const cur = sRef.current;
    const cam = Math.max(0, Math.min(WORLD - W, cur.px - W / 2));
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#312e81'); grad.addColorStop(0.7, '#7c2d12'); grad.addColorStop(1, '#451a03');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.font = '64px serif';
    for (let i = 0; i < 5; i++) g.fillText('🏰', ((i * 640 - cam * 0.4) % (W + 200) + W + 200) % (W + 200) - 100, 150);
    g.fillStyle = '#44403c'; g.fillRect(0, GY + 6, W, H - GY);
    g.fillStyle = '#78716c'; g.fillRect(0, GY + 6, W, 6);
    for (const p of PLATS) {
      g.fillStyle = '#57534e'; g.beginPath(); g.roundRect(p.x - cam, p.y + 4, p.w, 16, 5); g.fill();
      g.fillStyle = '#a8a29e'; g.fillRect(p.x - cam, p.y + 4, p.w, 4);
    }
    // sage + gate
    g.font = '44px serif'; g.fillText('🧙', 1300 - cam - 22, GY);
    g.fillStyle = '#fde68a'; g.font = 'bold 13px sans-serif'; g.fillText('SAGE · X', 1300 - cam - 30, GY - 52);
    g.font = '74px serif'; g.fillText('🚪', WORLD - 96 - cam, GY);
    for (const coin of cur.coins) if (!coin.taken) { g.font = '24px serif'; g.fillText('🪙', coin.x - cam - 12, coin.y); }
    for (const f of cur.foes) {
      if (f.hp <= 0) continue;
      const emoji = f.kind === 'dragon' ? '🐲' : f.kind === 'bat' ? '🦇' : f.kind === 'goblin' ? '👺' : '💀';
      g.font = f.kind === 'dragon' ? '92px serif' : '42px serif';
      g.save(); g.translate(f.x - cam, f.kind === 'bat' ? f.y : f.y); if (f.dir < 0) g.scale(-1, 1);
      g.fillText(emoji, f.kind === 'dragon' ? -46 : -21, 0); g.restore();
      if (f.kind === 'dragon') {
        g.fillStyle = '#00000088'; g.fillRect(f.x - cam - 70, GY - 128, 140, 9);
        g.fillStyle = '#ef4444'; g.fillRect(f.x - cam - 70, GY - 128, 140 * Math.max(0, f.hp / (14 + cur.stage * 6)), 9);
      }
    }
    const blink = cur.inv > 0 && Math.floor(cur.inv * 12) % 2 === 0;
    if (!blink) {
      if (cur.swing > 0) {
        g.strokeStyle = '#fde68a'; g.lineWidth = 4;
        g.beginPath(); g.arc(cur.px - cam, cur.py - 34, 74, cur.dir > 0 ? -1.1 : Math.PI - 0.6, cur.dir > 0 ? 0.6 : Math.PI + 1.1); g.stroke();
        g.font = '30px serif'; g.fillText('🪓', cur.px - cam + cur.dir * 66 - 15, cur.py - 52);
      }
      g.font = '46px serif';
      g.save(); g.translate(cur.px - cam, cur.py); if (cur.dir < 0) g.scale(-1, 1);
      g.fillText(cur.armour ? '🦸' : '🧔', -23, 0); g.restore();
    }
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif';
    g.fillText(`Stage ${cur.stage} · HP ${'❤️'.repeat(Math.max(0, cur.hp))} · 🪙 ${cur.zenny}`, 14, 26);
    g.fillStyle = '#ffffff55'; g.fillRect(14, 38, 220, 7);
    g.fillStyle = '#f59e0b'; g.fillRect(14, 38, 220 * cur.px / WORLD, 7);
  };
  useEffect(draw);
  const hold = (key: string, down: boolean) => { if (down) keys.current.add(key); else keys.current.delete(key); };
  return (
    <div data-testid="black-tiger-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-stage={s.stage} data-hp={s.hp} data-zenny={s.zenny} data-progress={Math.round(s.px / WORLD * 100)}>
      <Hud items={[['Score', s.score], ['❤️ HP', `${s.hp}/${s.maxHp}`], ['Stage', s.stage], ['🪙 Zenny', s.zenny], ['⚔️ Kills', s.kills], ['Best', best]]}>
        {s.phase === 'ready' || s.phase === 'over'
          ? <button type="button" className="btn-primary" onClick={start}><Play size={15} /> Start</button>
          : <button type="button" className="btn-secondary" onClick={() => { s.phase = s.phase === 'paused' ? 'play' : 'paused'; sync(); }}>{s.phase === 'paused' ? <Play size={15} /> : <Pause size={15} />} {s.phase === 'paused' ? 'Resume' : 'Pause'}</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <canvas ref={canvasRef} width={W} height={H} className="mx-auto w-full max-w-[720px] rounded-2xl shadow" />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowleft', true)} onPointerUp={() => hold('arrowleft', false)} onPointerLeave={() => hold('arrowleft', false)}>⬅</button>
        <button type="button" className="btn-secondary" onPointerDown={() => hold('arrowright', true)} onPointerUp={() => hold('arrowright', false)} onPointerLeave={() => hold('arrowright', false)}>➡</button>
        <button type="button" className="btn-secondary" onPointerDown={() => { jumpQ.current = true; }}>⬆ Jump</button>
        <button type="button" className="btn-primary" onPointerDown={() => { swingQ.current = true; }}>🪓 Chain axe</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-60">◀ ▶ run · ▲ jump platforms · Space chain-axe · collect 🪙 zenny · X at the sage buys healing/armour · slay the 🐲!</p>
    </div>
  );
}
