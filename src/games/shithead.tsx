import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore, useKeys } from '../lib/game';

// Shithead (streamlined, labelled): hand -> face-up -> blind face-down.
// Play equal/higher; 2 resets, 10 burns the pile, four of a kind burns.
// Cannot play? Pick up the whole pile. Last player holding cards loses.
const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const SUITS = ['♠','♥','♦','♣'];
const NAMES = ['You','Ana','Ben','Cleo'];
interface Card { r: number; s: number } // r 0=2 .. 12=A, 8=10
const shuffle = <T,>(a: T[]) => { const x=[...a]; for(let i=x.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[x[i],x[j]]=[x[j],x[i]];} return x; };
interface P { hand: Card[]; up: Card[]; down: Card[]; out: boolean }
interface S { phase:'play'|'paused'|'over'; prev:string; players:P[]; deck:Card[]; pile:Card[]; turn:number; plays:number; burns:number; pickups:number; outOrder:number[]; msg:string }
function fresh(): S {
  const deck = shuffle(RANKS.flatMap((_,r)=>SUITS.map((_,s)=>({r,s}))));
  const players: P[] = [0,1,2,3].map(()=>({hand:[],up:[],down:[],out:false}));
  for (let k=0;k<3;k++) for (const p of players) p.down.push(deck.pop()!);
  for (let k=0;k<3;k++) for (const p of players) p.up.push(deck.pop()!);
  for (let k=0;k<3;k++) for (const p of players) p.hand.push(deck.pop()!);
  players.forEach(p=>p.hand.sort((a,b)=>a.r-b.r));
  return { phase:'play', prev:'', players, deck, pile:[], turn:0, plays:0, burns:0, pickups:0, outOrder:[], msg:'Your turn — play equal or higher. 2 resets, 10 burns the pile!' };
}
const top = (s:S) => s.pile[s.pile.length-1];
const legal = (s:S,c:Card) => { const t=top(s); return !t || t.r===0 || c.r===0 || c.r===8 || c.r>=t.r; };
const sourceOf = (p:P): 'hand'|'up'|'down'|null => p.hand.length?'hand':p.up.length?'up':p.down.length?'down':null;

