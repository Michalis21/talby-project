'use strict';
// B1: people change their mind mid-sentence ("10, no, 15"). Only the correction runs (Wispr Flow
// "backtrack" does this for dictation; Talby does it for actions too, on the PC).
const test=require('node:test');const assert=require('node:assert');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const run=q=>interpretRequest(q);
test('numbers: the corrected number wins, units kept or replaced',()=>{
  assert.deepStrictEqual(run('Set a timer for 10, no, 15 minutes'),{type:'timer',seconds:900});
  assert.deepStrictEqual(run('Set a timer for 10 minutes, no, 15'),{type:'timer',seconds:900});
  assert.deepStrictEqual(run('set a timer for ten, sorry, fifteen minutes'),{type:'timer',seconds:900});
  assert.deepStrictEqual(run('Set a timer for 5 minutes actually 10'),{type:'timer',seconds:600});
  assert.strictEqual(run('Set volume to 30, no, 50').level,50);
  assert.deepStrictEqual(run('Remind me in 10, no, 15 minutes to stretch'),{type:'timer',seconds:900,label:'stretch'});
});
test('clock times: the task survives the correction',()=>{
  for(const q of ['Remind me at 5, no, 6 to call Mom','Remind me at 5 to call Mom, no, 6']){const r=run(q);assert.strictEqual(r.type,'timer');assert.match(r.label,/^call Mom \(.*(?:18|06):00\)$/i);}
  assert.match(run('Set an alarm for 7 actually 7:30').label,/19:30|07:30/);
});
test('words: swaps the object, keeps the verb, never makes a plan',()=>{
  assert.deepStrictEqual(run('Open Spotify, no, Chrome'),{type:'app',target:'chrome'});
  assert.deepStrictEqual(run('open spotify no wait open chrome'),{type:'app',target:'chrome'});
  assert.deepStrictEqual(run('Turn the volume up, no, down'),{type:'system',control:'volume-down'});
});
test('ordinary sentences with "no" are left alone',()=>{
  assert.strictEqual(run('tell me a story with no dragons').type,'ai');
  assert.notStrictEqual(run('open spotify no ads').name,'ads');
  assert.strictEqual(run('Open Notepad and Chrome').type,'plan');
});
