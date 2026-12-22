'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quickAnswer}=require('../src/core/quick-answers.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const now=new Date('2026-12-02T10:00:00Z'),at=t=>quickAnswer(t,{now,timeZone:'Europe/Athens'})?.result??null;
test('sums said in words (CAT-A382)',()=>{
  for(const [t,want] of Object.entries({"What's half of 370?":'Half of 370 is 185.','double 45':'Double 45 is 90.','a third of 90':'A third of 90 is 30.','three quarters of 200':'Three quarters of 200 is 150.','half of 1,250 euros':'Half of 1,250 euros is 625 euros.',
    "what's 20% off 80 dollars":'20% off 80 dollars is 64 dollars (you save 16 dollars).','what is 80 dollars minus 20%':'80 dollars minus 20% is 64 dollars.','€59.99 with a 10% discount':'€59.99 minus 10% is €53.99.','100 euros plus 24% vat':'100 euros plus 24% is 124 euros.',
    'average of 4 8 and 12':'The average is 8.','the average of 1, 2 and 6':'The average is 3.','60 mph in kmh':'60 mph = 96.5606 kmh'}))assert.equal(at(t),want,t);
  for(const t of ['half of my friends','double espresso','average of what','quarter past 5','double 7 agent film'])assert.equal(at(t),null,t);
});
test('weeks are whole weeks and days, and "the time in 3 hours" is a time',()=>{
  assert.equal(at('how many weeks until christmas'),'3 weeks and 2 days until Friday, 25 December 2026.');
  assert.equal(quickAnswer('how many weeks until christmas',{now:new Date('2026-12-22T10:00:00Z')}).result,'3 days until Friday, 25 December 2026.');
  assert.equal(at("what's the time in 3 hours"),'It will be 15:00.');
});
test('“Type today’s date” types the date, and quotes keep the words',()=>{
  const typed=t=>{const r=interpretRequest(t);return r.type==='keys'?r.text:r.type;};
  assert.match(typed("Type today's date."),/^\d{1,2} [A-Z][a-z]+ 20\d\d$/);assert.match(typed('insert the time'),/^\d\d:\d\d$/);assert.match(typed('type the date and time'),/^\d{1,2} \w+ 20\d\d, \d\d:\d\d$/);
  assert.equal(typed('Type "the date"'),'the date');assert.equal(typed('type the date is wrong'),'the date is wrong');assert.notEqual(interpretRequest('insert a picture').type,'keys');
});
