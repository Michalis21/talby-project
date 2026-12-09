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

test('the C# helper has a --serve loop that answers line by line',()=>{
  const cs=require('node:fs').readFileSync(path.join(__dirname,'../desktop/native-host/TalbySystemHost.cs'),'utf8');
  assert.match(cs,/args\[0\]=="--serve"/);assert.match(cs,/ReadLine\(\)\)!=null/);assert.match(cs,/output\.Flush\(\)/);
  assert.match(cs,/static string Answer\(string input\)\{\s*SideEffectStarted=false;/);
});
