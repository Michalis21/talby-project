'use strict';
// Interface contract checks: every IPC the renderer can call is handled in main, and the
// desktop pill asks for review while a proposed plan waits, without hiding active voice work.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {project}=require('../src/ui/pill-presenter.js');
const src=path.join(__dirname,'..','src');

test('every preload IPC has a main-process handler',()=>{
  const preload=fs.readFileSync(path.join(src,'preload.cjs'),'utf8'),main=fs.readFileSync(path.join(src,'main.cjs'),'utf8');
  const invoked=[...preload.matchAll(/invoke\('([a-z-]+)'/g)].map(m=>m[1]);
  const handled=new Set([...main.matchAll(/handle\('([a-z-]+)'/g)].map(m=>m[1]));
  assert.ok(invoked.length>30);
  assert.deepEqual(invoked.filter(name=>!handled.has(name)),[]);
  for(const name of ['route-mode','plan','wake-word'])assert.ok(invoked.includes(name),name+' is exposed');
});

const plan={id:'p1',state:'review',current:0,steps:[{label:'Start a timer · 45 minutes',risk:'low'},{label:'Create a note · Outline',risk:'high'}]};
const base={messages:[{id:'u',role:'user',text:'Get me ready'},{id:'a',role:'assistant',kind:'plan',text:'Here is what I would do.',status:'completed'}],mic:{state:'ready'},state:'success',settings:{}};

test('a plan waiting for review puts the pill in approval with the plan attached',()=>{
  const view=project({...base,plan});
  assert.equal(view.mode,'approval');assert.equal(view.planReview.id,'p1');assert.equal(view.canCancel,true);
  assert.equal(view.text,'Here is what I would do.');
});

test('running, finished, stopped or empty plans do not ask for review',()=>{
  for(const next of [{...plan,state:'running',current:1},{...plan,state:'done'},{...plan,state:'stopped'},{...plan,steps:[]},null,undefined]){
    const view=project({...base,plan:next});
    assert.equal(view.planReview,null);assert.notEqual(view.mode,'approval');
  }
});

test('listening and stronger approvals still win over a waiting plan',()=>{
  assert.equal(project({...base,plan,voice:{phase:'capturing'},settings:{voiceEnabled:true}}).mode,'listening');
  const policy=project({...base,plan,extensionPolicy:{pending:{id:'x',title:'Approve this action'}}});
  assert.equal(policy.mode,'approval');assert.equal(policy.text,'Approve this action');
});

const dictBase={...base,messages:[],dictation:{enabled:true,available:true,active:true,shortcut:'Ctrl + Shift + D',dictionary:[],last:null}};
test('dictation status reaches the pill: listening, typing, typed and a failed paste',()=>{
  let view=project({...dictBase,state:'listening',message:'Dictating into Word…'});
  assert.equal(view.mode,'listening');assert.equal(view.text,'Dictating into Word…');
  view=project({...dictBase,state:'executing',message:'Typing into Word…'});
  assert.equal(view.mode,'working');assert.equal(view.text,'Typing into Word…');
  view=project({...dictBase,dictation:{...dictBase.dictation,active:false},state:'idle',message:'Typed 24 words into Word.'});
  assert.equal(view.mode,'responding');assert.equal(view.text,'Typed 24 words into Word.');assert.equal(view.dictationError,false);
  view=project({...dictBase,dictation:{...dictBase.dictation,active:false,last:{words:24,at:1}},state:'error',message:'Word stopped accepting text. Your words are kept: use Copy last dictation in the pill or Settings.'});
  assert.equal(view.mode,'error');assert.equal(view.dictationError,true);assert.match(view.text,/Copy last dictation/);
});
test('an ordinary error never offers to copy a dictation',()=>{
  const view=project({...dictBase,dictation:{...dictBase.dictation,active:false,last:{words:3,at:1}},state:'error',message:'Calculator could not be opened.'});
  assert.equal(view.dictationError,false);
});
