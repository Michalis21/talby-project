const test=require('node:test'),assert=require('node:assert/strict');
const {SessionTrail,isPickUp,cleanSession,resumeOffer}=require('../src/core/teach.cjs'),{parseIntent}=require('../src/core/intent.cjs');
const H=36e5,now=Date.UTC(2026,11,16,12);
test('the trail keeps the last six distinct apps and websites and ignores everything else',()=>{
  const t=new SessionTrail();for(const i of [{type:'app',target:'notepad'},{type:'timer',seconds:5},{type:'website',target:'youtube',url:'https://www.youtube.com'},{type:'app',target:'notepad'}])t.note(i);
  assert.deepEqual(t.steps().map(x=>x.target),['youtube','notepad']);
  for(let i=0;i<9;i++)t.note({type:'app',target:'a'+i});assert.equal(t.steps().length,6);
});
test('stored sessions are validated: odd shapes and scripts are dropped',()=>{
  assert.equal(cleanSession({at:now,steps:[{type:'app',target:'../../x'}]},now),null);
  assert.deepEqual(cleanSession({at:now-H,steps:[{type:'website',target:'youtube',url:'javascript:alert(1)'},{type:'app',target:'notepad',extra:1}]},now).steps,[{type:'website',target:'youtube'},{type:'app',target:'notepad'}]);
});
test('Talby offers to resume only after a real gap, in plain words',()=>{
  const s={at:now-5*H,steps:[{type:'app',target:'notepad'},{type:'website',target:'github'}]};
  const o=resumeOffer(s,now);assert.match(o.text,/Last time you had notepad and github open\. Reopen them\?/);assert.equal(o.say,'Pick up where I left off');
  assert.equal(resumeOffer({...s,at:now-10*60000},now),null);assert.equal(resumeOffer({...s,at:now-4*24*H},now),null);assert.equal(resumeOffer(null,now),null);
});
test('the phrase is recognised and ordinary requests are not',()=>{
  for(const t of ['Pick up where I left off','Tolby, resume my last session','Reopen my apps'])assert.ok(isPickUp(t),t);
  assert.ok(!isPickUp('Open Notepad'));assert.ok(!isPickUp('pick up milk'));
});
