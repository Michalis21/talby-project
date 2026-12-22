'use strict';
// Screen-help phrasings that used to fall through to the cloud AI (found by probing, CAT-A317).
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const go=t=>interpretRequest(t,{messages:[]});
test('"where is / where do I click" points at the control instead of asking the AI',()=>{
  for(const [t,q] of [['where is the search bar','search bar'],['where do i click to export','export'],['where can I click to save','save'],['where do i find the export option','export'],['where do i go to settings','settings'],['where do i find the print button','print'],['where is the toolbar','toolbar']]){const r=go(t);assert.deepEqual([r.type,r.op,r.query],['numbers','find',q],t);}
  for(const t of ['where is my phone','where do i live','where do I find a good pizza place'])assert.equal(go(t).type,'ai',t);
});
test('"what am I looking at" reads the window on the PC; "read the error aloud" reads the error',()=>{
  for(const t of ['what am I looking at','explain this screen','describe my screen','what is this window'])assert.deepEqual([go(t).type,go(t).topic],['help','screen-ask'],t);
  for(const t of ['read the error aloud','read me the error message out loud'])assert.deepEqual([go(t).topic,go(t).what],['screen-read','error'],t);
  assert.equal(go('what am i looking at in this photo').type,'ai');
});
test('"open the third tab" switches to tab 3',()=>{
  for(const [t,k] of [['open the third tab','ctrl+3'],['show the second tab','ctrl+2'],['select the first tab','ctrl+1']])assert.equal(go(t).combo,k,t);
});
