'use strict';
// CAT-A505: the no-account planner keeps the per-model limit, moves on when one is busy, and asks a second when one is slow.
const test=require('node:test'),assert=require('node:assert/strict');
const {OpenCloud,API}=require('../src/core/open-cloud.cjs');

const reply=text=>new Response(JSON.stringify({choices:[{message:{content:text}}]}),{status:200});
const make=(answer,{models=['a','b','c'],timing={hedgeMs:1000,modelMs:2000,totalMs:3000}}={})=>{
  const calls=[];let now=1e9;
  const cloud=new OpenCloud({models,timing,clock:()=>now,fetcher:async(url,options)=>{const body=JSON.parse(options.body);calls.push({url,model:body.model,headers:options.headers,body});return answer(body.model,options.signal);}});
  return {cloud,calls,pass:ms=>{now+=ms;}};
};

test('asks the best model with no key and returns its text',async()=>{
  const {cloud,calls}=make(()=>reply('{"ok":1}'));
  assert.equal(await cloud.act([{role:'user',content:'x'}],{type:'object'}),'{"ok":1}');
  assert.equal(calls[0].url,API+'/chat/completions');assert.equal(calls[0].model,'a');
  assert.deepEqual(Object.keys(calls[0].headers),['Content-Type'],'nothing that names the person or the app');
});
test('two requests a minute per model, then the next; all used says how long to wait',async()=>{
  const {cloud,calls,pass}=make(()=>reply('{}'),{models:['a','b']});
  for(let i=0;i<4;i++)await cloud.act([],{});
  assert.deepEqual(calls.map(c=>c.model),['a','a','b','b']);assert.equal(cloud.ready(),false);
  await assert.rejects(cloud.act([],{}),{code:'busy',message:/Try again in 60 seconds/});assert.equal(calls.length,4);
  pass(61000);assert.equal(cloud.ready(),true);
});
test('a busy model rests and the next one answers',async()=>{
  const {cloud,calls}=make(m=>m==='a'?new Response('',{status:429}):reply('{}'));
  await cloud.act([],{});await cloud.act([],{});
  assert.deepEqual(calls.map(c=>c.model),['a','b','b']);
});
test('a slow model gets company and the first answer wins',async()=>{
  const {cloud,calls}=make((m,signal)=>m==='a'?new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true})):reply('{"by":"b"}'),{timing:{hedgeMs:10,modelMs:2000,totalMs:3000}});
  assert.equal(await cloud.act([],{}),'{"by":"b"}');assert.deepEqual(calls.map(c=>c.model),['a','b']);assert.equal(cloud.active,false);
});
test('no connection is said at once; cancelling stops',async()=>{
  const offline=make(()=>{throw new TypeError('fetch failed');});
  await assert.rejects(offline.cloud.act([],{}),{code:'offline'});assert.equal(offline.calls.length,1);
  const hang=make((m,signal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true})));
  const stop=new AbortController(),pending=hang.cloud.act([],{},stop.signal);stop.abort();
  await assert.rejects(pending,/Task cancelled/);assert.equal(hang.cloud.active,false);
});
