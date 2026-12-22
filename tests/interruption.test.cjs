const test=require('node:test'),assert=require('node:assert/strict');
const {isBargeIn}=require('../src/core/interruption.cjs');
test('bare hold-on phrases are barge-ins, real requests are not',()=>{
  for(const t of ['Hold on','wait.','Talby, one second','okay okay','Enough!','That’s enough','Περίμενε'])assert.ok(isBargeIn(t),t);
  for(const t of ['wait for the download and tell me','hold on to my clipboard','set a timer','what is enough sleep','',null])assert.ok(!isBargeIn(t),String(t));
});
