'use strict';
// Answers that need the outside world (your calendar link, unread email, the weather) should not make you wait for it.
// Each source is loaded on its own, all at the same time, and keeps its last answer for a short while:
//   fresh   used as it is
//   stale   used at once, and refreshed behind the scenes for next time
//   none    waited for, but only up to the time the question can spare; what is not in by then is reported as late,
//           never silently left out, and keeps loading so that asking again is instant
// warm() starts the loading early: when the words you are still saying already make clear what will be needed.
const RETRY_MS=30000;
class ReadySources{
  // defs: {name:{load(signal), fresh, stale, limit, key?()}}; a changed key (another city, another day) drops the old answer.
  constructor(defs,{now=Date.now}={}){this.defs=defs;this.now=now;this.kept=new Map();this.loading=new Map();this.failedAt=new Map();}
  key(name){try{return String(this.defs[name].key?.()??'');}catch{return '';}}
  peek(name){const k=this.kept.get(name),d=this.defs[name];if(!k||k.key!==this.key(name))return null;const age=this.now()-k.at;return age<d.fresh?{value:k.value,state:'fresh',age}:age<d.stale?{value:k.value,state:'stale',age}:null;}
  forget(name){this.kept.delete(name);this.failedAt.delete(name);const run=this.loading.get(name);if(run){run.dropped=true;run.control.abort();this.loading.delete(name);}}
  start(name){
    const key=this.key(name),busy=this.loading.get(name);if(busy&&busy.key===key)return busy.done;if(busy)this.forget(name);
    const d=this.defs[name],run={key,dropped:false,control:new AbortController()};
    const timer=setTimeout(()=>run.control.abort(new Error('Too slow.')),d.limit);
    const gaveUp=new Promise((_,no)=>run.control.signal.addEventListener('abort',()=>no(run.control.signal.reason||new Error('Stopped.')),{once:true}));
    run.done=Promise.race([Promise.resolve().then(()=>d.load(run.control.signal)),gaveUp]).then(value=>{
      if(run.dropped)return {state:'failed'};this.kept.set(name,{key,value,at:this.now()});this.failedAt.delete(name);return {state:'loaded',value};
    },()=>{if(!run.dropped)this.failedAt.set(name,this.now());return {state:'failed'};}).finally(()=>{clearTimeout(timer);if(this.loading.get(name)===run)this.loading.delete(name);});
    this.loading.set(name,run);return run.done;
  }
  warm(names){for(const name of names){if(this.peek(name)?.state==='fresh'||this.now()-(this.failedAt.get(name)??-Infinity)<RETRY_MS)continue;this.start(name);}}
  // → {name:{state:'fresh'|'stale'|'loaded'|'late'|'failed', value}}; never rejects because a source is slow or broken.
  async read(names,{wait=1500,signal}={}){
    const out={},open=[];
    for(const name of names){const have=this.peek(name);if(have){out[name]=have;if(have.state==='stale')this.warm([name]);}else open.push(name);}
    if(!open.length)return out;
    let timer,stop;const until=new Promise((ok,no)=>{timer=setTimeout(()=>ok({state:'late'}),wait);if(signal){stop=()=>no(signal.reason||new Error('Stopped.'));if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});}});
    try{await Promise.all(open.map(async name=>{out[name]=await Promise.race([this.start(name),until]);}));}
    finally{clearTimeout(timer);if(stop)signal.removeEventListener('abort',stop);until.catch(()=>{});}
    return out;
  }
}
const LABEL={calendar:'calendar',mail:'email'};
// One honest sentence for what did not arrive in time.
function lateNote(names){const list=(names||[]).map(n=>LABEL[n]).filter(Boolean);return list.length?`Your ${list.join(' and ')} didn’t answer in time, so ${list.length>1?'they are':'it is'} not included. Ask again in a moment.`:'';}
// Which sources a request will need, known while it is still being said or typed.
function needsOf(intent){
  if(!intent)return [];
  if(intent.type==='briefing')return ['calendar','weather'];
  if(intent.type!=='help')return [];
  return {'tolby-next':['calendar'],'tolby-missed':['calendar'],'tolby-brief':['calendar','mail','weather']}[intent.topic]||[];
}
module.exports={ReadySources,lateNote,needsOf};
