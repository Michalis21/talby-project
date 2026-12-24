'use strict';
const test=require('node:test'),assert=require('node:assert');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const split=s=>interpretRequest(s,{messages:[]}).clarification?.kind==='desktop-split';

test('two apps side by side in the shortest words',()=>{
  for(const s of ['split chrome and notepad','put chrome next to notepad','put chrome beside notepad'])assert.ok(split(s),s);
});
test('sums and lists are not taken for apps',()=>{
  for(const s of ['split the bill and the tip','split 86 and 4','put milk next to eggs on my list','put the kettle next to the toaster'])assert.ok(!split(s),s);
});
