'use strict';
const {makeTempDir,removeTempDir}=require('../scripts/safe-temp.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {randomUUID, randomBytes, createCipheriv, createDecipheriv} = require('node:crypto');
const {MemoryVault} = require('../src/core/memory-vault.cjs');
const {WorkflowHistory} = require('../src/core/workflow-history.cjs');
const {runPlan} = require('../src/core/plans.cjs');

async function fixture(t) {
  const temp = makeTempDir('workflows'), dir = path.join(temp,'vault');
  await fs.mkdir(dir);
  t.after(()=>removeTempDir(temp));
  const key=randomBytes(32);
  const vault=new MemoryVault({dir,encrypt:text=>{
    const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
    const encrypted=Buffer.concat([cipher.update(text,'utf8'),cipher.final()]);
    return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]);
  },decrypt:bytes=>{
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8');
  }});
  const workflow=new WorkflowHistory(vault), scope='local', conversation='chat-a', id=randomUUID();
  return {dir,vault,workflow,scope,conversation,id};
}

test('pause writes an encrypted checkpoint and a reloaded plan executes only the remaining authorized step', async t=>{
  const {dir,vault,workflow,scope,conversation,id}=await fixture(t);
  const steps=[{type:'timer',seconds:420},{type:'timer',seconds:480}], executed=[];
  const execute=step=>{executed.push(step.seconds);return {message:'Timer set',kind:'timer'};};
  const hooks=journal=>({before:i=>journal.startStep(scope,conversation,id,i),after:(i,result)=>journal.finishStep(scope,conversation,id,i,result)});
  await workflow.begin(scope,conversation,{id,request:'Private timer workflow',steps});
  const paused=await runPlan(steps,execute,null,null,{...hooks(workflow),shouldPause:()=>true});
  assert.equal(paused.paused,true);
  assert.deepEqual(executed,[420]);
  const [file]=await fs.readdir(dir);
  assert.equal(file.endsWith('.enc'),true);
  assert.equal((await fs.readFile(path.join(dir,file))).includes('Private timer workflow'),false);
  const reopened=new WorkflowHistory(vault);
  const stored=await reopened.resume(scope,conversation);
  assert.equal(stored.completed[0].step,1);
  const rejected=await runPlan(stored.steps,execute,null,()=>{throw new Error('Permission revoked');},{...hooks(reopened),completed:stored.completed});
  assert.equal(rejected.failedStep,2);
  assert.equal(rejected.preflightFailed,true);
  assert.deepEqual(executed,[420]);
  await runPlan(stored.steps,execute,null,null,{...hooks(reopened),completed:stored.completed});
  assert.deepEqual(executed,[420,480]);
  assert.equal((await reopened.view(scope,conversation))[0].status,'completed');
  await assert.rejects(reopened.resume(scope,conversation),/already complete/);
});

test('an interrupted dispatch or stale numbered target is never replayed and other scopes cannot read it',async t=>{
  const {vault,workflow,scope,conversation,id}=await fixture(t);
  await workflow.begin(scope,conversation,{id,request:'Two steps',steps:[{type:'timer',seconds:3},{type:'timer',seconds:4}]});
  await workflow.startStep(scope,conversation,id,0);
  const reopened=new WorkflowHistory(vault);
  await assert.rejects(reopened.resume(scope,conversation),/cannot confirm/);
  assert.deepEqual(await reopened.view('account:test',conversation),[]);
  assert.deepEqual(await reopened.view(scope,'another-chat'),[]);
  await workflow.begin(scope,conversation,{id:randomUUID(),request:'Select by number',steps:[{type:'desktop-focus',index:2}]});
  await assert.rejects(reopened.resume(scope,conversation),/fresh targets/);
  await reopened.forget(scope,conversation);
  assert.deepEqual(await reopened.view(scope,conversation),[]);
});
