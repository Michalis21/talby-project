'use strict';
// Metis cloud understanding (CAT-A534): each person connects their own free accounts, and Talby takes turns between them.
// A key is kept encrypted on this PC and sent only to the service it belongs to. Nothing goes through a Talby server.
const PROVIDERS=Object.freeze({
  groq:{name:'Groq',base:'https://api.groq.com/openai/v1',page:'https://console.groq.com/keys',key:/^gsk_[A-Za-z0-9]{40,80}$/,pickup:true,models:['openai/gpt-oss-120b','qwen/qwen3.8-27b','openai/gpt-oss-20b'],eyes:['qwen/qwen3.8-27b']},
  mistral:{name:'Mistral',base:'https://api.mistral.ai/v1',page:'https://console.mistral.ai/api-keys',key:/^[A-Za-z0-9]{32}$/,pickup:false,models:['mistral-small-latest'],eyes:[],note:'Turn training off in your Mistral privacy settings.'},
});
const fail=(message,code)=>Object.assign(new Error(message),{code});
function createAccounts({store,fetcher=fetch,now=Date.now,changed=()=>{}}){
  let keys={},turn=0;const resting=new Map();
  const save=async()=>{await store.write(Object.keys(keys).length?JSON.stringify(keys):'');changed();};
  const snapshot=()=>Object.entries(PROVIDERS).map(([id,p])=>({id,name:p.name,connected:Boolean(keys[id]),note:p.note||''}));
  return {
    snapshot,
    usable:()=>Object.keys(keys).length>0,
    sees:()=>Object.keys(keys).some(id=>PROVIDERS[id].eyes.length>0),
    async load(){try{const saved=JSON.parse(await store.read()||'{}');for(const [id,k] of Object.entries(saved))if(PROVIDERS[id]?.key.test(k))keys[id]=k;}catch{}},
    // The key is checked with its own service before it is kept.
    async connect(id,key){
      const p=PROVIDERS[id];key=String(key||'').trim();
      if(!p||!p.key.test(key))throw fail(`That doesn’t look like a ${p?.name||'service'} key. Copy it again from the key page.`,'shape');
      let r;try{r=await fetcher(p.base+'/models',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(10000)});}catch{throw fail(`I couldn’t reach ${p.name}. Check your connection and try again.`,'offline');}
      if(!r.ok)throw fail(`${p.name} didn’t accept that key.`,'denied');
      keys[id]=key;await save();return snapshot();
    },
    async remove(id){delete keys[id];await save();return snapshot();},
    // Each model takes a turn, so no one allowance runs out first. One that is full rests; a refused key is forgotten.
    async act(messages,signal,{picture=false}={}){
      const all=Object.keys(keys).flatMap(id=>PROVIDERS[id][picture?'eyes':'models'].map(model=>({id,model,base:PROVIDERS[id].base})));
      const awake=all.filter(x=>(resting.get(x.id+x.model)||0)<=now()),first=turn++;
      for(let i=0;i<Math.min(4,awake.length);i++){
        const x=awake[(first+i)%awake.length];if(!keys[x.id])continue;
        try{
          const r=await fetcher(x.base+'/chat/completions',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+keys[x.id]},
            body:JSON.stringify({model:x.model,temperature:0,max_tokens:1500,messages,response_format:{type:'json_object'},...(x.id!=='groq'?{}:x.model.includes('gpt-oss')?{reasoning_effort:'low'}:x.model.startsWith('qwen/')?{reasoning_effort:'none'}:{})}),signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(20000)])});
          if(r.status===401){delete keys[x.id];await save();continue;}
          if(!r.ok){const wait=Number(r.headers?.get('retry-after'));resting.set(x.id+x.model,now()+(r.status===429?Math.min(wait>0?wait:60,3600):600)*1000);continue;}
          const text=String((await r.json()).choices?.[0]?.message?.content||'').replace(/<think>[\s\S]*?<\/think>/g,'').trim();
          if(text)return text;
        }catch(error){if(signal?.aborted)throw new Error('Task cancelled.');resting.set(x.id+x.model,now()+60000);}
      }
      throw fail('Your free AI accounts are busy or used up right now. Say it again in a moment.','unavailable');
    },
  };
}
module.exports={createAccounts,PROVIDERS};
