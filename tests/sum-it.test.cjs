const test=require('node:test'),assert=require('node:assert');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {numbersIn,figureIn}=require('../src/core/sum-it.cjs');
const ask=(said,copied)=>interpretRequest(said,{readClipboard:()=>copied}).result;
const values=text=>numbersIn(text).map(n=>n.value);

test('totals a receipt and shows what it counted',()=>{
  const r=ask('Add up what I copied','Rent 1,200.00\nPower €84.50\nWater 15.50');
  assert.match(r,/^Total 1,300\.00 from 3 numbers\. Counted: 1,200\.00 · 84\.50 · 15\.50\./);
  assert.equal(figureIn(r),'1,300.00');
  assert.match(ask("what's the average of the numbers I copied",'2 4 9'),/^Average 5 from 3 numbers/);
  assert.match(ask('total the prices on my clipboard','0,10 € και 0,20 €'),/^Total 0\.30 from 2 numbers/);
  assert.match(ask('what is the largest number in what I copied','3, -7, 12'),/^Largest 12 /);
});

test('dates, times, list numbers and phone numbers are not amounts',()=>{
  assert.deepEqual(values('1. Coffee 3.50\n2. Cake 4.00\n12/03/2026 10:45 +30 210 123 4567'),[3.5,4]);
  assert.deepEqual(values('1.234,50 και 5,50'),[1234.5,5.5]);
  assert.deepEqual(values('A4 paper, x2, v1.2.3'),[]);
});

test('empty or numberless clipboards say so, and other requests are left alone',()=>{
  assert.match(ask('add up what I copied',''),/^Nothing is copied/);
  assert.match(ask('add up what I copied','hello'),/no numbers/);
  assert.equal(interpretRequest('add milk to my list',{readClipboard:()=>'1'}).type==='calculation',false);
});
