'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
test('everyday wordings reach what the PC already does (CAT-A593)',()=>{
  const route=t=>interpretRequest(t,{messages:[]});
  assert.equal(route('Dim everything, I have a headache').control,'brightness-down');
  assert.deepEqual([route('what did I download this morning?').op,route('where is the file I was working on last week').days],['recent',7]);
  assert.equal(route('play something for studying').query,'studying music');
});
