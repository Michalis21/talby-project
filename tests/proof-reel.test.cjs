const test=require('node:test'),assert=require('node:assert/strict');
const {captions,table,page,stamp}=require('../scripts/proof-reel.cjs'),{STEPS}=require('../src/dev/proof-reel.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const steps=[{said:'Open {x} | <b>',heard:'Open',proof:'It is running',passed:true,reply:'Done',speechStart:1000,speechEnd:2000,answerAt:3000,answerMs:1000,endAt:3700},
  {said:'Two',heard:null,proof:'P',passed:false,error:'No answer arrived',reply:'',speechStart:7000,speechEnd:8000,endAt:9000}];
const reel={version:'1',commit:'abcdef123',recordedAt:'2026-12-22T06:00:00.000Z',steps};
test('every reel request is one Talby handles itself, without a cloud or a question back',t=>{
  // Set at midday: before dawn “tomorrow at nine” rightly asks which morning is meant, and this is about other things.
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,2,12,0,0).getTime()});
  for(const [i,s] of STEPS.entries()){if(s.follows){assert.ok(i>0,'a follow-up needs something before it');continue;}const r=interpretRequest(s.say);if(s.quiet){assert.equal(r.type,'cancel');continue;}assert.ok(!['ai','clarify'].includes(r.type),`${s.say} -> ${r.type}`);assert.ok(s.proof);}
});
test('captions keep time order and cannot be broken by the words in them',()=>{
  const text=captions(steps,1280,720,80);assert.equal(stamp(61230),'0:01:01.23');
  assert.match(text,/0:00:01\.00,0:00:03\.00,Said.*Open x/);assert.match(text,/0:00:03\.00,0:00:06\.80,Done.*Checked: It is running/);assert.match(text,/Miss.*Missed: No answer arrived/);
});
test('a miss is counted and shown as a miss, and spoken words are escaped',()=>{
  assert.match(table(reel),/1 of 2 spoken requests/);assert.match(table(reel),/❌ No answer arrived/);assert.match(table(reel),/\\\|/);
  const out=page(reel,'v.mp4');assert.match(out,/1 of 2/);assert.ok(!out.includes('<b>'));assert.match(out,/Missed: P\. No answer arrived/);
});
