'use strict';
// Talby's intelligence policy: modes, reasoning effort, the provider-independent
// task state, expected cost per successful answer, and session affinity.
// Everything here is deterministic and testable. Provider adapters translate the
// task state into each wire format in providers.cjs; nothing here calls a model.
const {hash}=require('./policy.cjs');

const MODES=Object.freeze(['auto','quality','fast','cost','local','manual']);
// Older desktop builds saved Free/Auto/Best.
const LEGACY_MODES=Object.freeze({free:'local',best:'quality'});
function normalizeMode(mode){const value=LEGACY_MODES[mode]??mode;return MODES.includes(value)?value:'auto';}

// Fast and Cost efficient re-weight the measured signals. They never relax the
// hard constraints (capability, privacy, context, tier) applied before ranking.
const MODE_WEIGHTS=Object.freeze({
  fast:Object.freeze({cost:0.2,reliability:0.3,latency:0.5}),
  cost:Object.freeze({cost:0.8,reliability:0.15,latency:0.05})
});
function weightsFor(mode,policy){return MODE_WEIGHTS[mode]??policy.weights;}

// Quality priority asks for the advanced tier whenever the task is more than a
// short definition or a spoken reply. It does not mean "most expensive model".
function qualityFor(task,mode){
  if(mode!=='quality'||task.quality==='high')return task.quality;
  return task.simple||task.group==='VOICE'?task.quality:'high';
}

const EFFORTS=Object.freeze(['low','medium','high']);
// Reasoning depth follows the task, then the mode. Only routes that list a level
// in effortLevels receive it; others get the provider default.
function effortFor(task,mode){
  let effort=task.quality==='high'?'high':['DOCUMENT','MEDIUM','CODING'].includes(task.group)?'medium':'low';
  if(task.group==='VOICE'&&task.quality!=='high')effort='low';
  if(mode==='fast'||mode==='cost')effort=effort==='high'?'medium':'low';
  if(mode==='quality'&&effort==='low'&&!task.simple&&task.group!=='VOICE')effort='medium';
  return effort;
}
function routeEffort(route,effort){return Array.isArray(route.effortLevels)&&route.effortLevels.includes(effort)?effort:null;}

// A spoken answer is read aloud; a long ceiling only reserves budget it never uses.
function outputBudget(task,planMax){return task.group==='VOICE'&&task.quality!=='high'?Math.min(planMax,600):planMax;}

const MAX_TURNS=12;
// Provider-independent state for one answer. The same state is rendered for any
// provider, so switching providers does not lose the conversation, and no
// provider-specific or hidden reasoning is carried between them.
// When older turns no longer fit, they are compacted deterministically: the
// person's earlier requests are kept as short quotes ahead of the recent turns.
// No model writes the digest, so nothing is invented and nothing extra is billed.
const DIGEST_MAX_BYTES=1200,DIGEST_ITEM_CHARS=140,DIGEST_MIN_BYTES=120;
function clip(text,chars){const flat=text.replace(/\s+/g,' ').trim();return [...flat].length>chars?[...flat].slice(0,chars-1).join('')+'…':flat;}
function fitBytes(text,max){let out='';for(const ch of text){if(Buffer.byteLength(out+ch)>max)break;out+=ch;}return out;}
function digestOf(dropped,maxBytes){
  if(maxBytes<DIGEST_MIN_BYTES)return null;
  const head='Earlier in this conversation (shortened by Talby), the person asked:';
  const lines=[];let bytes=Buffer.byteLength(head);
  // Most recent first, so the closest context survives a tight budget.
  for(const turn of [...dropped].reverse()){
    if(turn.role!=='user')continue;
    const line='\n- '+clip(turn.text,DIGEST_ITEM_CHARS),size=Buffer.byteLength(line);
    if(bytes+size>maxBytes)break;
    lines.unshift(line);bytes+=size;
  }
  return lines.length?head+lines.join(''):null;
}
function taskState({text,history=[],maxBytes}){
  if(typeof text!=='string'||!text.trim())throw new Error('A task needs an objective.');
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw new Error('A task needs a finite context budget.');
  const valid=(Array.isArray(history)?history:[]).filter(t=>t&&['user','assistant'].includes(t.role)&&typeof t.text==='string'&&t.text.trim());
  const turns=[];let bytes=Buffer.byteLength(text),cut=valid.length;
  // Keep the newest turns that fit, contiguously: an older turn never skips past a newer one.
  for(let i=valid.length-1;i>=0;i--){
    const size=Buffer.byteLength(valid[i].text);
    if(turns.length>=MAX_TURNS||bytes+size>maxBytes)break;
    bytes+=size;turns.unshift({role:valid[i].role,text:valid[i].text});cut=i;
  }
  const dropped=valid.slice(0,cut);
  // Providers need alternating turns that start with the user.
  while(turns.length&&turns[0].role!=='user'){bytes-=Buffer.byteLength(turns[0].text);dropped.push(turns.shift());}
  const merged=[];
  for(const turn of turns){const last=merged.at(-1);if(last&&last.role===turn.role)last.text+='\n\n'+turn.text;else merged.push({...turn});}
  if(merged.at(-1)?.role==='user'){merged.push({role:'assistant',text:'(No answer was recorded.)'});}
  let digest=null;
  if(dropped.length){
    digest=digestOf(dropped,Math.min(DIGEST_MAX_BYTES,maxBytes-bytes-2));
    if(digest){
      bytes+=Buffer.byteLength(digest)+2;
      if(merged.length)merged[0].text=digest+'\n\n'+merged[0].text;
      else merged.push({role:'user',text:digest},{role:'assistant',text:'(Earlier answers are not repeated here.)'});
    }
  }
  return Object.freeze({objective:text,turns:Object.freeze(merged.map(t=>Object.freeze(t))),droppedTurns:dropped.length,compacted:Boolean(digest),inputBytes:bytes});
}

