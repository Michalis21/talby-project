'use strict';
// The shared exact-answer cache: only timeless, non-personal first questions, never anything private.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Store}=require('../server/store.cjs');
const {Router}=require('../server/router.cjs');
const {validateRoutes}=require('../server/policy.cjs');
const {requestProvider}=require('../server/providers.cjs');
const {resolveRoutes}=require('../server/model-registry.cjs');
const {AnswerCache,cacheable}=require('../server/answer-cache.cjs');
const {fixtures,scriptedFetcher}=require('./fixtures/provider-responses.cjs');

test('only timeless, non-personal, history-free questions are cacheable',()=>{
  for(const ok of ['What is the capital of Greece?','Explain photosynthesis simply','how do vaccines work'])assert.equal(cacheable(ok),true,ok);
  for(const bad of ['What is my salary after tax','What’s the weather today','Latest news about Mars','What is the price of bitcoin','Remind me to call Anna','My email is a@b.co, summarize it','What time is it','Who won the score 3-2 last night','What is 2024 inflation','Summarize https://example.com','Tell me about my diagnosis','hi',"x".repeat(201)])assert.equal(cacheable(bad),false,bad);
  assert.equal(cacheable('What is the capital of Greece?',{history:2}),false,'a follow-up depends on the conversation');
});

test('answers expire, are shared by wording not by case, and the cache stays bounded',()=>{
  let t=0;const c=new AnswerCache({now:()=>t,ttlMs:1000,max:2});
  assert.equal(c.set('What is the capital of Greece?','Athens is the capital of Greece.'),true);
  assert.equal(c.get('  what is the CAPITAL of greece ').answer,'Athens is the capital of Greece.');
  t=1001;assert.equal(c.get('What is the capital of Greece?'),null,'expired');
  assert.equal(c.set('What is the capital of Greece?','ok'),false,'a too-short answer is not worth keeping');
  c.set('Explain gravity','Gravity is the attraction between masses.');c.set('Explain magnets','Magnets attract iron by their field.');c.set('Explain tides','Tides come from the Moon’s pull on the sea.');
  assert.equal(c.stats().entries,2);assert.equal(c.set('My secret plan is X','this is a long enough answer text here'),false);
  assert.equal(c.get('Explain greek','x')===null,true);assert.ok(c.stats().misses>=1);
});

function build(){
  const store=new Store(),user=store.identity('google:cache','cache@example.invalid'),other=store.identity('google:other','other@example.invalid');
  const routes=validateRoutes(resolveRoutes([{id:'cerebras:gpt-oss-120b',keyEnv:'CEREBRAS_API_KEY',plans:['free'],authorized:true}]));
  const {fetcher,calls}=scriptedFetcher({'api.cerebras.ai':()=>fixtures.chat('Athens is the capital and largest city of Greece.')});
  const router=new Router({store,routes,keys:{CEREBRAS_API_KEY:'k'},freeDailyBudgetMicro:50000000,dailyBudgetMicro:100000000,wait:async()=>{},request:(r,o)=>requestProvider(r,{...o,fetcher})});
  router.cache=new AnswerCache();
  const ask=(u,text,extra={})=>router.answer(u,{text,id:randomUUID(),requirements:extra});
  return {router,calls,ask,user,other};
}

test('the router serves a repeated timeless question from the cache, to anyone, with no provider call',async()=>{
  const {ask,calls,user,other}=build();
  const first=await ask(user,'What is the capital of Greece?');assert.equal(first.routing.cached,undefined);assert.equal(calls.length,1);
  const second=await ask(other,'what is the capital of greece');assert.equal(second.routing.cached,true);assert.equal(second.routing.estimatedCostMicro,0);
  assert.equal(second.answer,first.answer);assert.equal(calls.length,1,'no second provider call');
});

test('personal or changing questions always go to a provider and are never stored',async()=>{
  const {ask,calls,user,other,router}=build();
  await ask(user,'What is my favourite colour called in Greek');await ask(other,'What is my favourite colour called in Greek');
  await ask(user,'Explain what the newest teaching methods are');await ask(other,'Explain what the newest teaching methods are');
  assert.equal(calls.length,4);assert.equal(router.cache.stats().entries,0);
});
