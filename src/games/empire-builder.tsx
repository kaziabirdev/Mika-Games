import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Empire Builder — an Age-of-Empires-lite mini RTS (honest scope, one map).
// Villagers gather wood, food and gold; build houses, a barracks, farms and
// towers; train soldiers and archers; advance through three ages; and raze
// the enemy keep before their waves raze your town center. Three missions.
const W = 760, H = 520;
type Res = 'wood' | 'food' | 'gold';
type UnitKind = 'villager' | 'soldier' | 'archer';
type BuildKind = 'town' | 'house' | 'barracks' | 'farm' | 'tower' | 'keep';
interface Unit {
  id: number; x: number; y: number; hp: number; maxHp: number; kind: UnitKind; team: 0 | 1;
  tx: number; ty: number; nodeId: number; carry: number; carryKind: Res | null;
  state: 'idle' | 'move' | 'gather' | 'return' | 'attack'; targetId: number; atkCd: number; gatherT: number; guard?: boolean;
}
interface Building { id: number; x: number; y: number; hp: number; maxHp: number; kind: BuildKind; team: 0 | 1; atkCd: number; trainT: number; trainKind: UnitKind | null }
interface Node { id: number; x: number; y: number; kind: Res; amount: number }
interface Shot { x: number; y: number; tx: number; ty: number; team: 0 | 1; dmg: number; targetId: number; targetBuilding: boolean }
const COSTS: Record<string, Partial<Record<Res, number>>> = {
  villager: { food: 50 }, soldier: { food: 60, gold: 20 }, archer: { wood: 40, gold: 40 },
  house: { wood: 50 }, barracks: { wood: 150 }, farm: { wood: 60 }, tower: { wood: 90, gold: 40 },
  age2: { food: 300, gold: 150 }, age3: { food: 500, gold: 350 },
};
const BUILD_HP: Record<BuildKind, number> = { town: 900, house: 260, barracks: 520, farm: 220, tower: 620, keep: 1100 };
const AGES = ['', 'Dark Age', 'Feudal Age', 'Castle Age'];

