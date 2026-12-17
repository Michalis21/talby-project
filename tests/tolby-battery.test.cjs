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
