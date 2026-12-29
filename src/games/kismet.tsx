import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Kismet: Yahtzee's colourful cousin. Pip colours: 1&6 black, 2&5 red,
// 3&4 green — enabling Flush, Two Pair Same Colour and Full House Same
// Colour. 15 categories, three rolls, vs CPU. Upper bonus +35 at 63+.
const PIPS: Record<number, number[]> = {1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
const DieFace=({d}:{d:number})=>(<span className="grid grid-cols-3 gap-0.5 p-1" aria-hidden="true">{[0,1,2,3,4,5,6,7,8].map(i=>(
  <span key={i} className={`h-3 w-3 rounded-full ${PIPS[d]?.includes(i)?(colorOf(d)==='red'?'bg-red-600':colorOf(d)==='green'?'bg-emerald-600':'bg-neutral-900'):'bg-transparent'}`}/>))}</span>);
const colorOf=(d:number)=> d===1||d===6?'black':d===2||d===5?'red':'green';
const colorCls=(d:number)=> colorOf(d)==='red'?'text-red-600':colorOf(d)==='green'?'text-emerald-600':'text-neutral-900 dark:text-white';
interface Cat{key:string;name:string;score:(d:number[])=>number}
const counts=(d:number[])=>{const c=[0,0,0,0,0,0,0];d.forEach(x=>c[x]++);return c;};
const sum=(d:number[])=>d.reduce((a,b)=>a+b,0);
const CATS:Cat[]=[
 ...[1,2,3,4,5,6].map(n=>({key:`n${n}`,name:`${['Ones','Twos','Threes','Fours','Fives','Sixes'][n-1]}`,score:(d:number[])=>d.filter(x=>x===n).length*n})),
 {key:'twopair',name:'Two Pair Same Colour',score:d=>{const c=counts(d);const pairs=[1,2,3,4,5,6].filter(n=>c[n]>=2);
   return pairs.some(a=>pairs.some(b=>b>a&&colorOf(a)===colorOf(b)))?sum(d):0;}},
 {key:'three',name:'Three of a Kind',score:d=>counts(d).some(c=>c>=3)?sum(d):0},
 {key:'straight',name:'Straight',score:d=>{const u=[...new Set(d)].sort().join('');return u==='12345'||u==='23456'?30:0;}},
 {key:'flush',name:'Flush (one colour)',score:d=>d.every(x=>colorOf(x)===colorOf(d[0]))?35:0},
 {key:'full',name:'Full House',score:d=>{const c=counts(d);return c.includes(3)&&c.includes(2)?sum(d)+15:0;}},
 {key:'fullcolor',name:'Full House Same Colour',score:d=>{const c=counts(d);
   return c.includes(3)&&c.includes(2)&&d.every(x=>colorOf(x)===colorOf(d[0]))?sum(d)+20:0;}},
 {key:'four',name:'Four of a Kind',score:d=>counts(d).some(c=>c>=4)?sum(d)+25:0},
 {key:'yarborough',name:'Yarborough',score:d=>sum(d)},
 {key:'kismet',name:'KISMET (five of a kind)',score:d=>counts(d).some(c=>c===5)?sum(d)+50:0},
];
interface S{phase:'roll'|'cpu'|'paused'|'over';prev:string;dice:number[];held:boolean[];rollsLeft:number;round:number;
  mine:Record<string,number>;cpu:Record<string,number>;cpuDice:number[];rolls:number;msg:string}
const fresh=():S=>({phase:'roll',prev:'',dice:[0,0,0,0,0],held:[false,false,false,false,false],rollsLeft:3,round:1,
  mine:{},cpu:{},cpuDice:[0,0,0,0,0],rolls:0,msg:'Roll the coloured dice! 1&6 black, 2&5 red, 3&4 green. Click dice to hold.'});
const total=(m:Record<string,number>)=>{const base=Object.values(m).reduce((a,b)=>a+b,0);
  const upper=[1,2,3,4,5,6].reduce((a,n)=>a+(m[`n${n}`]||0),0);return base+(upper>=63?35:0);};

export default function Kismet(){
  const ref=useRef<S>(fresh());const[,setTick]=useState(0);const sync=()=>setTick(t=>t+1);
  const{best,submit}=useHighScore('kismet');const s=ref.current;
  const roll=()=>{const cur=ref.current;if(cur.phase!=='roll'||cur.rollsLeft<=0)return;
    cur.dice=cur.dice.map((d,i)=>cur.held[i]&&d?d:1+Math.floor(Math.random()*6));
    cur.rollsLeft--;cur.rolls++;sfx.click();
    cur.msg=cur.rollsLeft?`${cur.rollsLeft} roll${cur.rollsLeft>1?'s':''} left — hold dice, roll again, or pick a category.`:'No rolls left — pick a category!';
    sync();};
  const pick=(key:string)=>{const cur=ref.current;if(cur.phase!=='roll'||cur.rollsLeft===3||cur.mine[key]!==undefined)return;
    const cat=CATS.find(c=>c.key===key)!;const pts=cat.score(cur.dice);cur.mine[key]=pts;
    cur.msg=`You scored ${pts} in ${cat.name}. CPU is rolling…`;pts?sfx.score():sfx.hit();
    cur.phase='cpu';sync();};
  useEffect(()=>{ if(s.phase!=='cpu')return;
    const t=setTimeout(()=>{const cur=ref.current;
      // CPU: 3 greedy rolls keeping the most common value/colour
      let dice=[0,0,0,0,0].map(()=>1+Math.floor(Math.random()*6));
      for(let r=0;r<2;r++){const c=counts(dice);const mode=c.indexOf(Math.max(...c));
        dice=dice.map(d=>d===mode||colorOf(d)===colorOf(mode)?d:1+Math.floor(Math.random()*6));}
      cur.cpuDice=dice;
      const open=CATS.filter(c=>cur.cpu[c.key]===undefined);
      const bestCat=open.sort((a,b)=>b.score(dice)-a.score(dice))[0];
      cur.cpu[bestCat.key]=bestCat.score(dice);cur.rolls++;
      if(cur.round>=15){cur.phase='over';const mt=total(cur.mine),ct=total(cur.cpu);submit(mt);
        cur.msg=mt>ct?`🏆 You win ${mt}–${ct}! Kismet champion!`:mt<ct?`CPU wins ${ct}–${mt}. So close!`:`🤝 Drawn ${mt}–${ct}!`;
        if(mt>ct)sfx.win();else sfx.over();
      } else {cur.round++;cur.dice=[0,0,0,0,0];cur.held=[false,false,false,false,false];cur.rollsLeft=3;cur.phase='roll';
        cur.msg=`CPU rolled ${dice.join('-')} for ${bestCat.score(dice)} in ${bestCat.name}. Round ${cur.round} — your roll!`;}
      sync();},900);
    return ()=>clearTimeout(t);
  }); // eslint-disable-line
  useKeys(e=>{if(e.key===' '){e.preventDefault();roll();}},[]); // eslint-disable-line
  const upper=[1,2,3,4,5,6].reduce((a,n)=>a+(s.mine[`n${n}`]||0),0);
  return (
    <div data-testid="kismet-board" data-phase={s.phase} data-round={s.round} data-rolls={s.rolls} data-score={total(s.mine)} data-cpu={total(s.cpu)} data-filled={Object.keys(s.mine).length}>
      <Hud items={[['You',total(s.mine)],['CPU',total(s.cpu)],['Round',`${s.round}/15`],['Upper',`${upper}/63`],['Best',best]]}>
        {s.phase==='paused'
          ?<button type="button" className="btn-primary" onClick={()=>{ref.current.phase='roll';sync();}}><Play size={15}/> Resume</button>
          :<button type="button" className="btn-secondary" onClick={()=>{if(ref.current.phase==='roll')ref.current.phase='paused';sync();}}><Pause size={15}/> Pause</button>}
        <button type="button" className="btn-secondary" onClick={()=>{ref.current=fresh();sync();}}><RotateCcw size={15}/> Restart</button>
      </Hud>
      <p className="mb-3 min-h-10 rounded-xl bg-violet-50 px-4 py-2 text-sm font-medium dark:bg-violet-950/40" aria-live="polite">{s.phase==='paused'?'Paused.':s.msg}</p>
      <div className="flex justify-center gap-2" aria-label="Dice">
        {s.dice.map((d,i)=>(
          <button key={i} type="button" aria-label={`Die ${d||'not rolled'}${s.held[i]?' held':''}`}
            disabled={s.phase!=='roll'||!d||s.rollsLeft===0}
            onClick={()=>{ref.current.held[i]=!ref.current.held[i];sync();}}
            className={`grid h-20 w-16 place-items-center rounded-2xl border-2 bg-white text-6xl shadow dark:bg-neutral-900 ${d?colorCls(d):''} ${s.held[i]?'border-violet-500 ring-2 ring-violet-400':'border-neutral-300 dark:border-neutral-700'}`}>
            {d?<DieFace d={d}/>:'🎲'}
          </button>))}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {s.phase==='roll'&&<button type="button" className="btn-primary !px-8 !py-3" disabled={s.rollsLeft<=0} onClick={roll}>🎲 Roll ({s.rollsLeft} left)</button>}
        {s.phase==='over'&&<button type="button" className="btn-primary !px-8 !py-3" onClick={()=>{ref.current=fresh();sync();}}>Play again ▶</button>}
        {s.cpuDice[0]>0&&<span className="self-center text-sm opacity-70">CPU last: {s.cpuDice.join('-')}</span>}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {CATS.map(cat=>{const used=s.mine[cat.key]!==undefined;const preview=s.rollsLeft<3&&s.dice[0]?cat.score(s.dice):null;
          return (
          <button key={cat.key} type="button" disabled={used||s.phase!=='roll'||s.rollsLeft===3} onClick={()=>pick(cat.key)}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-sm ${used?'border-neutral-200 opacity-60 dark:border-neutral-800':'border-violet-300 hover:bg-violet-50 dark:border-violet-800 dark:hover:bg-violet-950/40'}`}>
            <span className="font-bold">{cat.name}</span>
            <span>{used?<b>{s.mine[cat.key]}</b>:preview!==null?<span className="font-black text-violet-600">+{preview}</span>:''}
              <span className="ml-2 text-xs opacity-50">CPU {s.cpu[cat.key]??'—'}</span></span>
          </button>);})}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Pip colours: 1&6 black · 2&5 red · 3&4 green · Flush 35 · Straight 30 · upper bonus +35 at 63 · Space rolls, click dice to hold</p>
    </div>
  );
}
