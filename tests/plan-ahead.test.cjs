'use strict';
// CAT-A517: a screen task is planned while the person is still finishing.
const test=require('node:test'),assert=require('node:assert/strict');
const {PlanAhead,WASTED_MOST,REST}=require('../src/core/plan-ahead.cjs');
const ask=text=>[{role:'system',content:'plan'},{role:'user',content:`Request: ${text}`}];
const slow=signal=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('stopped'))));

test('the same request gets the early plan, once, whatever its punctuation',async()=>{
  const ahead=new PlanAhead();assert.equal(ahead.start(ask('sort this column'),async()=>'plan'),true);
  assert.equal(await ahead.take(ask('Sort this column.')),'plan');assert.equal(await ahead.take(ask('Sort this column.')),null);assert.equal(ahead.used,1);
});
test('different words or screen stop the early plan before anything else is asked',async()=>{
  const ahead=new PlanAhead();let stopped=false;
  ahead.start(ask('sort this'),signal=>slow(signal).finally(()=>{stopped=true;}));await new Promise(r=>setImmediate(r));
  assert.equal(await ahead.take(ask('sort this from Z to A')),null);assert.equal(stopped,true);
});
test('an old or failed plan is not used, and wrong guesses in a row make it rest',async()=>{
  let now=0;const ahead=new PlanAhead({now:()=>now});
  ahead.start(ask('a'),async()=>{throw new Error('busy');});assert.equal(await ahead.take(ask('a')),null);
  ahead.start(ask('a'),async()=>'x');now=30000;assert.equal(await ahead.take(ask('a')),null);
  for(let i=1;i<WASTED_MOST;i++){ahead.start(ask('a'),slow);await ahead.cancel();}
  assert.equal(ahead.start(ask('a'),slow),false);now+=REST;assert.equal(ahead.ready(),true);
});
