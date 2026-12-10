'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const path=require('node:path');const {spawn}=require('node:child_process');
const {HelperServer}=require('../src/core/helper-server.cjs');
const fake=path.join(__dirname,'fixtures/fake-serve-helper.cjs');
const make=(opts={})=>{const spawned=[];const server=new HelperServer({binary:'helper.exe',spawnProcess:(bin,args,o)=>{assert.deepEqual(args,['--serve']);const c=spawn(process.execPath,[fake],o);spawned.push(c);return c;},...opts});return {server,spawned};};

test('one running helper answers many requests',async t=>{
  const {server,spawned}=make();t.after(()=>server.stop());
  const a=await server.request({action:'version'},{timeout:5000});
  const b=await server.request({action:'version'},{timeout:5000});
  assert.equal(spawned.length,1);assert.equal(a.data.pid,b.data.pid);assert.equal(b.data.served,2);
});

test('a second caller while one is in flight gets null (falls back to a one-shot helper)',async t=>{
  const {server}=make();t.after(()=>server.stop());
  const first=server.request({action:'version'},{timeout:5000});
  assert.equal(server.request({action:'version'},{timeout:5000}),null);
  assert.equal((await first).ok,true);
});

test('a timeout ends the helper and the next request starts a fresh one',async t=>{
  const {server,spawned}=make();t.after(()=>server.stop());
  await assert.rejects(server.request({action:'slow'},{timeout:150}),/did not respond in time/);
  const next=await server.request({action:'version'},{timeout:5000});
  assert.equal(spawned.length,2);assert.equal(next.data.served,1);
});

test('a helper that exits mid-request is reported and replaced',async t=>{
  const {server,spawned}=make();t.after(()=>server.stop());
  let started=false;
  await assert.rejects(server.request({action:'boom'},{timeout:5000,started:()=>{started=true;}}),/stopped/);
  assert.equal(started,true);
  assert.equal((await server.request({action:'version'},{timeout:5000})).ok,true);assert.equal(spawned.length,2);
});

test('cancelling ends the request without waiting',async t=>{
  const {server}=make();t.after(()=>server.stop());
  const ctrl=new AbortController();const p=server.request({action:'slow'},{timeout:5000,signal:ctrl.signal});
  setTimeout(()=>ctrl.abort(),50);await assert.rejects(p,/Cancelled/);
});

test('error replies pass through for the caller to check',async t=>{
  const {server}=make();t.after(()=>server.stop());
  const reply=await server.request({action:'fail'},{timeout:5000});
  assert.equal(reply.ok,false);assert.equal(reply.error.code,'denied');
});

test('SystemHost uses the running helper only when the manifest says it supports --serve',()=>{
  const {SystemHost}=require('../src/core/system-controls.cjs');
  assert.equal(new SystemHost({resources:'r',manifest:{protocol:1}}).server,null);
  assert.ok(new SystemHost({resources:'r',manifest:{protocol:1,serve:true}}).server instanceof HelperServer);
});

test('both C# helpers have a --serve loop that answers line by line and resets per request',()=>{
  for(const file of ['TalbySystemHost.cs','TalbyDesktopHost.cs']){
    const cs=require('node:fs').readFileSync(path.join(__dirname,'../desktop/native-host',file),'utf8');
    assert.match(cs,/args\[0\]=="--serve"/,file);assert.match(cs,/ReadLine\(\)\)!=null/,file);assert.match(cs,/output\.Flush\(\)/,file);
    assert.match(cs,/static string Answer\(string input\)\{\s*SideEffectStarted=false;/,file);
  }
});

test('a helper that never starts is reported as not started, so callers answer one-shot',async t=>{
  const server=new HelperServer({binary:'missing.exe',spawnProcess:(bin,args,o)=>spawn(path.join(__dirname,'no-such-helper-binary'),args,o)});t.after(()=>server.stop());
  await assert.rejects(server.request({action:'version'},{timeout:5000}),e=>e.notStarted===true);
});

