'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseScreenMath,numbersIn,compute,answer}=require('../src/core/screen-math.cjs');
test('phrasings',()=>{
  assert.equal(parseScreenMath('Add up the numbers on my screen').op,'sum');
  assert.equal(parseScreenMath('what is the total on my screen').op,'sum');
  assert.equal(parseScreenMath('which number is the biggest on this window').op,'max');
  assert.equal(parseScreenMath('how many numbers are on my screen').op,'count');
  assert.equal(parseScreenMath('what is on my screen'),null);
});
test('numbers are read as people write them',()=>{
  assert.deepEqual(numbersIn('Rent $1,250.50 and tip 12% plus -4 and 3'),[1250.5,12,-4,3]);
  assert.deepEqual(numbersIn('Total 1.250,50 EUR'),[1250.5]);
});
test('exact arithmetic, honest answer',()=>{
  assert.equal(compute('sum',[0.1,0.2]),0.30000000000000004);
  assert.match(answer('sum',[0.1,0.2]),/^Total: 0\.3\./);
  assert.match(answer('max',[3,9,4],'excel.exe'),/^Biggest: 9\. I used 3 numbers in your excel window: 3, 9, 4/);
  assert.match(answer('sum',[]),/no numbers/);
});
