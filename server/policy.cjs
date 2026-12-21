'use strict';
const crypto=require('node:crypto');
class PublicError extends Error {constructor(status,code,message,extra={}){super(message);Object.assign(this,{status,code,extra});}}
const fail=(status,code,message,extra)=>{throw new PublicError(status,code,message,extra);};
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const token=()=>crypto.randomBytes(32).toString('base64url');
const {DEFAULT_PLANS:PLANS}=require('./plan-policy.cjs');
// Calendar-month slices of a paid period: a yearly payer gets the same monthly allowance as a monthly payer,
// not one allowance for twelve months. Slice 0 keeps the original key `paid:<from>`, so every grant already
// made is respected. A slice shorter than 5 days at the tail is merged into the one before it.
const addMonths=(ms,n)=>{const d=new Date(ms),day=d.getUTCDate();const t=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+n,1,d.getUTCHours(),d.getUTCMinutes(),d.getUTCSeconds(),d.getUTCMilliseconds()));
  const last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();t.setUTCDate(Math.min(day,last));return t.getTime();};
function paidSlice(from,until,now){
  let i=0;while(i<600&&addMonths(from,i+1)<=now&&addMonths(from,i+1)<=until-5*86400000)i++;
  const start=i?addMonths(from,i):from,next=addMonths(from,i+1),end=next<=until-5*86400000?next:until;
  return {index:i,start,end};
}
function periodFor(user,now=Date.now(),plans=PLANS){
  const paid=user.plan==='premium'&&user.paid_until>now;
  const day=new Date(now).toISOString().slice(0,10),start=Date.parse(day+'T00:00:00Z');
  const slice=paid?paidSlice(user.paid_from,user.paid_until,now):null;
  return {plan:paid?'premium':'free',policy:paid?plans.premium:plans.free,day,start:paid?slice.start:start,end:paid?slice.end:start+86400000,key:paid?(slice.index?`paid:${user.paid_from}:m${slice.index}`:`paid:${user.paid_from}`):`day:${day}`};
}
function loopback(value){let u;try{u=new URL(value);}catch{fail(400,'redirect','Invalid sign-in return address.');}
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.pathname!=='/callback'||u.search||u.hash||u.username||u.password)fail(400,'redirect','Invalid sign-in return address.');return u.href;
}
function pkce(value){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(value))fail(400,'pkce','Invalid sign-in challenge.');return value;}
function verifyChallenge(verifier,challenge){if(typeof verifier!=='string'||!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier))return false;const actual=crypto.createHash('sha256').update(verifier).digest('base64url');return actual.length===challenge.length&&crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(challenge));}
function validateRoutes(routes,{strict=false,now=Date.now()}={}){
  if(!Array.isArray(routes)||routes.length>32)throw new Error('Configure at most 32 authorized routes.');
  const seen=new Set();return routes.map(r=>{
    if(!r||!['openai','anthropic','google','deepseek','moonshot','xai','mistral','qwen','groq','cerebras'].includes(r.provider)||typeof r.model!=='string'||!/^[a-zA-Z0-9_.:-]{1,120}$/.test(r.provider==='groq'?r.model.replace(/^openai\//,''):r.model)||!Array.isArray(r.plans)||!r.plans.length||r.plans.some(p=>!Object.hasOwn(PLANS,p))||r.authorized!==true)throw new Error('Every AI route needs a supported provider, model, plans and explicit commercial authorization.');
    if(!/^[A-Z][A-Z0-9_]{2,100}$/.test(r.keyEnv)||![r.inputUsdPerMillion,r.outputUsdPerMillion].every(n=>Number.isFinite(n)&&n>=0&&n<1000))throw new Error('Every AI route needs a server key reference and verified finite prices.');
    for(const name of ['cachedInputUsdPerMillion','cacheWriteUsdPerMillion','cacheWrite1hUsdPerMillion'])if(r[name]!==undefined&&(!Number.isFinite(r[name])||r[name]<0||r[name]>=1000))throw new Error('Cache prices must be finite nonnegative values.');
    if(r.capabilities!==undefined&&(!Array.isArray(r.capabilities)||r.capabilities.some(c=>!['text','streaming','structured','tools','vision','audio','webSearch','browser','desktop'].includes(c))))throw new Error('Invalid model capabilities.');
    if(r.reasoningTier!==undefined&&!['standard','advanced'].includes(r.reasoningTier))throw new Error('Invalid model reasoning tier.');
    if(r.groups!==undefined&&(!Array.isArray(r.groups)||!r.groups.length||r.groups.some(g=>!['SIMPLE','MEDIUM','COMPLEX','REASONING','CODING','DOCUMENT','VOICE'].includes(g))))throw new Error('Invalid model routing group.');
    if(r.proxyAlias!==undefined && (typeof r.proxyAlias!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(r.proxyAlias) || !/^TALBY_PROXY_[A-Z0-9_]+$/.test(r.keyEnv)))throw new Error('Local proxy routes require a model alias and a separate TALBY_PROXY_ key reference.');
    for(const name of ['contextWindow','maxOutput'])if(r[name]!==undefined&&(!Number.isSafeInteger(r[name])||r[name]<1||r[name]>10000000))throw new Error('Invalid model token limit.');
    if(r.effortLevels!==undefined&&(!Array.isArray(r.effortLevels)||r.effortLevels.some(e=>!['low','medium','high'].includes(e))))throw new Error('Invalid reasoning effort levels.');
    for(const name of ['trainsOnInputs','sensitiveAllowed'])if(r[name]!==undefined&&typeof r[name]!=='boolean')throw new Error('Invalid data-handling flag.');
    if(r.label!==undefined&&(typeof r.label!=='string'||!/^[\p{L}\p{N} .+-]{1,60}$/u.test(r.label)))throw new Error('Invalid model label.');
    if(r.provider==='qwen'&&(typeof r.workspace!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(r.workspace)))throw new Error('Qwen requires a verified Singapore workspace ID and matching regional key.');
    if(strict){
      const date=Date.parse(r.verifiedAt),domains={openai:['developers.openai.com','platform.openai.com'],anthropic:['platform.claude.com','claude.com'],google:['ai.google.dev'],deepseek:['api-docs.deepseek.com'],moonshot:['platform.kimi.ai','platform.moonshot.ai'],xai:['docs.x.ai'],mistral:['docs.mistral.ai'],qwen:['www.alibabacloud.com'],groq:['console.groq.com','groq.com'],cerebras:['inference-docs.cerebras.ai']};
      let source;try{source=new URL(r.priceSource);}catch{throw new Error('An official price source is required.');}
      if(source.protocol!=='https:'||source.username||source.password||!domains[r.provider].includes(source.hostname)||!Number.isFinite(date)||date>now||now-date>30*86400000||!r.capabilities?.includes('text')||!r.contextWindow||!r.maxOutput)throw new Error('Every enabled route needs current official pricing, capability and token-limit verification within 30 days.');
    }
    const id=`${r.provider}:${r.model}`;if(seen.has(id))throw new Error('Duplicate AI route.');seen.add(id);return {...r,id};
  });
}
function maximumCost(route,characters,output){
  // UTF-8 bytes upper-bound token count; include instruction/envelope margin. No caching discount assumed.
  const inputRate=Math.max(route.inputUsdPerMillion,route.cacheWriteUsdPerMillion??0,route.cacheWrite1hUsdPerMillion??0,route.cachedInputUsdPerMillion??0);
  return Math.max(1,Math.ceil((characters+2500)*inputRate+output*route.outputUsdPerMillion));
}
module.exports={paidSlice,addMonths,PublicError,fail,hash,token,PLANS,periodFor,loopback,pkce,verifyChallenge,validateRoutes,maximumCost};
