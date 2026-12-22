const test=require('node:test'),assert=require('node:assert/strict');
const {parseRehearse,isGoAhead,buildRehearsal}=require('../src/core/rehearse.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs'),{actionReview}=require('../src/core/action-registry.cjs');
test('parses rehearse phrasings only',()=>{
  assert.equal(parseRehearse('Rehearse: open Notepad').request,'open Notepad');
  assert.equal(parseRehearse('Tolby, what would you do if I said set a timer for 10 minutes?').request,'set a timer for 10 minutes');
  assert.equal(parseRehearse('dry run turn on dark mode').request,'turn on dark mode');
  for(const t of ['Open Notepad','What would the weather be','Go ahead'])assert.equal(parseRehearse(t),null,t);
  assert.ok(isGoAhead('Go ahead'));assert.ok(isGoAhead('Tolby, do it'));assert.ok(!isGoAhead('go ahead and open Notepad'));
});
test('rehearses each step with what it touches and runs nothing',()=>{
  const r=buildRehearsal('Open Spotify and set a timer for 25 minutes',{interpret:interpretRequest,review:actionReview});
  assert.ok(r.ok);assert.equal(r.steps,2);assert.match(r.message,/nothing has run/);assert.match(r.message,/2\. .*1500-second timer/);assert.match(r.message,/Go ahead/);
});
test('questions and nonsense are not rehearsed',()=>{
  assert.equal(buildRehearsal('what is a turtle',{interpret:interpretRequest,review:actionReview}).ok,false);
});
test('a request with several steps is rehearsed whole through the real router (CAT-A274)',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');
  for(const [text,types] of [
    ['Rehearse: open Spotify and set a timer for 25 minutes',['app','timer']],
    ['rehearse open notepad, then set a timer for 5 minutes',['app','timer']],
    ['What would you do if I said open notepad then lock my pc',null],
  ]){
    const intent=interpretRequest(text,{messages:[]});
    assert.equal(intent.topic,'rehearse',text+' → '+JSON.stringify(intent));
    if(types)assert.deepEqual(interpretRequest(intent.request,{messages:[]}).steps.map(s=>s.type),types,text);
  }
  assert.equal(interpretRequest('open Spotify and set a timer for 25 minutes',{messages:[]}).type,'plan');
});
