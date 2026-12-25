'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ca=require('../src/core/cloud-actions.cjs');
const window={handle:1,app:'notepad',title:'Untitled'},items=[{ref:1,name:'File',kind:'MenuItem'}];
const run=(ask,more={})=>ca.runCloudAction({goal:'turn my photo into a sticker',capable:true,settleMs:0,signal:new AbortController().signal,
  look:async()=>({window,items}),words:async()=>'',click:async()=>{},keys:async()=>{},ask,...more});
const none={steps:[],finished:false,expect:'',say:'I can’t do that here.'};

test('a window that can’t do it is asked once for another app or site, then a way is offered',async()=>{
  const opened=[];let asked=0;const out=await run(async()=>{asked++;return none;},{open:async n=>{opened.push(n);}});
  assert.equal(asked,2);assert.deepEqual(opened,[]);
  assert.equal(out.state,'stuck');assert.match(ca.report(out),/search the web for turn my photo into a sticker/);
});
test('when the AI runs out, another way is offered',async()=>{
  const opened=[];const out=await run(async()=>{throw Object.assign(new Error('The free AI is used up.'),{code:'limit'});},{open:async n=>{opened.push(n);}});
  assert.equal(opened.length,0);assert.match(ca.report(out),/search the web for turn my photo into a sticker/);
});
test('a window that is only drawn is left to the picture step, with no search',async()=>{
  const opened=[];const out=await run(async()=>none,{open:async n=>{opened.push(n);},maySee:true,see:async()=>({items:[],text:''}),look:async()=>({window,items:[]})});
  assert.deepEqual(opened,[]);assert.equal(out.state,'stuck');
});
