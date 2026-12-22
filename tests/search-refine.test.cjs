'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const msgs=[{role:'user',text:'search for pizza near me'},{role:'assistant',text:'Searching.'}];
const go=(t,m=msgs)=>interpretRequest(t,{messages:m});
test('refinements keep the previous search and change only what was asked',()=>{
  assert.deepEqual(go('make it vegan'),{type:'search',query:'vegan pizza near me',site:'maps'});
  assert.equal(go('only open now').query,'pizza near me open now');
  assert.equal(go('now vegan').query,'vegan pizza near me');
  assert.deepEqual(go('try Google Maps instead'),{type:'search',query:'pizza near me',site:'maps'});
  assert.equal(go('try YouTube instead').site,'youtube');
  assert.equal(go('search for vegan instead').query,'vegan');
});
test('two searches in one sentence become two searches, not one garbled query',()=>{
  const r=go('search for pizza near me then search for vegan pizza');
  assert.equal(r.type,'plan');assert.deepEqual(r.steps.map(s=>s.query),['pizza near me','vegan pizza']);
  assert.deepEqual(go('search YouTube for MrBeast then search for cats',[]).steps.map(s=>s.query),['MrBeast','cats']);
  assert.equal(go('also search for pasta').query,'pasta');
});
test('nothing is refined without a previous search, and ordinary requests are untouched',()=>{
  assert.equal(go('make it vegan',[]).type,'ai');
  assert.equal(go('make it vegan',[{role:'user',text:'what is a turtle'}]).type,'ai');
  assert.equal(go('yes').type,'ai');assert.equal(go('ok').type,'ai');
  assert.equal(go('add milk to my shopping list').type,'task');
  assert.equal(go('set a timer for 5 minutes').type,'timer');
});
