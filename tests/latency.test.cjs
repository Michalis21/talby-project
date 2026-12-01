'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {LatencyLog}=require('../src/core/latency.cjs');
const {VerificationCache}=require('../src/core/verification-cache.cjs');

test('latency log groups by kind and route, computes percentiles and keeps no request text',()=>{
  const log=new LatencyLog();
  for(const ms of [10,20,30,40,1000])log.record({kind:'timer',ms});
  log.record({kind:'ai',route:'local',ms:3000,firstWordMs:900});
  log.record({kind:'ai',route:'cloud',ms:1500,firstWordMs:500,outcome:'answered',text:'secret words'});
  const s=log.summary();
  const timer=s.find(g=>g.name==='timer');
  assert.deepEqual([timer.count,timer.p50Ms,timer.p95Ms,timer.maxMs],[5,30,1000,1000]);
  assert.equal(s.find(g=>g.name==='answer · local').firstWordP50Ms,900);
  assert.equal(s.find(g=>g.name==='answer · local').slowOverTwoSeconds,1);
  assert.equal(JSON.stringify(log.rows).includes('secret'),false);
});

test('latency log rejects bad numbers, maps unknown kinds and stays bounded',()=>{
  const log=new LatencyLog({limit:5});
  assert.equal(log.record({kind:'timer',ms:-1}),false);assert.equal(log.record({kind:'timer',ms:NaN}),false);assert.equal(log.record({kind:'timer',ms:1e9}),false);
  for(let i=0;i<20;i++)log.record({kind:'whatever<script>',route:'elsewhere',ms:i});
  assert.equal(log.rows.length,5);assert.equal(log.rows[0].kind,'other');assert.equal(log.rows[0].route,'none');
  assert.equal(new LatencyLog().summary().length,0);
});

test('a file that passed a check is not checked again until it changes, and failures are never remembered',async()=>{
  let id='a',calls=0;const cache=new VerificationCache({identity:async f=>id+f});
  const ok=async()=>{calls++;return true;};
  assert.equal(await cache.check('sig','f',ok),true);assert.equal(await cache.check('sig','f',ok),true);assert.equal(calls,1);
  assert.equal(await cache.check('other-kind','f',ok),true);assert.equal(calls,2,'a different check of the same file is separate');
  id='b';assert.equal(await cache.check('sig','f',ok),true);assert.equal(calls,3,'a changed file is checked again');
  let bad=0;const fail=async()=>{bad++;return false;};
  assert.equal(await cache.check('sig','g',fail),false);assert.equal(await cache.check('sig','g',fail),false);assert.equal(bad,2);
  const truthy=async()=>'yes';assert.equal(await cache.check('sig','h',truthy),'yes');assert.equal(await cache.check('sig','h',truthy),'yes');
  let swaps=0;const swapping=new VerificationCache({identity:async()=>String(swaps)});
  const swap=async()=>{swaps++;return true;};await swapping.check('sig','f',swap);await swapping.check('sig','f',swap);
  assert.equal(swaps,2,'a file that changed during the check is not trusted');
  const unreadable=new VerificationCache({identity:async()=>{throw new Error('gone');}});let n=0;
  await unreadable.check('s','f',async()=>{n++;return true;});await unreadable.check('s','f',async()=>{n++;return true;});assert.equal(n,2);
  const small=new VerificationCache({limit:2,identity:async f=>f});for(const f of ['1','2','3'])await small.check('s',f,async()=>true);assert.equal(small.passed.size,2);
});

test('signature checks for Spotify and Microsoft apps run once per unchanged file',async()=>{
  const {shared}=require('../src/core/verification-cache.cjs');shared.clear();
  const {signedMicrosoft,signedSpotify}=require('../src/core/windows-apps.cjs');
  let runs=0;const signed=async()=>{runs++;return {stdout:'signed\n'};};
  assert.equal(await signedMicrosoft(process.execPath,'winword.exe',undefined,signed),true);
  assert.equal(await signedMicrosoft(process.execPath,'winword.exe',undefined,signed),true);assert.equal(runs,1);
  assert.equal(await signedMicrosoft(process.execPath,'excel.exe',undefined,signed),true);assert.equal(runs,2,'another app name is its own check');
  assert.equal(await signedSpotify(process.execPath,undefined,signed),true);assert.equal(runs,3);
  shared.clear();let unsigned=0;const refuse=async()=>{unsigned++;return {stdout:''};};
  assert.equal(await signedMicrosoft(process.execPath,'winword.exe',undefined,refuse),false);
  assert.equal(await signedMicrosoft(process.execPath,'winword.exe',undefined,refuse),false);assert.equal(unsigned,2,'a refusal is never remembered');
  shared.clear();
});

test('opening an app right after preparing it does not probe the app twice, but a stale probe is repeated',async()=>{
  const {WindowsApps}=require('../src/core/windows-apps.cjs');
  const {EventEmitter}=require('node:events');
  let clock=0,probes=0;
  const apps=new WindowsApps({platform:'win32',resources:'fixture',roaming:process.cwd(),systemRoot:process.cwd(),isFile:async()=>true,
    spawnProcess(){const c=new EventEmitter();c.unref=()=>{};queueMicrotask(()=>c.emit('spawn'));return c;},waitFor:async()=>{clock+=100;},now:()=>clock});
  apps.packet=async request=>{if(request.action==='probe-app'){probes++;return {visible:true,registered:false};}return {};};
  const prepared=await apps.prepare('notepad');
  await apps.open(prepared);assert.equal(probes,1);
  probes=0;const again=await apps.prepare('notepad');clock+=5000;
  await apps.open(again);assert.equal(probes,2,'after 5 seconds the window state is looked at again');
});
