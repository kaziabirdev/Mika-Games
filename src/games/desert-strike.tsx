import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useKeys, useRaf } from '../lib/game';

// Desert Strike: side-scrolling run-and-gun. Shoot or grenade enemy
// soldiers, rescue POWs from cages, grab the heavy machine gun and destroy
// the tank boss at the end of each stage. One hit costs a life.
const W = 760, H = 440, GROUND = H - 52;
interface Enemy { x: number; y: number; hp: number; kind: 'soldier' | 'runner' | 'turret'; shootCd: number; phase: number }
interface Bullet { x: number; y: number; vx: number; vy: number; foe: boolean }
interface Grenade { x: number; y: number; vx: number; vy: number; foe?: boolean }
interface Pow { x: number; freed: boolean; run: number }
interface State {
  px: number; py: number; vy: number; face: 1 | -1; crouch: boolean; onGround: boolean;
  cam: number; stageLen: number; enemies: Enemy[]; bullets: Bullet[]; grenades: Grenade[];
  pows: Pow[]; crates: { x: number; taken: boolean }[];
  boss: { x: number; hp: number; maxHp: number; shootCd: number; alive: boolean } | null;
  score: number; stage: number; lives: number; grenadeCount: number; heavy: number;
  shootCd: number; invuln: number; msg: string; kills: number; rescued: number;
  particles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[];
}
function makeStage(stage: number, score: number, lives: number): State {
  const stageLen = 3000 + stage * 250;
  const enemies: Enemy[] = [];
  for (let x = 560; x < stageLen - 520; x += 230 + Math.random() * 160) {
    const kind = Math.random() < 0.22 ? 'turret' : Math.random() < 0.4 ? 'runner' : 'soldier';
    enemies.push({ x, y: GROUND, hp: kind === 'turret' ? 6 : kind === 'runner' ? 1 : 2 + Math.floor(stage / 2), kind, shootCd: 1 + Math.random(), phase: Math.random() * 6 });
  }
  return {
    px: 70, py: GROUND, vy: 0, face: 1, crouch: false, onGround: true,
    cam: 0, stageLen, enemies, bullets: [], grenades: [],
    pows: [0.3, 0.55, 0.78].map((f) => ({ x: stageLen * f + Math.random() * 120, freed: false, run: 0 })),
    crates: [{ x: stageLen * 0.42, taken: false }, { x: stageLen * 0.68, taken: false }],
    boss: { x: stageLen - 190, hp: 55 + stage * 18, maxHp: 55 + stage * 18, shootCd: 1.6, alive: true },
    score, stage, lives, grenadeCount: 6, heavy: 0, shootCd: 0, invuln: 0,
    msg: `Stage ${stage} — rescue the POWs and destroy the tank!`, kills: 0, rescued: 0, particles: [],
  };
}
const fresh = () => makeStage(1, 0, 3);

