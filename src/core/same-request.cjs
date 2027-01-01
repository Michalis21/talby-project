'use strict';
// Said another way (CAT-A557): a task Talby learned answers to the same request in other words, on this PC, with no AI.
// Only politeness, little words and true synonyms are set aside. Word order is kept, because “copy A to B” is not
// “copy B to A”, and nothing is guessed from likeness: two requests match only when what is left is identical.
const {fold}=require('./screen-memory.cjs');
// Words that carry the request's manners, not its meaning.
const LEAD=/^(?:(?:hey|ok|okay|so|um+|uh+) )*(?:talby |tolby )?(?:(?:please|kindly|just|now) )*(?:(?:can|could|would|will) you |i (?:want|need|would like|d like) (?:you )?to |let s |go ahead and )?(?:(?:please|kindly|just) )*/;
const TAIL=/(?: (?:please|for me|thanks|thank you|now|right now|again))+$/;
const LITTLE=new Set(['the','a','an','my','please']);
// Verbs are only read as verbs where a request starts, so “open the Start menu” keeps its “Start”.
const VERBS=[[['make','create','add'],'make'],[['open','launch','start','bring up','open up','pull up','go to','goto'],'open'],[['turn on','switch on','enable','activate'],'on'],
  [['turn off','switch off','disable','deactivate'],'off'],[['find','locate','search for','look for','look up','search'],'find'],[['change','set','switch'],'set'],
  [['close','exit','quit'],'close'],[['increase','raise','turn up'],'raise'],[['decrease','lower','reduce','turn down'],'lower']];
const NOUNS={picture:'photo',pictures:'photos',image:'photo',images:'photos',directory:'folder',preferences:'settings',options:'settings',called:'named',doc:'document',film:'movie',films:'movies'};
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// The meaning-carrying words, each remembering which of the person's own words it came from.
function words(goal,app=''){
  const tokens=String(goal||'').split(/\s+/).filter(t=>fold(t));
  let said=tokens.map(t=>fold(t).split(' ')).flatMap((parts,i)=>parts.map(w=>({w,i})));
  const text=()=>said.map(x=>x.w).join(' '),count=s=>s?s.trim().split(' ').length:0;
  said=said.slice(count(LEAD.exec(text())?.[0]));
  const tail=TAIL.exec(text());if(tail)said=said.slice(0,said.length-count(tail[0]));
  // “in Notepad” adds nothing to a task that was learned in Notepad.
  const inApp=app&&new RegExp(` (?:in|on) (?:the )?${escape(fold(app))}(?: app)?$`).exec(text());if(inApp)said=said.slice(0,said.length-count(inApp[0]));
  // “turn dark mode on” is “turn on dark mode”.
  const split=/^(turn|switch) .+ (on|off)$/.exec(text());
  if(split&&!/^(?:turn|switch) (?:on|off) /.test(text())){const end=said.pop();said.splice(1,0,end);}
  // Keep the original token positions so named values still bind to the right words.
  if(/^turn (?:the )?(?:volume|brightness|sound) (?:up|down)$/.test(text())){
    const direction=said.pop();
    said.splice(1,0,direction);
  }
  const out=[];
  const line=text();
  for(const [ways,plain] of VERBS){const way=ways.find(w=>line===w||line.startsWith(w+' '));
    if(way){const n=count(way);out.push({c:plain,from:said[0].i,to:said[n-1].i});said=said.slice(n);break;}}
  const verb=out[0]?.c;
  for(const {w,i} of said){
    if(LITTLE.has(w)||w==='new'&&verb==='make')continue;
    out.push({c:Object.hasOwn(NOUNS,w)?NOUNS[w]:w,from:i,to:i});
  }
  return out;
}
const line=(goal,app)=>words(goal,app).map(x=>x.c).join(' ');
// Said loosely (CAT-A563): “get the focus view on for me” is “turn on focus view”. The same words in another order, with
// only words that add nothing. Where order carries the meaning (to, from, by …), order must be kept, so nothing is guessed.
const EMPTY=new Set(['get','put','go','ahead','me','you','it','for','want','need','bit','real','quick','quickly','again','now','thing','hey','talby']);
const ORDERED=/\b(?:to|from|into|before|after|than|by|with|in|as|and|then)\b/;
function bare(goal,app){
  let list=words(goal,app).map(x=>x.c).join(' ').replace(/\bgo ahead and /,'').split(' ').filter(w=>!EMPTY.has(w));
  if(list.includes('on')||list.includes('off'))list=list.filter(w=>w!=='turn'&&w!=='switch');
  return list;
}
function same(a,b,app=''){
  const left=line(a,app);if(!left)return false;const right=line(b,app);if(left===right)return true;
  const one=bare(a,app),two=bare(b,app);
  if(one.length<2||ORDERED.test(one.join(' '))||ORDERED.test(two.join(' ')))return false;
  return [...one].sort().join(' ')===[...two].sort().join(' ');
}
module.exports={words,line,same,LITTLE};
