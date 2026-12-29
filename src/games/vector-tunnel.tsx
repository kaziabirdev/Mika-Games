import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Vector Tunnel (Tempest-style): ride the rim of a neon tunnel, blast
// flippers climbing up the lanes before they reach the rim and hunt you.
// Clear the wave quota to dive to the next tunnel shape. Superzapper (B)
// clears the screen once per level.
const W = 720, H = 520, CX = W / 2, CY = H / 2 + 8;
interface Enemy { lane: number; depth: number; kind: 'flipper' | 'spiker' | 'tanker'; hp: number; flipT: number }
interface Bullet { lane: number; depth: number }
interface Spike { lane: number; depth: number }
const SHAPES = [
  { name: 'Circle', lanes: 16, radius: () => 1 },
  { name: 'Square', lanes: 16, radius: (a: number) => 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * 0.82 },
  { name: 'Star', lanes: 15, radius: (a: number) => 0.78 + 0.3 * Math.abs(Math.sin(a * 2.5)) },
  { name: 'Clover', lanes: 16, radius: (a: number) => 0.8 + 0.26 * Math.cos(a * 4) },
  { name: 'Diamond', lanes: 14, radius: (a: number) => 0.72 + 0.34 * Math.abs(Math.sin(a)) },
];
const COLORS = ['#22d3ee', '#facc15', '#f472b6', '#4ade80', '#a78bfa', '#fb923c'];

