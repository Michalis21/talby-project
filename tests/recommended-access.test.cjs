'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {STEPS,run}=require('../src/ui/recommended-access.js');
function fakeApi(over={}){const calls=[];const state={mic:{state:'off'},desktop:{enabled:false},browser:{},account:{configured:true}};
  const api={calls,state,
    snapshot:async()=>state,
    audio:async on=>{calls.push(['audio',on]);state.mic.state=over.mic||'ready';if(over.micMessage)state.mic.message=over.micMessage;},
    desktop:async v=>{calls.push(['desktop',v.action]);state.desktop.enabled=true;},
    access:async v=>{calls.push(['access',v.action,v.mode]);return over.folderCancelled?{cancelled:true}:{id:'f1'};},
    browser:async v=>{calls.push(['browser',v.action,v.enabled]);state.browser.workspace=true;},
    account:async a=>{calls.push(['account',a]);state.account.signedIn=true;}};
  return api;}
test('Google is offered but not pre-selected; everyday access is',()=>{
  assert.deepEqual(STEPS.filter(s=>s.recommended).map(s=>s.id),['microphone','windows','files','chrome']);
  assert.equal(STEPS.find(s=>s.id==='google').recommended,false);
});
test('runs each chosen step in order, verifies it and asks for a read-only folder',async()=>{
  const api=fakeApi(),seen=[];const out=await run(api,['microphone','windows','files','chrome'],(id,r)=>seen.push([id,r.state]));
  assert.deepEqual(api.calls.map(c=>c[0]),['audio','desktop','access','browser']);
  assert.deepEqual(api.calls[2],['access','connect','read']);
  assert.ok(Object.values(out.results).every(r=>r.state==='granted'));assert.equal(out.summary,'All 4 ready.');
  assert.deepEqual(seen.filter(([,s])=>s==='working').map(([id])=>id),['microphone','windows','files','chrome']);
});
test('a blocked microphone is reported with the Windows fix and does not stop the rest',async()=>{
  const api=fakeApi({mic:'error',micMessage:'Microphone access is off.',folderCancelled:true});
  const out=await run(api,['microphone','windows','files']);
  assert.equal(out.results.microphone.state,'blocked');assert.equal(out.results.microphone.fix,'microphone-settings');
  assert.equal(out.results.windows.state,'granted');assert.equal(out.results.files.state,'skipped');
  assert.equal(out.summary,'1 of 3 ready. 1 needs attention below.');
});
test('a step that throws is caught and reported in plain words',async()=>{
  const api=fakeApi();api.desktop=async()=>{throw new Error('Window access is not available on this PC.');};
  const out=await run(api,['windows']);assert.equal(out.results.windows.state,'blocked');assert.match(out.results.windows.message,/not available/);
});
test('steps not chosen are never started',async()=>{const api=fakeApi();await run(api,['files']);assert.deepEqual(api.calls.map(c=>c[0]),['access']);});
