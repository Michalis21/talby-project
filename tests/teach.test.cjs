const test=require('node:test'),assert=require('node:assert/strict');
const {RecentActions,parseTeach,validateTeachStep,runTeach}=require('../src/core/teach.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');
test('parses naming phrases only',()=>{
  assert.equal(parseTeach('Save what I just did as my focus time').name,'focus time');
  assert.equal(parseTeach('Make that a routine called work mode').name,'work mode');
  assert.equal(parseTeach('Remember that I prefer short answers'),null);
  assert.equal(parseIntent('Save what I just did as morning setup').type,'teach');
});
test('keeps only app/website/timer actions of the last 10 minutes, max 6',()=>{
  let now=1e12;const r=new RecentActions({now:()=>now});
  r.note({type:'app',name:'Notepad'});r.note({type:'ai',text:'hi'});r.note({type:'file'});
  assert.equal(r.steps().length,1);
  now+=11*60000;assert.equal(r.steps().length,0);
  for(let i=0;i<9;i++)r.note({type:'website',url:'https://example.com/'+i});
  assert.equal(r.steps().length,6);
});
test('saves through the callback and passes the result contract',async()=>{
  const r=new RecentActions();r.note({type:'app',name:'Notepad'});let got;
  const step=validateTeachStep({type:'teach',name:'focus time'});
  const out=await runTeach(step,{recent:r,save:async(n,s)=>{got={n,s};}});
  assert.equal(got.n,'focus time');assert.equal(got.s.length,1);validateActionResult('teach',out,step);
  const none=await runTeach(step,{recent:new RecentActions(),save:async()=>assert.fail('nothing to save')});
  assert.match(none.message,/haven’t done anything/);validateActionResult('teach',none,step);
});
