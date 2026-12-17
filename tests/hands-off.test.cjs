const test=require('node:test'),assert=require('node:assert/strict');
const {HandsOff}=require('../src/core/hands-off.cjs');
test('moving the mouse far, twice in a row, is a takeover; a flicker or a small nudge is not',()=>{
  const h=new HandsOff();assert.equal(h.sample({x:100,y:100}),null);
  assert.equal(h.sample({x:400,y:100}),null,'one far sample alone is a flicker');assert.equal(h.sample({x:110,y:105}),null,'back near the start resets');
  assert.equal(h.sample({x:150,y:100}),null,'a small nudge');assert.equal(h.sample({x:400,y:300}),null);assert.equal(h.sample({x:500,y:300}),'takeover');
  assert.equal(h.sample({x:505,y:300}),null,'after a takeover the new place is the baseline');
});
test('a click Talby made itself resets the baseline instead of counting as a takeover',()=>{
  const h=new HandsOff();h.sample({x:0,y:0});h.ack({x:900,y:500});assert.equal(h.sample({x:900,y:500}),null);assert.equal(h.sample({x:905,y:500}),null);
});
test('Escape twice within 0.9 s stops; once, or too slowly, only warns',()=>{
  let t=1000;const h=new HandsOff({now:()=>t});assert.equal(h.escape(),'warn');t+=400;assert.equal(h.escape(),'stop');
  t+=100;assert.equal(h.escape(),'warn');t+=2000;assert.equal(h.escape(),'warn');
});
