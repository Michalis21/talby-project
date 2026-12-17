'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {wordsToDigits:w}=require('../src/core/number-words.cjs');
const {previewRoute}=require('../src/core/request-routing.cjs');
test('spoken arithmetic in words becomes digits, nothing else changes',()=>{
  assert.equal(w('what is twelve plus thirty'),'what is 12 plus 30');
  assert.equal(w('five times eight'),'5 times 8');
  assert.equal(w('what is one hundred and five minus three'),'what is 105 minus 3');
  assert.equal(w('twenty-five divided by five'),'25 divided by 5');
  for(const t of ['set a timer for five minutes','open chrome and play one song','I have two plus a coffee'])assert.equal(w(t).replace(/\s+/g,' '),t.replace(/\s+/g,' ').replace('two plus','2 plus'));
});
test('arithmetic in words is answered on the PC',()=>{
  for(const t of ['what is twelve plus thirty','five times eight','what is twenty percent of fifty'])assert.equal(previewRoute(t,{messages:[],now:2e5}).type,'calculation',t);
});
