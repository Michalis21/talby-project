const test=require("node:test"),assert=require("node:assert/strict");

test('no chip while a correction marker is the last word, then the corrected request (CAT-A337)',()=>{
  const {liveChip}=require('../src/core/intent-chip.cjs');
  for(const t of ['open spotify no','set a timer for 10 minutes except','open youtube wait','open spotify όχι','set a timer for 10 minutes and then'])assert.equal(liveChip(t),null,t);
  assert.equal(liveChip('set a timer for 10 minutes').label,'Timer · 10 min');
  assert.equal(liveChip('set a timer for 10 minutes actually 15').label,'Timer · 15 min');
});
