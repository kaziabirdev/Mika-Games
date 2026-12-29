import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Shadow Ninja — a ninja platformer: run, double-jump and wall-slide through
// three moonlit stages, slash patrols with your katana, throw shuriken at
// archers and bats, collect scrolls and reach the torii gate.
const W = 720, H = 440, TILE = 36;
interface Rect { x: number; y: number; w: number; h: number }
interface Enemy { x: number; y: number; vx: number; hp: number; kind: 'walker' | 'archer' | 'bat'; baseY: number; t: number; shootCd: number }
interface Shot { x: number; y: number; vx: number; vy: number; friendly: boolean }
interface Stage { width: number; solids: Rect[]; spikes: Rect[]; enemies: Enemy[]; scrolls: { x: number; y: number; taken: boolean }[]; goalX: number; name: string }

function buildStage(n: number): Stage {
  const solids: Rect[] = []; const spikes: Rect[] = []; const enemies: Enemy[] = []; const scrolls: Stage['scrolls'] = [];
  const ground = (x: number, w: number, y = 11) => solids.push({ x: x * TILE, y: y * TILE, w: w * TILE, h: TILE * 2 });
  const plat = (x: number, y: number, w: number) => solids.push({ x: x * TILE, y: y * TILE, w: w * TILE, h: 14 });
  const spike = (x: number, w: number) => spikes.push({ x: x * TILE, y: 11 * TILE - 16, w: w * TILE, h: 16 });
  const walker = (x: number, y = 10) => enemies.push({ x: x * TILE, y: y * TILE, vx: 55 + n * 12, hp: 2, kind: 'walker', baseY: y * TILE, t: Math.random() * 6, shootCd: 0 });
  const archer = (x: number, y: number) => enemies.push({ x: x * TILE, y: y * TILE, vx: 0, hp: 1, kind: 'archer', baseY: y * TILE, t: 0, shootCd: 1 + Math.random() });
  const bat = (x: number, y: number) => enemies.push({ x: x * TILE, y: y * TILE, vx: 70, hp: 1, kind: 'bat', baseY: y * TILE, t: Math.random() * 6, shootCd: 0 });
  const scroll = (x: number, y: number) => scrolls.push({ x: x * TILE + 18, y: y * TILE + 18, taken: false });

  if (n === 1) {
    ground(0, 14); ground(16, 12); ground(30, 14); ground(46, 16);
    plat(13, 8, 3); plat(24, 7, 4); plat(40, 8, 3); plat(52, 7, 4);
    spike(20, 3); spike(35, 3);
    walker(9); walker(22); walker(38); walker(55);
    archer(26, 6); bat(45, 5);
    scroll(14, 7); scroll(25, 6); scroll(41, 7); scroll(53, 6); scroll(58, 9);
    return { width: 62 * TILE, solids, spikes, enemies, scrolls, goalX: 59 * TILE, name: 'Bamboo Village' };
  }
  if (n === 2) {
    ground(0, 10); ground(13, 9); ground(25, 10); ground(38, 9); ground(50, 14);
    plat(9, 8, 3); plat(17, 6, 3); plat(21, 8, 3); plat(31, 7, 4); plat(44, 6, 3); plat(47, 8, 3); plat(56, 7, 4);
    spike(15, 3); spike(28, 4); spike(41, 3); spike(54, 3);
    walker(6); walker(18); walker(29); walker(43); walker(58);
    archer(18, 5); archer(45, 5); bat(24, 4); bat(37, 5); bat(52, 4);
    scroll(10, 7); scroll(18, 5); scroll(32, 6); scroll(45, 5); scroll(57, 6); scroll(61, 9);
    return { width: 64 * TILE, solids, spikes, enemies, scrolls, goalX: 61.5 * TILE, name: 'Rooftop Run' };
  }
  ground(0, 9); ground(12, 8); ground(23, 8); ground(34, 8); ground(45, 8); ground(56, 12);
  plat(8, 8, 3); plat(15, 6, 3); plat(19, 8, 3); plat(27, 6, 3); plat(31, 8, 3); plat(38, 6, 3); plat(42, 8, 3); plat(49, 6, 3); plat(53, 8, 3);
  spike(13, 4); spike(24, 4); spike(35, 4); spike(46, 4); spike(59, 3);
  walker(5); walker(16); walker(27); walker(38); walker(49); walker(62);
  archer(16, 5); archer(28, 5); archer(39, 5); archer(50, 5);
  bat(11, 4); bat(22, 4); bat(33, 4); bat(44, 4); bat(55, 4);
  scroll(9, 7); scroll(16, 5); scroll(28, 5); scroll(39, 5); scroll(50, 5); scroll(54, 7); scroll(64, 9);
  return { width: 68 * TILE, solids, spikes, enemies, scrolls, goalX: 65 * TILE, name: 'Shogun Castle' };
}

