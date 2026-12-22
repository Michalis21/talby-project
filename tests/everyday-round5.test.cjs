'use strict';
// Round 5: everyday phrasings that used to fall through to the slower AI path or asked the wrong question.
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validatePlanStep}=require('../src/core/intent.cjs');
const {parseClockAlarm}=require('../src/core/everyday-commands.cjs');
const {controlTimer,remaining}=require('../src/core/timers.cjs');
const {actionContract}=require('../src/core/action-registry.cjs');
const route=t=>interpretRequest(t);

test('clock alarms: next occurrence, tomorrow, just after midnight, and the 24-hour limit',()=>{
  const evening=new Date(2026,10,29,23,0);
  assert.deepEqual(parseClockAlarm('for 7 am',false,evening),{type:'timer',seconds:8*3600,label:'Alarm (07:00)'});
  assert.deepEqual(parseClockAlarm('at 6:30 tomorrow',false,evening),{type:'timer',seconds:7.5*3600,label:'Alarm (06:30)'});
  assert.deepEqual(parseClockAlarm('tomorrow morning at 8',false,evening),{type:'timer',seconds:9*3600,label:'Alarm (08:00)'});
  assert.deepEqual(parseClockAlarm('στις 7 το πρωι',true,evening),{type:'timer',seconds:8*3600,label:'Ξυπνητήρι (07:00)'});
  const lateNight=new Date(2026,10,30,0,30);
  assert.equal(parseClockAlarm('tomorrow at 7',false,lateNight).seconds,6.5*3600,'after midnight, tomorrow means the coming morning');
  const morning=new Date(2026,10,29,10,0);
  assert.deepEqual(parseClockAlarm('tomorrow at 11',false,morning),{type:'timer',seconds:25*3600,label:'Alarm (11:00)'},'tomorrow is allowed past 24 hours');
  assert.equal(parseClockAlarm('at 7',false,morning).label,'Alarm (19:00)','a bare hour picks the next of 07:00 and 19:00');
  assert.equal(parseClockAlarm('for banana',false,morning),null);
});

test('alarm phrasings route to a local alarm timer',()=>{
  for(const t of ['set an alarm for 7 am','wake me up at 7','alarm at 7 in the morning','βάλε ξυπνητήρι στις 7 το πρωί','ξύπνα με στις 7']){
    const r=route(t);assert.equal(r.type,'timer',t);assert.match(r.label,/^(?:Alarm|Ξυπνητήρι) \(\d\d:\d\d\)$/,t);
  }
  // "tomorrow at 6" is more than 24 hours away between 04:00 and 06:00; then Talby says so instead of guessing.
  for(const t of ['wake me up tomorrow at 6','set an alarm for tomorrow at 6']){
    const r=route(t);assert.ok(r.type==='timer'&&/^Alarm \(06:00\)$/.test(r.label)||r.type==='clarify'&&/Before dawn, “tomorrow” could mean this morning\. For 06:00 this morning/.test(r.message),t+' '+JSON.stringify(r));
  }
  assert.deepEqual(route('ξύπνα με σε 10 λεπτά'),{type:'timer',seconds:600,label:'Ξυπνητήρι'});
  assert.deepEqual(route('snooze'),{type:'timer',seconds:300,label:'Snoozed alarm'});
  const ask=route('set an alarm');assert.equal(ask.type,'clarify');assert.equal(ask.clarification.slots.alarm,true);
});

test('timer control by voice, and timer words never ask which music player',()=>{
  assert.deepEqual(route('pause the timer'),{type:'timer-control',op:'pause'});
  assert.deepEqual(route('resume my timer'),{type:'timer-control',op:'resume'});
  assert.deepEqual(route('add 5 minutes to the timer'),{type:'timer-control',op:'extend',minutes:5});
  assert.deepEqual(route('add 1 hour to my alarm'),{type:'timer-control',op:'extend',minutes:60});
  assert.deepEqual(route('give me 10 more minutes'),{type:'timer-control',op:'extend',minutes:10});
  assert.deepEqual(route('πάγωσε το χρονόμετρο'),{type:'timer-control',op:'pause'});
  assert.deepEqual(route('πρόσθεσε 5 λεπτά στο χρονόμετρο'),{type:'timer-control',op:'extend',minutes:5});
  assert.equal(route('add 500 minutes to the timer').type,'clarify');
  assert.deepEqual(route('pause'),{type:'media',key:'pause'});
  assert.equal(route('stop the timer').type,'timer-cancel');
  for(const t of ['pause the stopwatch timer','skip the reminder','play the alarm'])assert.notEqual(route(t).clarification?.kind,'player',t);
});

