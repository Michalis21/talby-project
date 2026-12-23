'use strict';
// People breathe in the middle of a sentence and the recognizer writes it down. The request must stay the same.
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
// The clock is held still at midday: two readings a millisecond apart could differ by a second (seen on CI).
const now=new Date(2026,11,23,12,0,0).getTime();
test.mock.timers.enable({apis:['Date'],now});
const read=text=>{const {original,...intent}=interpretRequest(text,{now});return JSON.stringify(intent,(key,value)=>typeof value==='number'&&value>1e11?0:typeof value==='string'?value.toLowerCase().replace(/[.!?]+$/,''):value);};

for(const [paused,plain] of [
  ['Open, Notepad.','open notepad'],['Open... Notepad.','open notepad'],['Open. Notepad.','open notepad'],
  ['Turn down... Spotify.','turn down spotify'],['Lock my, computer.','lock my computer'],['Turn down. Spotify.','turn down spotify'],
  ['What time, is it?','what time is it'],['Set an alarm, for seven.','set an alarm for seven'],
  ['Close chrome and... open the calculator.','close chrome and open the calculator'],
  ['Remind me, to call the dentist tomorrow at nine.','remind me to call the dentist tomorrow at nine'],
  ['Search YouTube... for lofi.','search youtube for lofi'],['Go to youtube, dot com.','go to youtube dot com'],
  ['Snap chrome, to the left.','snap chrome to the left'],['Show my... downloads.','show my downloads'],
])test(`“${paused}” is “${plain}”`,()=>assert.equal(read(paused),read(plain)));

test('commas and dots that carry meaning stay',()=>{
  assert.equal(interpretRequest('type wait... what',{now}).text,'wait... what');
  assert.equal(interpretRequest('add milk, eggs and bread to my shopping list',{now}).title,'Buy milk, eggs and bread');
  assert.equal(interpretRequest('set a timer for ten minutes, no, make it fifteen',{now}).seconds,900);
  for(const chat of ['what do you think, is it good?','I love Rome, the food is great'])
    assert.deepEqual(interpretRequest(chat,{now}),{type:'ai',text:chat});
});
