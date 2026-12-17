'use strict';
const test=require('node:test'),assert=require('node:assert');
const h=require('../src/core/habits.cjs');
const at=(d,hr)=>new Date(2026,11,d,hr,5).getTime();
test('a weekday habit is offered at its hour, once a day, only when not yet opened',()=>{
  let s={};for(const d of [7,8,9,10,11])s=h.record(s,'spotify',at(d,9)); // Mon-Fri 9
  const now=at(14,9); // Monday
  const f=h.due(s,now);assert.equal(f.length,1);assert.equal(f[0].app,'spotify');assert.equal(f[0].hour,9);
  assert.deepEqual(h.due(s,at(14,11)),[]);                          // wrong hour
  assert.deepEqual(h.due(s,now,new Set(['spotify:2026-12-14'])),[]);  // told already
  assert.deepEqual(h.due(h.record(s,'spotify',at(14,8)),now),[]);   // already opened today
  assert.deepEqual(h.due(s,at(12,9)),[]);                            // Saturday is a different kind of day
});
test('three days is not a habit; bad keys and old days are dropped',()=>{
  let s={};for(const d of [8,9,10])s=h.record(s,'spotify',at(d,9));
  assert.deepEqual(h.due(s,at(14,9)),[]);
  assert.deepEqual(h.clean({'../x':{'2026-12-10':9},spotify:{'2020-01-01':9,'2026-12-10':99}},at(14,9)),{});
});
test('habit controls parse: forget, off, on; need the Tolby name',()=>{
  const {parseHabits}=h;
  assert.equal(parseHabits('Tolby, forget my habits').op,'forget');
  assert.equal(parseHabits('Tolby, stop suggesting apps').op,'off');
  assert.equal(parseHabits('Tolby, suggest apps again').op,'on');
  assert.equal(parseHabits('forget my habits'),null);
});
