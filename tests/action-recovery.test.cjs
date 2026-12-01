'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {interpretRequest,previewRoute}=require('../src/core/request-routing.cjs');
const {executeAction}=require('../src/core/action-executor.cjs');
const {ActionDiagnostics}=require('../src/core/action-diagnostics.cjs');
const {prepareTarget}=require('../src/core/action-target.cjs');
const {runPlan}=require('../src/core/plans.cjs');
const {updateTimerRecords}=require('../src/core/timers.cjs');
const {resolveSplit}=require('../src/core/interaction.cjs');
const {ExtensionPolicy}=require('../src/core/extension-policy.cjs');
const {TaskRuntime}=require('../src/core/runtime.cjs');
const scenarios=require('./fixtures/action-scenarios.json');

test('the desktop routing entry matches each frozen recovery scenario',()=>{
  const now=200000;
  for(const {id,text,expect,account,anchor} of scenarios){
    const messages=anchor?[{role:'user',kind:'app',text:anchor.text,time:now-anchor.ageMs}]:[];
    const actual=previewRoute(text,{messages,account,now});
    for(const [key,value] of Object.entries(expect))assert.deepEqual(actual[key],value,id+': '+key);
  }
});

test('connections, quotation boundaries and refusal leave unknown side effects unexecuted',()=>{
  for(const input of [
    'Translate this: “open Notepad and open Spotify”.',
    'Do not open Notepad, but can you open Spotify?',
    'If it is quiet, could you open Spotify?',
    'Could you ask whether I want you to open Calculator?'
  ])assert.equal(interpretRequest(input).type,'ai',input);
  assert.equal(interpretRequest('Set a timer for five minutes and tell someone to call me.').reason,'incomplete-workflow');
  assert.equal(interpretRequest('Open YouTube and then read the shared page.').reason,'incomplete-workflow');
  assert.equal(interpretRequest('Set a timer for one hour and twenty minutes.').seconds,4800);
  assert.equal(interpretRequest('Save note: “set a timer and open Calculator”.').type,'note');
  assert.equal(interpretRequest('Hey Talby, divide my screen in two, open Google Analytics on one side, analyze my website and create a report.').reason,'integration-unavailable');
});

test('one execution envelope records permission before dispatch and verifies the returned evidence',async()=>{
  const tracker=new ActionDiagnostics(null);
  const taskId=randomUUID(),action={type:'app',target:'spotify'},events=[];
  tracker.record(taskId,{stage:'planned',category:'local-utilities',available:['talby.app','private-path'],tool:'talby.app',query:'Sensitive text',required:['apps.launch','private-scope']});
  const options={scope:'fixture',taskId,prepare:async action=>({action,target:{label:'private title'}}),
    authorize:async action=>{events.push('permission');return {action,policy:'ask'};},checkPermission:()=>{},beforeDispatch:()=>events.push('checkpoint'),
    dispatch:async()=>{events.push('dispatch');return {kind:'app',message:'Verified example',evidence:{state:'verified',method:'win32-window'}};},
    onStage:event=>tracker.record(taskId,event)};
  const result=await executeAction(action,options);
  assert.deepEqual(events,['permission','checkpoint','dispatch']);
  assert.deepEqual(result.evidence,{state:'verified',method:'win32-window'});
  const trace=tracker.snapshot().recent;
  assert.deepEqual(trace.map(event=>event.stage),['planned','permission-check','authorized','started','result']);
  assert.equal(trace.at(-1).verification,'win32-window');
  assert.deepEqual(trace[0].available,['talby.app']);
  assert.equal(JSON.stringify(trace).includes('private'),false);
  await assert.rejects(executeAction(action,{...options,authorize:async()=>{throw new Error('Denied with private title');}}),{notStarted:true});
  assert.deepEqual(events,['permission','checkpoint','dispatch']);
  assert.equal(tracker.snapshot().recent.at(-1).reason,'permission');
  await assert.rejects(executeAction(action,{...options,dispatch:async()=>({kind:'ai',message:'I opened it!'})}),{mayHaveRun:true,code:'invalid-result'});
  assert.equal(tracker.snapshot().recent.at(-1).reason,'verification');
});

test('a window replacement after approval cannot run against the same displayed number',async()=>{
  let grant={index:1,id:'old',mode:'manage',title:'Original'};
  const desktop={snapshot:()=>({enabled:true,windows:[grant]})};
  let dispatched=false;
  const action={type:'desktop-position',index:1,position:'right'};
  await assert.rejects(executeAction(action,{
    prepare:action=>prepareTarget(action,{desktop}),
    authorize:async action=>{grant={...grant,id:'new'};return {action,policy:'ask'};},
    checkPermission:()=>{},
    dispatch:async()=>{dispatched=true;}
  }),{notStarted:true,code:'resource-permission'});
  assert.equal(dispatched,false);
});

