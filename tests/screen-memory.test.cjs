const test=require('node:test'),assert=require('node:assert/strict');
const {ScreenMemory,parseScreenMemory,validateScreenMemoryStep,runScreenMemory,blocked,redact}=require('../src/core/screen-memory.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const {validateActionResult}=require('../src/core/action-registry.cjs');

test('phrases parse and unrelated asks do not',()=>{
  assert.deepEqual(parseScreenMemory('Turn on screen memory'),{type:'screen-memory',op:'on'});
  assert.deepEqual(parseScreenMemory('turn off screen memory'),{type:'screen-memory',op:'off'});
  assert.equal(parseScreenMemory('what was I working on'),null);
  assert.equal(parseScreenMemory('what was I reading about solar panels').op,'find');
  assert.equal(parseScreenMemory('where did I see the invoice number').query,'invoice number');
  assert.equal(parseScreenMemory('forget everything on screen memory').all,true);
});
test('the intent chain reaches it',()=>{assert.equal(parseIntent('Turn on screen memory').type,'screen-memory');});
test('off by default: nothing is kept',()=>{const m=new ScreenMemory();assert.equal(m.add({app:'a',title:'t',text:'hello world this is long enough'}),'off');});
test('keeps words, finds them, skips duplicates, forgets',()=>{
  let now=1e12;const m=new ScreenMemory({now:()=>now});m.start();
  assert.equal(m.add({app:'Edge',title:'Solar guide',text:'Solar panels produce more power in summer than winter'}),'kept');
  assert.equal(m.add({app:'Edge',title:'Solar guide',text:'Solar panels produce more power in summer than winter'}),'same');
  assert.equal(m.find('solar panels').length,1);
  assert.equal(m.find('nuclear').length,0);
  now+=10*60000;assert.equal(m.forget(5),0);assert.equal(m.forget(20),1);assert.equal(m.find('solar panels').length,0);
});
test('private windows and secrets are never kept',()=>{
  const m=new ScreenMemory();m.start();
  assert.ok(blocked({app:'1Password',title:'Vault'}));
  assert.ok(blocked({app:'msedge',title:'My bank - Sign in'}));
  assert.equal(m.add({app:'KeePass',title:'x',text:'a very long secret page of text here'}),'blocked');
  const clean=redact('Dinner at 7\npassword: hunter2\ncard 4111 1111 1111 1111\nSee you soon at the park');
  assert.ok(!/hunter2|4111/.test(clean));assert.match(clean,/Dinner/);
});
test('runs and passes the result contract',()=>{
  const m=new ScreenMemory();
  for(const step of [{type:'screen-memory',op:'on'},{type:'screen-memory',op:'status'},{type:'screen-memory',op:'find',query:'nothing here'},{type:'screen-memory',op:'forget',all:true},{type:'screen-memory',op:'off'}]){
    const r=runScreenMemory(step,{memory:m});
    assert.equal(r.kind,'screen-memory');
    validateActionResult('screen-memory',r,step);
  }
});
test('rejects extra options',()=>{assert.throws(()=>validateScreenMemoryStep({type:'screen-memory',op:'on',x:1}));});
test('recap adds up time per app from what stayed in front',()=>{
  let now=1e12;const m=new ScreenMemory({now:()=>now});m.start();
  m.add({app:'Word',title:'Report',text:'Quarterly report draft about sales numbers'});
  now+=10*60000;m.add({app:'Word',title:'Report',text:'Quarterly report draft about sales numbers'});
  now+=60000;m.add({app:'Edge',title:'News',text:'Headlines about the weather this week'});
  const rows=m.recap();assert.equal(rows[0].app,'Word');assert.ok(rows[0].mins>=10);
  assert.equal(parseScreenMemory('Recap my day').op,'recap');assert.equal(parseScreenMemory('Where did my time go today').op,'recap');
  const step={type:'screen-memory',op:'recap'},out=runScreenMemory(step,{memory:m,now:()=>now});assert.match(out.message,/Word/);validateActionResult('screen-memory',out,step);
});
