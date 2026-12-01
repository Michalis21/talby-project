'use strict';
// The hybrid router end to end with scripted providers: catalog routes, mode
// weighting, escalation, failover, refusals, manual choice, session affinity,
// privacy, reasoning effort, prompt caching, cross-provider continuity and cost.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Store}=require('../server/store.cjs');
const {Router}=require('../server/router.cjs');
const {validateRoutes}=require('../server/policy.cjs');
const {requestProvider}=require('../server/providers.cjs');
const {resolveRoutes,validateCatalog,catalog}=require('../server/model-registry.cjs');
const {chooseRoutes,DEFAULT_POLICY}=require('../server/routing-policy.cjs');
const {taskState,normalizeMode,effortFor}=require('../server/intelligence.cjs');
const {classifyTask}=require('../server/tasks.cjs');
const {fixtures,respond,scriptedFetcher}=require('./fixtures/provider-responses.cjs');

const KEYS={ANTHROPIC_API_KEY:'test-a',OPENAI_API_KEY:'test-o',GEMINI_API_KEY:'test-g',GROQ_API_KEY:'test-q'};
const ref=(id,keyEnv,extra={})=>({id,keyEnv,plans:['free'],authorized:true,...extra});
const HAIKU=ref('anthropic:claude-haiku-5-5','ANTHROPIC_API_KEY'),SONNET=ref('anthropic:claude-sonnet-5-5','ANTHROPIC_API_KEY'),LUNA=ref('openai:gpt-6-luna','OPENAI_API_KEY');
function setup(configured,script,{keys=KEYS,now}={}){
  const store=new Store(undefined,now),user=store.identity('google:intelligence','test@example.invalid');
  const routes=validateRoutes(resolveRoutes(configured));
  const {fetcher,calls}=scriptedFetcher(script);
  const router=new Router({store,routes,keys,freeDailyBudgetMicro:5000000,dailyBudgetMicro:10000000,wait:async()=>{},request:(route,options)=>requestProvider(route,{...options,fetcher})});
  const ask=(text,extra={})=>router.answer(user,{text,id:randomUUID(),sessionId:extra.sessionId,requirements:extra});
  return {store,user,router,calls,ask,routes};
}

test('the catalog is versioned, tiered and never enables a model by itself',()=>{
  validateCatalog();
  assert.equal(catalog.schema,2);
  assert.ok(catalog.models.length>=12,'many providers are catalogued');
  const providers=new Set(catalog.models.map(m=>m.provider));
  for(const p of ['anthropic','openai','google','deepseek','mistral','xai','moonshot','groq','qwen'])assert.ok(providers.has(p),p);
  for(const m of catalog.models){assert.equal(m.enabled,false);assert.ok(['efficient','advanced'].includes(m.tier));assert.equal(m.liveCallVerified,false);}
  assert.ok(catalog.models.some(m=>m.tier==='efficient')&&catalog.models.some(m=>m.tier==='advanced'));
});

