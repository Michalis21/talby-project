'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixTypos,fixWord}=require('../src/core/typo-fix.cjs');
const {rx}=require('../src/core/rx.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
test('plurals of command words are not typos',()=>{
  for(const w of ['words','timers','folders','alarms','windows'])assert.equal(fixWord(w),null,w);
  assert.equal(fixTypos('Explain photosynthesis in simple words'),null);
  assert.equal(fixWord('timmer'),'timer');assert.equal(fixWord('timmer'),'timer','the remembered answer is the same');
  assert.equal(interpretRequest('opne chrome',{messages:[]}).type,'app');
});
test('patterns are compiled once, and ones that remember a position are never shared',()=>{
  assert.equal(rx('^a(b)$','i'),rx('^a(b)$','i'));
  assert.notEqual(rx('^a(b)$','i'),rx('^a(b)$'));
  assert.notEqual(rx('a','g'),rx('a','g'));
  assert.deepEqual(rx('^a(b)$','i').exec('AB').slice(),['AB','B']);
  for(let i=0;i<700;i++)rx('^x'+i+'$');
  assert.ok(rx('^x5$').test('x5'),'still correct after the cache starts again');
});
test('the same request always gives the same answer',()=>{
  for(const t of ['Set a timer for 5 minutes','Is there an error on my screen?','switch to Chrome','add up the numbers on my screen'])
    assert.deepEqual(interpretRequest(t,{messages:[],now:1e12}),interpretRequest(t,{messages:[],now:1e12}),t);
});

test('a real word is not a typo of a command, and common slips still are (CAT-A387)',()=>{
  const {fixTypos:fix}=require('../src/core/typo-fix.cjs'),{interpretRequest:ask}=require('../src/core/request-routing.cjs');
  for(const text of ['quiet until three','plan my evening','make a list','power nap ideas','found my keys','taste this'])assert.equal(fix(text),null,text);
  assert.equal(ask('Quiet for 2 hours').topic,'tolby-quiet','never “quit for 2 hours”');
  assert.deepEqual(ask('quite spotify').op,'close');assert.equal(ask('lunch spotify').target,'spotify');assert.equal(ask('look my computer').control,'lock');
  assert.equal(ask('opne chrome').target,'chrome');
});
