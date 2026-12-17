'use strict';
// RC47 blocker 1: window focus, position and split must carry the native
// read-back as structured evidence. A success sentence alone is not proof.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {executeAction}=require('../src/core/action-executor.cjs');

const run=(action,result,events=[])=>executeAction(action,{
  prepare:async action=>({action,target:{label:'Connected window'}}),
  authorize:async action=>({action,policy:'ask'}),
  checkPermission:()=>{},
  dispatch:async()=>result,
  onStage:event=>events.push(event)
});

// The exact shapes RC46 dispatchLocal returns after the bridge runs.
const rc46Shapes=[
  [{type:'desktop-focus',index:1},{message:'Focused window 1: Example.',kind:'desktop',committed:true,commitMessage:'The window focus changed before cancellation completed.'}],
  [{type:'desktop-position',index:1,position:'left'},{message:'Window 1 is on the left. The result was verified.',kind:'desktop',committed:true,commitMessage:'The window position changed before cancellation completed.'}],
  [{type:'desktop-split',left:1,right:2},{message:'Window 1 is on the left; window 2 is on the right. Both positions were verified.',kind:'desktop',committed:true,commitMessage:'The window layout was already applied before cancellation completed.'}]
];

test('a window action that returns only a success sentence is reported as uncertain, never verified',async()=>{
  for(const [action,result] of rc46Shapes){
    const events=[];
    await assert.rejects(run(action,result,events),{code:'invalid-result',mayHaveRun:true},action.type);
    assert.equal(events.at(-1).outcome,'uncertain',action.type);
    assert.ok(!events.some(e=>e.stage==='result'),action.type+' must not emit a verified result');
  }
});

// ---- End to end through the real DesktopBridge with a scripted helper ----
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {DesktopBridge}=require('../src/core/desktop-bridge.cjs');
const {dispatchWindowAction}=require('../src/core/desktop-evidence.cjs');

const WORK={x:0,y:0,width:1920,height:1040};
const half=side=>({x:side==='left'?0:960,y:0,width:960,height:1040});
const windowFor=(n,bounds)=>({handle:'A'+n,pid:(process.pid===4000+n?5000:4000)+n,started:'63800000000000000'+n,className:'Fixture',title:'Private title '+n,app:'fixture',minimized:false,maximized:false,resizable:true,bounds});

async function connectedBridge(helper){
  const real=Object.getOwnPropertyDescriptor(process,'platform');
  const placed=new Map();
  const bridge=new DesktopBridge({resources:path.join(__dirname,'..','desktop'),scope:()=>'fixture',serve:false,spawnProcess:()=>{
    const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};
    let raw='';child.stdin.on('data',c=>raw+=c);child.stdin.on('finish',()=>setImmediate(()=>{
      const packet=JSON.parse(raw),n=packet.target?Number(packet.target.handle.slice(1)):0;
      const current=()=>windowFor(n,placed.get(n)||{x:100,y:100,width:800,height:600});
      const reply=helper(packet,{n,current,placed})??(
        packet.action==='version'?{protocol:1,platform:'windows-x64'}:
        packet.action==='windows'?{windows:[1,2,3].map(i=>windowFor(i,{x:100,y:100,width:800,height:600}))}:
        packet.action==='bind'?{bound:true,window:current()}:
        packet.action==='display'?{device:'\\\\.\\DISPLAY1'}:
        packet.action==='position'?(placed.set(n,half(packet.position)),{window:current(),position:packet.position,verified:true,display:'\\\\.\\DISPLAY1',workArea:WORK,expected:half(packet.position)}):
        packet.action==='focus'?{window:current(),focused:true}:
        {window:current()});
      child.stdout.end(JSON.stringify(reply.error?{ok:false,error:reply.error}:{ok:true,data:reply}));child.emit('close',0);
    }));
    return child;
  }});
  Object.defineProperty(process,'platform',{value:'win32'});
  try{await bridge.enable();}finally{Object.defineProperty(process,'platform',real);}
  for(let i=0;i<3;i++){const list=await bridge.candidates();await bridge.allow(list.windows[i].id,'manage');}
  return bridge;
}
const viaUserPath=(bridge,action,events=[])=>executeAction(action,{
  prepare:async action=>({action,target:{label:'Connected window'}}),
  authorize:async action=>({action,policy:'ask'}),
  checkPermission:()=>{},
  dispatch:(intent,signal)=>dispatchWindowAction(bridge,intent,signal),
  onStage:event=>events.push(event)
});
const helper=path.join(__dirname,'..','desktop','native-host','TalbyDesktopHost.exe');
// The bridge refuses to enable unless the sealed helper files match their manifest.
const skip=process.arch!=='x64'?'The bridge only enables on x64 hosts.':!require('node:fs').existsSync(helper)?'Copy the RC46 TalbyDesktopHost.exe (sha256 5b7fa1fd…0695) into desktop/native-host to run the bridge path.':false;

