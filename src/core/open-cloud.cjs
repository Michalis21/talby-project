'use strict';
// Open AI (CAT-A505): planning a cloud action with no account at all.
// OVHcloud AI Endpoints answers without a key, runs in the European Union and, by its conditions, keeps neither the request nor
// the reply and trains on neither. The limit is 2 requests a minute for each model and address, so Talby keeps count per model
// and moves to the next one instead of waiting. A slow model gets company: after a few seconds a second one is asked too and
// whichever answers first is used. Skydive needs a paid plan; this needs nothing.
const {FreeCloudError}=require('./free-cloud.cjs');

const API='https://oai.endpoints.kepler.ai.cloud.ovh.net/v1';
// Best first. The order comes from scripts/free-ai-bench.cjs, not from published scores.
const MODELS=Object.freeze(['gpt-oss-120b','Qwen3.5-397B-A17B','Qwen3.8-27B','qwen3.6-35b-a3b','Mistral-Small-3.2-24B-Instruct-2506','Qwen3.5-9B','gpt-oss-20b']);
const PER_MINUTE=2,WINDOW_MS=60000,TRIES=3;
const TIMING=Object.freeze({hedgeMs:5000,modelMs:25000,totalMs:45000});

class OpenCloud{
  constructor({fetcher=fetch,clock=Date.now,models=MODELS,timing=TIMING}={}){
    Object.assign(this,{fetcher,clock,models:[...models],timing});
    this.sent=new Map();this.until=new Map();this.served=null;this.active=false;
  }
  recent(model){const from=this.clock()-WINDOW_MS,list=(this.sent.get(model)||[]).filter(t=>t>from);this.sent.set(model,list);return list;}
  free(skip=new Set()){return this.models.filter(m=>!skip.has(m)&&(this.until.get(m)||0)<=this.clock()&&this.recent(m).length<PER_MINUTE);}
  // When the next model has room again, for "try in 20 seconds".
  waitMs(){
    if(this.free().length)return 0;
    const times=this.models.map(m=>Math.max(this.until.get(m)||0,this.recent(m).length<PER_MINUTE?0:this.recent(m)[0]+WINDOW_MS));
    return Math.max(0,Math.min(...times)-this.clock());
  }
  ready(){return this.free().length>0;}
  async one(model,messages,schema,signal){
    this.recent(model).push(this.clock());
    let response;
    try{response=await this.fetcher(API+'/chat/completions',{method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model,messages,stream:false,max_tokens:3000,temperature:.1,response_format:{type:'json_schema',json_schema:{name:'steps',strict:true,schema}}})});}
    catch(error){throw Object.assign(new FreeCloudError('offline','Talby could not reach the open AI.'),{timedOut:signal.aborted,cause:error});}
    if(!response.ok){
      response.body?.cancel?.().catch?.(()=>{});
      // Busy: rest it for the window. Gone or refusing this shape: leave it alone for the day.
      const status=response.status;
      this.until.set(model,this.clock()+(status===429||status>=500?WINDOW_MS:24*3600000));
      throw new FreeCloudError(status===429?'busy':'unavailable',status===429?'The open AI is busy right now.':'The open AI could not plan this.');
    }
    const data=await response.json().catch(()=>null),content=data?.choices?.[0]?.message?.content;
    if(typeof content!=='string'||!content.trim()||content.length>20000)throw new FreeCloudError('unavailable','The open AI could not finish this plan.');
    this.served=model;return content;
  }
  // The same contract as FreeCloud.act(): messages and a schema in, the reply's text out, a FreeCloudError otherwise.
  async act(messages,schema,signal){
    if(this.active)throw new FreeCloudError('busy','An AI answer is already being prepared.');
    if(!this.ready())throw new FreeCloudError('busy',`The open AI has had its requests for this minute. Try again in ${Math.ceil(this.waitMs()/1000)} seconds.`);
    this.active=true;
    const done=new AbortController(),all=AbortSignal.any([done.signal,AbortSignal.timeout(this.timing.totalMs),...(signal?[signal]:[])]);
    const tried=new Set();let last=null,hedge=null;
    try{
      return await new Promise((resolve,reject)=>{
        let running=0;
        const stop=()=>reject(signal?.aborted?new Error('Task cancelled.'):new FreeCloudError('busy','The open AI took too long to answer.'));
        all.addEventListener('abort',stop,{once:true});
        const start=()=>{
          const model=this.free(tried)[0];
          if(!model||tried.size>=TRIES){if(!running)reject(last||new FreeCloudError('busy','The open AI is busy right now.'));return;}
          tried.add(model);running++;
          clearTimeout(hedge);hedge=setTimeout(()=>{if(running===1)start();},this.timing.hedgeMs);
          this.one(model,messages,schema,AbortSignal.any([all,AbortSignal.timeout(this.timing.modelMs)])).then(resolve,error=>{
            running--;if(all.aborted)return;
            // No connection at all: another model would fail the same way.
            if(error.code==='offline'&&!error.timedOut){reject(error);return;}
            last=error;start();
          });
        };
        if(all.aborted)stop();else start();
      });
    }catch(error){if(signal?.aborted)throw new Error('Task cancelled.');throw error;}
    finally{clearTimeout(hedge);done.abort();this.active=false;}
  }
}
module.exports={OpenCloud,MODELS,API,PER_MINUTE};