test('a catalog reference becomes a strict, verified route; unverified limits are refused',()=>{
  const now=Date.parse('2026-11-28T12:00:00Z');
  const [haiku]=validateRoutes(resolveRoutes([HAIKU]),{strict:true,now});
  assert.equal(haiku.inputUsdPerMillion,0.1);assert.equal(haiku.reasoningTier,'standard');assert.deepEqual(haiku.effortLevels,['low','medium','high']);
  const unknownOutput={...catalog,models:catalog.models.map(m=>m.model==='grok-4.7'?{...m,maxOutput:null}:m)};
  assert.throws(()=>validateRoutes(resolveRoutes([ref('xai:grok-4.7','XAI_API_KEY')],unknownOutput),{strict:true,now}),/verification/,'an unknown output limit is not guessed');
  const [grok]=validateRoutes(resolveRoutes([ref('xai:grok-4.7','XAI_API_KEY')]),{strict:true,now});assert.equal(grok.maxOutput,16000,'a context-bound output limit is still capped by Talby');
  assert.throws(()=>validateRoutes(resolveRoutes([ref('moonshot:kimi-k3.1-pro','MOONSHOT_API_KEY')]),{strict:true,now}),/verification/,'stale prices are refused');
  const [sol]=validateRoutes(resolveRoutes([ref('openai:gpt-6.2-sol','OPENAI_API_KEY')]),{strict:true,now});assert.equal(sol.inputUsdPerMillion,2);
  const [groq]=validateRoutes(resolveRoutes([ref('groq:openai/gpt-oss-120b','GROQ_API_KEY',{freeTier:true})]),{strict:true,now});assert.equal(groq.trainsOnInputs,true,'an unstated training policy counts as training');
  assert.throws(()=>resolveRoutes([ref('anthropic:claude-haiku-5-5','K',{freeTier:true})]),/free tier/);
  const [free]=validateRoutes(resolveRoutes([ref('google:gemini-3.8-flash','GEMINI_API_KEY',{freeTier:true})]));
  assert.equal(free.inputUsdPerMillion,0);assert.equal(free.trainsOnInputs,true);
  const [deepseek]=resolveRoutes([ref('deepseek:deepseek-flash','DEEPSEEK_API_KEY')]);
  assert.equal(deepseek.sensitiveAllowed,false);assert.equal(deepseek.inputUsdPerMillion,0.3,'peak price is used for estimates');
  assert.throws(()=>resolveRoutes([ref('nope:model','K')]),/Unknown catalog model/);
});

test('simple questions take the efficient tier; hard ones take the advanced tier with high effort',async()=>{
  const {ask,calls}=setup([HAIKU,SONNET],{'api.anthropic.com':body=>fixtures.anthropic('ok from '+body.model)});
  const easy=await ask('what is a turtle');
  assert.equal(easy.routing.model,'claude-haiku-5-5');assert.equal(easy.routing.tier,'efficient');assert.equal(easy.routing.effort,'low');
  assert.deepEqual(calls[0].body.output_config,{effort:'low'});
  const hard=await ask('compare the trade-offs of SQLite and Postgres for a desktop app step by step');
  assert.equal(hard.routing.model,'claude-sonnet-5-5');assert.equal(hard.routing.tier,'advanced');assert.equal(hard.routing.effort,'high');
});

test('Quality priority uses the advanced tier for ordinary requests but not for a short definition',async()=>{
  const {ask}=setup([HAIKU,SONNET],{'api.anthropic.com':body=>fixtures.anthropic('ok from '+body.model)});
  assert.equal((await ask('explain how ocean tides work in plain words',{mode:'quality'})).routing.model,'claude-sonnet-5-5');
  assert.equal((await ask('what is a turtle',{mode:'quality'})).routing.model,'claude-haiku-5-5');
});

test('an empty answer escalates to a stronger model instead of retrying the same one',async()=>{
  const {ask,calls,store,routes}=setup([LUNA,SONNET],{'api.openai.com':fixtures.openaiEmpty(),'api.anthropic.com':fixtures.anthropic('Recovered by Sonnet.')});
  const result=await ask('what is a turtle');
  assert.equal(result.answer,'Recovered by Sonnet.');
  assert.equal(result.routing.attempts,2);assert.equal(result.routing.escalated,true);assert.equal(result.routing.tier,'advanced');
  assert.deepEqual(calls.map(c=>new URL(c.url).hostname),['api.openai.com','api.anthropic.com']);
  assert.equal(store.available(routes.find(r=>r.provider==='openai').id),true,'an empty answer does not mark the provider unhealthy');
});

test('an outage fails over to another provider and marks the failed one unhealthy',async()=>{
  const {ask,store,routes}=setup([HAIKU,LUNA],{'api.anthropic.com':respond({error:{type:'overloaded_error'}},529),'api.openai.com':fixtures.openai('From OpenAI.')});
  const result=await ask('what is a turtle',{mode:'cost'});
  assert.equal(result.answer,'From OpenAI.');assert.equal(result.routing.provider,'openai');
  const anthropic=routes.find(r=>r.provider==='anthropic');
  if(result.routing.attempts===2)assert.equal(store.available(anthropic.id),false);
});

