'use strict';
// The free cloud: the person's own Groq account. Groq is the only cloud service Talby names. The key is kept by
// own-accounts.cjs, encrypted on this PC. Only hard, general, non-personal questions are sent (free-eligibility.cjs),
// and when the allowance is used up, or there is no connection, Talby answers on this PC instead.
const {EventEmitter}=require('node:events');
const {readAnswerStream}=require('./answer-stream.cjs');
const {contextMessages}=require('./local-ai.cjs');
const {PROVIDERS}=require('./own-accounts.cjs');

const API=PROVIDERS.groq.base;
// What Groq's limits page lists for the free plan: 100 requests a day for each of the three models. The replies' own headers replace this.
const PER_MODEL=100;
const MODELS=Object.freeze([
  {id:'openai/gpt-oss-120b',label:'GPT-OSS 120B',extra:{include_reasoning:false}},
  {id:'openai/gpt-oss-20b',label:'GPT-OSS 20B',extra:{include_reasoning:false}},
  {id:'qwen/qwen3.8-27b',label:'Qwen 3.8 27B',extra:{reasoning_effort:'none'}},
]);
const utcDay=now=>new Date(now).toISOString().slice(0,10);
const nextUtcMidnight=now=>{const d=new Date(now);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+1);};

class FreeCloudError extends Error{
  constructor(code,message,{streamed=false,resetAt=null}={}){super(message);this.name='FreeCloudError';this.code=code;this.streamed=streamed;this.resetAt=resetAt;}
}

class FreeCloud extends EventEmitter{
  constructor({accounts,fetcher=fetch,loadUsage=async()=>null,saveUsage=async()=>{},clock=Date.now}={}){
    super();this.accounts=accounts;this.fetcher=(...a)=>fetcher(...a);this.loadUsage=loadUsage;this.saveUsage=saveUsage;this.clock=clock;
    this.usage={day:utcDay(clock()),used:0};this.seen=new Map();
    accounts?.setDispatchMeter?.(provider=>{if(provider==='groq')this.count();});
    this.exhaustedUntil=0;this.active=false;this.offline=false;this.error=null;
  }
  get key(){return this.accounts.key('groq');}
  async initialize(){
    try{const saved=await this.loadUsage();if(saved&&saved.day===utcDay(this.clock())&&Number.isSafeInteger(saved.used)&&saved.used>=0){this.usage={day:saved.day,used:saved.used};this.exhaustedUntil=Number(saved.exhaustedUntil)||0;}}catch{}
    this.emit('update',this.snapshot());return this.snapshot();
  }
  rollDay(){const day=utcDay(this.clock());if(this.usage.day!==day){this.usage={day,used:0};this.seen.clear();this.exhaustedUntil=0;}}
  persist(){Promise.resolve(this.saveUsage({day:this.usage.day,used:this.usage.used,exhaustedUntil:this.exhaustedUntil})).catch(()=>{});}
  note(model,headers){
    const read=name=>{const v=headers?.get?.(name);return v===null||v===undefined||v===''?NaN:Number(v);};
    const limit=read('x-ratelimit-limit-requests'),remaining=read('x-ratelimit-remaining-requests');
    if(limit>0&&remaining>=0){this.seen.set(model,{limit,remaining});this.emit('update',this.snapshot());}
  }
  allowance(){
    this.rollDay();
    const limit=MODELS.reduce((n,m)=>n+(this.seen.get(m.id)?.limit??PER_MODEL),0);
    const unseen=MODELS.filter(m=>!this.seen.has(m.id)).length,exact=unseen===0;
    // Until every model has answered once today, what Talby counted itself is the guide.
    const remaining=this.exhaustedUntil>this.clock()?0:exact?[...this.seen.values()].reduce((n,v)=>n+v.remaining,0):Math.max(0,limit-this.usage.used);
    return {limit,remaining,exact};
  }
  state(){
    if(!this.key)return this.error?'reconnect':'disconnected';
    if(this.allowance().remaining<=0)return 'used-up';
    return this.offline?'offline':'ready';
  }
  snapshot(){
    const state=this.state(),{limit,remaining,exact}=this.allowance();
    return {state,connected:Boolean(this.key),usable:state==='ready',remaining,limit,exact,used:this.usage.used,
      resetsAt:this.exhaustedUntil>this.clock()?this.exhaustedUntil:nextUtcMidnight(this.clock()),message:this.error,model:MODELS[0].label};
  }
  usable(){return this.state()==='ready';}
  setOffline(value){if(this.offline!==value){this.offline=value;this.emit('update',this.snapshot());}}
  async refresh(){this.emit('update',this.snapshot());return this.snapshot();}
  revoked(){this.error='Groq no longer accepts this key. Connect again.';Promise.resolve(this.accounts.remove('groq')).catch(()=>{});this.emit('update',this.snapshot());}
  ready(){
    if(!this.key)throw new FreeCloudError('not_connected','Free AI is not connected.');
    if(this.allowance().remaining<=0)throw new FreeCloudError('used_up','Today’s free AI allowance is used up.',{resetAt:this.snapshot().resetsAt});
    if(this.active)throw new FreeCloudError('busy','An AI answer is already being prepared.');
  }
  count(){this.rollDay();this.usage.used+=1;this.persist();this.emit('update',this.snapshot());}

