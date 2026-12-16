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
  m=m||/^(?:θυμησου|αποθηκευσε) (?:αυτο|αυτα) ως (?:την |το |τη )?(.{3,60})$/.exec(s);
  if(!m||/\b(?:snippet|called|named|style|note|clipboard|copied)\b/.test(m[1]))return null;return {type:'teach',name:m[1].trim()};
}
function validateTeachStep(step){
  if(!step||step.type!=='teach')return null;
  if(Object.keys(step).some(k=>!['type','name'].includes(k)))throw new Error('Teach does not take that option.');
  if(typeof step.name!=='string'||step.name.trim().length<3||step.name.trim().length>60||/[\x00-\x1f<>]/.test(step.name))throw new Error('Choose a name between 3 and 60 characters.');
  return {type:'teach',name:step.name.trim()};
}
async function runTeach(step,{recent,save}){
  const a=validateTeachStep(step),steps=recent.steps();
  if(!steps.length)return {message:'I haven’t done anything you could keep in the last 10 minutes. Open the apps, websites or timers you want, then say “Save what I just did as '+a.name+'”.',kind:'teach',evidence:{state:'unchanged',method:'local-state'}};
  let saved;
  try{saved=await save(a.name,steps);}catch(error){return {message:error.message||'Talby couldn’t save that.',kind:'teach',evidence:{state:'unchanged',method:'local-state'}};}
  const list=steps.map(x=>x.type==='timer'?'a timer':x.name||x.url||x.query||x.type).join(', ');
  return {message:`Saved as “${a.name}”: ${list}. Say “${a.name}” any time to do it all at once. Change or remove it in Memory.`,kind:'teach',saved:true,evidence:{state:'verified',method:'local-state'}};
}
module.exports={RecentActions,parseTeach,validateTeachStep,runTeach};
