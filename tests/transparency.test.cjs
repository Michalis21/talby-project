'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {privacyGlass,keptLocal,learningLog}=require('../src/core/transparency.cjs');
const {parseIntent}=require('../src/core/intent.cjs');
const now=new Date('2026-12-10T12:00').getTime(),D=86400000;

test('privacy glass lists exactly what Talby can reach, from the live state',()=>{
  const off=privacyGlass({mic:{state:'off'},desktop:{windows:[]},access:{folders:[]},browser:{connected:0},clipboardHistory:{on:false},intelligence:{mode:'local'}});
  assert.match(off,/Microphone: off\./);assert.match(off,/Windows: none/);assert.match(off,/AI: on this PC only/);
  const on=privacyGlass({mic:{state:'ready'},desktop:{windows:[{title:'Budget.xlsx - Excel'}]},access:{folders:[{label:'Documents',root:'C:\\Users\\x\\Documents'}]},clipboardHistory:{on:true,count:4},intelligence:{mode:'auto',freeCloud:{connected:true}}});
  assert.match(on,/no audio is uploaded/);assert.match(on,/Budget\.xlsx - Excel/);assert.match(on,/Documents/);assert.match(on,/4 items kept in memory only/);assert.match(on,/cloud AI only for questions/);
});
test('kept-local meter counts this week’s answers and what went to a cloud AI',()=>{
  const chats=[{messages:[{role:'user',source:'voice',text:'x',time:now-D},{role:'assistant',kind:'action',time:now-D},{role:'assistant',kind:'ai',route:'cloud',time:now-D},{role:'assistant',kind:'ai-local',route:'local',time:now-2*D},{role:'assistant',kind:'action',time:now-9*D}]}];
  const text=keptLocal(chats,now);
  assert.match(text,/3 requests answered, 2 of them on this PC \(67%\)/);assert.match(text,/1 question went to a cloud AI/);assert.match(text,/never uploaded/);
  assert.match(keptLocal([],now),/Nothing to report/);
});
test('learning log is honest about misses and names what changed',()=>{
  const chats=[{messages:[{role:'user',text:'Open Figma',time:now-D},{role:'assistant',kind:'error',text:'Figma isn’t installed on this PC.',time:now-D},{role:'user',text:'undo that',time:now-D}]}];
  const text=learningLog(chats,[{write:'Talby',heard:['tabby']}],now);
  assert.match(text,/got 1 thing wrong and you undid 1 action/);assert.match(text,/“Open Figma”: Figma isn’t installed/);assert.match(text,/writes “Talby” when it hears “tabby”/);
  assert.match(learningLog([],[],now),/Nothing went wrong/);
});
test('the questions reach these answers without the AI',()=>{
  for(const [q,topic] of [['What can you see right now?','privacy-glass'],['What did you send online this week?','kept-local'],['What did you get wrong this week?','learning-log'],['How did you know?','how-i-knew']])assert.deepEqual(parseIntent(q),{type:'help',topic},q);
});
test('corrections mid-sentence run only the correction',()=>{
  assert.equal(parseIntent('Open Spotify, no, YouTube').target,'youtube');
  assert.equal(parseIntent('Set a timer for 5 minutes, actually 10').seconds,600);
  assert.equal(parseIntent('Open Notepad, no wait, Calculator').target,'calculator');
  assert.equal(parseIntent('Turn the volume to 30 percent, I mean 50').level,50);
  assert.equal(parseIntent('Tell me a joke, no wait, a poem').type,'ai','a question is never turned into an action');
});
test('“Paste the link I copied this morning” searches clipboard history',()=>{
  assert.deepEqual(parseIntent('Paste the link I copied this morning'),{type:'clip-history',op:'find',kind:'link'});
  assert.deepEqual(parseIntent('Give me the email I copied earlier'),{type:'clip-history',op:'find',kind:'email'});
});
const {provenance}=require('../src/core/transparency.cjs');
test('"Why did you say that?" tells where the last answer came from',()=>{
  const u=t=>({role:'user',text:t});
  assert.match(provenance([u('100 divided by 7'),{role:'assistant',kind:'calculation',text:'100/7 ≈ 14.2857142857',doneMs:30}]),/worked it out on this PC from “100 divided by 7” in 30 ms.*No AI was used/);
  assert.match(provenance([u('Who wrote Dune?'),{role:'assistant',kind:'ai-local',text:'Frank Herbert'}]),/AI model on this PC.*can be wrong/);
  assert.match(provenance([u('x'),{role:'assistant',kind:'ai',route:'cloud',model:{label:'Gemini Flash'},text:'y'}]),/cloud AI \(Gemini Flash\).*Only your question was sent/);
  assert.match(provenance([]),/no earlier answer/);
  assert.deepEqual(parseIntent('Why did you say that?'),{type:'help',topic:'why-answer'});
  assert.notDeepEqual(parseIntent('Is that right?'),{type:'help',topic:'why-answer'},'a request to check stays a question');
});
