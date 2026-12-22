'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const go=t=>interpretRequest(t,{messages:[]});
test('asking what you noted reads or searches your notes on the PC',()=>{
  for(const t of ['what did I note','what did I write down','what was my last note','read back my last note'])assert.deepEqual([go(t).type,go(t).op],['notes','list'],t);
  assert.deepEqual(go('what did I note about the meeting'),{type:'notes',op:'search',query:'meeting'});
  assert.equal(go('what did I write down about milk').query,'milk');
});
