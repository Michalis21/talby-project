'use strict';
// Model-proposed plans: the model may only choose from Talby's registered actions,
// every step is validated before review, and a reviewed plan runs at most once.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {toolCatalog,parseProposal,AgentPlans,proposalSchema}=require('../src/core/agent-plan.cjs');
const {runPlan}=require('../src/core/plans.cjs');
const {executeAction}=require('../src/core/action-executor.cjs');

const ctx={scope:'local',conversationId:'c1'};

test('the catalog exposes registered action types with their input schemas and no unknown tools',()=>{
  const tools=toolCatalog();
  assert.ok(tools.some(t=>t.type==='timer'&&t.input.properties.seconds));
  assert.ok(tools.every(t=>typeof t.type==='string'&&t.input&&typeof t.description==='string'));
  assert.deepEqual(proposalSchema().properties.steps.items.properties.type.enum.sort(),tools.map(t=>t.type).sort());
  assert.equal(proposalSchema().properties.steps.maxItems,5);
});

test('a proposal is accepted only when every step is a valid registered action',()=>{
  assert.deepEqual(parseProposal('{"steps":[{"type":"app","target":"calculator"},{"type":"timer","seconds":600,"label":"tea"}]}'),[{type:'app',target:'calculator'},{type:'timer',seconds:600,label:'tea'}]);
  for(const raw of ['not json','{"steps":[]}','{"steps":[{"type":"shell","command":"del *"}]}','{"steps":[{"type":"timer","seconds":-5}]}',
    '{"steps":[{"type":"app","target":"calculator"},{"type":"shell"}]}',JSON.stringify({steps:Array(6).fill({type:'timer',seconds:5})}),'{"steps":[{"type":"timer","seconds":5,"approved":true}]}'])
    assert.equal(parseProposal(raw),null,raw);
});

test('a reviewed plan shows labelled steps, runs once in its own conversation, and cancel leaves nothing to run',()=>{
  let now=1000;const plans=new AgentPlans({now:()=>now});
  const plan=plans.create([{type:'app',target:'calculator'},{type:'timer',seconds:600,label:'tea'}],ctx);
  assert.equal(plan.state,'review');assert.equal(plan.steps.length,2);
  assert.ok(plan.steps.every(s=>typeof s.label==='string'&&s.label&&['low','high'].includes(s.risk)));
  assert.deepEqual(plans.view(ctx),plan);assert.equal(plans.view({...ctx,conversationId:'other'}),null);
  assert.throws(()=>plans.take(plan.id,{...ctx,conversationId:'other'}),/no longer/);
  assert.deepEqual(plans.take(plan.id,ctx),[{type:'app',target:'calculator'},{type:'timer',seconds:600,label:'tea'}]);
  assert.equal(plans.view(ctx).state,'running');
  assert.throws(()=>plans.take(plan.id,ctx),/no longer/,'a second Run cannot execute twice');
  const second=plans.create([{type:'timer',seconds:5}],ctx);plans.cancel(second.id);
  assert.equal(plans.view(ctx).state,'stopped');assert.throws(()=>plans.take(second.id,ctx),/no longer/);
  const stale=plans.create([{type:'timer',seconds:5}],ctx);now+=120001;assert.throws(()=>plans.take(stale.id,ctx),/no longer/);
});

test('approved steps still pass through the executor permission checks one by one',async()=>{
  const plans=new AgentPlans();const plan=plans.create([{type:'timer',seconds:5},{type:'app',target:'calculator'}],ctx);
  const steps=plans.take(plan.id,ctx),ran=[];
  const result=await runPlan(steps,step=>executeAction(step,{
    prepare:async a=>({action:a}),authorize:async a=>{if(a.type==='app')throw Object.assign(new Error('Denied in Extensions'),{code:'permission-denied'});return {action:a};},
    checkPermission:()=>{},dispatch:async a=>{ran.push(a.type);return {message:'Timer set',kind:'timer',timerId:'11111111-1111-4111-8111-111111111111',evidence:{state:'verified',method:'timer-read-back'}};}
  }),new AbortController().signal);
  assert.deepEqual(ran,['timer']);assert.equal(result.failedStep,2);
  plans.finish(plan.id,result);assert.equal(plans.view(ctx).state,'stopped');assert.equal(plans.view(ctx).current,2);
});

test('the on-device proposer sends the constrained schema and returns only the raw JSON for validation',async()=>{
  const http=require('node:http');const {LocalAI}=require('../src/core/local-ai.cjs');const {compactCatalog}=require('../src/core/agent-plan.cjs');
  let seen;const server=http.createServer((req,res)=>{let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{seen={auth:req.headers.authorization,body:JSON.parse(raw)};res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"steps":[{"type":"app","target":"calculator"}]}'}}]}));});});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const ai=new LocalAI({dir:'unused',manifest:{model:{name:'test',revision:'1'}}});
  ai.startFor=async()=>{};ai.port=server.address().port;ai.key='k';ai.armIdle=()=>{};
  try{
    const raw=await ai.propose('open the calculator',{catalog:compactCatalog(),schema:proposalSchema()});
    assert.deepEqual(parseProposal(raw),[{type:'app',target:'calculator'}]);
    assert.equal(seen.auth,'Bearer k');assert.equal(seen.body.temperature,0);
    assert.deepEqual(seen.body.response_format.json_schema.schema,proposalSchema());
    assert.equal(seen.body.messages[1].content,'open the calculator');
    assert.equal(ai.active,false);
  }finally{server.close();ai.dispose?.();}
});
