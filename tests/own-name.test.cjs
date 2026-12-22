const test=require('node:test'),assert=require('node:assert/strict');
const {ownName}=require('../src/core/own-name.cjs'),{interpretRequest:i}=require('../src/core/request-routing.cjs');
test('Talby spells its own name right when speech recognition does not',()=>{
  assert.equal(ownName('Type hello from Talbi.'),'Type hello from Talby.');
  assert.equal(ownName('Tolby, what did I miss?'),'Tolby, what did I miss?');
  assert.equal(ownName('Email Karim Talbi',['Karim Talbi']),'Email Karim Talbi');
  assert.equal(ownName(undefined),undefined);
});
test('a reminder for a clock time never rings before it',t=>{
  for(const ms of [1,499,500,999]){t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,11,22,6,28,0)+ms});
    const r=i('Remind me to call the dentist tomorrow at 9.');assert.ok(new Date(Date.now()+r.seconds*1000).getMinutes()===0,String(ms));t.mock.timers.reset();}
});
