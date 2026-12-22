'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {AskAhead,canAsk}=require('../src/core/ask-ahead.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {runDefine}=require('../src/core/definitions.cjs');
const settle=()=>new Promise(r=>setTimeout(r,5));
const rig=({allowed,answer=async url=>new Response('for '+url),run}={})=>{
  const asked=[];let now=0;
  const ahead=new AskAhead({now:()=>now,allowed,fetch:async(url,options)=>{asked.push(String(url));return answer(url,options);},run:run||((action,{fetch})=>fetch('https://x/'+(action.place||action.word||'home')))});
  return {ahead,asked,tick:ms=>{now+=ms;}};
};
const weather=place=>({type:'weather',op:'forecast',day:'today',question:'general',...(place?{place}:{})});

test('only online questions that change nothing are asked ahead',()=>{
  const read=text=>canAsk(interpretRequest(text,{messages:[]}));
  for(const t of ['What is the weather in Athens?','Will it rain tomorrow?','Define ephemeral'])assert.equal(read(t),true,t);
  for(const t of ['My city is Athens','Set a timer for five minutes','Send an email to Anna','Search YouTube for cats','Delete the file','What is 5 plus 5?'])assert.equal(read(t),false,t);
});
test('the finished question gets the waiting answer, once',async()=>{
  const {ahead,asked}=rig();assert.equal(ahead.ask(weather('Athens')),true);assert.equal(ahead.ask(weather('Athens')),false,'the same words again');await settle();
  const res=await ahead.fetch('https://x/Athens');assert.equal(res.ok,true);assert.equal(await res.text(),'for https://x/Athens');
  assert.deepEqual([asked.length,ahead.used],[1,1]);
  await ahead.fetch('https://x/Athens');assert.equal(asked.length,2,'a retry asks the internet');
});
test('other words, an old answer and a failed one are never used',async()=>{
  const {ahead,asked,tick}=rig();ahead.ask(weather('Athens'));await settle();
  assert.equal(await (await ahead.fetch('https://x/Paris')).text(),'for https://x/Paris');assert.equal(ahead.used,0);
  tick(20000);await ahead.fetch('https://x/Athens');assert.deepEqual([asked.length,ahead.used],[3,0]);
  let n=0;const bad=rig({answer:async()=>n++?new Response('good'):new Response('no',{status:503})});bad.ahead.ask(weather('Rome'));await settle();
  assert.equal(await (await bad.ahead.fetch('https://x/Rome')).text(),'good');assert.equal(bad.ahead.used,0);
  let m=0;const down=rig({answer:async()=>{if(!m++)throw new Error('offline');return new Response('good');}});down.ahead.ask(weather('Rome'));await settle();
  assert.equal(await (await down.ahead.fetch('https://x/Rome')).text(),'good');
});
test('a question still on its way is joined, and cancelling does not wait for it',async()=>{
  let answer;const {ahead,asked}=rig({answer:()=>new Promise(resolve=>{answer=()=>resolve(new Response('late'));})});
  ahead.ask(weather('Athens'));await settle();const joined=ahead.fetch('https://x/Athens');answer();assert.equal(await (await joined).text(),'late');assert.equal(asked.length,1);
  ahead.begin();ahead.ask(weather('Athens'));await settle();const stop=new AbortController(),waiting=ahead.fetch('https://x/Athens',{signal:stop.signal});stop.abort(new Error('Task cancelled.'));
  await assert.rejects(waiting,/Task cancelled/);
});
test('nothing is asked when it is not allowed',async()=>{
  const {ahead,asked}=rig({allowed:()=>false});assert.equal(ahead.ask(weather('Athens')),false);await settle();assert.equal(asked.length,0);
});
test('a word looked up in the pause answers the finished question without another request',async()=>{
  const entry={en:[{partOfSpeech:'Adjective',definitions:[{definition:'Lasting a short time.'}]}]},{ahead,asked}=rig({answer:async()=>new Response(JSON.stringify(entry)),run:(action,deps)=>runDefine(action,deps)});
  const action=interpretRequest('Define ephemeral',{messages:[]});ahead.ask(action);await settle();
  assert.match((await runDefine(action,{fetch:ahead.fetch})).message,/Lasting a short time/);assert.equal(asked.length,1);
});