test('one shared helper per binary; a different transport gets its own',()=>{
  const a=()=>{},b=()=>{};
  const first=HelperServer.shared('dir/helper.exe',a);
  assert.equal(HelperServer.shared(path.resolve('dir/helper.exe'),a),first);
  assert.notEqual(HelperServer.shared('dir/helper.exe',b),first);
  HelperServer.stopAll();
});

test('an idle helper does not keep the process alive',async()=>{
  // A child script that makes one served request and then simply ends: it must exit on its own.
  const script=`const {HelperServer}=require(${JSON.stringify(path.join(__dirname,'../src/core/helper-server.cjs'))});const {spawn}=require('node:child_process');
    const s=new HelperServer({binary:'h',spawnProcess:(b,a,o)=>spawn(process.execPath,[${JSON.stringify(fake)}],o)});
    s.request({action:'version'},{timeout:5000}).then(r=>console.log(r.ok?'ok':'bad'));`;
  const started=Date.now();
  const out=await new Promise((resolve,reject)=>{const c=spawn(process.execPath,['-e',script]);let text='';c.stdout.on('data',d=>text+=d);const kill=setTimeout(()=>{c.kill();reject(new Error('process was held open by the idle helper'));},8000);c.on('close',()=>{clearTimeout(kill);resolve(text.trim());});});
  assert.equal(out,'ok');assert.ok(Date.now()-started<8000);
});

test('app checks use the kept-running window helper: one process for many requests',async t=>{
  const {WindowsApps}=require('../src/core/windows-apps.cjs');const spawned=[];
  const apps=new WindowsApps({platform:'win32',resources:path.join(__dirname,'../desktop'),serve:true,spawnProcess:(bin,args,o)=>{spawned.push(args);return spawn(process.execPath,[fake],o);}});
  // The bytes check uses the real committed helper; skip if this checkout's helper is mid-rebuild.
  try{await apps.packet({action:'version',target:'notepad'});}catch(error){if(/could not be verified/.test(error.message))return t.skip('helper rebuild pending');throw error;}
  t.after(()=>HelperServer.stopAll());
  const again=await apps.packet({action:'probe-app',target:'notepad'});
  assert.deepEqual(spawned,[['--serve']]);assert.equal(again.served,2);assert.equal(again.action,'probe-app');
});

test('window access uses the kept-running helper and keeps error truth',{skip:process.platform!=='win32'||process.arch!=='x64'},async t=>{
  const {DesktopBridge}=require('../src/core/desktop-bridge.cjs');const spawned=[];
  const bridge=new DesktopBridge({resources:path.join(__dirname,'../desktop'),scope:()=>'local',serve:true,spawnProcess:(bin,args,o)=>{spawned.push(args);return spawn(process.execPath,[fake],o);}});
  t.after(()=>bridge.dispose());
  try{await bridge.enable();}catch(error){if(/integrity/.test(error.message))return t.skip('helper rebuild pending');throw error;}
  assert.equal(bridge.snapshot().enabled,true);
  await bridge.disable();await bridge.enable();
  assert.deepEqual(spawned,[['--serve']],'one helper process served both enables');
});

test('prestart runs the helper ahead of the first request, once',async t=>{
  const {server,spawned}=make();t.after(()=>server.stop());
  assert.equal(server.prestart(),true);assert.equal(server.prestart(),false,'already running');
  const reply=await server.request({action:'version'},{timeout:5000});
  assert.equal(spawned.length,1);assert.equal(reply.data.served,1);
});

test('SystemHost.prestart is a no-op off Windows and never throws',()=>{
  const {SystemHost}=require('../src/core/system-controls.cjs');
  const host=new SystemHost({resources:'r',manifest:{protocol:1,serve:true},platform:'linux',arch:'x64'});
  assert.doesNotThrow(()=>host.prestart());assert.equal(host.server.child,null);
});