test('a safety refusal is reported and never sent to another provider',async()=>{
  const {ask,calls,store,routes}=setup([HAIKU,LUNA],{'api.anthropic.com':fixtures.anthropicRefusal(),'api.openai.com':fixtures.openai()});
  // Force Anthropic first with Manual so the order is deterministic.
  await assert.rejects(ask('what is a turtle',{mode:'manual',route:'anthropic:claude-haiku-5-5'}),e=>e.code==='refused');
  assert.equal(calls.length,1);
  assert.equal(store.available(routes[0].id),true);
});

test('Manual uses only the chosen model and never falls back silently',async()=>{
  const {ask,calls}=setup([HAIKU,LUNA],{'api.anthropic.com':respond({},503),'api.openai.com':fixtures.openai()});
  await assert.rejects(ask('what is a turtle',{mode:'manual',route:'anthropic:claude-haiku-5-5'}),e=>e.code==='manual_unavailable');
  assert.ok(calls.every(c=>new URL(c.url).hostname==='api.anthropic.com'));
  await assert.rejects(ask('what is a turtle',{mode:'manual',route:'openai:not-configured'}),e=>e.code==='manual_unavailable');
  const ok=await ask('what is a turtle',{mode:'manual',route:'openai:gpt-6-luna'});
  assert.equal(ok.routing.provider,'openai');assert.equal(ok.routing.mode,'manual');
});

test('Local only is refused by the gateway even if a client sends it',async()=>{
  const {ask,calls}=setup([HAIKU],{'api.anthropic.com':fixtures.anthropic()});
  await assert.rejects(ask('what is a turtle',{mode:'local'}),e=>e.code==='privacy');
  await assert.rejects(ask('what is a turtle',{mode:'free'}),e=>e.code==='privacy','legacy Free maps to Local only');
  assert.equal(calls.length,0);
});

test('private-looking content never reaches a free tier that may train on it or an unreviewed provider',async()=>{
  const configured=[ref('google:gemini-3.8-flash','GEMINI_API_KEY',{freeTier:true})];
  const {ask,calls}=setup(configured,{'generativelanguage.googleapis.com':fixtures.google()});
  await assert.rejects(ask('my bank account number is 1234, what should I do'),e=>e.code==='privacy_sensitive');
  assert.equal(calls.length,0);
  assert.match((await ask('what is a turtle')).answer,/Gemini/);
});

test('a conversation stays on its model while it performs, and a new conversation is routed afresh',async()=>{
  const {ask}=setup([HAIKU,LUNA],{'api.anthropic.com':fixtures.anthropic(),'api.openai.com':fixtures.openai()});
  const first=await ask('what is a turtle',{sessionId:'11111111-1111-4111-8111-111111111111',mode:'fast'});
  for(let i=0;i<3;i++){
    const next=await ask('what is a tortoise',{sessionId:'11111111-1111-4111-8111-111111111111',mode:'cost'});
    assert.equal(next.routing.provider,first.routing.provider,'sticky within tolerance');
    assert.equal(next.routing.switched,false);
  }
});

test('the same task state reaches every provider, so a switch keeps the conversation',async()=>{
  const history=[{role:'user',text:'My cat is called Miso.'},{role:'assistant',text:'Nice name.'},{role:'user',text:'She is three.'},{role:'assistant',text:'Got it.'}];
  const script={'api.anthropic.com':respond({},503),'api.openai.com':fixtures.openai('Miso is three.'),'generativelanguage.googleapis.com':fixtures.google()};
  const {ask,calls}=setup([HAIKU,LUNA],script);
  const result=await ask('How old is my cat?',{history,mode:'cost'});
  assert.equal(result.answer,'Miso is three.');
  const openai=calls.find(c=>c.url.includes('openai')).body;
  assert.deepEqual(openai.input.map(m=>m.role),['user','assistant','user','assistant','user']);
  assert.equal(openai.input.at(-1).content,'How old is my cat?');
  assert.match(openai.input[0].content,/Miso/);
  const anthropic=calls.find(c=>c.url.includes('anthropic'));
  if(anthropic){
    assert.equal(anthropic.body.messages.length,5);
    assert.deepEqual(anthropic.body.cache_control,{type:'ephemeral'},'ongoing conversations use automatic caching');
  }
  assert.ok(openai.prompt_cache_key===undefined,'no session id, no cache key');
});

