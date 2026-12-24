const test=require('node:test'),assert=require('node:assert');
const {quickAnswer}=require('../src/core/quick-answers.cjs');
const now=new Date(2026,11,24,12),ask=q=>quickAnswer(q,{now,timeZone:'Europe/London'})?.result;
test('days between two dates, the date in a while, and adding a tip need no AI',()=>{
  assert.equal(ask('how many days between 1 march and 20 april'),'50 days from Monday, 1 March 2027 to Tuesday, 20 April 2027.');
  assert.match(ask('how many days from 20 december to 3 january'),/^14 days /);
  assert.match(ask('how many days between today and 31 december'),/^7 days /);
  assert.equal(ask('what date is in 3 weeks'),ask('3 weeks from today'));
  assert.match(ask('what day will it be in 10 days'),/3 January 2027/);
  assert.equal(ask('add a 20% tip to 45'),ask('20% tip on 45'));
  assert.equal(ask('how many days between me and you'),undefined);
});
