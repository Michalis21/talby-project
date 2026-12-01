'use strict';
const count=n=>Number.isSafeInteger(n)&&n>=0;
const price=n=>Number.isFinite(n)&&n>=0;
// USD / million tokens times token count equals integer micro-USD before rounding.
// Reasoning tokens are already included in output; never charge them twice.
function measuredCost(route,usage){
  if(!usage||![usage.input,usage.output,usage.cachedInput??0,usage.cacheWrite5m??0,usage.cacheWrite1h??0].every(count))return null;
  const read=usage.cachedInput??0,w5=usage.cacheWrite5m??0,w1=usage.cacheWrite1h??0;
  const plain=usage.input-read-w5-w1;
  if(plain<0||![route.inputUsdPerMillion,route.outputUsdPerMillion].every(price))return null;
  if((read&&!price(route.cachedInputUsdPerMillion))||(w5&&!price(route.cacheWriteUsdPerMillion))||(w1&&!price(route.cacheWrite1hUsdPerMillion)))return null;
  // Some APIs do not expose cache-write counts for models that bill writes separately.
  if((route.requiresCacheWriteUsage===true||route.provider!=='anthropic'&&(route.cacheWriteUsdPerMillion>0||route.cacheWrite1hUsdPerMillion>0))&&usage.cacheWritesKnown!==true)return null;
  if(usage.unpricedCharges===true)return null;
  const tools=usage.toolCostMicro??0;if(!count(tools))return null;
  const amount=Math.ceil(plain*route.inputUsdPerMillion+read*(route.cachedInputUsdPerMillion??0)+w5*(route.cacheWriteUsdPerMillion??0)+w1*(route.cacheWrite1hUsdPerMillion??0)+usage.output*route.outputUsdPerMillion+tools);
  return Number.isSafeInteger(amount)?amount:null;
}
function normalizedUsage(provider,data){
  const u=provider==='google'?data.usageMetadata:data.usage;
  if(!u)return null;
  let usage;
  if(provider==='openai')usage={input:u.input_tokens,output:u.output_tokens,cachedInput:u.input_tokens_details?.cached_tokens??0,reasoning:u.output_tokens_details?.reasoning_tokens??0,cacheWritesKnown:false};
  else if(provider==='anthropic'){
    const read=u.cache_read_input_tokens??0,write=u.cache_creation_input_tokens??0;
    const w1=u.cache_creation?.ephemeral_1h_input_tokens??0,w5=u.cache_creation?.ephemeral_5m_input_tokens??write-w1;
    usage={input:Number.isSafeInteger(u.input_tokens)?u.input_tokens+read+write:null,output:u.output_tokens,cachedInput:read,cacheWrite5m:w5,cacheWrite1h:w1,cacheWritesKnown:true};
  }else if(provider==='google')usage={input:u.promptTokenCount,output:Number.isSafeInteger(u.candidatesTokenCount)?u.candidatesTokenCount+(u.thoughtsTokenCount??0):null,cachedInput:u.cachedContentTokenCount??0,reasoning:u.thoughtsTokenCount??0,cacheWritesKnown:true};
  else usage={input:u.prompt_tokens,output:u.completion_tokens,cachedInput:u.prompt_cache_hit_tokens??u.prompt_tokens_details?.cached_tokens??0,reasoning:u.completion_tokens_details?.reasoning_tokens??0,cacheWritesKnown:false};
  return count(usage.input)&&count(usage.output)&&count(usage.reasoning??0)?usage:null;
}
module.exports={measuredCost,normalizedUsage};
