'use strict';
// The shared library (CAT-A520): a task learned on one PC can help every PC, without anyone's own words reaching Talby first.
// A recipe is only control names, keys and a request with the new word left blank. It is sent locked, with one piece of its key;
// three different PCs that learned the very same recipe give three pieces, and only then can it be read (threshold reporting,
// the idea behind STAR). Published recipes are signed, and are run with the same guards as anything learned on this PC.
// Limit, said plainly: whoever holds the locked copies could still guess a very common recipe and check the guess.
const crypto=require('node:crypto');
const {fold}=require('./screen-memory.cjs');
const {personalReason}=require('./free-eligibility.cjs');
const moves=require('./learned-moves.cjs');
const appMap=require('./app-map.cjs');
const {riskyName}=require('./risky-click.cjs');

const NEED=3,BLANK='namehere';
// Names of commands only: list items, files, links and painted words are content, and content is never shared.
const KINDS=new Set(['Button','MenuItem','TabItem','CheckBox','RadioButton','ComboBox','SplitButton']);
// The first word after these is somebody or something of the person's own.
const PERSONAL_WORDS=/(?:^| )(?:my|me|our|mine|to|from|for|with|named|called)(?: |$)/;
const plain=(text,words)=>!personalReason(text)&&!/\d{4,}|[@\\/]|www\.|\.[a-z]{2,4}(?: |$)/i.test(text)&&!words.some(w=>w&&fold(text).includes(fold(w)));

