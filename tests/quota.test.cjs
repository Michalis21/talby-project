'use strict';
// Provider quota manager: published request/token limits are respected before a call is made,
// a provider 429 parks the route, and the router falls back to the next route with room.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Store}=require('../server/store.cjs');
const {Router}=require('../server/router.cjs');
const {validateRoutes}=require('../server/policy.cjs');
const {requestProvider}=require('../server/providers.cjs');
const {resolveRoutes,catalogEntry}=require('../server/model-registry.cjs');
const {QuotaManager,validateLimits}=require('../server/quota.cjs');
const {fixtures,respond,scriptedFetcher}=require('./fixtures/provider-responses.cjs');

test('limits are validated and a missing number means "not published", never unlimited',()=>{
  assert.deepEqual(validateLimits({rpm:10,rpd:100}),{rpm:10,rpd:100});
  assert.equal(validateLimits(null),null);
  assert.throws(()=>validateLimits({rps:5}),/rpm, rpd/);
  assert.throws(()=>validateLimits({rpm:0}),/Invalid rpm/);
  assert.throws(()=>validateLimits({rpd:1.5}),/Invalid rpd/);
  const q=new QuotaManager();assert.equal(q.allows({id:'x:y'},1e9),true,'no published limits: nothing to enforce here, the provider 429 still trips the breaker');
});

test('minute and day windows roll, tokens count, and a settled attempt uses its real token count',()=>{
  let t=1_000_000;const q=new QuotaManager({now:()=>t}),route={id:'groq:m',limits:{rpm:2,rpd:3,tpm:1000,tpd:2500}};
  const a=q.reserve(route,400);q.settle(a,100);
  q.reserve(route,400);
  assert.equal(q.allows(route,10),false,'two requests in the minute is the limit');
  t+=61_000;assert.equal(q.allows(route,10),true,'the minute window has rolled');
  q.reserve(route,900);
  assert.equal(q.allows(route,10),false,'three requests in the day is the limit');
  t+=86_400_001;assert.equal(q.allows(route,900),true,'a new day starts empty');
  assert.equal(q.allows(route,2600),false,'a request bigger than the daily token cap never fits');
  const snap=q.snapshot([route])[0];assert.equal(snap.rpd.used,0);assert.equal(snap.rpm.limit,2);assert.equal(snap.tpd.remaining,2500);
});

test('exhausted parks a route until the provider’s retry time, capped at one day',()=>{
  let t=0;const q=new QuotaManager({now:()=>t}),route={id:'a:b'};
  q.exhausted(route,30_000);assert.equal(q.allows(route,1),false);t=29_999;assert.equal(q.allows(route,1),false);t=30_001;assert.equal(q.allows(route,1),true);
  q.exhausted(route,10**12);t=86_400_001;assert.equal(q.allows(route,1),true);
});

function build({groqLimits,keys={GROQ_API_KEY:'k1',CEREBRAS_API_KEY:'k2'},script}){
  const store=new Store(),user=store.identity('google:quota','quota@example.invalid');
  const routes=validateRoutes(resolveRoutes([
    {id:'groq:openai/gpt-oss-120b',keyEnv:'GROQ_API_KEY',plans:['free'],authorized:true,freeTier:true},
    {id:'cerebras:gpt-oss-120b',keyEnv:'CEREBRAS_API_KEY',plans:['free'],authorized:true}
  ])).map(r=>r.provider==='groq'&&groqLimits?{...r,limits:groqLimits}:r);
  const {fetcher,calls}=scriptedFetcher(script);
  const router=new Router({store,routes,keys,freeDailyBudgetMicro:50000000,dailyBudgetMicro:100000000,wait:async()=>{},request:(route,options)=>requestProvider(route,{...options,fetcher})});
  router.quota=new QuotaManager();
  const ask=(text='What is the capital of Greece?')=>router.answer(user,{text,id:randomUUID(),requirements:{}});
  return {router,ask,calls,store};
}

test('the registry carries the verified Groq free limits and a Cerebras paid route that validates',()=>{
  const groq=catalogEntry('groq:openai/gpt-oss-120b'),cer=catalogEntry('cerebras:gpt-oss-120b');
  assert.deepEqual(groq.rateLimits,{rpm:10,rpd:100,tpm:8000,tpd:200000});
  assert.equal(cer.freeTier,false,'the Cerebras free trial is not a production route');
  const [groqRoute,cerRoute]=validateRoutes(resolveRoutes([{id:'groq:openai/gpt-oss-120b',keyEnv:'GROQ_API_KEY',plans:['free'],authorized:true,freeTier:true},{id:'cerebras:gpt-oss-120b',keyEnv:'CEREBRAS_API_KEY',plans:['premium'],authorized:true}]));
  assert.deepEqual(groqRoute.limits,{rpm:10,rpd:100,tpm:8000,tpd:200000});assert.equal(cerRoute.limits.rpm,1000);
});

test('when the first route has no quota left the router answers from the next one, and counts every call',async()=>{
  const script={'api.groq.com':()=>fixtures.chat('from groq'),'api.cerebras.ai':()=>fixtures.chat('from cerebras')};
  const {ask,calls,router}=build({groqLimits:{rpd:2},script});
  const answers=[];for(let i=0;i<4;i++)answers.push((await ask()).routing.provider);
  const groqCalls=calls.filter(c=>c.url.includes('groq')).length,cerCalls=calls.filter(c=>c.url.includes('cerebras')).length;
  assert.ok(groqCalls<=2,`Groq was called ${groqCalls} times with a daily limit of 2`);
  assert.equal(groqCalls+cerCalls,4);assert.ok(answers.includes('cerebras'));
  const snap=router.quota.snapshot(router.routes).find(x=>x.route.startsWith('groq'));assert.equal(snap.rpd.used,groqCalls);
});

test('a provider rate-limit reply parks that route and the same request is answered by the fallback',async()=>{
  const script={'api.groq.com':()=>respond({error:{message:'rate limit'}},429,{'retry-after':'30'}),'api.cerebras.ai':()=>fixtures.chat('from cerebras')};
  const {ask,calls,router}=build({script});
  const first=await ask();assert.equal(first.routing.provider,'cerebras');
  const groqAfterFirst=calls.filter(c=>c.url.includes('groq')).length;assert.equal(groqAfterFirst,1);
  const second=await ask();assert.equal(second.routing.provider,'cerebras');
  assert.equal(calls.filter(c=>c.url.includes('groq')).length,1,'the parked route is not retried');
  assert.ok(router.quota.snapshot(router.routes).find(x=>x.route.startsWith('groq')).blockedUntil);
});

test('with every route out of quota the person gets a clear unavailable answer, not a hang',async()=>{
  const {ask}=build({groqLimits:{rpd:1},keys:{GROQ_API_KEY:'k1'},script:{'api.groq.com':()=>fixtures.chat('only groq')}});
  assert.equal((await ask()).routing.provider,'groq');
  await assert.rejects(ask(),e=>e.status===503&&e.code==='unavailable');
});
