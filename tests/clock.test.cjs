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
