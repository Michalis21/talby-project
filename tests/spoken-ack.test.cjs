'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {SpokenAck,parseAckCommand,WORDS,RARE_COUNT}=require('../src/core/spoken-ack.cjs');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const ok=(message='Timer set for 10 minutes.',state='verified')=>({message,evidence:{state}});
function rig(){let t=1e6;const ack=new SpokenAck({now:()=>t});return {ack,wait:ms=>{t+=ms;},say:(type,result=ok(),more={})=>ack.decide({intent:{type,...more.intent},result,...more})?.text||null};}

test('Something you can’t see happen gets a word, but never twice in a row (CAT-A321)',()=>{
  const r=rig();assert.ok(WORDS.verified.includes(r.say('timer')));
  r.wait(60000);assert.equal(r.say('note'),null,'the next one is quiet');
  r.wait(60000);assert.ok(r.say('task'));
});
test('Quick requests one after another stay quiet',()=>{
  const r=rig();r.say('timer');for(let i=0;i<4;i++){r.wait(3000);assert.equal(r.say('timer'),null);}
});
test('An app that opens in front of you is its own confirmation; it gets a word only rarely',()=>{
  const r=rig();let spoken=0;for(let i=0;i<20;i++){r.wait(60000);if(r.say('app'))spoken++;}
  assert.ok(spoken>=1&&spoken<=20/RARE_COUNT,String(spoken));
});
test('Long work gets a word even when its result is on screen',()=>{
  assert.ok(WORDS.long.includes(rig().say('website',ok('Opened YouTube.'),{elapsedMs:6000})));
});
test('The word is honest: only checked results are “done”',()=>{
  assert.ok(WORDS.handoff.includes(rig().say('system',ok('Opened Bluetooth settings.','handoff'))));
  for(const w of WORDS.handoff)assert.doesNotMatch(w,/done|set|finished/i);
  for(const state of ['partial','unchanged','failed',null])assert.equal(rig().say('timer',ok('Timer set.',state)),null);
  assert.equal(rig().say('system',ok('Asked Windows to switch the keyboard, but couldn’t confirm it.','handoff')),null);
});
test('Answers, questions and lists are left to be read',()=>{
  assert.equal(rig().say('weather',ok('It’s 14 degrees.')),null);
  assert.equal(rig().say('system',ok('The battery is at 80%.'),{intent:{control:'battery'}}),null);
  assert.equal(rig().say('task',ok('1. Call Ana\n2. Pay rent')),null);
  assert.equal(rig().say('files',ok('Move it to Documents?')),null);
  assert.equal(rig().say('clipboard',ok('You copied “hello”.'),{intent:{op:'read'}}),null);
});
test('Silent when switched off, in a meeting or full screen, or when another request waits; soft after a whisper',()=>{
  for(const more of [{enabled:false},{busy:true},{waiting:true}])assert.equal(rig().say('timer',ok(),more),null);
  assert.equal(new SpokenAck().decide({intent:{type:'timer'},result:ok(),whisper:true}).soft,true);
});
test('The same word is never said twice running',()=>{
  const r=rig(),said=[];for(let i=0;i<30;i++){r.wait(60000);const w=r.say(i%3?'timer':'note',ok('Saved.',i%4?'verified':'handoff'));if(w)said.push(w);}
  assert.ok(said.length>8);said.forEach((w,i)=>i&&assert.notEqual(w,said[i-1]));
});
test('It is the person’s choice, by voice, and ordinary requests are untouched',()=>{
  for(const s of ['Stop saying okay','Talby, don’t say done every time','Please stop saying okay when you’re done','Turn off spoken confirmations'])assert.deepEqual(parseAckCommand(s),{type:'help',topic:'spoken-ack',on:false},s);
  for(const s of ['Say okay when you’re done','You can say okay again','Turn on spoken confirmations'])assert.equal(parseAckCommand(s)?.on,true,s);
  for(const s of ['Okay','Say okay','Mark the first task as done','Tell me when the download is done','Okay, open Spotify'])assert.equal(parseAckCommand(s),null,s);
  assert.equal(interpretRequest('Stop saying okay').topic,'spoken-ack');
});
