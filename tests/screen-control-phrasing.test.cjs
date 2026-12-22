'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {interpretRequest}=require('../src/core/request-routing.cjs');
const route=t=>interpretRequest(t,{messages:[]});
const same=(list,want)=>{for(const t of list){const got=route(t);for(const [k,v] of Object.entries(want))assert.equal(got?.[k],v,`${t} → ${JSON.stringify(got)}`);}};
test('hiding a highlight clears it and never minimizes a window',()=>{
  same(['hide the highlight','clear the highlight','stop highlighting','turn off the highlight','hide the circle','stop pointing'],{type:'numbers',op:'hide'});
  same(['hide Chrome'],{type:'window',op:'minimize'});
});
test('spoken numbers click the numbered control',()=>{
  same(['click number four','click four','tap number 4'],{type:'numbers',op:'click',number:4});
  same(['click number twenty one'],{type:'numbers',op:'click',number:21});
  same(['click save'],{type:'click',name:'save'});
});
test('zoom can be repeated and a closed tab comes back',()=>{
  same(['zoom in twice'],{type:'keys',combo:'ctrl+plus',repeat:2});
  same(['zoom out three times','zoom out 3 times'],{type:'keys',combo:'ctrl+minus',repeat:3});
  assert.equal(route('zoom in 99 times').type,'clarify');
  same(['reopen the tab I just closed','bring back the tab I closed','undo close tab'],{type:'keys',combo:'ctrl+shift+t'});
});
test('guide steps are not music and lessons start from everyday words',()=>{
  same(['next step','go to the next step'],{type:'numbers',op:'advance'});
  same(['previous step','go back a step'],{type:'numbers',op:'previous'});
  same(['guide me through saving as PDF','show me how to save as a pdf'],{type:'numbers',op:'guide',query:'file to save as'});
  same(['walk me through this window'],{type:'numbers',op:'tour'});
  assert.equal(route('next song').type,'media');
});
test('getting to a named control points at it instead of opening Maps',()=>{
  same(['how do I get to the export menu','how do I open the export menu'],{type:'numbers',op:'find',query:'export'});
  assert.equal(route('how do I get to the airport').site,'maps');
  assert.notEqual(route('how do I open the start menu').type,'numbers');
});
test('this window, these numbers and saving are answered here',()=>{
  same(['what app is this','what window is this'],{type:'help',topic:'screen-ask'});
  same(['translate this window to Greek'],{type:'help',topic:'screen-ask'});
  same(['add up these numbers',"what's the total here"],{type:'help',topic:'screen-math',op:'sum'});
  same(['did it save','did that save'],{type:'help',topic:'receipts',op:'worked'});
  same(['drag this window to the left'],{type:'desktop-position',position:'left'});
});
test('nearby requests keep their own meaning',()=>{
  const {parseScreenControl}=require('../src/core/screen-control.cjs');
  for(const t of ['click one drive','press seven','press enter','hide the taskbar','stop the music','zoom in','next','how do I open the front door','highlight the save button','click the second link','remove the highlight from this text','what is the total population of Greece','did it rain'])assert.equal(parseScreenControl(t),null,t);
  const {spokenNumber}=require('../src/core/screen-control.cjs');
  assert.deepEqual(['0','7','twelve','twenty','twenty-one','twenty twelve','ninety nine','many'].map(spokenNumber),[null,7,12,20,21,null,99,null]);
});
