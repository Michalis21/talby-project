'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {words,percentile}=require('../src/dev/voice-smoke.cjs');
test('spoken requests compare by words, not punctuation, case or number style',()=>{
  assert.equal(words('Set a timer for 2 minutes.'),words('set a timer for two minutes'));
  assert.equal(words('Wait, stop.'),words('wait stop'));
  assert.equal(words("What's the time?"),'whats the time');
  assert.notEqual(words('Set a timer for 3 minutes'),words('Set a timer for 2 minutes'));
});
test('percentiles use the nearest rank',()=>{
  assert.equal(percentile([],50),null);
  assert.equal(percentile([5,1,3],50),3);
  assert.equal(percentile([1,2,3,4,5,6,7,8,9,10],95),10);
});
