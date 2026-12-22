'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {add,clean,summary,KEEP_DAYS}=require('../src/core/local-tally.cjs');
const at=(day,hour=12)=>new Date(2026,11,day,hour).getTime();
test('only work done by Talby itself counts as done without AI',()=>{
  let t=null;for(const route of ['pc','web','pc','local','cloud'])t=add(t,route,at(22));
  assert.deepEqual(summary(t,at(22)),{today:{own:3,ai:2},month:{own:3,ai:2}});
  assert.equal(add(t,undefined,at(22)),t);assert.equal(add(null,'other',at(22)),null);
});
test('today and this month are told apart, and old days are dropped',()=>{
  let t=add(null,'pc',at(1));t=add(t,'pc',at(22));
  assert.deepEqual(summary(t,at(22)).today,{own:1,ai:0});assert.equal(summary(t,at(22)).month.own,2);
  assert.equal(summary(t,new Date(2027,0,3).getTime()),null);
  const later=add(t,'pc',at(22)+(KEEP_DAYS+5)*86400000);assert.equal(Object.keys(later.days).length,1);assert.equal(later.since,'2026-12-01');
});
test('nothing but days and counts is kept, and damaged numbers count as nothing',()=>{
  const t=add({since:'x',days:{'2026-12-22':{own:'9',ai:-4,text:'secret'},junk:{own:5}}},'pc',at(22));
  assert.deepEqual(t,{days:{'2026-12-22':{own:1,ai:0}},since:'2026-12-22'});
});
test('the app counts where it stamps each finished answer',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(main,/localTally\.add\(db\.tally,message\.route\)/);assert.match(main,/localTally\.clean\(saved\.tally\)/);
  // “Undo that” refuses when the settings changed since, so the count must never live inside them.
  assert.doesNotMatch(main,/db\.settings\.tally/);
});
test('the count survives a restart, and a damaged one is dropped',()=>{
  const t=add(add(null,'pc',at(21)),'cloud',at(22));
  assert.deepEqual(clean(JSON.parse(JSON.stringify(t)),at(22)),t);
  for(const bad of [undefined,null,5,{},{days:'x'},{days:{junk:{}}}])assert.equal(clean(bad,at(22)),null);
});
