'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const {look,StuckWatch,EVERY,PATIENCE}=require('../src/core/stuck.cjs');
const read=t=>{const a=interpretRequest(t);return a.topic==='stuck'?a.op+(a.app?':'+a.app:''):null;};
const w=(handle,app,hung=false)=>({handle,pid:1,app,title:'x',hung});

test('people say it many ways; only apps, never printers or people',()=>{
  for(const t of ['It’s frozen','Something is stuck','My computer is frozen!','Is anything frozen?','Which app is not responding?','it just crashed'])assert.equal(read(t),'look',t);
  assert.equal(read('Word is not responding'),'look:word');assert.equal(read('Why is Chrome stuck?'),'look:chrome');assert.equal(read('Excel stopped working'),'look:excel');assert.equal(read('Close the frozen app'),'close');
  for(const t of ['I’m stuck','My printer is stuck','The elevator is stuck','frozen pizza recipes','Open Frozen','close Word'])assert.equal(read(t),null,t);
});
test('complaints about the screen act at once',()=>{
  assert.equal(interpretRequest('It’s too bright').control,'brightness-down');assert.equal(interpretRequest('My screen is too dark').control,'brightness-up');
  assert.deepEqual([interpretRequest('I can’t read this').combo,interpretRequest('The text is too big').combo],['ctrl+plus','ctrl+minus']);
});
test('only an app Windows calls hung is called stuck',()=>{
  const open=[w('A','winword',true),w('B','chrome')];
  const seen=look(open,{});assert.deepEqual(seen.watch,{handle:'A',pid:1,name:'Microsoft Word'.includes(seen.watch.name)?seen.watch.name:'?'});assert.match(seen.message,/Word isn’t answering Windows\. .*I’ll tell you the moment it’s back\.$/);
  assert.match(look(open,{app:'chrome'}).message,/^Windows says .*Chrome is answering.*Word is the one that stopped\.$/);assert.equal(look(open,{app:'chrome'}).watch,undefined);
  assert.match(look(open,{app:'excel'}).message,/isn’t open/);assert.match(look([w('B','chrome')],{}).message,/^Every open app is answering/);
  // Two at once: the one in front is the one to wait for.
  assert.equal(look([w('A','winword',true),w('C','excel',true)],{front:'C'}).watch.handle,'C');
});
function run(frames){
  let now=0,queue=[],i=0;const told=[];
  const watch=new StuckWatch({now:()=>now,tell:m=>told.push(m),later:fn=>queue.push(fn),list:async()=>{const f=frames[Math.min(i++,frames.length-1)];if(f==='fail')throw new Error('slow');return f;}});
  return {watch,told,async go(n=1000){for(let k=0;k<n&&queue.length;k++){now+=EVERY;await queue.shift()();}}};
}
const hung=[w('A','winword',true)],fine=[w('A','winword')],other=[w('B','chrome')];
test('it says when the app is back, once, and not for a single good second',async()=>{
  const r=run([hung,fine,hung,'fail',fine,fine]);r.watch.start({handle:'A',pid:1,name:'Word'});await r.go();
  assert.deepEqual(r.told,['Word is back. You can carry on.']);assert.equal(r.watch.at,null);
});
test('closed, or gone for good, is said too; a new question replaces the old watch',async()=>{
  let r=run([hung,other]);r.watch.start({handle:'A',pid:1,name:'Word'});await r.go();assert.match(r.told[0],/^Word has closed\./);
  r=run([hung]);r.watch.start({handle:'A',pid:1,name:'Word'});await r.go();assert.equal(r.told.length,1);assert.match(r.told[0],/still isn’t answering after 5 minutes.*End task\.$/);assert.ok(PATIENCE>=60000);
  r=run([fine]);r.watch.start({handle:'A',pid:1,name:'Word'});r.watch.start({handle:'A',pid:1,name:'Word'});await r.go();assert.equal(r.told.length,1);
  r=run([hung]);r.watch.start({handle:'A',pid:1,name:'Word'});r.watch.stop();await r.go();assert.deepEqual(r.told,[]);
});
