'use strict';
// "Connect free AI": the person's own OpenRouter account, connected in one click.
// Talby never sees a password. The sign-in uses OAuth with PKCE and returns an API key
// that belongs to the person, is stored encrypted on this PC, and is spent against
// the person's own free allowance. Only free models that do not keep or train on
// prompts are used, and only for hard, general, non-personal questions
// (see free-eligibility.cjs). When the allowance is used up, or there is no
// connection, Talby answers on this PC instead.
const http=require('node:http');
const crypto=require('node:crypto');
const {EventEmitter}=require('node:events');
const {readAnswerStream}=require('./answer-stream.cjs');
const {contextMessages}=require('./local-ai.cjs');

const API='https://openrouter.ai/api/v1';
const AUTH='https://openrouter.ai/auth';
const CONNECT_TIMEOUT_MS=5*60*1000;
const CATALOG_TTL_MS=6*60*60*1000;
const DEFAULT_DAILY_LIMIT=50;      // OpenRouter free models, accounts with under 10 credits.
const MAX_CANDIDATES=3;
const MIN_CONTEXT=32000;
const KEY_PATTERN=/^sk-or-[A-Za-z0-9_-]{16,300}$/;
const KEEPS_PROMPTS=/\b(?:retain|retained|logged|logs?|stores?|stored|train|trained|training|improve (?:the|its|our) (?:model|service)s?)\b/i;

const base64url=buffer=>Buffer.from(buffer).toString('base64url');
const utcDay=now=>new Date(now).toISOString().slice(0,10);
const nextUtcMidnight=now=>{const d=new Date(now);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+1);};

class FreeCloudError extends Error{
  constructor(code,message,{streamed=false,resetAt=null}={}){super(message);this.name='FreeCloudError';this.code=code;this.streamed=streamed;this.resetAt=resetAt;}
}

// Pick the free chat models to try, best first. A model stays out when its own
// description says that prompts may be kept or used for training; the request
// also demands data_collection:"deny", so the routing layer refuses any host that keeps prompts.
function chooseModels(list,{now=Date.now(),actions=false,pictures=false,only=null}={}){
  const rows=[];
  for(const m of Array.isArray(list)?list:[]){
    const id=typeof m?.id==='string'?m.id:'';
    if(!/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*:free$/i.test(id))continue;
    const input=m.architecture?.input_modalities,output=m.architecture?.output_modalities;
    if(!Array.isArray(input)||!input.includes('text')||!Array.isArray(output)||output.length!==1||output[0]!=='text')continue;
    if(!(m.context_length>=MIN_CONTEXT)||pictures&&!input.includes('image'))continue;
    if(m.pricing?.prompt!=='0'||m.pricing?.completion!=='0')continue;
    if(m.expiration_date&&Date.parse(m.expiration_date)<=now)continue;
    if(KEEPS_PROMPTS.test(String(m.description||'')))continue;
    const can=Array.isArray(m.supported_parameters)?m.supported_parameters:[];
    if(actions&&!can.includes('structured_outputs'))continue;
    if(only&&!only.has(id))continue;
    const index=m.benchmarks?.artificial_analysis?.intelligence_index;
    // Models without a published score rank behind scored ones of similar age.
    rows.push({id,label:String(m.name||id).replace(/\s*\(free\)\s*$/i,'').slice(0,60),score:Number.isFinite(index)?index:8,created:Number.isFinite(m.created)?m.created:0,
      slow:m.reasoning?.mandatory===true,...(actions?{thinks:can.includes('reasoning')}:{})});
  }
  if(actions){
    // Steps on the screen: the strongest planner that can answer in a fixed shape. Thinking first is worth it here, kept short by act().
    rows.sort((a,b)=>(b.score-a.score)||(b.created-a.created));const best=rows[0];
    return best?rows.filter(r=>r.thinks===best.thinks).slice(0,MAX_CANDIDATES):[];
  }
  rows.sort((a,b)=>(a.slow-b.slow)||(b.score-a.score)||(b.created-a.created));
  return rows.slice(0,MAX_CANDIDATES);
}

