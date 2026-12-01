'use strict';
// Model-proposed plans. The model only chooses among Talby's registered action
// contracts. Every step is validated here, shown for review, and then executed by
// the ordinary plan path, so authorization, permission and target checks still
// apply to each step. Nothing in a proposal can grant access.
const {randomUUID}=require('node:crypto');
const {describeActions,actionContract,actionReview,validateAction}=require('./action-registry.cjs');

const MAX_STEPS=5;
const REVIEW_MS=120000;
// Page clicks and typing need a numbered target and their own approval card; they
// stay out of model planning.
// A typed web address is the person's own words; an AI or a page never chooses one.
const EXCLUDED=new Set(['browser-click','browser-type','desktop-act','address','power']);

function toolCatalog(){
  return describeActions().filter(c=>!EXCLUDED.has(c.type)).map(c=>({type:c.type,description:c.description,input:c.inputSchema}));
}
// One compact line per action keeps the catalog inside the small on-device context.
function compactCatalog(){
  const field=(name,schema)=>name+(schema.enum?'='+schema.enum.slice(0,24).join('|'):schema.const!==undefined?'':':'+(schema.type||'value'));
  return toolCatalog().map(t=>{const req=new Set(t.input.required||[]);const fields=Object.entries(t.input.properties||{}).filter(([k])=>k!=='type').map(([k,v])=>field(k,v)+(req.has(k)?'':'?'));return t.type+'('+fields.join(', ')+') '+t.description.split('. ')[0];}).join('\n');
}
function proposalSchema(){
  const types=toolCatalog().map(t=>t.type);
  return {type:'object',additionalProperties:false,required:['steps'],properties:{
    steps:{type:'array',minItems:0,maxItems:MAX_STEPS,items:{type:'object',required:['type'],properties:{type:{type:'string',enum:types}}}}
  }};
}
// Returns validated steps, or null when the proposal is not entirely valid.
function parseProposal(raw){
  let data;try{data=typeof raw==='string'?JSON.parse(raw):raw;}catch{return null;}
  if(!data||typeof data!=='object'||!Array.isArray(data.steps)||!data.steps.length||data.steps.length>MAX_STEPS)return null;
  try{
    const steps=data.steps.map(step=>validateAction(step));
    if(steps.some(step=>EXCLUDED.has(step.type)))return null;
    if(steps.slice(0,-1).some(step=>step.type==='mic-off'))return null;
    return steps;
  }catch{return null;}
}
function describeStep(step){
  const contract=actionContract(step.type),review=actionReview(step);
  const named=['app','website'].includes(step.type)||step.type.startsWith('desktop-');
  const detail=named&&review.target!=='Talby on this computer'?review.target:review.data&&review.data!==contract.verification?review.data:'';
  // High marks steps that create, change or export data, or carry high contract risk.
  return {label:(contract.title+(detail?' · '+detail:'')).slice(0,200),risk:contract.risk==='high'||['write','export'].includes(contract.effect)||contract.effect==='create'&&contract.risk!=='low'?'high':'low'};
}

class AgentPlans {
  #plans=new Map();
  constructor({now=Date.now}={}){this.now=now;}
  create(steps,{scope,conversationId,text='Run the reviewed plan'}){
    const validated=steps.map(step=>validateAction(step));
    if(!validated.length||validated.length>MAX_STEPS)throw new Error('A plan needs between one and five actions.');
    for(const [id,plan] of this.#plans)if(plan.scope===scope&&plan.conversationId===conversationId)this.#plans.delete(id);
    const plan={id:randomUUID(),scope,conversationId,text:String(text).slice(0,8000),actions:validated,steps:validated.map(describeStep),state:'review',current:0,expiresAt:this.now()+REVIEW_MS};
    this.#plans.set(plan.id,plan);return this.#public(plan);
  }
  #public(plan){return {id:plan.id,steps:plan.steps.map(s=>({...s})),state:plan.state,current:plan.current};}
  view({scope,conversationId}={}){
    const plan=[...this.#plans.values()].find(p=>p.scope===scope&&p.conversationId===conversationId);
    if(!plan)return null;
    if(plan.state==='review'&&plan.expiresAt<=this.now())plan.state='stopped';
    return this.#public(plan);
  }
  // One-shot: a plan leaves review exactly once, in its own conversation.
  take(id,{scope,conversationId}={}){
    const plan=this.#plans.get(id);
    if(!plan||plan.state!=='review'||plan.expiresAt<=this.now()||plan.scope!==scope||plan.conversationId!==conversationId)throw new Error('That plan is no longer waiting for review. Ask again to make a new one.');
    plan.state='running';plan.current=1;return plan.actions.map(step=>({...step}));
  }
  text(id,{scope,conversationId}={}){const plan=this.#plans.get(id);if(!plan||plan.scope!==scope||plan.conversationId!==conversationId)throw new Error('That plan is no longer waiting for review. Ask again to make a new one.');return plan.text;}
  progress(id,current){const plan=this.#plans.get(id);if(plan&&plan.state==='running')plan.current=current;}
  finish(id,result){
    const plan=this.#plans.get(id);if(!plan)return;
    plan.state=result?.failedStep||result?.cancelled||result?.paused?'stopped':'done';
    plan.current=result?.failedStep||plan.actions.length;
  }
  cancel(id){const plan=this.#plans.get(id);if(plan&&['review','running'].includes(plan.state))plan.state='stopped';}
  clear(){this.#plans.clear();}
}
module.exports={compactCatalog,toolCatalog,proposalSchema,parseProposal,describeStep,AgentPlans,MAX_STEPS};