// The recipe for a learned task, or null when anything in it might be the person's own. `own`: words such as the user name.
function shareable(entry,{own=[]}={}){
  const [clean]=moves.cleanMoves([entry]);if(!clean)return null;
  // Shared only once it has worked again by itself.
  if(!(clean.runs>0)||clean.misses)return null;
  const app=clean.key.slice(clean.key.lastIndexOf('|')+1);let goal=clean.key.slice(0,clean.key.lastIndexOf('|')),expect=fold(clean.expect),value='';
  const typed=clean.moves.filter(m=>m.do==='type');
  if(typed.length){if(!clean.slot||typed.length!==1)return null;value=fold(typed[0].text);goal=`${clean.slot.before} ${BLANK} ${clean.slot.after}`.trim().replace(/\s+/g,' ');if(expect===value)expect=BLANK;}
  // “… called namehere”, with nothing after it, names nothing: the whole name is the blank (CAT-A558).
  const rest=goal.replace(new RegExp(`(?:(?<= |^)(?:to|for|with|named|called) )?${BLANK}$`),' ');
  if(!app||!goal||!expect||PERSONAL_WORDS.test(rest)||![rest,expect,app].every(t=>plain(t,own)))return null;
  const steps=[];
  for(const m of clean.moves){
    if(m.name!==undefined&&m.kind!==undefined){if(!KINDS.has(m.kind)||!plain(m.name,own))return null;steps.push({do:m.do,name:m.name,kind:m.kind});}
    else if(m.do==='type')steps.push({do:'type',text:BLANK});
    else if(m.do==='key')steps.push({do:'key',combo:m.combo});
    else if(m.do==='scroll')steps.push({do:'scroll',direction:m.direction});
    else if(m.do==='wait')steps.push({do:'wait'});
    // Opening an app or site by name is left out: the name is often the person's own.
    else return null;
  }
  return {v:1,app,goal,expect,moves:steps};
}
// A name merely seen in a menu (CAT-A673) is shared only when every word of it is an everyday app word, so no contact,
// file, account or title can pass: menus hold those too.
const UI_WORDS=new Set('about accessibility account accounts activity add address advanced align all always appearance apply apps archive arrange as ascending audio auto automatic back background backup bar block bold bookmarks border borders bottom brightness browser bullets cache calculate camera cancel captions cells center change chart charts check choose clear clipboard close collapse color colors column columns comment comments compact compare compress connect connections contacts content contents continue contrast convert cookies copy count create crop current cursor custom cut dark dashboard data date default delete descending design details developer devices dictionary direction disable display distribute do document documents down download downloads draft drafts draw duplicate edit editor effects emoji empty enable end enter export extensions favorites feedback file files fill filter find first fit folder folders font footer format formatting formulas forward freeze full gallery general get go grid group header headings help hidden hide highlight history home horizontal image images import in inbox indent info information input insert inspect install italic items join justify keyboard labels language last layers layout left library light line lines link links list lists lock log logs make manage manager margins mark measure media member members menu merge message messages microphone minimize mode more most mouse move mute name navigation new next night no notes notifications number numbers object of off offline on only open opacity options order orientation original other out outline output page pages pane panel paragraph password passwords paste pause performance permissions picture pictures pin play playback plugins pointer position preferences presentation preview previous print privacy profile properties protect publish quality quick read reading recent record recording redo refresh reload remove rename repeat replace report reset resize restart restore results review right ribbon rotate row rows rule ruler run save scale scan schedule screen scroll search section security see select selection send sent settings shapes share sheet sheets shortcuts show sidebar sign size slide slides snap sort sound source spacing speed spelling split spreadsheet start status stop storage strikethrough style styles subtitle subtitles support switch sync system tab table tables tabs task tasks templates text theme themes thumbnails time timeline title to toggle tool toolbar tools top track tracking transitions translate trash trim type underline undo unfreeze ungroup unlock unmute unpin up update updates upload use user vertical video videos view views visibility volume width window windows word wrap zoom the a an and or for with from this selected selection'.split(' '));
const uiLabel=name=>{const words=fold(name).replace(/(?:\.{3}|…)$/,'').split(/[\s&/-]+/).filter(Boolean);return words.length>0&&words.length<=4&&words.every(w=>UI_WORDS.has(w));};
// Three reports count even when each PC said it differently (CAT-A675): the lock is made from the app and the steps, not the
// words. Words are grouped this way only when every one is everyday; otherwise the old exact-words rule applies.
const SAY_WORDS=new Set('please can you could turn put set make switch change get go bring take give let see want need it that these those some more less bigger smaller larger darker lighter brighter faster slower louder quieter here there now again do did be is are was how way night day eyes easier harder stop pause next back into onto over app website browser computer pc screen button make clean tidy sort order newest oldest first last one two three at by level mode'.split(' '));
const everyday=goal=>fold(goal).split(/[^\p{L}\p{N}]+/u).filter(Boolean).every(w=>w===BLANK||UI_WORDS.has(w)||SAY_WORDS.has(w));
const lockOf=(recipe,text)=>recipe.map!==true&&everyday(recipe.goal)?JSON.stringify(['task',recipe.app,recipe.moves]):text;
// A place in an app (“Night mode is inside More”), shared the same way so every PC learns its way around (CAT-A524).
function place(edge,{own=[]}={}){
  if(!edge||![edge.app,edge.from,edge.to].every(v=>typeof v==='string'&&v.trim()&&v.length<=80))return null;
  const app=fold(edge.app),from=fold(edge.from),to=fold(edge.to);
  if(edge.seen&&!uiLabel(edge.to))return null;
  if(!KINDS.has(edge.toKind)||!appMap.opens({name:edge.from,kind:edge.fromKind})||![app,from,to].every(t=>t&&plain(t,own))||riskyName(to))return null;
  return {v:1,map:true,app,from,fromKind:edge.fromKind,to,toKind:edge.toKind};
}
// Read back through the same rules, so a forged or damaged recipe is dropped.
function accept(recipe){
  if(recipe?.map===true){const again=place(recipe);return again&&JSON.stringify(again)===JSON.stringify(recipe)?{recipe:again,place:{app:again.app,from:again.from,to:again.to,fromKind:again.fromKind,toKind:again.toKind}}:null;}
  if(!recipe||recipe.v!==1||typeof recipe.goal!=='string'||typeof recipe.app!=='string'||!Array.isArray(recipe.moves))return null;
  const slotted=recipe.moves.some(m=>m?.do==='type');
  const [before,after]=slotted?recipe.goal.split(BLANK).map(s=>s.trim()):[];
  const entry={key:moves.keyOf(recipe.goal,recipe.app),expect:recipe.expect,moves:recipe.moves,runs:1,...(slotted?{slot:{before,after:after||'',app:fold(recipe.app)}}:{})};
  const again=shareable(entry);
  return again&&JSON.stringify(again)===JSON.stringify(recipe)?{recipe:again,entry}:null;
}

