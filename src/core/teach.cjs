'use strict';
// Teach Talby by doing: open what you need once, then say "Remember that as my focus time". Talby saves the apps,
// websites and timers it just did for you (the last 10 minutes, up to 6) as a named Quicker Action. Saying the name
// later runs the whole thing. Nothing is recorded until you ask: the recent actions only live in memory.
const WINDOW_MS=10*60000,MAX=6,KINDS=new Set(['app','website','timer']);
const clean=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[“”"‘’]/g,'').replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim();
class RecentActions{
  constructor({now=()=>Date.now()}={}){this.now=now;this.items=[];}
  note(intent){if(!intent||!KINDS.has(intent.type))return;const {type,...rest}=intent;const copy=JSON.parse(JSON.stringify({type,...rest}));const key=JSON.stringify(copy);this.items=this.items.filter(i=>i.key!==key);this.items.push({key,intent:copy,at:this.now()});this.items=this.items.slice(-MAX*2);}
  steps(){const cutoff=this.now()-WINDOW_MS;return this.items.filter(i=>i.at>=cutoff).slice(-MAX).map(i=>i.intent);}
  clear(){this.items=[];}
}
function parseTeach(text){
  const s=clean(text).replace(/^hey talby /,'').replace(/ please$/,'');
  let m=/^(?:remember|save|keep|store) (?:what i just did|what you just did|the last few things|those|these|all of that|everything i just did) as (?:my |the |a )?(.{3,60})$/.exec(s)||/^(?:call|name) (?:those|these|all of that|what i just did) (?:my |the |a )?(.{3,60})$/.exec(s)||/^make (?:that|this|those|these|what i just did) (?:a |my )?(?:shortcut|routine|quicker action) (?:called|named) (?:my |the |a )?(.{3,60})$/.exec(s);
  // "Save my workspace as morning": the same thing, said the way people name a setup.
  m=m||/^(?:save|remember|keep|store) (?:my |this |the )?(?:workspace|setup|set up|session|work setup|desk) as (?:my |the |a )?(.{3,60})$/.exec(s);
  m=m||/^(?:θυμησου|αποθηκευσε) (?:αυτο|αυτα) ως (?:την |το |τη )?(.{3,60})$/.exec(s);
  if(!m||/\b(?:snippet|called|named|style|note|clipboard|copied)\b/.test(m[1]))return null;return {type:'teach',name:m[1].trim()};
}
function validateTeachStep(step){
  if(!step||step.type!=='teach')return null;
  if(Object.keys(step).some(k=>!['type','name','from'].includes(k))||(step.from!==undefined&&step.from!=='open-apps'))throw new Error('Teach does not take that option.');
  if(typeof step.name!=='string'||step.name.trim().length<3||step.name.trim().length>60||/[\x00-\x1f<>]/.test(step.name))throw new Error('Choose a name between 3 and 60 characters.');
  return {type:'teach',name:step.name.trim(),...(step.from?{from:step.from}:{})};
}
async function runTeach(step,{recent,save}){
  const a=validateTeachStep(step),steps=recent.steps();
  if(!steps.length)return {message:'I haven’t done anything you could keep in the last 10 minutes. Open the apps, websites or timers you want, then say “Save what I just did as '+a.name+'”.',kind:'teach',evidence:{state:'unchanged',method:'local-state'}};
  let saved;
  try{saved=await save(a.name,steps);}catch(error){return {message:error.message||'Talby couldn’t save that.',kind:'teach',evidence:{state:'unchanged',method:'local-state'}};}
  const list=steps.map(x=>x.type==='timer'?'a timer':x.name||x.url||x.query||x.type).join(', ');
  return {message:`Saved as “${a.name}”: ${list}. Say “${a.name}” any time to do it all at once. Change or remove it in Memory.`,kind:'teach',saved:true,evidence:{state:'verified',method:'local-state'}};
}
// Pick up where I left off: the apps and websites of your last session (not time-windowed), kept as names only.
class SessionTrail{
  constructor(){this.items=[];}
  note(intent){if(!intent||!['app','website'].includes(intent.type))return false;const {type,...rest}=intent;const copy=JSON.parse(JSON.stringify({type,...rest}));const key=JSON.stringify(copy);this.items=[...this.items.filter(i=>i.key!==key),{key,intent:copy}].slice(-MAX);return true;}
  steps(){return this.items.map(i=>i.intent);}
}
const isPickUp=text=>/^(?:pick up|resume|continue|reopen|restore) (?:where|what) (?:i|we) (?:left off|was doing|were doing)$|^(?:pick up|resume) (?:my )?(?:last )?(?:session|where i left off)$|^reopen (?:my )?(?:last )?(?:session|apps)$/.test(clean(text).replace(/^(?:hey )?(?:talby|tolby),? /,''));
function cleanSession(value,now=Date.now()){
  if(!value||!Number.isFinite(value.at)||value.at>now+60000||!Array.isArray(value.steps))return null;
  const ok=x=>x&&['app','website'].includes(x.type)&&typeof x.target==='string'&&/^[a-z0-9-]{1,40}$/.test(x.target);
  const steps=value.steps.filter(ok).slice(-MAX).map(x=>x.type==='app'?{type:'app',target:x.target}:{type:'website',target:x.target,...(typeof x.url==='string'&&/^https:\/\/[^\s]{1,300}$/.test(x.url)?{url:x.url}:{}),...(x.browser==='chrome'?{browser:'chrome'}:{})});
  return steps.length?{at:value.at,steps}:null;
}
const labelOf=x=>x.target.replace(/-/g,' ');
// An offer only for a real gap (30 min to 3 days) since the last session.
function resumeOffer(session,now=Date.now()){
  const s=cleanSession(session,now);if(!s)return null;const gap=now-s.at;if(gap<30*60000||gap>3*86400000)return null;
  const names=s.steps.map(labelOf),list=names.length<=2?names.join(' and '):names.slice(0,-1).join(', ')+' and '+names.at(-1);
  return {text:'Last time you had '+list+' open. Reopen '+(names.length===1?'it':'them')+'?',say:'Pick up where I left off',why:'Talby remembered the apps and websites you opened last time (names only, on this PC).'};
}
module.exports={SessionTrail,isPickUp,cleanSession,resumeOffer,RecentActions,parseTeach,validateTeachStep,runTeach};