test('timer-control steps validate strictly and have a contract',()=>{
  assert.deepEqual(validatePlanStep({type:'timer-control',op:'pause'}),{type:'timer-control',op:'pause'});
  assert.deepEqual(validatePlanStep({type:'timer-control',op:'extend',minutes:3}),{type:'timer-control',op:'extend',minutes:3});
  for(const bad of [{type:'timer-control',op:'extend'},{type:'timer-control',op:'extend',minutes:0},{type:'timer-control',op:'pause',minutes:2},{type:'timer-control',op:'cancel'},{type:'timer-control',op:'pause',id:'x'}])
    assert.throws(()=>{const v=validatePlanStep(bad);if(!v||v.type!=='timer-control')throw new Error('rejected');if(JSON.stringify(v)!==JSON.stringify(bad))throw new Error('changed');},JSON.stringify(bad));
  const c=actionContract('timer-control');assert.ok(c);assert.equal(c.risk,'low');
});

test('controlTimer adds whole minutes and keeps the 24-hour limit',()=>{
  const now=1000000;
  const running=[{id:'a',due:now+60000,seconds:60,fired:false}];
  const out=controlTimer(running.map(t=>({...t})),{id:'a',action:'extend',minutes:5},now);
  assert.equal(remaining(out[0],now),6*60000);
  const paused=[{id:'b',paused:true,remainingMs:30000,due:0,seconds:60,fired:false}];
  assert.equal(remaining(controlTimer(paused.map(t=>({...t})),{id:'b',action:'extend',minutes:2},now)[0],now),150000);
  assert.equal(remaining(controlTimer(running.map(t=>({...t})),{id:'a',action:'extend'},now)[0],now),120000,'the Timers button still adds one minute');
  assert.throws(()=>controlTimer(running.map(t=>({...t})),{id:'a',action:'extend',minutes:241},now));
  assert.throws(()=>controlTimer([{id:'c',due:now+86000000,seconds:86000,fired:false}],{id:'c',action:'extend',minutes:30},now));
});

test('volume and brightness in everyday amounts',()=>{
  const sys=t=>{const r=route(t);return r.type==='system'?[r.control,r.level??r.step??null]:r.type;};
  assert.deepEqual(sys('volume to max'),['volume-set',100]);
  assert.deepEqual(sys('max volume'),['volume-set',100]);
  assert.deepEqual(sys('turn the volume all the way up'),['volume-set',100]);
  assert.deepEqual(sys('turn the volume all the way down'),['volume-set',0]);
  assert.deepEqual(sys('set volume to half'),['volume-set',50]);
  assert.deepEqual(sys('turn it down a bit'),['volume-down',5]);
  assert.deepEqual(sys('a little louder'),['volume-up',5]);
  assert.deepEqual(sys('much louder'),['volume-up',20]);
  assert.deepEqual(sys('make the screen darker'),['brightness-down',null]);
  assert.deepEqual(sys('turn brightness all the way up'),['brightness-set',100]);
  assert.deepEqual(sys('full brightness'),['brightness-set',100]);
  assert.deepEqual(sys('is my laptop charging'),['battery',null]);
  assert.deepEqual(sys('set volume to 40'),['volume-set',40]);
  assert.deepEqual(sys('volume up'),['volume-up',null]);
});

test('media, listening, screenshots, folders, shopping and quick answers',()=>{
  assert.deepEqual(route('skip to the next song'),{type:'media',key:'next'});
  assert.deepEqual(route('restart the song'),{type:'media',key:'previous'});
  assert.deepEqual(route('play this song again'),{type:'media',key:'previous'});
  assert.equal(route('i want to listen to coldplay').clarification?.kind,'player');
  assert.equal(route('listen to me').type,'listen');
  assert.deepEqual(route('snip the screen'),{type:'screenshot',target:'screen'});
  assert.deepEqual(route('show me my pictures'),{type:'known-folder',folder:'pictures'});
  assert.deepEqual(route('show me my photos'),{type:'known-folder',folder:'pictures'});
  assert.deepEqual(route('δείξε μου τα έγγραφά μου'),{type:'known-folder',folder:'documents'});
  assert.equal(route('show me pictures of cats').site,'images');
  assert.equal(route('open photos').type,'start-app');
  assert.deepEqual(route('add eggs to my shopping list'),{type:'task',op:'add',title:'Buy eggs'});
  assert.deepEqual(route('add buy bread to the grocery list'),{type:'task',op:'add',title:'buy bread'});
  assert.deepEqual(route('πρόσθεσε γάλα στη λίστα για ψώνια'),{type:'task',op:'add',title:'Ψώνια: γάλα'});
  assert.deepEqual(route('πρόσθεσε γάλα στη λίστα'),{type:'task',op:'add',title:'γάλα'});
  assert.deepEqual(route('start a new email'),{type:'start-app',name:'email'});
  assert.match(route('what day is it').result,/^Today is /);
  assert.equal(route('how many ounces in a pound').result,'1 pound = 16 ounces');
  assert.equal(route('square root of 144').result,'√144 = 12');
  assert.equal(route('cube root of 27').result,'∛27 = 3');
  assert.match(route('square root of -4').result,/no real square root/);
});