export default function EmpireBuilder() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const st = useRef({
    mission: 1, age: 1, res: { wood: 220, food: 240, gold: 80 } as Record<Res, number>,
    units: [] as Unit[], buildings: [] as Building[], nodes: [] as Node[], shots: [] as Shot[],
    selected: new Set<number>(), selectedBuilding: -1, buildMode: null as BuildKind | null,
    commandMode: false, score: 0, kills: 0, gathered: 0, wave: 0, waveT: 34,
    frame: 0, msg: '', msgT: 0, idSeq: 1, drag: null as { x0: number; y0: number; x1: number; y1: number } | null,
    ageT: 0,
  });
  const [status, setStatus] = useState<'ready' | 'playing' | 'paused' | 'over' | 'won'>('ready');
  const [hud, setHud] = useState({ wood: 220, food: 240, gold: 80, pop: 3, cap: 10, age: 1, score: 0, keepHp: 1100, townHp: 900, units: 3, wave: 0 });
  const [msg, setMsg] = useState('Select villagers, right-click trees/berries/gold to gather. Build, train an army, raze the enemy keep!');
  const [selInfo, setSelInfo] = useState('Nothing selected');
  const { best, submit } = useHighScore('empire-builder');
  const statusRef = useRef(status); statusRef.current = status;

  const addUnit = useCallback((kind: UnitKind, team: 0 | 1, x: number, y: number) => {
    const s = st.current;
    const baseHp = kind === 'villager' ? 45 : kind === 'soldier' ? 105 : 70;
    const hp = baseHp + (team === 0 ? (s.age - 1) * 18 : (s.mission - 1) * 16);
    const u: Unit = {
      id: s.idSeq++, x, y, hp, maxHp: hp, kind, team, tx: x, ty: y,
      nodeId: -1, carry: 0, carryKind: null, state: 'idle', targetId: -1, atkCd: 0, gatherT: 0,
    };
    s.units.push(u);
    return u;
  }, []);
  const addBuilding = useCallback((kind: BuildKind, team: 0 | 1, x: number, y: number) => {
    const s = st.current;
    const hp = BUILD_HP[kind] + (kind === 'keep' ? (s.mission - 1) * 350 : 0);
    const b: Building = { id: s.idSeq++, x, y, hp, maxHp: hp, kind, team, atkCd: 0, trainT: 0, trainKind: null };
    s.buildings.push(b);
    return b;
  }, []);

  const reset = useCallback((mission: number) => {
    const s = st.current;
    s.mission = mission; s.age = 1;
    s.res = { wood: 220, food: 240, gold: 80 };
    s.units = []; s.buildings = []; s.nodes = []; s.shots = [];
    s.selected = new Set(); s.selectedBuilding = -1; s.buildMode = null; s.commandMode = false;
    s.score = 0; s.kills = 0; s.gathered = 0; s.wave = 0; s.waveT = 36 - mission * 4; s.ageT = 0;
    addBuilding('town', 0, 105, 260);
    addBuilding('house', 0, 105, 150);
    addBuilding('keep', 1, 662, 260);
    addBuilding('tower', 1, 590, 150);
    addBuilding('tower', 1, 590, 372);
    for (let i = 0; i < 3; i++) addUnit('villager', 0, 170, 205 + i * 52);
    addUnit('soldier', 0, 185, 318);
    // resource nodes: forest west, berries south-west, gold centre-north
    for (let i = 0; i < 9; i++) s.nodes.push({ id: s.idSeq++, x: 52 + (i % 3) * 42, y: 52 + Math.floor(i / 3) * 42, kind: 'wood', amount: 260 });
    for (let i = 0; i < 6; i++) s.nodes.push({ id: s.idSeq++, x: 58 + (i % 3) * 44, y: 408 + Math.floor(i / 3) * 44, kind: 'food', amount: 220 });
    for (let i = 0; i < 5; i++) s.nodes.push({ id: s.idSeq++, x: 330 + (i % 3) * 42, y: 58 + Math.floor(i / 3) * 42, kind: 'gold', amount: 320 });
    for (let i = 0; i < 4; i++) s.nodes.push({ id: s.idSeq++, x: 352 + (i % 2) * 46, y: 430 + Math.floor(i / 2) * 42, kind: 'wood', amount: 260 });
    for (let i = 0; i < 2 + mission; i++) { const guard = addUnit(i % 2 ? 'archer' : 'soldier', 1, 600, 205 + i * 48); guard.guard = true; }
    setSelInfo('Nothing selected');
    setHud({ wood: 220, food: 240, gold: 80, pop: 4, cap: 10, age: 1, score: 0, keepHp: BUILD_HP.keep + (mission - 1) * 350, townHp: 900, units: 4, wave: 0 });
    setMsg(`Mission ${mission}: gather, build, train — then raze the enemy keep (right). Enemy waves are coming!`);
  }, [addBuilding, addUnit]);

  useEffect(() => { reset(1); }, [reset]);

  const canAfford = (cost: Partial<Record<Res, number>>) => {
    const s = st.current;
    return (Object.entries(cost) as [Res, number][]).every(([r, v]) => s.res[r] >= v);
  };
  const pay = (cost: Partial<Record<Res, number>>) => {
    const s = st.current;
    (Object.entries(cost) as [Res, number][]).forEach(([r, v]) => { s.res[r] -= v; });
  };
  const popCap = () => 5 + st.current.buildings.filter((b) => b.team === 0 && b.kind === 'house').length * 5;
  const pop = () => st.current.units.filter((u) => u.team === 0).length;

  const flash = (text: string) => { st.current.msg = text; st.current.msgT = 1.8; };

  const train = (kind: UnitKind) => {
    const s = st.current;
    if (statusRef.current === 'ready') setStatus('playing');
    if (statusRef.current !== 'playing' && statusRef.current !== 'ready') return;
    const fromKind: BuildKind = kind === 'villager' ? 'town' : 'barracks';
    const from = s.buildings.find((b) => b.team === 0 && b.kind === fromKind && !b.trainKind);
    if (!from) { flash(kind === 'villager' ? '🏠 Town Center is busy training.' : '⚔️ Build a Barracks first (or it is busy).'); return; }
    if (kind === 'archer' && s.age < 2) { flash('🏹 Archers unlock in the Feudal Age.'); return; }
    if (pop() >= popCap()) { flash('🏠 Population cap reached — build a House.'); return; }
    if (!canAfford(COSTS[kind])) { flash(`Not enough resources for a ${kind}.`); sfx.hit(); return; }
    pay(COSTS[kind]);
    from.trainKind = kind;
    from.trainT = kind === 'villager' ? 3.2 : 4.2;
    flash(`Training ${kind}…`);
    beep(660, 0.07);
  };
  const startBuild = (kind: BuildKind) => {
    const s = st.current;
    if (statusRef.current === 'ready') setStatus('playing');
    if (kind === 'tower' && s.age < 2) { flash('🗼 Towers unlock in the Feudal Age.'); return; }
    if (!canAfford(COSTS[kind])) { flash(`Not enough resources for a ${kind}.`); sfx.hit(); return; }
    s.buildMode = kind;
    flash(`Click on the map to place the ${kind}.`);
  };
  const advanceAge = () => {
    const s = st.current;
    if (s.age >= 3 || s.ageT > 0) return;
    const cost = COSTS[s.age === 1 ? 'age2' : 'age3'];
    if (!canAfford(cost)) { flash(`Advancing needs ${s.age === 1 ? '300 food + 150 gold' : '500 food + 350 gold'}.`); return; }
    pay(cost);
    s.ageT = 8;
    flash(`⏳ Advancing to the ${AGES[s.age + 1]}…`);
    beep(523, 0.12);
  };

  const commandAt = useCallback((x: number, y: number) => {
    const s = st.current;
    const chosen = s.units.filter((u) => u.team === 0 && s.selected.has(u.id));
    if (!chosen.length) return;
    const node = s.nodes.filter((n) => n.amount > 0).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    const foe = s.units.filter((u) => u.team === 1).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    const foeBuilding = s.buildings.filter((b) => b.team === 1).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    chosen.forEach((u, i) => {
      const ox = (i % 4 - 1.5) * 24, oy = Math.floor(i / 4) * 24;
      if (u.kind === 'villager' && node && Math.hypot(node.x - x, node.y - y) < 52) {
        u.state = 'gather'; u.nodeId = node.id; u.tx = node.x; u.ty = node.y; u.targetId = -1;
      } else if (foe && Math.hypot(foe.x - x, foe.y - y) < 46) {
        u.state = 'attack'; u.targetId = foe.id; u.tx = foe.x; u.ty = foe.y;
      } else if (foeBuilding && Math.hypot(foeBuilding.x - x, foeBuilding.y - y) < 72) {
        u.state = 'attack'; u.targetId = -foeBuilding.id; u.tx = foeBuilding.x; u.ty = foeBuilding.y;
      } else {
        u.state = 'move'; u.tx = x + ox; u.ty = y + oy; u.targetId = -1; u.nodeId = -1;
      }
    });
    beep(740, 0.05);
    flash(`⚔️ ${chosen.length} unit${chosen.length > 1 ? 's' : ''} commanded.`);
  }, []);

  const selectArmy = () => {
    const s = st.current;
    s.selected = new Set(s.units.filter((u) => u.team === 0 && u.kind !== 'villager').map((u) => u.id));
    s.selectedBuilding = -1;
    setSelInfo(`${s.selected.size} military units selected`);
    if (statusRef.current === 'ready') setStatus('playing');
  };
  const selectVillagers = () => {
    const s = st.current;
    s.selected = new Set(s.units.filter((u) => u.team === 0 && u.kind === 'villager').map((u) => u.id));
    s.selectedBuilding = -1;
    setSelInfo(`${s.selected.size} villagers selected — right-click a resource`);
    if (statusRef.current === 'ready') setStatus('playing');
  };
  const attackKeep = () => {
    const s = st.current;
    const keep = s.buildings.find((b) => b.team === 1 && b.kind === 'keep');
    if (!keep) return;
    selectArmy();
    commandAt(keep.x, keep.y);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (statusRef.current === 'ready' && ['1', '2', '3', '4', '5'].includes(k)) setStatus('playing');
      if (k === '1') train('villager');
      if (k === '2') train('soldier');
      if (k === '3') train('archer');
      if (k === 'q') selectVillagers();
      if (k === 'e') selectArmy();
      if (k === 'r') attackKeep();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const s = st.current;
    const grass = ctx.createLinearGradient(0, 0, W, H);
    grass.addColorStop(0, '#3f7a34'); grass.addColorStop(0.55, '#4c8a3a'); grass.addColorStop(1, '#376b2e');
    ctx.fillStyle = grass; ctx.fillRect(0, 0, W, H);
    // checker mowing
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (let x = 0; x < W / 56; x++) for (let y = 0; y < H / 56; y++) if ((x + y) % 2 === 0) ctx.fillRect(x * 56, y * 56, 56, 56);
    // river
    ctx.strokeStyle = '#2f7fc4'; ctx.lineWidth = 34; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(392, -20);
    ctx.bezierCurveTo(350, 130, 445, 260, 398, 390);
    ctx.bezierCurveTo(375, 455, 410, 500, 402, H + 20);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(186,230,253,0.55)'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(384, -20);
    ctx.bezierCurveTo(344, 130, 436, 260, 390, 390);
    ctx.stroke();
    // bridge
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(352, 238, 104, 44);
    ctx.fillStyle = '#a06a3c';
    for (let i = 0; i < 7; i++) ctx.fillRect(356 + i * 15, 240, 9, 40);
    // nodes
    for (const n of s.nodes) {
      if (n.amount <= 0) continue;
      ctx.font = '30px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n.kind === 'wood' ? '🌲' : n.kind === 'food' ? '🫐' : '🪨', n.x, n.y);
      if (n.kind === 'gold') ctx.fillText('✨', n.x + 10, n.y - 10);
    }
    // buildings
    for (const b of s.buildings) {
      const size = b.kind === 'town' || b.kind === 'keep' ? 76 : b.kind === 'barracks' ? 64 : 50;
      ctx.save(); ctx.translate(b.x, b.y);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(4, size * 0.42, size * 0.58, size * 0.2, 0, 0, 7); ctx.fill();
      if (s.selectedBuilding === b.id) {
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, size * 0.34, size * 0.68, size * 0.34, 0, 0, 7); ctx.stroke();
      }
      const wall = b.team === 0 ? '#e7d8b7' : '#c9b8a8';
      const roof = b.team === 0 ? '#2563eb' : '#b91c1c';
      ctx.fillStyle = wall;
      ctx.fillRect(-size / 2, -size * 0.18, size, size * 0.58);
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(-size * 0.62, -size * 0.18); ctx.lineTo(0, -size * 0.68); ctx.lineTo(size * 0.62, -size * 0.18);
      ctx.fill();
      if (b.kind === 'tower' || b.kind === 'keep') {
        ctx.fillStyle = wall; ctx.fillRect(-size * 0.28, -size * 0.78, size * 0.56, size * 0.72);
        ctx.fillStyle = roof;
        ctx.beginPath(); ctx.moveTo(-size * 0.42, -size * 0.78); ctx.lineTo(0, -size * 1.12); ctx.lineTo(size * 0.42, -size * 0.78); ctx.fill();
      }
      if (b.kind === 'farm') {
        ctx.fillStyle = '#d9a441'; ctx.fillRect(-size / 2, -size * 0.3, size, size * 0.72);
        ctx.strokeStyle = '#a16207'; ctx.lineWidth = 3;
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 11, -size * 0.3); ctx.lineTo(i * 11, size * 0.42); ctx.stroke(); }
      }
      ctx.font = `${size * 0.42}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(b.kind === 'town' ? '🏰' : b.kind === 'house' ? '🏠' : b.kind === 'barracks' ? '⚔️' : b.kind === 'farm' ? '🌾' : b.kind === 'tower' ? '🗼' : '🏯', 0, size * 0.08);
      // hp bar
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(-size / 2, size * 0.5, size, 6);
      ctx.fillStyle = b.team === 0 ? '#22c55e' : '#ef4444';
      ctx.fillRect(-size / 2, size * 0.5, size * Math.max(0, b.hp / b.maxHp), 6);
      if (b.trainKind) {
        ctx.fillStyle = '#facc15'; ctx.font = 'bold 13px system-ui';
        ctx.fillText(`⏳ ${b.trainKind}`, 0, -size * 0.86);
      }
      ctx.restore();
    }
    // units
    const sorted = [...s.units].sort((a, b) => a.y - b.y);
    for (const u of sorted) {
      ctx.save(); ctx.translate(u.x, u.y);
      if (s.selected.has(u.id)) {
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(0, 13, 17, 7, 0, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(2, 14, 13, 5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = u.team === 0 ? '#2563eb' : '#dc2626';
      ctx.beginPath(); ctx.ellipse(0, 2, 11, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#f2c79b';
      ctx.beginPath(); ctx.arc(0, -13, 8, 0, 7); ctx.fill();
      ctx.font = '15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(u.kind === 'villager' ? '⛏️' : u.kind === 'soldier' ? '🗡️' : '🏹', 11, -2);
      if (u.carry > 0) ctx.fillText(u.carryKind === 'wood' ? '🪵' : u.carryKind === 'food' ? '🫐' : '🪙', -12, -8);
      if (u.hp < u.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(-14, -27, 28, 4);
        ctx.fillStyle = u.team === 0 ? '#22c55e' : '#ef4444';
        ctx.fillRect(-14, -27, 28 * Math.max(0, u.hp / u.maxHp), 4);
      }
      ctx.restore();
    }
    // shots
    ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 2.4;
    for (const sh of s.shots) {
      const ang = Math.atan2(sh.ty - sh.y, sh.tx - sh.x);
      ctx.beginPath();
      ctx.moveTo(sh.x - Math.cos(ang) * 9, sh.y - Math.sin(ang) * 9);
      ctx.lineTo(sh.x + Math.cos(ang) * 9, sh.y + Math.sin(ang) * 9);
      ctx.stroke();
    }
    // drag box
    if (s.drag) {
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(250,204,21,0.14)';
      const x = Math.min(s.drag.x0, s.drag.x1), y = Math.min(s.drag.y0, s.drag.y1);
      const w = Math.abs(s.drag.x1 - s.drag.x0), h = Math.abs(s.drag.y1 - s.drag.y0);
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    }
    if (s.buildMode) {
      ctx.fillStyle = 'rgba(2,6,23,0.72)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 190, 12, 380, 38, 19); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(`Click to place ${s.buildMode}`, W / 2, 36);
    }
    if (s.msgT > 0) {
      ctx.fillStyle = 'rgba(2,6,23,0.72)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 280, H - 52, 560, 40, 20); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(s.msg, W / 2, H - 27);
    }
  }, []);

  const step = useCallback((dt: number) => {
    const s = st.current;
    s.msgT = Math.max(0, s.msgT - dt);
    // age advancement
    if (s.ageT > 0) {
      s.ageT -= dt;
      if (s.ageT <= 0) {
        s.age += 1;
        s.score += 500;
        flash(`⭐ ${AGES[s.age]} reached! ${s.age === 2 ? 'Archers + towers unlocked.' : 'Units are stronger.'} +500`);
        sfx.win();
      }
    }
    // farms trickle food
    const farms = s.buildings.filter((b) => b.team === 0 && b.kind === 'farm').length;
    if (farms) s.res.food += farms * dt * 1.15;
    // training queues
    for (const b of s.buildings) {
      if (b.trainKind) {
        b.trainT -= dt;
        if (b.trainT <= 0) {
          const u = addUnit(b.trainKind, 0, b.x + 52, b.y + (Math.random() - 0.5) * 44);
          if (u.kind === 'villager') {
            const node = s.nodes.filter((n) => n.amount > 0).sort((a, c) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(c.x - u.x, c.y - u.y))[0];
            if (node) { u.state = 'gather'; u.nodeId = node.id; u.tx = node.x; u.ty = node.y; }
          }
          flash(`✅ ${b.trainKind} ready.`);
          b.trainKind = null;
          beep(880, 0.07);
        }
      }
    }
    // enemy waves
    s.waveT -= dt;
    if (s.waveT <= 0) {
      s.wave += 1;
      const keep = s.buildings.find((b) => b.team === 1 && b.kind === 'keep');
      const count = 2 + s.mission + Math.floor(s.wave * 0.8);
      for (let i = 0; i < count; i++) {
        const u = addUnit(i % 3 === 2 ? 'archer' : 'soldier', 1, (keep?.x ?? 660) - 62, 190 + i * 34);
        u.state = 'move'; u.tx = 150; u.ty = 260 + (i - count / 2) * 30;
      }
      s.waveT = Math.max(24, 44 - s.mission * 5 - s.wave * 1.6);
      flash(`⚔️ Enemy wave ${s.wave} incoming (${count} troops)!`);
      beep(220, 0.16, 'square', 0.05);
    }
    const town = s.buildings.find((b) => b.team === 0 && b.kind === 'town');
    const keep = s.buildings.find((b) => b.team === 1 && b.kind === 'keep');

    const damageUnit = (u: Unit, dmg: number, byTeam: 0 | 1) => {
      u.hp -= dmg;
      if (u.hp <= 0 && byTeam === 0 && u.team === 1) {
        s.kills += 1; s.score += u.kind === 'villager' ? 50 : 120;
      }
    };
    const damageBuilding = (b: Building, dmg: number, byTeam: 0 | 1) => {
      b.hp -= dmg;
      if (b.hp <= 0 && byTeam === 0 && b.team === 1 && b.kind !== 'keep') s.score += 250;
    };

    // units
    for (const u of s.units) {
      u.atkCd = Math.max(0, u.atkCd - dt);
      const speed = (u.kind === 'villager' ? 74 : u.kind === 'soldier' ? 82 : 78) * dt;
      const moveToward = (tx: number, ty: number, stopDist: number) => {
        const dx = tx - u.x, dy = ty - u.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= stopDist) return true;
        u.x += (dx / dist) * Math.min(speed, dist);
        u.y += (dy / dist) * Math.min(speed, dist);
        return false;
      };
      // separation
      for (const other of s.units) {
        if (other.id === u.id) continue;
        const dx = u.x - other.x, dy = u.y - other.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.01 && d < 22) { u.x += (dx / d) * dt * 26; u.y += (dy / d) * dt * 26; }
      }
      u.x = Math.max(18, Math.min(W - 18, u.x));
      u.y = Math.max(18, Math.min(H - 18, u.y));

      if (u.team === 1 && u.state === 'idle' && !u.guard) {
        u.state = 'move'; u.tx = town?.x ?? 105; u.ty = town?.y ?? 260;
      }
      // auto-acquire for military / enemy
      if (u.kind !== 'villager' && (u.state === 'idle' || u.state === 'move')) {
        const foe = s.units.filter((v) => v.team !== u.team && v.hp > 0)
          .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
        const aggro = u.team === 1 ? 190 : 155;
        if (foe && Math.hypot(foe.x - u.x, foe.y - u.y) < aggro) {
          u.state = 'attack'; u.targetId = foe.id;
        } else if (u.team === 1 && town && Math.hypot(town.x - u.x, town.y - u.y) < 150) {
          u.state = 'attack'; u.targetId = -town.id;
        }
      }

      if (u.state === 'move') {
        if (moveToward(u.tx, u.ty, 7)) u.state = 'idle';
      } else if (u.state === 'gather') {
        const node = s.nodes.find((n) => n.id === u.nodeId && n.amount > 0);
        if (!node) {
          const next = s.nodes.filter((n) => n.amount > 0 && n.kind === u.carryKind)
            .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
          if (next) { u.nodeId = next.id; u.tx = next.x; u.ty = next.y; }
          else u.state = 'idle';
        } else if (moveToward(node.x, node.y, 30)) {
          u.gatherT += dt;
          if (u.gatherT >= 1.15) {
            u.gatherT = 0;
            const take = Math.min(10, node.amount);
            node.amount -= take;
            u.carry = take; u.carryKind = node.kind;
            u.state = 'return';
          }
        }
      } else if (u.state === 'return') {
        if (!town) u.state = 'idle';
        else if (moveToward(town.x, town.y, 58)) {
          if (u.carryKind) {
            s.res[u.carryKind] += u.carry;
            s.gathered += u.carry;
            s.score += u.carry;
          }
          u.carry = 0;
          const node = s.nodes.find((n) => n.id === u.nodeId && n.amount > 0)
            ?? s.nodes.filter((n) => n.amount > 0 && n.kind === u.carryKind)
              .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
          if (node) { u.state = 'gather'; u.nodeId = node.id; u.tx = node.x; u.ty = node.y; }
          else u.state = 'idle';
        }
      } else if (u.state === 'attack') {
        const range = u.kind === 'archer' ? 132 : 34;
        if (u.targetId > 0) {
          const foe = s.units.find((v) => v.id === u.targetId && v.hp > 0);
          if (!foe) { u.state = 'idle'; u.targetId = -1; }
          else if (moveToward(foe.x, foe.y, range)) {
            if (u.atkCd <= 0) {
              u.atkCd = u.kind === 'archer' ? 1.25 : 0.95;
              const dmg = (u.kind === 'villager' ? 5 : u.kind === 'soldier' ? 15 : 12) + (u.team === 0 ? (s.age - 1) * 4 : (s.mission - 1) * 3);
              if (u.kind === 'archer') s.shots.push({ x: u.x, y: u.y - 8, tx: foe.x, ty: foe.y, team: u.team, dmg, targetId: foe.id, targetBuilding: false });
              else damageUnit(foe, dmg, u.team);
              beep(u.team === 0 ? 520 : 300, 0.04, 'square', 0.018);
            }
          }
        } else if (u.targetId < 0) {
          const b = s.buildings.find((v) => v.id === -u.targetId && v.hp > 0);
          if (!b) { u.state = 'idle'; u.targetId = -1; }
          else if (moveToward(b.x, b.y, range + 30)) {
            if (u.atkCd <= 0) {
              u.atkCd = u.kind === 'archer' ? 1.25 : 0.95;
              const dmg = (u.kind === 'villager' ? 4 : u.kind === 'soldier' ? 13 : 9) + (u.team === 0 ? (s.age - 1) * 3 : 0);
              if (u.kind === 'archer') s.shots.push({ x: u.x, y: u.y - 8, tx: b.x, ty: b.y, team: u.team, dmg, targetId: b.id, targetBuilding: true });
              else damageBuilding(b, dmg, u.team);
            }
          }
        } else u.state = 'idle';
      }
    }
    // towers shoot
    for (const b of s.buildings) {
      if (b.kind !== 'tower' && b.kind !== 'keep' && b.kind !== 'town') continue;
      b.atkCd = Math.max(0, b.atkCd - dt);
      const range = b.kind === 'tower' ? 168 : 150;
      const foe = s.units.filter((u) => u.team !== b.team && u.hp > 0 && Math.hypot(u.x - b.x, u.y - b.y) < range)
        .sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
      if (foe && b.atkCd <= 0) {
        b.atkCd = 1.15;
        s.shots.push({ x: b.x, y: b.y - 42, tx: foe.x, ty: foe.y, team: b.team, dmg: b.kind === 'tower' ? 17 : 12, targetId: foe.id, targetBuilding: false });
      }
    }
    // shots
    for (const sh of s.shots) {
      const targetUnit = !sh.targetBuilding ? s.units.find((u) => u.id === sh.targetId && u.hp > 0) : undefined;
      const targetBuilding = sh.targetBuilding ? s.buildings.find((b) => b.id === sh.targetId && b.hp > 0) : undefined;
      if (targetUnit) { sh.tx = targetUnit.x; sh.ty = targetUnit.y; }
      if (targetBuilding) { sh.tx = targetBuilding.x; sh.ty = targetBuilding.y; }
      const dx = sh.tx - sh.x, dy = sh.ty - sh.y;
      const dist = Math.hypot(dx, dy);
      const travel = 330 * dt;
      if (dist <= Math.max(12, travel)) {
        sh.x = sh.tx; sh.y = sh.ty;
        if (targetUnit) damageUnit(targetUnit, sh.dmg, sh.team);
        if (targetBuilding) damageBuilding(targetBuilding, sh.dmg, sh.team);
        sh.targetId = -999;
      } else {
        sh.x += (dx / dist) * travel;
        sh.y += (dy / dist) * travel;
      }
    }
    s.shots = s.shots.filter((sh) => sh.targetId !== -999);
    const deadSelected = s.units.some((u) => u.hp <= 0 && s.selected.has(u.id));
    s.units = s.units.filter((u) => u.hp > 0);
    if (deadSelected) s.selected = new Set([...s.selected].filter((id) => s.units.some((u) => u.id === id)));
    s.buildings = s.buildings.filter((b) => b.hp > 0 || b.kind === 'town' || b.kind === 'keep');

    const townNow = s.buildings.find((b) => b.team === 0 && b.kind === 'town');
    const keepNow = s.buildings.find((b) => b.team === 1 && b.kind === 'keep');
    if (keepNow && keepNow.hp <= 0 && statusRef.current === 'playing') {
      s.score += 2000;
      submit(s.score); sfx.win();
      setMsg(`🏆 Mission ${s.mission} complete! Enemy keep razed — ${s.score} points, ${s.kills} kills, ${s.gathered} resources gathered.`);
      setStatus('won');
    } else if (townNow && townNow.hp <= 0 && statusRef.current === 'playing') {
      submit(s.score); sfx.over();
      setMsg(`💀 Your town center fell on mission ${s.mission}. Score ${s.score}. Rebuild and try again!`);
      setStatus('over');
    }
    void town; void keep;
    s.frame += 1;
    if (s.frame % 5 === 0) {
      setHud({
        wood: Math.floor(s.res.wood), food: Math.floor(s.res.food), gold: Math.floor(s.res.gold),
        pop: pop(), cap: popCap(), age: s.age, score: s.score,
        keepHp: Math.max(0, Math.ceil(keepNow?.hp ?? 0)), townHp: Math.max(0, Math.ceil(townNow?.hp ?? 0)),
        units: pop(), wave: s.wave,
      });
    }
    draw();
  }, [addUnit, draw, submit]);

  useRaf(status === 'playing', step);
  useEffect(() => { draw(); }, [draw, status, selInfo]);

  const canvasPos = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    const pos = canvasPos(e);
    if (status === 'ready') setStatus('playing');
    const s = st.current;
    if (e.button === 2) { commandAt(pos.x, pos.y); return; }
    if (s.buildMode) {
      const kind = s.buildMode;
      const blocked = s.buildings.some((b) => Math.hypot(b.x - pos.x, b.y - pos.y) < 74)
        || s.nodes.some((n) => n.amount > 0 && Math.hypot(n.x - pos.x, n.y - pos.y) < 42)
        || Math.abs(pos.x - 400) < 42;
      if (blocked) { flash('🚫 Cannot build there — too close to something (or in the river).'); return; }
      if (!canAfford(COSTS[kind])) { flash('Not enough resources anymore.'); s.buildMode = null; return; }
      pay(COSTS[kind]);
      const b = addBuilding(kind, 0, pos.x, pos.y);
      s.selectedBuilding = b.id; s.selected = new Set();
      s.buildMode = null;
      s.score += 100;
      flash(`🏗️ ${kind} built +100`);
      sfx.score();
      setSelInfo(`${kind} selected`);
      draw();
      return;
    }
    if (s.commandMode) {
      commandAt(pos.x, pos.y);
      s.commandMode = false;
      return;
    }
    s.drag = { x0: pos.x, y0: pos.y, x1: pos.x, y1: pos.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s.drag) return;
    const pos = canvasPos(e);
    s.drag.x1 = pos.x; s.drag.y1 = pos.y;
    draw();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s.drag) return;
    const pos = canvasPos(e);
    const drag = s.drag;
    s.drag = null;
    const w = Math.abs(pos.x - drag.x0), h = Math.abs(pos.y - drag.y0);
    if (w > 14 || h > 14) {
      const x0 = Math.min(drag.x0, pos.x), x1 = Math.max(drag.x0, pos.x);
      const y0 = Math.min(drag.y0, pos.y), y1 = Math.max(drag.y0, pos.y);
      const inside = s.units.filter((u) => u.team === 0 && u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1);
      const military = inside.filter((u) => u.kind !== 'villager');
      const chosen = military.length ? military : inside;
      s.selected = new Set(chosen.map((u) => u.id));
      s.selectedBuilding = -1;
      setSelInfo(chosen.length ? `${chosen.length} units selected` : 'Nothing selected');
    } else {
      const unit = s.units.filter((u) => u.team === 0).sort((a, b) => Math.hypot(a.x - pos.x, a.y - pos.y) - Math.hypot(b.x - pos.x, b.y - pos.y))[0];
      const building = s.buildings.filter((b) => b.team === 0).sort((a, b) => Math.hypot(a.x - pos.x, a.y - pos.y) - Math.hypot(b.x - pos.x, b.y - pos.y))[0];
      if (unit && Math.hypot(unit.x - pos.x, unit.y - pos.y) < 28) {
        s.selected = new Set([unit.id]); s.selectedBuilding = -1;
        setSelInfo(`${unit.kind} selected (${Math.ceil(unit.hp)} HP) — right-click to command`);
      } else if (building && Math.hypot(building.x - pos.x, building.y - pos.y) < 52) {
        s.selected = new Set(); s.selectedBuilding = building.id;
        setSelInfo(`${building.kind} selected (${Math.ceil(building.hp)} HP)`);
      } else {
        s.selected = new Set(); s.selectedBuilding = -1;
        setSelInfo('Nothing selected');
      }
    }
    draw();
  };

  return (
    <div data-testid="empire-builder-board" data-wood={hud.wood} data-food={hud.food} data-gold={hud.gold}
      data-pop={hud.pop} data-age={hud.age} data-score={hud.score} data-keep-hp={hud.keepHp} data-units={hud.units} data-status={status}>
      <Hud items={[['🪵 Wood', hud.wood], ['🍖 Food', hud.food], ['🪙 Gold', hud.gold], ['Pop', `${hud.pop}/${hud.cap}`], ['Age', AGES[hud.age]], ['Score', hud.score], ['Best', best], ['Keep HP', hud.keepHp], ['Wave', hud.wave]]}>
        {[1, 2, 3].map((m) => (
          <button key={m} type="button" className="btn-secondary !px-3 !py-2" onClick={() => { reset(m); setStatus('playing'); }}>Mission {m}</button>
        ))}
        <button type="button" className="btn-secondary" onClick={() => setStatus((v) => (v === 'playing' ? 'paused' : v === 'paused' || v === 'ready' ? 'playing' : v))}>
          {status === 'playing' ? <Pause size={16} /> : <Play size={16} />} {status === 'playing' ? 'Pause' : 'Play'}
        </button>
        <button type="button" className="btn-primary" onClick={() => { reset(st.current.mission); setStatus('playing'); }}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <p className="mb-2 text-center text-sm font-medium" role="status">
        {status === 'paused' ? '⏸ Paused' : status === 'over' || status === 'won' ? msg : `${selInfo} · Town HP ${hud.townHp}`}
      </p>
      <canvas ref={canvasRef} width={W} height={H}
        className="mx-auto block h-auto w-full max-w-3xl touch-none rounded-2xl shadow"
        aria-label="Empire Builder game canvas"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onContextMenu={(e) => e.preventDefault()} />
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => train('villager')}>🧑‍🌾 Villager 50🍖 (1)</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => train('soldier')}>🗡️ Soldier 60🍖20🪙 (2)</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => train('archer')}>🏹 Archer 40🪵40🪙 (3)</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => startBuild('house')}>🏠 House 50🪵</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => startBuild('barracks')}>⚔️ Barracks 150🪵</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => startBuild('farm')}>🌾 Farm 60🪵</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => startBuild('tower')}>🗼 Tower 90🪵40🪙</button>
        <button type="button" className="btn-primary !px-3 !py-2" onClick={advanceAge}>⭐ Advance Age</button>
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={selectVillagers}>Select villagers (Q)</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={selectArmy}>Select army (E)</button>
        <button type="button" className="btn-secondary !px-3 !py-2" onClick={() => { st.current.commandMode = true; flash('Tap a destination / resource / enemy to command.'); }}>📍 Command tap</button>
        <button type="button" className="btn-primary !px-3 !py-2" onClick={attackKeep}>🏯 Attack keep (R)</button>
      </div>
      <p className="mt-2 text-center text-xs opacity-65">
        Drag to select units (military preferred), right-click to move/gather/attack. Feudal Age unlocks archers + towers;
        Castle Age strengthens your troops. Farms trickle food. Mini RTS — one map, honest scope.
      </p>
    </div>
  );
}
