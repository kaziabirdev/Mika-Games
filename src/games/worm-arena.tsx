import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Worm Arena: steer your worm, eat pellets to grow, outlast 7 AI worms.
// Crashing your head into another worm ends your run; trapped AI worms burst
// into pellets you can feast on. Boost with Shift / hold (costs length).
const W = 720, H = 520;
const AI_COLORS = ['#38bdf8', '#f472b6', '#facc15', '#a78bfa', '#fb923c', '#2dd4bf', '#f87171'];
interface Worm { pts: { x: number; y: number }[]; angle: number; color: string; ai: boolean; target: number; name: string }
interface Pellet { x: number; y: number; r: number; color: string; big?: boolean }
const NAMES = ['Blu', 'Pinky', 'Sunny', 'Violet', 'Ember', 'Mint', 'Ruby'];

function makeWorm(x: number, y: number, angle: number, color: string, ai: boolean, name: string, len = 26): Worm {
  const pts = Array.from({ length: len }, (_, i) => ({ x: x - Math.cos(angle) * i * 5, y: y - Math.sin(angle) * i * 5 }));
  return { pts, angle, color, ai, target: angle, name };
}
const radius = (w: Worm) => Math.min(17, 7 + w.pts.length * 0.045);

export default function WormArena() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({ worms: [] as Worm[], pellets: [] as Pellet[], t: 0, mouse: null as { x: number; y: number } | null, boost: false, kills: 0 });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [length, setLength] = useState(26);
  const [kills, setKills] = useState(0);
  const { best, submit } = useHighScore('worm-arena');
  const statusRef = useRef(status); statusRef.current = status;

  const spawnPellets = useCallback((n: number) => {
    for (let i = 0; i < n; i++) {
      st.current.pellets.push({
        x: 16 + Math.random() * (W - 32), y: 16 + Math.random() * (H - 32),
        r: 3 + Math.random() * 2.5, color: AI_COLORS[Math.floor(Math.random() * AI_COLORS.length)],
      });
    }
  }, []);

  const reset = useCallback(() => {
    st.current = { worms: [], pellets: [], t: 0, mouse: null, boost: false, kills: 0 };
    st.current.worms.push(makeWorm(W / 2, H / 2, -Math.PI / 2, '#22c55e', false, 'You', 26));
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * Math.PI * 2;
      st.current.worms.push(makeWorm(80 + Math.random() * (W - 160), 80 + Math.random() * (H - 160), a, AI_COLORS[i], true, NAMES[i], 20 + Math.floor(Math.random() * 46)));
    }
    spawnPellets(150);
    setLength(26); setKills(0);
  }, [spawnPellets]);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(56,189,248,.13)'; ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, W - 4, H - 4);
    for (const p of s.pellets) {
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color; ctx.shadowBlur = p.big ? 12 : 6;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    }
    ctx.shadowBlur = 0;
    const sorted = [...s.worms].sort((a, b) => Number(a.ai) - Number(b.ai));
    for (const w of sorted) {
      const r = radius(w);
      for (let i = w.pts.length - 1; i >= 0; i -= 2) {
        const p = w.pts[i];
        ctx.fillStyle = w.color;
        ctx.globalAlpha = 0.55 + 0.45 * (1 - i / w.pts.length);
        ctx.beginPath(); ctx.arc(p.x, p.y, r * (1 - (i / w.pts.length) * 0.35), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      const head = w.pts[0];
      ctx.fillStyle = w.color;
      ctx.beginPath(); ctx.arc(head.x, head.y, r, 0, 7); ctx.fill();
      const ex = Math.cos(w.angle), ey = Math.sin(w.angle), px = -ey, py = ex;
      for (const side of [-1, 1]) {
        const exx = head.x + ex * r * 0.45 + px * side * r * 0.5;
        const eyy = head.y + ey * r * 0.45 + py * side * r * 0.5;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(exx, eyy, r * 0.34, 0, 7); ctx.fill();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(exx + ex * 2, eyy + ey * 2, r * 0.17, 0, 7); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(`${w.name} · ${w.pts.length}`, head.x, head.y - r - 6);
    }
  }, []);

  useEffect(() => { reset(); draw(); }, [reset, draw]);

  useRaf(status === 'playing', (dt) => {
    const s = st.current;
    s.t += dt;
    const player = s.worms[0];
    // --- steering
    if (s.mouse && player) {
      const head = player.pts[0];
      player.target = Math.atan2(s.mouse.y - head.y, s.mouse.x - head.x);
    }
    for (const w of s.worms) {
      const head = w.pts[0];
      if (w.ai) {
        // Seek nearest pellet, avoid walls and other worms' bodies.
        let danger = 0;
        const lookX = head.x + Math.cos(w.angle) * 76, lookY = head.y + Math.sin(w.angle) * 76;
        if (lookX < 56 || lookX > W - 56 || lookY < 56 || lookY > H - 56) danger = 1;
        for (const o of s.worms) {
          if (o === w) continue;
          for (let i = 4; i < o.pts.length; i += 4) {
            const dx = o.pts[i].x - lookX, dy = o.pts[i].y - lookY;
            if (dx * dx + dy * dy < 2025) { danger = 1; break; }
          }
          if (danger) break;
        }
        if (danger) w.target = Math.atan2(H / 2 - head.y, W / 2 - head.x) + (Math.random() - 0.5) * 0.9;
        else if (Math.random() < dt * 2.2) {
          let bd = 1e9, bp: Pellet | null = null;
          for (const p of s.pellets) { const d = (p.x - head.x) ** 2 + (p.y - head.y) ** 2; if (d < bd) { bd = d; bp = p; } }
          if (bp) w.target = Math.atan2(bp.y - head.y, bp.x - head.x);
        }
      }
      let diff = w.target - w.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = (w.ai ? 2.5 : 3.4) * dt;
      w.angle += Math.max(-turn, Math.min(turn, diff));
      const boosting = !w.ai && s.boost && w.pts.length > 16;
      const speed = (boosting ? 235 : 138) * (w.ai ? 0.92 : 1);
      const nx = head.x + Math.cos(w.angle) * speed * dt;
      const ny = head.y + Math.sin(w.angle) * speed * dt;
      w.pts.unshift({ x: nx, y: ny });
      // Keep segment spacing ~5px by trimming path length to pts count.
      let acc = 0;
      const keep: { x: number; y: number }[] = [w.pts[0]];
      for (let i = 1; i < w.pts.length && keep.length < 400; i++) {
        const dx = w.pts[i].x - keep[keep.length - 1].x, dy = w.pts[i].y - keep[keep.length - 1].y;
        acc += Math.hypot(dx, dy);
        if (acc >= 5) { keep.push(w.pts[i]); acc = 0; }
      }
      const maxLen = (w as Worm & { maxLen?: number }).maxLen ?? w.pts.length;
      w.pts = keep.slice(0, Math.max(12, maxLen));
      if (boosting && Math.random() < dt * 14 && w.pts.length > 16) {
        const tail = w.pts.pop()!;
        (w as Worm & { maxLen?: number }).maxLen = w.pts.length;
        s.pellets.push({ x: tail.x, y: tail.y, r: 3.4, color: '#22c55e' });
      }
    }
    // --- eating
    for (const w of s.worms) {
      const head = w.pts[0], r = radius(w) + 5;
      for (let i = s.pellets.length - 1; i >= 0; i--) {
        const p = s.pellets[i];
        if ((p.x - head.x) ** 2 + (p.y - head.y) ** 2 < r * r) {
          s.pellets.splice(i, 1);
          const grow = p.big ? 5 : 1;
          const mw = w as Worm & { maxLen?: number };
          mw.maxLen = (mw.maxLen ?? w.pts.length) + grow;
          const tail = w.pts[w.pts.length - 1];
          for (let k = 0; k < grow; k++) w.pts.push({ ...tail });
          if (!w.ai) sfx.eat();
        }
      }
    }
    if (s.pellets.length < 130) spawnPellets(24);
    // --- deaths: head into wall or another worm's body
    const dead = new Set<Worm>();
    const killedByPlayer = new Set<Worm>();
    for (const w of s.worms) {
      const head = w.pts[0];
      if (head.x < 8 || head.x > W - 8 || head.y < 8 || head.y > H - 8) { dead.add(w); continue; }
      for (const o of s.worms) {
        if (o === w) continue;
        const rr = radius(o) + 3;
        for (let i = 6; i < o.pts.length; i += 2) {
          if ((o.pts[i].x - head.x) ** 2 + (o.pts[i].y - head.y) ** 2 < rr * rr) { dead.add(w); if (!o.ai) killedByPlayer.add(w); break; }
        }
        if (dead.has(w)) break;
      }
    }
    if (player && dead.has(player)) {
      setStatus('over'); submit(player.pts.length); sfx.over(); draw(); return;
    }
    for (const w of dead) {
      for (let i = 0; i < w.pts.length; i += 2) {
        s.pellets.push({ x: w.pts[i].x + (Math.random() - 0.5) * 14, y: w.pts[i].y + (Math.random() - 0.5) * 14, r: 4.6, color: w.color, big: true });
      }
      if (killedByPlayer.has(w)) { s.kills++; setKills(s.kills); sfx.score(); }
      const idx = s.worms.indexOf(w);
      const a = Math.random() * Math.PI * 2;
      s.worms[idx] = makeWorm(90 + Math.random() * (W - 180), 90 + Math.random() * (H - 180), a, w.color, true, w.name, 22);
    }
    if (player) setLength(player.pts.length);
    draw();
  });

  const start = () => { if (status === 'over' || status === 'ready') reset(); setStatus('playing'); sfx.click(); };
  const point = (clientX: number, clientY: number) => {
    const cv = canvasRef.current; if (!cv) return;
    const rect = cv.getBoundingClientRect();
    st.current.mouse = { x: (clientX - rect.left) * (W / rect.width), y: (clientY - rect.top) * (H / rect.height) };
  };
  useKeys((e) => {
    const dirs: Record<string, number> = { ArrowUp: -Math.PI / 2, ArrowDown: Math.PI / 2, ArrowLeft: Math.PI, ArrowRight: 0, KeyW: -Math.PI / 2, KeyS: Math.PI / 2, KeyA: Math.PI, KeyD: 0 };
    if (e.code in dirs) { e.preventDefault(); st.current.mouse = null; if (st.current.worms[0]) st.current.worms[0].target = dirs[e.code]; }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') { e.preventDefault(); st.current.boost = true; }
    if (e.code === 'KeyP' && statusRef.current === 'playing') setStatus('paused');
  }, [status]);
  useEffect(() => {
    const up = (e: KeyboardEvent) => { if (e.code.startsWith('Shift') || e.code === 'Space') st.current.boost = false; };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);

  return (
    <div>
      <Hud items={[['Length', length], ['Best', best], ['Kills', kills], ['Rivals', 7]]}>
        {status === 'playing'
          ? <button type="button" className="btn-secondary" onClick={() => setStatus('paused')}><Pause size={16} /> Pause</button>
          : <button type="button" className="btn-primary" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : status === 'paused' ? 'Resume' : 'Start'}</button>}
        <button type="button" className="btn-secondary" onClick={() => { reset(); setStatus('ready'); draw(); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[720px]">
        <canvas ref={canvasRef} width={W} height={H} data-testid="worm-board"
          className="w-full touch-none select-none rounded-2xl shadow"
          onPointerMove={(e) => point(e.clientX, e.clientY)}
          onPointerDown={(e) => { point(e.clientX, e.clientY); st.current.boost = true; }}
          onPointerUp={() => { st.current.boost = false; }} onPointerLeave={() => { st.current.boost = false; }}
          aria-label="Worm Arena game board" />
        {status !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/40 text-center text-white">
            <div>
              <p className="text-3xl font-black">{status === 'over' ? `💀 Length ${length}` : status === 'paused' ? 'Paused' : 'Eat. Grow. Survive.'}</p>
              <p className="mt-1 text-sm opacity-90">{status === 'over' ? `Best ${Math.max(best, length)} · ${kills} rivals trapped` : 'Steer with mouse / touch / arrows · hold to boost'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {status === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