test('a read-only folder reports the scoped denial before authorization or dispatch',async()=>{
  const events=[];
  const folders={folder:async()=>({id:randomUUID(),label:'Notes',mode:'read'})};
  await assert.rejects(executeAction({type:'folder-create',folder:'Notes',relative:'blocked.txt',text:'Example'},{
    prepare:action=>prepareTarget(action,{scope:'fixture',folders}),
    authorize:async()=>assert.fail('Authorization cannot elevate a read-only folder.'),
    checkPermission:()=>assert.fail('A read-only folder has no authorization to check.'),
    dispatch:async()=>assert.fail('A read-only folder cannot dispatch a write.'),
    onStage:event=>events.push(event)
  }),{code:'resource-permission',notStarted:true,message:/reading only.*Read & create new files/});
  assert.deepEqual(events,[{stage:'error',tool:'talby.folder-create',reason:'permission',outcome:'denied',notStarted:true}]);
});

test('an action plan keeps dispatch, verification and prior receipts separate inside its conversation',async()=>{
  const runtime=new TaskRuntime();
  const context={scope:'local',conversationId:'one'};
  const rows=[{title:'Open a page',risk:'moderate'},{title:'Read timers',risk:'low'}];
  await runtime.run(async()=>{
    runtime.actionStage(0,{stage:'started'});
    assert.equal(runtime.taskSnapshot(context).actions[0].proof,'pending');
    runtime.actionStage(0,{stage:'returned'});
    assert.deepEqual(runtime.taskSnapshot(context).actions.map(action=>[action.execution,action.proof]),[['ran','checking'],['planned','pending']]);
    runtime.actionStage(0,{stage:'result',outcome:'handoff',verification:'browser-url-handoff'});
    runtime.actionStage(1,{stage:'started'});
    runtime.actionStage(1,{stage:'error',outcome:'denied',notStarted:true,reason:'permission'});
    assert.equal(runtime.taskSnapshot({...context,conversationId:'two'}),null);
    return {message:'Delivered to the browser'};
  },{...context,actions:rows});
  const view=runtime.taskSnapshot(context);
  assert.deepEqual(view.actions.map(action=>[action.execution,action.proof]),[['ran','handoff'],['not-run','pending']]);
  view.actions[0].proof='verified';
  assert.equal(runtime.taskSnapshot(context).actions[0].proof,'handoff');
});

test('a receipt cannot substitute another app under the same action contract',async()=>{
  await assert.rejects(executeAction({type:'app',target:'word'},{
    prepare:async action=>({action,target:{label:'Microsoft Word'}}),
    authorize:async()=>({action:{type:'app',target:'excel'},policy:'allow'}),
    checkPermission:()=>assert.fail('The substituted action should never reach the live permission check.'),
    dispatch:async()=>assert.fail('The substituted action should never dispatch.')
  }),{notStarted:true,code:'permission-unavailable'});
});

test('revoking a capability while a workflow checkpoints prevents its pending side effect',async()=>{
  const scope='fixture',taskId=randomUUID(),action={type:'app',target:'word'};
  const permission=new ExtensionPolicy({scope:()=>scope,task:()=>taskId,load:async()=>null,save:async()=>{}});
  let dispatched=false;
  await assert.rejects(executeAction(action,{
    scope,taskId,
    prepare:async action=>({action,target:{label:'Microsoft Word'}}),
    authorize:(action,options)=>permission.authorize(action,options),
    checkPermission:(action,receipt)=>permission.assertDispatchAllowed(action,{scope,taskId,receipt}),
    beforeDispatch:()=>permission.policy(scope,{tool:'talby.app',policy:'blocked'}),
    dispatch:async()=>{dispatched=true;}
  }),{notStarted:true,code:'permission-denied'});
  assert.equal(dispatched,false);
});

test('a pending tighter policy takes effect before its disk write and compound actions inherit the denial',async()=>{
  const scope='fixture',taskId=randomUUID();
  let startSave,finishSave;
  const saving=new Promise(resolve=>{startSave=resolve;});
  const barrier=new Promise(resolve=>{finishSave=resolve;});
  const permission=new ExtensionPolicy({scope:()=>scope,task:()=>taskId,load:async()=>null,save:()=>{startSave();return barrier;}});
  const action={type:'spotify-find',query:'Fixture track',play:true};
  const receipt=await permission.authorize(action,{taskId});
  assert.throws(()=>permission.assertDispatchAllowed(action,{taskId,receipt:{...receipt}}),{code:'permission-denied'});
  const write=permission.policy(scope,{tool:'talby.spotify-media',policy:'blocked'});
  await saving;
  try{
    assert.throws(()=>permission.assertDispatchAllowed(action,{taskId,receipt}),{code:'permission-denied'});
  }finally{finishSave();await write;}
  await assert.rejects(permission.authorize(action,{taskId}),{code:'permission-denied'});
  assert.equal((await permission.authorize({...action,play:false},{taskId})).policy,'existing');
});

