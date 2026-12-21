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
