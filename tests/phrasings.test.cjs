'use strict';
const test=require('node:test');const assert=require('node:assert');const {execFileSync}=require('node:child_process');
test('everyday phrasings route on the PC (phrasing coverage benchmark)',()=>{
  const out=JSON.parse(execFileSync(process.execPath,['scripts/benchmark-phrasings.cjs','--json'],{encoding:'utf8'}));
  assert.ok(out.summary.onPc>=Math.floor(out.summary.total*0.85),`${out.summary.onPc}/${out.summary.total}`);
  for(const t of ['go down','make this full screen','tell me the time','whats the date today','whats 15 percent of 80','note to self call the bank'])assert.equal(out.rows.find(r=>r.text===t).route,'on-pc',t);
});

test('spoken fillers and "make the volume fifty" route on the PC',()=>{
  const {previewRoute}=require('../src/core/request-routing.cjs');const r=t=>previewRoute(t,{messages:[],now:2e5});
  assert.equal(r('could you maybe turn the volume down').control,'volume-down');
  assert.equal(r('make the volume fifty').level,50);
  assert.equal(r('yo mute').control,'mute');
  assert.equal(r('uh can you like set a timer for ten minutes').seconds,600);
});

test('"find the file budget" and "find a file called budget" search by name',()=>{
  const {previewRoute}=require('../src/core/request-routing.cjs');const r=t=>previewRoute(t,{messages:[],now:2e5});
  for(const t of ['find the file budget','find a file called budget','find the file named budget'])assert.deepEqual([r(t).type,r(t).op,r(t).query],['files','search','budget'],t);
  assert.notEqual(r('find the answer to life').type,'files');
});

test('"open reddit in a new tab" opens the site and "open my latest screenshot" opens the newest picture',()=>{
  const {interpretRequest}=require('../src/core/request-routing.cjs');const r=t=>interpretRequest(t,{messages:[],now:2e5});
  assert.equal(r('open reddit in a new tab').type,'website');
  assert.equal(r('open youtube.com in a new tab').type,'address');
  assert.deepEqual([r('open my latest screenshot').type,r('open my latest screenshot').kind],['files','image']);
});