test('focus, position and split pass the native read-back through to a verified result',{skip},async()=>{
  const bridge=await connectedBridge(()=>null);
  try{
    const focus=await viaUserPath(bridge,{type:'desktop-focus',index:1});
    assert.deepEqual(focus.evidence,{state:'verified',method:'win32-foreground',checks:{requested:1,confirmed:1,windows:[{index:1,operation:'focus',verified:true}]}});
    const placed=await viaUserPath(bridge,{type:'desktop-position',index:2,position:'right'});
    assert.deepEqual(placed.evidence.checks.windows[0],{index:2,operation:'position',position:'right',verified:true,expected:half('right'),actual:half('right')});
    const events=[],split=await viaUserPath(bridge,{type:'desktop-split',left:1,right:3},events);
    assert.equal(split.evidence.state,'verified');assert.equal(split.evidence.checks.confirmed,2);
    assert.deepEqual(split.evidence.checks.windows.map(w=>[w.index,w.position]),[[1,'left'],[3,'right']]);
    assert.deepEqual(events.at(-1),{stage:'result',tool:'talby.desktop-split',outcome:'verified',verification:'win32-geometry'});
    for(const result of [focus,placed,split])assert.doesNotMatch(JSON.stringify(result.evidence),/Private title|fixture|DISPLAY/);
  }finally{await bridge.dispose();}
});

test('a rectangle that misses the requested placement is uncertain, not verified',{skip},async()=>{
  const bridge=await connectedBridge((packet,{current,placed,n})=>packet.action==='position'?(placed.set(n,{x:0,y:0,width:700,height:1040}),{window:current(),position:packet.position,verified:true,display:'\\\\.\\DISPLAY1',workArea:WORK,expected:half(packet.position)}):null);
  try{
    const events=[];
    await assert.rejects(viaUserPath(bridge,{type:'desktop-position',index:1,position:'left'},events),{mayHaveRun:true});
    assert.equal(events.at(-1).outcome,'uncertain');
  }finally{await bridge.dispose();}
});

test('a split where only the first window moved reports partial completion with the window that moved',{skip},async()=>{
  const bridge=await connectedBridge(packet=>packet.action==='position'&&packet.position==='right'?{error:{code:'not_verified',message:'The application did not accept the requested size.',mayHaveRun:true}}:null);
  try{
    const events=[],result=await viaUserPath(bridge,{type:'desktop-split',left:2,right:3},events);
    assert.equal(result.evidence.state,'partial');
    assert.deepEqual(result.evidence.checks,{requested:2,confirmed:1,windows:[{index:2,operation:'position',position:'left',verified:true,expected:half('left'),actual:half('left')}]});
    assert.match(result.message,/Only part of the layout was confirmed\. Window 2 is on the left and verified\. Window 3 was not confirmed on the right: The application did not accept/);
    assert.equal(events.at(-1).outcome,'partial');
  }finally{await bridge.dispose();}
});

