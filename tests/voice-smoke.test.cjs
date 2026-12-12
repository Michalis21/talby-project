'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {words,percentile,replyAfter}=require('../src/dev/voice-smoke.cjs');
test('a full chat can receive an answer without growing or reusing an old reply',()=>{
  const chat={id:'original',messages:Array.from({length:300},(_,i)=>({sequence:i+1,role:'assistant',text:'old'}))};
  assert.equal(replyAfter(chat,'original',300),undefined);
  chat.messages.splice(0,3);
  chat.messages.push({sequence:301,role:'user',text:'What time is it?'},
    {sequence:302,role:'assistant',text:'Your timer is complete.'},
    {sequence:303,role:'assistant',text:'11:05'});
  assert.equal(replyAfter(chat,'original',300).text,'11:05');
  assert.equal(replyAfter(chat,'other',300),undefined);
});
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
