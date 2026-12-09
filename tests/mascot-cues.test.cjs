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

test('wave 2: puzzled on voice trouble, aha when a word is learned, wince on undo, relief after a long task',()=>{
  const {RELIEF_MS}=require('../src/ui/mascot-cues.js');
  assert.deepEqual(derive(S('idle'),S('idle',{voice:{notice:'I didn’t catch that.'}})),['puzzled']);
  assert.deepEqual(derive(S('idle',{voice:{notice:'I didn’t catch that.'}}),S('idle',{voice:{notice:'I didn’t catch that.'}})),[]);
  const dict=n=>({dictation:{dictionary:Array.from({length:n},(_,i)=>({write:'w'+i}))}});
  assert.deepEqual(derive(S('idle',dict(2)),S('idle',dict(3))),['aha']);
  assert.deepEqual(derive(S('idle',dict(3)),S('idle',dict(2))),[],'forgetting a word is not a discovery');
  const undo={messages:[{role:'assistant',id:'u1',kind:'undo',doneMs:200,status:'success'}]};
  assert.deepEqual(derive(S('thinking'),S('success',undo)),['ripple','wince']);
  // Relief: the reply took RELIEF_MS or longer; measured from doneMs, else from when work started.
  assert.deepEqual(derive(S('executing'),S('success',reply('r1',RELIEF_MS+100))),['ripple','relief']);
  const start=summary({active:'c1'},'executing',1000);derive(S('idle'),start);
  const end=summary({active:'c1',messages:[{role:'assistant',id:'r2',status:'success'}]},'success',1000+RELIEF_MS+1);
  assert.deepEqual(derive(start,end),['ripple','relief']);
});

test('mood follows real results and tone follows the personalization choice',()=>{
  const {moodOf,TONES}=require('../src/ui/mascot-cues.js');
  const msgs=(ok,bad)=>[...Array(ok).fill({role:'assistant',status:'success'}),...Array(bad).fill({role:'assistant',kind:'error'})];
  assert.equal(moodOf(msgs(10,0)),1);assert.equal(moodOf(msgs(5,5)),0);assert.equal(moodOf(msgs(1,1)),.5,'too few replies to judge');
  assert.ok(moodOf(msgs(18,2))>.7);
  assert.deepEqual(S('idle',{personal:{onboarding:{complete:true,style:'calm'}}}).tone,TONES.calm);
  assert.deepEqual(S('idle',{personal:{onboarding:{complete:false,style:'calm'}}}).tone,{pace:1,size:1});
  assert.ok(TONES.calm.pace<1&&TONES.direct.pace>1);
});

test('the welcome line greets by the first-run name, only after time away (personal-context)',()=>{
  const app=fs.readFileSync(path.join(__dirname,'../src/ui/app.js'),'utf8'),main=fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8');
  assert.match(app,/onboarding\?\.name\|\|''\)\.trim\(\)\|\|/);assert.match(app,/moments\.greeting/);
  assert.match(main,/name:memo\?\.onboarding\?\.name/);
  const {personalContext}=require('../src/core/personal-context.cjs'),now=new Date(2026,11,10,8).getTime();
  const away={messages:[{role:'user',text:'Open Notepad',time:now-14*3600000}]};
  assert.equal(personalContext({now,name:'Mike',chats:[away]}).greeting,'Good morning, Mike.');
});

test('turtle markup carries no inline styles, which the strict CSP would block',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../src/ui/mascot.js'),'utf8');
  assert.doesNotMatch(src,/style="/);
  const css=fs.readFileSync(path.join(__dirname,'../src/ui/mascot-motion.css'),'utf8');
  for(const tc of new Set(src.match(/data-tc="[a-z-]+"/g)))assert.ok(css.includes(`.turtle-svg [${tc}]`),tc);
  for(const page of ['index.html','pill.html'])assert.match(fs.readFileSync(path.join(__dirname,'../src/ui',page),'utf8'),/style-src 'self'[;"]/);
});

test('wave 3: feelings in your words, with negation',()=>{
  const {feeling}=require('../src/ui/mascot-cues.js');
  assert.equal(feeling('ugh, rough day at work'),'soft');assert.equal(feeling('I’m so tired'),'soft');
  assert.equal(feeling('thanks Talby!'),'bright');assert.equal(feeling('I got the job'),'bright');
  assert.equal(feeling('I am not tired at all'),'');assert.equal(feeling("I'm not really stressed"),'');
  assert.equal(feeling('set a timer for 5 minutes'),'');assert.equal(feeling('thanksgiving recipes'),'');
  const said=(id,text)=>({messages:[{role:'user',id,text}]});
  assert.deepEqual(derive(S('idle',said('u1','open notes')),S('thinking',said('u2','rough day, play something calm'))),['soft']);
  assert.deepEqual(derive(S('idle',said('u2','rough day')),S('idle',said('u2','rough day'))),[],'only a new message counts');
});

test('wave 3: props follow what is really happening',()=>{
  const {propOf}=require('../src/ui/mascot-cues.js');
  const chat=(q,a)=>({messages:[{role:'user',id:'u',text:q},{role:'assistant',id:'a',text:a}]});
  assert.equal(propOf(chat('What’s the weather tomorrow?','Athens tomorrow: light rain, 14°C.'),'idle'),'umbrella');
  assert.equal(propOf(chat('What’s the weather tomorrow?','Athens tomorrow: sunny, 18°C.'),'idle'),'');
  assert.equal(propOf(chat('Play Purple Rain','Playing Purple Rain.'),'idle'),'','a song title is not a forecast');
  assert.equal(propOf({activity:'research'},'executing'),'glasses');
  assert.equal(propOf({activity:'research'},'idle'),'');
  assert.equal(propOf({timers:[{due:1,paused:false}]},'idle'),'stopwatch');
  assert.equal(propOf({timers:[{due:1,paused:true}]},'idle'),'');
});

test('wave 3: lip-sync, props and the seasonal shell are wired',()=>{
  const speech=fs.readFileSync(path.join(__dirname,'../src/ui/speech-out.js'),'utf8');
  assert.match(speech,/onboundary=.*TalbyMotion\?\.speak\?\./);
  const svg=fs.readFileSync(path.join(__dirname,'../src/ui/mascot.js'),'utf8');
  for(const part of ['turtle-mouth','prop-glasses','prop-umbrella','prop-stopwatch','turtle-snow'])assert.ok(svg.includes(part),part);
  const {normalizePresentation}=require('../src/core/presentation.cjs');
  assert.equal(normalizePresentation({mascot:'seasonal'}).mascot,'seasonal');
  const css=fs.readFileSync(path.join(__dirname,'../src/ui/mascot-motion.css'),'utf8');
  assert.match(css,/html\[data-mascot="seasonal"\]\[data-season="winter"\] \.turtle-snow\{display:inline\}/);
});