// Expected spend per successful answer: an attempt that fails is paid for and
// repeated. Reliability is the measured completion rate with a neutral prior.
function reliabilityOf(stats){return stats.samples?(stats.completed+1)/(stats.samples+2):0.5;}
function expectedCost(cost,reliability){return cost/Math.max(0.2,reliability);}

// Keep a coherent conversation on one route while it performs, so prompt caches
// stay warm and tone stays consistent. Switch only when the sticky route has
// become clearly more expensive than the best eligible alternative.
const AFFINITY_MS=15*60000,AFFINITY_TOLERANCE=1.5,AFFINITY_LIMIT=5000;
class Affinity {
  constructor(now=Date.now){this.now=now;this.map=new Map();}
  key(userId,sessionId){return typeof sessionId==='string'&&sessionId?hash(userId+':'+sessionId):null;}
  get(key){const entry=key&&this.map.get(key);if(!entry)return null;if(this.now()-entry.at>AFFINITY_MS){this.map.delete(key);return null;}return entry.routeId;}
  set(key,routeId){if(!key)return;this.map.delete(key);this.map.set(key,{routeId,at:this.now()});while(this.map.size>AFFINITY_LIMIT)this.map.delete(this.map.keys().next().value);}
  forget(key){if(key)this.map.delete(key);}
}
function applyAffinity(ranked,routeId){
  if(!routeId||!ranked.length)return {ranked,kept:false};
  const index=ranked.findIndex(x=>x.route.id===routeId);
  if(index<=0)return {ranked,kept:index===0};
  const best=Math.min(...ranked.map(x=>x.expected));
  if(ranked[index].expected>best*AFFINITY_TOLERANCE)return {ranked,kept:false};
  return {ranked:[ranked[index],...ranked.slice(0,index),...ranked.slice(index+1)],kept:true};
}

// Failures where a stronger model can help, rather than a retry of the same one.
const ESCALATE_ON=new Set(['empty','response']);
function escalationOrder(remaining,failedRoute){
  if(failedRoute.reasoningTier==='advanced')return remaining;
  return [...remaining.filter(x=>x.route.reasoningTier==='advanced'),...remaining.filter(x=>x.route.reasoningTier!=='advanced')];
}

// Readable model names for the interface. Unknown ids are shown as they are.
function modelLabel(route){
  const names={anthropic:'Claude',openai:'OpenAI',google:'Gemini'};
  const m=String(route.model);
  if(route.label&&typeof route.label==='string')return route.label.slice(0,60);
  const claude=m.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?$/);
  if(claude)return `Claude ${claude[1][0].toUpperCase()+claude[1].slice(1)} ${claude[2]}${claude[3]?'.'+claude[3]:''}`;
  if(route.provider==='google'&&/^gemini-/.test(m))return 'Gemini '+m.slice(7).replace(/-/g,' ').replace(/\bflash\b/,'Flash').replace(/\bpro\b/,'Pro');
  if(route.provider==='openai'&&/^gpt-/.test(m))return 'GPT-'+m.slice(4).replace(/-/g,' ');
  return (names[route.provider]?names[route.provider]+' ':'')+m;
}
function publicModel(route){
  return {id:route.id,provider:route.provider,model:route.model,label:modelLabel(route),tier:route.reasoningTier==='advanced'?'advanced':'efficient',
    capabilities:[...(route.capabilities??['text'])],privacy:route.trainsOnInputs===true?'provider-may-train':'standard'};
}

module.exports={MODES,LEGACY_MODES,normalizeMode,weightsFor,qualityFor,EFFORTS,effortFor,routeEffort,outputBudget,taskState,MAX_TURNS,
  reliabilityOf,expectedCost,Affinity,applyAffinity,AFFINITY_TOLERANCE,ESCALATE_ON,escalationOrder,modelLabel,publicModel};
