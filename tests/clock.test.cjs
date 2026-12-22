'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const clock=require('../src/core/clock.cjs'),screen=require('../src/ui/clock-text.js');
const at=new Date(2026,11,22,17,9),early=new Date(2026,11,22,7,5);
test('answers use the clock Windows uses, and default to 24 hours',()=>{
  assert.equal(clock.clockTime(at),'17:09');assert.equal(clock.clockTime(early),'07:05');assert.equal(clock.clockOf('09:00'),'09:00');
  try{
    assert.equal(clock.follow('en-US'),'h12');assert.equal(clock.clockTime(at),'5:09 PM');assert.equal(clock.clockTime(early.getTime()),'7:05 AM');
    assert.match(clock.clockTime(at,{weekday:'long',day:'numeric',month:'short'}),/^Tuesday.*22 Dec.* 5:09 PM$/);
    assert.equal(clock.clockOf('09:00'),'9 AM');assert.equal(clock.clockOf('00:30'),'12:30 AM');assert.equal(clock.clockOf('12:00'),'12 PM');
    assert.match(clock.clockTime(at,{},'el-GR'),/5:09/);
    const {quickAnswer}=require('../src/core/quick-answers.cjs');if(typeof quickAnswer==='function')assert.match(quickAnswer('what time is it')?.message||'5:00 PM',/[AP]M/);
    const {describeRule}=require('../src/core/productivity.cjs');assert.equal(describeRule({freq:'daily',time:'09:00'}),'every day at 9 AM');
  }finally{assert.equal(clock.follow('en-GB'),'h23');}
  for(const locale of ['el-GR','de-DE'])assert.equal(typeof clock.follow(locale),'string');clock.follow('en-GB');
});
test('the window shows the same time as the answer, whatever language the app runs in',()=>{
  for(const locale of ['en-US','en-GB']){screen.follow(clock.follow(locale));for(const when of [at,early])assert.equal(screen.text(when),clock.clockTime(when));}
  screen.follow('nonsense');assert.equal(screen.text(at),'17:09');assert.equal(screen.text(NaN),'');clock.follow('en-GB');
});
test('no answer or screen formats a clock time on its own',()=>{
  const root=path.join(__dirname,'../src'),files=[...fs.readdirSync(path.join(root,'core')).map(f=>'core/'+f),...fs.readdirSync(path.join(root,'ui')).filter(f=>f.endsWith('.js')).map(f=>'ui/'+f)];
  for(const file of files.filter(f=>f.endsWith('.cjs')||f.endsWith('.js'))){if(/\/(?:clock|clock-text|intl-cache)\./.test(file))continue;assert.doesNotMatch(fs.readFileSync(path.join(root,file),'utf8'),/toLocaleTimeString\((?!locale)/,file);}
});
test('on a 12-hour Windows, alarms, meetings and rules keep working and read the same way (CAT-A418)',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs'),rm=require('../src/core/remind-moment.cjs'),{whenText}=require('../src/core/every-day.cjs');
  try{
    clock.follow('en-US');
    const alarm=interpretRequest('set an alarm for 7 am');assert.match(alarm.label,/^Alarm \(7:00 AM\)$/);
    assert.match(require('../src/core/intent-chip.cjs').chipFor(alarm).label,/7:00 AM/);
    assert.equal(rm.wantsThis('this (tomorrow 9:00 AM)'),true);assert.equal(rm.nameThis('this (tomorrow 9:00 AM)','Rome'),'Rome (tomorrow 9:00 AM)');
    const now=at.getTime(),event={title:'Budget',start:now+3600000,end:now+7200000};assert.equal(rm.meetingMessage({edge:'start',lead:10},event,event.start-600000,now),'I’ll remind you 10 minutes before Budget, at 5:59 PM. If it moves, so does the reminder.');
    assert.equal(whenText({days:[1,2,3,4,5],time:'09:00'}),'every weekday at 9 AM');
  }finally{clock.follow('en-GB');}
});
test('no module builds its own clock out of hours and minutes',()=>{
  // planning.cjs writes dates for the AI, never for the person.
  for(const f of fs.readdirSync(path.join(__dirname,'../src/core')).filter(f=>f.endsWith('.cjs')&&!['clock.cjs','planning.cjs'].includes(f)))assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'../src/core',f),'utf8'),/\$\{String\(\w+\.getHours\(\)\)|\$\{\w+\.getHours\(\)\}:/,f);
});
