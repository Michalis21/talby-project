'use strict';
// Engine brief scenario B: a spoken correction creates exactly the corrected timer, never the first number.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const secs=t=>{const r=interpretRequest(t,{messages:[]});return r.type==='timer'?r.seconds:r.type;};
test('corrected timers keep only the corrected number',()=>{
  for(const [t,s] of [
    ['Set a timer for twenty... actually twelve minutes',720],
    ['Set a timer for 20, no 12 minutes',720],
    ['set a timer for twenty minutes actually make it twelve',720],
    ['Set a timer for 20 minutes, no, 12',720],
    ['set a timer for 5 minutes, actually 10',600],
    ['Set a timer for twenty minutes, sorry, twelve',720],
    ['set a timer for 2 hours, actually 3',10800],
  ])assert.equal(secs(t),s,t);
});
test('an uncorrected request is untouched, and a correction of the app still works',()=>{
  assert.equal(secs('set a timer for 20 minutes'),1200);
  assert.equal(interpretRequest('open spotify actually discord',{messages:[]}).name,'discord');
});
