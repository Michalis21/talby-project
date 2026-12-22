'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validateAction,actionReview}=require('../src/core/action-registry.cjs');
const {mayRunLater,putBack,laterMessage,due,missedMessage,LATE_MS}=require('../src/core/later.cjs');
const plan=require('../src/core/early-start.cjs').plan;
const waits=(text,seconds,run)=>{const a=interpretRequest(text);assert.deepEqual({type:a.type,seconds:a.seconds,run:a.run?.toLowerCase(),back:a.back},{type:'timer',seconds,run,back:undefined},text);assert.deepEqual(validateAction(a),a);assert.match(actionReview(a).data,/wait, then/);};

test('a request with a time waits for it',()=>{
  waits('Pause the music in 20 minutes',1200,'pause the music');
  waits('Can you turn off the screen in half an hour, please?',1800,'turn off the screen');
  waits('In ten minutes, open Notepad',600,'open notepad');
  waits('Open YouTube in five minutes',300,'open youtube');
  waits('Lock my computer in an hour and a half',5400,'lock my computer');
  waits('Take a screenshot in 5 seconds',5,'take a screenshot');
  const at=interpretRequest('Turn on dark mode at 8 pm');assert.equal(at.run.toLowerCase(),'turn on dark mode');assert.ok(at.seconds>0&&at.seconds<=86400);
});

test('“for ten minutes” does it now and puts it back',()=>{
  const steps=text=>interpretRequest(text).steps;
  assert.deepEqual(steps('Mute for ten minutes'),[{type:'system',control:'mute'},{type:'timer',seconds:600,label:'Unmute the sound',run:'Unmute the sound',back:true}]);
  assert.deepEqual(steps('Turn off the Wi-Fi for half an hour').map(s=>s.run||s.state),['off','Turn on Wi-Fi']);
  assert.deepEqual(steps('Pause the music for a minute').map(s=>s.run||s.key),['pause','Resume the music']);
  assert.equal(steps('Turn the volume down by 20 for an hour')[1].run,'Turn the volume down by 20%'.replace('down','up'));
  // Everything that puts something back is itself understood, and does the opposite.
  for(const action of [{type:'system',control:'mute'},{type:'media',key:'pause'},{type:'system',control:'brightness-down',step:20},{type:'system',control:'bluetooth-settings',state:'on'},{type:'system',control:'dark-mode',state:'on'}]){
    const back=interpretRequest(putBack(action));assert.ok(mayRunLater(back),putBack(action));assert.notDeepEqual(back,action);}
  assert.equal(putBack({type:'system',control:'volume-set',level:20}),null,'the old level is not known');
});

test('requests that already have a time keep their meaning, and nothing risky is kept for later',()=>{
  for(const [text,type] of [['Set a timer for ten minutes','timer'],['Remind me in ten minutes to mute','timer'],['Wake me at 7','timer'],['Shut down in an hour','power'],['Keep my PC awake for two hours','system'],['Search YouTube for cooking in 10 minutes','search'],['Is it going to rain at 8 pm?','weather'],['What’s the weather at 8 pm','weather']]){
    const a=interpretRequest(text);assert.equal(a.type,type,text);assert.equal(a.run,undefined,text);}
  assert.deepEqual(interpretRequest('Set the volume at 9'),{type:'system',control:'volume-set',level:9});
  const close=interpretRequest('Close Chrome in ten minutes');assert.equal(close.type,'clarify');assert.match(close.message,/Remind me in ten minutes to close Chrome/);
  for(const action of [null,{type:'power',op:'shutdown'},{type:'window',op:'close',app:'chrome'},{type:'ai',text:'x'},{type:'keys',combo:'enter'},{type:'files',op:'move'},{type:'message'},{type:'system',control:'keep-awake',minutes:5},{type:'system',control:'wifi-settings'}])assert.equal(mayRunLater(action),false);
  assert.throws(()=>validateAction({type:'timer',seconds:5,run:'mute'}),/delayed/);
  assert.throws(()=>validateAction({type:'timer',seconds:5,label:'x',back:true}),/delayed/);
  // The early start must not open what was asked for later.
  assert.equal(plan('open youtube in five minutes',{paused:true,interpret:interpretRequest,websites:{youtube:'https://www.youtube.com/'}}),null);
});

test('the answer says when, and a missed time is told instead of made up for',()=>{
  const now=new Date(2026,11,22,15,30);
  assert.equal(laterMessage({label:'Pause the music',seconds:1200},now),'I’ll pause the music in 20 min, at 15:50.');
  assert.equal(laterMessage({label:'Lock my computer',seconds:36000},now),'I’ll lock your computer in 10 h, at 01:30 tomorrow.');
  assert.equal(laterMessage({label:'Take a screenshot',seconds:5},now),'I’ll take a screenshot in 5 s.');
  const timer={label:'Open YouTube',due:now.getTime()};
  assert.equal(due(timer,now.getTime()+LATE_MS),'run');assert.equal(due(timer,now.getTime()+LATE_MS+1),'missed');
  assert.equal(due({...timer,back:true},now.getTime()+1e8),'run','Wi-Fi comes back even after a restart');
  assert.equal(missedMessage(timer),'I didn’t open YouTube at 15:30, because this PC was asleep or Talby was closed.');
});
