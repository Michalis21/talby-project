'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {derive,summary,isQuestion}=require('../src/ui/mascot-cues.js');
const S=(visual,extra={})=>summary({active:'c1',...extra},visual);
const reply=(id,doneMs,status='success')=>({messages:[{role:'user',id:'u'},{role:'assistant',id,doneMs,status}]});

test('questions are recognised from the opening word or a question mark',()=>{
  for(const t of ['what time is it','Hey Talby, how far is Athens','is it raining','Can you open Spotify','set a timer?','What’s the weather'])assert.ok(isQuestion(t),t);
  for(const t of ['open spotify','set a timer for five minutes','','  ','whatever works'])assert.ok(!isQuestion(t),t);
});

test('each cue answers a real change, and nothing fires when nothing changed',()=>{
  assert.deepEqual(derive(S('idle'),S('listening')),['eye-contact']);
  assert.deepEqual(derive(S('thinking'),S('executing')),['anticipate']);
  assert.deepEqual(derive(S('executing'),S('error')),['startle']);
  // Steady states repeat no gestures: a quiet hour of identical snapshots stays still.
  for(const v of ['idle','listening','thinking','executing','success','error','waiting'])assert.deepEqual(derive(S(v),S(v)),[],v);
});

test('the turtle nods once when Talby understands, again only for a different action',()=>{
  const live=(chip,id='v1')=>({voice:{live:{id,text:'open spotify',chip}}});
  const a=S('listening',live(null)),b=S('listening',live({icon:'app',label:'Open Spotify'}));
  assert.deepEqual(derive(a,b),['nod']);
  assert.deepEqual(derive(b,S('listening',live({icon:'app',label:'Open Spotify'}))),[]);
  assert.deepEqual(derive(b,S('listening',live({icon:'timer',label:'Timer 5 min'}))),['nod']);
});

test('a finished reply ripples the glow; under a second it also earns speed pride',()=>{
  const before=S('thinking',reply('a1',300));
  assert.deepEqual(derive(before,S('success',reply('a2',420))),['ripple','pride']);
  assert.deepEqual(derive(before,S('success',reply('a2',2400))),['ripple']);
  // Still streaming: wait for the end. Opening the app or switching chats never celebrates.
  assert.deepEqual(derive(before,S('thinking',reply('a2',null,'streaming'))),[]);
  assert.deepEqual(derive(null,S('success',reply('a2',420))),[]);
  assert.deepEqual(derive(before,summary({active:'c2',...reply('b9',200)},'success')),[]);
  // An error reply startles instead of celebrating.
  assert.deepEqual(derive(before,S('error',reply('a2',300))),['startle']);
});

test('the question tilt only applies while listening',()=>{
  const q={voice:{live:{id:'v',text:'what time is it'}}};
  assert.equal(S('listening',q).question,true);
  assert.equal(S('thinking',q).question,false);
});

test('cues load before the motion clock in the window and the pill, and the glow stays still under reduced motion',()=>{
  for(const page of ['index.html','pill.html']){
    const html=fs.readFileSync(path.join(__dirname,'../src/ui',page),'utf8');
    assert.ok(html.indexOf('mascot-cues.js')>0&&html.indexOf('mascot-cues.js')<html.indexOf('mascot-motion.js'),page);
  }
  const css=fs.readFileSync(path.join(__dirname,'../src/ui/glow.css'),'utf8');
  assert.match(css,/prefers-reduced-motion: reduce\) \{ \.talby-glow, \.talby-glow i, \.talby-glow::before, \.talby-glow::after/);
  assert.match(css,/data-motion="reduce"\] :is\(\.talby-glow, \.talby-glow i, \.talby-glow::before, \.talby-glow::after\)/);
  const motion=fs.readFileSync(path.join(__dirname,'../src/ui/mascot-motion.js'),'utf8');
  // Calm mode returns before any cue plays.
  assert.match(motion,/if\(calm\(\)\)return cues;/);
});
