'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {heroOf}=require('../src/ui/answer-hero.js');
const {quickAnswer}=require('../src/core/quick-answers.cjs');

test('answer-first lifts one short figure out of a quick answer',()=>{
  const cases={'3/4 is 75%.':'75%','25% off 80 is 60 (you save 20).':'60','541 minutes until midnight.':'541 minutes',
    '2 hours and 31 minutes until 5:30 PM.':'2 hours and 31 minutes','7! = 5,040':'5,040','1 cup = 16 tablespoons.':'16 tablespoons',
    '100/7 ≈ 14.2857142857':'14.2857142857','0.25 is 1/4.':'1/4','Yes.':'Yes','Heads.':'Heads','3/4 is 75%. Nice.':'75%'};
  for(const [text,hero] of Object.entries(cases))assert.equal(heroOf(text),hero,text);
});
test('answer-first stays out of the way when there is no single short figure',()=>{
  for(const text of ['Timer set for 5 minutes.','Tip on 45: 15% is 6.75, 18% is 8.10, 20% is 9.00.','The capital of France is Paris.',
    'No, 91 isn’t prime: 7 × 13.','It’s week 50 of 2026 (ISO week).','',null,undefined,'x'.repeat(200)])assert.equal(heroOf(text),'',String(text).slice(0,40));
});
test('every figure answer-first shows is a real part of the quick answer',()=>{
  const now=new Date(2026,11,9,15,0,0);
  for(const ask of ['What’s 3/4 as a percentage?','What is 0.25 as a fraction?','25% off 80','What’s 7 factorial?','How many minutes until midnight?','Is 91 a prime number?']){
    const result=quickAnswer(ask,{now,pick:()=>0})?.result;assert.ok(result,ask);
    const hero=heroOf(result);if(hero)assert.ok(result.includes(hero),`${ask}: “${hero}” is in “${result}”`);
  }
});
