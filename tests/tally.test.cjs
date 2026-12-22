'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../src/core/tally.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('asking what was done without AI is understood however it is put',()=>{
  for(const text of ['How much did you do without AI?','What have you done for free?','Um, how many things have you done on this PC, please','Show me my free count','how much have you saved me'])
    assert.equal(interpretRequest(text).type,'tally',text);
  for(const text of ['How much did you do yesterday at work','How much is 20% of 80'])assert.notEqual(interpretRequest(text).type,'tally',text);
});
test('only what was finished is counted, by where it was done',()=>{
  assert.equal(T.routeOf('timer'),'pc');assert.equal(T.routeOf('weather'),'web');
  assert.equal(T.routeOf('ai','local'),'device');assert.equal(T.routeOf('ai','openrouter'),'cloud');
  for(const type of ['help','clarify','tally','cancel'])assert.equal(T.routeOf(type),null,type);
});
test('the report adds up, names the cloud honestly and keeps only numbers',()=>{
  const now=Date.parse('2026-12-23T10:00:00Z');let t=null;
  t=T.add(t,'pc',10,now);t=T.add(t,'pc',20,now);t=T.add(t,'device',900,now);
  assert.equal(T.report(t,now),'Today, out of 3 requests:\n• 2 done by Talby itself on this PC, no AI and free, in 15 ms on average.\n• 1 answer from the AI on this PC, free and private.\n• Nothing went to cloud AI.');
  assert.match(T.report(T.add(t,'cloud',1,now),now+3*86400000),/^Since 23 December, out of 4 requests:[\s\S]*1 answer from cloud AI\./);
  assert.match(T.report(null),/haven’t counted anything yet/);
  assert.equal(T.clean({since:'x'}),null);assert.deepEqual(Object.keys(T.clean({...t,words:'secret'})).sort(),['cloud','device','ms','pc','since','web']);
});
