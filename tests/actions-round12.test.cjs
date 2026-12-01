'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {interpretRequest:route}=require('../src/core/request-routing.cjs');
const {runTask,validateProductivityStep}=require('../src/core/productivity.cjs');
const {validatePlanStep}=require('../src/core/intent.cjs');

test('alarms are cancelled and listed on their own, never touching other timers',()=>{
  assert.deepEqual(route('cancel my alarm'),{type:'timer-cancel',all:false,alarm:true});
  assert.deepEqual(route('turn off my alarm'),{type:'timer-cancel',all:false,alarm:true});
  assert.deepEqual(route('cancel all alarms'),{type:'timer-cancel',all:true,alarm:true});
  assert.deepEqual(route('cancel the timer'),{type:'timer-cancel',all:false});
  assert.equal(route('what alarms do i have').type,'timer-list');
  assert.equal(route('what are my timers').type,'timer-list');
  assert.deepEqual(validatePlanStep({type:'timer-cancel',all:false,alarm:true}),{type:'timer-cancel',all:false,alarm:true});
  assert.throws(()=>validatePlanStep({type:'timer-cancel',all:false,alarm:'yes'}));
});

test('weather reads a lower-case place instead of quietly using home',()=>{
  assert.equal(route('weather in london').place,'London');
  assert.equal(route('london weather').place,'London');
  assert.equal(route("what's the weather in new york tomorrow").place,'New York');
  assert.equal(route('weather in the morning').place,undefined);
  assert.equal(route('will it rain in an hour').place,undefined);
  assert.equal(route('is it cold in berlin').question,'temperature');
  assert.equal(route('forecast for the week').day,'week');
});

test('maps, YouTube and nearby searches open the right site',()=>{
  assert.deepEqual(route('youtube cats'),{type:'search',query:'cats',site:'youtube'});
  assert.notEqual(route('youtube music').type,'search');
  assert.deepEqual(route('directions to the airport'),{type:'search',query:'airport',site:'maps'});
  assert.deepEqual(route('where is the nearest pharmacy'),{type:'search',query:'pharmacy near me',site:'maps'});
  assert.deepEqual(route('coffee shops near me'),{type:'search',query:'coffee shops near me',site:'maps'});
  assert.equal(route('search google for best pizza near me').site,'google');
});

test('the shopping list reads back only its own items',()=>{
  assert.deepEqual(route("what's on my shopping list"),{type:'task',op:'list',filter:'shopping'});
  assert.deepEqual(validateProductivityStep({type:'task',op:'list',filter:'shopping'}),{type:'task',op:'list',filter:'shopping'});
  const tasks=[{id:'a',title:'Buy milk',done:false,createdAt:1},{id:'b',title:'Call Anna',done:false,createdAt:2},{id:'c',title:'Buy eggs',done:true,createdAt:3}];
  const r=runTask({type:'task',op:'list',filter:'shopping'},{tasks,lastId:null,now:new Date(2026,10,30)});
  assert.match(r.message,/Your shopping list \(1\):\n1\. Buy milk/);assert.doesNotMatch(r.message,/Anna|eggs/);
  assert.equal(runTask({type:'task',op:'list',filter:'shopping'},{tasks:[],lastId:null}).message,'Your shopping list is empty.');
});

test('dictation, random numbers, updates, storage and files get a real answer',()=>{
  assert.deepEqual(route('start dictation'),{type:'help',topic:'dictation'});
  assert.deepEqual(route('dictate'),{type:'help',topic:'dictation'});
  assert.match(route('pick a number between 1 and 10').result,/^(?:[1-9]|10)\.$/);
  assert.deepEqual(route('check for updates'),{type:'system',control:'settings',page:'update'});
  assert.deepEqual(route('how much storage do i have'),{type:'system',control:'settings',page:'storage'});
  assert.deepEqual(route('find my resume'),{type:'files',op:'search',query:'resume'});
  assert.notEqual(route('find my phone').type,'files');
  assert.notEqual(route('find the best restaurant near me').type,'files');
});
