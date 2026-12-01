'use strict';
// The development free cloud route reaches the existing Google adapter through the
// real router with zero billed cost. No network: the provider is a local stub.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {Store}=require('../server/store.cjs');
const {Router}=require('../server/router.cjs');
const {validateRoutes}=require('../server/policy.cjs');
const {requestProvider}=require('../server/providers.cjs');

function exampleRoutes(){
  const line=fs.readFileSync(path.join(__dirname,'..','server','free-cloud.example.env'),'utf8').split('\n').find(l=>l.startsWith('TALBY_ROUTES='));
  return validateRoutes(JSON.parse(line.slice('TALBY_ROUTES='.length)));
}

test('the free route is zero cost, Free plan only, and refused by the strict startup check until verified',()=>{
  const [route]=exampleRoutes();
  assert.equal(route.inputUsdPerMillion,0);assert.equal(route.outputUsdPerMillion,0);assert.deepEqual(route.plans,['free']);
  assert.throws(()=>validateRoutes([route],{strict:true}),/verification/);
  assert.ok(validateRoutes([{...route,verifiedAt:new Date().toISOString().slice(0,10)}],{strict:true}));
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'..','server','free-cloud.example.env'),'utf8'),/GEMINI_API_KEY=\S/);
});

test('a Free account answer goes through the Google adapter with the server key and costs nothing',async()=>{
  const store=new Store(),user=store.identity('google:integration','test@example.invalid');
  const calls=[];
  const fetcher=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({candidates:[{content:{parts:[{text:'A turtle is a reptile.'}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:40,candidatesTokenCount:6}}),{status:200,headers:{'content-type':'application/json'}});};
  const router=new Router({store,routes:exampleRoutes(),keys:{GEMINI_API_KEY:'not-real'},freeDailyBudgetMicro:10000,request:(route,options)=>requestProvider(route,{...options,fetcher})});
  const result=await router.answer(user,{text:'what is a turtle',id:randomUUID()});
  assert.match(JSON.stringify(result),/A turtle is a reptile/);
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.8-flash:generateContent$/);
  assert.equal(calls[0].options.headers['x-goog-api-key'],'not-real');
  assert.equal(store.usage(user).costMicro,0);
});

test('without the key the Free plan reports no cloud and the desktop stays on device',async()=>{
  const store=new Store(),user=store.identity('google:integration','test@example.invalid');
  const router=new Router({store,routes:exampleRoutes(),keys:{},freeDailyBudgetMicro:10000});
  await assert.rejects(router.answer(user,{text:'what is a turtle',id:randomUUID()}),e=>/unavailable/i.test(e.message)||e.code==='unavailable');
});
