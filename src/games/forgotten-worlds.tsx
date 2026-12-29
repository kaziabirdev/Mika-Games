import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Forgotten Worlds: flying warrior with an orbiting satellite cannon.
// Z/X rotate the satellite aim, Space fires both guns. Collect zenny,
// clear the stage quota, drop the sky boss.
const W=720,H=440;
interface Ent{x:number;y:number;vx:number;vy:number;kind:string;t:number;hp:number}
const rnd=(a:number,b:number)=>a+Math.random()*(b-a);
export default function ForgottenWorlds(){
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const sRef=useRef({phase:'ready' as 'ready'|'play'|'paused'|'over',x:140,y:220,angle:0,
    foes:[] as Ent[],bullets:[] as Ent[],shots:[] as Ent[],coins:[] as Ent[],
    score:0,lives:3,stage:1,kills:0,zenny:0,power:1,quota:14,spawnT:0,fireT:0,invuln:0,boss:false,scroll:0,
    keys:new Set<string>(),touch:new Set<string>(),msg:'Z/X rotate your satellite, Space fires. Collect zenny 🪙!'});
  const[,setTick]=useState(0);const{best,submit}=useHighScore('forgotten-worlds');const s=sRef.current;const sync=()=>setTick(t=>t+1);
  const startStage=(stage:number)=>{const cur=sRef.current;cur.stage=stage;cur.kills=0;cur.quota=12+stage*3;cur.boss=false;
    cur.foes=[];cur.bullets=[];cur.shots=[];cur.spawnT=0.4;
    cur.msg=`Stage ${stage} — destroy ${cur.quota} sky beasts, then the boss!`;};
  const start=()=>{const cur=sRef.current;cur.score=0;cur.lives=3;cur.zenny=0;cur.power=1;cur.x=140;cur.y=220;cur.invuln=2;
    startStage(1);cur.phase='play';sync();};
  const hurt=(why:string)=>{const cur=sRef.current;cur.lives--;cur.power=Math.max(1,cur.power-1);sfx.over();
    if(cur.lives<=0){cur.phase='over';submit(cur.score);cur.msg=`💥 ${why} Score ${cur.score}, zenny ${cur.zenny}.`;}
    else{cur.x=140;cur.y=220;cur.invuln=3;cur.shots=[];cur.msg=`💥 ${why} ${cur.lives} warriors left.`;}};
  useEffect(()=>{const dn=(e:KeyboardEvent)=>{if(e.key.startsWith('Arrow')||e.key===' ')e.preventDefault();
      sRef.current.keys.add(e.key.length===1?e.key.toLowerCase():e.key);
      if(e.key===' '&&(sRef.current.phase==='ready'||sRef.current.phase==='over'))start();};
    const up=(e:KeyboardEvent)=>sRef.current.keys.delete(e.key.length===1?e.key.toLowerCase():e.key);
    window.addEventListener('keydown',dn);window.addEventListener('keyup',up);
    return()=>{window.removeEventListener('keydown',dn);window.removeEventListener('keyup',up);};
  },[]); // eslint-disable-line
  useRaf(s.phase==='play',dt=>{
    const cur=sRef.current;const keys=new Set([...cur.keys,...cur.touch]);
    cur.invuln=Math.max(0,cur.invuln-dt);cur.fireT-=dt;cur.spawnT-=dt;cur.scroll+=55*dt;
    const ax=(keys.has('ArrowRight')||keys.has('d')?1:0)-(keys.has('ArrowLeft')||keys.has('a')?1:0);
    const ay=(keys.has('ArrowDown')||keys.has('s')?1:0)-(keys.has('ArrowUp')||keys.has('w')?1:0);
    cur.x=Math.max(36,Math.min(W-60,cur.x+ax*265*dt));
    cur.y=Math.max(46,Math.min(H-46,cur.y+ay*265*dt));
    if(keys.has('z'))cur.angle-=2.6*dt;
    if(keys.has('x'))cur.angle+=2.6*dt;
    const satX=cur.x+Math.cos(cur.angle)*52,satY=cur.y+Math.sin(cur.angle)*52;
    if(keys.has(' ')&&cur.fireT<=0){cur.fireT=0.16;
      cur.bullets.push({x:cur.x+26,y:cur.y,vx:620,vy:0,kind:'b',t:1.2,hp:1});
      for(let i=0;i<cur.power;i++){const a=cur.angle+(i-(cur.power-1)/2)*0.14;
        cur.bullets.push({x:satX,y:satY,vx:Math.cos(a)*600,vy:Math.sin(a)*600,kind:'sat',t:1.1,hp:1});}
      beep(760,0.04,'square',0.02);}
    if(cur.spawnT<=0&&!cur.boss){cur.spawnT=Math.max(0.55,1.25-cur.stage*0.12);
      const kinds=['bat','skull','worm','knight'];
      const kind=kinds[Math.floor(Math.random()*Math.min(kinds.length,2+cur.stage))];
      cur.foes.push({x:W+40,y:rnd(60,H-70),vx:-rnd(95,155)-cur.stage*8,vy:0,kind,t:rnd(0,3),hp:kind==='knight'?4:kind==='skull'?2:1});}
    if(cur.kills>=cur.quota&&!cur.boss){cur.boss=true;
      cur.foes.push({x:W-130,y:200,vx:0,vy:0,kind:'boss',t:1,hp:26+cur.stage*10});
      cur.msg='🐉 The sky dragon descends! Rotate the satellite to hit it from any angle!';}
    for(const f of cur.foes){f.t-=dt;
      if(f.kind==='boss'){f.y=210+Math.sin(performance.now()/700)*105;f.x=W-130+Math.sin(performance.now()/1100)*36;
        if(f.t<=0){f.t=rnd(1.3,2.1);for(let i=-1;i<=1;i++){const dx=cur.x-f.x,dy=cur.y-f.y+i*70,l=Math.hypot(dx,dy)||1;
          cur.shots.push({x:f.x-40,y:f.y,vx:dx/l*235,vy:dy/l*235,kind:'fire',t:3,hp:1});}}}
      else{f.x+=f.vx*dt;f.y+=Math.sin(performance.now()/420+f.t*3)*(f.kind==='bat'?95:42)*dt;
        if(f.kind==='skull'&&f.t<=0&&f.x<W-60){f.t=rnd(2.4,3.8);const dx=cur.x-f.x,dy=cur.y-f.y,l=Math.hypot(dx,dy)||1;
          cur.shots.push({x:f.x,y:f.y,vx:dx/l*205,vy:dy/l*205,kind:'shot',t:3,hp:1});}}
      if(cur.invuln<=0&&Math.abs(f.x-cur.x)<(f.kind==='boss'?58:32)&&Math.abs(f.y-cur.y)<(f.kind==='boss'?58:32)){f.hp=0;hurt('Torn by a sky beast!');draw();sync();return;}
    }
    cur.foes=cur.foes.filter(f=>f.x>-70);
    for(const b of cur.bullets){b.x+=b.vx*dt;b.y+=b.vy*dt;b.t-=dt;
      for(const f of cur.foes)if(f.hp>0&&Math.abs(b.x-f.x)<(f.kind==='boss'?62:30)&&Math.abs(b.y-f.y)<(f.kind==='boss'?62:30)){b.t=0;f.hp--;}}
    cur.bullets=cur.bullets.filter(b=>b.t>0);
    const before=cur.foes.length;
    cur.foes=cur.foes.filter(f=>{if(f.hp<=0){cur.kills++;cur.score+=f.kind==='boss'?3000:f.kind==='knight'?400:200;sfx.hit();
      cur.coins.push({x:f.x,y:f.y,vx:-70,vy:rnd(-30,30),kind:Math.random()<0.14?'power':'zenny',t:5,hp:1});return false;}return true;});
    if(cur.boss&&before!==cur.foes.length&&!cur.foes.some(f=>f.kind==='boss')){
      cur.score+=1500;cur.msg=`🎉 Stage ${cur.stage} clear!`;sfx.win();startStage(cur.stage+1);draw();sync();return;}
    for(const c of cur.coins){c.x+=c.vx*dt;c.y+=c.vy*dt;c.t-=dt;
      const dx=cur.x-c.x,dy=cur.y-c.y;if(Math.hypot(dx,dy)<130){c.x+=dx*3.2*dt;c.y+=dy*3.2*dt;}
      if(Math.hypot(dx,dy)<34){c.t=0;
        if(c.kind==='power'){cur.power=Math.min(3,cur.power+1);cur.msg=`⚡ Satellite power ${cur.power}!`;}
        else{cur.zenny+=10;cur.score+=50;}
        sfx.score();}}
    cur.coins=cur.coins.filter(c=>c.t>0&&c.x>-40);
    for(const sh of cur.shots){sh.x+=sh.vx*dt;sh.y+=sh.vy*dt;sh.t-=dt;
      if(cur.invuln<=0&&Math.abs(sh.x-cur.x)<22&&Math.abs(sh.y-cur.y)<22){hurt('Struck by sky fire!');draw();sync();return;}}
    cur.shots=cur.shots.filter(sh=>sh.t>0);
    draw();sync();
  });
  const draw=()=>{const cv=canvasRef.current;if(!cv)return;const g=cv.getContext('2d');if(!g)return;const cur=sRef.current;
    const grad=g.createLinearGradient(0,0,0,H);grad.addColorStop(0,'#7c2d12');grad.addColorStop(0.55,'#9a3412');grad.addColorStop(1,'#451a03');
    g.fillStyle=grad;g.fillRect(0,0,W,H);
    g.font='70px serif';g.textAlign='center';g.fillText('🌇',620,92);
    // ruins parallax
    for(let layer=0;layer<2;layer++){g.fillStyle=layer?'#431407':'#7c2d12';
      const off=cur.scroll*(layer?0.55:0.25);
      for(let i=-1;i<8;i++){const x=i*120-(off%120);const h=70+((i*47+layer*31)%80);
        g.fillRect(x,H-h,86,h);g.fillRect(x+10,H-h-18,18,18);}}
    const emoji:Record<string,string>={bat:'🦇',skull:'💀',worm:'🐛',knight:'♞',boss:'🐉'};
    for(const f of cur.foes){g.font=f.kind==='boss'?'96px serif':'40px serif';g.fillText(emoji[f.kind],f.x,f.y+14);
      if(f.kind==='boss'){g.fillStyle='#374151';g.fillRect(f.x-60,f.y-84,120,10);g.fillStyle='#ef4444';
        g.fillRect(f.x-60,f.y-84,120*Math.max(0,f.hp)/(26+cur.stage*10),10);}}
    for(const c of cur.coins){g.font='24px serif';g.fillText(c.kind==='power'?'⚡':'🪙',c.x,c.y);}
    g.fillStyle='#fde047';for(const b of cur.bullets){g.beginPath();g.arc(b.x,b.y,b.kind==='sat'?5:4,0,7);g.fill();}
    g.fillStyle='#f97316';for(const sh of cur.shots){g.beginPath();g.arc(sh.x,sh.y,6,0,7);g.fill();}
    if(cur.phase==='play'||cur.phase==='paused'){
      const satX=cur.x+Math.cos(cur.angle)*52,satY=cur.y+Math.sin(cur.angle)*52;
      g.strokeStyle='rgba(255,255,255,0.45)';g.setLineDash([4,5]);g.beginPath();g.moveTo(cur.x,cur.y);g.lineTo(satX,satY);g.stroke();g.setLineDash([]);
      if(cur.invuln<=0||Math.floor(performance.now()/110)%2===0){
        g.font='48px serif';g.fillText('🧙',cur.x,cur.y+16);
        g.font='34px serif';g.fillText('🛰️',satX,satY+12);
        // aim tick
        g.strokeStyle='#fde047';g.lineWidth=3;g.beginPath();
        g.moveTo(satX+Math.cos(cur.angle)*20,satY+Math.sin(cur.angle)*20);
        g.lineTo(satX+Math.cos(cur.angle)*38,satY+Math.sin(cur.angle)*38);g.stroke();}
    }
    if(cur.phase==='ready'||cur.phase==='over'){g.fillStyle='rgba(0,0,0,0.6)';g.fillRect(0,0,W,H);
      g.fillStyle='#fff';g.font='900 36px sans-serif';g.fillText('🛰️ FORGOTTEN WORLDS',W/2,H/2-24);
      g.font='600 18px sans-serif';g.fillText(cur.phase==='ready'?'Rotate the satellite. Blast the sky beasts.':`Score ${cur.score} · Stage ${cur.stage}`,W/2,H/2+18);}
  };
  useEffect(()=>{draw();}); // eslint-disable-line
  const btn=(label:string,key:string)=>(<button type="button" aria-label={label} className="btn-secondary !px-3 !py-3"
    onPointerDown={e=>{e.preventDefault();sRef.current.touch.add(key);}}
    onPointerUp={()=>sRef.current.touch.delete(key)} onPointerLeave={()=>sRef.current.touch.delete(key)}
    onPointerCancel={()=>sRef.current.touch.delete(key)}>{label}</button>);
  return (
    <div data-testid="forgotten-worlds-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-zenny={s.zenny}
      data-stage={s.stage} data-lives={s.lives} data-power={s.power} data-angle={s.angle.toFixed(2)} data-boss={s.boss?1:0}>
      <Hud items={[['Score',s.score],['Stage',s.stage],['Kills',`${Math.min(s.kills,s.quota)}/${s.quota}`],['Zenny 🪙',s.zenny],['Sat power',s.power],['Lives','🧙'.repeat(Math.max(0,s.lives))],['Best',best]]}>
        {s.phase==='paused'
          ?<button type="button" className="btn-primary" onClick={()=>{sRef.current.phase='play';sync();}}><Play size={15}/> Resume</button>
          :<button type="button" className="btn-secondary" onClick={()=>{if(sRef.current.phase==='play')sRef.current.phase='paused';sync();}}><Pause size={15}/> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15}/> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-orange-50 px-4 py-2 text-sm font-medium dark:bg-orange-950/40" aria-live="polite">{s.phase==='paused'?'Paused.':s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Forgotten Worlds game area"/>
        {(s.phase==='ready'||s.phase==='over')&&<button type="button" className="btn-primary absolute left-1/2 top-[62%] -translate-x-1/2 !px-8 !py-3" onClick={start}>{s.phase==='ready'?'▶ Take flight':'Fly again ▶'}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {btn('◀','ArrowLeft')}{btn('▲','ArrowUp')}{btn('▼','ArrowDown')}{btn('▶','ArrowRight')}
        {btn('↺ Sat','z')}{btn('↻ Sat','x')}{btn('🔥 Fire',' ')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows fly · Z/X rotate satellite aim · Space fires both guns · grab 🪙 zenny and ⚡ power</p>
    </div>
  );
}
