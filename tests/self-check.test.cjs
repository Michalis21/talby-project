'use strict';
// Check Talby (OPS-002/OPS-003): plain-words results with one safe fix each, problems first.
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluate,toText,FIXES}=require('../src/core/self-check.cjs');
const GB=1024**3;
const healthy={profileWritable:true,freeBytes:40*GB,aiInstalled:true,freeCloudConnected:true,online:true,voiceEnabled:true,micPermission:'granted',shortcut:'Ctrl + Shift + Space',updates:{state:'current',offReason:null}};
const byId=(r,id)=>r.items.find(i=>i.id===id);

test('a healthy PC reads as all good with no fix buttons',()=>{
  const r=evaluate(healthy);
  assert.equal(r.summary,'Everything looks good');assert.equal(r.problems,0);
  assert.ok(r.items.every(i=>i.status==='ok'||i.status==='info'));
  assert.match(byId(r,'ai').title,/on-device AI and free AI/);
});

test('a blocked microphone is a problem with the Windows privacy page as the fix, listed first',()=>{
  const r=evaluate({...healthy,micPermission:'denied'});
  assert.equal(r.items[0].id,'microphone');assert.equal(r.items[0].fix,'mic-privacy');
  assert.equal(r.summary,'1 problem found');
});

test('no AI at all is a warning that offers one-click setup, not a dead end',()=>{
  const r=evaluate({...healthy,aiInstalled:false,freeCloudConnected:false});
  const ai=byId(r,'ai');assert.equal(ai.status,'warning');assert.equal(ai.fix,'setup-ai');
  assert.match(r.summary,/^Talby works\. 1 thing to look at/);
});

test('low disk space: a problem under 0.5 GB, a warning under 3 GB only while on-device AI still needs room',()=>{
  assert.equal(byId(evaluate({...healthy,freeBytes:0.2*GB}),'space').status,'problem');
  assert.equal(byId(evaluate({...healthy,freeBytes:2*GB,aiInstalled:false}),'space').status,'warning');
  assert.equal(byId(evaluate({...healthy,freeBytes:2*GB}),'space').status,'ok');
});

test('offline matters only when free AI is the only way to answer',()=>{
  assert.equal(byId(evaluate({...healthy,online:false}),'internet').status,'info');
  assert.equal(byId(evaluate({...healthy,online:false,aiInstalled:false}),'internet').status,'problem');
});

test('unsaveable data, a taken shortcut and a failed update check are all reported',()=>{
  const r=evaluate({...healthy,profileWritable:false,shortcut:false,updates:{state:'error',error:'The update service answered 503.'}});
  assert.equal(byId(r,'data').status,'problem');assert.equal(byId(r,'shortcut').status,'warning');assert.match(byId(r,'updates').detail,/503/);
  assert.equal(r.summary,'1 problem found and 2 things to look at');
});

test('every fix is a fixed key and the text form names no paths or details',()=>{
  const r=evaluate({...healthy,profileWritable:false,micPermission:'denied',freeBytes:0.1*GB});
  for(const i of r.items)if(i.fix)assert.ok(FIXES.has(i.fix));
  const text=toText(r);assert.match(text,/^Check Talby: 3 problems found/);assert.doesNotMatch(text,/[A-Z]:\\|\/home\//);
});

test('missing probes never throw',()=>{assert.ok(evaluate({}).items.length>0);assert.ok(evaluate().summary);});
