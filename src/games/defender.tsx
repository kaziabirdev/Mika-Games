import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Defender: wrap-around planet, landers steal humanoids — shoot the
// lander, catch the falling humanoid, set them down safely. Smart bombs,
// hyperspace, radar. Stargate variant adds the warp gate + invisio.
const W=720,H=440,WORLD=2400,GROUND=396;
interface Ent{x:number;y:number;vx:number;vy:number;kind:string;t:number;state:string;hp:number}
const rnd=(a:number,b:number)=>a+Math.random()*(b-a);
const wrapX=(x:number)=>((x%WORLD)+WORLD)%WORLD;
const dxWrap=(a:number,b:number)=>{let d=a-b;if(d>WORLD/2)d-=WORLD;if(d<-WORLD/2)d+=WORLD;return d;};

export function DefenderGame({variant}:{variant:'defender'|'stargate'}){
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const sRef=useRef({phase:'ready' as 'ready'|'play'|'paused'|'over',x:400,y:180,vx:0,vy:0,facing:1,
    humans:[] as Ent[],foes:[] as Ent[],bullets:[] as Ent[],shots:[] as Ent[],
    score:0,lives:3,wave:1,kills:0,rescued:0,bombs:3,fireT:0,invuln:0,baitT:25,portalX:1500,invisio:100,warps:0,carrying:false,
    keys:new Set<string>(),touch:new Set<string>(),msg:''});
  const[,setTick]=useState(0);const{best,submit}=useHighScore(variant);const s=sRef.current;
  const sync=()=>setTick(t=>t+1);
  const title=variant==='defender'?'DEFENDER':'STARGATE';
  const startWave=(wave:number)=>{const cur=sRef.current;cur.wave=wave;cur.bombs=Math.min(5,cur.bombs+1);cur.baitT=26-wave;
    cur.humans=Array.from({length:10},(_,i)=>({x:150+i*225+rnd(-50,50),y:GROUND-12,vx:0,vy:0,kind:'human',t:rnd(0,3),state:'ground',hp:1}));
    cur.foes=[];cur.bullets=[];cur.shots=[];cur.carrying=false;cur.portalX=rnd(300,2100);
    const landers=5+wave;
    for(let i=0;i<landers;i++)cur.foes.push({x:rnd(0,WORLD),y:rnd(50,170),vx:rnd(-40,40),vy:0,kind:'lander',t:rnd(0,3),state:'hunt',hp:1});
    for(let i=0;i<Math.min(4,wave);i++)cur.foes.push({x:rnd(0,WORLD),y:rnd(60,200),vx:rnd(-60,60),vy:0,kind:i%2?'pod':'bomber',t:rnd(1,3),state:'',hp:i%2?1:2});
    cur.msg=variant==='defender'?`Wave ${wave} — landers are stealing humanoids! Shoot, catch, set them down.`
      :`Wave ${wave} — fly through the 🌀 Stargate to warp to a humanoid in danger! C = invisio.`;
  };
  const start=()=>{const cur=sRef.current;cur.score=0;cur.lives=3;cur.kills=0;cur.rescued=0;cur.bombs=3;cur.warps=0;cur.invisio=100;
    cur.x=400;cur.y=180;cur.vx=0;cur.vy=0;cur.invuln=2;startWave(1);cur.phase='play';sync();};
  const die=(why:string)=>{const cur=sRef.current;cur.lives--;sfx.over();
    if(cur.carrying){const h=cur.humans.find(h=>h.state==='carried');if(h){h.state='falling';h.vy=20;}cur.carrying=false;}
    if(cur.lives<=0){cur.phase='over';submit(cur.score);cur.msg=`💥 ${why} Score ${cur.score}, rescued ${cur.rescued}.`;}
    else{cur.x=wrapX(cur.x+300);cur.y=150;cur.vx=0;cur.vy=0;cur.invuln=3;cur.shots=[];cur.msg=`💥 ${why} ${cur.lives} ships left.`;}
  };
  useEffect(()=>{const dn=(e:KeyboardEvent)=>{if(e.key.startsWith('Arrow')||e.key===' ')e.preventDefault();
      sRef.current.keys.add(e.key.length===1?e.key.toLowerCase():e.key);
      if(e.key===' '&&(sRef.current.phase==='ready'||sRef.current.phase==='over'))start();};
    const up=(e:KeyboardEvent)=>sRef.current.keys.delete(e.key.length===1?e.key.toLowerCase():e.key);
    window.addEventListener('keydown',dn);window.addEventListener('keyup',up);
    return()=>{window.removeEventListener('keydown',dn);window.removeEventListener('keyup',up);};
  },[]); // eslint-disable-line

  useRaf(s.phase==='play',dt=>{
    const cur=sRef.current;const keys=new Set([...cur.keys,...cur.touch]);
    cur.invuln=Math.max(0,cur.invuln-dt);cur.fireT-=dt;cur.baitT-=dt;
    const ax=(keys.has('ArrowRight')||keys.has('d')?1:0)-(keys.has('ArrowLeft')||keys.has('a')?1:0);
    const ay=(keys.has('ArrowDown')||keys.has('s')?1:0)-(keys.has('ArrowUp')||keys.has('w')?1:0);
    if(ax)cur.facing=ax;
    cur.vx+=ax*620*dt;cur.vy+=ay*520*dt;cur.vx*=Math.pow(0.25,dt);cur.vy*=Math.pow(0.18,dt);
    cur.vx=Math.max(-430,Math.min(430,cur.vx));cur.vy=Math.max(-280,Math.min(280,cur.vy));
    cur.x=wrapX(cur.x+cur.vx*dt);cur.y=Math.max(56,Math.min(GROUND-24,cur.y+cur.vy*dt));
    const invisible=variant==='stargate'&&keys.has('c')&&cur.invisio>0;
    if(invisible)cur.invisio=Math.max(0,cur.invisio-28*dt);else cur.invisio=Math.min(100,cur.invisio+7*dt);
    if((keys.has(' ')||keys.has('z'))&&cur.fireT<=0){cur.bullets.push({x:cur.x+cur.facing*24,y:cur.y,vx:cur.facing*760,vy:0,kind:'b',t:0.55,state:'',hp:1});cur.fireT=0.13;beep(880,0.04,'square',0.02);}
    if(keys.has('x')&&cur.bombs>0){keys.delete('x');cur.keys.delete('x');cur.touch.delete('x');cur.bombs--;
      const before=cur.foes.length;
      cur.foes=cur.foes.filter(f=>Math.abs(dxWrap(f.x,cur.x))>W/2);
      const killed=before-cur.foes.length;cur.kills+=killed;cur.score+=killed*150;
      cur.humans.forEach(h=>{if(h.state==='lifted'&&Math.abs(dxWrap(h.x,cur.x))<=W/2){h.state='falling';h.vy=10;}});
      cur.msg=`💣 Smart bomb! ${killed} aliens vaporised.`;sfx.hit();}
    if(variant==='defender'&&keys.has('c')){cur.keys.delete('c');cur.x=rnd(0,WORLD);cur.y=rnd(80,260);cur.invuln=Math.max(cur.invuln,0.6);cur.msg='🌀 Hyperspace!';beep(1200,0.12,'sine',0.04);}
    // stargate portal
    if(variant==='stargate'&&Math.abs(dxWrap(cur.x,cur.portalX))<26&&Math.abs(cur.y-210)<70&&cur.invuln<=0){
      const danger=cur.humans.find(h=>h.state==='lifted')||cur.humans.find(h=>h.state==='ground');
      cur.x=wrapX((danger?danger.x:cur.x+1200)-160);cur.y=170;cur.warps++;cur.invuln=1.2;cur.portalX=rnd(300,2100);
      cur.msg='🌀 Warped through the Stargate!';beep(1400,0.15,'sine',0.05);}
    for(const b of cur.bullets){b.x=wrapX(b.x+b.vx*dt);b.t-=dt;}
    cur.bullets=cur.bullets.filter(b=>b.t>0);
    // humans
    for(const h of cur.humans){
      if(h.state==='falling'){h.vy+=300*dt;h.y+=h.vy*dt;
        if(Math.abs(dxWrap(h.x,cur.x))<34&&Math.abs(h.y-cur.y)<30&&!cur.carrying){h.state='carried';cur.carrying=true;cur.msg='🙌 Caught! Lower them gently to the ground.';sfx.score();}
        else if(h.y>=GROUND-12){h.y=GROUND-12;if(h.vy>190){h.state='gone';cur.msg='😱 A humanoid was lost!';}else h.state='ground';h.vy=0;}}
      if(h.state==='carried'){h.x=cur.x;h.y=cur.y+26;
        if(cur.y>GROUND-70){h.state='ground';h.y=GROUND-12;cur.carrying=false;cur.rescued++;cur.score+=500;cur.msg='✅ Humanoid safe! +500';sfx.score();}}
    }
    // foes
    for(const f of cur.foes){f.t-=dt;
      if(f.kind==='lander'){
        if(f.state==='hunt'){const target=cur.humans.filter(h=>h.state==='ground').sort((a,b)=>Math.abs(dxWrap(a.x,f.x))-Math.abs(dxWrap(b.x,f.x)))[0];
          if(target){f.x=wrapX(f.x+Math.sign(dxWrap(target.x,f.x))*55*dt);
            if(Math.abs(dxWrap(target.x,f.x))<16){f.y+=58*dt;if(f.y>GROUND-40){target.state='lifted';f.state='lift';f.t=0;target.x=f.x;}}
            else f.y+=((130+Math.sin(f.t*2)*35)-f.y)*dt;}
          else f.x=wrapX(f.x+f.vx*dt);
        } else if(f.state==='lift'){f.y-=46*dt;const h=cur.humans.find(h=>h.state==='lifted'&&Math.abs(dxWrap(h.x,f.x))<20);
          if(h){h.x=f.x;h.y=f.y+24;}
          if(f.y<64){if(h)h.state='gone';f.kind='mutant';f.state='chase';cur.msg='👹 A humanoid became a MUTANT!';}}
      } else if(f.kind==='mutant'||f.kind==='baiter'||f.kind==='swarmer'){
        const sp=f.kind==='baiter'?235:f.kind==='swarmer'?175:150;
        if(!invisible){f.x=wrapX(f.x+Math.sign(dxWrap(cur.x,f.x))*sp*dt);f.y+=Math.sign(cur.y-f.y)*sp*0.62*dt;}
        f.y=Math.max(56,Math.min(GROUND-30,f.y));
      } else {f.x=wrapX(f.x+f.vx*dt);f.y+=Math.sin(performance.now()/600+f.t)*26*dt;
        if(f.kind==='bomber'&&f.t<=0){f.t=rnd(2.4,4);cur.shots.push({x:f.x,y:f.y+14,vx:rnd(-40,40),vy:130,kind:'mine',t:3,state:'',hp:1});}}
      if(f.t<=0&&(f.kind==='lander'||f.kind==='mutant')&&Math.abs(dxWrap(cur.x,f.x))<420&&!invisible){
        f.t=rnd(2.6,4.4);const dx=dxWrap(cur.x,f.x),dy=cur.y-f.y,l=Math.hypot(dx,dy)||1;
        cur.shots.push({x:f.x,y:f.y,vx:dx/l*185,vy:dy/l*185,kind:'shot',t:2.6,state:'',hp:1});}
      if(cur.invuln<=0&&!invisible&&Math.abs(dxWrap(f.x,cur.x))<30&&Math.abs(f.y-cur.y)<24){f.hp=0;die('Alien collision!');draw();sync();return;}
    }
    if(cur.baitT<=0){cur.baitT=30;cur.foes.push({x:wrapX(cur.x+700),y:120,vx:0,vy:0,kind:'baiter',t:2,state:'chase',hp:1});cur.msg='⚠️ Baiter incoming — hurry!';}
    // bullets vs foes
    for(const b of cur.bullets)for(const f of cur.foes){
      if(f.hp>0&&Math.abs(dxWrap(b.x,f.x))<26&&Math.abs(b.y-f.y)<22){b.t=0;f.hp--;
        if(f.hp<=0){cur.kills++;cur.score+=f.kind==='lander'?150:f.kind==='pod'?1000:f.kind==='baiter'?200:200;sfx.hit();
          if(f.kind==='lander'&&f.state==='lift'){const h=cur.humans.find(h=>h.state==='lifted'&&Math.abs(dxWrap(h.x,f.x))<24);if(h){h.state='falling';h.vy=0;cur.msg='🪂 Catch the falling humanoid!';}}
          if(f.kind==='pod')for(let i=0;i<4;i++)cur.foes.push({x:f.x+rnd(-30,30),y:f.y+rnd(-30,30),vx:0,vy:0,kind:'swarmer',t:2,state:'chase',hp:1});
        }}}
    cur.foes=cur.foes.filter(f=>f.hp>0);
    for(const sh of cur.shots){sh.x=wrapX(sh.x+sh.vx*dt);sh.y+=sh.vy*dt;sh.t-=dt;
      if(cur.invuln<=0&&!invisible&&Math.abs(dxWrap(sh.x,cur.x))<22&&Math.abs(sh.y-cur.y)<18){die('Shot down!');draw();sync();return;}}
    cur.shots=cur.shots.filter(sh=>sh.t>0&&sh.y<GROUND);
    if(!cur.humans.some(h=>h.state!=='gone')){die('All humanoids lost — planet destroyed!');draw();sync();return;}
    if(cur.foes.length===0){const alive=cur.humans.filter(h=>h.state!=='gone').length;cur.score+=alive*100;
      cur.msg=`🎉 Wave ${cur.wave} clear! Humanoid bonus +${alive*100}.`;sfx.win();startWave(cur.wave+1);}
    draw();sync();
  });
  const draw=()=>{const cv=canvasRef.current;if(!cv)return;const g=cv.getContext('2d');if(!g)return;const cur=sRef.current;
    const cam=cur.x-W/2;const sx=(x:number)=>W/2+dxWrap(x,cur.x);
    const grad=g.createLinearGradient(0,0,0,H);grad.addColorStop(0,'#020617');grad.addColorStop(0.75,'#172554');grad.addColorStop(1,'#365314');
    g.fillStyle=grad;g.fillRect(0,0,W,H);
    g.fillStyle='#fff';for(let i=0;i<70;i++){const x=((i*137-cam*0.3)%W+W)%W;g.fillRect(x,(i*53)%300+50,2,2);}
    // terrain
    g.strokeStyle='#f59e0b';g.lineWidth=3;g.beginPath();
    for(let px=0;px<=W;px+=24){const wx=wrapX(cam+px);const y=GROUND+Math.sin(wx/180)*10+Math.sin(wx/57)*5;px===0?g.moveTo(px,y):g.lineTo(px,y);}
    g.stroke();g.fillStyle='rgba(54,83,20,0.8)';g.lineTo(W,H);g.lineTo(0,H);g.fill();
    if(variant==='stargate'){g.font='64px serif';g.textAlign='center';g.fillText('🌀',sx(cur.portalX),232);
      g.fillStyle='#a5f3fc';g.font='900 12px sans-serif';g.fillText('STARGATE',sx(cur.portalX),252);}
    g.textAlign='center';
    for(const h of cur.humans){if(h.state==='gone')continue;g.font='24px serif';g.fillText(h.state==='lifted'||h.state==='falling'?'🙀':'🧑',sx(h.x),h.y);}
    const emoji:Record<string,string>={lander:'🛸',mutant:'👹',bomber:'💣',pod:'🫧',swarmer:'🐝',baiter:'🦇'};
    for(const f of cur.foes){g.font=f.kind==='lander'?'36px serif':'30px serif';g.fillText(emoji[f.kind]||'👾',sx(f.x),f.y);}
    g.fillStyle='#fde047';for(const b of cur.bullets)g.fillRect(sx(b.x)-16,b.y-2,32,4);
    g.fillStyle='#ef4444';for(const sh of cur.shots){g.beginPath();g.arc(sx(sh.x),sh.y,5,0,7);g.fill();}
    if(cur.phase==='play'||cur.phase==='paused'){
      if(cur.invuln<=0||Math.floor(performance.now()/110)%2===0){
        g.save();g.translate(W/2,cur.y);g.scale(cur.facing,1);g.font='42px serif';g.fillText('🚀',0,14);g.restore();}
      if(cur.carrying){g.font='22px serif';g.fillText('🧑',W/2,cur.y+44);}
    }
    // radar
    g.fillStyle='rgba(0,0,0,0.65)';g.fillRect(110,8,W-220,34);g.strokeStyle='#22c55e';g.strokeRect(110,8,W-220,34);
    const rx=(x:number)=>110+(wrapX(x)/WORLD)*(W-220);
    g.fillStyle='#facc15';for(const h of cur.humans)if(h.state!=='gone')g.fillRect(rx(h.x),34,3,3);
    g.fillStyle='#ef4444';for(const f of cur.foes)g.fillRect(rx(f.x),16,3,3);
    g.fillStyle='#fff';g.fillRect(rx(cur.x)-2,22,5,8);
    if(variant==='stargate'){g.fillStyle='#67e8f9';g.fillRect(rx(cur.portalX)-2,14,5,12);}
    if(cur.phase==='ready'||cur.phase==='over'){g.fillStyle='rgba(0,0,0,0.6)';g.fillRect(0,0,W,H);
      g.fillStyle='#fff';g.font='900 42px sans-serif';g.fillText(variant==='defender'?'🛸 DEFENDER':'🌀 STARGATE',W/2,H/2-24);
      g.font='600 18px sans-serif';g.fillText(cur.phase==='ready'?'Save the humanoids from the landers!':`Score ${cur.score} · Wave ${cur.wave}`,W/2,H/2+18);}
  };
  useEffect(()=>{draw();}); // eslint-disable-line
  const btn=(label:string,key:string)=>(<button type="button" aria-label={label} className="btn-secondary !px-3 !py-3"
    onPointerDown={e=>{e.preventDefault();sRef.current.touch.add(key);}}
    onPointerUp={()=>sRef.current.touch.delete(key)} onPointerLeave={()=>sRef.current.touch.delete(key)}
    onPointerCancel={()=>sRef.current.touch.delete(key)}>{label}</button>);
  const alive=s.humans.filter(h=>h.state!=='gone').length;
  return (
    <div data-testid={`${variant}-board`} data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-rescued={s.rescued}
      data-wave={s.wave} data-lives={s.lives} data-bombs={s.bombs} data-humans={alive} data-foes={s.foes.length} data-warps={s.warps} data-x={Math.floor(s.x)}>
      <Hud items={[['Score',s.score],['Wave',s.wave],['Humanoids',alive],['Rescued',s.rescued],['Bombs 💣',s.bombs],
        ...(variant==='stargate'?[['Invisio',`${Math.floor(s.invisio)}%`] as [string,string]]:[]),
        ['Ships','🚀'.repeat(Math.max(0,s.lives))],['Best',best]]}>
        {s.phase==='paused'
          ?<button type="button" className="btn-primary" onClick={()=>{sRef.current.phase='play';sync();}}><Play size={15}/> Resume</button>
          :<button type="button" className="btn-secondary" onClick={()=>{if(sRef.current.phase==='play')sRef.current.phase='paused';sync();}}><Pause size={15}/> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15}/> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase==='paused'?'Paused.':s.msg||`Save the humanoids, ${title} pilot!`}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label={`${title} game area`}/>
        {(s.phase==='ready'||s.phase==='over')&&<button type="button" className="btn-primary absolute left-1/2 top-[62%] -translate-x-1/2 !px-8 !py-3" onClick={start}>{s.phase==='ready'?'▶ Launch':'Fly again ▶'}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {btn('◀','ArrowLeft')}{btn('▲','ArrowUp')}{btn('▼','ArrowDown')}{btn('▶','ArrowRight')}
        {btn('🔥 Fire',' ')}{btn('💣 Bomb','x')}{btn(variant==='defender'?'🌀 Hyperspace':'👻 Invisio','c')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows/WASD thrust · Space fire · X smart bomb · {variant==='defender'?'C hyperspace':'C invisio (hold), fly through 🌀 to warp'} · radar: yellow humanoids, red aliens</p>
    </div>
  );
}
export default function Defender(){return <DefenderGame variant="defender"/>;}