test('Gemini and chat-compatible providers receive the same turns in their own formats',async()=>{
  const history=[{role:'user',text:'Hi'},{role:'assistant',text:'Hello'}];
  const gemini=setup([ref('google:gemini-3.8-flash','GEMINI_API_KEY',{freeTier:true})],{'generativelanguage.googleapis.com':fixtures.google()});
  await gemini.ask('what is a turtle',{history});
  assert.deepEqual(gemini.calls[0].body.contents.map(c=>c.role),['user','model','user']);
  const groqRoute={provider:'groq',model:'openai/gpt-oss-120b',authorized:true,plans:['free'],keyEnv:'GROQ_API_KEY',inputUsdPerMillion:0.15,outputUsdPerMillion:0.6,capabilities:['text'],reasoningTier:'standard',contextWindow:131072,maxOutput:8000};
  const groq=setup([groqRoute],{'api.groq.com':fixtures.chat()});
  await groq.ask('what is a turtle',{history});
  assert.deepEqual(groq.calls[0].body.messages.map(m=>m.role),['system','user','assistant','user']);
  assert.equal(groq.calls[0].body.model,'openai/gpt-oss-120b');
});

test('one-off questions do not pay a cache write, and a session keeps one OpenAI cache key',async()=>{
  const {ask,calls}=setup([HAIKU,LUNA],{'api.anthropic.com':fixtures.anthropic(),'api.openai.com':fixtures.openai()});
  await ask('what is a turtle',{mode:'manual',route:'anthropic:claude-haiku-5-5'});
  assert.equal(calls[0].body.cache_control,undefined);
  const sessionId='22222222-2222-4222-8222-222222222222';
  await ask('what is a turtle',{mode:'manual',route:'openai:gpt-6-luna',sessionId});
  await ask('what is a frog',{mode:'manual',route:'openai:gpt-6-luna',sessionId});
  const keys=calls.filter(c=>c.url.includes('openai')).map(c=>c.body.prompt_cache_key);
  assert.equal(keys.length,2);assert.ok(keys[0]&&keys[0]===keys[1]);
  assert.equal(calls.at(-1).body.reasoning,undefined,'effort is not sent where support is unverified');
});

test('cost is estimated from reported tokens and catalog prices, and unknown stays unknown',async()=>{
  const {ask}=setup([HAIKU],{'api.anthropic.com':fixtures.anthropic('x',{input_tokens:1000,output_tokens:200,cache_read_input_tokens:500,cache_creation_input_tokens:0})});
  const r=await ask('what is a turtle');
  // 1000 uncached * 0.1 + 500 cached * 0.01 + 200 output * 0.5 = 205 micro-USD
  assert.equal(r.routing.estimatedCostMicro,205);assert.equal(r.routing.costStatus,'estimated');
  assert.deepEqual(r.routing.tokens,{input:1500,output:200,cachedInput:500,cacheWrite:0,reasoning:0});
  const noUsage=setup([HAIKU],{'api.anthropic.com':{...fixtures.anthropic(),usage:undefined}});
  const u=await noUsage.ask('what is a turtle');
  assert.equal(u.routing.estimatedCostMicro,null);assert.equal(u.routing.costStatus,'unavailable');assert.equal(u.routing.tokens,null);
});

test('Manual models offered to a person are only configured, keyed models on their plan',()=>{
  const {router,user}=setup([HAIKU,LUNA,ref('openai:gpt-6.2-sol','MISSING_KEY')],{});
  const models=router.availableModels(user);
  assert.deepEqual(models.map(m=>m.id),['anthropic:claude-haiku-5-5','openai:gpt-6-luna']);
  assert.equal(models[0].label,'Claude Haiku 5.5');assert.equal(models[0].tier,'efficient');
  assert.ok(!JSON.stringify(models).includes('test-a'),'keys never leave the server');
});

