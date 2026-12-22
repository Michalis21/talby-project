const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest:i}=require('../src/core/request-routing.cjs');
test('a spoken self-correction swaps the corrected phrase, keeping the rest of the request (CAT-A313)',()=>{
  for(const t of ['open youtube and search for mrbeast actually pewdiepie','open youtube and search for mrbeast, no, pewdiepie']){
    const r=i(t);assert.equal(r.type,'search');assert.equal(r.query,'pewdiepie');assert.equal(r.site,'youtube');}
  assert.equal(i('search for cats sorry i meant dogs').query,'dogs');
  assert.equal(i('set a timer for 10 minutes, actually 15').seconds,900);
  assert.equal(i('set a timer for twenty actually twelve minutes').seconds,720);
});
test('a plain phrase containing "no" is not treated as a correction',()=>{
  assert.equal(i('open spotify no ads').name,'spotify no ads');
});
