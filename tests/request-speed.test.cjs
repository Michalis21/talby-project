'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixTypos,fixWord}=require('../src/core/typo-fix.cjs');
const {rx}=require('../src/core/rx.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
test('plurals of command words are not typos',()=>{
  for(const w of ['words','timers','folders','alarms','windows'])assert.equal(fixWord(w),null,w);
  assert.equal(fixTypos('Explain photosynthesis in simple words'),null);
  assert.equal(fixWord('timmer'),'timer');assert.equal(fixWord('timmer'),'timer','the remembered answer is the same');
  assert.equal(interpretRequest('opne chrome',{messages:[]}).type,'app');
});
test('patterns are compiled once, and ones that remember a position are never shared',()=>{
  assert.equal(rx('^a(b)$','i'),rx('^a(b)$','i'));
  assert.notEqual(rx('^a(b)$','i'),rx('^a(b)$'));
  assert.notEqual(rx('a','g'),rx('a','g'));
  assert.deepEqual(rx('^a(b)$','i').exec('AB').slice(),['AB','B']);
  for(let i=0;i<700;i++)rx('^x'+i+'$');
  assert.ok(rx('^x5$').test('x5'),'still correct after the cache starts again');
});
test('the same request always gives the same answer',()=>{
  for(const t of ['Set a timer for 5 minutes','Is there an error on my screen?','switch to Chrome','add up the numbers on my screen'])
    assert.deepEqual(interpretRequest(t,{messages:[],now:1e12}),interpretRequest(t,{messages:[],now:1e12}),t);
});
test('window updates leave out the fixed action list, and the extensions panel keeps the one it has',()=>{
  const fs=require('node:fs'),path=require('node:path'),read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),main=read('src/main.cjs'),ui=read('src/ui/extensions-ui.js');
  assert.doesNotMatch(main,/send\('talby:update',snapshot\(\)\)/);assert.match(main,/const state=lightSnapshot\(\);/);
  assert.match(main,/handle\('snapshot',\(\)=>\{bridgeReady=true;return snapshot\(\);\}\)/,'the first snapshot is still complete');
  assert.match(ui,/actions:Array\.isArray\(data\.actions\)\?data\.actions:latest\.actions/);
});
