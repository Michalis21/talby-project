'use strict';
// The pill shows a new reminder's card from the words Talby really answers with (CAT-A418).
const test=require('node:test'),assert=require('node:assert');
const G=require('../src/ui/pill-glance.js');

test('every way a new reminder is confirmed gets its card',()=>{
  const now=Date.now(),timers=[{id:'t2',label:'Call mum',reminder:true,seconds:1200,due:now+1199000,fired:false}];
  for(const text of ['I’ll remind you at 20:34, in 20 minutes: Call mum.','I’ll remind you at 8:34 PM, in 20 minutes: Call mum.','Reminder set for 20 minutes. Call mum','Θα στο θυμίσω στις 20:34: Call mum']){
    const card=G.derive({timers},{mode:'responding',response:{id:'a',role:'assistant',kind:'timer',text,time:now}},now);
    assert.equal(card?.type,'timer',text);
    assert.equal(card.label,'Call mum');
  }
});