  // Answers one question. Throws a FreeCloudError; failures before any words are shown are safe to retry elsewhere.
  async ask(text,history,signal,onText){
    this.ready();this.error=null;const key=this.key;
    let messages;
    try{messages=contextMessages(text,history).map((m,i)=>i===0?{role:'system',content:'You are Talby, a helpful assistant. Answer clearly and concisely only in English. Never stop at saying you can’t: give the closest thing you can do.'}:m);}
    catch{throw new FreeCloudError('too_long','This question is too long for free AI.');}
    this.active=true;let started=false;
    try{
      const transport=AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(120000)]);
      let failed=null;
      for(const m of MODELS){
        transport.throwIfAborted();
        if(key!==this.key)throw new FreeCloudError('auth','The connected account changed. Please try again.');
        this.count();
        let response;
        try{response=await this.fetcher(API+'/chat/completions',{method:'POST',redirect:'error',signal:transport,
          headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({model:m.id,messages,stream:true,max_tokens:2000,temperature:.5,...m.extra})});}
        catch{if(signal?.aborted)throw new Error('Task cancelled.');this.setOffline(true);throw new FreeCloudError('offline','Talby could not reach free AI.');}
        if(key!==this.key)throw new FreeCloudError('auth','The connected account changed. Please try again.');
        this.setOffline(false);this.note(m.id,response.headers);
        if(!response.ok){failed=await this.failure(response);if(failed.code==='auth')throw failed;continue;}
        const answer=await readAnswerStream(response.body,{signal,onText:value=>{started=true;onText?.(value);}});
        return {answer,model:m.id,label:m.label,confirmed:true};
      }
      throw failed;
    }catch(error){
      if(signal?.aborted)throw new Error('Task cancelled.');
      if(error instanceof FreeCloudError){error.streamed=started;throw error;}
      throw new FreeCloudError(started?'interrupted':'unavailable',started?'The free AI answer was interrupted.':'Free AI could not finish this answer.',{streamed:started});
    }finally{this.active=false;}
  }
  // One planning request for a cloud action (cloud-actions.cjs): the account's models take turns.
  async act(messages,schema,signal,{picture=false}={}){
    this.ready();this.active=true;
    try{return await this.accounts.act(messages,signal,{picture,seen:(model,headers)=>this.note(model,headers)});}
    catch(error){if(signal?.aborted)throw new Error('Task cancelled.');throw new FreeCloudError('unavailable','Free AI could not finish this plan.');}
    finally{this.active=false;}
  }
  async failure(response){
    const status=response.status,detail=await response.text().then(t=>t.slice(0,2000)).catch(()=>'');
    if(status===401){this.revoked();return new FreeCloudError('auth','Groq no longer accepts this key.');}
    if(status===429){
      const retry=Number(response.headers?.get?.('retry-after'));
      const resetAt=Number.isFinite(retry)&&retry>0?this.clock()+retry*1000:null;
      // A short wait is a busy model; the day is only declared used up when every model's own count is at zero.
      if(/per[- ]day|\(RPD\)|\(TPD\)/i.test(detail)&&this.seen.size===MODELS.length&&[...this.seen.values()].every(v=>v.remaining===0)){this.exhaustedUntil=nextUtcMidnight(this.clock());this.persist();this.emit('update',this.snapshot());return new FreeCloudError('used_up','Today’s free AI allowance is used up.',{resetAt:this.exhaustedUntil});}
      return new FreeCloudError('busy','Free AI is busy right now.',{resetAt});
    }
    return new FreeCloudError('unavailable','Free AI could not answer right now.');
  }
}
module.exports={FreeCloud,FreeCloudError,MODELS,utcDay,nextUtcMidnight,API};
