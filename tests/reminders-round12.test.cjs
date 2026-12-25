'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest:route}=require('../src/core/request-routing.cjs');
const {parseClockReminder}=require('../src/core/everyday-commands.cjs');
const {parseTaskCommand}=require('../src/core/productivity.cjs');
const at=(h,m=0)=>new Date(2026,10,30,h,m);

test('"tonight at 8" rings at 20:00, and "tonight at 12:30" just after midnight',()=>{
  const a=parseClockReminder('remind me tonight at 8 to take pills',at(14));
  assert.equal(a.label,'take pills (20:00)');assert.equal(a.seconds,6*3600);
  assert.equal(parseClockReminder('remind me at 7 tonight to cook',at(14)).label,'cook (19:00)');
  assert.equal(parseClockReminder('remind me tonight at 12:30 to sleep',at(14)).label,'sleep (00:30)');
  assert.equal(parseClockReminder('remind me tonight at 9 am to x',at(14)).label,'x (tomorrow 09:00)');
});

test('a day word after the time still counts: "at 4 tomorrow" is not today',()=>{
  const a=parseClockReminder('remind me at 4 pm tomorrow to call the bank',at(18));
  assert.equal(a.seconds,22*3600);assert.equal(a.label,'call the bank (tomorrow 16:00)');
  // 26 hours ahead: reminders at a time reach into tomorrow, so it is set, not refused.
  const b=parseClockReminder('remind me at 4 pm tomorrow to call the bank',at(14));
  assert.equal(b.seconds,26*3600);assert.equal(b.label,'call the bank (tomorrow 16:00)');
});

test('a reminder with a time but no task still rings, labelled Reminder',()=>{
  const a=parseClockReminder('remind me at 6 pm',at(14));assert.equal(a.type,'timer');assert.equal(a.label,'Reminder (18:00)');
  assert.equal(route('set a reminder for 6 pm').label.startsWith('Reminder ('),true);
});

test('reminders past a week say so and offer a dated task phrasing that Talby reads',(t)=>{t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,16,14,0,0).getTime()});
  for(const text of ['remind me in 9 days to renew','remind me in two weeks at 10 am to renew']){
    const r=route(text);assert.equal(r.type,'clarify');assert.match(r.message,/within the next week/);
    const offer=r.message.match(/Say “(.+?)”/);assert.ok(offer,text);
    const step=route(offer[1]);assert.equal(step.type,'task');assert.ok(step.due,offer[1]);
  }
  // No time given: 9 AM by default instead of another question; a bare "tomorrow" still asks.
  assert.match(route('remind me tomorrow to call the bank').label,/tomorrow 09:00/);
  assert.match(route('remind me tomorrow').message,/What time tomorrow/);
  assert.match(route('remind me to call mom').message,/When should I remind you/);
  assert.equal(route('remind me to buy a sunday paper in 10 minutes').seconds,600);
});

test('tasks read a trailing date phrase without a connector, and leave ordinary words alone',()=>{
  const now=at(10);
  assert.deepEqual(parseTaskCommand('add a task to email sara next monday',now),{type:'task',op:'add',title:'email sara',due:'2026-12-07'});
  assert.deepEqual(parseTaskCommand('add task renew in 3 days',now),{type:'task',op:'add',title:'renew',due:'2026-12-03'});
  assert.deepEqual(parseTaskCommand('add task read this book',now),{type:'task',op:'add',title:'read this book'});
  assert.deepEqual(parseTaskCommand('add task finish the next chapter',now),{type:'task',op:'add',title:'finish the next chapter'});
});

