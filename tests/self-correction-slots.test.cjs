const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:i}=require('../src/core/request-routing.cjs');
test('a spoken self-correction swaps the corrected phrase, keeping the rest of the request (CAT-A333)',()=>{
  for(const t of ['open youtube and search for mrbeast actually pewdiepie','open youtube and search for mrbeast, no, pewdiepie']){
    const r=i(t);assert.equal(r.type,'search');assert.equal(r.query,'pewdiepie');assert.equal(r.site,'youtube');}
  assert.equal(i('search for cats sorry i meant dogs').query,'dogs');
  assert.equal(i('set a timer for 10 minutes, actually 15').seconds,900);
  assert.equal(i('set a timer for twenty actually twelve minutes').seconds,720);
});
test('a plain phrase containing "no" is not treated as a correction',()=>{
  assert.equal(i('open spotify no ads').name,'spotify no ads');
});
test('“no, make it …” corrects the request instead of asking again (CAT-A333)',()=>{
  for(const t of ['Set a timer for ten minutes, no, make it fifteen.','set a timer for 10 minutes no make it 15','set a timer for ten minutes, wait, make that fifteen'])assert.equal(i(t).seconds,900,t);
  assert.equal(i('set the volume to 30, no make it 50').level,50);
  assert.equal(i('open notepad, no, make it calculator').target,'calculator');
  assert.match(i('remind me at 9 to call mum, no, make it 10').label,/^call mum \(.*(?:10|22):00\)$/); // whichever ten comes next
});
test('“make it” with no correction before it keeps its own meaning',()=>{
  assert.notEqual(i('make it louder').type,'timer');
  assert.equal(i('set a timer for 15 minutes').seconds,900);
});