export default function Shithead() {
  const ref = useRef<S>(fresh()); const [,setTick]=useState(0); const sync=()=>setTick(t=>t+1);
  const {best,submit}=useHighScore('shithead'); const s=ref.current;
  const [sel,setSel]=useState<number[]>([]);
  const score = s.outOrder.includes(0) ? 1000-(s.outOrder.indexOf(0)*200)+s.burns*25 : s.burns*25 + Math.max(0,20-s.players[0].hand.length-s.players[0].up.length-s.players[0].down.length)*10;

  const advance=(cur:S)=>{
    // check outs
    cur.players.forEach((p,i)=>{ if(!p.out && !sourceOf(p)){p.out=true;cur.outOrder.push(i);} });
    const alive=cur.players.map((p,i)=>p.out?-1:i).filter(i=>i>=0);
    if (alive.length<=1){
      cur.phase='over';
      const loser=alive[0];
      cur.msg = loser===0 ? '💩 You are the Shithead! Everyone else escaped.' : `🏆 ${NAMES[loser]} is the Shithead — you escaped ${cur.outOrder.indexOf(0)+1}${['st','nd','rd'][cur.outOrder.indexOf(0)]||'th'}!`;
      submit(cur.outOrder.includes(0)?1000-cur.outOrder.indexOf(0)*200+cur.burns*25:cur.burns*25);
      if(loser!==0)sfx.win(); else sfx.over(); sync(); return;
    }
    do { cur.turn=(cur.turn+1)%4; } while(cur.players[cur.turn].out);
    setSel([]); sync();
  };
  const playCards=(cur:S,pi:number,cards:Card[],src:'hand'|'up'|'down')=>{
    const p=cur.players[pi];
    p[src]=p[src].filter(c=>!cards.includes(c));
    cur.pile.push(...cards); cur.plays++;
    // draw back to 3 from deck while hand phase
    while(p.hand.length<3 && cur.deck.length && src==='hand') p.hand.push(cur.deck.pop()!);
    p.hand.sort((a,b)=>a.r-b.r);
    const four = cur.pile.length>=4 && cur.pile.slice(-4).every(c=>c.r===cards[0].r);
    if (cards[0].r===8 || four){
      cur.msg=`🔥 ${NAMES[pi]} burns the pile${four?' with four of a kind':''}! ${NAMES[pi]} plays again.`;
      cur.pile=[]; cur.burns++; sfx.score();
      cur.players.forEach((q,i)=>{ if(!q.out && !sourceOf(q)){q.out=true;cur.outOrder.push(i);} });
      if (cur.players[pi].out) advance(cur); else { setSel([]); sync(); }
      return;
    }
    cur.msg=`${NAMES[pi]} played ${cards.map(c=>RANKS[c.r]+SUITS[c.s]).join(' ')}.`;
    sfx.click(); advance(cur);
  };
  const pickup=(cur:S,pi:number,extra?:Card)=>{
    const p=cur.players[pi];
    p.hand.push(...cur.pile); if(extra)p.hand.push(extra);
    p.hand.sort((a,b)=>a.r-b.r); cur.pile=[]; cur.pickups++;
    cur.msg=`😖 ${NAMES[pi]} picks up the pile (${p.hand.length} cards in hand).`;
    sfx.hit(); advance(cur);
  };
  const humanPlay=()=>{
    const cur=ref.current; if(cur.phase!=='play'||cur.turn!==0||!sel.length)return;
    const src=sourceOf(cur.players[0]); if(!src||src==='down')return;
    const cards=sel.map(i=>cur.players[0][src][i]);
    if(!cards.every(c=>c.r===cards[0].r)||!legal(cur,cards[0])){cur.msg='⚠️ Those cards cannot go on that pile.';sync();return;}
    playCards(cur,0,cards,src);
  };
  const blind=(i:number)=>{
    const cur=ref.current; if(cur.phase!=='play'||cur.turn!==0)return;
    const p=cur.players[0]; if(sourceOf(p)!=='down')return;
    const c=p.down[i]; p.down.splice(i,1); cur.plays++;
    if(legal(cur,c)){ cur.pile.push(c); cur.msg=`🎲 Blind flip: ${RANKS[c.r]}${SUITS[c.s]} — it plays!`;
      if(c.r===8){cur.pile=[];cur.burns++;cur.msg+=' 🔥 Burn! Play again.';sync();return;}
      advance(cur);
    } else { cur.msg=`🎲 Blind flip: ${RANKS[c.r]}${SUITS[c.s]} — too low!`; pickup(cur,0,c); }
  };
  // CPU turns
  useEffect(()=>{
    if(s.phase!=='play'||s.turn===0)return;
    const t=setTimeout(()=>{
      const cur=ref.current; if(cur.phase!=='play'||cur.turn===0)return;
      const pi=cur.turn,p=cur.players[pi],src=sourceOf(p); if(!src){advance(cur);return;}
      if(src==='down'){ const c=p.down.pop()!; cur.plays++;
        if(legal(cur,c)){cur.pile.push(c);cur.msg=`${NAMES[pi]} flips blind ${RANKS[c.r]}${SUITS[c.s]}.`;
          if(c.r===8){cur.pile=[];cur.burns++;sync();return;} advance(cur);}
        else pickup(cur,pi,c);
        return;
      }
      const opts=p[src].filter(c=>legal(cur,c)).sort((a,b)=>(a.r===0?99:a.r)-(b.r===0?99:b.r));
      if(!opts.length){pickup(cur,pi);return;}
      const rank=opts[0].r; const cards=p[src].filter(c=>c.r===rank);
      playCards(cur,pi,src==='hand'?cards:cards.slice(0,1),src);
    },750);
    return ()=>clearTimeout(t);
  }); // eslint-disable-line
  useKeys(e=>{ if(e.key==='Enter')humanPlay(); },[sel]); // eslint-disable-line
  const mySrc=sourceOf(s.players[0]);
  const cardBtn=(c:Card,i:number,src:'hand'|'up')=>(
    <button key={`${src}-${c.r}-${c.s}-${i}`} type="button" aria-label={`Card ${RANKS[c.r]} of ${SUITS[c.s]}`}
      disabled={!(s.phase==='play'&&s.turn===0&&mySrc===src)}
      onClick={()=>setSel(prev=>{const cur=prev.filter(x=>x<100); return cur.includes(i)?cur.filter(x=>x!==i):(cur.length&&s.players[0][src][cur[0]].r!==c.r?[i]:[...cur,i]);})}
      className={`h-16 w-11 rounded-lg border-2 bg-white text-base font-bold shadow ${c.s%2?'text-red-600':'text-neutral-900'} ${sel.includes(i)&&mySrc===src?'-translate-y-2 border-amber-500 ring-2 ring-amber-400':'border-neutral-300'} ${legal(s,c)?'':'opacity-45'}`}>
      {RANKS[c.r]}<br/>{SUITS[c.s]}
    </button>);
  return (
    <div data-testid="shithead-board" data-phase={s.phase} data-turn={s.turn} data-plays={s.plays} data-hand={s.players[0].hand.length} data-up={s.players[0].up.length} data-down={s.players[0].down.length} data-pile={s.pile.length} data-deck={s.deck.length} data-burns={s.burns}>
      <Hud items={[['Score',score],['Best',best],['Deck',s.deck.length],['Pile',s.pile.length],['Burns 🔥',s.burns]]}>
        {s.phase==='paused'
          ? <button type="button" className="btn-primary" onClick={()=>{ref.current.phase='play';sync();}}><Play size={15}/> Resume</button>
          : <button type="button" className="btn-secondary" onClick={()=>{if(ref.current.phase==='play')ref.current.phase='paused';sync();}}><Pause size={15}/> Pause</button>}
        <button type="button" className="btn-secondary" onClick={()=>{ref.current=fresh();setSel([]);sync();}}><RotateCcw size={15}/> Restart</button>
      </Hud>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
        {[1,2,3].map(p=>(<div key={p} className={`rounded-xl px-2 py-2 ${s.turn===p?'bg-amber-200 font-bold dark:bg-amber-900':'bg-neutral-100 dark:bg-neutral-800'}`}>
          🤖 {NAMES[p]}{s.players[p].out?' ✅ out':''}<br/>✋{s.players[p].hand.length} 🃏{s.players[p].up.map(c=>RANKS[c.r]).join(' ')} ⬇{s.players[p].down.length}
        </div>))}
      </div>
      <p className="mb-3 min-h-10 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium dark:bg-amber-950/40" aria-live="polite">{s.phase==='paused'?'Paused.':s.msg}</p>
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-xl bg-neutral-800 px-4 py-3 font-bold text-white">Pile top: {top(s)?`${RANKS[top(s).r]}${SUITS[top(s).s]}`:'— empty —'} ({s.pile.length})</span>
        {s.phase==='play'&&s.turn===0&&mySrc!=='down'&&<>
          <button type="button" className="btn-primary" disabled={!sel.length} onClick={humanPlay}>Play selected</button>
          <button type="button" className="btn-secondary" disabled={!s.pile.length} onClick={()=>pickup(ref.current,0)}>😖 Pick up pile</button>
        </>}
        {s.phase==='over'&&<button type="button" className="btn-primary" onClick={()=>{ref.current=fresh();sync();}}>Play again ▶</button>}
      </div>
      <p className="mb-1 text-center text-xs font-bold opacity-70">Face-up (play after hand) · face-down blind (last!)</p>
      <div className="mb-2 flex flex-wrap justify-center gap-1.5">
        {s.players[0].up.map((c,i)=>cardBtn(c,i,'up'))}
        {s.players[0].down.map((_,i)=>(
          <button key={`d${i}`} type="button" aria-label="Blind face-down card" disabled={!(s.phase==='play'&&s.turn===0&&mySrc==='down')}
            onClick={()=>blind(i)} className="h-16 w-11 rounded-lg border-2 border-neutral-400 bg-indigo-700 text-xl text-white shadow">🂠</button>))}
      </div>
      <p className="mb-1 text-center text-xs font-bold opacity-70">Your hand {mySrc==='hand'?'— tap same-rank cards, Enter plays':''}</p>
      <div className="flex flex-wrap justify-center gap-1.5">
        {s.players[0].hand.map((c,i)=>cardBtn(c,i,'hand'))}
        {!s.players[0].hand.length&&<span className="py-3 opacity-60">Hand empty</span>}
      </div>
      <p className="mt-3 text-center text-xs opacity-60">Equal or higher · 2 resets · 10 or four of a kind burns 🔥 and you play again · draw to 3 while the deck lasts · last holding cards is the Shithead 💩 (streamlined house rules)</p>
    </div>
  );
}
