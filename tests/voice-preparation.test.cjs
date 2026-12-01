'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {VoiceService}=require('../src/core/voice.cjs');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(t,timeout=120000){
  let resolve,reject;const prepared=new Promise((yes,no)=>{resolve=yes;reject=no;}),children=[],config={python:'fixture',script:'fixture',language:'auto',modelCache:'fixture'};
  const service=new VoiceService({getConfig:()=>config,prepareConfig:()=>prepared,preparationTimeoutMs:timeout,spawnProcess:(_exe,args)=>{
    const child=new EventEmitter();Object.assign(child,{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),args,packets:[],kill(){this.killed=true;}});
    child.stdin.on('data',bytes=>child.packets.push(JSON.parse(bytes.toString())));children.push(child);return child;
  }});t.after(()=>service.dispose());return {service,children,config,resolve,reject};
}
function ready(child){child.stdout.write(JSON.stringify({type:'status',state:'ready'})+'\n');child.stdout.write(JSON.stringify({type:'model',ready:true})+'\n');}
test('slow asset preparation launches exactly one worker using the final configuration and preserves a manual capture',async t=>{
  const f=fixture(t);f.service.enable();f.service.enable();assert.equal(f.children.length,0);assert.equal(f.service.send({type:'capture'}),true);
  Object.assign(f.config,{qualityModel:'verified-model',qualityManifest:'verified-manifest',gpuRuntime:'verified-runtime',gpuManifest:'verified-gpu-manifest'});
  f.resolve();await turn();assert.equal(f.children.length,1);assert.ok(f.children[0].args.includes('verified-model'));assert.equal(f.service.ready,false);
  ready(f.children[0]);assert.equal(f.service.ready,true);assert.equal(f.children[0].packets.filter(p=>p.type==='capture').length,1);
});
test('turning voice off during preparation never opens the microphone on late completion',async t=>{
  const f=fixture(t);f.service.enable();f.service.send({type:'capture'});f.service.disable();f.resolve();await turn();assert.equal(f.children.length,0);assert.equal(f.service.capturePending,false);
});
test('disable then re-enable ignores the old completion and opens just the current worker',async t=>{
  const f=fixture(t);f.service.enable();f.service.send({type:'capture'});f.service.disable();f.service.enable();f.resolve();await turn();assert.equal(f.children.length,1);ready(f.children[0]);assert.equal(f.children[0].packets.length,0);
});
test('dismissing a pending manual request prevents recording after preparation',async t=>{
  const f=fixture(t);f.service.enable();f.service.send({type:'capture'});f.service.send({type:'cancel'});f.resolve();await turn();ready(f.children[0]);assert.equal(f.children[0].packets.length,0);
});
test('preparation failure blocks microphone launch and does not leak the internal error',async t=>{
  const f=fixture(t),events=[];f.service.on('update',event=>events.push(event));f.service.enable();f.reject(new Error('private path'));await turn();assert.equal(f.children.length,0);assert.equal(f.service.blocked,true);assert.equal(JSON.stringify(events).includes('private path'),false);
});
test('hung preparation ends with a bounded error and late completion cannot launch a worker',async t=>{
  const f=fixture(t,15);f.service.enable();await new Promise(resolve=>setTimeout(resolve,40));assert.equal(f.service.blocked,true);f.resolve();await turn();assert.equal(f.children.length,0);
});
