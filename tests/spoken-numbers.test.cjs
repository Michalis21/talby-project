'use strict';
// Numbers said as words: every ten in Greek, "one hundred", "a couple of minutes".
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest:route}=require('../src/core/request-routing.cjs');

test('Greek tens 70 to 100 and the alternative teen spellings are numbers',()=>{
  // "εβδομήντα πέντε λεπτά" used to set a 5-minute timer.
  assert.deepEqual(route('χρονόμετρο εβδομήντα πέντε λεπτά'),{type:'timer',seconds:4500});
  assert.deepEqual(route('βάλε την ένταση στο εβδομήντα πέντε'),{type:'system',control:'volume-set',level:75});
  assert.deepEqual(route('ένταση στο ογδόντα'),{type:'system',control:'volume-set',level:80});
  assert.deepEqual(route('ένταση στο ενενήντα εννιά'),{type:'system',control:'volume-set',level:99});
  assert.deepEqual(route('βάλε την ένταση στο εκατό'),{type:'system',control:'volume-set',level:100});
  assert.deepEqual(route('χρονόμετρο δεκαεφτά λεπτά'),{type:'timer',seconds:1020});
  assert.deepEqual(route('χρονόμετρο δεκαοχτώ λεπτά'),{type:'timer',seconds:1080});
});

test('English hundred and "a couple of"',()=>{
  assert.deepEqual(route('set volume to one hundred'),{type:'system',control:'volume-set',level:100});
  assert.deepEqual(route('set a timer for one hundred seconds'),{type:'timer',seconds:100});
  assert.deepEqual(route('set a timer for a couple of minutes'),{type:'timer',seconds:120});
  assert.deepEqual(route('remind me in a couple of minutes to check'),{type:'timer',seconds:120,label:'check'});
  assert.equal(route('set a timer for a few minutes').type,'clarify');
});

test('compact typed durations',()=>{
  for(const t of ['set a timer for 1h30','set a timer for 1h 30m','set a timer for 1h30 minutes'])assert.deepEqual(route(t),{type:'timer',seconds:5400},t);
  assert.deepEqual(route('set a timer for 25m'),{type:'timer',seconds:1500});
  assert.equal(route('timer 1:30').type,'clarify','1:30 could be minutes or hours, so Talby asks');
});