const P=2n**255n-19n;
const hash=(...parts)=>crypto.createHash('sha256').update(parts.join('\u0000')).digest();
const big=buffer=>BigInt('0x'+buffer.toString('hex'))%P;
const keyFrom=secret=>hash('talby-recipe-key',secret.toString(16));
const tagOf=text=>hash('talby-recipe-tag',text).toString('hex');
// What one PC sends. `device` is a random secret that never leaves it; the same PC sending twice gives the same piece.
function seal(recipe,device){
  if(!accept(recipe)||typeof device!=='string'||device.length<16)return null;
  const text=JSON.stringify(recipe),lock=lockOf(recipe,text),secret=big(hash('talby-recipe-secret',lock)),a=big(hash('talby-recipe-a',lock)),b=big(hash('talby-recipe-b',lock));
  const x=big(hash('talby-recipe-piece',device,lock))||1n,y=(secret+a*x+b*x*x)%P;
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',keyFrom(secret),iv),data=Buffer.concat([cipher.update(text,'utf8'),cipher.final()]);
  return {tag:tagOf(lock),x:x.toString(16),y:y.toString(16),iv:iv.toString('base64'),data:Buffer.concat([data,cipher.getAuthTag()]).toString('base64')};
}
const power=(base,exp)=>{let out=1n;for(let b=base%P,e=exp;e>0n;e>>=1n){if(e&1n)out=out*b%P;b=b*b%P;}return out;};
function join(points){
  let sum=0n;
  for(const [i,a] of points.entries()){let top=1n,bottom=1n;
    for(const [j,b] of points.entries())if(i!==j){top=top*(P-b.x)%P;bottom=bottom*((a.x-b.x+P)%P)%P;}
    sum=(sum+a.y*top%P*power(bottom,P-2n))%P;}
  return sum;
}
// The server's side: the recipe, once pieces from three different PCs agree; otherwise null and nothing is readable.
function open(sent){return openAll(sent)[0]||null;}
// Every wording that came in under one lock.
function openAll(sent){
  const seen=new Map();
  for(const s of Array.isArray(sent)?sent:[]){try{if(s.tag===sent[0].tag)seen.set(s.x,{x:BigInt('0x'+s.x),y:BigInt('0x'+s.y),iv:Buffer.from(s.iv,'base64'),data:Buffer.from(s.data,'base64'),tag:s.tag});}catch{}}
  // A few spare pieces, so one forged piece can't block the rest.
  const all=[...seen.values()].slice(0,8);
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)for(let k=j+1;k<all.length;k++){
    const points=[all[i],all[j],all[k]],key=keyFrom(join(points));
    const found=new Map();
    for(const one of all){
      try{const d=crypto.createDecipheriv('aes-256-gcm',key,one.iv);d.setAuthTag(one.data.subarray(-16));
        const text=Buffer.concat([d.update(one.data.subarray(0,-16)),d.final()]).toString('utf8');
        const got=accept(JSON.parse(text));if(got&&tagOf(lockOf(got.recipe,text))===one.tag)found.set(text,got.recipe);}catch{}
    }
    if(found.size)return [...found.values()];
  }
  return [];
}

// The published list is used only when its signature is Talby's.
function library(text,signature,publicKey){
  try{if(!crypto.verify(null,Buffer.from(text,'utf8'),publicKey,Buffer.from(signature,'base64')))return [];
    return JSON.parse(text).recipes.map(r=>accept(r)?.entry).filter(Boolean);}catch{return [];}
}
// The same lookup as for tasks learned here, new words and all.
const recall=(entries,goal,app)=>{for(let i=0;i<entries.length;i+=moves.MAX){const found=moves.recall(entries.slice(i,i+moves.MAX),goal,app);if(found)return found;}return null;};
module.exports={NEED,BLANK,shareable,place,accept,seal,open,openAll,everyday,uiLabel,library,recall};
