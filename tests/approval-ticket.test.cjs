const test=require('node:test'),assert=require('node:assert/strict');
const {createStore,REFUSALS}=require('../src/core/approval-ticket.cjs');
const W={handle:'AB12',pid:10,started:'1234567890123456'},W2={handle:'CD34',pid:11,started:'1234567890123457'};
const mk=()=>{let t=1000;const s=createStore({now:()=>t});return {s,tick:ms=>{t+=ms;}};};
const ctx={scope:'local',conversationId:'c1',window:W};
test('redeems once, with the exact reviewed request',()=>{
  const {s}=mk();s.issue({request:'click Send',scope:'local',conversationId:'c1',window:W});
  assert.deepEqual(s.redeem(ctx),{ok:true,request:'click Send',consequence:''});
  assert.equal(s.redeem(ctx).reason,'none');            // double "Go ahead" does nothing
});
test('target drift: a different foreground window refuses and the ticket is not spent silently',()=>{
  const {s}=mk();s.issue({request:'click Send',scope:'local',conversationId:'c1',window:W});
  assert.equal(s.redeem({...ctx,window:W2}).reason,'target');
  assert.ok(REFUSALS.target);
  assert.equal(s.redeem({...ctx,window:null}).reason,'target');
});
test('profile and conversation switches refuse',()=>{
  const {s}=mk();s.issue({request:'x',scope:'account:1',conversationId:'c1',window:W});
  assert.equal(s.redeem({...ctx,scope:'account:2'}).reason,'profile');
  assert.equal(s.redeem({...ctx,scope:'account:1',conversationId:'c2'}).reason,'conversation');
});
test('expires after the window and the newest review replaces the older one',()=>{
  const {s,tick}=mk();s.issue({request:'a',scope:'local',conversationId:'c1',window:W});tick(120001);
  assert.equal(s.redeem(ctx).reason,'none');
  s.issue({request:'a',scope:'local',conversationId:'c1',window:W});s.issue({request:'b',scope:'local',conversationId:'c1',window:W});
  assert.equal(s.redeem(ctx).request,'b');assert.equal(s.redeem(ctx).reason,'none');
});
test('a ticket with no window (timer) is not tied to the foreground',()=>{
  const {s}=mk();s.issue({request:'timer 5 min',scope:'local',conversationId:'c1'});
  assert.equal(s.redeem({...ctx,window:W2}).ok,true);
});
