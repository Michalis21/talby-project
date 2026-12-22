'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {chipFor,liveChip,duration}=require('../src/core/intent-chip.cjs');
const {diffWords,stableWords,GLYPHS}=require('../src/ui/pill-live.js');

test('The live chip names what Talby understood so far, and nothing for AI requests or half sentences',()=>{
  assert.deepEqual(liveChip('set a timer for 10 minutes'),{icon:'timer',label:'Timer · 10 min'});
  assert.deepEqual(liveChip('remind me in 5 minutes to call mom'),{icon:'timer',label:'Reminder · 5 min: call mom'});
  assert.deepEqual(liveChip('set an alarm for 7am'),{icon:'alarm',label:'Alarm · 07:00'});
  assert.deepEqual(liveChip('open spotify'),{icon:'open',label:'Open Spotify'});
  assert.deepEqual(liveChip('turn off caps lock'),{icon:'system',label:'Turn Caps Lock off'});
  assert.deepEqual(liveChip('next song'),{icon:'media',label:'Next track'});
  assert.deepEqual(liveChip('add buy milk to my shopping list'),{icon:'list',label:'Add “buy milk”'});
  assert.equal(liveChip('What’s 15% of 80').label,'15% of 80 is 12.');
  // Chance is drawn once, at the end: the pill never shows a result that the answer then contradicts.
  for(const t of ['flip a coin','roll two dice','pick a number between 1 and 10','pick one: tea, coffee'])assert.deepEqual(liveChip(t),{icon:'answer',label:'Ready when you are'},t);
  for(const t of ['write a poem about cats','open','set a timer','','x'.repeat(300)])assert.equal(liveChip(t),null,t);
  assert.equal(chipFor({type:'ai',text:'x'}),null);assert.equal(chipFor(null),null);
  assert.ok(chipFor({type:'search',query:'a very long search query about many different things'}).label.length<=36);
  assert.equal(duration(45),'45 s');assert.equal(duration(5400),'1 h 30 min');assert.equal(duration(7200),'2 h');
  for(const t of ['set a timer for 10 minutes','open spotify','turn the volume up'])assert.ok(GLYPHS[liveChip(t).icon],t);
});

test('Live words are diffed so unchanged words stay put and only new or corrected words animate',()=>{
  assert.deepEqual(diffWords(['set','a'],['set','a','timer']).ops.map(o=>o.op),['keep','keep','enter']);
  assert.deepEqual(diffWords(['set','a','time'],['set','a','timer','for']).ops.map(o=>o.op),['keep','keep','swap','enter']);
  assert.deepEqual(diffWords(['open','Spotify'],['open','spotify.']).ops.map(o=>o.op),['keep','respell']);
  assert.equal(diffWords(['a','b','c'],['a']).remove,2);
  assert.equal(stableWords(['set','a','timer','for'],'set a timer'.length),3);
  assert.equal(stableWords(['set','a','timer'],0),0);
  assert.equal(stableWords(['set','a','timer'],5),2);
});
