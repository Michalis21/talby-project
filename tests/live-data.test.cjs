'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseLiveData}=require('../src/core/live-data.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {validatePlanStep}=require('../src/core/intent.cjs');

// These answers change by the hour; an on-device model would answer them from old training data.
const CASES={
  "What's the news?":'news today',"today's headlines":'news today','latest news about Apple':'apple news',
  'bitcoin price':'bitcoin price',"what's the price of gold":'gold price','stock price of Apple':'apple stock price','Tesla stock price':'tesla stock price','how is the stock market doing':'stock market today',
  'convert 100 dollars to euros':'100 USD to EUR','how much is 50 euros in pounds':'50 EUR to GBP','exchange rate euro to dollar':'EUR to USD','what is 1,000 yen in dollars':'1000 JPY to USD',
  'who won the game last night':'who won game yesterday',"what's the score":'live scores','did the Yankees win':'yankees score',
  "how's the traffic":'traffic near me',"what's the traffic to the airport":'traffic to airport'};

test('live questions open a live web search instead of a stale answer',()=>{
  for(const [said,query] of Object.entries(CASES)){
    assert.deepEqual(parseLiveData(said),{type:'search',query},said);
    const routed=interpretRequest(said);assert.deepEqual(routed,{type:'search',query},said);
    assert.deepEqual(validatePlanStep(routed),routed,said);
  }
});

test('timeless questions and unit conversions keep their own routes',()=>{
  for(const said of ['who won world war 2','convert 5 miles to km','what is the price of this','tell me a joke','what is the news feed algorithm'])
    assert.equal(parseLiveData(said),null,said);
  assert.equal(interpretRequest('convert 5 miles to km').type,'calculation');
  assert.equal(interpretRequest("what's the weather").type,'weather');
});

test('long or hostile input stays fast',()=>{
  const t=Date.now();
  parseLiveData('convert 1'+'1,'.repeat(40)+' dollars to');
  parseLiveData('how is '+'a '.repeat(40)+'stock doing');
  assert.ok(Date.now()-t<50);
});
