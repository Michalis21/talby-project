const test=require('node:test'),assert=require('node:assert/strict');
const {proofOf,withProof}=require('../src/core/answer-proof.cjs');
const so=require('../src/core/second-opinion.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');

test('an answer read from the screen is backed by the line it came from',()=>{
  const screen=['Invoice - Acrobat','Subtotal €35.00','Total due: €42.50','Pay now'];
  assert.equal(proofOf('The total is €42.50.',screen),'Total due: €42.50');
  assert.match(withProof('The total is €42.50.',screen),/On screen: “Total due: €42.50”/);
});
test('a figure the screen does not show is never presented as proven',()=>{
  assert.equal(proofOf('The total is €45.20.',['Total due: €42.50']),null);
  assert.match(withProof('It arrives Tuesday.',['Order placed']),/check it/);
  assert.ok(proofOf('It arrives Tuesday.',['Delivery: Tuesday morning']));
  assert.ok(proofOf('The total is 42.50',['x '.repeat(200)+'Total 42.50 '+'y '.repeat(200)]).length<110);
});
test('check that asks a second AI about the last AI answer and words its verdict',()=>{
  for(const said of ['check that','are you sure?','double-check that','is that true','second opinion'])assert.equal(interpretRequest(said,{messages:[]}).topic,'check-that',said);
  assert.notEqual(interpretRequest('check that file',{messages:[]}).topic,'check-that');
  const chat=[{role:'user',text:'how far is the moon'},{role:'assistant',kind:'ai',text:'About 384,000 km.'},{role:'user',text:'check that'}];
  assert.deepEqual(so.lastExchange(chat),{question:'how far is the moon',answer:'About 384,000 km.'});
  assert.equal(so.lastExchange([{role:'assistant',kind:'file',text:'Opened.'}]),null);
  assert.match(so.messages('q','a')[0].content,/JSON/);
  assert.match(so.report('{"verdict":"disagree","why":"It is 12."}'),/✗.*It is 12/s);
  assert.match(so.report('{"verdict":"agree","why":""}'),/agrees/);
  assert.match(so.report('nonsense'),/clear verdict/);
});
