'use strict';
// A window step that only partly completed must not let later steps run on
// top of a layout the user has not checked.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {runPlan}=require('../src/core/plans.cjs');

const partialSplit={message:'Only part of the layout was confirmed.',kind:'desktop',committed:true,evidence:{state:'partial',method:'win32-geometry',checks:{requested:2,confirmed:1,windows:[]}}};

test('a partial window step stops the plan before the next step',async()=>{
  const ran=[];
  const result=await runPlan([{type:'desktop-split',left:1,right:2},{type:'app',target:'calculator'}],async step=>{ran.push(step.type);return step.type==='desktop-split'?partialSplit:{message:'ok'};},new AbortController().signal);
  assert.deepEqual(ran,['desktop-split']);
  assert.equal(result.completed.length,1);
  assert.equal(result.failedStep,2);
  assert.match(result.error,/Step 1 only partly completed/);
});

test('a partial result on the last step and other partial handoffs keep their existing behavior',async()=>{
  const last=await runPlan([{type:'timer',seconds:5},{type:'desktop-split',left:1,right:2}],async step=>step.type==='timer'?{message:'timer'}:partialSplit,new AbortController().signal);
  assert.equal(last.failedStep,null);assert.equal(last.completed.length,2);
  const ran=[];
  const spotify=await runPlan([{type:'spotify-find',query:'calm',play:true},{type:'timer',seconds:5}],async step=>{ran.push(step.type);return {message:'sent',evidence:{state:'partial',method:'spotify-uri'}};},new AbortController().signal);
  assert.deepEqual(ran,['spotify-find','timer']);assert.equal(spotify.failedStep,null);
});
