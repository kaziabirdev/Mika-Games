import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useRaf } from '../lib/game';

// Ghouls 'n Ghosts: Sir Arthur in shining armour — one hit strips it,
// the next is death! Throw lances (Space), double-jump the graveyard,
// open chests for armour/weapons, and face the demon Astaroth.
const W = 720, H = 440, WORLD = 3000, GROUND = 392;
interface Enemy { x: number; y: number; vx: number; hp: number; kind: 'zombie' | 'skeleton' | 'bat' | 'ogre' | 'boss'; t: number; rise: number }
interface Shot { x: number; y: number; vx: number; friendly: boolean }
interface Chest { x: number; kind: 'armor' | 'dagger' | 'torch' | 'life'; taken: boolean }
interface S {
  phase: 'ready' | 'play' | 'paused' | 'over'; px: number; py: number; pvy: number; face: number;
  jumps: number; cam: number; enemies: Enemy[]; shots: Shot[]; chests: Chest[];
  score: number; armor: boolean; lives: number; stage: number; kills: number; weapon: string;
  throwCd: number; invuln: number; bossDead: boolean; msg: string; keys: Set<string>; touch: number; firing: boolean;
}
function setup(stage: number): Pick<S, 'enemies' | 'chests'> {
  const enemies: Enemy[] = [];
  const kinds: Enemy['kind'][] = ['zombie', 'skeleton', 'bat', 'zombie', 'ogre', 'skeleton'];
  for (let i = 0; i < 10 + stage; i++) {
    const kind = kinds[i % kinds.length];
    enemies.push({ x: 460 + i * 225, y: kind === 'bat' ? 200 : GROUND - 26, vx: (i % 2 ? -1 : 1) * (kind === 'bat' ? 95 : 42) * (1 + stage * 0.08),
      hp: kind === 'ogre' ? 6 : kind === 'skeleton' ? 3 : 2, kind, t: i, rise: kind === 'zombie' ? 0 : 1 });
  }
  enemies.push({ x: WORLD - 260, y: GROUND - 60, vx: -30, hp: 22 + stage * 6, kind: 'boss', t: 0, rise: 1 });
  const chests: Chest[] = [
    { x: 760, kind: 'armor', taken: false }, { x: 1450, kind: 'dagger', taken: false },
    { x: 2050, kind: 'torch', taken: false }, { x: 2550, kind: 'life', taken: false },
  ];
  return { enemies, chests };
}
const fresh = (): S => ({ phase: 'ready', px: 90, py: GROUND - 26, pvy: 0, face: 1, jumps: 0, cam: 0,
  shots: [], score: 0, armor: true, lives: 3, stage: 1, kills: 0, weapon: 'Lance',
  throwCd: 0, invuln: 0, bossDead: false, keys: new Set(), touch: 0, firing: false,
  msg: '🛡️ Ghouls ’n Ghosts! Space throws, W jumps (twice!). One hit strips your armour — the next kills!', ...setup(1) });

