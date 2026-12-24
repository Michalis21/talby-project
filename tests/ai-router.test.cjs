'use strict';
// CAT-A516: Talby's own router over whatever can plan steps.
const test=require('node:test'),assert=require('node:assert/strict');
const {createRouter,MAX_REST_MS}=require('../src/core/ai-router.cjs');
const source=(id,tier,...replies)=>{const s={id,tier,calls:0,usable:()=>true,act:async()=>{s.calls++;const r=replies.length>1?replies.shift():replies[0];if(r instanceof Error)throw r;return r;}};return s;};
const fail=(code,more={})=>Object.assign(new Error(code),{code,...more});

test('falls back to the next source, then lets the failed one rest and come back',async()=>{
  let now=1000;const router=createRouter({clock:()=>now}),a=source('a',0,fail('busy'),'plan A'),b=source('b',1,'plan B');
  assert.deepEqual(await router.act([b,a],[],{}),{reply:'plan B',source:'b'});
  assert.equal((await router.act([a,b],[],{})).source,'b');assert.equal(a.calls,1,'a resting source is not asked');
  now+=5000;assert.equal((await router.act([a,b],[],{})).source,'a');
});
test('rests grow with repeated failures, up to a limit, and a stated reset time is believed',async()=>{
  let now=0;const router=createRouter({clock:()=>now}),a=source('a',0,fail('unavailable'));
  for(let i=0;i<12;i++){await assert.rejects(router.act([a],[],{}));now=router.health('a').until;}
  await assert.rejects(router.act([a],[],{}));assert.equal(router.health('a').until-now,MAX_REST_MS);
  const b=source('b',0,fail('used_up',{resetAt:9e9}));await assert.rejects(router.act([b],[],{}),/used_up/);assert.equal(router.health('b').until,9e9);
  await assert.rejects(router.act([b],[],{}),/No free AI is available/);assert.equal(b.calls,1);
});
test('an unusable answer counts as a failure, and cancelling rests nobody',async()=>{
  const router=createRouter({usableReply:r=>r.startsWith('{')});
  assert.equal((await router.act([source('a',0,'sorry'),source('b',0,'{}')],[],{})).source,'b');
  const stop=new AbortController(),c={id:'c',tier:0,usable:()=>true,act:async()=>{stop.abort();throw fail('offline');}};
  await assert.rejects(router.act([c],[],{},stop.signal));assert.equal(router.health('c').fails,0);
});
