'use strict';
// Asked ahead (CAT-A322): weather, headlines and word meanings come from the internet. When the person pauses and the words so
// far are already a whole question, Talby asks for the answer in that pause instead of after it.
// Only questions that change nothing are asked, with the same request the finished question makes. If the words turn out
// different, the early answer is never shown: it is found by its exact address, once, for a few seconds, and then forgotten.
const ONLINE=new Set(['weather','news','define']);
const KEEP=15000,MOST=6,LARGEST=2000000;
const canAsk=action=>!!action&&ONLINE.has(action.type)&&!(action.type==='weather'&&action.op!=='forecast');

class AskAhead{
  // fetch: the real one. run(action,{fetch,signal}): the same work the finished question does. allowed(action): asked at the last moment.
  constructor({fetch,run,allowed=()=>true,now=Date.now}){Object.assign(this,{real:fetch,run,allowed,now});this.answers=new Map();this.asked='';this.used=0;}
  begin(){this.asked='';}
  #tidy(){for(const [url,entry] of this.answers)if(this.now()-entry.at>KEEP)this.answers.delete(url);while(this.answers.size>=MOST)this.answers.delete(this.answers.keys().next().value);}
  // Returns true when it started to ask. A question is asked once per pause, however often its words are repeated.
  ask(action){
    if(!canAsk(action))return false;
    const key=JSON.stringify(action);if(key===this.asked||!this.allowed(action))return false;
    this.asked=key;const signal=AbortSignal.timeout(8000);
    Promise.resolve().then(()=>this.run(action,{signal,fetch:(url,options)=>this.#keep(url,options)})).catch(()=>{});
    return true;
  }
  async #keep(url,options){
    this.#tidy();const id=String(url);
    const whole=(async()=>{const res=await this.real(url,options),body=await res.text();return {ok:res.ok,status:res.status,body};})();
    whole.catch(()=>{});if(!this.answers.has(id))this.answers.set(id,{at:this.now(),whole}); // a repeat never replaces the first
    return reply(await whole);
  }
  // The fetch of the finished question. An early answer is given out once; a repeat, a failure or anything else asks the internet.
  fetch=async(url,options={})=>{
    const id=String(url),entry=this.answers.get(id);this.answers.delete(id);
    if(entry&&this.now()-entry.at<=KEEP){
      options.signal?.throwIfAborted();
      let got=null;try{got=await waited(entry.whole,options.signal);}catch{options.signal?.throwIfAborted();}
      if(got?.ok&&got.body.length<=LARGEST){this.used++;return reply(got);}
    }
    return this.real(url,options);
  };
}
const reply=({status,body})=>new Response([204,205,304].includes(status)?null:body,{status});
function waited(promise,signal){
  if(!signal)return promise;
  return new Promise((resolve,reject)=>{const stop=()=>reject(signal.reason);signal.addEventListener('abort',stop,{once:true});promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));});
}
module.exports={AskAhead,canAsk};