// The key endpoint reports the daily free-model counter. Field names vary, so each
// number is read by what it means and anything unreadable is ignored.
function readAllowance(data){
  const raw=data?.data?.free_model_daily_requests??data?.free_model_daily_requests;
  if(!raw||typeof raw!=='object')return null;
  const pick=pattern=>{for(const [key,value] of Object.entries(raw))if(pattern.test(key)&&Number.isSafeInteger(value)&&value>=0)return value;return null;};
  const limit=pick(/^(?:limit|ceiling|max|daily_limit|total)$/i),remaining=pick(/^remaining$/i),used=pick(/^(?:used|count|counter|requests)$/i);
  if(limit===null&&remaining===null&&used===null)return null;
  const ceiling=limit??(remaining!==null&&used!==null?remaining+used:null);
  return {limit:ceiling,remaining:remaining??(ceiling!==null&&used!==null?Math.max(0,ceiling-used):null)};
}

class FreeCloud extends EventEmitter{
  constructor({fetcher=fetch,loadKey,saveKey,loadUsage,saveUsage,openUrl,clock=Date.now,listen=http.createServer}={}){
    super();
    if(typeof loadKey!=='function'||typeof saveKey!=='function'||typeof openUrl!=='function')throw new Error('Free AI needs secure key storage and a way to open the sign-in page.');
    Object.assign(this,{fetcher,loadKey,saveKey,loadUsage:loadUsage||(async()=>null),saveUsage:saveUsage||(async()=>{}),openUrl,clock,listen});
    this.key=null;this.connecting=null;this.models=[];this.catalogue=[];this.keepsNothing=null;this.modelsAt=0;this.error=null;this.offline=false;
    this.usage={day:utcDay(clock()),used:0,limit:DEFAULT_DAILY_LIMIT,remaining:DEFAULT_DAILY_LIMIT,exact:false};this.exhaustedUntil=0;this.active=false;
  }
  async initialize(){
    try{const key=await this.loadKey();this.key=typeof key==='string'&&KEY_PATTERN.test(key)?key:null;}
    catch{this.key=null;this.error='Your saved free AI connection could not be read. Connect again.';}
    try{const saved=await this.loadUsage();if(saved&&saved.day===utcDay(this.clock())&&Number.isSafeInteger(saved.used)&&saved.used>=0){this.usage={...this.usage,used:saved.used,limit:Number.isSafeInteger(saved.limit)&&saved.limit>0?saved.limit:DEFAULT_DAILY_LIMIT};this.exhaustedUntil=Number.isSafeInteger(saved.exhaustedUntil)?saved.exhaustedUntil:0;}}catch{}
    this.rollDay();this.emit('update',this.snapshot());
    return this.snapshot();
  }
  // The counter belongs to one UTC day; a new day starts with the full allowance.
  rollDay(){
    const day=utcDay(this.clock());
    if(this.usage.day!==day){this.usage={...this.usage,day,used:0,exact:false};this.exhaustedUntil=0;}
    this.usage.remaining=Math.max(0,this.usage.limit-this.usage.used);
    if(this.exhaustedUntil&&this.exhaustedUntil<=this.clock())this.exhaustedUntil=0;
  }
  persist(){this.saveUsage({day:this.usage.day,used:this.usage.used,limit:this.usage.limit,exhaustedUntil:this.exhaustedUntil}).catch(()=>{});}
  state(){
    this.rollDay();
    if(this.connecting)return 'connecting';
    if(!this.key)return this.error?'reconnect':'disconnected';
    if(this.exhaustedUntil>this.clock()||this.usage.remaining<=0)return 'used-up';
    return this.offline?'offline':'ready';
  }
  snapshot(){
    const state=this.state();
    return {state,connected:Boolean(this.key),usable:state==='ready',
      remaining:this.key?this.usage.remaining:null,limit:this.key?this.usage.limit:null,exact:this.usage.exact,
      resetsAt:this.key&&state==='used-up'?(this.exhaustedUntil>this.clock()?this.exhaustedUntil:nextUtcMidnight(this.clock())):null,
      model:this.models[0]?.label||null,message:this.error};
  }
  usable(){return this.state()==='ready';}
  setOffline(value){if(this.offline!==value){this.offline=value;this.emit('update',this.snapshot());}}

