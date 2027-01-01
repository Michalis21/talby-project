'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const map=require('../src/core/app-map.cjs');
const more={name:'More',kind:'Button'},night={name:'Night mode',kind:'Button'};

test('what is pressed after an opener is remembered as inside it, per app',()=>{
  const list=map.note([],'notes',[more,night]);
  assert.deepEqual(map.route(list,'notes','night mode'),['More']);
  assert.deepEqual(map.route(list,'other','Night mode'),[]);
  assert.equal(map.knows(list,'Night mode'),true);
});
test('only controls that just show more count as openers',()=>{
  for(const from of [{name:'Bold',kind:'Button'},{name:'Edit',kind:'Button'},{name:'Delete',kind:'MenuItem'},{name:'Quarterly report',kind:'TabItem'}])
    assert.deepEqual(map.note([],'notes',[from,night]),[],from.name);
  assert.equal(map.note([],'notes',[{name:'View',kind:'MenuItem'},night]).length,1);
});
test('a chain is opened outermost first, stops at three and never loops',()=>{
  let list=map.note([],'a',[{name:'View',kind:'MenuItem'},{name:'More',kind:'MenuItem'},night]);
  assert.deepEqual(map.route(list,'a','Night mode'),['View','More']);
  list=map.note(list,'a',[more,{name:'Settings',kind:'Button'},more]);
  assert.ok(map.route(list,'a','More').length<=3);
});
test('a newer place replaces the old one, and a wrong one can be forgotten',()=>{
  let list=map.note(map.note([],'a',[more,night]),'a',[{name:'Settings',kind:'Button'},night]);
  assert.deepEqual(map.route(list,'a','Night mode'),['Settings']);
  assert.deepEqual(map.forget(list,'a','Night mode'),[]);
});
test('spoken presses are linked only while close together and in one app',()=>{
  let at=0;const t=map.trail({now:()=>at});
  let list=t.press([],'a',more);at=map.FRESH+1;list=t.press(list,'a',night);assert.deepEqual(list,[]);
  list=t.press(list,'a',more);list=t.press(list,'b',night);assert.deepEqual(list,[]);
  list=t.press(list,'b',more);list=t.press(list,'b',night);assert.deepEqual(map.route(list,'b','Night mode'),['More']);
});
test('the planner is told only about places the request names, and the store is capped',()=>{
  const list=map.note([],'a',[more,night]);
  assert.deepEqual(map.hints(list,'a','please turn on night mode'),['“Night mode” is inside “More”.']);
  assert.deepEqual(map.hints(list,'a','print this'),[]);
  const many=Array.from({length:map.MAX+20},(_,i)=>({app:'a',from:'More',to:'Item '+i}));
  assert.equal(map.clean(many).length,map.MAX);
});
test('Metis keeps each app map separate and never replays across windows as one app',()=>{
  const moves=[more,night,more,night].map(x=>({...x,do:'click'}));
  const a={app:'notes',window:'A'},b={app:'paint',window:'B'};
  const run={app:'notes',moves,controlApps:[a,b,b,b],multipleWindows:true,
    inside:[{app:'paint',from:more,to:[{name:'Zoom',kind:'Button'}]}]};
  const list=map.fromRun([],run);
  assert.deepEqual(map.route(list,'notes','Night mode'),[]);
  assert.deepEqual(map.route(list,'paint','Night mode'),['More']);
  assert.deepEqual(map.route(list,'paint','Zoom'),['More']);
  assert.deepEqual(require('../src/core/learned-moves.cjs').learn([],{goal:'toggle night mode',result:{state:'done',run,expect:'Dark'}}),[]);
});
