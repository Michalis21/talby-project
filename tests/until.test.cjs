'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {mayRunLater}=require('../src/core/later.cjs');
const {cleanRules,untilMessage}=require('../src/core/rules.cjs');
const read=t=>interpretRequest(t);

test('until something happens: now, and one rule that puts it back',()=>{
  for(const [said,control,on,back] of [['Mute until the timer ends','mute','timer','Unmute the sound'],['Keep my PC awake until the download finishes','keep-awake','download','Let my PC sleep'],['Turn off Wi-Fi till I unlock my PC','wifi-settings','unlock','Turn on Wi-Fi'],['Turn on dark mode until the battery is full','dark-mode','battery-full','Turn off dark mode']]){
    const a=read(said);assert.deepEqual([a.topic,a.op,a.now.control,a.rule.on,a.rule.run,a.rule.every],['rules','add',control,on,back,false],said);
    assert.equal(cleanRules([{id:'x',...a.rule}]).length,1,said);
    // What puts it back is read again when the time comes, so it must be something that may run alone.
    assert.equal(mayRunLater(read(back)),true,back);
  }
  const zoom=read('Pause the music until Zoom closes');assert.deepEqual([zoom.now.key,zoom.rule.on,zoom.rule.app],['pause','app-close','Zoom']);
});
test('until a time: the same, with a timer',()=>{
  // The same time an alarm would get, whatever the clock says while this test runs.
  const near=(x,y)=>assert.ok(Math.abs(x-y)<=2,`${x} and ${y}`);
  const a=read('Mute until 6pm');assert.deepEqual([a.type,a.steps[0].control,a.steps[1].run,a.steps[1].back],['plan','mute','Unmute the sound',true]);near(a.steps[1].seconds,read('Set an alarm for 6pm').seconds);
  const at=new Date(Date.now()+90*60000),awake=read(`Keep the screen on until ${at.getHours()}:${String(at.getMinutes()).padStart(2,'0')}`);
  assert.equal(awake.control,'keep-awake');near(awake.minutes,90);
});
test('what has no way back, or means something else, is not promised',()=>{
  assert.notEqual(read('Open Spotify until the timer ends').topic,'rules');
  assert.notEqual(read('Close Chrome until the timer ends').topic,'rules');
  assert.equal(read('How long until 5pm?').type,'calculation');
  assert.equal(mayRunLater({type:'system',control:'keep-awake',minutes:60}),false);
});
test('the answer says both halves, without the hint to undo it by hand',()=>{
  assert.equal(untilMessage('Muted. Say “Unmute” to hear sound again.',{on:'timer',run:'Unmute the sound'}),'Muted. When the timer ends, I’ll unmute the sound.');
  assert.match(untilMessage('x',{on:'download',run:'Let my PC sleep'}),/^Your PC and screen stay awake\. When the download finishes, I’ll let them sleep again, or after 12 hours/);
});
