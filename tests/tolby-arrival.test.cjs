'use strict';
const test=require('node:test'),assert=require('node:assert');
const a=require('../src/core/tolby-arrival.cjs');
const at=(h,d=21)=>new Date(2026,11,d,h,5);
test('arrival offers once a morning, only when Tolby may suggest',()=>{
  assert.equal(a.shouldOffer({now:at(8),level:'suggest'}),true);
  assert.equal(a.shouldOffer({now:at(8),level:'observe'}),false);
  assert.equal(a.shouldOffer({now:at(8),level:'suggest',lastDay:a.dayKey(at(8))}),false);
  assert.equal(a.shouldOffer({now:at(8,22),level:'suggest',lastDay:a.dayKey(at(8,21))}),true);
  assert.equal(a.shouldOffer({now:at(3),level:'execute'}),false);assert.equal(a.shouldOffer({now:at(13),level:'execute'}),false);
  assert.equal(a.shouldOffer({now:at(8),level:'suggest',off:true}),false);assert.equal(a.shouldOffer({now:at(8),level:'suggest',briefToday:true}),false);
});
test('the offer runs the real brief command; controls parse with the name',()=>{
  const o=a.offerFor('Tolby',at(8));assert.match(o.text,/^Good morning/);
  assert.equal(require('../src/core/intent.cjs').parseIntent(o.say).topic,'tolby-brief');
  assert.equal(a.parseArrival('Tolby, stop saying hello in the morning').off,true);
  assert.equal(a.parseArrival('Tolby, turn on the morning hello').off,false);
  assert.equal(a.parseArrival('stop saying hello'),null);
});
test('the morning-hello controls reach Tolby through the normal parser',()=>{
  const p=require('../src/core/intent.cjs').parseIntent;
  assert.equal(p('Tolby, stop saying hello in the morning').topic,'tolby-arrival');assert.equal(p('Tolby, turn on the morning hello').topic,'tolby-arrival');
});