export default function VectorTunnel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    lane: 0, enemies: [] as Enemy[], bullets: [] as Bullet[], spikes: [] as Spike[],
    score: 0, lives: 3, level: 1, spawned: 0, quota: 14, spawnT: 0, fireT: 0,
    zapper: true, invuln: 0, keys: new Set<string>(), pointerLane: -1, firing: false, flash: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, left: 14 });
  const [msg, setMsg] = useState('◀ ▶ ride the rim · Space fire · B superzapper. Do not let flippers reach the rim!');
  const { best, submit } = useHighScore('vector-tunnel');
  const statusRef = useRef(status); statusRef.current = status;

  const shape = () => SHAPES[(st.current.level - 1) % SHAPES.length];
  const point = useCallback((laneFloat: number, depth: number) => {
    const s = shape(); const a = (laneFloat / s.lanes) * Math.PI * 2 - Math.PI / 2;
    const r = (46 + depth * 196) * s.radius(a);
    return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r * 0.92, a };
  }, []);

  const startLevel = useCallback((level: number) => {
    const s = st.current;
    s.level = level; s.enemies = []; s.bullets = []; s.spikes = [];
    s.spawned = 0; s.quota = 12 + level * 3; s.spawnT = 0.4; s.zapper = true; s.invuln = 1.2;
    setMsg(`Level ${level} — ${SHAPES[(level - 1) % SHAPES.length].name} tunnel. Destroy ${s.quota} climbers!`);
  }, []);
  const reset = useCallback(() => {
    st.current = { lane: 0, enemies: [], bullets: [], spikes: [], score: 0, lives: 3, level: 1, spawned: 0, quota: 14, spawnT: 0, fireT: 0, zapper: true, invuln: 0, keys: new Set(), pointerLane: -1, firing: false, flash: 0 };
    startLevel(1); setHud({ score: 0, lives: 3, level: 1, left: st.current.quota });
  }, [startLevel]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current; const sh = shape();
    ctx.fillStyle = s.flash > 0 ? '#164e63' : '#030712'; ctx.fillRect(0, 0, W, H);
    const col = COLORS[(s.level - 1) % COLORS.length];
    // tunnel rings + lanes
    for (const depth of [0, 0.25, 0.5, 0.75, 1]) {
      ctx.strokeStyle = depth === 1 ? col : 'rgba(56,189,248,.35)'; ctx.lineWidth = depth === 1 ? 3 : 1.5;
      ctx.beginPath();
      for (let l = 0; l <= sh.lanes; l++) { const p = point(l, depth); if (l === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(56,189,248,.5)'; ctx.lineWidth = 1.5;
    for (let l = 0; l < sh.lanes; l++) {
      const a = point(l, 0), b = point(l, 1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // spikes
    ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 3;
    for (const sp of s.spikes) {
      const a = point(sp.lane + 0.5, 0), b = point(sp.lane + 0.5, sp.depth);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // enemies
    for (const e of s.enemies) {
      const p = point(e.lane + 0.5, e.depth);
      const size = 7 + e.depth * 17;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a + Math.PI / 2);
      if (e.kind === 'flipper') {
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-size, size * 0.6); ctx.lineTo(0, -size); ctx.lineTo(size, size * 0.6); ctx.lineTo(0, size * 0.15); ctx.closePath(); ctx.stroke();
      } else if (e.kind === 'spiker') {
        ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, size * 0.75, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-size, 0); ctx.lineTo(size, 0); ctx.moveTo(0, -size); ctx.lineTo(0, size); ctx.stroke();
      } else {
        ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 3.5;
        ctx.strokeRect(-size * 0.8, -size * 0.8, size * 1.6, size * 1.6);
        ctx.beginPath(); ctx.arc(0, 0, size * 0.35, 0, 7); ctx.stroke();
      }
      ctx.restore();
    }
    // bullets
    ctx.fillStyle = '#fef08a';
    for (const b of s.bullets) { const p = point(b.lane + 0.5, b.depth); ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, 7); ctx.fill(); }
    // player claw on rim
    if (s.invuln <= 0 || Math.floor(performance.now() / 120) % 2 === 0) {
      const p = point(s.lane + 0.5, 1);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a + Math.PI / 2);
      ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-20, 14); ctx.lineTo(-7, -14); ctx.lineTo(0, 2); ctx.lineTo(7, -14); ctx.lineTo(20, 14); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(`⚡ Superzapper: ${s.zapper ? 'READY (B)' : 'used'}`, 14, 26);
    if (statusRef.current === 'ready') {
      ctx.fillStyle = 'rgba(3,7,18,.72)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '900 40px system-ui';
      ctx.fillText('🌀 VECTOR TUNNEL', CX, CY - 16);
      ctx.font = '600 18px system-ui'; ctx.fillText('Press Play — guard the rim!', CX, CY + 22);
    }
    if (statusRef.current === 'over') {
      ctx.fillStyle = 'rgba(3,7,18,.75)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '900 40px system-ui';
      ctx.fillText('GAME OVER', CX, CY - 10);
      ctx.font = '700 20px system-ui'; ctx.fillText(`Score ${s.score} · Level ${s.level}`, CX, CY + 30);
    }
  }, [point]);

  const step = useCallback((dt: number) => {
    const s = st.current; const sh = shape();
    s.flash = Math.max(0, s.flash - dt); s.invuln = Math.max(0, s.invuln - dt);
    // movement: keys repeat-step, pointer sets lane
    s.fireT -= dt;
    if (s.keys.has('ArrowLeft') || s.keys.has('a')) { s.lane = (s.lane - 1 + sh.lanes) % sh.lanes; s.keys.delete('ArrowLeft'); s.keys.delete('a'); beep(300, 0.03); }
    if (s.keys.has('ArrowRight') || s.keys.has('d')) { s.lane = (s.lane + 1) % sh.lanes; s.keys.delete('ArrowRight'); s.keys.delete('d'); beep(340, 0.03); }
    if (s.pointerLane >= 0) s.lane = s.pointerLane;
    if ((s.firing || s.keys.has(' ')) && s.fireT <= 0) {
      s.bullets.push({ lane: s.lane, depth: 0.97 }); s.fireT = 0.16; beep(920, 0.05, 'square', 0.025);
    }
    // spawn
    s.spawnT -= dt;
    if (s.spawned < s.quota && s.spawnT <= 0) {
      const roll = Math.random();
      const kind: Enemy['kind'] = s.level >= 3 && roll < 0.16 ? 'tanker' : s.level >= 2 && roll < 0.38 ? 'spiker' : 'flipper';
      s.enemies.push({ lane: Math.floor(Math.random() * sh.lanes), depth: 0.02, kind, hp: kind === 'tanker' ? 3 : 1, flipT: 0.6 + Math.random() });
      s.spawned++; s.spawnT = Math.max(0.35, 1.05 - s.level * 0.07);
    }
    // bullets
    for (const b of s.bullets) b.depth -= dt * 1.5;
    s.bullets = s.bullets.filter((b) => b.depth > -0.05);
    // enemies climb
    const speed = 0.085 + s.level * 0.011;
    for (const e of s.enemies) {
      e.depth += dt * speed * (e.kind === 'tanker' ? 0.72 : 1);
      e.flipT -= dt;
      if (e.kind === 'flipper' && e.flipT <= 0 && e.depth > 0.25 && e.depth < 0.92) {
        e.lane = (e.lane + (Math.random() < 0.5 ? -1 : 1) + sh.lanes) % sh.lanes;
        e.flipT = 0.9 + Math.random() * 1.1;
      }
      if (e.kind === 'spiker' && Math.random() < dt * 0.7) {
        const ex = s.spikes.find((sp) => sp.lane === e.lane);
        if (ex) ex.depth = Math.max(ex.depth, e.depth); else s.spikes.push({ lane: e.lane, depth: e.depth });
      }
    }
    // bullet hits (enemy + spike tips)
    for (const b of [...s.bullets]) {
      const hit = s.enemies.find((e) => e.lane === b.lane && Math.abs(e.depth - b.depth) < 0.055);
      if (hit) {
        s.bullets.splice(s.bullets.indexOf(b), 1);
        hit.hp--;
        if (hit.hp <= 0) {
          s.enemies.splice(s.enemies.indexOf(hit), 1);
          s.score += hit.kind === 'tanker' ? 300 : hit.kind === 'spiker' ? 200 : 150;
          sfx.score();
          if (hit.kind === 'tanker') {
            s.enemies.push({ lane: hit.lane, depth: Math.max(0.05, hit.depth - 0.08), kind: 'flipper', hp: 1, flipT: 0.5 });
            s.enemies.push({ lane: (hit.lane + 1) % sh.lanes, depth: Math.max(0.05, hit.depth - 0.08), kind: 'flipper', hp: 1, flipT: 0.8 });
          }
        } else beep(500, 0.05, 'square', 0.03);
        continue;
      }
      const spike = s.spikes.find((sp) => sp.lane === b.lane && b.depth <= sp.depth + 0.03);
      if (spike) { spike.depth -= 0.16; s.bullets.splice(s.bullets.indexOf(b), 1); s.score += 10; if (spike.depth <= 0.03) s.spikes.splice(s.spikes.indexOf(spike), 1); }
    }
    // rim danger: enemy at rim in your lane (or adjacent flipper grabs)
    const killer = s.enemies.find((e) => e.depth >= 0.985 && e.lane === s.lane);
    const rimWalker = s.enemies.filter((e) => e.depth >= 0.985);
    for (const e of rimWalker) { // they walk the rim toward you
      if (e.lane !== s.lane) {
        const diff = ((s.lane - e.lane + sh.lanes * 1.5) % sh.lanes) - sh.lanes / 2;
        e.flipT -= dt;
        if (e.flipT <= 0) { e.lane = (e.lane + Math.sign(diff) + sh.lanes) % sh.lanes; e.flipT = 0.55; }
        e.depth = 0.99;
      }
    }
    if (killer && s.invuln <= 0) {
      s.lives--; sfx.hit(); s.flash = 0.25;
      s.enemies = s.enemies.filter((e) => e.depth < 0.9);
      s.invuln = 2;
      if (s.lives <= 0) { setStatus('over'); submit(s.score); sfx.over(); setMsg(`Game over — score ${s.score}.`); }
      else setMsg(`💥 Caught on the rim! ${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left.`);
    }
    // level clear
    if (s.spawned >= s.quota && s.enemies.length === 0 && statusRef.current === 'playing') {
      s.score += 500 + s.level * 100; sfx.win();
      startLevel(s.level + 1);
    }
    setHud({ score: s.score, lives: Math.max(0, s.lives), level: s.level, left: Math.max(0, s.quota - s.spawned) + s.enemies.length });
    draw();
  }, [draw, startLevel, submit]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status]);

  const zap = useCallback(() => {
    const s = st.current;
    if (statusRef.current !== 'playing' || !s.zapper) return;
    s.zapper = false; s.flash = 0.3;
    s.score += s.enemies.length * 100;
    s.enemies = []; sfx.win();
    setMsg('⚡ Superzapper fired — tunnel cleared!');
  }, []);

  useKeys((e) => {
    if (['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    st.current.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (e.key.toLowerCase() === 'b') zap();
    if (e.key.toLowerCase() === 'p') setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' ? 'playing' : v));
  }, [zap]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => st.current.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  const pointer = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W - CX;
    const y = ((e.clientY - rect.top) / rect.height) * H - CY;
    const sh = shape();
    let a = Math.atan2(y / 0.92, x) + Math.PI / 2;
    if (a < 0) a += Math.PI * 2;
    st.current.pointerLane = Math.floor((a / (Math.PI * 2)) * sh.lanes) % sh.lanes;
  };

  return (
    <div data-testid="vector-tunnel-board" data-score={hud.score} data-level={hud.level} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Level', hud.level], ['Lives', '❤️'.repeat(hud.lives) || '0'], ['Climbers left', hud.left], ['Best', best]]}>
        {status !== 'playing'
          ? <button type="button" className="btn-primary" onClick={() => { if (status === 'over') reset(); setStatus('playing'); }}><Play size={16} /> Play</button>
          : <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>}
        <button type="button" className="btn-secondary" onClick={zap}>⚡ Zapper (B)</button>
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <canvas ref={canvasRef} width={W} height={H} className="w-full touch-none rounded-2xl bg-neutral-950"
        aria-label="Vector Tunnel game canvas"
        onPointerDown={(e) => { pointer(e); st.current.firing = true; }}
        onPointerMove={(e) => { if (e.buttons) pointer(e); }}
        onPointerUp={() => { st.current.firing = false; st.current.pointerLane = -1; }}
        onPointerLeave={() => { st.current.firing = false; st.current.pointerLane = -1; }} />
      <p className="mt-2 text-center text-sm font-medium" role="status">{status === 'paused' ? '⏸ Paused — press Play to resume.' : msg}</p>
      <div className="mt-2 flex justify-center gap-2 sm:hidden">
        <button type="button" className="btn-secondary px-6 py-3" aria-label="Move left" onClick={() => { const sh = shape(); st.current.lane = (st.current.lane - 1 + sh.lanes) % sh.lanes; }}>◀</button>
        <button type="button" className="btn-primary px-6 py-3" aria-label="Fire"
          onPointerDown={() => { st.current.firing = true; }} onPointerUp={() => { st.current.firing = false; }}>🔥 Fire</button>
        <button type="button" className="btn-secondary px-6 py-3" aria-label="Move right" onClick={() => { const sh = shape(); st.current.lane = (st.current.lane + 1) % sh.lanes; }}>▶</button>
      </div>
    </div>
  );
}
