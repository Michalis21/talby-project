'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {windowId,controlId,createApprovals,driftMessage}=require('../src/core/approval.cjs');
const win=(o={})=>({handle:'1A2B',pid:4242,started:'133500000000000000',title:'Inbox',...o});
const clock=()=>{let t=1000;return {now:()=>t,tick:ms=>{t+=ms;}};};
test('a window is identified by handle, process and start time; title changes do not matter',()=>{
  assert.equal(windowId(win()),windowId(win({title:'Inbox (3)'})));
  assert.notEqual(windowId(win()),windowId(win({pid:99})));
  assert.notEqual(windowId(win()),windowId(win({handle:'FF'})));
  assert.notEqual(windowId(win()),windowId(win({started:'133500000000000001'})));
  assert.equal(windowId(null),'');assert.equal(windowId({handle:'1'}),'');
});
test('a control is identified by window, reference and name',()=>{
  const a=controlId(win(),{ref:7,name:'Send'});
  assert.notEqual(a,controlId(win(),{ref:8,name:'Send'}));
  assert.notEqual(a,controlId(win({pid:1}),{ref:7,name:'Send'}));
  assert.notEqual(a,controlId(win(),{ref:7,name:'Delete'}));
  assert.equal(controlId(win(),{name:'Send'}),'');
});
test('BUG REPRODUCED: one "Go ahead" must not unlock a different risky control',()=>{
  const c=clock(),ap=createApprovals({now:c.now}),send=controlId(win(),{ref:7,name:'Send'}),del=controlId(win(),{ref:9,name:'Delete'});
  ap.hold('click 3',send);
  assert.equal(ap.goAhead(windowId(win())).ok,false,'control ids are not window ids, so a mismatch is refused'); // different identity kind
  ap.hold('click 3',send);
  const r=ap.goAhead(send);assert.equal(r.ok,true);
  assert.equal(ap.take(del),false,'Delete was never reviewed');
  assert.equal(ap.take(send),false,'approval is spent by the first attempt');
});
test('the reviewed control runs once, then asks again',()=>{
  const ap=createApprovals(),send=controlId(win(),{ref:7,name:'Send'});
  ap.hold('click 3',send);assert.equal(ap.goAhead(send).ok,true);
  assert.equal(ap.take(send),true);
  assert.equal(ap.take(send),false,'single use');
});
test('approval expires after eight seconds',()=>{
  const c=clock(),ap=createApprovals({now:c.now}),send=controlId(win(),{ref:7,name:'Send'});
  ap.hold('click 3',send);ap.goAhead(send);c.tick(8001);
  assert.equal(ap.take(send),false);
});
test('a held request goes stale after two minutes',()=>{
  const c=clock(),ap=createApprovals({now:c.now});
  ap.hold('click send',windowId(win()));c.tick(120001);
  assert.deepEqual(ap.goAhead(windowId(win())),{ok:false,reason:'nothing-held'});
});
test('Go ahead is refused when the window in front is not the one reviewed',()=>{
  const ap=createApprovals();ap.hold('Click Send',windowId(win()));
  const r=ap.goAhead(windowId(win({pid:555})));
  assert.equal(r.ok,false);assert.equal(r.reason,'changed');
  assert.match(driftMessage(),/haven’t clicked anything/);
  assert.equal(ap.peek(),null,'a refused go-ahead clears the hold');
  assert.equal(ap.takeWindow(windowId(win({pid:555}))),false);
});
test('Go ahead with nothing held does nothing, and a go-ahead without identity grants no click',()=>{
  const ap=createApprovals();assert.equal(ap.goAhead('x').ok,false);
  ap.hold('open spotify','');assert.equal(ap.goAhead('anything').ok,true);
  assert.equal(ap.take(controlId(win(),{ref:7,name:'Send'})),false,'a rehearsal of something else never approves a click');
});
test('a window approval is also single use and window-specific',()=>{
  const ap=createApprovals(),id=windowId(win());
  ap.hold('Click Send',id);ap.goAhead(id);
  assert.equal(ap.takeWindow(windowId(win({pid:2}))),false);
  ap.hold('Click Send',id);ap.goAhead(id);
  assert.equal(ap.takeWindow(id),true);assert.equal(ap.takeWindow(id),false);
});
