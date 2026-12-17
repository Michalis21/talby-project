'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseClock,secondsUntil,parseClockReminder}=require('../src/core/everyday-commands.cjs');
// Found while building Tolby (V3): "Remind me at 09:50" said at 15:00 was set for 21:50.
test('a zero-padded 24-hour time keeps its morning hour; a bare "9:50" still picks the next one',()=>{
  const now=new Date(2026,11,15,15,0,0);
  const padded=secondsUntil(parseClock('09:50'),now).target;
  assert.equal(padded.getHours(),9);assert.equal(padded.getDate(),16);
  const bare=secondsUntil(parseClock('9:50'),now).target;
  assert.equal(bare.getHours(),21);assert.equal(bare.getDate(),15);
  assert.equal(secondsUntil(parseClock('07:30'),new Date(2026,11,15,6,0,0)).target.getHours(),7);
  const r=parseClockReminder('remind me at 09:50 to call the bank',now,'Remind me at 09:50 to call the bank');
  if(r&&r.seconds)assert.ok(r.seconds>18*3600,'tomorrow morning, got '+r.seconds);
});