export default function DesertStrike() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<State>(fresh());
  const keysRef = useRef<Set<string>>(new Set());
  const pressedRef = useRef<Set<string>>(new Set());
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [hud, setHud] = useState({ score: 0, stage: 1, lives: 3, grenades: 6, progress: 0, msg: '' });
  const { best, submit } = useHighScore('desert-strike');
  const phaseRef = useRef(phase); phaseRef.current = phase;

  const start = () => { stateRef.current = fresh(); setPhase('playing'); };
  useKeys((e) => {
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    if (!keysRef.current.has(k)) pressedRef.current.add(k);
    keysRef.current.add(k);
  }, []);
  useEffect(() => {
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  }, []);
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); if (!keysRef.current.has(k)) pressedRef.current.add(k); keysRef.current.add(k); },
    onPointerUp: () => keysRef.current.delete(k),
    onPointerLeave: () => keysRef.current.delete(k),
    onPointerCancel: () => keysRef.current.delete(k),
  });

  useRaf(phase === 'playing', (dt) => {
    const s = stateRef.current;
    const keys = keysRef.current;
    const pressed = pressedRef.current;
    s.shootCd -= dt; s.invuln -= dt;
    if (s.heavy > 0) s.heavy -= dt;

    const hurt = () => {
      if (s.invuln > 0) return;
      s.lives--;
      burst(s.px, s.py - 24, '#f87171', 22);
      beep(110, 0.3, 'sawtooth', 0.08);
      if (s.lives <= 0) {
        submit(s.score); sfx.over(); setPhase('over');
        s.msg = `Mission failed on stage ${s.stage}. Score ${s.score}.`;
      } else {
        s.px = Math.max(60, s.cam + 80); s.py = GROUND; s.vy = 0; s.invuln = 2.2;
        s.bullets = s.bullets.filter((b) => !b.foe);
        s.msg = `Hit! ${s.lives} ${s.lives > 1 ? 'lives' : 'life'} left.`;
      }
    };
    const burst = (x: number, y: number, color: string, n: number) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 170;
        s.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5 + Math.random() * 0.5, color });
      }
    };

    // Player movement
    s.crouch = (keys.has('arrowdown') || keys.has('s')) && s.onGround;
    const speed = s.crouch ? 0 : 252;
    if (keys.has('arrowleft') || keys.has('a')) { s.px -= speed * dt; s.face = -1; }
    if (keys.has('arrowright') || keys.has('d')) { s.px += speed * dt; s.face = 1; }
    if ((pressed.has('z') || pressed.has('k') || pressed.has(' ')) && s.onGround && !s.crouch) {
      s.vy = -560; s.onGround = false; beep(420, 0.08, 'sine', 0.03);
    }
    s.vy += 1450 * dt;
    s.py += s.vy * dt;
    if (s.py >= GROUND) { s.py = GROUND; s.vy = 0; s.onGround = true; }
    s.px = Math.max(24, Math.min(s.stageLen - 40, s.px));
    s.cam = Math.max(0, Math.min(s.stageLen - W, s.px - 260));

    // Shooting
    const firing = keys.has('x') || keys.has('j');
    if (firing && s.shootCd <= 0) {
      s.shootCd = s.heavy > 0 ? 0.09 : 0.17;
      const aimUp = keys.has('arrowup') || keys.has('w');
      const gunY = s.py - (s.crouch ? 20 : 38);
      s.bullets.push({
        x: s.px + s.face * 18, y: gunY,
        vx: s.face * (aimUp ? 430 : 640), vy: aimUp ? -430 : 0, foe: false,
      });
      beep(s.heavy > 0 ? 760 : 620, 0.04, 'square', 0.022);
    }
    if ((pressed.has('c') || pressed.has('l')) && s.grenadeCount > 0) {
      s.grenadeCount--;
      s.grenades.push({ x: s.px + s.face * 12, y: s.py - 42, vx: s.face * 300, vy: -330 });
      beep(300, 0.08, 'triangle', 0.04);
    }
    pressed.clear();

    const damageBoss = (dmg: number) => {
      if (!s.boss?.alive) return;
      s.boss.hp -= dmg;
      if (s.boss.hp <= 0) {
        s.boss.alive = false;
        s.score += 2000 + s.rescued * 250;
        burst(s.boss.x, GROUND - 40, '#f97316', 70);
        beep(70, 0.6, 'sawtooth', 0.1); sfx.win();
        const next = makeStage(s.stage + 1, s.score, Math.min(5, s.lives + 1));
        next.msg = `🎉 Tank destroyed! Stage ${next.stage} — extra life awarded.`;
        stateRef.current = next;
      }
    };


    // Grenades explode on ground contact
    for (const g of s.grenades) {
      g.vy += 950 * dt; g.x += g.vx * dt; g.y += g.vy * dt;
      if (g.y >= GROUND - 4) {
        g.y = GROUND + 999;
        burst(g.x, GROUND - 14, '#fbbf24', 26);
        beep(85, 0.32, 'sawtooth', 0.09);
        if (g.foe) { if (Math.abs(s.px - g.x) < 64 && s.py > GROUND - 70) hurt(); }
        else for (const e of s.enemies) if (Math.abs(e.x - g.x) < 86 && e.hp > 0) { e.hp -= 5; if (e.hp <= 0) { s.score += 150; s.kills++; burst(e.x, e.y - 22, '#fca5a5', 16); } }
        if (!g.foe && s.boss?.alive && Math.abs(s.boss.x - g.x) < 110) damageBoss(7);
      }
    }
    s.grenades = s.grenades.filter((g) => g.y < GROUND + 100);

    // Enemies
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const dist = s.px - e.x;
      if (Math.abs(dist) > 720) continue;
      e.phase += dt * 7;
      if (e.kind === 'runner') {
        e.x += Math.sign(dist) * 138 * dt;
        if (Math.abs(dist) < 34 && Math.abs(s.py - e.y) < 44) hurt();
      } else if (e.kind === 'soldier') {
        if (Math.abs(dist) > 250) e.x += Math.sign(dist) * 62 * dt;
        e.shootCd -= dt;
        if (e.shootCd <= 0 && Math.abs(dist) < 520) {
          e.shootCd = 1.5 + Math.random() * 1.1 - Math.min(0.5, s.stage * 0.06);
          const ty = s.py - (s.crouch ? 18 : 34);
          const dx = s.px - e.x, dy = ty - (e.y - 36);
          const d = Math.hypot(dx, dy);
          s.bullets.push({ x: e.x, y: e.y - 36, vx: (dx / d) * 300, vy: (dy / d) * 300, foe: true });
          beep(240, 0.05, 'square', 0.018);
        }
      } else {
        e.shootCd -= dt;
        if (e.shootCd <= 0 && Math.abs(dist) < 560) {
          e.shootCd = 1.15;
          const dx = s.px - e.x, dy = (s.py - 30) - (GROUND - 58);
          const d = Math.hypot(dx, dy);
          s.bullets.push({ x: e.x, y: GROUND - 58, vx: (dx / d) * 340, vy: (dy / d) * 340, foe: true });
        }
      }
    }

    // Boss
    if (s.boss?.alive && s.px > s.boss.x - 640) {
      s.boss.shootCd -= dt;
      if (s.boss.shootCd <= 0) {
        s.boss.shootCd = Math.max(1.1, 2 - s.stage * 0.15);
        // Arcing shell aimed near the player
        const dx = s.px - s.boss.x;
        s.grenades.push({ x: s.boss.x - 46, y: GROUND - 74, vx: dx / 1.35, vy: -430, foe: true });
        beep(160, 0.16, 'sawtooth', 0.05);
      }
      if (Math.abs(s.px - s.boss.x) < 66 && s.py > GROUND - 60) hurt();
    }

    // Bullets
    const kept: Bullet[] = [];
    for (const b of s.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < s.cam - 60 || b.x > s.cam + W + 80 || b.y > GROUND + 6 || b.y < -40) continue;
      let dead = false;
      if (!b.foe) {
        for (const e of s.enemies) {
          if (e.hp <= 0) continue;
          const top = e.kind === 'turret' ? GROUND - 66 : e.y - 52;
          if (Math.abs(b.x - e.x) < 17 && b.y > top && b.y < e.y) {
            e.hp -= s.heavy > 0 ? 2 : 1; dead = true;
            if (e.hp <= 0) { s.score += e.kind === 'turret' ? 300 : 100; s.kills++; burst(e.x, e.y - 24, '#fca5a5', 15); sfx.hit(); }
            break;
          }
        }
        if (!dead && s.boss?.alive && Math.abs(b.x - s.boss.x) < 62 && b.y > GROUND - 86 && b.y < GROUND) {
          dead = true; damageBoss(s.heavy > 0 ? 2 : 1);
          burst(b.x, b.y, '#fde68a', 4);
        }
      } else if (Math.abs(b.x - s.px) < 15 && b.y > s.py - (s.crouch ? 30 : 54) && b.y < s.py) {
        dead = true; hurt();
      }
      if (!dead) kept.push(b);
    }
    s.bullets = kept;

    // POWs and crates
    for (const pow of s.pows) {
      if (!pow.freed && Math.abs(s.px - pow.x) < 40 && s.onGround) {
        pow.freed = true; s.rescued++; s.score += 500; s.grenadeCount += 2;
        s.msg = '🙌 POW rescued! +500 and +2 grenades.';
        sfx.score();
      }
      if (pow.freed) pow.run += dt * 190;
    }
    for (const crate of s.crates) {
      if (!crate.taken && Math.abs(s.px - crate.x) < 36 && s.onGround) {
        crate.taken = true; s.heavy = 14;
        s.msg = '💥 Heavy machine gun! Faster, stronger fire for 14s.';
        sfx.score();
      }
    }

    s.particles = s.particles.filter((p) => (p.life -= dt) > 0);
    s.particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; });

    const cur = stateRef.current;
    setHud({ score: cur.score, stage: cur.stage, lives: cur.lives, grenades: cur.grenadeCount, progress: Math.round((cur.px / cur.stageLen) * 100), msg: cur.msg });
    draw();
  });

  const draw = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const s = stateRef.current;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#f59e0b'); sky.addColorStop(0.55, '#fbbf24'); sky.addColorStop(1, '#fde68a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff7ed'; ctx.beginPath(); ctx.arc(640, 66, 34, 0, Math.PI * 2); ctx.fill();
    // Dunes (parallax)
    ctx.fillStyle = '#d97706';
    ctx.beginPath(); ctx.moveTo(0, GROUND);
    for (let x = 0; x <= W; x += 40) ctx.lineTo(x, GROUND - 46 - Math.sin((x + s.cam * 0.35) * 0.008) * 34);
    ctx.lineTo(W, GROUND); ctx.fill();
    ctx.fillStyle = '#b45309';
    ctx.beginPath(); ctx.moveTo(0, GROUND);
    for (let x = 0; x <= W; x += 40) ctx.lineTo(x, GROUND - 16 - Math.sin((x + s.cam * 0.6) * 0.011 + 2) * 18);
    ctx.lineTo(W, GROUND); ctx.fill();
    // Ground + props
    ctx.fillStyle = '#92400e'; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = '#78350f';
    for (let i = 0; i < 26; i++) {
      const x = ((i * 173 - s.cam) % (W + 60) + W + 60) % (W + 60) - 30;
      ctx.fillRect(x, GROUND + 12 + (i % 3) * 12, 22, 4);
    }
    // Palms / ruins
    for (let i = 0; i < 8; i++) {
      const wx = 300 + i * 430;
      const x = wx - s.cam;
      if (x < -80 || x > W + 80) continue;
      ctx.strokeStyle = '#065f46'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x, GROUND); ctx.quadraticCurveTo(x + 8, GROUND - 52, x + 20, GROUND - 84); ctx.stroke();
      ctx.lineWidth = 4;
      for (let f = 0; f < 5; f++) {
        const a = -0.4 - f * 0.55;
        ctx.beginPath(); ctx.moveTo(x + 20, GROUND - 84);
        ctx.quadraticCurveTo(x + 20 + Math.cos(a) * 30, GROUND - 84 + Math.sin(a) * 22 - 8, x + 20 + Math.cos(a) * 46, GROUND - 84 + Math.sin(a) * 34 + 10);
        ctx.stroke();
      }
    }
    const person = (x: number, y: number, face: number, shirt: string, pants: string, crouch: boolean, runPhase: number, gun: boolean) => {
      const hipY = y - (crouch ? 16 : 26);
      const swing = crouch ? 0 : Math.sin(runPhase) * 9;
      ctx.strokeStyle = pants; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, hipY); ctx.lineTo(x + swing, y - 2);
      ctx.moveTo(x, hipY); ctx.lineTo(x - swing, y - 2);
      ctx.stroke();
      ctx.strokeStyle = shirt; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(x + face * (crouch ? 7 : 2), y - (crouch ? 30 : 44)); ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(x + face * (crouch ? 9 : 3), y - (crouch ? 36 : 51), 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = shirt;
      ctx.beginPath(); ctx.arc(x + face * (crouch ? 9 : 3), y - (crouch ? 39 : 54), 7.5, Math.PI, Math.PI * 2); ctx.fill();
      if (gun) {
        ctx.strokeStyle = '#1f2937'; ctx.lineWidth = 4.5;
        const gy = y - (crouch ? 26 : 40);
        ctx.beginPath(); ctx.moveTo(x + face * 4, gy); ctx.lineTo(x + face * 24, gy - 2); ctx.stroke();
      }
    };
    // POW cages
    for (const pow of s.pows) {
      const x = pow.x - s.cam;
      if (x < -90 || x > W + 90) continue;
      if (!pow.freed) {
        person(x, GROUND, 1, '#e5e7eb', '#6b7280', true, 0, false);
        ctx.strokeStyle = '#374151'; ctx.lineWidth = 3.4;
        ctx.strokeRect(x - 26, GROUND - 58, 52, 58);
        for (let bx = -16; bx <= 16; bx += 10.6) { ctx.beginPath(); ctx.moveTo(x + bx, GROUND - 58); ctx.lineTo(x + bx, GROUND); ctx.stroke(); }
        ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#7f1d1d';
        ctx.fillText('POW', x, GROUND - 66);
      } else {
        person(x - pow.run, GROUND, -1, '#e5e7eb', '#6b7280', false, pow.run * 0.09, false);
      }
    }
    // Crates
    for (const crate of s.crates) {
      if (crate.taken) continue;
      const x = crate.x - s.cam;
      if (x < -60 || x > W + 60) continue;
      ctx.fillStyle = '#065f46'; ctx.fillRect(x - 18, GROUND - 30, 36, 30);
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3; ctx.strokeRect(x - 18, GROUND - 30, 36, 30);
      ctx.font = '17px system-ui'; ctx.textAlign = 'center'; ctx.fillText('💥', x, GROUND - 8);
    }
    // Enemies
    for (const e of s.enemies) {
      if (e.hp <= 0) continue;
      const x = e.x - s.cam;
      if (x < -70 || x > W + 70) continue;
      if (e.kind === 'turret') {
        ctx.fillStyle = '#4b5563';
        ctx.beginPath(); ctx.moveTo(x - 24, GROUND); ctx.lineTo(x - 14, GROUND - 34); ctx.lineTo(x + 14, GROUND - 34); ctx.lineTo(x + 24, GROUND); ctx.fill();
        ctx.fillStyle = '#374151'; ctx.beginPath(); ctx.arc(x, GROUND - 42, 15, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#111827'; ctx.lineWidth = 6;
        const a = Math.atan2((s.py - 30) - (GROUND - 52), s.px - e.x);
        ctx.beginPath(); ctx.moveTo(x, GROUND - 52); ctx.lineTo(x + Math.cos(a) * 34, GROUND - 52 + Math.sin(a) * 34); ctx.stroke();
      } else {
        person(x, e.y, s.px >= e.x ? 1 : -1, e.kind === 'runner' ? '#dc2626' : '#4d7c0f', '#365314', false, e.phase, e.kind === 'soldier');
        if (e.kind === 'runner') { ctx.font = '15px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🔪', x + 14, e.y - 34); }
      }
    }
    // Boss tank
    if (s.boss?.alive) {
      const x = s.boss.x - s.cam;
      if (x > -160 && x < W + 160) {
        ctx.fillStyle = '#3f6212';
        ctx.beginPath();
        ctx.moveTo(x - 64, GROUND - 12); ctx.lineTo(x - 48, GROUND - 44); ctx.lineTo(x + 44, GROUND - 44); ctx.lineTo(x + 64, GROUND - 12);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#365314';
        ctx.beginPath(); ctx.ellipse(x + 6, GROUND - 56, 34, 17, 0, Math.PI, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#1a2e05'; ctx.lineWidth = 9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x - 18, GROUND - 62); ctx.lineTo(x - 84, GROUND - 74); ctx.stroke();
        ctx.fillStyle = '#1f2937';
        ctx.beginPath(); ctx.ellipse(x, GROUND - 10, 66, 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#6b7280';
        for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.arc(x + i * 14, GROUND - 10, 6, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#dc2626'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
        ctx.fillText('★', x + 8, GROUND - 50);
        // HP bar
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x - 64, GROUND - 104, 128, 11);
        ctx.fillStyle = '#ef4444'; ctx.fillRect(x - 62, GROUND - 102, 124 * Math.max(0, s.boss.hp / s.boss.maxHp), 7);
      }
    }
    // Player (blink while invulnerable)
    if (!(s.invuln > 0 && Math.floor(performance.now() / 110) % 2 === 0)) {
      person(s.px - s.cam, s.py, s.face, '#2563eb', '#1e3a8a', s.crouch, s.px * 0.055, true);
    }
    if (s.heavy > 0) {
      ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#7f1d1d';
      ctx.fillText(`💥 ${Math.ceil(s.heavy)}s`, s.px - s.cam, s.py - 70);
    }
    // Bullets / grenades / particles
    for (const b of s.bullets) {
      ctx.fillStyle = b.foe ? '#ef4444' : '#fef08a';
      ctx.beginPath(); ctx.arc(b.x - s.cam, b.y, b.foe ? 3.4 : 2.8, 0, Math.PI * 2); ctx.fill();
    }
    for (const g of s.grenades) {
      ctx.fillStyle = '#166534'; ctx.beginPath(); ctx.arc(g.x - s.cam, g.y, 5.5, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of s.particles) {
      ctx.fillStyle = p.color; ctx.globalAlpha = Math.min(1, p.life * 1.6);
      ctx.beginPath(); ctx.arc(p.x - s.cam, p.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Progress bar
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(14, 12, 220, 9);
    ctx.fillStyle = '#2563eb'; ctx.fillRect(15, 13, 218 * Math.min(1, s.px / (s.stageLen - 190)), 7);
    ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = '#451a03';
    ctx.fillText(`Stage ${s.stage} · POW ${s.rescued}/3`, 14, 38);
  };
  useEffect(() => { draw(); });

  return (
    <div data-testid="desert-strike-board" data-score={hud.score} data-stage={hud.stage} data-progress={hud.progress} data-lives={hud.lives}>
      <Hud items={[['Score', hud.score], ['Best', Math.max(best, hud.score)], ['Stage', hud.stage], ['Lives', hud.lives], ['Grenades', hud.grenades]]}>
        {phase === 'playing' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('paused')}><Pause size={15} /> Pause</button>}
        {phase === 'paused' && <button type="button" className="btn-secondary !px-4 !py-2" onClick={() => setPhase('playing')}><Play size={15} /> Resume</button>}
        <button type="button" className="btn-secondary !px-4 !py-2" onClick={start}><RotateCcw size={15} /> Restart</button>
      </Hud>
      <div className="relative mx-auto w-full max-w-[760px]">
        <canvas ref={canvasRef} width={W} height={H} aria-label="Desert Strike play area" className="w-full rounded-2xl shadow-lg" />
        {phase !== 'playing' && phase !== 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/50">
            <div className="text-center text-white">
              <div className="text-5xl">🏜️</div>
              <p className="mt-2 max-w-sm px-4 font-semibold">{phase === 'over' ? hud.msg : 'Run, shoot and grenade your way through the desert. Rescue POWs, grab the heavy gun, destroy the tank!'}</p>
              <button type="button" className="btn-primary mt-4" onClick={start}><Play size={16} /> {phase === 'over' ? 'Play again' : 'Play'}</button>
            </div>
          </div>
        )}
        {phase === 'paused' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/45">
            <button type="button" className="btn-primary" onClick={() => setPhase('playing')}><Play size={16} /> Resume</button>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 sm:hidden">
        <div className="flex gap-2">
          <button type="button" aria-label="Move left" className="btn-secondary !px-5 !py-3" {...hold('arrowleft')}>◀</button>
          <button type="button" aria-label="Move right" className="btn-secondary !px-5 !py-3" {...hold('arrowright')}>▶</button>
          <button type="button" aria-label="Crouch" className="btn-secondary !px-4 !py-3" {...hold('arrowdown')}>▼</button>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-label="Grenade" className="btn-secondary !px-4 !py-3" {...hold('c')}>💣</button>
          <button type="button" aria-label="Jump" className="btn-secondary !px-4 !py-3" {...hold('z')}>⬆</button>
          <button type="button" aria-label="Shoot" className="btn-primary !px-5 !py-3" {...hold('x')}>🔫</button>
        </div>
      </div>
      <p className="mt-3 min-h-6 text-center font-semibold" aria-live="polite">{phase === 'playing' ? hud.msg : ''}</p>
      <p className="text-center text-sm opacity-70">◀ ▶ run · Z jump · X shoot (hold ▲ to aim up) · ▼ crouch · C grenade. Rescue POWs for +500, destroy the tank to clear the stage. One hit costs a life.</p>
    </div>
  );
}
