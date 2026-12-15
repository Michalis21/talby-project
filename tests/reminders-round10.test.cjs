'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest:route}=require('../src/core/request-routing.cjs');
const {nextOccurrence,describeRule,runRecurring,validateProductivityStep}=require('../src/core/productivity.cjs');
const {parseClockReminder}=require('../src/core/everyday-commands.cjs');

test('hourly reminders parse in English and Greek, 1 to 12 hours',()=>{
  const a=route('remind me every hour to drink water');assert.equal(a.type,'recurring');assert.deepEqual({...a.rule,time:'x'},{freq:'hourly',every:1,time:'x'});assert.equal(a.text,'drink water');
  assert.equal(route('remind me to stretch every 2 hours').rule.every,2);
  assert.equal(route('θύμισέ μου κάθε ώρα να πιω νερό').rule.freq,'hourly');
  assert.equal(route('remind me every 20 hours to x').type,'clarify');
  assert.equal(route('remind me every sunday to review my week').rule.freq,'weekly');
});

test('hourly reminders ring at their minute, only from 08:00 to 22:00',()=>{
  const r={freq:'hourly',every:1,time:'10:17'};const at=(h,m,d=30)=>new Date(2026,10,d,h,m);
  assert.equal(nextOccurrence(r,at(10,30)),at(11,17).getTime());
  assert.equal(nextOccurrence(r,at(3,0)),at(8,17).getTime());
  assert.equal(nextOccurrence(r,at(21,30)),at(8,17,31).getTime());
  assert.equal(nextOccurrence({freq:'hourly',every:3,time:'10:17'},at(11,0)),at(13,17).getTime());
  assert.equal(describeRule({freq:'hourly',every:2,time:'10:00'}),'every 2 hours from 08:00 to 22:00');
  assert.match(runRecurring({type:'recurring',op:'add',text:'drink water',rule:r},{reminders:[],now:at(10,30)}).message,/every hour from 08:00 to 22:00 to drink water/);
  for(const bad of [{freq:'hourly',every:0,time:'10:00'},{freq:'hourly',every:13,time:'10:00'},{freq:'hourly',time:'10:00'},{freq:'hourly',every:1,time:'10:00',weekday:1}])
    assert.throws(()=>validateProductivityStep({type:'recurring',op:'add',text:'x',rule:bad}),JSON.stringify(bad));
});

test('a part of the day becomes a stated time; "set a reminder for" works; tomorrow just after midnight',()=>{
  const evening=new Date(2026,10,29,22,0);
  assert.equal(parseClockReminder('remind me tomorrow morning to call the bank',evening).label,'call the bank (tomorrow 09:00)');
  assert.equal(parseClockReminder('remind me to take my pills tonight',new Date(2026,10,29,10,0)).label,'take my pills (20:00)');
  assert.equal(parseClockReminder('remind me in the evening to call mom',new Date(2026,10,29,10,0)).label,'call mom (19:00)');
  assert.equal(parseClockReminder('remind me tomorrow at 9 to call',new Date(2026,10,30,0,30)).seconds,8.5*3600);
  assert.match(route('set a reminder for 5 pm to leave').label,/^leave \((?:tomorrow )?17:00\)$/);  // after 5 pm today it is tomorrow's 17:00
  assert.deepEqual(route('set a reminder for 10 minutes to check the oven'),{type:'timer',seconds:600,label:'check the oven'});
  assert.equal(route('do i need a jacket').type,'weather');
});
