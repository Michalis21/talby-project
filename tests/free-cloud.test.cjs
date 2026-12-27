'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {FreeCloud,MODELS,API}=require('../src/core/free-cloud.cjs');
const {createAccounts}=require('../src/core/own-accounts.cjs');

const KEY='gsk_'+'a'.repeat(48);
const stream=(chunks,{cut=false}={})=>{let i=0;const enc=new TextEncoder();return new ReadableStream({pull(c){
  if(i<chunks.length){c.enqueue(enc.encode(`data: ${JSON.stringify({choices:[{delta:{content:chunks[i++]}}]})}\n\n`));return;}
  if(cut)return c.error(new TypeError('lost'));
  c.enqueue(enc.encode(`data: ${JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})}\n\ndata: [DONE]\n\n`));c.close();}});};
async function make(reply,clock=()=>Date.parse('2026-12-27T10:00:00Z')){
  const calls=[],fetcher=async(url,init={})=>{calls.push({url,body:init.body&&JSON.parse(init.body),headers:init.headers});return url.endsWith('/models')?new Response('{}'):reply(calls.at(-1),calls);};
  let saved='';const accounts=createAccounts({store:{read:async()=>saved,write:async v=>{saved=v;}},fetcher,now:clock});
  await accounts.connect('groq',KEY);
  const cloud=new FreeCloud({accounts,fetcher,clock});await cloud.initialize();
  return {cloud,calls,accounts};
}
const ok=(chunks,headers={},options)=>new Response(stream(chunks,options),{status:200,headers:{'content-type':'text/event-stream',...headers}});

test('an answer streams from Groq with the person’s own key, and the headers set what is left',async()=>{
  const {cloud,calls}=await make(()=>ok(['Par','is'],{'x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':'99'}));
  const seen=[];const out=await cloud.ask('Capital of France?',[],null,v=>seen.push(v));
  assert.equal(out.answer,'Paris');assert.equal(out.model,MODELS[0].id);assert.ok(seen.length);
  const call=calls.at(-1);assert.equal(call.url,API+'/chat/completions');assert.equal(call.headers.Authorization,'Bearer '+KEY);
  const snap=cloud.snapshot();assert.equal(snap.limit,300);assert.equal(snap.remaining,299);assert.ok(!JSON.stringify(snap).includes(KEY));
});
test('a busy model hands over to the next one',async()=>{
  const {cloud,calls}=await make((c)=>c.body.model===MODELS[0].id?new Response('slow down',{status:429,headers:{'retry-after':'5'}}):ok(['Yes']));
  assert.equal((await cloud.ask('Why is the sky blue?',[])).model,MODELS[1].id);assert.equal(calls.filter(c=>c.body).length,2);
});
test('a refused key asks to connect again',async()=>{
  const {cloud}=await make(()=>new Response('no',{status:401}));
  await assert.rejects(cloud.ask('Why is the sky blue?',[]),{code:'auth'});
  await new Promise(r=>setImmediate(r));assert.equal(cloud.snapshot().state,'reconnect');
});
test('no network is offline, and a cut stream is marked as already shown',async()=>{
  const down=await make(()=>{throw new TypeError('fetch failed');});
  await assert.rejects(down.cloud.ask('Why is the sky blue?',[]),{code:'offline'});assert.equal(down.cloud.snapshot().state,'offline');
  const cut=await make(()=>ok(['A good'],{}, {cut:true}));
  await assert.rejects(cut.cloud.ask('Why is the sky blue?',[]),error=>error.streamed===true);
});
test('a plan counts against the allowance, and the count starts again next day',async()=>{
  let now=Date.parse('2026-12-27T23:00:00Z');
  const {cloud}=await make(()=>Response.json({choices:[{message:{content:'{"steps":[]}'}}]}),()=>now);
  assert.equal(await cloud.act([{role:'user',content:'JSON'}],{},null),'{"steps":[]}');assert.equal(cloud.snapshot().remaining,299);
  now+=2*3600000;assert.equal(cloud.snapshot().remaining,300);
});
