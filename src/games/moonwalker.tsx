import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { beep, sfx, useHighScore, useRaf } from '../lib/game';

// Moonwalker: rescue the hidden kids in each stage, spin-dance attack
// (X) makes gangsters dance away, hat throw (Z), then face Mr. Big.
const W=720,H=440,GROUND=392;
interface Ent{x:number;y:number;vx:number;vy:number;kind:string;t:number;hp:number;state:string}
const rnd=(a:number,b:number)=>a+Math.random()*(b-a);
export default function Moonwalker(){
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const sRef=useRef({phase:'ready' as 'ready'|'play'|'paused'|'over',x:80,y:GROUND,vx:0,vy:0,facing:1,onGround:true,
    foes:[] as Ent[],kids:[] as Ent[],hats:[] as Ent[],score:0,lives:3,stage:1,kills:0,rescued:0,quota:3,dance:100,spinT:0,invuln:0,boss:false,
    keys:new Set<string>(),touch:new Set<string>(),msg:'Find the hidden kids! X = dance attack, Z = hat throw.'});
  const[,setTick]=useState(0);const{best,submit}=useHighScore('moonwalker');const s=sRef.current;const sync=()=>setTick(t=>t+1);
  const startStage=(stage:number)=>{const cur=sRef.current;cur.stage=stage;cur.quota=2+stage;cur.rescued=0;cur.boss=false;
    cur.x=80;cur.y=GROUND;cur.vx=0;cur.vy=0;cur.hats=[];cur.dance=100;
    cur.kids=Array.from({length:cur.quota},(_,i)=>({x:180+i*(460/cur.quota)+rnd(-30,30),y:GROUND,vx:0,vy:0,kind:'kid',t:0,hp:1,state:'hidden'}));
    cur.foes=Array.from({length:3+stage},(_,i)=>({x:rnd(260,680),y:GROUND,vx:rnd(-50,50),vy:0,kind:i%3===2?'dog':'gangster',t:rnd(0,2),hp:i%3===2?1:2,state:'walk'}));
    cur.msg=`Stage ${stage} — ${cur.quota} kids are hidden behind doors 🚪. Walk to a door to free one!`;};
  const start=()=>{const cur=sRef.current;cur.score=0;cur.lives=3;cur.kills=0;cur.invuln=1;startStage(1);cur.phase='play';sync();};
  const hurt=(why:string)=>{const cur=sRef.current;cur.lives--;sfx.over();
    if(cur.lives<=0){cur.phase='over';submit(cur.score);cur.msg=`💥 ${why} Score ${cur.score}.`;}
    else{cur.x=80;cur.y=GROUND;cur.vx=0;cur.vy=0;cur.invuln=3;cur.msg=`💥 ${why} ${cur.lives} lives left.`;}};
  useEffect(()=>{const dn=(e:KeyboardEvent)=>{if(e.key.startsWith('Arrow')||e.key===' ')e.preventDefault();
      sRef.current.keys.add(e.key.length===1?e.key.toLowerCase():e.key);
      if(e.key===' '&&(sRef.current.phase==='ready'||sRef.current.phase==='over'))start();};
    const up=(e:KeyboardEvent)=>sRef.current.keys.delete(e.key.length===1?e.key.toLowerCase():e.key);
    window.addEventListener('keydown',dn);window.addEventListener('keyup',up);
    return()=>{window.removeEventListener('keydown',dn);window.removeEventListener('keyup',up);};
  },[]); // eslint-disable-line
  useRaf(s.phase==='play',dt=>{
    const cur=sRef.current;const keys=new Set([...cur.keys,...cur.touch]);
    cur.invuln=Math.max(0,cur.invuln-dt);cur.spinT=Math.max(0,cur.spinT-dt);
    cur.dance=Math.min(100,cur.dance+9*dt);
    const ax=(keys.has('ArrowRight')||keys.has('d')?1:0)-(keys.has('ArrowLeft')||keys.has('a')?1:0);
    if(ax)cur.facing=ax;
    cur.vx=ax*235;cur.x=Math.max(30,Math.min(W-30,cur.x+cur.vx*dt));
    if((keys.has('ArrowUp')||keys.has('w')||keys.has(' '))&&cur.onGround){cur.vy=-560;cur.onGround=false;beep(700,0.07,'sine',0.03);}
    cur.vy+=1500*dt;cur.y+=cur.vy*dt;
    // platforms
    const plats=[{x:120,y:300,w:150},{x:330,y:238,w:150},{x:520,y:300,w:150}];
    cur.onGround=false;
    if(cur.y>=GROUND){cur.y=GROUND;cur.vy=0;cur.onGround=true;}
    for(const p of plats)if(cur.vy>=0&&cur.x>p.x&&cur.x<p.x+p.w&&cur.y>=p.y&&cur.y<p.y+26){cur.y=p.y;cur.vy=0;cur.onGround=true;}
    if(keys.has('x')&&cur.dance>=25&&cur.spinT<=0){cur.keys.delete('x');cur.touch.delete('x');cur.dance-=25;cur.spinT=0.55;
      let hit=0;for(const f of cur.foes)if(Math.abs(f.x-cur.x)<150&&Math.abs(f.y-cur.y)<90){f.hp-=2;hit++;}
      cur.msg=hit?`🕺 Dance attack! ${hit} foe${hit>1?'s':''} dancing away!`:'🕺 You spin… nobody in range.';
      beep(1046,0.12,'triangle',0.05);}
    if(keys.has('z')){cur.keys.delete('z');cur.touch.delete('z');
      cur.hats.push({x:cur.x+cur.facing*24,y:cur.y-52,vx:cur.facing*430,vy:0,kind:'hat',t:0.9,hp:1,state:''});beep(900,0.05,'square',0.025);}
    for(const h of cur.hats){h.x+=h.vx*dt;h.t-=dt;
      for(const f of cur.foes)if(f.hp>0&&Math.abs(h.x-f.x)<28&&Math.abs(h.y-(f.y-40))<42){f.hp--;h.t=0;}}
    cur.hats=cur.hats.filter(h=>h.t>0&&h.x>0&&h.x<W);
    for(const k of cur.kids)if(k.state==='hidden'&&Math.abs(k.x-cur.x)<36&&cur.y>GROUND-40){
      k.state='free';cur.rescued++;cur.score+=500;cur.msg=`🧒 Kid rescued! ${cur.rescued}/${cur.quota} (+500)`;sfx.score();
      if(cur.rescued>=cur.quota&&!cur.boss){cur.boss=true;
        cur.foes.push({x:640,y:GROUND,vx:-40,vy:0,kind:'boss',t:1,hp:10+cur.stage*3,state:'walk'});
        cur.msg='👹 Mr. Big appears! Dance and hat-throw him down!';}}
    for(const f of cur.foes){f.t-=dt;
      const sp=f.kind==='dog'?120:f.kind==='boss'?62:72;
      f.x+=Math.sign(cur.x-f.x)*sp*dt*(f.kind==='gangster'&&Math.abs(cur.x-f.x)<90?0.2:1);
      f.x=Math.max(30,Math.min(W-30,f.x));
      if(f.kind==='gangster'&&f.t<=0&&Math.abs(cur.x-f.x)<330){f.t=rnd(2.2,3.6);
        cur.hats.push({x:f.x,y:f.y-52,vx:Math.sign(cur.x-f.x)*300,vy:0,kind:'bullet',t:1.4,hp:1,state:''});}
      if(f.kind==='boss'&&f.t<=0){f.t=rnd(1.6,2.6);
        cur.hats.push({x:f.x,y:f.y-70,vx:Math.sign(cur.x-f.x)*340,vy:-40,kind:'bullet',t:1.6,hp:1,state:''});}
      if(cur.invuln<=0&&cur.spinT<=0&&Math.abs(f.x-cur.x)<30&&Math.abs(f.y-cur.y)<56){hurt(f.kind==='dog'?'Bitten by a guard dog!':'Caught by a gangster!');draw();sync();return;}
    }
    for(const h of cur.hats)if(h.kind==='bullet'){h.y+=h.vy*dt;h.vy+=60*dt;
      if(cur.invuln<=0&&Math.abs(h.x-cur.x)<22&&Math.abs(h.y-(cur.y-46))<44){hurt('Shot!');draw();sync();return;}}
    const before=cur.foes.length;
    cur.foes=cur.foes.filter(f=>{if(f.hp<=0){cur.kills++;cur.score+=f.kind==='boss'?2000:f.kind==='dog'?150:250;sfx.hit();return false;}return true;});
    if(cur.boss&&!cur.foes.some(f=>f.kind==='boss')&&before!==cur.foes.length){
      cur.score+=1000;cur.msg=`🎉 Stage ${cur.stage} clear! The kids are safe!`;sfx.win();startStage(cur.stage+1);}
    else if(cur.rescued>=cur.quota&&!cur.boss){/* boss spawning handled above */}
    draw();sync();
  });
  const draw=()=>{const cv=canvasRef.current;if(!cv)return;const g=cv.getContext('2d');if(!g)return;const cur=sRef.current;
    const grad=g.createLinearGradient(0,0,0,H);grad.addColorStop(0,'#1e1b4b');grad.addColorStop(0.8,'#312e81');grad.addColorStop(1,'#111827');
    g.fillStyle=grad;g.fillRect(0,0,W,H);
    g.font='46px serif';g.textAlign='center';g.fillText('🌕',648,64);
    g.fillStyle='#fde68a';for(let i=0;i<50;i++)g.fillRect((i*149)%W,(i*67)%220+20,2,2);
    // buildings + doors
    for(let i=0;i<6;i++){g.fillStyle=i%2?'#1f2937':'#273549';g.fillRect(i*122+6,150,110,GROUND-150);
      g.fillStyle='#facc15';for(let r=0;r<3;r++)for(let c=0;c<3;c++)if((i+r+c)%2)g.fillRect(i*122+22+c*30,170+r*44,16,22);}
    g.fillStyle='#0f172a';g.fillRect(0,GROUND,W,H-GROUND);
    g.strokeStyle='#e5e7eb';g.lineWidth=3;g.beginPath();g.moveTo(0,GROUND);g.lineTo(W,GROUND);g.stroke();
    g.fillStyle='#475569';for(const p of [{x:120,y:300,w:150},{x:330,y:238,w:150},{x:520,y:300,w:150}])g.fillRect(p.x,p.y,p.w,10);
    for(const k of cur.kids){g.font='44px serif';g.fillText(k.state==='hidden'?'🚪':'🧒',k.x,GROUND-4);
      if(k.state==='hidden'){g.font='18px serif';g.fillText('❓',k.x,GROUND-58);}}
    const emoji:Record<string,string>={gangster:'🕴️',dog:'🐕',boss:'👹'};
    for(const f of cur.foes){g.font=f.kind==='boss'?'66px serif':'44px serif';g.fillText(emoji[f.kind],f.x,f.y-2);
      if(f.kind==='boss'){g.fillStyle='#374151';g.fillRect(f.x-40,f.y-104,80,9);g.fillStyle='#ef4444';g.fillRect(f.x-40,f.y-104,80*Math.max(0,f.hp)/(10+cur.stage*3),9);}}
    for(const h of cur.hats){g.font='24px serif';g.fillText(h.kind==='hat'?'🎩':'•',h.x,h.y);}
    if(cur.phase==='play'||cur.phase==='paused'){
      if(cur.invuln<=0||Math.floor(performance.now()/110)%2===0){
        g.save();g.translate(cur.x,cur.y);g.scale(cur.facing*(cur.spinT>0?-1:1),1);
        g.font='54px serif';g.fillText(cur.spinT>0?'🕺':'🕴️',0,-2);g.restore();
        g.font='22px serif';g.fillText('🎩',cur.x,cur.y-64);}
    }
    // dance meter
    g.fillStyle='rgba(0,0,0,0.5)';g.fillRect(16,14,180,14);g.fillStyle='#e879f9';g.fillRect(16,14,180*cur.dance/100,14);
    g.fillStyle='#fff';g.font='900 11px sans-serif';g.textAlign='left';g.fillText('DANCE (X)',20,25);
    if(cur.phase==='ready'||cur.phase==='over'){g.fillStyle='rgba(0,0,0,0.6)';g.fillRect(0,0,W,H);
      g.fillStyle='#fff';g.font='900 40px sans-serif';g.textAlign='center';g.fillText('🌕 MOONWALKER',W/2,H/2-24);
      g.font='600 18px sans-serif';g.fillText(cur.phase==='ready'?'Rescue the kids. Dance. Beat Mr. Big.':`Score ${cur.score} · Stage ${cur.stage}`,W/2,H/2+18);}
  };
  useEffect(()=>{draw();}); // eslint-disable-line
  const btn=(label:string,key:string)=>(<button type="button" aria-label={label} className="btn-secondary !px-3 !py-3"
    onPointerDown={e=>{e.preventDefault();sRef.current.touch.add(key);}}
    onPointerUp={()=>sRef.current.touch.delete(key)} onPointerLeave={()=>sRef.current.touch.delete(key)}
    onPointerCancel={()=>sRef.current.touch.delete(key)}>{label}</button>);
  return (
    <div data-testid="moonwalker-board" data-phase={s.phase} data-score={s.score} data-kills={s.kills} data-rescued={s.rescued}
      data-quota={s.quota} data-stage={s.stage} data-lives={s.lives} data-x={Math.floor(s.x)} data-boss={s.boss?1:0}>
      <Hud items={[['Score',s.score],['Stage',s.stage],['Kids',`${s.rescued}/${s.quota}`],['Dance',`${Math.floor(s.dance)}%`],['Lives','🌕'.repeat(Math.max(0,s.lives))],['Best',best]]}>
        {s.phase==='paused'
          ?<button type="button" className="btn-primary" onClick={()=>{sRef.current.phase='play';sync();}}><Play size={15}/> Resume</button>
          :<button type="button" className="btn-secondary" onClick={()=>{if(sRef.current.phase==='play')sRef.current.phase='paused';sync();}}><Pause size={15}/> Pause</button>}
        <button type="button" className="btn-secondary" onClick={start}><RotateCcw size={15}/> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-indigo-50 px-4 py-2 text-sm font-medium dark:bg-indigo-950/40" aria-live="polite">{s.phase==='paused'?'Paused.':s.msg}</p>
      <div className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <canvas ref={canvasRef} width={W} height={H} className="block h-auto w-full" aria-label="Moonwalker game area"/>
        {(s.phase==='ready'||s.phase==='over')&&<button type="button" className="btn-primary absolute left-1/2 top-[62%] -translate-x-1/2 !px-8 !py-3" onClick={start}>{s.phase==='ready'?'▶ Moonwalk':'Dance again ▶'}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {btn('◀','ArrowLeft')}{btn('▲ Jump','ArrowUp')}{btn('▶','ArrowRight')}{btn('🕺 Dance','x')}{btn('🎩 Hat','z')}
      </div>
      <p className="mt-2 text-center text-xs opacity-60">Arrows move/jump · X dance attack (needs 25% meter) · Z hat throw · free every kid, then beat Mr. Big 👹</p>
    </div>
  );
}
