'use strict';
const {makeTempDir,removeTempDir,copyTree}=require('../scripts/safe-temp.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto');
const {BrowserBridge}=require('../src/core/browser-bridge.cjs'),{frame,BrowserFrames,MAX_FRAME}=require('../src/core/browser-wire.cjs'),config=require('../src/browser-config.json');
const {TaskRuntime}=require('../src/core/runtime.cjs'),{parseIntent}=require('../src/core/intent.cjs'),{parseLocalPlan}=require('../src/core/plans.cjs');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate){const end=Date.now()+5000;while(Date.now()<end){const result=predicate();if(result)return result;await wait(10);}throw new Error('Browser fixture did not reach the expected state.');}
async function fixture(t){
  const temp=makeTempDir('browser-tests');let scope='local';const children=[],closed=new Set(),bridge=new BrowserBridge({dir:path.join(temp,'bridge'),resources:path.resolve(__dirname,'../browser'),scope:()=>scope,requestTimeout:180,approvalTimeout:4000});
  t.after(async()=>{bridge.dispose();await Promise.all(children.map(child=>new Promise(resolve=>{if(closed.has(child)){resolve();return;}child.once('close',resolve);child.kill();})));removeTempDir(temp);});
  await bridge.setup({register:false});
  function chrome(origin='chrome-extension://'+config.extensionId+'/'){
    const child=spawn(path.join(temp,'bridge/TalbyBrowserHost.exe'),[origin],{stdio:['pipe','pipe','pipe'],windowsHide:true}),events=[];children.push(child);child.on('close',()=>closed.add(child));child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});const parser=new BrowserFrames(e=>events.push(e),()=>{});child.stdout.on('data',bytes=>parser.push(bytes));
    return {child,events,send:e=>child.stdin.write(frame(e)),find:predicate=>until(()=>events.find(predicate)),closed:()=>until(()=>closed.has(child))};
  }
  return {temp,bridge,chrome,setScope:value=>{scope=value;bridge.resetContext();}};
}
test('browser framing preserves Greek across arbitrary chunks and rejects oversized or non-object payloads',()=>{
  const values=[],errors=[],parser=new BrowserFrames(v=>values.push(v),e=>errors.push(e));const packet=Buffer.concat([frame({text:'Μην ανοίξεις το GitHub.'}),frame({type:'two'})]);for(const byte of packet)parser.push(Buffer.from([byte]));assert.deepEqual(values,[{text:'Μην ανοίξεις το GitHub.'},{type:'two'}]);assert.equal(errors.length,0);
  const invalid=Buffer.alloc(4);invalid.writeUInt32LE(MAX_FRAME+1);parser.push(invalid);assert.equal(errors.length,1);assert.equal(parser.pending.length,0);parser.push(frame({ignored:true}));assert.equal(values.length,2);
});
test('startup restores an opted-in Chrome bridge without restoring prior tab grants', {skip:process.platform!=='win32'},async t=>{
  const {bridge,chrome}=await fixture(t);
  const previousPipe=bridge.pipeName;
  bridge.dispose();
  const restored=new BrowserBridge({dir:bridge.dir,resources:bridge.resources,scope:()=> 'local'});
  t.after(()=>restored.dispose());
  const runHost=restored.host.bind(restored);
  let status={registered:false,configured:true};
  restored.host=(args,input)=>args[0]==='--status'?Promise.resolve(status):runHost(args,input);
  await restored.restoreExtension();
  assert.equal(restored.snapshot().extensionEnabled,false);
  assert.equal(restored.snapshot().state,'error');
  assert.match(restored.snapshot().message,/no longer registered to this Talby profile/);
  status={registered:true,configured:true};
  await restored.restoreExtension();
  assert.notEqual(restored.pipeName,previousPipe);
  assert.equal(restored.snapshot().extensionEnabled,true);
  assert.equal(restored.snapshot().connected,0);
  assert.deepEqual(restored.snapshot().shared,[]);
  const client=chrome();
  await client.find(e=>e.type==='session');
  client.send({type:'extension-info',version:'0.2.5'});
  await client.find(e=>e.type==='ready');
  assert.equal(restored.snapshot().extensionConnected,1);
  assert.deepEqual(restored.snapshot().shared,[]);
  await restored.disable();
  await client.closed();
  assert.equal(restored.snapshot().enabled,false);
});
test('actual Windows native host uses DPAPI and an authenticated pipe with an explicit Chrome protocol fixture', {skip:process.platform!=='win32'},async t=>{
  const {bridge,temp,chrome,setScope}=await fixture(t),stored=await fs.readFile(path.join(temp,'bridge/bridge.json'),'utf8');assert.ok(!stored.includes(bridge.token));assert.ok(JSON.parse(stored).protectedToken);const manifest=JSON.parse(await fs.readFile(path.join(temp,'bridge/com.talby.browser.json'),'utf8'));assert.deepEqual(manifest.allowed_origins,['chrome-extension://'+config.extensionId+'/']);
  const client=chrome();await client.find(e=>e.type==='session');assert.equal(bridge.snapshot().connected,0);client.send({type:'extension-info',version:'0.2.5'});await client.find(e=>e.type==='ready');assert.equal(bridge.snapshot().connected,1);
  const grantId=randomUUID(),url='https://example.test/project?private=omitted';client.send({type:'grant',id:grantId,tabId:1,title:'Protocol fixture',url,mode:'read',expiresAt:Date.now()+300000});await until(()=>bridge.snapshot().shared.length===1);assert.equal(bridge.snapshot().shared[0].url,'https://example.test/project');
  async function read(){const result=bridge.read(grantId),action=await client.find(e=>e.type==='action'&&e.action==='read'&&!e.used);action.used=true;client.send({type:'result',id:action.id,ok:true,data:{url,title:'Protocol fixture',text:'Καλημέρα από τη δοκιμή.',snapshotId:randomUUID(),elements:[{ref:randomUUID(),role:'button',label:'Fixture button',editable:false},{ref:randomUUID(),role:'input',label:'Fixture field',editable:true}]}});return result;}
  assert.equal((await read()).text,'Καλημέρα από τη δοκιμή.');await assert.rejects(bridge.interact(grantId,{action:'click',index:1}),/interactions/);assert.equal(bridge.snapshot().approval,null);assert.equal(bridge.request,undefined);
  client.send({type:'grant',id:grantId,tabId:1,title:'Protocol fixture',url,mode:'interact',expiresAt:Date.now()+300000});await until(()=>bridge.snapshot().shared[0]?.mode==='interact');await read();
  const denied=bridge.interact(grantId,{action:'click',index:1});const deniedResult=assert.rejects(denied,/not approved/);await until(()=>bridge.snapshot().approval);bridge.approve(bridge.snapshot().approval.id,false);await deniedResult;assert.equal(client.events.filter(e=>e.type==='action'&&e.action==='click').length,0);
  const typed=bridge.interact(grantId,{action:'type',index:2,value:'Καλημέρα'});await until(()=>bridge.snapshot().approval);assert.equal(bridge.snapshot().approval.value,'Καλημέρα');assert.equal(client.events.filter(e=>e.type==='action'&&e.action==='type').length,0);bridge.approve(bridge.snapshot().approval.id,true);const action=await client.find(e=>e.type==='action'&&e.action==='type');assert.equal(action.value,'Καλημέρα');client.send({type:'result',id:action.id,ok:true,data:{url,completed:true}});assert.equal((await typed).completed,true);assert.equal(bridge.grant(grantId).snapshot,null);
  setScope('account:other');assert.deepEqual(bridge.snapshot().shared,[]);await client.closed();
});
test('native host rejects another extension origin and oversized Chrome frames without replay', {skip:process.platform!=='win32'},async t=>{
  const {bridge,chrome}=await fixture(t),wrong=chrome('chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/');await wrong.closed();assert.equal(wrong.child.exitCode,2);assert.equal(bridge.snapshot().connected,0);
  const client=chrome();await client.find(e=>e.type==='session');client.send({type:'extension-info',version:'0.2.5'});await client.find(e=>e.type==='ready');const bad=Buffer.alloc(4);bad.writeUInt32LE(MAX_FRAME+1);client.child.stdin.write(bad);await client.closed();await until(()=>bridge.snapshot().connected===0);assert.deepEqual(bridge.snapshot().shared,[]);
});
test('browser approval aborts before dispatch and response timeouts never auto-retry', {skip:process.platform!=='win32'},async t=>{
  const {bridge,chrome}=await fixture(t),client=chrome();await client.find(e=>e.type==='session');client.send({type:'extension-info',version:'0.2.5'});await client.find(e=>e.type==='ready');const id=randomUUID(),url='https://example.test/';client.send({type:'grant',id,tabId:1,title:'Fixture',url,mode:'interact',expiresAt:Date.now()+300000});await until(()=>bridge.snapshot().shared.length===1);
  const reading=bridge.read(id),failed=assert.rejects(reading,/not respond/);await failed;assert.equal(client.events.filter(e=>e.type==='action').length,1);
  bridge.grant(id).snapshot={id:randomUUID(),elements:[{ref:randomUUID(),role:'button',label:'Fixture',editable:false}]};const abort=new AbortController(),click=bridge.interact(id,{action:'click',index:1},abort.signal),cancelled=assert.rejects(click,/cancelled before approval/);await until(()=>bridge.snapshot().approval);abort.abort();await cancelled;assert.equal(bridge.snapshot().approval,null);assert.equal(client.events.filter(e=>e.type==='action'&&e.action==='click').length,0);
});
test('browser commands share polite request grammar and keep literal typing separate from actions',()=>{
  const cases=[['Show shared browser tabs',{type:'browser-tabs'}],['Read the shared page',{type:'browser-read'}],['Click browser item 3',{type:'browser-click',index:3}],['Type "Μην ανοίξεις calculator and then delete files" into browser item 2',{type:'browser-type',index:2,value:'Μην ανοίξεις calculator and then delete files'}],['Scroll browser down',{type:'browser-scroll',direction:'down'}]];
  for(const prefix of ['','Please ','Could you please ','I want you to ',"I'd like you to ",'I would like to ','Can you kindly '])for(const [text,expected]of cases)assert.deepEqual(parseIntent(prefix+text),expected);
  assert.equal(parseLocalPlan(cases[3][0]),null);assert.deepEqual(parseIntent('Μπορείς να μου πατήσεις το στοιχείο 3 του browser'),cases[2][1]);assert.deepEqual(parseIntent('Θέλω να κυλήσεις τον browser κάτω'),cases[4][1]);
  for(const text of ['Do not click browser item 3','Explain how to read this page','Μην πατήσεις το στοιχείο 3 του browser'])assert.equal(parseIntent(text).type,'ai');
  for(const text of ['Click browser item 0','Click browser item 81','Read browser tab 0','Read browser tab 21'])assert.throws(()=>parseIntent(text));
  assert.deepEqual(parseIntent('Could you read the shared Chrome tab?'),{type:'browser-read'});
  assert.deepEqual(parseIntent('Διάβασε την κοινοποιημένη καρτέλα στο Chrome'),{type:'browser-read'});
  assert.deepEqual(parseIntent('Read the active Chrome tab'),{type:'browser-read'});
  assert.equal(parseIntent('Open Chrome and find the latest information about trains').type,'clarify');
});
test('runtime retains an explicit uncertain outcome after browser dispatch and a verified non-file completion',async()=>{
  const runtime=new TaskRuntime();await assert.rejects(runtime.run(async()=>{runtime.cancel();throw Object.assign(new Error('The browser action may already have run. Check the page before trying again.'),{mayHaveRun:true});}),error=>error.cancelled===true&&error.mayHaveRun===true&&/Check the page/.test(error.message));assert.match(runtime.message,/may already have run/);
  const completed=await runtime.run(async()=>{runtime.cancel();return {message:'Click dispatched.',committed:true,commitMessage:'The browser interaction was already dispatched before cancellation completed.'};});assert.equal(completed.cancelledAfterCommit,true);assert.match(runtime.message,/browser interaction/);assert.doesNotMatch(runtime.message,/file was saved/);
});
test('cancelling before the write sends no browser action; cancelling after dispatch preserves uncertainty', {skip:process.platform!=='win32'},async t=>{
  const {bridge,chrome}=await fixture(t),client=chrome();await client.find(e=>e.type==='session');client.send({type:'extension-info',version:'0.2.5'});await client.find(e=>e.type==='ready');const id=randomUUID(),url='https://example.test/';client.send({type:'grant',id,tabId:1,title:'Fixture',url,mode:'interact',expiresAt:Date.now()+300000});await until(()=>bridge.snapshot().shared.length===1);
  const inspected=()=>bridge.grant(id).snapshot={id:randomUUID(),elements:[{ref:randomUUID(),role:'button',label:'Fixture button',editable:false}]};inspected();const before=new AbortController();const cancelAtDispatch=()=>before.abort();bridge.once('dispatch',cancelAtDispatch);const stopped=bridge.interact(id,{action:'click',index:1},before.signal),notSent=assert.rejects(stopped,error=>error.cancelled===true&&!error.mayHaveRun);await until(()=>bridge.snapshot().approval);bridge.approve(bridge.snapshot().approval.id,true);await notSent;assert.equal(client.events.filter(e=>e.type==='action').length,0);
  inspected();const runtime=new TaskRuntime(),running=runtime.run(signal=>bridge.interact(id,{action:'click',index:1},signal));const uncertain=assert.rejects(running,error=>error.cancelled===true&&error.mayHaveRun===true&&/may already have run/.test(error.message));await until(()=>bridge.snapshot().approval);bridge.approve(bridge.snapshot().approval.id,true);const action=await client.find(e=>e.type==='action');runtime.cancel();await uncertain;client.send({type:'result',id:action.id,ok:true,data:{url,completed:true}});await wait(40);assert.equal(client.events.filter(e=>e.type==='action').length,1);assert.equal(bridge.grant(id).snapshot,null);
});
test('changed extension resources fail integrity before a native host is installed', {skip:process.platform!=='win32'},async t=>{
  const f=await fixture(t),resources=path.join(f.temp,'changed-resources');await fs.mkdir(resources);copyTree(path.resolve(__dirname,'../browser'),resources);await fs.appendFile(path.join(resources,'extension/popup.mjs'),'\n// modified after sealing');const changed=new BrowserBridge({dir:path.join(f.temp,'changed-host'),resources,scope:()=> 'local'});
  try{await assert.rejects(changed.setup({register:false}),/resource integrity/);assert.equal(changed.snapshot().enabled,false);await assert.rejects(fs.stat(path.join(f.temp,'changed-host/bridge.json')),/ENOENT/);}finally{changed.dispose();}
});