test('a split that fails before any window moves stays a failure, and cancellation stays cancellation',{skip},async()=>{
  const bridge=await connectedBridge(packet=>packet.action==='position'?{error:{code:'position',message:'Windows rejected the requested window position.',mayHaveRun:true}}:null);
  try{
    const events=[];
    await assert.rejects(viaUserPath(bridge,{type:'desktop-split',left:1,right:2},events));
    assert.equal(events.at(-1).outcome,'uncertain');
    const controller=new AbortController();controller.abort();
    const cancelled=[];
    await assert.rejects(executeAction({type:'desktop-split',left:1,right:2},{signal:controller.signal,prepare:async a=>({action:a}),authorize:async a=>({action:a}),checkPermission:()=>{},dispatch:(i,s)=>dispatchWindowAction(bridge,i,s),onStage:e=>cancelled.push(e)}));
    assert.equal(cancelled.at(-1).outcome,'cancelled');
  }finally{await bridge.dispose();}
});

test('evidence that names the wrong window, a wrong side or extra fields is rejected',async()=>{
  const ok={state:'verified',method:'win32-geometry',checks:{requested:1,confirmed:1,windows:[{index:1,operation:'position',position:'left',verified:true,expected:half('left'),actual:half('left')}]}};
  const result=evidence=>({message:'x',kind:'desktop',committed:true,evidence});
  const {validateActionResult}=require('../src/core/action-registry.cjs');
  assert.ok(validateActionResult('desktop-position',result(ok),{type:'desktop-position',index:1,position:'left'}));
  assert.throws(()=>validateActionResult('desktop-position',result(ok),{type:'desktop-position',index:2,position:'left'}),/evidence/);
  assert.throws(()=>validateActionResult('desktop-position',result(ok),{type:'desktop-position',index:1,position:'right'}),/evidence/);
  assert.throws(()=>validateActionResult('desktop-position',result({...ok,checks:{...ok.checks,windows:[{...ok.checks.windows[0],title:'Private'}]}}),{type:'desktop-position',index:1,position:'left'}),/Unexpected|evidence/);
  assert.throws(()=>validateActionResult('desktop-position',result({...ok,checks:{...ok.checks,windows:[{...ok.checks.windows[0],actual:{x:0,y:0,width:700,height:1040}}]}}),{type:'desktop-position',index:1,position:'left'}),/evidence/);
  assert.throws(()=>validateActionResult('desktop-split',result({...ok,state:'partial',checks:{requested:2,confirmed:2,windows:[]}}),{type:'desktop-split',left:1,right:2}),/evidence/);
  assert.throws(()=>validateActionResult('desktop-focus',result({state:'verified',method:'win32-window'}),{type:'desktop-focus',index:1}),/evidence/);
  assert.throws(()=>validateActionResult('timer',{message:'x',kind:'timer',evidence:{state:'verified',method:'timer-read-back',checks:ok.checks}}),/evidence/);
});

test('when Windows refuses or fails to focus the window, Talby never reports focus',{skip},async()=>{
  const cases=[
    ['refused',packet=>packet.action==='focus'?{error:{code:'focus_denied',message:'Windows needs a click in Talby before this window can be brought forward.',mayHaveRun:true}}:null,/focus has not been verified/],
    ['not confirmed',(packet,{current})=>packet.action==='focus'?{window:current(),focused:false}:null,/did not verify/],
    ['different window',(packet,{current})=>packet.action==='focus'?{window:{...current(),handle:'BEEF'},focused:true}:null,/identity changed/]
  ];
  for(const [name,helper,message] of cases){
    const bridge=await connectedBridge(helper);
    try{
      const events=[];
      await assert.rejects(viaUserPath(bridge,{type:'desktop-focus',index:1},events),error=>message.test(error.message)&&error.mayHaveRun===true,name);
      assert.ok(!events.some(e=>e.stage==='result'),name+': no verified result');
      assert.equal(events.at(-1).outcome,'uncertain',name);
    }finally{await bridge.dispose();}
  }
});