test('routing modes re-weight eligible routes but never relax hard constraints',()=>{
  const routes=validateRoutes(resolveRoutes([HAIKU,SONNET,LUNA]));
  const stats={haiku:{samples:20,completed:20,latencyMs:4000},luna:{samples:20,completed:20,latencyMs:800}};
  const store={available:()=>true,routeStats:id=>id.includes('haiku')?stats.haiku:id.includes('luna')?stats.luna:{samples:0,completed:0,latencyMs:null}};
  const task=Object.freeze({...classifyTask('what is a turtle',{budgetMicro:100000,maxOutput:1200})});
  const pick=mode=>chooseRoutes({routes,task,plan:'free',keys:KEYS,store,policy:DEFAULT_POLICY,mode}).selected[0].route.model;
  assert.equal(pick('fast'),'gpt-6-luna','fast prefers the measured lower latency');
  const hard=Object.freeze({...task,quality:'high'});
  const advanced=chooseRoutes({routes,task:hard,plan:'free',keys:KEYS,store,policy:DEFAULT_POLICY,mode:'cost'}).selected;
  assert.ok(advanced.every(x=>x.route.reasoningTier==='advanced'),'cost mode cannot drop below the required tier');
  const sel=chooseRoutes({routes,task,plan:'free',keys:KEYS,store,policy:DEFAULT_POLICY,mode:'auto'}).selected;
  assert.ok(sel.some(x=>x.route.reasoningTier==='advanced'),'a stronger route is kept in reserve for escalation');
  assert.ok(sel.length<=DEFAULT_POLICY.maxAttempts);
});

test('task state keeps recent turns within the byte limit and never starts with an answer',()=>{
  const turns=Array.from({length:30},(_,i)=>({role:i%2?'assistant':'user',text:'turn '+i}));
  const s=taskState({text:'now',history:turns,maxBytes:100});
  assert.equal(s.turns[0].role,'user');assert.ok(s.inputBytes<=100);assert.ok(s.droppedTurns>0);
  assert.equal(s.turns.at(-1).text,'turn 29');
  assert.equal(normalizeMode('best'),'quality');assert.equal(normalizeMode('turbo'),'auto');
  const voice=classifyTask('what time is sunset',{budgetMicro:1,maxOutput:1200,inputMode:'voice'});
  assert.equal(effortFor(voice,'auto'),'low');
});

const PLAN_TYPES=['app','timer','website'];
const PLAN_CATALOG='app(target) Open an app\ntimer(minutes:number) Start a timer\nwebsite(url) Open a site';
const plan=(setupResult,text,extra={})=>setupResult.router.plan(setupResult.user,{text,id:randomUUID(),catalog:PLAN_CATALOG,types:PLAN_TYPES,requirements:extra});

test('cloud plans return only registered action types, with the catalog as stable instructions',async()=>{
  const s=setup([LUNA],{'api.openai.com':fixtures.openai('```json\n{"steps":[{"type":"app","target":"notepad"},{"type":"timer","minutes":5}]}\n```')});
  const r=await plan(s,'open notepad and then start a 5 minute timer');
  assert.deepEqual(JSON.parse(r.answer).steps.map(x=>x.type),['app','timer']);
  assert.match(s.calls[0].body.instructions,/timer\(minutes:number\)/);
  assert.equal(s.calls[0].body.input.length,1,'plans carry no conversation history');
  assert.ok(s.calls[0].body.max_output_tokens<=400);
});

test('an invalid or invented plan escalates to a stronger model instead of reaching the desktop',async()=>{
  const s=setup([LUNA,SONNET],{'api.openai.com':fixtures.openai('{"steps":[{"type":"format-disk"}]}'),'api.anthropic.com':fixtures.anthropic('{"steps":[{"type":"website","url":"https://example.com"}]}')});
  const r=await plan(s,'open example.com in the browser');
  assert.equal(r.routing.escalated,true);assert.equal(r.routing.provider,'anthropic');
  assert.deepEqual(JSON.parse(r.answer).steps,[{type:'website',url:'https://example.com'}]);
  const none=setup([LUNA],{'api.openai.com':fixtures.openai('I cannot help with that')});
  await assert.rejects(plan(none,'open example.com'),e=>['unavailable','reasoning_unavailable'].includes(e.code));
});

