'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../src/core/tally.cjs'),L=require('../src/core/local-tally.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('asking what was done without AI is understood however it is put',()=>{
  for(const text of ['How much did you do without AI?','What have you done for free?','Um, how many things have you done on this PC, please','Show me my free count','how much have you saved me'])
    assert.equal(interpretRequest(text).type,'tally',text);
  for(const text of ['How much did you do yesterday at work','How much is 20% of 80'])assert.notEqual(interpretRequest(text).type,'tally',text);
});
test('the spoken answer is the Usage panel’s own count, with AI kept apart',()=>{
  const now=Date.parse('2026-12-23T10:00:00Z');let t=null;
  t=L.add(t,'pc',now-86400000);t=L.add(t,'pc',now);t=L.add(t,'web',now);
  assert.equal(T.report(L.summary(t,now)),'This month Talby did 3 things itself, with no AI and no tokens (2 today).\nNothing needed AI.');
  t=L.add(t,'cloud',now);
  assert.match(T.report(L.summary(t,now)),/AI answered 1, on this PC or in the cloud/);
  assert.match(T.report(null),/haven’t counted anything yet/);
});
