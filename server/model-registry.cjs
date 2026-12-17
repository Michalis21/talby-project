'use strict';
// The versioned model catalog (model-registry.json) is the one place model names,
// prices, limits and capabilities live. An operator enables a model by listing its
// id in TALBY_ROUTES with a server-side key reference; the catalog fills in the rest.
// Nothing in the catalog runs by itself, and no key ever lives in it.
const catalog=require('./model-registry.json');

const PROVIDERS=Object.freeze(['openai','anthropic','google','deepseek','moonshot','xai','mistral','qwen','groq','cerebras']);
const TIERS=Object.freeze(['efficient','advanced']);
const CAPABILITY_KEYS=Object.freeze(['text','streaming','tools','structured','vision','audio']);

function validateCatalog(doc=catalog){
  if(!doc||doc.schema!==2||typeof doc.version!=='string'||!Array.isArray(doc.models))throw new Error('Unsupported model catalog.');
  const seen=new Set();
  for(const m of doc.models){
    if(!PROVIDERS.includes(m.provider)||typeof m.model!=='string'||!/^[a-zA-Z0-9_.:/-]{1,120}$/.test(m.model))throw new Error('Invalid catalog model.');
    if(!TIERS.includes(m.tier))throw new Error(`Catalog model ${m.model} needs a tier.`);
    const id=`${m.provider}:${m.model}`;if(seen.has(id))throw new Error('Duplicate catalog model.');seen.add(id);
    for(const [k,v] of Object.entries(m.prices||{}))if(v!==null&&!(Number.isFinite(v)&&v>=0&&v<1000))throw new Error(`Invalid price ${k} for ${id}.`);
    if(m.enabled!==false)throw new Error('Catalog entries are never enabled by themselves.');
    if(m.effortLevels!=null&&(!Array.isArray(m.effortLevels)||m.effortLevels.some(e=>!['low','medium','high'].includes(e))))throw new Error(`Invalid effort levels for ${id}.`);
  }
  return doc;
}
function catalogEntry(id,doc=catalog){return doc.models.find(m=>`${m.provider}:${m.model}`===id)||null;}

// Turns a catalog entry plus operator settings into a router route. Operator
// settings may only narrow it: plans, key, authorization, free-tier use, and
// workspace. Unverified (null) values stay absent, so strict startup refuses them.
function routeFromCatalog(entry,config){
  const p=entry.prices||{},free=config.freeTier===true;
  if(free&&entry.freeTier!==true)throw new Error(`${entry.model} has no verified free tier.`);
  const route={
    provider:entry.provider,model:entry.model,label:entry.label||undefined,
    authorized:config.authorized,plans:config.plans,keyEnv:config.keyEnv,
    inputUsdPerMillion:free?0:p.input,outputUsdPerMillion:free?0:p.output,
    capabilities:CAPABILITY_KEYS.filter(k=>entry.capabilities?.[k]===true),
    reasoningTier:entry.tier==='advanced'?'advanced':'standard',
    priceSource:entry.priceSource??undefined,verifiedAt:entry.verifiedAt
  };
  if(!free){
    if(p.cachedInput!=null)route.cachedInputUsdPerMillion=p.cachedInput;
    if(p.cacheWrite5m!=null)route.cacheWriteUsdPerMillion=p.cacheWrite5m;
    if(p.cacheWrite1h!=null)route.cacheWrite1hUsdPerMillion=p.cacheWrite1h;
  }
  if(entry.contextWindow)route.contextWindow=entry.contextWindow;
  // The plan output cap bounds the request; the model limit must be known.
  if(entry.maxOutput)route.maxOutput=Math.min(entry.maxOutput,config.maxOutput??16000);
  if(entry.effortLevels)route.effortLevels=[...entry.effortLevels];
  if(free&&entry.freeTierTrainsOnInputs!==false)route.trainsOnInputs=true;
  if(entry.sensitiveContentAllowed===false)route.sensitiveAllowed=false;
  // Published request/token limits of the provider tier (quota.cjs); absent when not published.
  if(entry.rateLimits)route.limits=require('./quota.cjs').validateLimits(entry.rateLimits);
  if(config.workspace)route.workspace=config.workspace;
  if(config.groups)route.groups=config.groups;
  return route;
}
// Accepts catalog references ({id,keyEnv,plans,authorized}) and full legacy routes.
function resolveRoutes(configured,doc=catalog){
  if(!Array.isArray(configured))throw new Error('Configure routes as a list.');
  return configured.map(r=>{
    if(!r||typeof r.id!=='string')return r;
    const entry=catalogEntry(r.id,doc);
    if(!entry)throw new Error(`Unknown catalog model ${r.id}.`);
    return routeFromCatalog(entry,r);
  });
}
module.exports={catalog,validateCatalog,catalogEntry,routeFromCatalog,resolveRoutes,PROVIDERS,TIERS};