test('the named split follow-up can disambiguate only a matching connected window',()=>{
  const expiresAt=Date.now()+60000;
  const windows=[
    {id:'chrome1',index:1,app:'chrome',title:'Example A - Google Chrome',mode:'manage',expiresAt},
    {id:'chrome2',index:2,app:'chrome',title:'Example B - Google Chrome',mode:'manage',expiresAt},
    {id:'spotify3',index:3,app:'Spotify',title:'Spotify',mode:'manage',expiresAt}
  ];
  const first=resolveSplit({slots:{requested:{left:'chrome',right:'spotify'}}},'',windows);
  assert.equal(first.slots.chooseSide,'left');
  assert.equal(first.needsWindowAccess,undefined);
  assert.equal(resolveSplit(first,'window 3',windows).intent,undefined);
  assert.deepEqual(resolveSplit(first,'window two',windows).intent,{type:'desktop-split',left:2,right:3});
});

test('workflow preserves completed outcomes when cancelled or when a later checkpoint cannot be written',async()=>{
  const steps=[{type:'timer',seconds:3},{type:'app',target:'notepad'},{type:'timer',seconds:9}];
  const ac=new AbortController(),seen=[];
  const run=async(action,_signal,index,prepared,mark)=>{
    assert.equal(prepared.index,index);await mark();seen.push(action.type);
    if(index===0)ac.abort();
    return {message:'Saved',kind:'timer'};
  };
  const preflight=async(_action,_signal,index)=>({index});
  const cancellation=await runPlan(steps,run,ac.signal,preflight,{prepareDispatch:true,before:async()=>{},after:async()=>{}});
  assert.equal(cancellation.cancelled,true);
  assert.equal(cancellation.completed.length,1);
  assert.deepEqual(seen,['timer']);
  const interrupted=await runPlan(steps,async(action,_signal,index,_prepared,mark)=>{
    await mark();return {message:'Verified',kind:action.type};
  },null,preflight,{prepareDispatch:true,before:async()=>{},after:async index=>{if(index===1)throw new Error('disk');}});
  assert.equal(interrupted.checkpointFailed,true);
  assert.equal(interrupted.mayHaveRun,true);
  assert.equal(interrupted.failedStep,2);
  assert.deepEqual(interrupted.completed.map(item=>item.result.kind),['timer','app']);
});

test('known non-dispatch releases the current checkpoint without making uncertain launches replayable',async()=>{
  const step={type:'app',target:'notepad'};
  let released=0;
  const run=(mayHaveRun)=>runPlan([step],async(_step,_signal,_index,_prepared,mark)=>{
    await mark();throw Object.assign(new Error('fixture launch failed'),{notStarted:!mayHaveRun,mayHaveRun});
  },null,null,{prepareDispatch:true,before:async()=>{},release:async()=>released++});
  await run(false);
  assert.equal(released,1);
  assert.equal((await run(true)).mayHaveRun,true);
  assert.equal(released,1);
});

test('read-back mismatch and a failure to save are different timer outcomes',()=>{
  const previous=[{id:'prior'}],next=[{id:'new'}],db={timers:previous};
  assert.throws(()=>updateTimerRecords(db,next,{save:()=>{throw new Error('disk');}}),{notStarted:true});
  assert.equal(db.timers,previous);
  assert.throws(()=>updateTimerRecords(db,next,{save:()=>{},read:()=>previous}),{mayHaveRun:true});
  assert.equal(db.timers,next);
  assert.doesNotThrow(()=>updateTimerRecords(db,next,{save:()=>{},read:()=>JSON.parse(JSON.stringify(next))}));
});

test('metadata trace is bounded and does not turn interrupted actions into resumable actions',async()=>{
  const obsolete=Date.now()-8*86400000,id=randomUUID(),now=Date.now();
  let saved={schema:1,events:[{at:obsolete,stage:'finished',outcome:'completed'},{at:now-10,stage:'started',taskId:id,tool:'talby.app',model:'user@example.invalid',text:'private prompt'}]};
  const diagnostics=new ActionDiagnostics({load:async()=>saved,save:async data=>{saved=data;}},{now:()=>now});
  await diagnostics.load();
  await diagnostics.flush();
  assert.deepEqual(diagnostics.snapshot().recent.map(item=>item.stage),['started','finished']);
  assert.equal(saved.events[1].outcome,'abandoned');
  assert.equal(JSON.stringify(saved).includes('private'),false);
  assert.equal(JSON.stringify(saved).includes('@'),false);
  for(let i=0;i<180;i++)diagnostics.record(null,{stage:'speech',reason:'voice-empty'});
  await diagnostics.flush();
  assert.equal(diagnostics.snapshot().recent.length,144);
});