export default function GhoulsNGhosts() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ref = useRef<S>(fresh());
  const [, setTick] = useState(0); const sync = () => setTick((t) => t + 1);
  const { best, submit } = useHighScore('ghouls-n-ghosts'); const s = ref.current;
  const start = () => { const cur = fresh(); cur.phase = 'play'; ref.current = cur; sync(); };
  const jump = () => {
    const cur = ref.current;
    if (cur.phase === 'ready' || cur.phase === 'over') { start(); return; }
    if (cur.phase !== 'play' || cur.jumps >= 2) return;
    cur.pvy = -560; cur.jumps++; sfx.click();
  };
  const hurt = (cur: S, why: string) => {
    if (cur.invuln > 0 || cur.phase !== 'play') return;
    cur.invuln = 1.6; sfx.hit();
    if (cur.armor) { cur.armor = false; cur.msg = '💥 Armour shattered! One more hit is death — find a chest!'; return; }
    cur.lives--;
    if (cur.lives <= 0) {
      cur.phase = 'over'; submit(cur.score); sfx.over();
      cur.msg = `💀 Sir Arthur falls in stage ${cur.stage}. Score ${cur.score}, ${cur.kills} ghouls banished.`;
    } else {
      cur.armor = true; cur.px = Math.max(90, cur.px - 260); cur.invuln = 2.5;
      cur.msg = `${why} ❤️ ${cur.lives} lives left — rise, Arthur!`;
    }
  };
  useRaf(s.phase === 'play', (dt) => {
    const cur = ref.current;
    cur.invuln = Math.max(0, cur.invuln - dt); cur.throwCd -= dt;
    const k = cur.keys;
    const move = ((k.has('arrowright') || k.has('d')) ? 1 : 0) - ((k.has('arrowleft') || k.has('a')) ? 1 : 0) + cur.touch;
    cur.px += move * 252 * dt;
    if (move) cur.face = Math.sign(move);
    cur.px = Math.max(36, Math.min(WORLD - 36, cur.px));
    cur.pvy += 1500 * dt; cur.py += cur.pvy * dt;
    if (cur.py >= GROUND - 26) { cur.py = GROUND - 26; cur.pvy = 0; cur.jumps = 0; }
    if (cur.firing && cur.throwCd <= 0) {
      cur.throwCd = cur.weapon === 'Dagger' ? 0.16 : 0.3;
      cur.shots.push({ x: cur.px + cur.face * 24, y: cur.py - 6, vx: cur.face * (cur.weapon === 'Torch' ? 380 : 560), friendly: true });
      sfx.click();
    }
    for (const e of cur.enemies) {
      e.t += dt;
      if (e.rise < 1) { e.rise = Math.min(1, e.rise + dt * 0.8); continue; }
      const dx = cur.px - e.x;
      if (Math.abs(dx) < 560) e.x += Math.sign(dx) * Math.abs(e.vx) * dt * (e.kind === 'boss' ? 0.7 : 1);
      if (e.kind === 'bat') e.y = 200 + Math.sin(e.t * 3.2) * 55;
      if (e.kind === 'boss' && Math.abs(dx) < 620 && Math.random() < dt * 0.9)
        cur.shots.push({ x: e.x - 30, y: e.y - 20, vx: -300, friendly: false });
      if (Math.abs(e.x - cur.px) < 36 && Math.abs(e.y - cur.py) < 44) hurt(cur, '🧟 Grabbed by a ghoul!');
    }
    for (const sh of [...cur.shots]) {
      sh.x += sh.vx * dt;
      if (sh.friendly) {
        const hitE = cur.enemies.find((e) => e.rise >= 1 && Math.abs(e.x - sh.x) < 34 && Math.abs(e.y - sh.y) < 48);
        if (hitE) {
          cur.shots = cur.shots.filter((x) => x !== sh);
          hitE.hp -= cur.weapon === 'Torch' ? 2 : 1;
          if (hitE.hp <= 0) {
            cur.enemies = cur.enemies.filter((x) => x !== hitE); cur.kills++;
            if (hitE.kind === 'boss') { cur.bossDead = true; cur.score += 3000; cur.msg = '👹 ASTAROTH BANISHED! Reach the castle gate →'; sfx.win(); }
            else { cur.score += hitE.kind === 'ogre' ? 400 : 200; cur.msg = `⚔️ ${hitE.kind} banished! Kills ${cur.kills}.`; sfx.score(); }
          }
        }
      } else if (Math.abs(sh.x - cur.px) < 28 && Math.abs(sh.y - cur.py) < 42) {
        cur.shots = cur.shots.filter((x) => x !== sh); hurt(cur, '🔥 Demon fire!');
      }
      if (sh.x < cur.cam - 80 || sh.x > cur.cam + W + 80) cur.shots = cur.shots.filter((x) => x !== sh);
    }
    for (const c of cur.chests) {
      if (!c.taken && Math.abs(c.x - cur.px) < 40 && cur.py > GROUND - 90) {
        c.taken = true; sfx.win();
        if (c.kind === 'armor') { cur.armor = true; cur.score += 500; cur.msg = '🛡️ Armour restored from the chest! +500'; }
        else if (c.kind === 'dagger') { cur.weapon = 'Dagger'; cur.msg = '🗡️ Dagger! Throws twice as fast!'; }
        else if (c.kind === 'torch') { cur.weapon = 'Torch'; cur.msg = '🔥 Torch! Double damage!'; }
        else { cur.lives++; cur.msg = '❤️ Extra life from the chest!'; }
      }
    }
    if (cur.bossDead && cur.px > WORLD - 90) {
      cur.stage++; cur.px = 90; cur.bossDead = false; cur.armor = true;
      Object.assign(cur, setup(cur.stage)); cur.shots = [];
      cur.msg = `🏰 Stage ${cur.stage}! The graveyard grows darker…`;
      sfx.win();
    }
    cur.cam = Math.max(0, Math.min(WORLD - W, cur.px - 240));
    draw(); sync();
  });
  const draw = () => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cur = ref.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1e1b4b'); sky.addColorStop(0.75, '#312e81'); sky.addColorStop(0.76, '#14532d'); sky.addColorStop(1, '#052e16');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.font = '44px serif'; ctx.fillText('🌕', W - 90, 62);
    ctx.font = '30px serif';
    for (let i = 0; i < 9; i++) ctx.fillText(i % 2 ? '🪦' : '🌲', ((i * 210 - cur.cam * 0.6) % (W + 80) + W + 80) % (W + 80) - 40, GROUND + 6);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`🏰 ${Math.max(0, Math.floor((WORLD - cur.px) / 10))}m`, 14, 26);
    for (const c of cur.chests) {
      const x = c.x - cur.cam; if (x < -50 || x > W + 50) continue;
      ctx.font = '38px serif'; ctx.fillText(c.taken ? '📭' : '🧰', x - 19, GROUND + 4);
    }
    // castle gate
    const gx = WORLD - 70 - cur.cam;
    if (gx > -90 && gx < W + 90) { ctx.font = '76px serif'; ctx.fillText('🏰', gx - 38, GROUND + 6); }
    const emoji: Record<Enemy['kind'], string> = { zombie: '🧟', skeleton: '💀', bat: '🦇', ogre: '👹', boss: '👺' };
    for (const e of cur.enemies) {
      const x = e.x - cur.cam; if (x < -70 || x > W + 70) continue;
      ctx.save(); ctx.globalAlpha = e.rise;
      ctx.font = e.kind === 'boss' ? '84px serif' : '44px serif'; ctx.textAlign = 'center';
      ctx.fillText(emoji[e.kind], x, e.y + 16 + (1 - e.rise) * 30);
      ctx.restore(); ctx.textAlign = 'left';
      if (e.kind === 'boss') { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x - 45, e.y - 62, 90, 9); ctx.fillStyle = '#ef4444'; ctx.fillRect(x - 44, e.y - 61, 88 * Math.max(0, e.hp / (22 + cur.stage * 6)), 7); }
    }
    for (const sh of cur.shots) {
      ctx.font = '24px serif';
      ctx.fillText(sh.friendly ? (cur.weapon === 'Torch' ? '🔥' : '🗡️') : '🔥', sh.x - cur.cam - 12, sh.y + 8);
    }
    if (cur.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      ctx.save(); ctx.translate(cur.px - cur.cam, cur.py); if (cur.face < 0) ctx.scale(-1, 1);
      ctx.font = '48px serif'; ctx.textAlign = 'center';
      ctx.fillText(cur.armor ? '🛡️' : '🩲', 0, 4);
      ctx.font = '30px serif'; ctx.fillText('🧔', 0, -22);
      ctx.restore(); ctx.textAlign = 'left';
    }
    if (cur.phase === 'ready') { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🛡️ GHOULS ’N GHOSTS', W / 2, H / 2 - 8); ctx.font = '16px sans-serif'; ctx.fillText('Armour on, lance ready — rescue the princess!', W / 2, H / 2 + 24); ctx.textAlign = 'left'; }
  };
  useEffect(() => { draw(); }); // eslint-disable-line
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.repeat) return;
      ref.current.keys.add(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = true;
      if (e.key.toLowerCase() === 'w' || e.key.toLowerCase() === 'z' || e.key === 'ArrowUp') jump();
    };
    const up = (e: KeyboardEvent) => {
      ref.current.keys.delete(e.key.toLowerCase());
      if (e.key === ' ' || e.key.toLowerCase() === 'x') ref.current.firing = false;
    };
    window.addEventListener('keydown', dn); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up); };
  }, []); // eslint-disable-line
  return (
    <div data-testid="ghouls-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills}
      data-progress={Math.floor((s.px / WORLD) * 100)} data-armor={s.armor ? 1 : 0} data-lives={s.lives} data-stage={s.stage}>
      <Hud items={[['Score', s.score], ['Stage', s.stage], ['Armour', s.armor ? '🛡️' : '🩲'], ['Lives', s.lives], ['Weapon', s.weapon], ['Best', best]]}>
        {s.phase === 'paused'
          ? <button type="button" className="btn-primary" onClick={() => { ref.current.phase = 'play'; sync(); }}><Play size={15} /> Resume</button>
          : <button type="button" className="btn-secondary" onClick={() => { if (ref.current.phase === 'play') ref.current.phase = 'paused'; sync(); }}><Pause size={15} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase === 'paused' ? 'Paused.' : s.msg}</p>
      <div className="overflow-hidden rounded-2xl shadow-lg"><canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Ghouls and Ghosts graveyard" /></div>
      <div className="mt-3 flex flex-wrap gap-2">
        {s.phase !== 'play' && s.phase !== 'paused'
          ? <button type="button" className="btn-primary flex-1 !py-3" onClick={start}>🛡️ Start quest</button>
          : <>
              <button type="button" className="btn-secondary min-w-0 flex-1 !py-3" aria-label="Move left"
                onPointerDown={(e) => { e.preventDefault(); ref.current.touch = -1; }} onPointerUp={() => { ref.current.touch = 0; }} onPointerLeave={() => { ref.current.touch = 0; }}>◀</button>
              <button type="button" className="btn-secondary min-w-0 flex-1 !py-3" aria-label="Move right"
                onPointerDown={(e) => { e.preventDefault(); ref.current.touch = 1; }} onPointerUp={() => { ref.current.touch = 0; }} onPointerLeave={() => { ref.current.touch = 0; }}>▶</button>
              <button type="button" className="btn-secondary min-w-0 flex-1 !py-3" aria-label="Jump" onClick={jump}>⬆ Jump</button>
              <button type="button" className="btn-primary min-w-0 flex-1 !py-3" aria-label="Throw weapon"
                onPointerDown={(e) => { e.preventDefault(); ref.current.firing = true; }} onPointerUp={() => { ref.current.firing = false; }} onPointerLeave={() => { ref.current.firing = false; }}>🗡️ Throw</button>
            </>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">◀ ▶ move · W double-jump · hold Space throw · chests: armour / dagger / torch / life · defeat Astaroth, reach the castle</p>
    </div>
  );
}
