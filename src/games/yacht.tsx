import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

const PIPS: Record<number, number[]> = {1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]};
const DieFace=({d}:{d:number})=>(<span className="grid grid-cols-3 gap-0.5 p-1" aria-hidden="true">{[0,1,2,3,4,5,6,7,8].map(i=>(
  <span key={i} className={`h-3 w-3 rounded-full ${PIPS[d]?.includes(i)?'bg-neutral-900 dark:bg-white':'bg-transparent'}`}/>))}</span>);
const colorCls=(_d:number)=>'text-neutral-900 dark:text-white';
interface Cat{key:string;name:string;score:(d:number[])=>number}
const counts=(d:number[])=>{const c=[0,0,0,0,0,0,0];d.forEach(x=>c[x]++);return c;};
// Yacht: the Korean five-dice game (Yacht Dice) vs CPU, 12 categories.
// Ones..Sixes, Choice (sum), Four of a Kind (sum), Full House (sum),
// Small Straight 15, Large Straight 30, Yacht (five of a kind) 50.
// Upper-section bonus +35 when Ones..Sixes total 63 or more.
const sum=(d:number[])=>d.reduce((a,b)=>a+b,0);
const CATS:Cat[]=[
 ...[1,2,3,4,5,6].map(n=>({key:'n'+n,name:['Ones','Twos','Threes','Fours','Fives','Sixes'][n-1],score:(d:number[])=>d.filter(x=>x===n).length*n})),
 {key:'choice',name:'Choice (sum of all)',score:d=>sum(d)},
 {key:'four',name:'Four of a Kind (sum)',score:d=>counts(d).some(c=>c>=4)?sum(d):0},
 {key:'full',name:'Full House (sum)',score:d=>{const c=counts(d);return (c.includes(3)&&c.includes(2))||c.includes(5)?sum(d):0;}},
 {key:'small',name:'Small Straight (15)',score:d=>{const u=new Set(d);return [[1,2,3,4],[2,3,4,5],[3,4,5,6]].some(s=>s.every(x=>u.has(x)))?15:0;}},
 {key:'large',name:'Large Straight (30)',score:d=>{const u=[...new Set(d)].sort().join('');return u==='12345'||u==='23456'?30:0;}},
 {key:'yacht',name:'YACHT (five of a kind, 50)',score:d=>counts(d).some(c=>c===5)?50:0},
];
const UPPER=['n1','n2','n3','n4','n5','n6'];
const bonus=(m:Record<string,number>)=>UPPER.reduce((a,k)=>a+(m[k]??0),0)>=63?35:0;
const totalWithBonus=(m:Record<string,number>)=>total(m)+bonus(m);
interface S{phase:'roll'|'cpu'|'paused'|'over';prev:string;dice:number[];held:boolean[];rollsLeft:number;round:number;
  mine:Record<string,number>;cpu:Record<string,number>;cpuDice:number[];rolls:number;msg:string}
const fresh=():S=>({phase:'roll',prev:'',dice:[0,0,0,0,0],held:[false,false,false,false,false],rollsLeft:3,round:1,
  mine:{},cpu:{},cpuDice:[0,0,0,0,0],rolls:0,msg:'Roll! Ones to Sixes, Choice, Four of a Kind, Full House, Straights and the mighty YACHT. Upper section 63+ earns +35 bonus!'});
const total=(m:Record<string,number>)=>Object.values(m).reduce((a,b)=>a+b,0);

export default function Yacht(){
  const ref=useRef<S>(fresh());const[,setTick]=useState(0);const sync=()=>setTick(t=>t+1);
  const{best,submit}=useHighScore('yacht');const s=ref.current;
  const roll=()=>{const cur=ref.current;if(cur.phase!=='roll'||cur.rollsLeft<=0)return;
    cur.dice=cur.dice.map((d,i)=>cur.held[i]&&d?d:1+Math.floor(Math.random()*6));
    cur.rollsLeft--;cur.rolls++;sfx.click();
    cur.msg=cur.rollsLeft?`${cur.rollsLeft} roll${cur.rollsLeft>1?'s':''} left — hold dice, roll again, or pick a category.`:'No rolls left — pick a category!';
    sync();};
  const pick=(key:string)=>{const cur=ref.current;if(cur.phase!=='roll'||cur.rollsLeft===3||cur.mine[key]!==undefined)return;
    const cat=CATS.find(c=>c.key===key)!;const pts=cat.score(cur.dice); cur.mine[key]=pts;
    cur.msg=`You scored ${pts} in ${cat.name}. CPU is rolling…`;pts?sfx.score():sfx.hit();
    cur.phase='cpu';sync();};
  useEffect(()=>{ if(s.phase!=='cpu')return;
    const t=setTimeout(()=>{const cur=ref.current;
      // CPU: 3 greedy rolls keeping the most common value/colour
      let dice=[0,0,0,0,0].map(()=>1+Math.floor(Math.random()*6));
      for(let r=0;r<2;r++){const c=counts(dice);const mode=c.indexOf(Math.max(...c));
        dice=dice.map(d=>d>=4||d===mode?d:1+Math.floor(Math.random()*6));}
      cur.cpuDice=dice;
      const open=CATS.filter(c=>cur.cpu[c.key]===undefined);
      const bestCat=open.sort((a,b)=>b.score(dice)-a.score(dice))[0];
      cur.cpu[bestCat.key]=bestCat.score(dice);cur.rolls++;
      if(cur.round>=12){cur.phase='over';const mt=totalWithBonus(cur.mine),ct=totalWithBonus(cur.cpu);submit(mt);
        cur.msg=mt>ct?`🏆 You win ${mt}–${ct}! Yacht champion!`:mt<ct?`CPU wins ${ct}–${mt}. So close!`:`🤝 Drawn ${mt}–${ct}!`;
        if(mt>ct)sfx.win();else sfx.over();
      } else {cur.round++;cur.dice=[0,0,0,0,0];cur.held=[false,false,false,false,false];cur.rollsLeft=3;cur.phase='roll';
        cur.msg=`CPU rolled ${dice.join('-')} for ${bestCat.score(dice)} in ${bestCat.name}. Round ${cur.round} — your roll!`;}
      sync();},900);
    return ()=>clearTimeout(t);
  }); // eslint-disable-line
  useKeys(e=>{if(e.key===' '){e.preventDefault();roll();}},[]); // eslint-disable-line
  return (
    <div data-testid="yacht-board" data-phase={s.phase} data-round={s.round} data-rolls={s.rolls} data-score={totalWithBonus(s.mine)} data-cpu={totalWithBonus(s.cpu)} data-filled={Object.keys(s.mine).length}>
      <Hud items={[['You',totalWithBonus(s.mine)],['CPU',totalWithBonus(s.cpu)],['Round',`${s.round}/12`],['Filled',`${Object.keys(s.mine).length}/12`],['Upper',`${UPPER.reduce((a,k)=>a+(s.mine[k]??0),0)}/63`],['Best',best]]}>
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
      <p className="mt-3 text-center text-xs opacity-60">12 categories · Small Straight 15 · Large Straight 30 · YACHT 50 · upper section 63+ = +35 bonus · Space rolls, click dice to hold</p>
    </div>
  );
}
