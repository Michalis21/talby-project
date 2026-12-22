'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {PersonalMemory}=require('../src/core/personal-memory.cjs');
const {advance,initial}=require('../src/core/onboarding.cjs');
function fixture(){const stored=new Map();return {stored,create:()=>new PersonalMemory({load:async id=>stored.get(id)||null,save:async(id,data)=>stored.set(id,structuredClone(data))})};}
async function save(memory,scope,patch){const view=await memory.snapshot(scope);await memory.saveOnboarding(scope,{...view.onboarding,profileId:view.profileId,...patch});return memory.snapshot(scope);}
test('personalization resumes persisted steps and stays isolated between profiles',async()=>{
  const f=fixture(),memory=f.create();await save(memory,'local',{step:1,style:'warm'});await save(memory,'local',{step:2,goals:['study']});
  const resumed=await f.create().snapshot('local');assert.equal(resumed.onboarding.step,2);assert.equal(resumed.preferences.interactionStyle,'warm');assert.deepEqual(resumed.preferences.goals,['study']);
  assert.equal((await memory.snapshot('account:new')).onboarding.step,0);
  await assert.rejects(memory.saveOnboarding('account:new',{...resumed.onboarding,profileId:resumed.profileId}),/profile changed/);
});
test('five saved stages complete atomically and connect actual answer preferences',async()=>{
  const f=fixture(),memory=f.create();for(let step=1;step<=5;step++)await save(memory,'local',{step,language:'el',responseLength:'detailed',complete:step===5});
  const result=await f.create().snapshot('local');assert.equal(result.onboarding.complete,true);assert.equal(result.preferences.language,'el');assert.equal(result.preferences.responseLength,'detailed');assert.equal(result.enabled,false);assert.deepEqual(result.shortcuts,[]);
});
test('invalid selections, skipped stages and stale double submissions cannot commit',async()=>{
  const f=fixture(),memory=f.create(),view=await memory.snapshot('local');
  await assert.rejects(save(memory,'local',{step:5,complete:true}),/in order/);
  await assert.rejects(save(memory,'local',{step:1,goals:['secret']}),/supported/);
  await save(memory,'local',{step:1});await assert.rejects(memory.saveOnboarding('local',{...view.onboarding,profileId:view.profileId,step:1}),/changed/);
  assert.equal((await memory.snapshot('local')).onboarding.revision,1);
});
test('failed encrypted save preserves original completion and progress',async()=>{
  const memory=new PersonalMemory({load:async()=>null,save:async()=>{throw Error('Storage failure');}});
  await assert.rejects(save(memory,'local',{step:1}),/Storage failure/);assert.equal((await memory.snapshot('local')).onboarding.step,0);
});
test('back navigation retains selections and reset erases onboarding',async()=>{
  const f=fixture(),memory=f.create();await save(memory,'local',{step:1,style:'direct'});await save(memory,'local',{step:0});assert.equal((await memory.snapshot('local')).onboarding.style,'direct');await memory.reset('local');assert.deepEqual((await memory.snapshot('local')).onboarding,initial());
  assert.throws(()=>advance(initial(),{revision:0,step:1,complete:true}),/five steps/);
});
test('restarting setup preserves preferences, learning and shortcuts while invalidating stale saves',async()=>{
  const f=fixture(),memory=f.create();
  for(let step=1;step<=5;step++)await save(memory,'local',{step,style:'warm',goals:['study'],complete:step===5});
  await memory.setPreference('local','language','el');
  await memory.setPreference('local','responseLength','detailed');
  await memory.setEnabled('local',true);
  await memory.saveShortcut('local',{name:'My focus ritual',commands:'Set a timer for 5 minutes'});
  const previous=await memory.snapshot('local');
  await assert.rejects(memory.restartOnboarding('account:other',previous.profileId),/profile changed/);
  await memory.restartOnboarding('local',previous.profileId);
  const reopened=await f.create().snapshot('local');
  assert.deepEqual(reopened.onboarding,{...previous.onboarding,step:0,complete:false,revision:previous.onboarding.revision+1,language:'el',responseLength:'detailed'});
  for(const key of ['profileId','preferences','enabled','shortcuts','changes'])assert.deepEqual(reopened[key],previous[key]);
  await assert.rejects(memory.saveOnboarding('local',{...previous.onboarding,profileId:previous.profileId}),/changed/);
});
test('failed setup restart leaves the saved profile untouched',async()=>{
  const f=fixture(),view=await save(f.create(),'local',{step:1,style:'direct'});
  const memory=new PersonalMemory({load:async id=>f.stored.get(id),save:async()=>{throw Error('Storage failure');}});
  await assert.rejects(memory.restartOnboarding('local',view.profileId),/Storage failure/);
  assert.deepEqual((await memory.snapshot('local')).onboarding,view.onboarding);
});
test('one tap finishes setup with recommended choices, and only the explicit quick finish may skip steps',()=>{
  const start=initial();
  assert.throws(()=>advance(start,{revision:0,step:5,complete:true}),/in order/);
  assert.throws(()=>advance(start,{revision:0,step:5,complete:false,express:true}),/in order/);
  const done=advance(start,{revision:0,step:5,complete:true,express:true,name:'Mike',voice:'voice'});
  assert.equal(done.complete,true);assert.equal(done.name,'Mike');assert.equal(done.voice,'voice');assert.equal(done.boundaries,'standard');
  assert.equal('express' in done,false);
});
