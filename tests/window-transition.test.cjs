'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runCloudAction}=require('../src/core/cloud-actions.cjs');
const {observeLaunch,hasStatus}=require('../src/core/window-transition.cjs');
test('ending a planning turn does not mark unconfirmed work as completed',async()=>{
  const {TaskRuntime}=require('../src/core/runtime.cjs');
  for(const [outcome,status] of Object.entries({done:'completed',approval:'waiting',unproven:'waiting',stuck:'failed',refused:'failed',paused:'waiting'})){
    const runtime=new TaskRuntime();
    await runtime.run(async()=>({actionOutcome:outcome,message:'Check result'}));
    assert.equal(runtime.taskSnapshot().status,status);
  }
});
const source={app:'Code',handle:'1',pid:11,title:'Project'};
const frame=(window,names)=>({window,items:names.map((name,i)=>({name,kind:'Button',ref:String(i)}))});
const reply=steps=>JSON.stringify({steps,finished:false,expect:'',say:''});
for(const [name,app] of [['Word','WINWORD.EXE'],['Excel','excel'],['Firefox','firefox'],['VS Code','Code'],['Outlook','olk']]){
  test('confirm stable '+name+' process after a delayed launch',async()=>{
    let reads=0;
    const r=await observeLaunch({name,source:{...source,app:'other'},look:async()=>({window:++reads<3?null:{app,pid:5,handle:'2'}}),
      delay:async()=>{},paused:()=>false,refusal:()=>false});
    assert.equal(r.state,'verified');assert.equal(reads,4);
  });
}
test('switching apps drops stale input and requests a fresh plan',async()=>{
  let active=source,asks=0,pressed=false;
  const result=await runCloudAction({goal:'Review the document. Stop when Review approved appears.',capable:true,settle:0,
    look:async()=>frame(active,['Review','More','Settings']),words:async()=>pressed?'Review approved':'',
    keys:async()=>assert.fail('stale paste'),open:async()=>{active={app:'WINWORD',handle:'2',pid:22};},
    click:async()=>{pressed=true;active={...active,pid:33};},
    ask:async()=>++asks===1?reply([{do:'open',name:'Word'},{do:'key',combo:'ctrl+v'}]):reply([{do:'click',n:1}])});
  assert.equal(asks,2);assert.equal(result.state,'done');assert.ok(result.run.multipleWindows);
});
test('button labels and edit fields cannot prove a user-defined milestone',()=>{
  assert.equal(hasStatus('Published',frame(source,['Published']),'Published'),false);
  assert.equal(hasStatus('Published',{items:[{kind:'Edit',name:'Title'}]},'Published'),false);
  assert.equal(hasStatus('Published',frame(source,[]),'Not published'),false);
});
test('a different process with the requested title never receives input',async()=>{
  let active=source;
  const result=await runCloudAction({goal:'Work on the report',capable:true,settle:0,
    look:async()=>frame(active,['Review','More','Settings']),words:async()=>'',
    keys:async()=>assert.fail('wrong target'),open:async()=>{active={title:'Word',app:'other',handle:'2',pid:22};},
    ask:async()=>reply([{do:'open',name:'Word'},{do:'key',combo:'ctrl+v'}])});
  assert.equal(result.state,'unproven');
});
