const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {cloudGoal}=require('../src/core/cloud-actions.cjs');
test('game launches preserve browser without player clarification',()=>{
  for(const text of ['play chess in chrome','Open Chrome and play chess','Please launch Google Chrome, then play chess.']){
    const intent=interpretRequest(text);
    assert.deepEqual(intent,{type:'website',target:'chess',browser:'chrome',url:'https://www.chess.com/play/computer'});
    assert.equal(cloudGoal(text,intent,{smart:true}),null);
  }
  for(const text of ['play chess music','play chess on youtube','play chess against a person','play chess in chrome and send an email'])
    assert.notEqual(interpretRequest(text).target,'chess');
});
test('spoken context resolves before step splitting',()=>{
  for(const text of ['I want you to basically open Chrome and play chess.','I want you to open chrome and play chess','I want you now in Chrome to open YouTube.']){
    const i=interpretRequest(text);
    assert.equal(i.type,'website');assert.equal(i.browser,'chrome');
    assert.equal(i.target,text.includes('YouTube')?'youtube':'chess');
  }
  const i=interpretRequest("I want you to open Talby and play some music in Spotify by Drake Marvin's Room.");
  assert.deepEqual(i,{type:'spotify-find',query:"Drake Marvin's Room",play:true});
});
test('Metis can start from Talby without an external window',()=>{
  const ca=require('../src/core/cloud-actions.cjs');
  for(const app of ['Paint','Excel','Chrome','Notepad']){
    const request='I want you to open '+app+' and locate the settings panel';
    assert.equal(ca.namesApp(request),true);
    assert.equal(ca.placeFor(request,null),app.toLowerCase());
  }
  for(const request of ['Do not open Paint and draw a circle','Explain how to open Paint and draw','open unknown.exe and run it']){
    assert.equal(ca.namesApp(request),false);
  }
});
