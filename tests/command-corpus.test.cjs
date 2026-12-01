'use strict';
// English and Greek duration corpus. A timer must never run with a different
// length than the one spoken; anything Talby cannot read exactly is a question.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const corpus=require('./fixtures/duration-corpus.json');

test('compound and fractional durations resolve to the exact number of seconds',()=>{
  const wrong=[];
  for(const item of corpus){
    const intent=interpretRequest(item.text);
    const label=item.label===undefined?undefined:intent.label;
    if(intent.type!=='timer'||intent.seconds!==item.seconds||label!==item.label)wrong.push([item.text,intent]);
  }
  assert.deepEqual(wrong,[]);
});

test('a duration with an unread fraction or stray number asks instead of setting a different timer',()=>{
  for(const text of ['set a timer for an hour and a bit','set a timer for 1 hour 20','timer for 10 minutes and a half and a quarter','χρονόμετρο μία ώρα και κάτι']){
    const intent=interpretRequest(text);
    assert.equal(intent.type,'clarify',text+' => '+JSON.stringify(intent));
  }
});

test('clock-time alarms ring at the next occurrence of that time, within 24 hours',()=>{
  for(const [text,clock] of [['set an alarm for 7',/^(?:07|19):00$/],['wake me up at 7:30',/^(?:07|19):30$/],['set an alarm for 6:45 am',/^06:45$/],['ξύπνα με στις 7',/^(?:07|19):00$/],['βάλε ξυπνητήρι για τις 7:30',/^(?:07|19):30$/]]){
    const intent=interpretRequest(text);
    assert.equal(intent.type,'timer',text+' => '+JSON.stringify(intent));
    assert.ok(intent.seconds>=1&&intent.seconds<=86400,text);
    const m=/^(?:Alarm|Ξυπνητήρι) \((\d\d:\d\d)\)$/.exec(intent.label);assert.ok(m,text+' label '+intent.label);assert.match(m[1],clock,text);
  }
  // A time Talby can't read asks again instead of guessing.
  for(const text of ['set an alarm for banana','wake me up at 25:00','wake me up at 7 maybe']){
    const intent=interpretRequest(text);
    assert.equal(intent.type,'clarify',text+' => '+JSON.stringify(intent));
    assert.equal(intent.clarification?.kind,'timer',text);
  }
});

test('a fractional timer inside a multi-step request stays one exact timer step',()=>{
  assert.deepEqual(interpretRequest('set a timer for an hour and a half and open spotify'),{type:'plan',steps:[{type:'timer',seconds:5400},{type:'app',target:'spotify'}]});
  assert.deepEqual(interpretRequest('χρονόμετρο δύο ώρες και μισή και άνοιξε το spotify'),{type:'plan',steps:[{type:'timer',seconds:9000},{type:'app',target:'spotify'}]});
  // Unreadable length plus another action: nothing runs (question or blocked workflow).
  assert.ok(['clarify','blocked'].includes(interpretRequest('set a timer for an hour and a bit and open spotify').type));
});
