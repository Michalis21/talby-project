'use strict';
// A spare PowerShell makes the second Spotify control fast, without sharing state between requests.
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {WarmPowerShell,encodedScript}=require('../src/core/warm-powershell.cjs');

function fakeChild(behaviour){
  const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.killed=false;
  child.kill=()=>{child.killed=true;child.emit('exit');child.emit('close',null);};
  child.stdin={written:'',on(){},end(data){if(data===undefined)return;child.stdin.written+=data;setImmediate(()=>behaviour(child,Buffer.from(String(data).trim(),'base64').toString('utf8')));}};
  return child;
}
const args=script=>['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')];
function shell(behaviour=(child,script)=>{child.stdout.emit('data',Buffer.from(script==='fail'?'':'ran:'+script));child.emit('close',script==='fail'?1:0);}){
  const spawned=[],cold=[];
  const ps=new WarmPowerShell({binary:'ps.exe',platform:'win32',idleMs:60000,
    spawnProcess:(bin,a)=>{const c=fakeChild(behaviour);spawned.push({bin,a,c});return c;},
    fallback:async(bin,a)=>{cold.push(encodedScript(a));return {stdout:'cold:'+encodedScript(a),stderr:''};}});
  return {ps,spawned,cold};
}

test('the first script runs cold, then a spare is waiting and runs the next one with the same result shape',async()=>{
  const {ps,spawned,cold}=shell();
  assert.deepEqual(await ps.run('ps.exe',args("'next'")),{stdout:"cold:'next'",stderr:''});
  await new Promise(r=>setImmediate(r));
  assert.equal(spawned.length,1);assert.equal(spawned[0].a[2],'-EncodedCommand');
  assert.deepEqual(await ps.run('ps.exe',args("'pause'")),{stdout:"ran:'pause'",stderr:''});
  assert.equal(cold.length,1);
  assert.equal(spawned.length,2,'a fresh spare replaces the used one, so no state carries over');
  ps.close();assert.ok(spawned[1].c.killed);
});
test('a non-zero exit rejects like execFile, and other programs or argument shapes never use the spare',async()=>{
  const {ps,cold}=shell();await ps.run('ps.exe',args('x'));await new Promise(r=>setImmediate(r));
  await assert.rejects(ps.run('ps.exe',args('fail')),error=>error.code===1);
  await ps.run('other.exe',args('y'));await ps.run('ps.exe',['-Command','z']);
  assert.deepEqual(cold,['x','y',null]);ps.close();
});
test('cancel and timeout stop the spare script and report the right error',async()=>{
  const {ps}=shell(()=>{});await ps.run('ps.exe',args('a'));await new Promise(r=>setImmediate(r));
  const controller=new AbortController();const pending=ps.run('ps.exe',args('slow'),{signal:controller.signal});controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  await new Promise(r=>setImmediate(r));
  await assert.rejects(ps.run('ps.exe',args('slow'),{timeout:20}),/timed out/);ps.close();
});
test('output over the size limit is refused, and nothing is kept warm off Windows',async()=>{
  const {ps}=shell((child)=>{child.stdout.emit('data',Buffer.alloc(5000));child.emit('close',0);});await ps.run('ps.exe',args('a'));await new Promise(r=>setImmediate(r));
  await assert.rejects(ps.run('ps.exe',args('big'),{maxBuffer:4096}),/maxBuffer/);ps.close();
  const linux=new WarmPowerShell({binary:'ps.exe',platform:'linux',spawnProcess:()=>{throw new Error('must not spawn');},fallback:async()=>({stdout:'',stderr:''})});
  await linux.run('ps.exe',args('a'));await new Promise(r=>setImmediate(r));linux.close();
});
