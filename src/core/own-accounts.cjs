'use strict';
// Metis cloud understanding (CAT-A534): each person connects their own free Groq account, and Talby takes turns between its models.
// A key is kept encrypted on this PC and sent only to the service it belongs to. Nothing goes through a Talby server.
const PROVIDERS=Object.freeze({
  groq:{name:'Groq',base:'https://api.groq.com/openai/v1',page:'https://console.groq.com/keys',key:/^gsk_[A-Za-z0-9]{40,80}$/,pickup:true,models:['openai/gpt-oss-120b','qwen/qwen3.8-27b','openai/gpt-oss-20b'],eyes:['qwen/qwen3.8-27b']},
});
const fail=(message,code)=>Object.assign(new Error(message),{code});
function createAccounts({store,fetcher=fetch,now=Date.now,changed=()=>{},hedgeMs=1200,serial=false,usage}){
  let meter=null,keys={},turn=0;const resting=new Map(),pace=new Map();
  const save=async()=>{await store.write(Object.keys(keys).length?JSON.stringify(keys):'');changed();};
  const snapshot=()=>Object.entries(PROVIDERS).map(([id,p])=>({id,name:p.name,connected:Boolean(keys[id]),note:p.note||''}));
  return {
    snapshot,
    setDispatchMeter(fn){meter=fn;},
    usable:()=>Object.keys(keys).length>0,
    key:id=>keys[id]||null,
    sees:()=>Object.keys(keys).some(id=>PROVIDERS[id].eyes.length>0),
    async load(){try{const saved=JSON.parse(await store.read()||'{}');for(const [id,k] of Object.entries(saved))if(PROVIDERS[id]?.key.test(k))keys[id]=k;}catch{}},
    // The key is checked with its own service before it is kept.
    async connect(id,key){
      const p=PROVIDERS[id];key=String(key||'').trim();
      if(!p||!p.key.test(key))throw fail(`That doesn’t look like a ${p?.name||'service'} key. Copy it again from the key page.`,'shape');
      let r;try{r=await fetcher(p.base+'/models',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(10000)});}catch{throw fail(`I couldn’t reach ${p.name}. Check your connection and try again.`,'offline');}
      if(!r.ok)throw fail(`${p.name} didn’t accept that key.`,'denied');
      if(keys[id]!==key){resting.clear();pace.clear();}
      keys[id]=key;await save();return snapshot();
    },
    async remove(id){delete keys[id];await save();return snapshot();},
    // Each model takes a turn, so no one allowance runs out first. One that is full rests; a refused key is forgotten.
    // A model that is clearly slower goes later, and a reply that is slow to come is raced against the next one (CAT-A554).
    async act(messages,signal,{picture=false,seen}={}){
      signal?.throwIfAborted();
      const credentials={...keys};
      const all=Object.keys(keys).flatMap(id=>PROVIDERS[id][picture?'eyes':'models'].map(model=>({id,model,base:PROVIDERS[id].base})));
      // Free allowances refill by the minute: when every model is full but one is back within seconds, wait for it (CAT-A681).
      const soon=Math.min(...all.map(x=>resting.get(x.id+x.model)||0))-now();
      if(soon>0&&soon<=20000)await require('node:timers/promises').setTimeout(soon,undefined,{signal:signal||undefined});
      const awake=all.filter(x=>(resting.get(x.id+x.model)||0)<=now()),first=turn++;
      const took=x=>pace.get(x.id+x.model)||0,best=Math.min(...awake.map(took).filter(Boolean)),slow=x=>took(x)>best*2?1:0;
      const queue=awake.map((_,i)=>awake[(first+i)%awake.length]).sort((x,y)=>slow(x)-slow(y)).slice(0,messages.deep===true?9:4);
      // A rescue (CAT-A669) goes to the strongest model first and lets it think.
      const deep=messages.deep===true,rank=x=>/gpt-oss-120b/.test(x.model)?0:/qwen/.test(x.model)?1:2;
      if(deep)queue.sort((x,y)=>rank(x)-rank(y));
      const running=new AbortController();
      // The first plan that can actually be carried out wins (CAT-A671); a garbled one only counts if no model does better.
      const good=typeof messages.usable==='function'?messages.usable:()=>true;let spare='';
      const one=async x=>{
        if(!keys[x.id]||credentials[x.id]!==keys[x.id]||running.signal.aborted)return '';
        signal?.throwIfAborted();
        const started=now();
        // One entry per dispatched model, including fallback and cancelled races. Never log messages.
        let ledger,counts,status='failed';
        try{ledger=usage?.();}catch{}
        try{
          const pending=fetcher(x.base+'/chat/completions',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+keys[x.id]},
            body:JSON.stringify({model:x.model,temperature:0,max_tokens:deep?4000:1500,messages,response_format:{type:'json_object'},...(x.id!=='groq'?{}:x.model.includes('gpt-oss')?{reasoning_effort:deep?'medium':'low'}:x.model.startsWith('qwen/')?{reasoning_effort:'none'}:{})}),signal:AbortSignal.any([signal||new AbortController().signal,running.signal,AbortSignal.timeout(20000)])});
          // Count actual dispatches, including races and retries. No request data leaves here.
          try{meter?.(x.id);}catch{}
          const r=await pending;
          if(credentials[x.id]!==keys[x.id]||running.signal.aborted)return '';
          seen?.(x.model,r.headers);
          if(r.status===401){delete keys[x.id];await save();return '';}
          if(!r.ok){const wait=Number(r.headers?.get('retry-after'));resting.set(x.id+x.model,now()+(r.status===429?Math.min(wait>0?wait:60,3600):600)*1000);return '';}
          const data=await r.json();
          counts=require('./ai-usage.cjs').responseUsage(x.id,data);
          const text=String(data.choices?.[0]?.message?.content||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();
          if(text){status='success';const ms=now()-started;pace.set(x.id+x.model,took(x)?Math.round(took(x)*.6+ms*.4):ms);}
          return text;
        }catch(error){
          if(signal?.aborted||running.signal.aborted)status='cancelled';
          else if(error?.name==='TimeoutError')status='timeout';
          if(signal?.aborted)throw new Error('Task cancelled.');
          if(!running.signal.aborted&&credentials[x.id]===keys[x.id])resting.set(x.id+x.model,now()+60000);
          return '';
        }finally{
          try{
            ledger?.attempt({timestamp_start:started,provider:x.id,model:x.model,request_status:status,usage:counts,price_lookup_status:'unavailable'});
            ledger?.finish(status);
          }catch{} // A reporting failure must never retry a desktop action.
        }
      };
      const text=await new Promise((resolve,reject)=>{
        let next=0,live=0,timer=null,done=false;
        const end=(fn,v)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);running.abort();fn(v);};
        const cancel=()=>end(reject,new Error('Task cancelled.'));
        if(signal?.aborted)return cancel();
        signal?.addEventListener('abort',cancel,{once:true});
        const start=()=>{
          clearTimeout(timer);if(done)return;
          if(next>=queue.length){if(!live)end(resolve,spare);return;}
          const x=queue[next++];live++;
          one(x).then(v=>{live--;if(done)return;
            try{if(v&&good(v))end(resolve,v);else{spare||=v;start();}}catch(error){end(reject,error);}},e=>end(reject,e));
          if(!serial&&next<queue.length)timer=setTimeout(start,deep?hedgeMs*5:best<Infinity?Math.min(hedgeMs,Math.max(500,Math.round(best*1.6))):hedgeMs);
        };
        start();
      });
      if(text)return text;
      throw fail('Your free Groq account is busy or used up right now. Say it again in a moment.','unavailable');
    },
  };
}
module.exports={createAccounts,PROVIDERS};
