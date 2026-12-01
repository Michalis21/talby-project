'use strict';
// A window change counts as verified only when the adapter reports a native
// read-back. A bare success message is uncertain and is never retried.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {executeAction}=require('../src/core/action-executor.cjs');
const {actionContract}=require('../src/core/action-registry.cjs');
const run=(action,result,events=[])=>executeAction(action,{scope:'fixture',taskId:'task',
  prepare:async action=>({action,target:{label:'fixture'}}),authorize:async action=>({action,policy:'ask'}),checkPermission:()=>{},
  dispatch:async()=>{events.push('dispatch');return result;},onStage:event=>events.push(event.stage+':'+(event.outcome||''))});
const rect={x:0,y:0,width:960,height:1040},right={x:960,y:0,width:960,height:1040};
function readBack(action){
  if(action.type==='desktop-focus')return {state:'verified',method:'win32-foreground',checks:{requested:1,confirmed:1,windows:[{index:1,operation:'focus',verified:true}]}};
  if(action.type==='desktop-position')return {state:'verified',method:'win32-geometry',checks:{requested:1,confirmed:1,windows:[{index:1,operation:'position',position:'left',verified:true,expected:rect,actual:rect}]}};
  return {state:'verified',method:'win32-geometry',checks:{requested:2,confirmed:2,windows:[{index:1,operation:'position',position:'left',verified:true,expected:rect,actual:rect},{index:2,operation:'position',position:'right',verified:true,expected:right,actual:right}]}};
}
for(const action of [{type:'desktop-split',left:1,right:2},{type:'desktop-position',index:1,position:'left'},{type:'desktop-focus',index:1}]){
  test(action.type+' without native read-back is uncertain, not verified',async()=>{
    const events=[];
    await assert.rejects(run(action,{kind:'desktop',message:'Arranged the windows.'},events),{code:'invalid-result',mayHaveRun:true});
    assert.equal(events.filter(e=>e==='dispatch').length,1);
    assert.equal(events.at(-1),'error:uncertain');
  });
  // Merged candidate: a bare {method:'win32-window'} claim is not enough. The
  // evidence must name the read-back method and confirm each requested window
  // (see tests/desktop-evidence.test.cjs for the end-to-end bridge cases).
  test(action.type+' with a bare verified claim and no window checks is still uncertain',async()=>{
    await assert.rejects(run(action,{kind:'desktop',message:'Placed.',evidence:{state:'verified',method:'win32-window'}}),{code:'invalid-result',mayHaveRun:true});
  });
  test(action.type+' with native read-back is verified',async()=>{
    const evidence=readBack(action);
    const result=await run(action,{kind:'desktop',message:'Placed.',evidence});
    assert.deepEqual(result.evidence,evidence);
  });
}
test('everyday mutating actions never retry automatically after an uncertain outcome',()=>{
  for(const type of ['timer','app','spotify-media','spotify-find','desktop-position','desktop-split']){
    assert.equal(actionContract(type).retry.automaticAttempts,0,type);
    assert.equal(actionContract(type).retry.onUncertainOutcome,'inspect-source-before-user-retry',type);
  }
});
test('desktop-inspect keeps its read-only inventory evidence',async()=>{
  const result=await run({type:'desktop-inspect',index:1},{kind:'desktop',message:'Window 1 is Chrome.'});
  assert.deepEqual(result.evidence,{state:'verified',method:'win32-window'});
});
