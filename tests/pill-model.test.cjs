'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{model,readTask,readTimers,clock}=require('../src/ui/pill-model.js');
const now=1000000,timer={id:'timer-1',seconds:300,due:now+300000},task={version:1,taskId:'task-1',sequence:1,status:'running',kind:'report',message:'Preparing your report',updatedAt:now,step:{current:1,total:3}},focusRequest={id:'focus-1',index:2,expiresAt:now+60000};
test('one action view prioritizes live voice, pending review and focus without losing real timers',()=>{
  const state={timers:[timer],task,voice:{phase:'capturing'},desktop:{focusRequest},browser:{approval:{id:'review-1'}}};
  assert.equal(model(state,now).primary.type,'voice');assert.equal(model(state,now).timers[0].remainingMs,300000);state.voice.phase='wake';assert.equal(model(state,now).primary.type,'approval');delete state.browser.approval;assert.equal(model(state,now).primary.type,'focus');assert.equal(model(state,now+60001).primary.type,'task');delete state.desktop.focusRequest;state.task={...task,status:'completed',kind:'timer'};assert.equal(model(state,now).primary.type,'timer');
});
test('timer projection preserves pause, wall-clock truth, identities and bounds without executing actions',()=>{
  const paused={...timer,id:'paused-1',paused:true,remainingMs:17000},timers=readTimers([paused,timer,timer,{...timer,id:'bad-1',due:Infinity},{...paused,id:'bad-2',remainingMs:NaN}],now+5000);
  assert.equal(timers.length,2);assert.equal(timers[0].id,'timer-1');assert.equal(timers[0].remainingMs,295000);assert.equal(timers[1].remainingMs,17000);assert.equal(readTimers([timer],now-1000)[0].remainingMs,301000);assert.equal(clock(17001),'00:18');assert.equal(clock(3600000),'1:00:00');assert.equal(clock(-1),'00:00');assert.equal(clock(Infinity),'00:00');assert.equal(paused.remainingMs,17000);
});
test('malformed task payloads cannot introduce executable visuals or invalid progress',()=>{
  assert.equal(readTask({...task,step:{current:4,total:3}}),null);assert.equal(readTask({...task,sequence:NaN}),null);assert.equal(readTask({...task,kind:'eval'}),null);assert.equal(readTask({...task,status:'imaginary-success'}),null);const closed=readTask({...task,html:'<script>bad()</script>',url:'javascript:bad()',message:'<b>literal</b>\u0000'});assert.equal(closed.html,undefined);assert.equal(closed.url,undefined);assert.equal(closed.message,'<b>literal</b>');assert.deepEqual(closed.step,{current:1,total:3});
});
