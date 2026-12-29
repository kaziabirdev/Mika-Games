import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Carnival Shooting Gallery: moving target rows, 6-shot magazine with
// reload, golden ducks, bomb targets to avoid, combos, 60 seconds.
interface T { id: number; row: number; x: number; vx: number; kind: string; wob: number }
const ROWS = [14, 38, 62];
let nextId = 1;
export default function CarnivalGallery() {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const [targets, setTargets] = useState<T[]>([]);
  const [score, setScore] = useState(0);
  const [time, setTime] = useState(60);
  const [ammo, setAmmo] = useState(6);
  const [combo, setCombo] = useState(0);
  const [hits, setHits] = useState(0);
  const [msg, setMsg] = useState('Step right up! Shoot the moving targets — golden ducks pay big, bombs cost you.');
  const st = useRef({ score: 0, time: 60, ammo: 6, combo: 0, hits: 0, reload: 0, spawn: 0, targets: [] as T[] });
  const { best, submit } = useHighScore('carnival-gallery');
  const sync = () => { const s = st.current; setScore(s.score); setTime(Math.ceil(s.time)); setAmmo(s.ammo); setCombo(s.combo); setHits(s.hits); setTargets([...s.targets]); };
  const start = () => {
    st.current = { score: 0, time: 60, ammo: 6, combo: 0, hits: 0, reload: 0, spawn: 0, targets: [] };
    setPhase('playing'); setMsg('🎯 Fire! Reload with R or when empty.'); sync();
  };
  const reload = () => { const s = st.current; if (s.ammo < 6 && s.reload <= 0) { s.reload = 0.9; setMsg('Reloading…'); } };
  useKeys((e) => {
    if (e.key === ' ' && phaseRef.current === 'ready') { e.preventDefault(); start(); }
    if ((e.key === 'r' || e.key === 'R') && phaseRef.current === 'playing') reload();
  });
  useEffect(() => { sync(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useRaf(phase === 'playing', (dt) => {
    const s = st.current;
    s.time -= dt;
    if (s.time <= 0) { s.time = 0; submit(s.score); setPhase('over'); sfx.over(); sync(); return; }
    if (s.reload > 0) { s.reload -= dt; if (s.reload <= 0) { s.ammo = 6; setMsg('Loaded! Fire away.'); } }
    s.spawn -= dt;
    const speedUp = 1 + (60 - s.time) / 45;
    if (s.spawn <= 0 && s.targets.length < 9) {
      s.spawn = 0.55;
      const row = Math.floor(Math.random() * 3);
      const dir = row % 2 === 0 ? 1 : -1;
      const roll = Math.random();
      const kind = roll < 0.12 ? 'gold' : roll < 0.24 ? 'bomb' : roll < 0.55 ? 'duck' : roll < 0.8 ? 'star' : 'balloon';
      s.targets.push({ id: nextId++, row, x: dir > 0 ? -8 : 104, vx: dir * (13 + Math.random() * 9) * speedUp, kind, wob: Math.random() * 6 });
    }
    for (const t of s.targets) { t.x += t.vx * dt; t.wob += dt * 5; }
    s.targets = s.targets.filter((t) => t.x > -14 && t.x < 112);
    sync();
  });
  const shoot = (t: T) => {
    const s = st.current;
    if (phase !== 'playing') return;
    if (s.reload > 0) { setMsg('Still reloading…'); return; }
    if (s.ammo <= 0) { reload(); return; }
    s.ammo--;
    s.targets = s.targets.filter((x) => x.id !== t.id);
    if (t.kind === 'bomb') {
      s.score = Math.max(0, s.score - 75); s.combo = 0; sfx.hit();
      setMsg('💣 Boom! −75 and combo lost. Leave bombs alone!');
    } else {
      s.combo++; s.hits++;
      const base = t.kind === 'gold' ? 150 : t.kind === 'star' ? 60 : t.kind === 'balloon' ? 40 : 50;
      const pts = base + Math.min(50, s.combo * 5);
      s.score += pts; sfx.score();
      setMsg(`${t.kind === 'gold' ? '🦆✨ Golden duck!' : '🎯 Hit!'} +${pts}${s.combo >= 3 ? ` (combo ×${s.combo})` : ''}`);
    }
    if (s.ammo === 0) reload();
    sync();
  };
  const miss = () => {
    const s = st.current;
    if (phase !== 'playing' || s.reload > 0) return;
    if (s.ammo <= 0) { reload(); return; }
    s.ammo--; s.combo = 0; sfx.click(); setMsg('Miss! Combo reset.');
    if (s.ammo === 0) reload();
    sync();
  };
  const icon = (k: string) => k === 'gold' ? '🦆' : k === 'bomb' ? '💣' : k === 'duck' ? '🐤' : k === 'star' ? '⭐' : '🎈';
  return (
    <div data-testid="carnival-board" data-score={score} data-time={time} data-ammo={ammo} data-hits={hits} data-targets={targets.length}>
      <Hud items={[['Score', score], ['Time', `${time}s`], ['Ammo', '🔸'.repeat(ammo) || '—'], ['Combo', combo], ['Best', best]]}>
        {phase !== 'playing' && <button type="button" className="btn-primary" onClick={start}><Play size={15} /> {phase === 'over' ? 'Play again' : 'Start'}</button>}
        {phase === 'playing' && <button type="button" className="btn-secondary" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary" onClick={reload}>🔄 Reload</button>
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-pink-50 px-4 py-2 text-sm font-medium dark:bg-pink-950/40" aria-live="polite">
        {phase === 'over' ? `🎪 Time! Final score ${score} with ${hits} hits.` : phase === 'paused' ? 'Paused.' : msg}
      </p>
      <div role="button" aria-label="Shooting gallery — click targets to shoot" tabIndex={0}
        className="relative h-[380px] w-full cursor-crosshair overflow-hidden rounded-2xl bg-gradient-to-b from-indigo-950 via-purple-900 to-rose-900 shadow"
        onClick={miss}>
        <div className="absolute inset-x-0 top-0 bg-rose-600 py-1 text-center text-sm font-black tracking-widest text-white">🎪 CARNIVAL GALLERY 🎪</div>
        {ROWS.map((top, r) => (
          <div key={r} className="absolute inset-x-0 border-t-4 border-amber-700/70" style={{ top: `${top + 12}%` }} />
        ))}
        {targets.map((t) => (
          <button key={t.id} type="button" aria-label={`Target ${t.kind}`}
            onClick={(e) => { e.stopPropagation(); shoot(t); }}
            className={`absolute grid h-14 w-14 -translate-x-1/2 place-items-center rounded-full text-3xl shadow-lg ring-4 ${t.kind === 'gold' ? 'bg-amber-300 ring-amber-500' : t.kind === 'bomb' ? 'bg-neutral-800 ring-red-500' : 'bg-white/90 ring-rose-400'}`}
            style={{ left: `${t.x}%`, top: `${ROWS[t.row] + Math.sin(t.wob) * 1.6}%` }}>
            {icon(t.kind)}
          </button>
        ))}
        {phase === 'ready' && <div className="absolute inset-0 grid place-items-center text-center text-white"><div><div className="text-5xl">🎯</div><p className="mt-2 font-bold">60 seconds · 6 shots per reload<br />Golden duck 150 · Bomb −75</p></div></div>}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Click / tap targets to shoot. R reloads. Targets speed up as time runs down — chain hits for combo bonuses!</p>
    </div>
  );
}