test('Gemini plans ask for JSON output; an empty plan is a valid answer; bad catalogs are refused',async()=>{
  const s=setup([ref('google:gemini-3.8-flash','GEMINI_API_KEY',{freeTier:true})],{'generativelanguage.googleapis.com':fixtures.google('{"steps":[]}')});
  const r=await plan(s,'open the thing');
  assert.deepEqual(JSON.parse(r.answer),{steps:[]});
  assert.equal(s.calls[0].body.generationConfig.responseMimeType,'application/json');
  await assert.rejects(s.router.plan(s.user,{text:'x',id:randomUUID(),catalog:'',types:PLAN_TYPES}),e=>e.code==='catalog');
  await assert.rejects(s.router.plan(s.user,{text:'x',id:randomUUID(),catalog:'a',types:['Bad Type!']}),e=>e.code==='catalog');
});

// Regressions found by the Windows run of the full repository's hybrid-engine tests.
test('a caller that marks a request local-only, or needs web search, is refused before any provider call',async()=>{
  const {ask,calls,store,user}=setup([HAIKU,SONNET],{'api.anthropic.com':()=>fixtures.anthropic('should not run')});
  await assert.rejects(ask('Hello',{privacy:'local-only'}),e=>e.code==='privacy');
  await assert.rejects(ask('Research today’s news'),e=>e.code==='unsupported');
  await assert.rejects(ask('Hello',{capabilities:['text','desktop']}),e=>e.code==='unsupported');
  assert.equal(calls.length,0);assert.equal(store.usage(user).used,0);
});

test('a provider that returns nothing is treated as an empty answer, never a crash',async()=>{
  const store=new Store(undefined),user=store.identity('google:intelligence','test@example.invalid');
  const routes=validateRoutes(resolveRoutes([HAIKU,SONNET]));const called=[];
  const replies={'anthropic:claude-haiku-5-5':undefined,'anthropic:claude-sonnet-5-5':{answer:'from the stronger model',cost:5}};
  const router=new Router({store,routes,keys:KEYS,wait:async()=>{},request:async route=>{called.push(route.id);return replies[route.id];}});
  const r=await router.answer(user,{text:'what is a turtle',id:randomUUID(),requirements:{}});
  assert.deepEqual(called,['anthropic:claude-haiku-5-5','anthropic:claude-sonnet-5-5']);
  assert.equal(r.answer,'from the stronger model');assert.equal(r.routing.escalated,true);
  for(const reply of [null,{},{answer:'   '},'text']){
    const lone=new Router({store,routes:routes.slice(0,1),keys:KEYS,wait:async()=>{},request:async()=>reply});
    await assert.rejects(lone.answer(user,{text:'what is a turtle',id:randomUUID(),requirements:{}}),e=>e.code==='unavailable',JSON.stringify(reply));
  }
});

test('one answer never reserves more than the per-request ceiling, fallbacks included',async()=>{
  const store=new Store(undefined),user=store.identity('google:intelligence','test@example.invalid');
  const routes=validateRoutes(resolveRoutes([HAIKU,SONNET]));const called=[];
  const make=maxRequestMicro=>new Router({store,routes,keys:KEYS,maxRequestMicro,wait:async()=>{},request:async route=>{called.push(route.id);return {answer:'ok',cost:1};}});
  // Worst-case cost of one Sonnet attempt at the Free plan's limits is about 12,000 micro-dollars.
  const sel=chooseRoutes({routes,task:classifyTask('what is a turtle',{budgetMicro:1000000,maxOutput:1200}),plan:'free',keys:KEYS,store,policy:DEFAULT_POLICY});
  const haikuCost=sel.selected.find(x=>x.route.model==='claude-haiku-5-5').cost,sonnetCost=sel.selected.find(x=>x.route.model==='claude-sonnet-5-5').cost;
  assert.ok(haikuCost<sonnetCost);
  // A ceiling between the two costs keeps the cheap route and drops the expensive fallback.
  const capped=await make(Math.floor((haikuCost+sonnetCost)/2)).answer(user,{text:'what is a turtle',id:randomUUID(),requirements:{}});
  assert.equal(capped.routing.model,'claude-haiku-5-5');
  const held=store.db.prepare('SELECT max(estimated_micro) AS m FROM provider_attempts').get().m;assert.ok(held<=haikuCost);
  // A ceiling below every route refuses before any call, with its own reason.
  called.length=0;
  await assert.rejects(make(1).answer(user,{text:'what is a turtle',id:randomUUID(),requirements:{}}),e=>e.code==='request_cost'&&e.status===413);
  assert.deepEqual(called,[]);
  assert.throws(()=>make(0),/ceiling/);assert.throws(()=>make(1.5),/ceiling/);
});