export default function ShadowNinja() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    stage: buildStage(1), stageNo: 1,
    p: { x: 60, y: 300, vx: 0, vy: 0, dir: 1, onGround: false, jumps: 0, slashT: 0, invulnUntil: 0 },
    shots: [] as Shot[], keys: new Set<string>(), shuriken: 12, shake: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [score, setScore] = useState(0);
  const [hearts, setHearts] = useState(5);
  const [stageNo, setStageNo] = useState(1);
  const [shuriken, setShuriken] = useState(12);
  const { best, submit } = useHighScore('shadow-ninja');
  const scoreRef = useRef(0);
  const addScore = useCallback((pts: number) => { scoreRef.current += pts; setScore(scoreRef.current); submit(scoreRef.current); }, [submit]);

  const loadStage = useCallback((n: number) => {
    const s = st.current;
    s.stage = buildStage(n); s.stageNo = n; s.shots = [];
    s.p = { x: 60, y: 300, vx: 0, vy: 0, dir: 1, onGround: false, jumps: 0, slashT: 0, invulnUntil: 0 };
    setStageNo(n);
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current; const p = s.p;
    const cam = Math.max(0, Math.min(s.stage.width - W, p.x - W * 0.38));
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0f172a'); grad.addColorStop(0.6, '#1e1b4b'); grad.addColorStop(1, '#312e81');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    // moon + stars + parallax mountains
    ctx.fillStyle = '#fef9c3'; ctx.beginPath(); ctx.arc(W - 110, 66, 30, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 60; i++) ctx.fillRect(((i * 211 - cam * 0.2) % W + W) % W, (i * 47) % 220, 2, 2);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 24) ctx.lineTo(x, 300 - 70 * Math.abs(Math.sin((x + cam * 0.4) * 0.008)));
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.save();
    if (s.shake > 0) ctx.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
    ctx.translate(-cam, 0);
    for (const r of s.stage.solids) {
      ctx.fillStyle = '#334155'; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(r.x, r.y, r.w, 7);
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      for (let x = r.x + 8; x < r.x + r.w - 8; x += 36) ctx.fillRect(x, r.y + 14, 20, 4);
    }
    ctx.fillStyle = '#cbd5e1';
    for (const sp of s.stage.spikes) {
      for (let x = sp.x; x < sp.x + sp.w; x += 12) {
        ctx.beginPath(); ctx.moveTo(x, sp.y + 16); ctx.lineTo(x + 6, sp.y); ctx.lineTo(x + 12, sp.y + 16); ctx.closePath(); ctx.fill();
      }
    }
    // torii goal
    const gx = s.stage.goalX;
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(gx - 34, 11 * TILE - 96, 10, 96); ctx.fillRect(gx + 24, 11 * TILE - 96, 10, 96);
    ctx.fillRect(gx - 48, 11 * TILE - 108, 96, 12); ctx.fillRect(gx - 38, 11 * TILE - 78, 76, 8);
    ctx.font = '22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🏮', gx, 11 * TILE - 118);
    ctx.font = '20px sans-serif';
    for (const sc of s.stage.scrolls) if (!sc.taken) ctx.fillText('📜', sc.x, sc.y + Math.sin(performance.now() / 300 + sc.x) * 4);
    for (const e of s.stage.enemies) {
      ctx.font = '30px sans-serif';
      ctx.fillText(e.kind === 'walker' ? '🥷' : e.kind === 'archer' ? '🏹' : '🦇', e.x + 15, e.y + 28);
      if (e.hp > 1) { ctx.fillStyle = '#ef4444'; ctx.fillRect(e.x, e.y - 8, 30, 4); ctx.fillStyle = '#4ade80'; ctx.fillRect(e.x, e.y - 8, 15 * e.hp, 4); }
    }
    for (const sh of s.shots) {
      ctx.font = '16px sans-serif';
      ctx.fillText(sh.friendly ? '✦' : '➶', sh.x, sh.y);
    }
    // ninja
    const blink = performance.now() < p.invulnUntil && Math.floor(performance.now() / 110) % 2 === 0;
    if (!blink) {
      ctx.save();
      ctx.translate(p.x + 14, p.y + 18);
      ctx.scale(p.dir, 1);
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.roundRect(-11, -16, 22, 30, 8); ctx.fill();
      ctx.fillStyle = '#fbbf24'; ctx.fillRect(-11, -13, 22, 5); // headband
      ctx.fillStyle = '#fde68a'; ctx.fillRect(0, -8, 10, 5); // eyes slit
      ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 3;
      ctx.beginPath();
      if (p.slashT > 0) { ctx.arc(10, 0, 30, -1.2, 0.9); }
      else { ctx.moveTo(8, 6); ctx.lineTo(24, -6); }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`Stage ${s.stageNo}: ${s.stage.name}`, 12, 22);
  }, []);

  const restart = useCallback(() => {
    scoreRef.current = 0; setScore(0); setHearts(5); setStatus('ready');
    st.current.shuriken = 12; setShuriken(12);
    loadStage(1); draw();
  }, [draw, loadStage]);

  useEffect(() => { draw(); }, [draw]);

  const hurt = useCallback((knockDir: number) => {
    const s = st.current; const p = s.p;
    if (performance.now() < p.invulnUntil) return;
    p.invulnUntil = performance.now() + 1400;
    p.vx = knockDir * 260; p.vy = -320;
    s.shake = 7;
    sfx.hit();
    setHearts((h) => {
      if (h <= 1) { setStatus('over'); sfx.over(); return 0; }
      return h - 1;
    });
  }, []);

  useEffect(() => {
    if (status !== 'playing') return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - last) / 1000); last = t;
      const s = st.current; const p = s.p;
      s.shake = Math.max(0, s.shake - dt * 22);
      const SPEED = 265;
      if (s.keys.has('left')) { p.vx = -SPEED; p.dir = -1; }
      else if (s.keys.has('right')) { p.vx = SPEED; p.dir = 1; }
      else p.vx *= Math.pow(0.0001, dt);
      p.vy = Math.min(820, p.vy + 1750 * dt);
      p.slashT = Math.max(0, p.slashT - dt);
      // move X then Y with AABB collision (28x36 player)
      p.x += p.vx * dt;
      for (const r of s.stage.solids) {
        if (p.x < r.x + r.w && p.x + 28 > r.x && p.y < r.y + r.h && p.y + 36 > r.y) {
          if (p.vx > 0) p.x = r.x - 28; else if (p.vx < 0) p.x = r.x + r.w;
        }
      }
      p.x = Math.max(0, Math.min(s.stage.width - 28, p.x));
      p.y += p.vy * dt;
      const wasGround = p.onGround;
      p.onGround = false;
      for (const r of s.stage.solids) {
        if (p.x < r.x + r.w && p.x + 28 > r.x && p.y < r.y + r.h && p.y + 36 > r.y) {
          if (p.vy >= 0 && p.y + 36 - r.y < 26) { p.y = r.y - 36; p.vy = 0; p.onGround = true; p.jumps = 0; }
          else if (p.vy < 0) { p.y = r.y + r.h; p.vy = 0; }
        }
      }
      if (p.onGround && !wasGround) sfx.click();
      if (p.y > H + 80) { // fell in a pit
        hurt(0);
        p.x = Math.max(40, p.x - 130); p.y = 240; p.vy = 0;
      }
      for (const sp of s.stage.spikes) {
        if (p.x + 22 > sp.x && p.x + 6 < sp.x + sp.w && p.y + 36 > sp.y + 6 && p.y < sp.y + sp.h) hurt(p.x < sp.x + sp.w / 2 ? -1 : 1);
      }
      for (const sc of s.stage.scrolls) {
        if (!sc.taken && Math.abs(sc.x - (p.x + 14)) < 30 && Math.abs(sc.y - (p.y + 18)) < 34) {
          sc.taken = true; addScore(150); sfx.score();
          s.shuriken = Math.min(24, s.shuriken + 2); setShuriken(s.shuriken);
        }
      }
      // enemies
      for (const e of s.stage.enemies) {
        e.t += dt;
        if (e.kind === 'walker') {
          e.x += e.vx * dt;
          // turn at edges/walls: probe ahead-below
          const aheadX = e.vx > 0 ? e.x + 34 : e.x - 4;
          const floorAhead = s.stage.solids.some((r) => aheadX >= r.x && aheadX <= r.x + r.w && Math.abs(r.y - (e.y + 36)) < 40);
          if (!floorAhead) e.vx = -e.vx;
          if (Math.abs(e.x - p.x) < 150 && Math.abs(e.y - p.y) < 50) e.vx = Math.sign(p.x - e.x || 1) * Math.abs(e.vx) * 1.35;
        } else if (e.kind === 'bat') {
          e.x += e.vx * dt;
          e.y = e.baseY + Math.sin(e.t * 3.2) * 26;
          if (Math.abs(e.x - p.x) > 260) e.vx = Math.sign(p.x - e.x) * Math.abs(e.vx);
        } else {
          e.shootCd -= dt;
          if (e.shootCd <= 0 && Math.abs(e.x - p.x) < 430 && Math.abs(e.y - p.y) < 150) {
            e.shootCd = 1.9;
            const dx = p.x - e.x, dy = p.y - e.y;
            const d = Math.hypot(dx, dy) || 1;
            s.shots.push({ x: e.x + 15, y: e.y + 14, vx: (dx / d) * 330, vy: (dy / d) * 330, friendly: false });
          }
        }
        if (Math.abs(e.x - p.x) < 30 && Math.abs(e.y - p.y) < 34) hurt(p.x < e.x ? -1 : 1);
      }
      // slash kills
      if (p.slashT > 0) {
        const sx = p.x + 14 + p.dir * 34;
        s.stage.enemies = s.stage.enemies.filter((e) => {
          if (Math.abs(e.x + 15 - sx) < 42 && Math.abs(e.y - p.y) < 48) {
            e.hp -= 1;
            if (e.hp <= 0) { addScore(e.kind === 'walker' ? 200 : 150); sfx.eat(); return false; }
            e.x += p.dir * 26; sfx.hit();
          }
          return true;
        });
      }
      for (const sh of s.shots) { sh.x += sh.vx * dt; sh.y += sh.vy * dt; }
      s.shots = s.shots.filter((sh) => {
        if (sh.x < 0 || sh.x > s.stage.width || sh.y > H + 40) return false;
        if (sh.friendly) {
          const idx = s.stage.enemies.findIndex((e) => Math.abs(e.x + 15 - sh.x) < 24 && Math.abs(e.y + 16 - sh.y) < 26);
          if (idx >= 0) {
            const e = s.stage.enemies[idx];
            e.hp -= 1;
            if (e.hp <= 0) { s.stage.enemies.splice(idx, 1); addScore(150); sfx.eat(); }
            return false;
          }
        } else if (Math.abs(p.x + 14 - sh.x) < 18 && Math.abs(p.y + 18 - sh.y) < 24) {
          hurt(sh.vx > 0 ? 1 : -1);
          return false;
        }
        return true;
      });
      if (p.x > s.stage.goalX - 10) {
        addScore(500 + heartsRef.current * 100);
        sfx.win();
        if (s.stageNo >= 3) setStatus('won');
        else { loadStage(s.stageNo + 1); setHearts((h) => Math.min(5, h + 1)); }
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, addScore, hurt, loadStage]);

  const heartsRef = useRef(hearts); heartsRef.current = hearts;

  const jump = useCallback(() => {
    const p = st.current.p;
    if (status !== 'playing') return;
    if (p.onGround || p.jumps < 1) {
      p.vy = p.onGround ? -720 : -640;
      if (!p.onGround) p.jumps += 1;
      p.onGround = false;
      sfx.click();
    }
  }, [status]);
  const slash = useCallback(() => {
    if (status !== 'playing') return;
    st.current.p.slashT = 0.22;
    sfx.hit();
  }, [status]);
  const throwShuriken = useCallback(() => {
    const s = st.current;
    if (status !== 'playing' || s.shuriken <= 0) return;
    s.shuriken -= 1; setShuriken(s.shuriken);
    s.shots.push({ x: s.p.x + 14 + s.p.dir * 20, y: s.p.y + 14, vx: s.p.dir * 640, vy: 0, friendly: true });
    sfx.click();
  }, [status]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') { st.current.keys.add('left'); e.preventDefault(); }
      if (e.key === 'ArrowRight' || k === 'd') { st.current.keys.add('right'); e.preventDefault(); }
      if (e.key === 'ArrowUp' || k === 'w' || e.key === ' ') { if (!e.repeat) jump(); e.preventDefault(); }
      if (k === 'j' || k === 'z') slash();
      if (k === 'k' || k === 'x') throwShuriken();
      if (k === 'p') setStatus((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s));
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') st.current.keys.delete('left');
      if (e.key === 'ArrowRight' || k === 'd') st.current.keys.delete('right');
    };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [jump, slash, throwShuriken]);

  const start = () => { if (status === 'over' || status === 'won') restart(); setStatus('playing'); sfx.click(); };
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); st.current.keys.add(k); },
    onPointerUp: () => st.current.keys.delete(k),
    onPointerLeave: () => st.current.keys.delete(k),
    onPointerCancel: () => st.current.keys.delete(k),
  });

  return (
    <div>
      <Hud items={[['Score', score], ['Best', Math.max(best, score)], ['Hearts', `${hearts} ${'❤️'.repeat(Math.max(0, hearts))}`], ['Stage', `${stageNo}/3`], ['✦', shuriken]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' || status === 'won' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={restart}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} className="game-canvas w-full rounded-2xl shadow-inner" role="img" aria-label="Shadow Ninja game board"
          data-testid="shadow-ninja-board" data-score={score} data-stage={stageNo} data-hearts={hearts} />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45 text-center text-white">
            <div className="px-4">
              <p className="text-2xl font-black">{status === 'won' ? `🏆 Castle cleared — ${score} points!` : status === 'over' ? `Fallen — ${score} points` : status === 'paused' ? 'Paused' : 'Shadow Ninja'}</p>
              <p className="mt-1 text-sm opacity-85">🥷 Slash patrols, dodge arrows, grab 📜 scrolls, reach the ⛩️ gate. Three stages!</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' || status === 'won' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-2">
          <button type="button" aria-label="Run left" className="btn-secondary !px-4 !py-3 text-lg" {...hold('left')}>◀</button>
          <button type="button" aria-label="Run right" className="btn-secondary !px-4 !py-3 text-lg" {...hold('right')}>▶</button>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="Throw shuriken" className="btn-secondary !px-4 !py-3 text-lg" onClick={throwShuriken}>✦</button>
          <button type="button" aria-label="Slash katana" className="btn-secondary !px-4 !py-3 text-lg" onClick={slash}>⚔️</button>
          <button type="button" aria-label="Jump" className="btn-primary !px-5 !py-3 text-lg" onClick={jump}>▲</button>
        </div>
      </div>
      <p className="mt-3 text-center text-sm opacity-70">◀ ▶ run, ▲/Space jump (press again mid-air to double-jump), J slash, K throw shuriken. Patrols take 2 slashes; archers and bats take 1. Scrolls give points and +2 shuriken.</p>
    </div>
  );
}
