'use strict';
const {makeTempDir,removeTempDir,copyTree}=require('../scripts/safe-temp.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Store}=require('../server/store.cjs'),{Router}=require('../server/router.cjs');
const {classifyTask}=require('../server/tasks.cjs'),{DEFAULT_POLICY,validatePolicy,chooseRoutes}=require('../server/routing-policy.cjs');
const {measuredCost,normalizedUsage}=require('../server/costs.cjs'),{maximumCost,validateRoutes}=require('../server/policy.cjs');
const {requestProvider,ProviderError,CHAT_ENDPOINTS}=require('../server/providers.cjs'),{createServer}=require('../server/http.cjs');
const route={provider:'openai',model:'fixture-text',id:'openai:fixture-text',keyEnv:'FIXTURE_KEY',authorized:true,plans:['free','premium'],inputUsdPerMillion:1,outputUsdPerMillion:2,cachedInputUsdPerMillion:.1,capabilities:['text'],contextWindow:32768,maxOutput:4096};
function fixture(t){const store=new Store(':memory:');t.after(()=>store.close());return {store,user:store.identity('fixture','fixture@example.invalid')};}
const options=()=>({id:randomUUID(),text:'Hello',signal:new AbortController().signal});
test('task classification is validated and privileged capabilities require explicit tool contracts',()=>{
  const limits={budgetMicro:10000,maxOutput:1200};
  for(const [text,category] of [['Hello','conversation'],['Debug this Python function','coding'],['Summarize this note','summarization'],['Analyze this PDF file','file-analysis'],['Calculate CSV statistics','data'],['Prove this theorem','reasoning'],['Plan my workflow','planning'],['Research today’s news','research']])assert.equal(classifyTask(text,limits).category,category);
  assert.deepEqual(classifyTask('Open a browser',limits).required,['text']);
  assert.equal(classifyTask('Inspect this',{...limits,capabilities:['desktop']}).risk,'action');
  assert.throws(()=>classifyTask('Hi',{...limits,capabilities:['shell']}));
  assert.throws(()=>classifyTask('Hi',{...limits,budgetMicro:Infinity}));
});
test('cached input and separate cache writes are charged once, reasoning is not double counted',()=>{
  const prices={...route,inputUsdPerMillion:2,outputUsdPerMillion:10,cachedInputUsdPerMillion:.2,cacheWriteUsdPerMillion:2.5,cacheWrite1hUsdPerMillion:4};
  assert.equal(measuredCost(prices,{input:1000,output:50,cachedInput:600,reasoning:20,cacheWritesKnown:true}),1420);
  const usage=normalizedUsage('anthropic',{usage:{input_tokens:100,output_tokens:20,cache_read_input_tokens:200,cache_creation_input_tokens:300,cache_creation:{ephemeral_5m_input_tokens:200,ephemeral_1h_input_tokens:100}}});
  assert.equal(usage.input,600);assert.equal(measuredCost(prices,usage),1340);
  assert.equal(measuredCost(prices,{input:10,output:5,toolCostMicro:400,cacheWritesKnown:true}),470);
  assert.equal(maximumCost(prices,1000,50),14500);
});
test('unknown usage, cache rates and unpriced tools remain unknown rather than fabricated zero cost',()=>{
  assert.equal(measuredCost(route,null),null);assert.equal(measuredCost({...route,cachedInputUsdPerMillion:undefined},{input:100,output:1,cachedInput:20}),null);
  assert.equal(measuredCost(route,{input:5,output:2,cachedInput:10}),null);
  assert.equal(measuredCost(route,{input:10,output:2,unpricedCharges:true}),null);
  assert.equal(measuredCost({...route,requiresCacheWriteUsage:true},{input:10,output:2}),null);
  assert.equal(normalizedUsage('google',{usageMetadata:{promptTokenCount:100,candidatesTokenCount:10,thoughtsTokenCount:30}}).output,40);
});
test('routing ranks compatible costs and enforces capability, privacy, context, key and budget constraints',t=>{
  const {store}=fixture(t),task=classifyTask('Hello',{budgetMicro:100000,maxOutput:1200});
  const expensive={...route,id:'openai:expensive',inputUsdPerMillion:5,outputUsdPerMillion:10};
  const choose=(taskOverride={},routes=[expensive,route])=>chooseRoutes({routes,task:{...task,...taskOverride},plan:'free',keys:{FIXTURE_KEY:'fixture'},store,policy:DEFAULT_POLICY});
  assert.equal(choose().selected[0].route.id,route.id);
  assert.equal(classifyTask('What is Python?',{budgetMicro:100000,maxOutput:1200}).quality,'standard');
  assert.equal(choose({quality:'high'}).selected.length,0);
  assert.deepEqual(choose({quality:'high'},[{...expensive,reasoningTier:'advanced'},route]).selected.map(x=>x.route.id),[expensive.id]);
  assert.equal(choose({required:['text','vision']},[{...route,capabilities:['text','vision']}]).selected.length,0);
  assert.equal(choose({privacy:'eu-only'},[{...route,processingRegion:'eu'}]).selected.length,0);
  assert.equal(choose({privacy:'local-only'}).selected.length,0);
  assert.equal(choose({budgetMicro:1}).selected.length,0);
  assert.equal(choose({},[{...route,contextWindow:1000}]).selected.length,0);
  assert.equal(choose({},[{...route,keyEnv:'ABSENT_KEY'}]).selected.length,0);
  store.unhealthy(route.id,5000);assert.equal(choose({},[route]).selected.length,0);
});
test('plan monetary reservations are atomic and measured overruns are never clipped',t=>{
  const {store,user}=fixture(t),id=randomUUID();store.reserve(user,id,'fixture',90000,1000000);
  assert.throws(()=>store.reserve(user,randomUUID(),'fixture',10001,1000000),e=>e.code==='budget');
  store.settle(user.id,id,'done',120000);assert.equal(store.usage(user).costMicro,120000);
  assert.throws(()=>store.reserve(user,randomUUID(),'fixture',1,1000000),e=>e.code==='budget');
});
test('durable failed-attempt holds reconcile idempotently without altering successful attempt usage',async t=>{
  const {store,user}=fixture(t),routes=[route,{...route,id:'openai:backup',model:'backup'}];let calls=0;
  const router=new Router({store,routes,keys:{FIXTURE_KEY:'fixture'},wait:async()=>{},request:async()=>{if(++calls===1)throw new ProviderError('rate',true);return {answer:'Hi',cost:15,usage:{input:5,output:5}};}});
  const req=options();await router.ask(user,req);
  const rows=store.db.prepare('SELECT * FROM provider_attempts ORDER BY attempt').all();
  assert.equal(rows.length,2);assert.equal(rows[0].actual_micro,null);assert.ok(rows[0].held_micro>0);assert.equal(rows[1].actual_micro,15);assert.equal(store.usage(user).used,1);
  const update={id:'invoice:fixture:1',userId:user.id,requestId:req.id,attempt:1,actualMicro:0};
  assert.equal(store.reconcileCost(update),true);assert.equal(store.usage(user).costMicro,15);assert.equal(store.reconcileCost(update),false);
  assert.throws(()=>store.reconcileCost({...update,actualMicro:4}),e=>e.code==='reconciliation');
  assert.equal(store.financials().byModel.reduce((sum,r)=>sum+(r.measured_micro??0),0),15);
});
test('routing rejects unavailable executors before provider calls or quota consumption',async t=>{
  const {store,user}=fixture(t);let calls=0;const router=new Router({store,routes:[{...route,capabilities:['text','webSearch']}],keys:{FIXTURE_KEY:'fixture'},request:async()=>{calls++;}});
  await assert.rejects(router.ask(user,{...options(),text:'Research today’s news'}),e=>e.code==='unsupported');
  await assert.rejects(router.ask(user,{...options(),requirements:{privacy:'local-only'}}),e=>e.code==='privacy');
  assert.equal(calls,0);assert.equal(store.usage(user).used,0);
});
test('a provider that returns nothing is an empty answer: it is retried on a stronger model, never a crash',async t=>{
  const {store,user}=fixture(t);const called=[];
  const advanced={...route,id:'openai:advanced-fixture',model:'advanced-fixture',reasoningTier:'advanced',inputUsdPerMillion:10,outputUsdPerMillion:20};
  const replies={[route.id]:undefined,[advanced.id]:{answer:'fixture answer',cost:5}};
  const router=new Router({store,routes:[route,advanced],keys:{FIXTURE_KEY:'fixture'},wait:async()=>{},request:async candidate=>{called.push(candidate.id);return replies[candidate.id];}});
  const response=await router.ask(user,options());
  assert.deepEqual(called,[route.id,advanced.id]);assert.equal(response.answer,'fixture answer');assert.equal(response.routing.escalated,true);
  const lonely=new Router({store,routes:[route],keys:{FIXTURE_KEY:'fixture'},wait:async()=>{},request:async()=>({answer:'   '})});
  await assert.rejects(lonely.ask(user,options()),e=>e.code==='unavailable');
});
test('gateway refuses desktop actions before reserve and cannot satisfy a high request with a text-only standard tier',async t=>{
  const {store,user}=fixture(t),called=[];
  const advanced={...route,id:'openai:advanced-fixture',model:'advanced-fixture',reasoningTier:'advanced'};
  const router=new Router({store,routes:[route,advanced],keys:{FIXTURE_KEY:'fixture'},request:async candidate=>{
    called.push(candidate.id);return {answer:'fixture answer',cost:5};
  }});
  await assert.rejects(router.ask(user,{...options(),text:'Open Spotify.'}),{code:'action_requires_desktop'});
  await assert.rejects(router.ask(user,{...options(),text:'Set a timer for 40 minutes and then send an email.'}),{code:'action_requires_desktop'});
  assert.deepEqual(called,[]);
  assert.equal(store.usage(user).used,0);
  const response=await router.ask(user,{...options(),requirements:{minimumQuality:'high'}});
  assert.deepEqual(called,[advanced.id]);
  const {provider,model,quality,attempts,tier,escalated}=response.routing;
  assert.deepEqual({provider,model,quality,attempts,tier,escalated},{provider:'openai',model:advanced.model,quality:'high',attempts:1,tier:'advanced',escalated:false});
  assert.equal(response.routing.estimatedCostMicro,5);assert.equal(response.routing.costStatus,'estimated');
});
test('cancellation releases an unattempted reservation and does not call the provider',async t=>{
  const {store,user}=fixture(t);let calls=0;const router=new Router({store,routes:[route],keys:{FIXTURE_KEY:'fixture'},request:async()=>calls++});const ac=new AbortController();ac.abort();
  await assert.rejects(router.ask(user,{...options(),signal:ac.signal}));assert.equal(calls,0);assert.equal(store.usage(user).costMicro,0);
});
test('global concurrency cap rejects overload and cancelled in-flight usage remains a held estimate',async t=>{
  const {store,user}=fixture(t),other=store.identity('other','other@example.invalid');let began;const started=new Promise(r=>began=r);
  const router=new Router({store,routes:[route],keys:{FIXTURE_KEY:'fixture'},policy:{...DEFAULT_POLICY,version:'concurrency-fixture',maxConcurrent:1},request:async(r,{signal})=>{began();await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new ProviderError('cancelled')),{once:true}));}});
  const ac=new AbortController(),work=router.ask(user,{...options(),signal:ac.signal});const rejected=assert.rejects(work);await started;
  await assert.rejects(router.ask(other,options()),e=>e.code==='capacity');ac.abort();await rejected;
  const row=store.db.prepare('SELECT state,held_micro,actual_micro FROM provider_attempts').get();assert.equal(row.state,'cancelled');assert.equal(row.actual_micro,null);assert.ok(row.held_micro>0);
});
test('routing policies are validated, immutable by version and rollbackable by selecting an earlier version',t=>{
  const {store}=fixture(t);store.registerPolicy(validatePolicy());
  assert.throws(()=>store.registerPolicy(validatePolicy({...DEFAULT_POLICY,deadlineMs:5000})),/immutable/);
  store.registerPolicy(validatePolicy({...DEFAULT_POLICY,version:'hybrid-2',deadlineMs:5000}));store.registerPolicy(validatePolicy());
  assert.equal(store.db.prepare('SELECT version FROM routing_audit ORDER BY id DESC LIMIT 1').get().version,'hybrid-1');
  assert.throws(()=>validatePolicy({...DEFAULT_POLICY,weights:{cost:1,reliability:1,latency:1}}));
});
test('fixed-endpoint compatible adapters normalize fixture responses without granting computer access',async()=>{
  for(const provider of [...Object.keys(CHAT_ENDPOINTS),'qwen']){
    let sent;const result=await requestProvider({...route,provider,workspace:'fixture-workspace'},{text:'Hello',maxOutput:1200,key:'fixture-secret',fetcher:async(url,config)=>{sent={url,body:JSON.parse(config.body)};return {ok:true,text:async()=>JSON.stringify({choices:[{message:{content:'Hi'}}],usage:{prompt_tokens:100,completion_tokens:10,prompt_tokens_details:{cached_tokens:20}}})};}});
    assert.equal(result.cost,102);assert.equal(result.usage.cachedInput,20);assert.equal(sent.body.stream,false);
    assert.equal(sent.url,provider==='qwen'?'https://fixture-workspace.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/chat/completions':CHAT_ENDPOINTS[provider]);
  }
  await assert.rejects(requestProvider({...route,provider:'unsupported'},{text:'Hello',key:'fixture'}),e=>e.kind==='unsupported');
  await assert.rejects(requestProvider(route,{text:'Hello',key:'fixture',features:['desktop']}),e=>e.kind==='unsupported');
});
test('a billed empty response preserves measured usage on its typed failure',async()=>{
  await assert.rejects(requestProvider(route,{text:'Hello',key:'fixture',fetcher:async()=>({ok:true,text:async()=>JSON.stringify({status:'completed',output:[],usage:{input_tokens:100,output_tokens:10}})})}),e=>e.kind==='empty'&&e.cost===120&&e.usage.input===100);
});
test('strict activation requires fresh official evidence and never accepts arbitrary endpoint URLs',()=>{
  const now=Date.now(),verified={...route,verifiedAt:new Date(now-1000).toISOString(),priceSource:'https://developers.openai.com/api/docs/pricing'};
  assert.equal(validateRoutes([verified],{strict:true,now}).length,1);
  for(const change of [{priceSource:'https://developers.openai.com.evil.invalid/pricing'},{verifiedAt:'2020-01-01'},{maxOutput:0},{cachedInputUsdPerMillion:-1},{capabilities:['shell']}])assert.throws(()=>validateRoutes([{...verified,...change}],{strict:true,now}));
  assert.throws(()=>validateRoutes([{...route,provider:'qwen',workspace:'evil/../../localhost'}]));
});
test('additive migrations are idempotent and preserve existing users and requests across reopen',t=>{
  const dir=makeTempDir('migration'),file=path.join(dir,'test.sqlite');
  let store=new Store(file);t.after(()=>{store.close();removeTempDir(dir);});
  const user=store.identity('persisted','persisted@example.invalid'),id=randomUUID();store.reserve(user,id,'hash',12,100000);store.close();
  store=new Store(file);assert.equal(store.user(user.id).email,'persisted@example.invalid');assert.equal(store.usage(user).costMicro,12);assert.equal(store.db.prepare('SELECT count(*) AS n FROM schema_migrations').get().n,3);
});
test('operator financial endpoint rejects consumer sessions and separates unknown profit from recorded inference',async t=>{
  const {store,user}=fixture(t),adminToken='a'.repeat(43),session=store.issue(user.id);
  const server=createServer({store,auth:{},billing:{},router:{},adminToken});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));const origin=`http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(origin+'/admin/api/financials')).status,403);
  assert.equal((await fetch(origin+'/admin/api/financials',{headers:{Authorization:`Bearer ${session.access}`}})).status,403);
  const response=await fetch(origin+'/admin/api/financials',{headers:{Authorization:`Bearer ${adminToken}`}});assert.equal(response.status,200);const data=await response.json();assert.equal(data.contributionMargin,null);assert.equal(data.revenue,null);assert.deepEqual(data.byModel,[]);
  assert.equal((await fetch(origin+'/admin')).status,200);
});
