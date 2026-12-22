'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readiness:r,FAIL,PROBE_FRESH_MS}=require('../src/core/browser-readiness.cjs');
const snap=(o={})=>({state:'connected',enabled:true,connected:1,workspace:false,shared:[{id:'1'}],...o});
const T=1e6;
test('Connected is claimed only after a fresh live probe succeeded',()=>{
  assert.equal(r(snap(),{now:T}).state,'untested');assert.equal(r(snap(),{now:T}).connectedLabel,false);
  const ok=r(snap(),{probe:{ok:true,at:T-1000},now:T});assert.equal(ok.state,'ready');assert.equal(ok.connectedLabel,true);assert.equal(ok.verifiedAt,T-1000);
  assert.equal(r(snap(),{probe:{ok:true,at:T-PROBE_FRESH_MS-1},now:T}).state,'untested','a stale probe is not proof');
});
test('each missing piece has its own state and one next step',()=>{
  assert.equal(r(snap(),{chromeInstalled:false}).state,'needs-chrome');
  assert.equal(r({state:'off'}).state,'off');assert.equal(r({state:'off'}).remedy.action,'enable');
  assert.equal(r(snap({state:'error',message:'Port in use'})).state,'error');
  assert.equal(r(snap({state:'installing'})).state,'preparing');
  assert.equal(r(snap({state:'waiting',connected:0,shared:[]})).state,'waiting-extension');
  assert.equal(r(snap({shared:[]})).state,'waiting-tab');
  assert.equal(r(snap({workspace:true,shared:[]}),{probe:{ok:true,at:T},now:T}).state,'ready','the dedicated Talby window counts as a shared target');
});
test('probe failures are named, never "not connected"',()=>{
  for(const reason of Object.keys(FAIL)){const x=r(snap(),{probe:{ok:false,reason},now:T});assert.equal(x.state,'probe-failed');assert.equal(x.reason,reason);assert.ok(x.remedy&&x.remedy.action,reason);assert.equal(x.connectedLabel,false);}
  assert.match(r(snap(),{probe:{ok:false,reason:'restricted-page'},now:T}).message,/settings or store page/);
  assert.equal(r(snap(),{probe:{ok:false,reason:'???'},now:T}).state,'probe-failed');
});
test('revoked or lost sharing downgrades a previously ready state',()=>{
  const p={ok:true,at:T};assert.equal(r(snap(),{probe:p,now:T}).state,'ready');
  assert.equal(r(snap({shared:[]}),{probe:p,now:T}).state,'waiting-tab');assert.equal(r(snap({connected:0,shared:[]}),{probe:p,now:T}).state,'waiting-extension');
});
test('the bridge says Connected only after a page the person asked for was really read',async t=>{
  const {BrowserBridge}=require('../src/core/browser-bridge.cjs'),{randomUUID}=require('node:crypto');
  let now=1e6,scope='local',reply='ok';
  const bridge=new BrowserBridge({dir:'/tmp/none',resources:'/tmp/none',scope:()=>scope,now:()=>now,requestTimeout:30});
  const alive=setInterval(()=>{},20); // the bridge's own timers never keep the process running
  t.after(()=>{clearInterval(alive);bridge.dispose();});
  bridge.enabled=true;bridge.state='connected';
  bridge.clients.set('c1',{id:'c1',ready:true,scope,socket:{destroy(){},end(){}}});
  bridge.grants.set('g1',{id:'g1',clientId:'c1',scope,title:'A',url:'https://example.com/',mode:'read',expiresAt:now+3600000});bridge.selected='g1';
  bridge.send=(client,message)=>{if(message.type!=='action'||reply==='silent')return;
    queueMicrotask(()=>{const job=bridge.pending.get(message.id);try{job.done(bridge.result(job,{url:'https://example.com/',title:'A',text:'hello',elements:[],snapshotId:randomUUID()}));}catch(e){job.fail(e);}});};
  assert.equal(bridge.snapshot().proof,'untested');
  await bridge.read('g1');
  assert.equal(bridge.snapshot().proof,'ready');
  now+=6*60000;assert.equal(bridge.snapshot().proof,'untested','an old read is not proof');
  reply='silent';await assert.rejects(bridge.read(),/did not respond/);
  assert.equal(bridge.snapshot().proof,'probe-failed');assert.match(bridge.snapshot().proofMessage,/didn’t answer in time/);
  const stop=new AbortController(),pending=bridge.read('g1',stop.signal);const before=bridge.lastRead;stop.abort();await assert.rejects(pending);
  assert.equal(bridge.lastRead,before,'cancelling says nothing about the connection');
  reply='ok';await bridge.read('g1');assert.equal(bridge.snapshot().proof,'ready');
  bridge.grants.delete('g1');assert.notEqual(bridge.snapshot().proof,'ready','proof ends with the shared tab');
});