test('before dawn, a "tomorrow" time more than 24 hours away names the time Talby can set today',()=>{
  const {parseClockAlarm}=require('../src/core/everyday-commands.cjs');
  const at4=new Date(2026,10,30,4,30);
  assert.match(parseClockAlarm('tomorrow at 6',false,at4).message,/For 06:00 this morning, say “Wake me up at 06:00”/);
  assert.match(parseClockAlarm('for tomorrow at 6',false,at4).message,/For 06:00 this morning/);
  assert.equal(parseClockAlarm('for tomorrow at 6',false,new Date(2026,10,30,20)).label,'Alarm (06:00)');
  assert.match(parseClockReminder('remind me tomorrow at 6 to call the bank',at4).message,/Before dawn, “tomorrow” could mean this morning\. For 06:00 today, say “Remind me at 06:00 to call the bank”/);
});

test('reminders at a time reach into tomorrow; plain timers stay within 24 hours',()=>{
  const {validatePlanStep}=require('../src/core/intent.cjs');
  const day=new Date(2026,11,10,10,0);
  const r=parseClockReminder('remind me tomorrow at 9 to call mom',day);
  assert.deepEqual(r,{type:'timer',seconds:23*3600,label:'call mom (tomorrow 09:00)'});
  const late=parseClockReminder('remind me tomorrow at 11 pm to lock up',new Date(2026,11,10,22,0));
  assert.equal(late.seconds,25*3600);assert.equal(late.label,'lock up (tomorrow 23:00)');
  assert.deepEqual(validatePlanStep(late),late,'a 25-hour labelled reminder is a valid step');
  assert.throws(()=>validatePlanStep({type:'timer',seconds:25*3600}),'an unlabelled 25-hour timer is not');
  assert.match(route('set a timer for 30 hours').message,/24 hours/);
});

test('“Cancel all reminders” is its own action that leaves timers and alarms alone',()=>{
  const {validatePlanStep}=require('../src/core/intent.cjs');
  assert.deepEqual(route('Cancel all reminders'),{type:'timer-cancel',all:true,reminder:true});
  assert.deepEqual(route('cancel my reminder'),{type:'timer-cancel',all:false,reminder:true});
  assert.deepEqual(route('cancel all timers'),{type:'timer-cancel',all:true});
  assert.deepEqual(validatePlanStep({type:'timer-cancel',all:true,reminder:true}),{type:'timer-cancel',all:true,reminder:true});
  assert.throws(()=>validatePlanStep({type:'timer-cancel',all:true,reminder:true,alarm:true}));
  const {chipFor}=(()=>{try{return require('../src/core/intent-chip.cjs');}catch{return {};}})();
  if(typeof chipFor==='function')assert.equal(chipFor({type:'timer-cancel',all:true,reminder:true})?.label,'Cancel all reminders');
});

test('a weekday with a time rings that day, labelled with the day; without a time it is 9 AM, and the answer says so',()=>{
  const thu=new Date(2026,11,10,10,0);
  assert.deepEqual(parseClockReminder('remind me next monday at 10 am to email sara',thu),{type:'timer',seconds:4*86400,label:'email sara (Monday 10:00)'});
  assert.deepEqual(parseClockReminder('remind me on friday at 10 am to pay rent',thu),{type:'timer',seconds:86400,label:'pay rent (tomorrow 10:00)'});
  assert.equal(parseClockReminder('remind me to water the plants on sunday at 6 pm',thu).label,'water the plants (Sunday 18:00)');
  assert.equal(parseClockReminder('remind me at 9 am on thursday to call',thu).seconds,7*86400-3600,'the same weekday means next week');
  assert.equal(parseClockReminder('remind me on friday at 9 am to pay rent',new Date(2026,11,25,6,20)).label,'pay rent (09:00)','said on the day itself, before the time');
  const {validatePlanStep}=require('../src/core/intent.cjs');
  const step=parseClockReminder('remind me on wednesday at 8 pm to call dad',thu);
  assert.ok(step.seconds>6*86400);assert.deepEqual(validatePlanStep(step),step);
  // Like “tomorrow”: the usual time is taken and shown, instead of one more question (CAT-A418).
  const got=route('remind me on friday to pay rent');assert.equal(got.type,'timer');assert.match(got.label,/^pay rent \((?:(?:tomorrow|Friday) )?09:00\)$/);
});
