'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {TaskRuntime}=require('../src/core/runtime.cjs'),{runPlan}=require('../src/core/plans.cjs'),visual=require('../src/ui/action-visuals.js');
test('Windows activation handoff waits without success and a plan never replays or runs later steps',async()=>{
  const runtime=new TaskRuntime(),states=[],executed=[];runtime.on('state',state=>states.push(state.state));
  const denied=Object.assign(new Error('Windows needs a click in Talby.'),{needsInput:true,mayHaveRun:true});
  await assert.rejects(runtime.run(async signal=>{const result=await runPlan([{type:'timer',seconds:3},{type:'desktop-focus',index:2},{type:'app',target:'calculator'}],async step=>{executed.push(step.type);if(step.type==='desktop-focus')throw denied;return {message:'Verified timer created'};},signal);assert.equal(result.completed.length,1);assert.equal(result.failedStep,2);throw Object.assign(new Error(result.error),{needsInput:result.needsInput,mayHaveRun:result.mayHaveRun});}),e=>e.needsInput===true&&e.mayHaveRun===true);
  assert.deepEqual(executed,['timer','desktop-focus']);assert.equal(runtime.state,'waiting');assert.ok(!states.includes('success'));assert.equal(runtime.controller,null);assert.equal(visual.phaseFor('waiting'),'paused');
  const result=await runtime.run(async()=>({message:'Window focus verified.',committed:true}));assert.equal(result.message,'Window focus verified.');assert.equal(runtime.state,'success');
});
