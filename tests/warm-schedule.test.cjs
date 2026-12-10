'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {record,shouldWarm,describe,clean}=require('../src/core/warm-schedule.cjs');
const at=(d,h,m=0)=>new Date(2026,11,d,h,m).getTime(); // Dec 2026: 7–11 Mon–Fri, 12–13 weekend, 14 Monday

test('a weekday habit warms the AI a few minutes before, and only then',()=>{
  let times=[];for(const d of [7,8,9])times=record(times,at(d,8,40));
  assert.equal(shouldWarm(times,at(10,8,28)),true,'08:31 is in the 08:30 slot where you asked 3 days');
  assert.equal(shouldWarm(times,at(10,7,0)),false);
  assert.equal(shouldWarm(times,at(12,8,28)),false,'a weekend is not a weekday habit');
  assert.match(describe(times,at(10,9)),/around 08:30 on weekdays/);
});

test('two days is not yet a habit; old and future times are dropped; one record per 10 minutes',()=>{
  let times=[];for(const d of [7,8])times=record(times,at(d,8,40));
  assert.equal(shouldWarm(times,at(10,8,28)),false);assert.equal(describe(times,at(10,9)),'');
  assert.equal(record([at(9,8,0)],at(9,8,5)).length,1);
  assert.deepEqual(clean([at(1,8),at(30,8),NaN,'x'],at(25,9)),[]);
  assert.equal(clean(Array.from({length:500},(_,i)=>at(24,0)+i*60000),at(25,9)).length,200);
});

test('today’s own questions don’t count toward the habit',()=>{
  const times=[at(10,8,31),at(10,8,45),at(10,8,55)];
  assert.equal(shouldWarm(times,at(10,8,28)),false);
});
