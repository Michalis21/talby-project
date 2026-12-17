'use strict';
const {maximumCost}=require('./policy.cjs');
const {CAPABILITIES}=require('./tasks.cjs');
const {weightsFor,reliabilityOf,expectedCost,applyAffinity}=require('./intelligence.cjs');
const DEFAULT_POLICY=Object.freeze({version:'hybrid-1',maxAttempts:3,deadlineMs:45000,maxConcurrent:8,weights:Object.freeze({cost:0.55,reliability:0.25,latency:0.2})});
function validatePolicy(p=DEFAULT_POLICY){
  if(!p||!/^[a-zA-Z0-9._-]{1,80}$/.test(p.version)||!Number.isInteger(p.maxAttempts)||p.maxAttempts<1||p.maxAttempts>3||!Number.isInteger(p.deadlineMs)||p.deadlineMs<100||p.deadlineMs>60000||!Number.isInteger(p.maxConcurrent)||p.maxConcurrent<1||p.maxConcurrent>100)throw new Error('Invalid routing policy.');
  if(!p.weights||Object.keys(p.weights).sort().join(',')!=='cost,latency,reliability'||Object.values(p.weights).some(v=>!Number.isFinite(v)||v<0)||Math.abs(Object.values(p.weights).reduce((a,b)=>a+b,0)-1)>1e-9)throw new Error('Routing weights must sum to one.');
  return Object.freeze({...p,weights:Object.freeze({...p.weights})});
}
// The current gateway adapters only execute non-streaming text. A model advertising a tool
// does not make that tool available to Talby. Intersect both sides before selecting it.
function adapterCapabilities(){return ['text'];}
// Hard constraints first: capability, privacy, plan, health, tier and context.
// Only eligible routes are ranked, by expected cost per successful answer,
// measured reliability and measured latency. A manual choice narrows the set to
// one route and never silently falls back to another model.
// Free tiers that may train on prompts, and providers whose data terms are not
// reviewed, never receive content that looks private.
const privateUnsafe=r=>r.trainsOnInputs===true||r.sensitiveAllowed===false;
function eligible(r,{task,plan,keys,store,quota}){
  return (!quota||quota.allows(r,Math.ceil(task.inputBytes/3)+task.maxOutput))&&(!r.groups||r.groups.includes(task.group))&&r.authorized===true&&r.plans.includes(plan)&&!!keys[r.keyEnv]&&store.available(r.id)&&
    task.privacy==='standard'&&!(task.sensitivity==='sensitive'&&privateUnsafe(r))&&
    task.required.every(c=>(r.capabilities||['text']).includes(c)&&adapterCapabilities(r.provider).includes(c))&&
    (task.quality!=='high'||r.reasoningTier==='advanced')&&task.inputBytes+2500+task.maxOutput<=(r.contextWindow??32768)&&task.maxOutput<=(r.maxOutput??4096);
}
function chooseRoutes({routes,task,plan,keys,store,policy,mode='auto',manualRoute=null,stickyRoute=null,quota=null}){
  const pool=manualRoute?routes.filter(r=>r.id===manualRoute):routes;
  const compatible=pool.filter(r=>eligible(r,{task,plan,keys,store,quota}));
  // Routes ruled out only by the sensitive-content rule, so the caller can say why.
  const privacyBlocked=task.sensitivity==='sensitive'&&pool.some(r=>privateUnsafe(r)&&eligible({...r,trainsOnInputs:false,sensitiveAllowed:true},{task,plan,keys,store,quota}));
  const weights=weightsFor(mode,policy);
  const ranked=compatible.map(r=>{const cost=maximumCost(r,task.inputBytes,task.maxOutput),stats=store.routeStats(r.id,task.category);const reliability=reliabilityOf(stats);return {route:r,cost,stats,reliability,expected:expectedCost(cost,reliability)};}).filter(x=>x.cost<=task.budgetMicro);
  const maxExpected=Math.max(1,...ranked.map(x=>x.expected));
  for(const x of ranked){
    // Operational response reliability is not semantic answer quality. Unknown priors are explicit.
    const latency=x.stats.latencyMs===null?0.5:Math.min(1,x.stats.latencyMs/policy.deadlineMs);
    x.score=weights.cost*(1-x.expected/maxExpected)+weights.reliability*x.reliability-weights.latency*latency;
  }
  ranked.sort((a,b)=>b.score-a.score||a.cost-b.cost||a.route.id.localeCompare(b.route.id));
  const sticky=applyAffinity(ranked,stickyRoute);
  const order=sticky.ranked;
  // Reserve the whole bounded fallback sequence, not just the first candidate.
  const selected=[];let total=0;for(const x of order){if(selected.length>=policy.maxAttempts)break;if(total+x.cost<=task.budgetMicro){selected.push(x);total+=x.cost;}}
  // Keep one stronger route in reserve for escalation when the first choice is efficient.
  if(!manualRoute&&selected.length&&!selected.some(x=>x.route.reasoningTier==='advanced')){
    const reserve=order.find(x=>x.route.reasoningTier==='advanced'&&!selected.includes(x));
    if(reserve){
      while(selected.length>=policy.maxAttempts||selected.length>1&&total+reserve.cost>task.budgetMicro){const dropped=selected.pop();total-=dropped.cost;}
      if(total+reserve.cost<=task.budgetMicro){selected.push(reserve);total+=reserve.cost;}
    }
  }
  return {selected,compatible:compatible.length,privacyBlocked,affinityKept:sticky.kept};
}
module.exports={DEFAULT_POLICY,validatePolicy,chooseRoutes,eligible,adapterCapabilities,CAPABILITIES};