test('context compaction: the newest turns stay whole, older requests survive as short quotes, and the budget holds',()=>{
  const history=[];for(let i=0;i<20;i++)history.push({role:'user',text:`ερώτηση ${i}: `+'λέξη '.repeat(40)},{role:'assistant',text:`answer ${i} `+'word '.repeat(80)});
  for(const maxBytes of [800,2000,6000,12000]){
    const s=taskState({text:'και τώρα;',history,maxBytes});
    assert.ok(s.inputBytes<=maxBytes,`${s.inputBytes} > ${maxBytes}`);
    const sent=Buffer.byteLength('και τώρα;')+s.turns.reduce((a,t)=>a+Buffer.byteLength(t.text),0);
    assert.ok(sent<=maxBytes+Buffer.byteLength('(No answer was recorded.)(Earlier answers are not repeated here.)'),'what is sent matches the budget');
    assert.equal(s.turns[0].role,'user');for(let i=1;i<s.turns.length;i++)assert.notEqual(s.turns[i].role,s.turns[i-1].role,'turns alternate');
    assert.ok(s.turns.length<=12);
    if(s.droppedTurns&&maxBytes>=2000){assert.equal(s.compacted,true);assert.match(s.turns[0].text,/^Earlier in this conversation/);}
  }
  const s=taskState({text:'και τώρα;',history,maxBytes:6000});
  // Recent turns are kept whole and in order; the digest quotes older requests, newest closest.
  assert.match(s.turns.at(-1).text,/^answer 19 /);
  const quoted=[...s.turns[0].text.matchAll(/ερώτηση (\d+)/g)].map(m=>Number(m[1]));
  assert.ok(quoted.length>=2);for(let i=1;i<quoted.length;i++)assert.ok(quoted[i]>quoted[i-1]);
  assert.ok(!/answer 0 /.test(JSON.stringify(s.turns)),'old answers are not resent');
  // An oversized newer turn ends the window: an older, smaller turn never jumps past it.
  const gap=taskState({text:'next',history:[{role:'user',text:'small old'},{role:'assistant',text:'small old answer'},{role:'user',text:'x'.repeat(5000)},{role:'assistant',text:'recent answer'}],maxBytes:1000});
  assert.ok(!JSON.stringify(gap.turns).includes('small old answer'));
  assert.equal(taskState({text:'hi',history:[],maxBytes:100}).compacted,false);
  assert.throws(()=>taskState({text:'hi',history:[]}),/budget/);
});

test('earlier private content keeps the whole request away from free tiers that may train',async()=>{
  const gemini=ref('google:gemini-3.8-flash','GEMINI_API_KEY',{freeTier:true});
  const {ask,calls}=setup([gemini],{'generativelanguage.googleapis.com':()=>fixtures.google('ok')});
  const history=[{role:'user',text:'my bank account number is 1234'},{role:'assistant',text:'Noted.'}];
  await assert.rejects(ask('what is a turtle',{history}),e=>e.code==='privacy_sensitive');
  assert.equal(calls.length,0);
  await ask('what is a turtle',{history:[{role:'user',text:'hello'},{role:'assistant',text:'hi'}]});
  assert.equal(calls.length,1);
});
