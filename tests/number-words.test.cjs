'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {wordsToDigits:w}=require('../src/core/number-words.cjs');
const {previewRoute}=require('../src/core/request-routing.cjs');
test('spoken arithmetic in words becomes digits, nothing else changes',()=>{
  assert.equal(w('what is twelve plus thirty'),'what is 12 plus 30');
  assert.equal(w('five times eight'),'5 times 8');
  assert.equal(w('what is one hundred and five minus three'),'what is 105 minus 3');
  assert.equal(w('twenty-five divided by five'),'25 divided by 5');
  for(const t of ['set a timer for five minutes','open chrome and play one song','I have two plus a coffee'])assert.equal(w(t).replace(/\s+/g,' '),t.replace(/\s+/g,' ').replace('two plus','2 plus'));
});
test('arithmetic in words is answered on the PC',()=>{
  for(const t of ['what is twelve plus thirty','five times eight','what is twenty percent of fifty'])assert.equal(previewRoute(t,{messages:[],now:2e5}).type,'calculation',t);
});

test('spoken numbers reach the on-PC answers for tips, splits, conversions and dates',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const said of ['Tip fifteen percent on sixty','Split ninety euros four ways','What is a hundred divided by eight','Convert five miles to kilometers','How many miles is ten kilometres','What’s the date in thirty days','How many days until March third','How many days until December the twenty fifth'])assert.equal(interpretRequest(said).type,'calculation',said);
  assert.equal(interpretRequest('Type five miles to the office').text,'five miles to the office');
});

test('a password of a said length is made on the PC',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const said of ['Give me a twelve character password','Make me a 20-character password','Generate a strong password with twenty characters','I need a password 14 characters long']){
    const got=interpretRequest(said);assert.equal(got.type,'calculation',said);
    const n=+/That’s (\d+) characters/.exec(got.result)[1];assert.equal(got.result.split('\n')[0].length,n,said);
    assert.equal(n,{'Give me a twelve character password':12,'Make me a 20-character password':20,'Generate a strong password with twenty characters':20,'I need a password 14 characters long':14}[said],said);
  }
});
