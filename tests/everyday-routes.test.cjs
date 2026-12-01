'use strict';
// Bilingual everyday-action routing: timers, reminders, alarms, split screen and
// Spotify transport. Text fixtures with mock context only; no action executes.
const test=require('node:test');
const assert=require('node:assert/strict');
const {previewRoute}=require('../src/core/request-routing.cjs');
const fixtures=require('./fixtures/everyday-routes.json');
const now=200000;
for(const {id,text,anchor,expect} of fixtures){
  test('everyday route '+id,()=>{
    const messages=anchor?[{role:'user',kind:'app',text:anchor.text,time:now-anchor.ageMs}]:[];
    const actual=previewRoute(text,{messages,now});
    for(const [key,value] of Object.entries(expect))assert.deepEqual(actual[key],value,id+' '+key);
  });
}
test('a duration fragment never becomes a separate workflow step',()=>{
  for(const text of ['Set a timer for 1 hour and a half','Βάλε χρονόμετρο για μία ώρα και μισή'])
    assert.notEqual(previewRoute(text,{messages:[],now}).route,'blocked',text);
});
test('an alarm at a clock time is a local alarm timer; an unreadable time asks again',()=>{
  for(const text of ['Set an alarm for 7am','Set an alarm for 7','Βάλε ξυπνητήρι για τις 7']){
    const route=previewRoute(text,{messages:[],now});
    assert.equal(route.route,'local',text);assert.equal(route.type,'timer',text);assert.match(route.label,/^(?:Alarm|Ξυπνητήρι) \(\d\d:\d\d\)$/,text);
  }
  assert.equal(previewRoute('Set an alarm for sometime',{messages:[],now}).route,'clarification');
});
