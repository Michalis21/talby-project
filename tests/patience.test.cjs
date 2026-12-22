'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {reason,create}=require('../src/ui/patience.js');
const say=(message,waited,more={})=>reason({state:'thinking',message,waited:waited*1000,...more})?.text||null;
test('quick things never explain themselves',()=>{
  for(const [message,at] of [['Starting on-device AI…',3],['Thinking on your device…',7],['Asking free cloud AI…',5],['Reading the headlines…',4],['Opening your app…',9]])assert.equal(say(message,at),null,message);
  assert.equal(reason({state:'success',message:'Done',waited:99000}),null);assert.equal(reason({state:'waiting',message:'Review this action before it runs.',waited:99000}),null);
});
test('each wait names what is really being waited for',()=>{
  assert.match(say('Starting on-device AI…',5),/waking up\. Only the first/);assert.match(say('Starting on-device AI…',30),/still loading/);
  assert.match(say('Asking free cloud AI…',7,{localReady:true}),/this PC answers instead/);assert.doesNotMatch(say('Asking free cloud AI…',7),/this PC answers/);
  assert.match(say('Reading the headlines…',2,{online:false}),/offline/);assert.match(say('Reading the headlines…',6),/website is slow/);
  assert.match(say('Choose where to save your PDF…',5),/save box/);
  assert.equal(say('Using the approved control…',7,{target:'Notepad'}),'Waiting for Notepad to answer.');assert.match(say('Using the approved control…',16,{target:'Notepad'}),/^Notepad isn’t answering/);
  assert.match(say('Opening your app…',21),/20 seconds so far/);
});
test('an answer is compared with this PC’s own usual time, and only with enough of them',()=>{
  const rows=[{name:'answer · local',count:5,p50Ms:6200}],few=[{name:'answer · local',count:2,p50Ms:6200}];
  assert.match(say('Thinking on your device…',11,{rows}),/about 6 seconds/);assert.equal(say('Thinking on your device…',9,{rows}),null);
  assert.doesNotMatch(say('Thinking on your device…',11,{rows:few}),/usual/);
  assert.equal(reason({state:'thinking',message:'Thinking on your device…',waited:12000}).action,'faster');
  for(const more of [{freeConnected:true},{online:false}])assert.equal(reason({state:'thinking',message:'Thinking on your device…',waited:12000,...more}).action,undefined);
});
test('the messages it knows are the ones Talby really shows',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  for(const text of ['Starting on-device AI…','Thinking on your device…','Asking free cloud AI…','Turning your voice into words…','Reading the headlines…','Checking the forecast…','Choose where to save your PDF…'])assert.ok(main.includes(text),text);
});
test('progress starts the wait again, and the end clears the line',()=>{
  let clock=0,facts={state:'thinking',message:'Starting on-device AI…'};const shown=[];
  const patience=create({show:value=>shown.push(value?.text||null),read:()=>facts,now:()=>clock});
  patience.update();clock=5000;patience.tick();patience.tick();assert.equal(shown.length,1);
  facts={state:'thinking',message:'Thinking on your device…'};patience.update();assert.equal(shown.at(-1),null);
  clock=9000;patience.tick();assert.equal(shown.at(-1),null);clock=13500;patience.tick();assert.match(shown.at(-1),/writing the answer/);
  facts={state:'success',message:'Done'};patience.update();assert.equal(shown.at(-1),null);
});