  // One-click sign-in. The page opens in the person's browser and returns to a
  // loopback address on this PC; nothing else can complete the exchange.
  async connect(){
    if(this.connecting)return this.connecting.promise;
    const verifier=base64url(crypto.randomBytes(32)),challenge=base64url(crypto.createHash('sha256').update(verifier).digest()),state=base64url(crypto.randomBytes(16));
    let server,timer,settle;const promise=new Promise((resolve,reject)=>{settle={resolve,reject};});
    const finish=(error,value)=>{clearTimeout(timer);try{server?.close();server?.closeAllConnections?.();}catch{}
      if(this.connecting?.promise===promise)this.connecting=null;this.emit('update',this.snapshot());error?settle.reject(error):settle.resolve(value);};
    this.connecting={promise,cancel:()=>finish(new FreeCloudError('cancelled','Connecting was cancelled.'))};
    this.error=null;this.emit('update',this.snapshot());
    try{
      server=this.listen(async(request,response)=>{
        const page=(title,text,status=200)=>{response.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});
          response.end(`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;margin:4rem auto;max-width:28rem;text-align:center"><h1 style="font-size:1.4rem">${title}</h1><p>${text}</p>`);};
        const url=new URL(request.url,'http://127.0.0.1');
        if(request.method!=='GET'||url.pathname!=='/callback'){response.writeHead(404);response.end();return;}
        if(url.searchParams.get('state')!==state){page('Not connected','This page did not come from Talby. You can close it.',400);return;}
        const code=url.searchParams.get('code');
        if(!code||!/^[\w.~-]{8,512}$/.test(code)){page('Not connected','Free AI was not allowed. You can close this tab and try again in Talby.',400);finish(new FreeCloudError('denied','Free AI was not connected.'));return;}
        try{
          const key=await this.exchange(code,verifier);
          await this.saveKey(key);this.key=key;this.error=null;this.offline=false;this.usage={...this.usage,used:0,exact:false};this.exhaustedUntil=0;this.persist();
          page('Free AI is connected','You can close this tab and go back to Talby.');
          finish(null,this.snapshot());
          this.refresh().catch(()=>{});
        }catch(error){page('Not connected','Talby could not finish connecting. Go back to Talby and try again.',502);finish(error instanceof FreeCloudError?error:new FreeCloudError('unavailable','Talby could not finish connecting. Try again.'));}
      });
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
      const port=server.address().port;
      const callback=`http://localhost:${port}/callback`;
      const link=`${AUTH}?${new URLSearchParams({callback_url:callback,code_challenge:challenge,code_challenge_method:'S256',state,key_label:'Talby (free AI)'})}`;
      timer=setTimeout(()=>finish(new FreeCloudError('timeout','Connecting took too long. Try again.')),CONNECT_TIMEOUT_MS);timer.unref?.();
      await this.openUrl(link);
    }catch(error){finish(error instanceof FreeCloudError?error:new FreeCloudError('unavailable','Talby could not start connecting. Try again.'));}
    return promise;
  }
  cancelConnect(){this.connecting?.cancel();}
  async exchange(code,verifier){
    let response;
    try{response=await this.fetcher(API+'/auth/keys',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({code,code_verifier:verifier,code_challenge_method:'S256'}),signal:AbortSignal.timeout(20000)});}
    catch{throw new FreeCloudError('offline','Talby could not reach OpenRouter. Check your connection and try again.');}
    if(!response.ok)throw new FreeCloudError('denied','OpenRouter did not accept the sign-in. Try connecting again.');
    const data=await response.json().catch(()=>null);
    if(typeof data?.key!=='string'||!KEY_PATTERN.test(data.key))throw new FreeCloudError('unavailable','OpenRouter returned an unexpected answer. Try again.');
    return data.key;
  }
  async disconnect(){
    this.cancelConnect();
    await this.saveKey(null);
    this.key=null;this.error=null;this.exhaustedUntil=0;this.persist();this.emit('update',this.snapshot());
    return this.snapshot();
  }

  // Reads the person's allowance and the current list of free models. Both are
  // best effort: failing to refresh never blocks a question.
  async refresh(signal){
    if(!this.key)return this.snapshot();
    const headers={Authorization:'Bearer '+this.key};
    try{
      const response=await this.fetcher(API+'/key',{redirect:'error',headers,signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(10000)])});
      if(response.status===401||response.status===403)return this.revoked();
      if(response.ok){
        const allowance=readAllowance(await response.json().catch(()=>null));
        if(allowance&&allowance.limit!==null&&allowance.limit>0){
          this.usage.limit=allowance.limit;
          if(allowance.remaining!==null){this.usage.used=Math.max(0,allowance.limit-allowance.remaining);this.usage.exact=true;}
          this.rollDay();this.persist();
        }
        this.setOffline(false);
      }
    }catch(error){if(signal?.aborted)throw error;this.setOffline(true);}
    if(!this.models.length||this.clock()-this.modelsAt>CATALOG_TTL_MS){
      try{
        const response=await this.fetcher(API+'/models?max_price=0',{redirect:'error',signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(15000)])});
        if(response.ok){const data=(await response.json().catch(()=>null))?.data;this.catalogue=Array.isArray(data)?data.filter(m=>typeof m?.id==='string'&&m.id.endsWith(':free')):[];this.keepsNothing=null;this.models=chooseModels(this.catalogue,{now:this.clock()});this.modelsAt=this.clock();}
      }catch(error){if(signal?.aborted)throw error;}
    }
    this.emit('update',this.snapshot());
    return this.snapshot();
  }
  revoked(){this.key=null;this.error='OpenRouter no longer accepts this connection. Connect again in Account & plan.';this.saveKey(null).catch(()=>{});this.emit('update',this.snapshot());return this.snapshot();}

  // Answers one question with the best available free model that keeps no prompts.
  // Throws a FreeCloudError; failures before any words are shown are safe to retry elsewhere.
  async ask(text,history,signal,onText){
    if(!this.key)throw new FreeCloudError('not_connected','Free AI is not connected.');
    this.rollDay();
    if(this.exhaustedUntil>this.clock()||this.usage.remaining<=0)throw new FreeCloudError('used_up','Today’s free AI allowance is used up.',{resetAt:this.snapshot().resetsAt});
    if(this.active)throw new FreeCloudError('busy','An AI answer is already being prepared.');
    if(!this.models.length)await this.refresh(signal).catch(error=>{if(signal?.aborted)throw error;});
    if(!this.models.length)throw new FreeCloudError('unavailable','No free AI model that keeps prompts private is available right now.');
    // Stricter than the on-device engine: no personal preferences and only the conversation text.
    let messages;
    try{messages=contextMessages(text,history).map((m,i)=>i===0?{role:'system',content:'You are Talby, a helpful assistant. Answer clearly and concisely in the language of the question. Never stop at saying you can’t: give the closest thing you can do, then the steps for the rest.'}:m);}
    catch{throw new FreeCloudError('too_long','This question is too long for free AI.');}
    const models=this.models.map(m=>m.id);
    this.active=true;let started=false;
    try{
      // The request is counted by OpenRouter even when it fails, so count it first.
      this.usage.used+=1;this.usage.exact=false;this.rollDay();this.persist();this.emit('update',this.snapshot());
      const body={model:models[0],models,messages,stream:true,max_tokens:2000,temperature:.5,
        provider:{data_collection:'deny',allow_fallbacks:true},reasoning:{exclude:true}};
      const transport=AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(120000)]);
      let response;
      try{response=await this.fetcher(API+'/chat/completions',{method:'POST',redirect:'error',signal:transport,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.key,'HTTP-Referer':'https://talby.app','X-Title':'Talby'},body:JSON.stringify(body)});}
      catch(error){if(signal?.aborted)throw new Error('Task cancelled.');this.setOffline(true);throw new FreeCloudError('offline','Talby could not reach free AI.');}
      this.setOffline(false);
      if(!response.ok)throw await this.failure(response);
      let served=null;
      const answer=await readAnswerStream(response.body,{signal,onPacket:packet=>{if(typeof packet.model==='string'&&!served)served=packet.model;},onText:value=>{started=true;onText?.(value);}});
      this.refresh().catch(()=>{});   // keep "remaining today" exact
      const known=this.models.find(m=>m.id===served);
      return {answer,model:served||models[0],label:known?.label||'Free cloud AI',confirmed:Boolean(known)};
    }catch(error){
      this.refresh().catch(()=>{});
      if(signal?.aborted)throw new Error('Task cancelled.');
      if(error instanceof FreeCloudError){error.streamed=started;throw error;}
      throw new FreeCloudError(started?'interrupted':'unavailable',started?'The free AI answer was interrupted.':'Free AI could not finish this answer.',{streamed:started});
    }finally{this.active=false;}
  }
  // One planning request for a cloud action (cloud-actions.cjs): a short JSON reply in a fixed shape, never streamed.
  // Stricter than ask(): the names on a screen go only to hosts that keep nothing at all (zero data retention).
  async act(messages,schema,signal,{picture=false}={}){
    if(!this.key)throw new FreeCloudError('not_connected','Free AI is not connected.');
    this.rollDay();
    if(this.exhaustedUntil>this.clock()||this.usage.remaining<=0)throw new FreeCloudError('used_up','Today’s free AI allowance is used up.',{resetAt:this.snapshot().resetsAt});
    if(this.active)throw new FreeCloudError('busy','An AI answer is already being prepared.');
    this.active=true;
    try{
      if(!this.catalogue.length)await this.refresh(signal).catch(error=>{if(signal?.aborted)throw error;});
      const none=()=>new FreeCloudError('unavailable','No free AI that keeps nothing can plan steps right now.');
      let models=chooseModels(this.catalogue,{now:this.clock(),actions:true,pictures:picture,only:this.keepsNothing});if(!models.length)throw none();
      this.usage.used+=1;this.usage.exact=false;this.rollDay();this.persist();this.emit('update',this.snapshot());
      const transport=AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(60000)]);
      const send=async list=>{try{return await this.fetcher(API+'/chat/completions',{method:'POST',redirect:'error',signal:transport,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+this.key,'HTTP-Referer':'https://talby.app','X-Title':'Talby'},
        body:JSON.stringify({model:list[0].id,models:list.map(m=>m.id),messages,stream:false,max_tokens:3000,temperature:.1,
          response_format:{type:'json_schema',json_schema:{name:'steps',strict:true,schema}},
          provider:{data_collection:'deny',zdr:true,allow_fallbacks:true,require_parameters:true},...(list[0].thinks?{reasoning:{effort:'low',exclude:true}}:{})})});}
        catch{if(signal?.aborted)throw new Error('Task cancelled.');if(transport.aborted)throw new FreeCloudError('busy','Free AI took too long to answer.');this.setOffline(true);throw new FreeCloudError('offline','Talby could not reach free AI.');}};
      let response=await send(models);
      if(response.status===404&&!this.keepsNothing){
        // None of the best models has such a host now: read which ones do, and try those once.
        response.body?.cancel?.().catch?.(()=>{});
        const list=await this.fetcher(API+'/endpoints/zdr',{redirect:'error',signal:transport}).then(r=>r.ok?r.json():null).catch(()=>null);
        if(!Array.isArray(list?.data))throw none();
        this.keepsNothing=new Set(list.data.map(e=>e?.model_id).filter(id=>typeof id==='string'));
        models=chooseModels(this.catalogue,{now:this.clock(),actions:true,pictures:picture,only:this.keepsNothing});if(!models.length)throw none();
        response=await send(models);
      }
      this.setOffline(false);
      if(!response.ok)throw await this.failure(response);
      const data=await response.json().catch(()=>null),content=data?.choices?.[0]?.message?.content;
      if(typeof content!=='string'||!content.trim()||content.length>20000)throw new FreeCloudError('unavailable','Free AI could not finish this plan.');
      return content;
    }catch(error){if(signal?.aborted)throw new Error('Task cancelled.');throw error instanceof FreeCloudError?error:new FreeCloudError('unavailable','Free AI could not finish this plan.');}
    finally{this.active=false;this.refresh().catch(()=>{});}
  }
  async failure(response){
    const status=response.status;
    const detail=await response.text().then(t=>t.slice(0,2000)).catch(()=>'');
    if(status===401||status===403){this.revoked();return new FreeCloudError('auth','OpenRouter no longer accepts this connection.');}
    if(status===429){
      const reset=Number(response.headers?.get?.('x-ratelimit-reset')),retry=Number(response.headers?.get?.('retry-after'));
      // A short wait is a busy provider; the daily allowance is only declared used up when OpenRouter says so.
      const remaining=response.headers?.get?.('x-ratelimit-remaining');
      const dailyGone=/per[- ]day|daily/i.test(detail)||(remaining!==null&&remaining!==undefined&&Number(remaining)===0&&!/per[- ]min/i.test(detail));
      let resetAt=Number.isFinite(reset)&&reset>1e12?reset:Number.isFinite(retry)&&retry>0?this.clock()+retry*1000:null;
      if(dailyGone){this.exhaustedUntil=resetAt&&resetAt>this.clock()&&resetAt-this.clock()<=26*3600000?resetAt:nextUtcMidnight(this.clock());this.usage.used=Math.max(this.usage.used,this.usage.limit);this.rollDay();this.persist();this.emit('update',this.snapshot());return new FreeCloudError('used_up','Today’s free AI allowance is used up.',{resetAt:this.exhaustedUntil});}
      return new FreeCloudError('busy','Free AI is busy right now.',{resetAt});
    }
    if(status===402)return new FreeCloudError('unavailable','Free AI is not available for this account right now.');
    return new FreeCloudError('unavailable','Free AI could not answer right now.');
  }
}
module.exports={FreeCloud,FreeCloudError,chooseModels,readAllowance,utcDay,nextUtcMidnight,API};
