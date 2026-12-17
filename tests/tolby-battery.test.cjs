'use strict';
const test=require('node:test'),assert=require('node:assert');
const {EventWatcher}=require('../src/core/tolby-events.cjs');
test('battery nudge: once at 20% or less on battery, re-armed by plugging in',()=>{
  const w=new EventWatcher();
  assert.deepEqual(w.scanBattery({present:true,percent:55,charging:false}),[]);
  assert.deepEqual(w.scanBattery({present:true,percent:25,charging:false}),[]);
  const f=w.scanBattery({present:true,percent:19,charging:false});
  assert.equal(f.length,1);assert.match(f[0].text,/19%/);assert.equal(f[0].say,'Battery saver settings');
  assert.deepEqual(w.scanBattery({present:true,percent:15,charging:false}),[]);
  w.scanBattery({present:true,percent:40,charging:true});
  assert.equal(w.scanBattery({present:true,percent:18,charging:false}).length,1);
});
test('battery nudge: desktops and unknown levels stay silent',()=>{
  const w=new EventWatcher();
  assert.deepEqual(w.scanBattery({present:false}),[]);assert.deepEqual(w.scanBattery(null),[]);assert.deepEqual(w.scanBattery({present:true,percent:null}),[]);
});
test('disk nudge: once under 5 GB or 5%, re-armed after recovery',()=>{
  const w=new EventWatcher(),T=500e9;
  assert.deepEqual(w.scanDisk({drive:'C:',free:200e9,total:T}),[]);
  const f=w.scanDisk({drive:'C:',free:4e9,total:T});
  assert.equal(f.length,1);assert.equal(f[0].say,'Open storage settings');assert.match(f[0].text,/C:/);
  assert.deepEqual(w.scanDisk({drive:'C:',free:3e9,total:T}),[]);
  w.scanDisk({drive:'C:',free:100e9,total:T});
  assert.equal(w.scanDisk({drive:'C:',free:40e9,total:T}).length,0);
  assert.equal(w.scanDisk({drive:'C:',free:2e9,total:T}).length,1);
  assert.deepEqual(w.scanDisk(null),[]);
});
test('back-online nudge: only after 2+ minutes down, once',()=>{
  let t=1e9;const w=new EventWatcher({now:()=>t});
  assert.deepEqual(w.scanOnline(true),[]);
  w.scanOnline(false);t+=60000;assert.deepEqual(w.scanOnline(true),[]);
  w.scanOnline(false);t+=7*60000;const f=w.scanOnline(true);
  assert.equal(f.length,1);assert.match(f[0].text,/7 min/);assert.equal(f[0].say,'What did I miss?');
  assert.deepEqual(w.scanOnline(true),[]);
});
test('battery drain questions open Windows battery usage (the real per-app numbers)',()=>{
  const {parseSystemCommand}=require('../src/core/system-controls.cjs');
  for(const q of ['which app is using the most battery','why is battery draining so fast','what apps are draining battery'])
    assert.deepEqual(parseSystemCommand(q),{type:'system',control:'settings',page:'battery-use'},q);
});
