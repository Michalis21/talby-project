'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const side=require('../src/core/side-by-side.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('a search, the first video and the other half are understood',()=>{
  const pair=side.parse('Hey Talby search airrack and play the first video that pops up after that split my screen in two and on the other play krillion');
  assert.deepEqual(pair,{left:{how:'video',what:'airrack'},right:{how:'video',what:'krillion'}});
  assert.deepEqual(side.parse('play lofi on the left and open gmail on the right').right,{how:'page',what:'gmail'});
  assert.equal(side.parse('play airrack'),null);
  assert.equal(side.parse('how do I split my screen and on the other play music'),null);
});

test('two new windows are placed, and a failure still says how',async()=>{
  const pair=side.parse('play a on one side and b on the other'),urls=['u1','u2'],acted=[],started=[];let n=0;
  const host={available:true,call:async p=>p.action==='foreground'?{window:{handle:String(n),pid:n,app:'chrome'}}:(acted.push([p.op,p.target.handle]),{verified:true})};
  const deps={pair,urls,exe:'chrome.exe',host,talbyPid:9,wait:async()=>{},start:async(e,a)=>{started.push(a);n++;},openExternal:async()=>{}};
  const out=await side.open(deps);
  assert.equal(out.evidence.state,'verified');assert.deepEqual(acted,[['left','1'],['right','2']]);assert.deepEqual(started[0],['--new-window','u1']);
  const none=await side.open({...deps,exe:null});assert.match(none.message,/Windows \+ Left/);
  assert.match(side.url(pair.left,t=>interpretRequest(t,{messages:[]})),/youtube/);
});

test('everyday wordings reach the right place',()=>{
  const {route}=require('../scripts/try-sentences.cjs');
  for(const s of ['put krillion on one screen and airrack on the other','open two youtube videos side by side, airrack and krillion','open gmail and youtube side by side'])assert.match(route(s),/side by side/,s);
  for(const s of ['send an email to George saying the meeting moved to 5','search airrack and play the first video and then full screen it','rename this folder to holidays'])assert.match(route(s),/^CLOUD ACTION/,s);
  assert.doesNotMatch(route('find the biggest files on my computer'),/app-search/);
});

test('messy spoken wordings',()=>{
  const {route}=require('../scripts/try-sentences.cjs');
  assert.deepEqual(side.parse('play krillion on the right side of my screen'),{right:{how:'video',what:'krillion'}});
  assert.match(route('close that annoying pop up'),/escape/);
  assert.doesNotMatch(route('get me directions to the airport'),/microsoft/);
  for(const s of ['zip the photos folder and email it','i wanna watch the new mr beast video'])assert.match(route(s),/^CLOUD ACTION/,s);
});

test('a window that moves itself is placed again',async()=>{
  const {open}=require('../src/core/side-by-side.cjs');let calls=0,handle=0;
  const reply=await open({pair:{left:{what:'left'},right:{what:'right'}},urls:['a','b'],exe:'chrome',start:async()=>{handle++;},openExternal:async()=>{},wait:async()=>{},talbyPid:1,
    host:{available:true,call:async packet=>packet.action==='foreground'?{window:{handle,pid:handle,app:'chrome'}}:{verified:++calls>1}}});
  assert.equal(reply.evidence.state,'verified');assert.equal(calls,3);
});
